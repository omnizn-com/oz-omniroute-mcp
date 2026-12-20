/**
 * Configuration loading.
 *
 * Precedence per field: environment variable, then config file, then derived default.
 * Platform user-config (Claude Code userConfig, MCPB user_config, Antigravity
 * variables, …) reaches the bridge as environment variables, so it counts as env.
 * The config file exists for hosts that cannot prompt (Cowork) and for `setup`.
 *
 * Empty strings count as unset everywhere, because several hosts cannot leave an
 * optional field out and pass "" instead. Unresolved host placeholders such as
 * "${user_config.mcp_key}" or "{env:X}" also count as unset: Claude Code passes
 * the literal text when a variable is missing.
 *
 * Keys are never accepted as command-line arguments (they would show in the
 * process list); only env or the config file carry them.
 */
import { readFileSync, existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { deriveEndpoints, type Endpoints, type EndpointOverrides } from "./urls.js";
import { maskKey } from "./log.js";
import { CONFIG_DIR, envName } from "./brand.js";

/** Environment variable suffix of every setting; the full name is ENV_PREFIX + suffix (brand.json). */
export const ENV_SUFFIX = {
  baseUrl: "BASE_URL",
  proxyUrl: "PROXY_URL",
  mcpUrl: "MCP_URL",
  sseUrl: "SSE_URL",
  mcpMode: "MCP_MODE",
  apiKey: "API_KEY",
  mcpKey: "MCP_KEY",
  manageKey: "MANAGE_KEY",
  toolProfile: "TOOL_PROFILE",
  toolAllow: "TOOL_ALLOW",
  toolDeny: "TOOL_DENY",
  timeoutMs: "TIMEOUT_MS",
  defaultModel: "DEFAULT_MODEL",
  fallbackModels: "FALLBACK_MODELS",
  stripAdditionalProperties: "STRIP_ADDITIONAL_PROPERTIES",
  logLevel: "LOG_LEVEL",
  skillTools: "SKILL_TOOLS",
  showUpstreamSkillTools: "SHOW_UPSTREAM_SKILL_TOOLS",
  skillPrompts: "SKILL_PROMPTS",
  maxResponseBytes: "MAX_RESPONSE_BYTES",
  maxResultBytes: "MAX_RESULT_BYTES",
  chatBudgetMs: "CHAT_BUDGET_MS",
  providerPlans: "PROVIDER_PLANS",
  fileRoots: "FILE_ROOTS",
  fileMaxBytes: "FILE_MAX_BYTES",
  filesMaxTotal: "FILES_MAX_TOTAL",
} as const;

export type ConfigField = keyof typeof ENV_SUFFIX;

const mapNames = (f: (s: string) => string) =>
  Object.fromEntries(Object.entries(ENV_SUFFIX).map(([k, v]) => [k, f(v)])) as { readonly [K in ConfigField]: string };

/** Full environment variable name of every setting: ENV_PREFIX + suffix. */
export const ENV = mapNames(envName);

/** Points at an alternative config file. */
export const CONFIG_PATH_ENV = envName("CONFIG");
/** Management key: only for the management-only read tools and `limits apply` (never for write tools). */
export const MANAGE_KEY_ENV = ENV.manageKey;

export type McpMode = "auto" | "stream" | "sse";
export type ToolProfile = "none" | "read" | "standard" | "admin" | "full";
export const TOOL_PROFILES: ToolProfile[] = ["none", "read", "standard", "admin", "full"];
/** catalog: <prefix>skill_list + <prefix>skill_read; per-skill: also one tool per skill; off: no skill tools, prompts or resources. */
export type SkillToolsMode = "catalog" | "per-skill" | "off";
/** auto: hide upstream skill_* tools where they return no text (OmniRoute < 3.8.56, or a failed call). */
export type ShowUpstreamSkillTools = "auto" | "show" | "hide";

export const DEFAULT_TIMEOUT_MS = 120_000;
export const MIN_TIMEOUT_MS = 1_000;
/** Largest single upstream MCP response (a JSON body or one SSE message) the bridge reads. */
export const DEFAULT_MAX_RESPONSE_BYTES = 8 * 1_048_576;
export const MIN_MAX_RESPONSE_BYTES = 65_536;
/** Most text of one tool result forwarded to the agent; the rest is cut with a notice. */
export const DEFAULT_MAX_RESULT_BYTES = 256 * 1024;
export const MIN_MAX_RESULT_BYTES = 1_024;
/** Overall time for one chat tool call across all models and retries; below Codex's 130 s tool timeout. */
export const DEFAULT_CHAT_BUDGET_MS = 110_000;
/** Largest single file, and all files together, that one chat call may send. */
export const DEFAULT_FILE_MAX_BYTES = 256 * 1024;
export const DEFAULT_FILES_MAX_TOTAL = 1_048_576;

export interface BridgeConfig {
  baseUrl?: string;
  proxyUrl?: string;
  mcpUrl?: string;
  sseUrl?: string;
  mcpMode: McpMode;
  apiKey?: string;
  /** Falls back to apiKey when not set anywhere (sources.mcpKey is then "apiKey"). */
  mcpKey?: string;
  /** Optional. Used only for the management-only read tools (NEEDS_MANAGE_KEY) and `limits apply`. */
  manageKey?: string;
  toolProfile: ToolProfile;
  toolAllow: string[];
  toolDeny: string[];
  timeoutMs: number;
  defaultModel?: string;
  fallbackModels: string[];
  stripAdditionalProperties: boolean;
  logLevel?: string;
  skillTools: SkillToolsMode;
  showUpstreamSkillTools: ShowUpstreamSkillTools;
  /** Offer one MCP prompt per installed skill. */
  skillPrompts: boolean;
  maxResponseBytes: number;
  maxResultBytes: number;
  chatBudgetMs: number;
  /** Raw "Provider plans" setting, e.g. "google=bundled:Pro, groq=free"; parsed by profile.ts. */
  providerPlans?: string;
  /** Folders the chat and work-log tools may use, separated by commas or semicolons; parsed by files.ts. */
  fileRoots?: string;
  fileMaxBytes: number;
  filesMaxTotal: number;
}

export interface LoadedConfig {
  config: BridgeConfig;
  /** Where each field's value came from. "apiKey": the MCP key reuses the API key. */
  sources: Record<ConfigField, ConfigSource>;
  /** Derived endpoints, or undefined when no address is configured. */
  endpoints?: Endpoints;
  endpointError?: string;
  /** The config file that was read (or, when none was found, the default location). */
  configPath: string;
  configFileFound: boolean;
  /** Where `setup` saves: the explicit path, else the current default location. */
  savePath: string;
  warnings: string[];
}

export type ConfigSource = "env" | "file" | "default" | "apiKey";

const stringOrList = z.union([z.string(), z.array(z.string())]);

/** Shape of config.json. Field names match BridgeConfig. */
export const ConfigFileSchema = z.object({
  baseUrl: z.string().optional(),
  proxyUrl: z.string().optional(),
  mcpUrl: z.string().optional(),
  sseUrl: z.string().optional(),
  mcpMode: z.string().optional(),
  apiKey: z.string().optional(),
  mcpKey: z.string().optional(),
  manageKey: z.string().optional(),
  toolProfile: z.string().optional(),
  toolAllow: stringOrList.optional(),
  toolDeny: stringOrList.optional(),
  timeoutMs: z.union([z.number(), z.string()]).optional(),
  defaultModel: z.string().optional(),
  fallbackModels: stringOrList.optional(),
  stripAdditionalProperties: z.union([z.boolean(), z.string()]).optional(),
  logLevel: z.string().optional(),
  skillTools: z.string().optional(),
  showUpstreamSkillTools: z.union([z.boolean(), z.string()]).optional(),
  skillPrompts: z.union([z.boolean(), z.string()]).optional(),
  maxResponseBytes: z.union([z.number(), z.string()]).optional(),
  maxResultBytes: z.union([z.number(), z.string()]).optional(),
  chatBudgetMs: z.union([z.number(), z.string()]).optional(),
  providerPlans: stringOrList.optional(),
  fileRoots: stringOrList.optional(),
  fileMaxBytes: z.union([z.number(), z.string()]).optional(),
  filesMaxTotal: z.union([z.number(), z.string()]).optional(),
});
export type ConfigFile = z.infer<typeof ConfigFileSchema>;

const KNOWN_FILE_KEYS = new Set(Object.keys(ConfigFileSchema.shape));

/**
 * Treat "", whitespace, a lone "-" and unresolved host placeholders as unset.
 * "-" exists for setup dialogs that refuse an empty optional field (Antigravity).
 */
export function cleanValue(v: unknown): string | undefined {
  if (v === undefined || v === null) return undefined;
  const t = String(v).trim();
  if (t === "" || t === "-") return undefined;
  if (isPlaceholder(t)) return undefined;
  return t;
}

export function isPlaceholder(t: string): boolean {
  return /^\$\{[^}]*\}$/.test(t) || /^\{env:[^}]*\}$/.test(t) || /^\$[A-Z_][A-Z0-9_]*$/.test(t);
}

