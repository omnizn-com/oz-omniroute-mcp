#!/usr/bin/env node
// Installs the OmniRoute MCP bridge into Codex: merges ONE managed block into config.toml
// ([mcp_servers.<slug>]) and copies the skill to ~/.agents/skills/<skill>. Names come from brand.mjs.
// No dependencies. Never reads or prints keys.
// Uninstall and reinstall replace the skill folder, so local edits to the installed skill are lost.
import { cpSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BRAND } from "../brand.mjs";

const MARKER = BRAND.slug;
export const START = `# >>> ${MARKER} (managed block; re-run install-codex.mjs to update) >>>`;
export const END = `# <<< ${MARKER} <<<`;
// Every bridge setting, then the variables the bridge needs to find its config file.
export const ENV_VARS = [...BRAND.allEnvNames, "APPDATA", "XDG_CONFIG_HOME"];

export function buildBlock(bundlePath) {
  const p = bundlePath.replace(/\\/g, "/");
  return [
    START,
    `[mcp_servers.${BRAND.serverKey}]`,
    'command = "node"',
    `args = [${JSON.stringify(p)}, "serve"]`,
    `env_vars = [${ENV_VARS.map((v) => JSON.stringify(v)).join(", ")}]`,
    "startup_timeout_sec = 30",
    "tool_timeout_sec = 130",
    "enabled = true",
    END,
  ];
}

