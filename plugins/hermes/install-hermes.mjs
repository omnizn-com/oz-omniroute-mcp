#!/usr/bin/env node
// Installs the OmniRoute MCP bridge into Hermes Agent: merges ONE managed block under `mcp_servers:` in
// config.yaml and copies the skill to <HERMES_HOME>/skills/<skill>. Names come from brand.mjs.
// No dependencies; never prints keys. Uninstall and reinstall replace the skill folder, so local edits are lost.
import { cpSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BRAND } from "../brand.mjs";

const MARKER = BRAND.slug;
const KEY = BRAND.serverKey;
export const START = `# >>> ${MARKER} (managed block; re-run install-hermes.mjs to update) >>>`;
export const END = `# <<< ${MARKER} <<<`;
// Hermes passes only the env keys listed here.
export const ENV_KEYS = BRAND.allEnvNames;

/** Lines of the managed block. created=true includes the `mcp_servers:` key itself. */
export function buildBlock(bundlePath, { created = false, indent = 2 } = {}) {
  const base = created ? 2 : indent;
  const p = (n) => " ".repeat(n);
  const k = created ? 2 : indent; // indent of "<key>:"
  const lines = [];
  if (created) lines.push("mcp_servers:");
  lines.push(
    `${p(k)}${KEY}:`,
    `${p(k + base)}command: node`,
    `${p(k + base)}args: [${JSON.stringify(bundlePath.replace(/\\/g, "/"))}, "serve"]`,
    `${p(k + base)}env:`,
    ...ENV_KEYS.map((e) => `${p(k + 2 * base)}${e}: "\${${e}}"`),
    `${p(k + base)}timeout: 130`,
    `${p(k + base)}connect_timeout: 30`,
  );
  const mi = created ? "" : p(indent);
  return created ? [START, ...lines, END] : [mi + START, ...lines, mi + END];
}

const splitLines = (t) => { const eol = t.includes("\r\n") ? "\r\n" : "\n"; const lines = t === "" ? [] : t.split(/\r?\n/); if (lines.length && lines[lines.length - 1] === "") lines.pop(); return { eol, lines }; };
const indentOf = (l) => /^ */.exec(l)[0].length;
const blank = (l) => l.trim() === "" || l.trim().startsWith("#");
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isMarker = (l, dir, name) => { const t = l.trim(); return t === `# ${dir} ${name}` || t.startsWith(`# ${dir} ${name} `); };

/** [start, end] of our managed block, null when absent. Throws when the markers are unbalanced (a hand edit). */
export function findMarkers(lines) {
  const name = MARKER;
  const key = KEY;
  const starts = lines.flatMap((l, i) => (isMarker(l, ">>>", name) ? [i] : []));
  const ends = lines.flatMap((l, i) => (isMarker(l, "<<<", name) ? [i] : []));
  if (!starts.length && !ends.length) return null;
  if (starts.length !== 1 || ends.length !== 1 || ends[0] < starts[0]) {
    throw new Error(`config.yaml has an incomplete or repeated ${name} managed block (a marker line was edited or removed). Fix or delete the marker lines by hand, then re-run.`);
  }
  // Inside the block only our own keys may sit at the level of "<key>:" or above; anything else
  // there means a marker was moved and replacing the block would delete the user's lines.
  const inner = lines.slice(starts[0] + 1, ends[0]).filter((l) => !blank(l));
  const created = inner[0]?.trim() === "mcp_servers:";
  const level = created ? indentOf(inner[1] ?? "  ") : indentOf(lines[starts[0]]);
  const keyRe = new RegExp(`^${escapeRe(key)}\\s*:`);
  const foreign = inner.find((l, i) => !(created && i === 0) && indentOf(l) <= level && !keyRe.test(l.trim()));
  if (foreign) throw new Error(`config.yaml's ${name} managed block contains lines that are not ours ("${foreign.trim()}"); a marker was probably moved. Fix the marker lines by hand, then re-run.`);
  return [starts[0], ends[0]];
}

