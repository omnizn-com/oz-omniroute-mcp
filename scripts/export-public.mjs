#!/usr/bin/env node
// Copies the files that may be published into a target folder, then scans the copy for private
// details and key-like strings. Exits 1 and lists every hit when anything is found.
//
// Usage: node scripts/export-public.mjs <target-dir> [--force]
//   Files: git-tracked files plus new files git does not ignore, minus internal/ and every
//   pattern in .publicignore. The target must be empty or missing; --force empties a target
//   that an earlier export created.
//   node scripts/export-public.mjs --scan <dir>   scans a folder without copying.
//   To scan for your own private details (addresses, key names), list them as regular
//   expressions, one per line, in .private-patterns.txt at the repository root.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const root = resolve(import.meta.dirname, "..");
const MARKER = ".oz-public-export";

/** Optional local file with extra private patterns. Never committed or exported. */
export const PATTERNS_FILE = ".private-patterns.txt";

/** Local paths and links that should not be published. Placeholder user names such as "you" are allowed. */
export const PATH_PATTERNS = [
  { name: "Windows user folder", re: /\b[A-Z]:[\\/]+Users[\\/]+(?!(?:you|u|me|user|username|name|public)\b|[<%$*{.])[^\\/\s"'`]+/i },
  { name: "local project path", re: /\b[CD]:[\\/]+proj\b/i },
  { name: "home folder", re: /(?<![\w.~-])\/(?:home|Users)\/(?!(?:you|u|me|user|username|name|runner|node|shared)\b|[<%$*{.])[A-Za-z0-9_.-]+/ },
  { name: "session link", re: /claude\.ai\/code\/session_/ },
];

/**
 * Parse a patterns file: one regular expression per line, plain or as /expression/flags.
 * Blank lines and lines starting with # are skipped. A broken line throws, so it is never
 * silently left out of the scan.
 */
export function parsePatterns(text) {
  const patterns = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const m = /^\/(.+)\/([iu]*)$/.exec(line);
    const name = `private pattern (line ${i + 1})`;
    try {
      patterns.push({ name, re: m ? new RegExp(m[1], m[2]) : new RegExp(line) });
    } catch {
      throw new Error(`${PATTERNS_FILE} line ${i + 1} is not a valid regular expression`);
    }
  });
  return patterns;
}

/** Extra patterns from the repository's local file, or undefined when there is no such file. */
export function loadPatterns(repo = root) {
  const file = join(repo, PATTERNS_FILE);
  return existsSync(file) ? parsePatterns(readFileSync(file, "utf8")) : undefined;
}

/** Strings shaped like real credentials. The same shapes as packages/bridge/src/keypatterns.ts; files.test.ts compares them. */
export const KEY_PATTERNS = [
  { name: "sk- key", re: /\bsk-[A-Za-z0-9_-]{16,}/ },
  { name: "GitHub token", re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}/ },
  { name: "bearer token", re: /\bBearer[ \t]+(?=[A-Za-z._~+/-]*\d)[A-Za-z0-9._~+/-]{20,}/i },
  { name: "private key", re: /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/ },
  { name: "provider key", re: /\b(?:gsk_|hf_|nvapi-|csk-|xai-)[A-Za-z0-9_-]{20,}/ },
  { name: "OmniRoute key", re: /\b(?:oma|omr)-[A-Za-z0-9_-]{16,}/ },
  { name: "Google key", re: /\bAIza[A-Za-z0-9_-]{30,}|\bGOCSPX-[A-Za-z0-9_-]{20,}|\bya29\.[A-Za-z0-9_-]{20,}/ },
  { name: "GitLab token", re: /\bglpat-[A-Za-z0-9_-]{20,}/ },
  { name: "package registry token", re: /\bnpm_[A-Za-z0-9]{30,}|\bpypi-[A-Za-z0-9_-]{40,}/ },
  { name: "Stripe key", re: /\b[sr]k_(?:live|test)_[A-Za-z0-9]{16,}/ },
  { name: "SendGrid key", re: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/ },
  { name: "Slack token", re: /\bxox[a-z]-[A-Za-z0-9-]{10,}/ },
  { name: "AWS access key", re: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/ },
  { name: "JSON web token", re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
];

/**
 * Fake key-shaped values that tests use on purpose (to check masking). They match KEY_PATTERNS
 * but are not credentials.
 */
export const ALLOWED_VALUES = ["sk-abcdefghijkl1234", "sk-live-0123456789abcdef", "sk-123456789abcd", "sk-learn-pipeline-v2"];

/** Simple .gitignore-style patterns: "dir/" (a folder), "*" (any run without /), "**" (anything). */
export function parseIgnore(text) {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .map((p) => {
      const dir = p.endsWith("/");
      const body = p.replace(/^\/+/, "").replace(/\/+$/, "");
      const rx = body
        .split("**")
        .map((part) => part.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*"))
        .join(".*");
      return new RegExp(`^${rx}${dir ? "/" : "(/|$)"}`);
    });
}

export function isIgnored(file, patterns) {
  return file === PATTERNS_FILE || file.startsWith("internal/") || patterns.some((re) => re.test(file));
}

/** Files to publish, relative to the repository root, with "/" separators. */
export function publicFiles(repo = root) {
  const out = spawnSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { cwd: repo, encoding: "utf8" });
  if (out.status !== 0) throw new Error(`git ls-files failed: ${out.stderr}`);
  const ignoreFile = join(repo, ".publicignore");
  const patterns = existsSync(ignoreFile) ? parseIgnore(readFileSync(ignoreFile, "utf8")) : [];
  return [...new Set(out.stdout.split("\0").filter(Boolean))]
    .filter((f) => existsSync(join(repo, f)) && statSync(join(repo, f)).isFile())
    .filter((f) => !isIgnored(f, patterns))
    .sort();
}

/** Every hit of a path, key or extra pattern in one text: [{ line, name, text }]. */
export function scanText(text, extra = []) {
  const hits = [];
  text.split(/\r?\n/).forEach((line, i) => {
    for (const p of [...PATH_PATTERNS, ...extra]) if (p.re.test(line)) hits.push({ line: i + 1, name: p.name, text: line.trim().slice(0, 160) });
    let rest = line;
    for (const v of ALLOWED_VALUES) rest = rest.split(v).join("");
    for (const p of KEY_PATTERNS) if (p.re.test(rest)) hits.push({ line: i + 1, name: p.name, text: "(value not shown)" });
  });
  return hits;
}

function walk(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return walk(p, base);
    return e.isFile() ? [relative(base, p).split(sep).join("/")] : [];
  });
}

