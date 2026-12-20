#!/usr/bin/env node
// Installs the OmniRoute MCP bridge and skill for OpenCode and merges our entries into the user's opencode.json.
// Usage: node install-opencode.mjs [--dry-run] [--uninstall] [--shape v1|v2] [--config <file>] [--project]
//        [--register-provider --base-url <addr> [--model <id>]...] [--force]
// Never prints API keys (it never reads them).
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, copyFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { applyInstall, applyUninstall, mcpEntry, parseConfigText, providerEntry } from "./install-lib.mjs";
import { envSetting, normalizeBase } from "./plugin/derive.mjs";
import { BRAND } from "../brand.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const FLAGS = ["--dry-run", "--uninstall", "--project", "--register-provider", "--force", "--help", "-h"];
const OPTIONS = ["--shape", "--config", "--base-url", "--model"];
const usageError = (m) => { console.error(`${m}. Run with --help for the options.`); process.exit(1); };
for (let i = 0; i < args.length; i++) {
  if (FLAGS.includes(args[i])) continue;
  if (!OPTIONS.includes(args[i])) usageError(`Unknown argument: ${args[i]}`);
  const value = args[i + 1];
  if (value === undefined || value.startsWith("--")) usageError(`${args[i]} needs a value`);
  if (args[i] === "--shape" && value !== "v1" && value !== "v2") usageError("--shape must be v1 or v2");
  i++;
}
const flag = (n) => args.includes(n);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const optAll = (n) => args.flatMap((a, i) => (a === n && args[i + 1] ? [args[i + 1]] : []));

if (flag("--help") || flag("-h")) {
  console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 5).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
  process.exit(0);
}

const dry = flag("--dry-run");
const configDir = flag("--project") ? join(process.cwd(), ".opencode") : join(homedir(), ".config", "opencode");
let configPath = opt("--config");
if (!configPath) configPath = ["opencode.json", "opencode.jsonc"].map((f) => join(configDir, f)).find(existsSync) ?? join(configDir, "opencode.json");
configPath = resolve(configPath);
const installDir = join(dirname(configPath), BRAND.slug);
const bundleSrc = join(here, "server", BRAND.bundleFile);
const skillSrc = join(here, "skills", BRAND.skillName);
const bundleDst = join(installDir, BRAND.bundleFile);
const skillDst = join(dirname(configPath), "skills", BRAND.skillName);
const say = (m) => console.log((dry ? "[dry-run] " : "") + m);

if (!flag("--uninstall") && !(existsSync(bundleSrc) && existsSync(skillSrc))) {
  console.error(`The plugin files are not next to this script (${here}). Nothing was changed. Unzip the whole plugin folder and run the script from it.`);
  process.exit(1);
}

let cfg = {};
if (existsSync(configPath)) {
  const parsed = parseConfigText(readFileSync(configPath, "utf8"));
  if (!parsed.ok) {
    console.error(`Cannot safely edit ${configPath}: ${parsed.reason}`);
    if (!flag("--uninstall")) {
      console.error("Add this to it by hand (V2 shape; see opencode.snippet.json / opencode.v1.snippet.json):\n");
      console.error(JSON.stringify({ mcp: { servers: { [BRAND.serverKey]: mcpEntry("v2", bundleDst.replace(/\\/g, "/")) } } }, null, 2));
      console.error(`\nThen copy ${join(here, "server", BRAND.bundleFile)} to ${bundleDst}.`);
    }
    process.exit(2);
  }
  cfg = parsed.config;
}

let result;
try {
  if (flag("--uninstall")) {
    result = applyUninstall(cfg);
  } else {
    let provider;
    if (flag("--register-provider")) {
      const base = normalizeBase(opt("--base-url") ?? envSetting(process.env, "BASE_URL"));
      if (!base) { console.error(`--register-provider needs --base-url <address> (or ${BRAND.env.BASE_URL}).`); process.exit(1); }
      provider = { baseURL: base.replace(/\/v1$/i, "") + "/v1", models: optAll("--model") };
    }
    result = applyInstall(cfg, { shape: opt("--shape"), bundlePath: bundleDst.replace(/\\/g, "/"), provider, force: flag("--force") });
  }
} catch (e) { console.error(e.message); process.exit(1); }

if (!result.changes.length) { say("Nothing to change."); process.exit(0); }
say(`${flag("--uninstall") ? "Removing" : "Setting"}: ${result.changes.join(", ")} in ${configPath}`);
if (dry) { console.log(JSON.stringify(result.config, null, 2)); process.exit(0); }

mkdirSync(dirname(configPath), { recursive: true });
// Copy first: the config must never point to files that are not there.
if (!flag("--uninstall")) {
  mkdirSync(installDir, { recursive: true });
  cpSync(bundleSrc, bundleDst);
  cpSync(skillSrc, skillDst, { recursive: true });
}
if (existsSync(configPath)) {
  const bak = `${configPath}.bak-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  copyFileSync(configPath, bak);
  say(`Backup: ${bak}`);
}
const tmp = `${configPath}.${randomBytes(4).toString("hex")}.tmp`;
// Keep the original file's permissions: opencode.json may hold provider keys and be 0600.
const mode = existsSync(configPath) ? statSync(configPath).mode & 0o777 : 0o644;
writeFileSync(tmp, JSON.stringify(result.config, null, 2) + "\n", { mode, flag: "wx" });
if (process.platform !== "win32") chmodSync(tmp, mode);
renameSync(tmp, configPath);

if (flag("--uninstall")) {
  rmSync(installDir, { recursive: true, force: true });
  rmSync(skillDst, { recursive: true, force: true });
  say("Removed bridge and skill copies.");
} else {
  say(`Installed bridge to ${bundleDst} and skill to ${skillDst}.`);
  say(
    `Next: set ${BRAND.env.BASE_URL} and the API key ${BRAND.env.API_KEY} (optional: ${BRAND.env.MCP_KEY}, ${BRAND.env.MANAGE_KEY}) ` +
      `in the environment OpenCode starts from, or run: node "${bundleDst}" setup`,
  );
}
