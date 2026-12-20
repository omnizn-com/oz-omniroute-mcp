// Checks the bundled skill: generated tables match the data, links resolve, tool names exist,
// SKILL.md stays short and carries no provider numbers, and every provider fact is dated.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { BRAND } from "../../plugins/brand.mjs";
import { expectedFiles, PAGES, PAGES_URL, strayPages } from "../gen-skill-tables.mjs";
import { ALIASES, profileId } from "../provider-ids.mjs";
import { parseDate } from "../check-freshness.mjs";

const root = resolve(import.meta.dirname, "..", "..");
const skillDir = join(root, "skills", BRAND.skillName);
const refs = join(skillDir, "references");
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const mdFiles = [join(skillDir, "SKILL.md"), join(skillDir, "AGENTS-snippet.md"), ...readdirSync(refs).filter((f) => f.endsWith(".md")).map((f) => join(refs, f))];
const skill = read(join(skillDir, "SKILL.md"));
const [, front, body] = skill.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [];

test("generated tables in limits.md and privacy.md match the JSON", () => {
  for (const f of expectedFiles()) assert.equal(f.current, f.next, `${f.path} is out of date; run node scripts/gen-skill-tables.mjs`);
});

test("SKILL.md front matter is valid", () => {
  assert.ok(front, "front matter missing");
  assert.match(front, new RegExp(`^name: ${BRAND.skillName}$`, "m"));
  const desc = front.match(/^description: (.+)$/m)?.[1] ?? "";
  assert.ok(desc.length > 100 && desc.length <= 1024, `description length ${desc.length}`);
  assert.match(desc, /Use when/);
});

test("SKILL.md stays short", () => {
  assert.ok(skill.split("\n").length <= 155, `SKILL.md has ${skill.split("\n").length} lines`);
});

test("SKILL.md body has no numbers except HTTP status codes", () => {
  const stripped = body
    .replace(/\]\([^)]*\)/g, "]()") // link targets
    .replace(/^(#+ )?\d+\. /gm, "$1") // section and list numbering
    .replace(/\b[1-5]\d\d\b/g, ""); // HTTP status codes
  const hits = stripped.split("\n").filter((l) => /\d/.test(l));
  assert.deepEqual(hits, []);
});

test("skill text has no em dashes", () => {
  for (const f of [...mdFiles, join(skillDir, "instructions.txt")]) assert.ok(!read(f).includes("\u2014"), f);
});

test("relative links in the skill resolve", () => {
  for (const f of mdFiles) {
    for (const [, target] of read(f).matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      assert.ok(existsSync(join(dirname(f), target.split("#")[0])), `${f}: broken link ${target}`);
    }
  }
});

test("tool names in the skill exist in the bridge", () => {
  const known = new Set(Object.values(BRAND.tools));
  const src = ["classify.ts", "server.ts"].map((f) => read(join(root, "packages", "bridge", "src", f))).join("\n");
  for (const [m] of src.matchAll(/\bomniroute_[a-z_]+/g)) known.add(m);
  for (const f of [...mdFiles, join(skillDir, "instructions.txt")]) {
    for (const [m] of read(f).matchAll(/\b(?:oz|omniroute)_[a-z][a-z_]*/g)) {
      if (m.endsWith("_")) continue;
      assert.ok(known.has(m), `${f}: unknown tool ${m}`);
    }
  }
});

test("every provider fact is dated and has a place to verify it", () => {
  for (const file of ["limits.json", "privacy.json"]) {
    for (const row of JSON.parse(read(join(refs, file)))) {
      const label = `${file}: ${row.provider} ${row.model_pattern ?? row.routes ?? ""}`;
      assert.ok(parseDate(row.checked), `${label}: checked`);
      assert.ok(typeof row.verify_at === "string" && row.verify_at.length > 0, `${label}: verify_at`);
      assert.ok(typeof row.status === "string" && row.status.length > 0, `${label}: status`);
      assert.ok(typeof row.page_date === "string", `${label}: page_date`);
    }
  }
});

test("every row names its plan and a status of a known kind", () => {
  for (const file of ["limits.json", "privacy.json"]) {
    for (const row of JSON.parse(read(join(refs, file)))) {
      const label = `${file}: ${row.provider} ${row.model_pattern ?? row.routes ?? ""}`;
      assert.ok(["free", "paid", "bundled"].includes(row.plan), `${label}: plan ${row.plan}`);
      assert.match(row.status, /^(VERIFIED|UNVERIFIED|conflicting)\b/, `${label}: status ${row.status}`);
    }
  }
});

test("providers whose terms differ by plan have a row per plan", () => {
  const limits = JSON.parse(read(join(refs, "limits.json")));
  const plansOf = (id) => new Set(limits.filter((r) => profileId(r.provider) === id).map((r) => r.plan));
  const want = { google: ["free", "paid", "bundled"], openrouter: ["free", "paid"], groq: ["free", "paid"], mistral: ["free", "paid"], "github-models": ["free", "paid"], cerebras: ["free", "paid"], cohere: ["free", "paid"] };
  for (const [id, plans] of Object.entries(want)) for (const p of plans) assert.ok(plansOf(id).has(p), `${id}: no ${p} row`);
  const privacy = JSON.parse(read(join(refs, "privacy.json")));
  for (const p of ["free", "paid", "bundled"]) assert.ok(privacy.some((r) => profileId(r.provider) === "google" && r.plan === p), `privacy: no google ${p} row`);
});

test("provider pages match the JSON, and every row links to a page that exists", () => {
  assert.deepEqual(strayPages(), []);
  for (const f of expectedFiles()) if (f.path.startsWith(PAGES)) assert.equal(f.current, f.next, `${f.path} is out of date; run node scripts/gen-skill-tables.mjs`);
  for (const file of ["limits.md", "privacy.md"]) {
    for (const [, id] of read(join(refs, file)).matchAll(/\/docs\/providers\/([a-z0-9.-]+)\.md\)/g)) {
      assert.ok(existsSync(join(PAGES, `${id}.md`)), `${file}: no page for ${id}`);
    }
  }
  assert.ok(PAGES_URL.startsWith(`${BRAND.repository}/blob/main/`));
});

test("provider id aliases match the bridge's profile.ts", () => {
  const src = read(join(root, "packages", "bridge", "src", "profile.ts"));
  const block = /PROVIDER_ALIASES[^=]*= \{([\s\S]*?)\n\};/.exec(src)[1];
  const fromTs = Object.fromEntries([...block.matchAll(/^\s*"?([\w.-]+)"?: "([\w-]+)",/gm)].map((m) => [m[1], m[2]]));
  assert.deepEqual(fromTs, ALIASES);
});
