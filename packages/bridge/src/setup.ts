/**
 * `<bridge> setup`: ask for the server address, show the derived URLs
 * pre-filled for editing, ask for the keys without echo, run doctor, and write
 * the config file with restrictive permissions.
 *
 * Only URLs the user edited are stored, so changing the base address later
 * re-derives the others while an edited URL stays as the user set it.
 * Keys are never taken from command-line arguments: interactive input, env, or
 * `--keys-stdin` (lines NAME=VALUE).
 */
import { createInterface, type Interface } from "node:readline/promises";
import { chmodSync, copyFileSync, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { ENV, TOOL_PROFILES, cleanValue, loadConfig, splitList, type ConfigFile, type LoadedConfig } from "./config.js";
import { BRAND, BRIDGE_NAME, CHAT_TOOL_NAME } from "./brand.js";
import { deriveEndpoints } from "./urls.js";
import { maskKey, registerSecret } from "./log.js";
import { formatReport, runDoctor } from "./doctor.js";

const KEYS_URL = `${BRAND.docsUrl}/API-KEYS.md`;

export interface SetupOptions {
  nonInteractive?: boolean;
  configPath?: string;
  baseUrl?: string;
  proxyUrl?: string;
  mcpUrl?: string;
  sseUrl?: string;
  mcpMode?: string;
  profile?: string;
  defaultModel?: string;
  fallbackModels?: string;
  keysStdin?: boolean;
  noDoctor?: boolean;
  printEnv?: boolean;
  revealKeys?: boolean;
  /** Write nothing; print what would be written. */
  dryRun?: boolean;
}

export interface SetupKeys {
  apiKey?: string;
  mcpKey?: string;
  manageKey?: string;
}

/**
 * Parse `NAME=VALUE` lines: the full API_KEY / MCP_KEY / MANAGE_KEY variable names,
 * or the short forms api= (or proxy=), mcp=, manage=.
 */
export function parseKeyLines(text: string): SetupKeys {
  const out: SetupKeys = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    const name = m[1].toUpperCase();
    const value = cleanValue(m[2].replace(/^["']|["']$/g, ""));
    if (!value) continue;
    if (name === ENV.apiKey || name === "PROXY" || name === "API") out.apiKey = value;
    if (name === ENV.mcpKey || name === "MCP") out.mcpKey = value;
    if (name === ENV.manageKey || name === "MANAGE") out.manageKey = value;
  }
  return out;
}

/** Store only URLs that differ from what the base would derive. */
export function buildConfigFile(input: {
  baseUrl: string;
  proxyUrl?: string;
  mcpUrl?: string;
  sseUrl?: string;
  mcpMode?: string;
  apiKey?: string;
  mcpKey?: string;
  manageKey?: string;
  toolProfile?: string;
  defaultModel?: string;
  fallbackModels?: string[];
  keep?: ConfigFile;
}): ConfigFile {
  const derived = deriveEndpoints(input.baseUrl);
  const edited = (v: string | undefined, d: string) => {
    const t = cleanValue(v)?.replace(/\/+$/, "");
    return t && t !== d ? t : undefined;
  };
  const out: ConfigFile = {
    ...(input.keep ?? {}),
    baseUrl: input.baseUrl,
    proxyUrl: edited(input.proxyUrl, derived.proxyUrl),
    mcpUrl: edited(input.mcpUrl, derived.mcpStreamUrl),
    sseUrl: edited(input.sseUrl, derived.mcpSseUrl),
    mcpMode: input.mcpMode && input.mcpMode !== "auto" ? input.mcpMode : undefined,
    apiKey: cleanValue(input.apiKey),
    // A separate MCP key equal to the API key is the same as none: keep the file simple.
    mcpKey: cleanValue(input.mcpKey) !== cleanValue(input.apiKey) ? cleanValue(input.mcpKey) : undefined,
    manageKey: cleanValue(input.manageKey),
    toolProfile: input.toolProfile && input.toolProfile !== "read" ? input.toolProfile : undefined,
    defaultModel: cleanValue(input.defaultModel),
    fallbackModels: input.fallbackModels?.length ? input.fallbackModels : undefined,
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined)) as ConfigFile;
}

export function writeConfigFile(path: string, file: ConfigFile, platform: NodeJS.Platform = process.platform): string {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  // Write a private temp file and rename it over the old one: the keys are never in a file
  // others can read (an existing 0644 file is replaced, not rewritten in place), and a crash
  // mid-write cannot leave a half-written config.
  const tmp = `${path}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify(file, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
    if (platform !== "win32") chmodSync(tmp, 0o600); // umask cannot widen it, but be explicit
    renameSync(tmp, path);
  } finally {
    rmSync(tmp, { force: true });
  }
  if (platform !== "win32") {
    return `Saved ${path} (permissions 0600: only your user can read it).`;
  }
  return `Saved ${path}. On Windows the file is protected by your user profile's permissions (%APPDATA% is private to your account); keep it out of shared or synced folders.`;
}

/** Env lines for hosts that take environment variables instead of a config file. */
export function envLines(file: ConfigFile, reveal: boolean): string[] {
  const map: Array<[string, unknown]> = [
    [ENV.baseUrl, file.baseUrl],
    [ENV.proxyUrl, file.proxyUrl],
    [ENV.mcpUrl, file.mcpUrl],
    [ENV.sseUrl, file.sseUrl],
    [ENV.mcpMode, file.mcpMode],
    [ENV.apiKey, file.apiKey && (reveal ? file.apiKey : `<${maskKey(String(file.apiKey))}: run with --reveal-keys to print>`)],
    [ENV.mcpKey, file.mcpKey && (reveal ? file.mcpKey : `<${maskKey(String(file.mcpKey))}: run with --reveal-keys to print>`)],
    [ENV.manageKey, file.manageKey && (reveal ? file.manageKey : `<${maskKey(String(file.manageKey))}: run with --reveal-keys to print>`)],
    [ENV.toolProfile, file.toolProfile],
    [ENV.defaultModel, file.defaultModel],
    [ENV.fallbackModels, Array.isArray(file.fallbackModels) ? file.fallbackModels.join(",") : file.fallbackModels],
  ];
  return map.filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => `${k}=${String(v)}`);
}

async function readAllStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(Buffer.from(c as Buffer));
  return Buffer.concat(chunks).toString("utf8");
}