/** Split a comma/whitespace/newline separated list. */
export function splitList(v: string | string[] | undefined): string[] {
  if (v === undefined) return [];
  const parts = Array.isArray(v) ? v : v.split(/[\s,]+/);
  return parts.map((p) => p.trim()).filter((p) => p !== "" && !isPlaceholder(p));
}

export interface PathContext {
  env: NodeJS.ProcessEnv;
  platform: NodeJS.Platform;
  home: string;
}

const defaultCtx = (): PathContext => ({ env: process.env, platform: process.platform, home: homedir() });

/** The config file named by the CONFIG environment variable, if any. */
export function configPathOverride(env: NodeJS.ProcessEnv): string | undefined {
  return cleanValue(env[CONFIG_PATH_ENV]);
}

function configDirRoot(ctx: PathContext): string {
  if (ctx.platform === "win32") return cleanValue(ctx.env.APPDATA) ?? join(ctx.home, "AppData", "Roaming");
  return cleanValue(ctx.env.XDG_CONFIG_HOME) ?? join(ctx.home, ".config");
}

/** `%APPDATA%\<configDir>\config.json` on Windows, `$XDG_CONFIG_HOME/<configDir>/config.json` elsewhere, or the CONFIG variable. */
export function defaultConfigPath(ctx: PathContext = defaultCtx()): string {
  return configPathOverride(ctx.env) ?? join(configDirRoot(ctx), CONFIG_DIR, "config.json");
}

