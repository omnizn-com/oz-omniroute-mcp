// The installer as a program: argument checks, and no config change when its files are missing.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const script = join(import.meta.dirname, "..", "install-opencode.mjs");
const config = join(mkdtempSync(join(tmpdir(), "oz-oc-")), "opencode.json");
const run = (...a) => spawnSync(process.execPath, [script, "--config", config, ...a], { encoding: "utf8" });

test("unknown arguments, missing values and a wrong shape stop the installer", () => {
  for (const [args, message] of [[["--uninstal"], /Unknown argument: --uninstal/], [["--base-url", "--force"], /--base-url needs a value/], [["--shape", "V2"], /must be v1 or v2/]]) {
    const r = run(...args);
    assert.equal(r.status, 1);
    assert.match(r.stderr, message);
  }
  assert.ok(!existsSync(config));
});

test("missing plugin files stop the installer before it writes the config", () => {
  // Run from the source folder, which has no built server/ beside the script.
  const r = run();
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Nothing was changed/);
  assert.ok(!existsSync(config));
});
