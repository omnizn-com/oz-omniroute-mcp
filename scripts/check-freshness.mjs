#!/usr/bin/env node
// Flags provider facts in the skill's data files whose `checked` date is too old.
// Free tiers and data terms change often, so every row in references/limits.json and
// references/privacy.json carries the date it was last checked at the provider.
//
// Usage: node scripts/check-freshness.mjs [--today YYYY-MM-DD] [--max-age DAYS] [file ...]
//   Default files: the skill's limits.json and privacy.json.
//   Exits 1 when a row is older than the limit or has no valid `checked` date.
//   CI runs it as a warning only (continue-on-error), so it never blocks a merge.
import { readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { BRAND } from "../plugins/brand.mjs";

/** Rows older than this many days are reported as stale. */
export const MAX_AGE_DAYS = 45;

const root = resolve(import.meta.dirname, "..");
const refs = join(root, "skills", BRAND.skillName, "references");
export const DEFAULT_FILES = [join(refs, "limits.json"), join(refs, "privacy.json")];

const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Parses YYYY-MM-DD as a UTC date. Returns undefined for anything else, including impossible dates. */
export function parseDate(text) {
  if (typeof text !== "string" || !ISO_DATE.test(text)) return undefined;
  const d = new Date(`${text}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== text ? undefined : d;
}

/** Whole days from `checked` to `today` (both YYYY-MM-DD). */
export function ageInDays(checked, today) {
  return Math.floor((parseDate(today).getTime() - parseDate(checked).getTime()) / DAY_MS);
}

/**
 * Returns one problem per row that is stale or has no valid `checked` date.
 * Each problem: { label, checked, age?, reason }.
 */
export function findStale(rows, today, maxAgeDays = MAX_AGE_DAYS) {
  if (!parseDate(today)) throw new Error(`today must be YYYY-MM-DD, got ${JSON.stringify(today)}`);
  const problems = [];
  for (const row of rows) {
    const label = [row.provider, row.model_pattern ?? row.routes].filter(Boolean).join(" / ") || "(unnamed row)";
    if (!parseDate(row.checked)) {
      problems.push({ label, checked: row.checked, reason: "missing or invalid checked date" });
      continue;
    }
    const age = ageInDays(row.checked, today);
    if (age > maxAgeDays) problems.push({ label, checked: row.checked, age, reason: `checked ${age} days ago (limit ${maxAgeDays})` });
  }
  return problems;
}

function parseArgs(argv) {
  const o = { today: new Date().toISOString().slice(0, 10), maxAge: MAX_AGE_DAYS, files: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--today") o.today = argv[++i];
    else if (a === "--max-age") o.maxAge = Number(argv[++i]);
    else o.files.push(resolve(a));
  }
  if (!Number.isInteger(o.maxAge) || o.maxAge < 0) throw new Error("--max-age must be a whole number of days");
  if (!o.files.length) o.files = DEFAULT_FILES;
  return o;
}

function main() {
  const o = parseArgs(process.argv.slice(2));
  const ci = process.env.GITHUB_ACTIONS === "true";
  let total = 0;
  for (const file of o.files) {
    const rows = JSON.parse(readFileSync(file, "utf8"));
    if (!Array.isArray(rows)) throw new Error(`${file}: expected a JSON array of rows`);
    const name = relative(root, file).replace(/\\/g, "/");
    const problems = findStale(rows, o.today, o.maxAge);
    total += problems.length;
    for (const p of problems) {
      console.log(ci ? `::warning file=${name}::${p.label}: ${p.reason}` : `${name}: ${p.label}: ${p.reason}`);
    }
    console.log(`${name}: ${rows.length} rows, ${problems.length} need re-checking`);
  }
  if (total) {
    console.log(`Re-check the stale rows at their verify_at links, update checked, then run node scripts/gen-skill-tables.mjs.`);
    process.exit(1);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  try {
    main();
  } catch (e) {
    console.error(`check-freshness: ${e.message}`);
    process.exit(2);
  }
}
