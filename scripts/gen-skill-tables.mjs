#!/usr/bin/env node
// Writes the tables in the skill's references/limits.md and references/privacy.md from
// limits.json and privacy.json, so the markdown never drifts from the data.
// Each table sits between <!-- generated:NAME --> and <!-- /generated:NAME --> markers;
// text outside the markers is hand-written and left alone.
//
// Also writes one page per provider, docs/providers/<id>.md, and the index
// docs/providers/README.md, entirely from the same JSON. An agent with web access can read
// the published page when its installed copy of the skill is older than the repository.
//
// Usage: node scripts/gen-skill-tables.mjs [--check]
//   --check  exit 1 when a file on disk differs from what would be written, or when
//            docs/providers holds a page that is no longer generated (tests use it).
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { BRAND } from "../plugins/brand.mjs";
import { DISPLAY_NAMES, profileId } from "./provider-ids.mjs";

const root = resolve(import.meta.dirname, "..");
export const REFS = join(root, "skills", BRAND.skillName, "references");
export const PAGES = join(root, "docs", "providers");
/** Public address of the provider pages, for links from the installed skill. */
export const PAGES_URL = `${BRAND.repository}/blob/main/docs/providers`;
/** Providers known only from OmniRoute Radar share one page. */
export const RADAR_PAGE = "radar-listed";
/** Days after which a fact should be checked again (same as scripts/check-freshness.mjs). */
const RECHECK_DAYS = 45;

const fmtNum = (n) => (typeof n === "number" ? n.toLocaleString("en-US") : "");
const yesNo = (b) => (b === true ? "yes" : b === false ? "no" : "");
/** Table cells must not break the row. */
const cell = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();

