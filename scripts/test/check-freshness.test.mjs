// Tests for scripts/check-freshness.mjs. Fixture dates only, so the result never depends on today.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MAX_AGE_DAYS, ageInDays, findStale, parseDate } from "../check-freshness.mjs";

const script = join(import.meta.dirname, "..", "check-freshness.mjs");

test("the default limit is 45 days", () => {
  assert.equal(MAX_AGE_DAYS, 45);
});

test("parseDate accepts real YYYY-MM-DD dates only", () => {
  assert.ok(parseDate("2026-12-19"));
  for (const bad of ["2026-02-30", "2026-13-01", "19-12-2026", "2026-12-19T00:00:00Z", "", undefined, 20261219]) {
    assert.equal(parseDate(bad), undefined, String(bad));
  }
});

test("ageInDays counts whole days across month and year ends", () => {
  assert.equal(ageInDays("2026-12-19", "2026-12-19"), 0);
  assert.equal(ageInDays("2026-11-04", "2026-12-19"), 45);
  assert.equal(ageInDays("2026-12-31", "2027-01-01"), 1);
});

test("a row exactly at the limit passes; one day older is stale", () => {
  const rows = [
    { provider: "groq", model_pattern: "a", checked: "2026-11-04" },
    { provider: "groq", model_pattern: "b", checked: "2026-11-03" },
  ];
  const stale = findStale(rows, "2026-12-19");
  assert.equal(stale.length, 1);
  assert.equal(stale[0].label, "groq / b");
  assert.equal(stale[0].age, 46);
});

test("missing or invalid checked dates are reported", () => {
  const stale = findStale([{ provider: "x", routes: "free" }, { provider: "y", checked: "soon" }], "2026-12-19");
  assert.deepEqual(stale.map((s) => s.label), ["x / free", "y"]);
  assert.ok(stale.every((s) => /missing or invalid/.test(s.reason)));
});

test("a custom limit is honoured and a bad today throws", () => {
  assert.equal(findStale([{ provider: "p", checked: "2026-12-09" }], "2026-12-19", 7).length, 1);
  assert.throws(() => findStale([], "yesterday"), /YYYY-MM-DD/);
});

test("the CLI exits 1 on stale rows and 0 when fresh, with GitHub warnings in CI", () => {
  const dir = mkdtempSync(join(tmpdir(), "fresh-"));
  const file = join(dir, "rows.json");
  writeFileSync(file, JSON.stringify([{ provider: "old", checked: "2026-01-01" }, { provider: "new", checked: "2026-12-18" }]));
  const run = (env) => spawnSync(process.execPath, [script, "--today", "2026-12-19", file], { encoding: "utf8", env: { ...process.env, ...env } });
  const local = run({ GITHUB_ACTIONS: "" });
  assert.equal(local.status, 1);
  assert.match(local.stdout, /old: checked 352 days ago/);
  assert.doesNotMatch(local.stdout, /new:/);
  const ci = run({ GITHUB_ACTIONS: "true" });
  assert.match(ci.stdout, /^::warning file=.*::old: checked/m);
  writeFileSync(file, JSON.stringify([{ provider: "new", checked: "2026-12-18" }]));
  assert.equal(run({ GITHUB_ACTIONS: "" }).status, 0);
});