const splitLines = (t) => { const eol = t.includes("\r\n") ? "\r\n" : "\n"; const lines = t === "" ? [] : t.split(/\r?\n/); if (lines.length && lines[lines.length - 1] === "") lines.pop(); return { eol, lines }; };
const headerName = (l) => {
  const m = /^\s*\[\[?\s*([^\]]+?)\s*\]\]?\s*(#.*)?$/.exec(l);
  return m ? m[1].replace(/["'\s]/g, "") : null;
};
const tableOf = (key) => (n) => n === `mcp_servers.${key}` || n.startsWith(`mcp_servers.${key}.`);
const isOurs = tableOf(BRAND.serverKey);

/** [start, end] of our managed block, null when absent. Throws when the markers are unbalanced (a hand
 *  edit): splicing from a lone start marker to a later end marker would delete the user's own lines. */
export function findMarkers(lines) {
  const name = MARKER;
  const owns = isOurs;
  const starts = lines.flatMap((l, i) => (l.startsWith(`# >>> ${name} `) || l === `# >>> ${name}` ? [i] : []));
  const ends = lines.flatMap((l, i) => (l.startsWith(`# <<< ${name} `) || l === `# <<< ${name}` ? [i] : []));
  if (!starts.length && !ends.length) return null;
  if (starts.length !== 1 || ends.length !== 1 || ends[0] < starts[0]) {
    throw new Error(`config.toml has an incomplete or repeated ${name} managed block (a marker line was edited or removed). Fix or delete the marker lines by hand, then re-run.`);
  }
  const foreign = lines.slice(starts[0] + 1, ends[0]).map(headerName).find((n) => n !== null && !owns(n));
  if (foreign) throw new Error(`config.toml's ${name} managed block contains a table that is not ours ([${foreign}]); a marker was probably moved. Fix the marker lines by hand, then re-run.`);
  return [starts[0], ends[0]];
}

/** Insert or update our block. Returns { text, action: "inserted"|"updated"|"replaced-unmanaged" }. */
export function mergeToml(text, block) {
  const { eol, lines } = splitLines(text);
  const mk = findMarkers(lines);
  if (mk) {
    lines.splice(mk[0], mk[1] - mk[0] + 1, ...block);
    return { text: lines.join(eol) + eol, action: "updated" };
  }
  // unmanaged [mcp_servers.<slug>*] tables: replace in place
  let first = -1;
  const out = [];
  let skipping = false;
  for (const l of lines) {
    const n = headerName(l);
    if (n !== null) skipping = isOurs(n);
    if (skipping) { if (first < 0) first = out.length; continue; }
    out.push(l);
  }
  if (first >= 0) {
    out.splice(first, 0, ...block, "");
    return { text: out.join(eol).replace(/\s+$/, "") + eol, action: "replaced-unmanaged" };
  }
  while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
  if (lines.length) lines.push("");
  lines.push(...block);
  return { text: lines.join(eol) + eol, action: "inserted" };
}

/** Remove only our managed block. */
export function uninstallToml(text) {
  const { eol, lines } = splitLines(text);
  const mk = findMarkers(lines);
  if (!mk) return { text, action: "absent" };
  let [s, e] = mk;
  if (s > 0 && lines[s - 1].trim() === "") s--;
  lines.splice(s, e - s + 1);
  return { text: lines.length ? lines.join(eol) + eol : "", action: "removed" };
}

export const PROVIDER_SNIPPET = `# Optional: use your OmniRoute server as Codex's model provider. Codex custom providers
# speak the Responses API only, so check first that the server answers it:
#   curl -s -o /dev/null -w "%{http_code}\\n" -H "Authorization: Bearer $${BRAND.env.API_KEY}" http://HOST:20128/v1/responses
# 404 means the server has no Responses API: do not use this snippet. Any other code (often 400 or 405) means it exists.
# Put these at the top level of config.toml (before any [table]) / as a new table:
#   model = "<model-or-combo-id>"
#   model_provider = "${BRAND.serverKey}"
[model_providers.${BRAND.serverKey}]
name = "${BRAND.displayName}"
base_url = "http://HOST:20128/v1"
env_key = "${BRAND.env.API_KEY}"
wire_api = "responses"
`;

function parseArgs(argv) {
  const o = { dryRun: false, uninstall: false, skill: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") o.dryRun = true;
    else if (a === "--uninstall") o.uninstall = true;
    else if (a === "--no-skill") o.skill = false;
    else if (a === "--force") o.force = true;
    else if (a === "--codex-home") o.codexHome = argv[++i];
    else if (a === "--home") o.home = argv[++i];
    else if (a === "--help" || a === "-h") o.help = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  return o;
}

export function main(argv, log = console.log) {
  const o = parseArgs(argv);
  if (o.help) {
    log("usage: node install-codex.mjs [--dry-run] [--uninstall] [--no-skill] [--force] [--codex-home DIR] [--home DIR]");
    log("Run it from the unzipped plugin folder. Install and uninstall replace the installed skill folder; local edits to it are lost.");
    return 0;
  }
  const home = o.home || process.env.HOME || process.env.USERPROFILE || homedir();
  const codexHome = resolve(o.codexHome || process.env.CODEX_HOME || join(home, ".codex"));
  const cfg = join(codexHome, "config.toml");
  const stableBundle = join(codexHome, BRAND.slug, BRAND.bundleFile);
  const here = dirname(fileURLToPath(import.meta.url));
  const srcBundle = join(here, "plugins", BRAND.slug, "server", BRAND.bundleFile);
  const srcSkill = join(here, "plugins", BRAND.slug, "skills", BRAND.skillName);
  const skillDest = join(home, ".agents", "skills", BRAND.skillName);
  const dry = o.dryRun ? "[dry-run] " : "";
  const old = existsSync(cfg) ? readFileSync(cfg, "utf8") : "";

  if (o.uninstall) {
    const r = uninstallToml(old);
    log(`${dry}config.toml (${cfg}): ${r.action}`);
    if (!o.dryRun) {
      if (r.action === "removed") { backup(cfg); writeFileSync(cfg, r.text); }
      rmSync(dirname(stableBundle), { recursive: true, force: true });
      rmSync(skillDest, { recursive: true, force: true });
    }
    log(`${dry}removed ${dirname(stableBundle)} and ${skillDest}. Your saved bridge config file was left alone.`);
    return 0;
  }

  if (!existsSync(srcBundle)) { log(`bundle not found at ${srcBundle}; run this script from the built plugin directory`); return 1; }
  if (o.skill && !existsSync(srcSkill)) { log(`skill not found at ${srcSkill}; nothing was changed. Unzip the whole plugin folder and run this script from it, or pass --no-skill.`); return 1; }
  const r = mergeToml(old, buildBlock(stableBundle));
  if (r.action === "replaced-unmanaged" && !o.force) {
    log(`config.toml (${cfg}) already has an [mcp_servers.${BRAND.serverKey}] table that this installer did not write. Nothing was changed. Re-run with --force to replace it (a backup is kept), or rename yours.`);
    return 1;
  }
  log(`${dry}config.toml (${cfg}): ${r.action}`);
  log(`${dry}bundle -> ${stableBundle}`);
  if (o.skill) log(`${dry}skill  -> ${skillDest}`);
  if (o.dryRun) { log("--- managed block ---\n" + buildBlock(stableBundle).join("\n")); return 0; }
  mkdirSync(dirname(stableBundle), { recursive: true });
  copyFileSync(srcBundle, stableBundle);
  if (existsSync(cfg)) backup(cfg); else mkdirSync(codexHome, { recursive: true });
  writeFileSync(cfg, r.text);
  if (o.skill) { rmSync(skillDest, { recursive: true, force: true }); mkdirSync(dirname(skillDest), { recursive: true }); cpSync(srcSkill, skillDest, { recursive: true }); }
  log(`Done. Next: node "${stableBundle}" setup   (saves the address, the API key and the optional MCP / management keys), then restart Codex.`);
  return 0;
}

function backup(file) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  copyFileSync(file, `${file}.bak-${stamp}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(String(e.message || e)); process.exitCode = 1; }
}
