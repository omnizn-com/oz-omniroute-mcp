// The public export copies only publishable files and its scan catches private details and keys.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PATTERNS_FILE, exportTo, isIgnored, loadPatterns, parseIgnore, parsePatterns, scanDir, scanText } from "../export-public.mjs";

// Built from parts so this test file passes the scan itself.
const WINPATH = "C:" + "\\Users\\" + "jsmith\\AppData";
const PROJ = "D:" + "\\proj\\common";
const SK = "sk-" + "Zq8".repeat(8);
// Made-up private details, listed in a temporary patterns file.
const IP = "192.0.2.77";
const KEYNAME = "ExampleKey07";
const PATTERNS = "# example\n\n\\b192\\.0\\.2\\.77\\b\n/\\bexamplekey0\\d\\b/i\n";
const GH = "gh" + "p_" + "A1b2".repeat(6);
const BEARER = "Bearer " + "x9Y8".repeat(6);

test("scanText finds each local path and key shape, and names the rule", () => {
  const names = (t) => scanText(t).map((h) => h.name);
  assert.deepEqual(names(WINPATH), ["Windows user folder"]);
  assert.deepEqual(names(PROJ), ["local project path"]);
  assert.deepEqual(names(`OZ_API_KEY=${SK}`), ["sk- key"]);
  assert.deepEqual(names(`token ${GH}`), ["GitHub token"]);
  assert.deepEqual(names(`Authorization: ${BEARER}`), ["bearer token"]);
  assert.equal(scanText(`a\nb ${PROJ}`)[0].line, 2);
  assert.equal(scanText(`x ${SK}`)[0].text, "(value not shown)", "a key value is never echoed");
});

test("extra patterns come from the local patterns file", () => {
  const repo = mkdtempSync(join(tmpdir(), "pub-patterns-"));
  assert.equal(loadPatterns(repo), undefined, "the file is optional");
  writeFileSync(join(repo, PATTERNS_FILE), PATTERNS);
  const extra = loadPatterns(repo);
  const names = (t) => scanText(t, extra).map((h) => h.name);
  assert.deepEqual(names(`server at ${IP}:20128`), ["private pattern (line 3)"]);
  assert.deepEqual(names(`key ${KEYNAME}`), ["private pattern (line 4)"]);
  assert.deepEqual(names(PROJ), ["local project path"], "built-in patterns still apply");
  assert.deepEqual(scanText(`server at ${IP}`), []);
  assert.throws(() => parsePatterns("ok\n(broken\n"), /line 2 is not a valid regular expression/);
});

test("scanText passes ordinary text, example addresses and the known fake test keys", () => {
  for (const ok of [
    "http://192.168.1.10:20128 and https://gateway.example.com",
    "Inc. and Inc, as in a company name",
    "sk-abcdefghijkl1234 and sk-live-0123456789abcdef are test values",
    "Bearer <your key> and Bearer $OZ_API_KEY",
    "C:\\Users\\you\\AppData\\Roaming",
  ]) assert.deepEqual(scanText(ok), [], ok);
});

test(".publicignore patterns", () => {
  const p = parseIgnore("# comment\ninternal/\n*.bak-*\ndocs/drafts/\n**/secret.txt\n");
  assert.ok(isIgnored("internal/docs/PLAN.md", p));
  assert.ok(isIgnored("config.json.bak-2026", p));
  assert.ok(isIgnored("docs/drafts/a.md", p));
  assert.ok(isIgnored("a/b/secret.txt", p));
  assert.ok(!isIgnored("docs/README.md", p));
  assert.ok(!isIgnored("internalize.md", p));
});

const git = (cwd, ...a) => spawnSync("git", a, { cwd, encoding: "utf8" });
const hasGit = git(tmpdir(), "--version").status === 0;

test("exportTo copies tracked and new files, skips internal/, .publicignore and git-ignored files; scanDir reports hits", { skip: !hasGit && "no git" }, () => {
  const repo = mkdtempSync(join(tmpdir(), "pub-repo-"));
  git(repo, "init", "-q");
  mkdirSync(join(repo, "internal"), { recursive: true });
  mkdirSync(join(repo, "docs"), { recursive: true });
  writeFileSync(join(repo, "README.md"), "hello\n");
  writeFileSync(join(repo, "docs/leak.md"), `see ${IP}\n`);
  writeFileSync(join(repo, "internal/notes.md"), `${KEYNAME}\n`);
  writeFileSync(join(repo, "skip.tmp"), "x\n");
  writeFileSync(join(repo, "ignored.log"), "x\n");
  writeFileSync(join(repo, PATTERNS_FILE), PATTERNS);
  writeFileSync(join(repo, ".gitignore"), "*.log\n");
  writeFileSync(join(repo, ".publicignore"), "*.tmp\n");
  const target = join(mkdtempSync(join(tmpdir(), "pub-out-")), "out");
  const files = exportTo(target, { repo });
  assert.deepEqual(files, [".gitignore", ".publicignore", "README.md", "docs/leak.md"]);
  assert.ok(!existsSync(join(target, "internal")));
  assert.equal(readFileSync(join(target, "README.md"), "utf8"), "hello\n");
  const hits = scanDir(target, loadPatterns(repo));
  assert.equal(hits.length, 1);
  assert.match(hits[0], /^docs\/leak\.md:1: private pattern \(line 3\)/);
  // A second export needs --force, and only into a folder an export created.
  assert.throws(() => exportTo(target, { repo }), /not empty/);
  assert.ok(exportTo(target, { repo, force: true }).length);
  const other = mkdtempSync(join(tmpdir(), "pub-other-"));
  writeFileSync(join(other, "mine.txt"), "x");
  assert.throws(() => exportTo(other, { repo, force: true }), /not empty/);
});