/** Scan every text file under dir. Returns ["file:line: name: text"]. */
export function scanDir(dir, extra = []) {
  const report = [];
  for (const f of walk(dir)) {
    if (f === MARKER) continue;
    const buf = readFileSync(join(dir, f));
    if (buf.includes(0)) continue; // binary
    for (const h of scanText(buf.toString("utf8"), extra)) report.push(`${f}:${h.line}: ${h.name}: ${h.text}`);
  }
  return report;
}

export function exportTo(target, { force = false, repo = root } = {}) {
  if (existsSync(target) && readdirSync(target).length) {
    if (!force || !existsSync(join(target, MARKER))) {
      throw new Error(`${target} is not empty. Use an empty folder${existsSync(join(target, MARKER)) ? ", or --force to replace an earlier export" : ""}.`);
    }
    rmSync(target, { recursive: true, force: true });
  }
  const files = publicFiles(repo);
  for (const f of files) {
    mkdirSync(dirname(join(target, f)), { recursive: true });
    copyFileSync(join(repo, f), join(target, f));
  }
  writeFileSync(join(target, MARKER), "Created by scripts/export-public.mjs. Safe to delete.\n");
  return files;
}

function main(argv) {
  const scanOnly = argv[0] === "--scan";
  const target = scanOnly ? argv[1] : argv.find((a) => !a.startsWith("--"));
  if (!target) {
    console.error("usage: node scripts/export-public.mjs <target-dir> [--force]\n       node scripts/export-public.mjs --scan <dir>");
    return 2;
  }
  const dir = resolve(target);
  const extra = loadPatterns();
  console.log(extra ? `using ${extra.length} extra pattern(s) from ${PATTERNS_FILE}` : `no ${PATTERNS_FILE}: scanning with the built-in patterns only`);
  if (!scanOnly) {
    const files = exportTo(dir, { force: argv.includes("--force") });
    console.log(`copied ${files.length} files to ${dir}`);
  }
  const hits = scanDir(dir, extra);
  if (hits.length) {
    console.error(`private-detail scan: ${hits.length} hit(s)`);
    for (const h of hits) console.error(`  ${h}`);
    return 1;
  }
  console.log("private-detail scan: clean");
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
  }
}