/** True when the block itself brings the "mcp_servers:" key. Comments and blank lines before it do not count. */
const bringsParent = (lines, [s, e]) => lines.slice(s + 1, e).find((l) => !blank(l))?.trim() === "mcp_servers:";

/** Remove the block at mk. A `mcp_servers:` key the block created is kept when the user added servers below it. */
function removeBlock(lines, mk) {
  let [s, e] = mk;
  const created = bringsParent(lines, mk);
  let n = e + 1;
  while (n < lines.length && blank(lines[n])) n++;
  if (created && n < lines.length && indentOf(lines[n]) > 0) {
    lines.splice(s, e - s + 1, "mcp_servers:");
    return;
  }
  if (created && s > 0 && lines[s - 1].trim() === "") s--;
  lines.splice(s, e - s + 1);
}

/** Replace the block at mk by a fresh one of the same shape. */
function replaceBlock(lines, mk, bundlePath) {
  const [s, e] = mk;
  const created = bringsParent(lines, mk);
  const indent = created ? 2 : indentOf(lines[s]) || 2;
  lines.splice(s, e - s + 1, ...buildBlock(bundlePath, { created, indent }));
}

export function mergeYaml(text, bundlePath) {
  const { eol, lines } = splitLines(text);
  const mk = findMarkers(lines);
  if (mk) {
    replaceBlock(lines, mk, bundlePath);
    return { text: lines.join(eol) + eol, action: "updated" };
  }
  const m = lines.findIndex((l) => /^mcp_servers\s*:/.test(l));
  if (m < 0) {
    while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
    if (lines.length) lines.push("");
    lines.push(...buildBlock(bundlePath, { created: true }));
    return { text: lines.join(eol) + eol, action: "inserted" };
  }
  const rest = lines[m].replace(/^mcp_servers\s*:/, "").replace(/#.*$/, "").trim();
  if (rest === "{}" ) lines[m] = "mcp_servers:";
  else if (rest !== "") throw new Error(`config.yaml has an inline \`mcp_servers:\` value; add the ${KEY} server manually (see config.yaml.snippet)`);
  // children range
  let end = m + 1;
  let indent = 0;
  for (let i = m + 1; i < lines.length; i++) {
    if (lines[i].trim() === "") { continue; }
    if (indentOf(lines[i]) === 0 && !lines[i].trim().startsWith("#")) break;
    end = i + 1;
    if (!indent && !lines[i].trim().startsWith("#")) indent = indentOf(lines[i]);
  }
  indent = indent || 2;
  let action = "inserted";
  // remove an unmanaged child of ours
  const keyRe = new RegExp(`^${escapeRe(KEY)}\\s*:`);
  const o = lines.findIndex((l, i) => i > m && i < end && indentOf(l) === indent && keyRe.test(l.trim()));
  if (o >= 0) {
    let oe = o + 1;
    while (oe < end && (lines[oe].trim() === "" || indentOf(lines[oe]) > indent)) oe++;
    while (oe > o + 1 && lines[oe - 1].trim() === "") oe--;
    lines.splice(o, oe - o);
    action = "replaced-unmanaged";
  }
  lines.splice(m + 1, 0, ...buildBlock(bundlePath, { indent }));
  return { text: lines.join(eol) + eol, action };
}

/** Remove our managed block. */
export function uninstallYaml(text) {
  const { eol, lines } = splitLines(text);
  const mk = findMarkers(lines);
  if (!mk) return { text, action: "absent" };
  removeBlock(lines, mk);
  return { text: lines.length ? lines.join(eol) + eol : "", action: "removed" };
}

export const PROVIDER_SNIPPET = `# Optional: use your OmniRoute server as Hermes' model provider. Merge this into your existing
# top-level \`model:\` mapping by hand. Put the key in ~/.hermes/.env as ${BRAND.env.API_KEY}=... (never in config.yaml).
model:
  provider: custom
  default: "<model-or-combo-id>"
  base_url: "http://HOST:20128/v1"
  key_env: ${BRAND.env.API_KEY}
`;

export function hermesHome(env = process.env, home = env.HOME || env.USERPROFILE || homedir(), platform = process.platform) {
  if (env.HERMES_HOME) return resolve(env.HERMES_HOME);
  if (platform === "win32" && env.LOCALAPPDATA && existsSync(join(env.LOCALAPPDATA, "hermes"))) return join(env.LOCALAPPDATA, "hermes");
  return join(home, ".hermes");
}

function parseArgs(argv) {
  const o = { dryRun: false, uninstall: false, skill: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") o.dryRun = true;
    else if (a === "--uninstall") o.uninstall = true;
    else if (a === "--no-skill") o.skill = false;
    else if (a === "--force") o.force = true;
    else if (a === "--hermes-home") o.hermesHome = argv[++i];
    else if (a === "--home") o.home = argv[++i];
    else if (a === "--help" || a === "-h") o.help = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  return o;
}

function backup(file) {
  copyFileSync(file, `${file}.bak-${new Date().toISOString().replace(/[:.]/g, "-")}`);
}

export function main(argv, log = console.log) {
  const o = parseArgs(argv);
  if (o.help) {
    log("usage: node install-hermes.mjs [--dry-run] [--uninstall] [--no-skill] [--force] [--hermes-home DIR] [--home DIR]");
    log("Run it from the unzipped plugin folder. Install and uninstall replace the installed skill folder; local edits to it are lost.");
    return 0;
  }
  const home = o.home || process.env.HOME || process.env.USERPROFILE || homedir();
  const hh = o.hermesHome ? resolve(o.hermesHome) : hermesHome(process.env, home);
  const cfg = join(hh, "config.yaml");
  const stable = join(hh, BRAND.slug, BRAND.bundleFile);
  const here = dirname(fileURLToPath(import.meta.url));
  const srcBundle = join(here, BRAND.slug, "server", BRAND.bundleFile);
  const srcSkill = join(here, BRAND.slug, "skills", BRAND.skillName);
  const skillDest = join(hh, "skills", BRAND.skillName);
  const dry = o.dryRun ? "[dry-run] " : "";
  const old = existsSync(cfg) ? readFileSync(cfg, "utf8") : "";

  if (o.uninstall) {
    const r = uninstallYaml(old);
    log(`${dry}config.yaml (${cfg}): ${r.action}`);
    if (!o.dryRun) {
      if (r.action === "removed") { backup(cfg); writeFileSync(cfg, r.text); }
      rmSync(dirname(stable), { recursive: true, force: true });
      rmSync(skillDest, { recursive: true, force: true });
    }
    log(`${dry}removed ${dirname(stable)} and ${skillDest}. Your saved bridge config file was left alone.`);
    return 0;
  }
  if (!existsSync(srcBundle)) { log(`bundle not found at ${srcBundle}; run this script from the built plugin directory`); return 1; }
  if (o.skill && !existsSync(srcSkill)) { log(`skill not found at ${srcSkill}; nothing was changed. Unzip the whole plugin folder and run this script from it, or pass --no-skill.`); return 1; }
  const r = mergeYaml(old, stable);
  if (r.action === "replaced-unmanaged" && !o.force) {
    log(`config.yaml (${cfg}) already has an mcp_servers.${KEY} entry that this installer did not write. Nothing was changed. Re-run with --force to replace it (a backup is kept), or rename yours.`);
    return 1;
  }
  log(`${dry}config.yaml (${cfg}): ${r.action}`);
  log(`${dry}bundle -> ${stable}`);
  if (o.skill) log(`${dry}skill  -> ${skillDest}`);
  if (o.dryRun) { log("--- resulting managed block ---\n" + buildBlock(stable, { created: true }).join("\n")); return 0; }
  mkdirSync(dirname(stable), { recursive: true });
  copyFileSync(srcBundle, stable);
  if (existsSync(cfg)) backup(cfg);
  writeFileSync(cfg, r.text);
  if (o.skill) { rmSync(skillDest, { recursive: true, force: true }); mkdirSync(dirname(skillDest), { recursive: true }); cpSync(srcSkill, skillDest, { recursive: true }); }
  log(`Done. Next: node "${stable}" setup   (saves the address, the API key and the optional MCP / management keys), then restart Hermes.`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(String(e.message || e)); process.exitCode = 1; }
}
