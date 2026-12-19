// Regression tests for scripts/build-skills-corpus.py.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const script = join(import.meta.dirname, "..", "build-skills-corpus.py");
const py = ["python3", "python"].find((p) => spawnSync(p, ["--version"]).status === 0);
const run = (...args) => spawnSync(py, ["-I", script, ...args], { encoding: "utf8" });

test("symlinked files are not copied into the corpus; a non-corpus out dir is never wiped", { skip: !py && "no python" }, () => {
  const t = mkdtempSync(join(tmpdir(), "corpus-"));
  const src = join(t, "src");
  mkdirSync(join(src, "demo", "references"), { recursive: true });
  writeFileSync(join(src, "demo", "SKILL.md"), "---\nname: demo\ndescription: Demo skill\n---\nBody\n");
  writeFileSync(join(t, "secret.txt"), "TOPSECRET\n");
  let linked = true;
  try {
    symlinkSync(join(t, "secret.txt"), join(src, "demo", "references", "leak.md"));
  } catch {
    linked = false; // Windows without symlink rights
  }
  const manifest = join(t, "sources.txt");
  writeFileSync(manifest, "demo owner/repo abc123\n");

  const precious = join(t, "precious");
  mkdirSync(precious);
  writeFileSync(join(precious, "notes.txt"), "keep me");
  const refused = run(src, precious, manifest);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /refusing/);
  assert.equal(readFileSync(join(precious, "notes.txt"), "utf8"), "keep me");

  const out = join(t, "out");
  const r = run(src, out, manifest);
  assert.equal(r.status, 0, r.stderr);
  const index = JSON.parse(readFileSync(join(out, "index.json"), "utf8"));
  assert.deepEqual(index[0].files, ["demo/SKILL.md"]);
  if (linked) {
    assert.ok(!existsSync(join(out, "demo", "references", "leak.md")));
    assert.ok(index[0].excluded.some((e) => e.path === "demo/references/leak.md" && /symlink/.test(e.reason)));
  }
  // Re-running over its own output is allowed.
  assert.equal(run(src, out, manifest).status, 0);
});