/** Ask with an editable pre-filled answer. Enter keeps it. */
async function askPrefilled(rl: Interface, question: string, prefill: string | undefined): Promise<string> {
  const p = rl.question(question);
  if (prefill) rl.write(prefill);
  return (await p).trim();
}

/** Ask without echoing (TTY only); Enter keeps the current value. */
async function askHidden(rl: Interface, question: string): Promise<string> {
  const anyRl = rl as unknown as { _writeToOutput?: (s: string) => void; output?: NodeJS.WritableStream };
  const out = anyRl.output ?? process.stdout;
  if (!process.stdin.isTTY) return (await rl.question(question)).trim();
  const orig = anyRl._writeToOutput;
  out.write(question);
  let muted = true;
  anyRl._writeToOutput = (s: string) => {
    if (!muted) orig?.call(rl, s);
  };
  try {
    return (await rl.question("")).trim();
  } finally {
    muted = false;
    anyRl._writeToOutput = orig;
    out.write("\n");
  }
}

export async function runSetup(opts: SetupOptions): Promise<number> {
  const existing = loadConfig({ configPath: opts.configPath });
  const ex = existing.config;
  const configPath = existing.savePath;
  let keys: SetupKeys = {};
  if (opts.keysStdin) keys = parseKeyLines(await readAllStdin());

  let baseUrl = cleanValue(opts.baseUrl) ?? ex.baseUrl;
  let proxyUrl = cleanValue(opts.proxyUrl) ?? ex.proxyUrl;
  let mcpUrl = cleanValue(opts.mcpUrl) ?? ex.mcpUrl;
  let sseUrl = cleanValue(opts.sseUrl) ?? ex.sseUrl;
  let apiKey = keys.apiKey ?? ex.apiKey;
  // A reused API key is not a separate MCP key: never store it as one.
  let mcpKey = keys.mcpKey ?? (existing.sources.mcpKey === "apiKey" ? undefined : ex.mcpKey);
  let manageKey = keys.manageKey ?? ex.manageKey;
  let profile = cleanValue(opts.profile) ?? ex.toolProfile;
  let defaultModel = cleanValue(opts.defaultModel) ?? ex.defaultModel;
  const fallbackModels = opts.fallbackModels !== undefined ? splitList(opts.fallbackModels) : ex.fallbackModels;
  const mcpMode = cleanValue(opts.mcpMode) ?? ex.mcpMode;

  if (!opts.nonInteractive) {
    if (!process.stdin.isTTY) {
      process.stderr.write(
        "setup needs an interactive terminal. On Windows, run it in Windows Terminal or cmd.exe. For scripts use --non-interactive (keys from env or --keys-stdin).\n",
      );
      return 2;
    }
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    try {
      process.stdout.write(`${BRIDGE_NAME} setup. Config file: ${configPath}\nPress Enter to keep a shown value.\n\n`);
      for (;;) {
        const b = await askPrefilled(rl, "Server address (IP, IP:port or URL): ", baseUrl);
        try {
          deriveEndpoints(b);
          if (b !== baseUrl) {
            // A new base re-derives the URLs unless the user edits them below.
            proxyUrl = mcpUrl = sseUrl = undefined;
          }
          baseUrl = b;
          break;
        } catch (e) {
          process.stdout.write(`  ${(e as Error).message}\n`);
        }
      }
      const d = deriveEndpoints(baseUrl, { proxyUrl, mcpStreamUrl: mcpUrl, mcpSseUrl: sseUrl });
      process.stdout.write("\nDerived URLs (edit if your server differs):\n");
      proxyUrl = await askPrefilled(rl, "  LLM proxy (OpenAI API) URL: ", d.proxyUrl);
      mcpUrl = await askPrefilled(rl, "  MCP Streamable HTTP URL:    ", d.mcpStreamUrl);
      sseUrl = await askPrefilled(rl, "  MCP SSE-path URL:           ", d.mcpSseUrl);
      process.stdout.write(
        "\nKeys are not shown while you type. Enter keeps the current value; type - to clear an optional key.\n" +
          "API key: used for chat and model lists, and for MCP unless you give a separate MCP key.\n" +
          "Create it in the OmniRoute dashboard under API Keys, with the mcp:connect scope and read scopes.\n" +
          "Do not use a manage key here. Key guide: " + KEYS_URL + "\n",
      );
      const pk = await askHidden(rl, `  API key${apiKey ? ` [${maskKey(apiKey)}]` : ""}: `);
      if (pk === "-") apiKey = undefined;
      else if (pk) apiKey = pk;
      const mk = await askHidden(rl, `  Separate MCP key (optional; blank = reuse the API key)${mcpKey ? ` [${maskKey(mcpKey)}]` : ""}: `);
      if (mk === "-") mcpKey = undefined;
      else if (mk) mcpKey = mk;
      process.stdout.write("  Management key: only for the management-only read tools and `limits apply`; never needed for normal use, never used for write tools.\n");
      const gk = await askHidden(rl, `  Management key (optional)${manageKey ? ` [${maskKey(manageKey)}]` : ""}: `);
      if (gk === "-") manageKey = undefined;
      else if (gk) manageKey = gk;
      for (;;) {
        const p = (await askPrefilled(rl, `\nTool profile (${TOOL_PROFILES.filter((x) => x !== "none").join("/")}): `, profile)).toLowerCase();
        if ((TOOL_PROFILES as string[]).includes(p)) {
          profile = p as typeof profile;
          break;
        }
        process.stdout.write("  read = look only (default); standard = + search/chat/skills; admin = + changes; full = + deletes.\n");
      }
      const m = await askPrefilled(rl, `Default model for ${CHAT_TOOL_NAME} (optional): `, defaultModel);
      defaultModel = m || undefined;
    } finally {
      rl.close();
    }
  } else if (!baseUrl) {
    process.stderr.write(`--base-url (or ${ENV.baseUrl}) is required with --non-interactive.\n`);
    return 2;
  }

  registerSecret(apiKey);
  registerSecret(mcpKey);
  registerSecret(manageKey);
  const file = buildConfigFile({
    baseUrl: baseUrl!,
    proxyUrl,
    mcpUrl,
    sseUrl,
    mcpMode,
    apiKey,
    mcpKey,
    manageKey,
    toolProfile: profile,
    defaultModel,
    fallbackModels,
    keep: existingExtras(existing),
  });

  let code = 0;
  if (!opts.noDoctor) {
    const candidate: LoadedConfig = loadConfig({ env: {}, configPath, readFile: () => JSON.stringify(file) });
    process.stdout.write("\nChecking the connection…\n");
    const report = await runDoctor(candidate);
    process.stdout.write(formatReport(report) + "\n");
    if (!report.ok) {
      code = 1;
      if (!opts.nonInteractive) {
        const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
        const a = (await rl.question("Problems found. Save anyway? [y/N] ")).trim().toLowerCase();
        rl.close();
        if (a !== "y" && a !== "yes") {
          process.stdout.write("Not saved.\n");
          return 1;
        }
      }
    }
  }

  if (opts.dryRun) {
    process.stdout.write(`\nWould write ${configPath}:\n${JSON.stringify({ ...file, apiKey: file.apiKey && maskKey(String(file.apiKey)), mcpKey: file.mcpKey && maskKey(String(file.mcpKey)), manageKey: file.manageKey && maskKey(String(file.manageKey)) }, null, 2)}\n`);
  } else {
    const unreadable = existing.configFileFound && existing.warnings.some((w) => w.startsWith(`Config file ${configPath} is`));
    if (unreadable && existsSync(configPath)) {
      // The old file could not be parsed, so nothing from it was kept: save a private copy first.
      const bak = `${configPath}.bak-${new Date().toISOString().replace(/[:.]/g, "-")}`;
      copyFileSync(configPath, bak);
      if (process.platform !== "win32") chmodSync(bak, 0o600);
      process.stdout.write(`\nThe existing config file could not be read; it was copied to ${bak} before being replaced.`);
    }
    process.stdout.write("\n" + writeConfigFile(configPath, file) + "\n");
  }
  if (opts.printEnv) {
    process.stdout.write("\nEnvironment variables for agents that take env instead of the config file:\n" + envLines(file, Boolean(opts.revealKeys)).join("\n") + "\n");
  }
  return code;
}

/** Keep settings setup does not ask about (allow/deny globs, timeout, …). */
function existingExtras(l: LoadedConfig): ConfigFile {
  const keep: ConfigFile = {};
  if (l.sources.toolAllow === "file") keep.toolAllow = l.config.toolAllow;
  if (l.sources.toolDeny === "file") keep.toolDeny = l.config.toolDeny;
  if (l.sources.timeoutMs === "file") keep.timeoutMs = l.config.timeoutMs;
  if (l.sources.stripAdditionalProperties === "file") keep.stripAdditionalProperties = l.config.stripAdditionalProperties;
  if (l.sources.logLevel === "file") keep.logLevel = l.config.logLevel;
  if (l.sources.skillTools === "file") keep.skillTools = l.config.skillTools;
  if (l.sources.showUpstreamSkillTools === "file") keep.showUpstreamSkillTools = l.config.showUpstreamSkillTools;
  if (l.sources.maxResponseBytes === "file") keep.maxResponseBytes = l.config.maxResponseBytes;
  if (l.sources.maxResultBytes === "file") keep.maxResultBytes = l.config.maxResultBytes;
  if (l.sources.chatBudgetMs === "file") keep.chatBudgetMs = l.config.chatBudgetMs;
  return keep;
}