export interface LoadOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  home?: string;
  /** Explicit path (CLI --config). Wins over the CONFIG variable. */
  configPath?: string;
  /** Injected for tests. Returns undefined when the file does not exist. */
  readFile?: (path: string) => string | undefined;
  /** Injected for tests: POSIX permission bits of the config file. */
  fileMode?: (path: string) => number | undefined;
}

function defaultFileMode(path: string): number | undefined {
  try {
    return statSync(path).mode & 0o777;
  } catch {
    return undefined;
  }
}

function defaultReadFile(path: string): string | undefined {
  if (!existsSync(path)) return undefined;
  return readFileSync(path, "utf8");
}

export function loadConfig(opts: LoadOptions = {}): LoadedConfig {
  const env = opts.env ?? process.env;
  const ctx: PathContext = { env, platform: opts.platform ?? process.platform, home: opts.home ?? homedir() };
  const savePath = opts.configPath ?? defaultConfigPath(ctx);
  const configPath = savePath;
  const readFile = opts.readFile ?? defaultReadFile;
  const warnings: string[] = [];

  let file: ConfigFile = {};
  let configFileFound = false;
  const tryRead = (path: string) => {
    try {
      return readFile(path);
    } catch (e) {
      warnings.push(`Could not read config file ${path}: ${(e as Error).message}`);
      return undefined;
    }
  };
  let configFileBroken = false;
  const rawText = tryRead(configPath);
  if (rawText !== undefined) {
    configFileFound = true;
    try {
      const json: unknown = JSON.parse(rawText);
      const parsed = ConfigFileSchema.safeParse(json);
      if (!parsed.success) {
        configFileBroken = true;
        warnings.push(`Config file ${configPath} is invalid and was ignored (file access is off until it is fixed): ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
      } else {
        file = parsed.data;
        if ((cleanValue(file.apiKey) || cleanValue(file.mcpKey) || cleanValue(file.manageKey)) && ctx.platform !== "win32") {
          const mode = (opts.fileMode ?? (opts.readFile ? () => undefined : defaultFileMode))(configPath);
          if (mode !== undefined && (mode & 0o077) !== 0) {
            warnings.push(
              `Config file ${configPath} holds keys but other users can read it (mode ${mode.toString(8).padStart(3, "0")}). Run: chmod 600 "${configPath}"`,
            );
          }
        }
        if (json && typeof json === "object") {
          const unknown = Object.keys(json).filter((k) => !KNOWN_FILE_KEYS.has(k));
          if (unknown.length) warnings.push(`Config file has unknown keys (ignored): ${unknown.join(", ")}`);
        }
      }
    } catch (e) {
      configFileBroken = true;
      warnings.push(`Config file ${configPath} is not valid JSON and was ignored (file access is off until it is fixed): ${(e as Error).message}`);
    }
  }

  for (const name of Object.values(ENV)) {
    const raw = env[name]?.trim();
    if (raw && isPlaceholder(raw)) {
      warnings.push(`${name} contains an unresolved placeholder (${raw}); treated as unset. Check the agent's plugin settings.`);
    }
  }

  const sources = {} as LoadedConfig["sources"];
  const pick = (field: ConfigField): string | string[] | boolean | number | undefined => {
    const fromEnv = cleanValue(env[ENV[field]]);
    if (fromEnv !== undefined) {
      sources[field] = "env";
      return fromEnv;
    }
    const fv = (file as Record<string, unknown>)[field];
    const fromFile = Array.isArray(fv) ? (fv.length ? (fv as string[]) : undefined) : typeof fv === "number" || typeof fv === "boolean" ? fv : cleanValue(fv);
    if (fromFile !== undefined) {
      sources[field] = "file";
      return fromFile as string | string[] | number | boolean;
    }
    sources[field] = "default";
    return undefined;
  };
  const str = (f: ConfigField) => {
    const v = pick(f);
    return v === undefined ? undefined : String(v);
  };

  const mcpModeRaw = str("mcpMode")?.toLowerCase();
  let mcpMode: McpMode = "auto";
  if (mcpModeRaw) {
    const norm = mcpModeRaw === "streamable-http" || mcpModeRaw === "http" ? "stream" : mcpModeRaw;
    if (norm === "auto" || norm === "stream" || norm === "sse") mcpMode = norm;
    else warnings.push(`${ENV.mcpMode}="${mcpModeRaw}" is not auto|stream|sse; using auto.`);
  }

  const profileRaw = str("toolProfile")?.toLowerCase();
  let toolProfile: ToolProfile = "read";
  if (profileRaw) {
    if ((TOOL_PROFILES as string[]).includes(profileRaw)) toolProfile = profileRaw as ToolProfile;
    else warnings.push(`${ENV.toolProfile}="${profileRaw}" is not one of ${TOOL_PROFILES.join("|")}; using read.`);
  }

  const timeoutRaw = pick("timeoutMs");
  let timeoutMs = DEFAULT_TIMEOUT_MS;
  if (timeoutRaw !== undefined) {
    const n = Number(timeoutRaw);
    if (Number.isFinite(n) && n >= MIN_TIMEOUT_MS) timeoutMs = Math.floor(n);
    else warnings.push(`${ENV.timeoutMs}="${String(timeoutRaw)}" must be a number ≥ ${MIN_TIMEOUT_MS}; using ${DEFAULT_TIMEOUT_MS}.`);
  }

  const intField = (field: ConfigField, def: number, min: number): number => {
    const raw = pick(field);
    if (raw === undefined) return def;
    const n = Number(raw);
    if (Number.isFinite(n) && n >= min) return Math.floor(n);
    warnings.push(`${ENV[field]}="${String(raw)}" must be a number ≥ ${min}; using ${def}.`);
    return def;
  };
  const maxResponseBytes = intField("maxResponseBytes", DEFAULT_MAX_RESPONSE_BYTES, MIN_MAX_RESPONSE_BYTES);
  const maxResultBytes = intField("maxResultBytes", DEFAULT_MAX_RESULT_BYTES, MIN_MAX_RESULT_BYTES);
  const chatBudgetMs = intField("chatBudgetMs", DEFAULT_CHAT_BUDGET_MS, MIN_TIMEOUT_MS);
  const fileMaxBytes = intField("fileMaxBytes", DEFAULT_FILE_MAX_BYTES, 1);
  const filesMaxTotal = intField("filesMaxTotal", DEFAULT_FILES_MAX_TOTAL, 1);

  const stripRaw = pick("stripAdditionalProperties");
  const stripAdditionalProperties = stripRaw === undefined ? false : /^(1|true|yes|on)$/i.test(String(stripRaw));

  const skillRaw = str("skillTools")?.toLowerCase().replace(/[_\s]/g, "-");
  let skillTools: SkillToolsMode = "catalog";
  if (skillRaw) {
    const norm = skillRaw === "perskill" || skillRaw === "per-tool" || skillRaw === "tools" ? "per-skill" : skillRaw === "none" || skillRaw === "false" || skillRaw === "0" ? "off" : skillRaw;
    if (norm === "catalog" || norm === "per-skill" || norm === "off") skillTools = norm;
    else warnings.push(`${ENV.skillTools}="${skillRaw}" is not catalog|per-skill|off; using catalog.`);
  }

  const showRaw = pick("showUpstreamSkillTools");
  let showUpstreamSkillTools: ShowUpstreamSkillTools = "auto";
  if (showRaw !== undefined) {
    const v = String(showRaw).toLowerCase();
    if (/^(1|true|yes|on|show)$/.test(v)) showUpstreamSkillTools = "show";
    else if (/^(0|false|no|off|hide)$/.test(v)) showUpstreamSkillTools = "hide";
    else if (v !== "auto") warnings.push(`${ENV.showUpstreamSkillTools}="${v}" is not auto, show or hide; using auto.`);
  }

  const promptsRaw = pick("skillPrompts");
  const skillPrompts = promptsRaw === undefined || !/^(0|false|no|off|hide)$/i.test(String(promptsRaw));

  const config: BridgeConfig = {
    baseUrl: str("baseUrl"),
    proxyUrl: str("proxyUrl"),
    mcpUrl: str("mcpUrl"),
    sseUrl: str("sseUrl"),
    mcpMode,
    apiKey: str("apiKey"),
    mcpKey: str("mcpKey"),
    manageKey: str("manageKey"),
    toolProfile,
    toolAllow: splitList(pick("toolAllow") as string | string[] | undefined),
    toolDeny: splitList(pick("toolDeny") as string | string[] | undefined),
    timeoutMs,
    defaultModel: str("defaultModel"),
    fallbackModels: splitList(pick("fallbackModels") as string | string[] | undefined),
    stripAdditionalProperties,
    logLevel: str("logLevel"),
    skillTools,
    showUpstreamSkillTools,
    skillPrompts,
    maxResponseBytes,
    maxResultBytes,
    chatBudgetMs,
    providerPlans: listOrText(pick("providerPlans")),
    // A broken config file may have restricted file access, so it must not fall back to the default folder.
    fileRoots: listOrText(pick("fileRoots")) ?? (configFileBroken ? "off" : undefined),
    fileMaxBytes,
    filesMaxTotal,
  };

  // One key for proxy and MCP is the normal case: a blank MCP key reuses the API key.
  // A separate MCP key equal to the API key is the same case: some setup dialogs
  // (Antigravity) insist on a value, and people paste the API key again.
  if (config.apiKey !== undefined && (config.mcpKey === undefined || config.mcpKey === config.apiKey)) {
    config.mcpKey = config.apiKey;
    sources.mcpKey = "apiKey";
  }
  // A management key equal to the MCP key adds nothing: the MCP session already uses that key.
  if (config.manageKey !== undefined && config.manageKey === config.mcpKey) {
    config.manageKey = undefined;
    sources.manageKey = "default";
    warnings.push("The management key is the same as the MCP key, so it is ignored. Leave it blank (or -) unless you have a separate key with the manage scope.");
  }

  let endpoints: Endpoints | undefined;
  let endpointError: string | undefined;
  try {
    endpoints = deriveEndpoints(config.baseUrl, endpointOverrides(config));
  } catch (e) {
    endpointError = (e as Error).message;
  }

  return { config, sources, endpoints, endpointError, configPath, configFileFound, savePath, warnings };
}

/** A list setting kept as one comma-separated string (entries may contain spaces). */
function listOrText(v: string | string[] | boolean | number | undefined): string | undefined {
  if (v === undefined) return undefined;
  return Array.isArray(v) ? v.join(", ") : String(v);
}

export function endpointOverrides(c: Pick<BridgeConfig, "proxyUrl" | "mcpUrl" | "sseUrl">): EndpointOverrides {
  return { proxyUrl: c.proxyUrl, mcpStreamUrl: c.mcpUrl, mcpSseUrl: c.sseUrl };
}

/** Config with keys masked, safe to print. */
export function redactConfig(c: BridgeConfig): Record<string, unknown> {
  return {
    ...c,
    apiKey: c.apiKey ? maskKey(c.apiKey) : undefined,
    mcpKey: c.mcpKey ? maskKey(c.mcpKey) : undefined,
    manageKey: c.manageKey ? maskKey(c.manageKey) : undefined,
  };
}