/** A markdown link for a URL, or the plain text for a non-URL such as a tool name. */
function link(target) {
  if (!target) return "";
  if (!/^https:\/\//.test(target)) return cell(target);
  return `[${new URL(target).hostname}](${target})`;
}

function trains(v) {
  if (v === true || v === "yes") return "**yes**";
  if (v === false || v === "no") return "no";
  return cell(v ?? "unknown");
}

/** Profile ids named by a row; privacy rows may name several providers ("a, b, c"). */
export const rowIds = (row) => String(row.provider).split(",").map((p) => profileId(p)).filter(Boolean);

/** Page id of a profile id: Radar-only providers share RADAR_PAGE. */
function pageIdOf(id, radarOnly) {
  return radarOnly.has(id) ? RADAR_PAGE : id;
}

/** Profile ids whose limits rows all come from Radar and whose privacy rows (if any) too. */
export function radarOnlyIds(limits, privacy) {
  const all = new Map();
  for (const r of [...limits, ...privacy]) for (const id of rowIds(r)) all.set(id, [...(all.get(id) ?? []), r]);
  return new Set([...all].filter(([, rows]) => rows.every((r) => /Radar/.test(r.status))).map(([id]) => id));
}

const pageLink = (row, radarOnly) => {
  const ids = [...new Set(rowIds(row).map((id) => pageIdOf(id, radarOnly)))];
  return ids.map((id) => `[${id}](${PAGES_URL}/${id}.md)`).join(", ");
};

export function renderLimitsTable(entries, radarOnly = new Set()) {
  const head = [
    "| Provider | Plan | Model pattern | RPM | RPD | TPM | TPH | TPD | Key | Card | Trains? | Status | Other limits | Verify at | Page date | Checked | Provider page |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  const rows = entries.map((e) =>
    [
      cell(e.provider),
      cell([e.plan, e.plan_name].filter(Boolean).join(": ")),
      "`" + cell(e.model_pattern) + "`",
      fmtNum(e.rpm),
      fmtNum(e.rpd),
      fmtNum(e.tpm),
      fmtNum(e.tph),
      fmtNum(e.tpd),
      yesNo(e.requires_key),
      yesNo(e.requires_card),
      trains(e.trains_on_prompts),
      cell(e.status),
      cell(e.other_limits),
      link(e.verify_at),
      cell(e.page_date),
      cell(e.checked),
      pageLink(e, radarOnly),
    ].join(" | "),
  );
  return [...head, ...rows.map((r) => `| ${r} |`)].join("\n");
}

export function renderPrivacyTable(rows, radarOnly = new Set()) {
  const head = [
    "| Provider | Plan | Routes | Trains on prompts? | What the source says | Status | Verify at | Page date | Checked | Provider page |",
    "|---|---|---|---|---|---|---|---|---|---|",
  ];
  const body = rows.map(
    (r) =>
      `| ${[cell(r.provider), cell(r.plan), cell(r.routes), trains(r.trains_on_prompts), cell(r.fact), cell(r.status), link(r.verify_at), cell(r.page_date), cell(r.checked), pageLink(r, radarOnly)].join(" | ")} |`,
  );
  return [...head, ...body].join("\n");
}

const oldest = (rows) => rows.map((r) => r.checked).filter(Boolean).sort()[0] ?? "";

/** One provider page (or the shared Radar page) from its limits and privacy rows. */
export function renderProviderPage(pageId, ids, limits, privacy) {
  const title = pageId === RADAR_PAGE ? "Providers listed only by OmniRoute Radar" : (DISPLAY_NAMES[pageId] ?? pageId);
  const routes = [...new Set([...limits, ...privacy].flatMap((r) => String(r.provider).split(",").map((p) => p.trim())).filter((p) => ids.includes(profileId(p))))];
  const out = [
    `# ${title}`,
    "",
    "Generated from the skill's `references/limits.json` and `references/privacy.json` by `node scripts/gen-skill-tables.mjs`. Do not edit by hand: change the JSON and run the script.",
    "",
    pageId === RADAR_PAGE
      ? `These offers come from OmniRoute Radar (\`omniroute_radar_catalog\`), not from the providers' own pages. Treat every number and every privacy claim here as unverified. Profile ids: ${ids.map((i) => `\`${i}\``).join(", ")}.`
      : `Route ids in OmniRoute and in the JSON: ${routes.map((r) => `\`${r}\``).join(", ")}. Profile id for \`${BRAND.tools.profileSet}\`: \`${pageId}\`.`,
    "",
    `Oldest check on this page: ${oldest([...limits, ...privacy])}. A fact checked more than ${RECHECK_DAYS} days ago may be out of date: open its Verify link before relying on it. Live data from the server (\`omniroute_check_quota\`) beats this page.`,
    "",
    "## Plans and limits",
    "",
  ];
  if (!limits.length) out.push("No limits recorded.");
  else {
    out.push(
      "| Plan | Route | Models | RPM | RPD | TPM | TPH | TPD | Other limits | Key | Card | Trains? | Status | Checked | Verify at |",
      "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    );
    for (const e of limits) {
      out.push(
        `| ${[
          cell([e.plan, e.plan_name].filter(Boolean).join(": ")),
          cell(e.provider),
          "`" + cell(e.model_pattern) + "`",
          fmtNum(e.rpm),
          fmtNum(e.rpd),
          fmtNum(e.tpm),
          fmtNum(e.tph),
          fmtNum(e.tpd),
          cell(e.other_limits),
          yesNo(e.requires_key),
          yesNo(e.requires_card),
          trains(e.trains_on_prompts),
          cell(e.status),
          cell(e.checked),
          link(e.verify_at),
        ].join(" | ")} |`,
      );
    }
  }
  out.push("", "## Privacy", "");
  if (!privacy.length) out.push("No privacy row. Treat the provider as may-train until one is added.");
  else {
    out.push("| Plan | Routes | Trains on prompts? | What the source says | Status | Page date | Checked | Verify at |", "|---|---|---|---|---|---|---|---|");
    for (const r of privacy) {
      out.push(`| ${[cell(r.plan), cell(r.routes), trains(r.trains_on_prompts), cell(r.fact), cell(r.status), cell(r.page_date), cell(r.checked), link(r.verify_at)].join(" | ")} |`);
    }
  }
  const notes = limits.filter((e) => e.quirks?.length || e.privacy_note || e.unverified_fields?.length || Object.keys(e.recommended_params ?? {}).length);
  if (notes.length) {
    out.push("", "## Notes");
    for (const e of notes) {
      out.push("", `### ${e.provider}: ${e.model_pattern} (${e.plan})`, "");
      if (e.privacy_note) out.push(`- Privacy: ${e.privacy_note}`);
      for (const q of e.quirks ?? []) out.push(`- ${q}`);
      if (Object.keys(e.recommended_params ?? {}).length) out.push(`- Recommended parameters: \`${JSON.stringify(e.recommended_params)}\``);
      if (e.unverified_fields?.length) out.push(`- Not verified: ${e.unverified_fields.join("; ")}`);
    }
  }
  const sources = new Map();
  for (const r of [...limits, ...privacy]) {
    for (const u of [...(r.source_urls ?? []), r.verify_at]) {
      if (!/^https:\/\//.test(u ?? "")) continue;
      if (!sources.has(u) || sources.get(u) < r.checked) sources.set(u, r.checked);
    }
  }
  out.push("", "## Sources", "");
  if (!sources.size) out.push("Radar data only: call `omniroute_radar_catalog` on the server.");
  for (const [u, d] of [...sources].sort()) out.push(`- <${u}> (accessed ${d})`);
  return out.join("\n") + "\n";
}

/** Every provider page and the index, as { name: content }. */
export function renderProviderPages(limits, privacy) {
  const radarOnly = radarOnlyIds(limits, privacy);
  const groups = new Map();
  const add = (row, kind) => {
    for (const pid of new Set(rowIds(row).map((id) => pageIdOf(id, radarOnly)))) {
      const g = groups.get(pid) ?? { limits: [], privacy: [], ids: new Set() };
      for (const id of rowIds(row)) if (pageIdOf(id, radarOnly) === pid) g.ids.add(id);
      g[kind].push(row);
      groups.set(pid, g);
    }
  };
  for (const r of limits) add(r, "limits");
  for (const r of privacy) add(r, "privacy");
  const files = {};
  const index = [
    "# Provider pages",
    "",
    "One page per provider: plans, limits, privacy terms, quirks and sources with access dates. Generated from the skill's `references/limits.json` and `references/privacy.json` by `node scripts/gen-skill-tables.mjs`. Do not edit by hand.",
    "",
    `The installed skill links to these pages, so an agent with web access can read the latest facts even when its copy of the skill is older. If a fact is more than ${RECHECK_DAYS} days old, or the user's plan is not the one a row describes, read the page and its Verify link.`,
    "",
    "| Provider | Profile id | Plans covered | Oldest check | Page |",
    "|---|---|---|---|---|",
  ];
  const ids = [...groups.keys()].sort((a, b) => (a === RADAR_PAGE ? 1 : b === RADAR_PAGE ? -1 : a.localeCompare(b)));
  for (const pid of ids) {
    const g = groups.get(pid);
    files[`${pid}.md`] = renderProviderPage(pid, [...g.ids].sort(), g.limits, g.privacy);
    const plans = [...new Set([...g.limits, ...g.privacy].map((r) => r.plan).filter(Boolean))].join(", ");
    const name = pid === RADAR_PAGE ? "Listed only by OmniRoute Radar" : (DISPLAY_NAMES[pid] ?? pid);
    index.push(`| ${cell(name)} | ${pid === RADAR_PAGE ? "several" : `\`${pid}\``} | ${plans} | ${oldest([...g.limits, ...g.privacy])} | [${pid}.md](${pid}.md) |`);
  }
  files["README.md"] = index.join("\n") + "\n";
  return files;
}

/** Replaces the text between the named markers. Throws when the markers are missing. */
export function replaceBlock(text, name, body) {
  const open = `<!-- generated:${name} -->`;
  const close = `<!-- /generated:${name} -->`;
  const a = text.indexOf(open);
  const b = text.indexOf(close);
  if (a < 0 || b < a) throw new Error(`markers for "${name}" not found`);
  return `${text.slice(0, a + open.length)}\n${body}\n${text.slice(b)}`;
}

const readJson = (f) => JSON.parse(readFileSync(join(REFS, f), "utf8"));

/** The files this script owns, with their expected content. */
export function expectedFiles() {
  const out = [];
  const limits = readJson("limits.json");
  const privacy = readJson("privacy.json");
  const radarOnly = radarOnlyIds(limits, privacy);
  const plan = [
    ["limits.md", "limits-table", renderLimitsTable(limits, radarOnly)],
    ["privacy.md", "privacy-table", renderPrivacyTable(privacy, radarOnly)],
  ];
  for (const [file, name, body] of plan) {
    const path = join(REFS, file);
    const current = readFileSync(path, "utf8").replace(/\r\n/g, "\n");
    out.push({ path, current, next: replaceBlock(current, name, body) });
  }
  for (const [name, next] of Object.entries(renderProviderPages(limits, privacy))) {
    const path = join(PAGES, name);
    const current = existsSync(path) ? readFileSync(path, "utf8").replace(/\r\n/g, "\n") : undefined;
    out.push({ path, current, next });
  }
  return out;
}

/** Files in docs/providers that the generator no longer writes. */
export function strayPages() {
  if (!existsSync(PAGES)) return [];
  const keep = new Set(expectedFiles().map((f) => f.path));
  return readdirSync(PAGES).map((f) => join(PAGES, f)).filter((p) => !keep.has(p));
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const check = process.argv.includes("--check");
  let stale = 0;
  if (!check) mkdirSync(PAGES, { recursive: true });
  for (const f of expectedFiles()) {
    if (f.current === f.next) continue;
    stale++;
    if (check) console.error(`${f.path} is out of date. Run: node scripts/gen-skill-tables.mjs`);
    else writeFileSync(f.path, f.next);
  }
  for (const p of strayPages()) {
    stale++;
    if (check) console.error(`${p} is no longer generated. Run: node scripts/gen-skill-tables.mjs`);
    else rmSync(p);
  }
  if (check && stale) process.exit(1);
  if (!check) console.log(stale ? `Updated ${stale} file(s).` : "Tables already up to date.");
}
