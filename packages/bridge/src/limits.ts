/**
 * `<bridge> limits show|apply`.
 *
 * Free-tier limits live in the skill's references/limits.json (one entry per
 * provider + model pattern; null = unknown). `apply` turns one provider's
 * numbers into OmniRoute's per-connection override:
 *   PATCH /api/providers/{connectionId}  {"rateLimitOverrides":{rpm,rpd,tpm,tpd}}
 * (OmniRoute validates that body strictly; unknown fields are rejected, and the change applies without a restart).
 * OmniRoute has no tokens-per-hour field, so `tph` is shown but not sent.
 * Dry-run by default; sends only with --yes and the management key: the MANAGE_KEY
 * environment variable, else `manageKey` from the config file.
 */
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ENV, MANAGE_KEY_ENV, cleanValue, loadConfig } from "./config.js";
import { SKILL_NAME } from "./brand.js";
import { errorBodyText, readTextCapped } from "./proxy.js";
import type { FetchLike } from "./proxy.js";
import { maskKey, redact, registerSecret } from "./log.js";
import { messageOf } from "./errors.js";
import { isInsecureRemote, normaliseBase } from "./urls.js";

export interface LimitEntry {
  provider: string;
  model_pattern?: string;
  rpm?: number | null;
  rpd?: number | null;
  tpm?: number | null;
  tph?: number | null;
  tpd?: number | null;
  trains_on_prompts?: boolean | null;
  checked?: string;
  verified?: boolean;
  /** Plan the row describes: free (default when absent), paid or bundled. */
  plan?: string;
  [k: string]: unknown;
}

export const LIMIT_FIELDS = ["rpm", "rpd", "tpm", "tpd"] as const;
export type RateLimitOverrides = Partial<Record<(typeof LIMIT_FIELDS)[number], number>>;

/** Candidate locations of the skill's limits.json relative to this module (dist/ or src/). */
export function defaultLimitsPaths(): string[] {
  const rel = [
    `../../../skills/${SKILL_NAME}/references/limits.json`, // repo: packages/bridge/dist to skills/
    `../../skills/${SKILL_NAME}/references/limits.json`, // <plugin>/bridge/dist to <plugin>/skills
    `../skills/${SKILL_NAME}/references/limits.json`, // plugin bundle: <plugin>/server to <plugin>/skills
    `../docs/${SKILL_NAME}/references/limits.json`, // Claude Desktop extension (.mcpb): the skill ships under docs/
  ];
  return rel.map((r) => fileURLToPath(new URL(r, import.meta.url)));
}

export function parseLimits(json: unknown): LimitEntry[] {
  const arr = Array.isArray(json)
    ? json
    : json && typeof json === "object"
      ? ((json as Record<string, unknown>).entries ?? (json as Record<string, unknown>).limits ?? (json as Record<string, unknown>).providers)
      : undefined;
  if (!Array.isArray(arr)) throw new Error("limits file must be a JSON array of entries (or an object with an entries/limits/providers array)");
  return arr.filter((e): e is LimitEntry => Boolean(e) && typeof e === "object" && typeof (e as LimitEntry).provider === "string");
}

export function loadLimits(path?: string): { path?: string; entries: LimitEntry[]; error?: string } {
  const candidates = path ? [path] : defaultLimitsPaths();
  const found = candidates.find((p) => existsSync(p));
  if (!found) {
    return { entries: [], error: path ? `No limits file at ${path}.` : `No limits file found (looked in: ${candidates.join(", ")}). Pass --file <path>.` };
  }
  try {
    return { path: found, entries: parseLimits(JSON.parse(readFileSync(found, "utf8"))) };
  } catch (e) {
    return { path: found, entries: [], error: `Could not read ${found}: ${messageOf(e)}` };
  }
}

/** Rows for one provider (and model substring) on one plan; rows without a plan are free-tier rows. */
export function entriesFor(entries: LimitEntry[], provider: string, model?: string, plan = "free"): LimitEntry[] {
  const p = provider.toLowerCase();
  let list = entries.filter((e) => e.provider.toLowerCase() === p && (e.plan ?? "free").toLowerCase() === plan.toLowerCase());
  if (model) {
    const m = model.toLowerCase();
    list = list.filter((e) => (e.model_pattern ?? "").toLowerCase().includes(m));
  }
  return list;
}

/**
 * Build the override body from non-null values. When several entries match
 * (one provider, many models) the most conservative (smallest) value wins,
 * because a connection-level limit covers every model on that connection.
 */
export function buildOverrides(list: LimitEntry[]): RateLimitOverrides {
  const out: RateLimitOverrides = {};
  for (const f of LIMIT_FIELDS) {
    const vals = list.map((e) => e[f]).filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
    if (vals.length) out[f] = Math.min(...vals);
  }
  return out;
}

const num = (v: unknown) => (typeof v === "number" ? String(v) : "?");

export function formatLimitsTable(entries: LimitEntry[], provider?: string): string {
  const list = provider ? entries.filter((e) => e.provider.toLowerCase() === provider.toLowerCase()) : entries;
  if (!list.length) return provider ? `No entries for provider "${provider}".` : "No entries.";
  const rows = list.map((e) => [e.provider, e.model_pattern ?? "*", num(e.rpm), num(e.rpd), num(e.tpm), num(e.tph), num(e.tpd), e.trains_on_prompts === true ? "yes" : e.trains_on_prompts === false ? "no" : "?", e.checked ?? ""]);
  const head = ["provider", "model", "rpm", "rpd", "tpm", "tph", "tpd", "trains", "checked"];
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const fmt = (r: string[]) => r.map((c, i) => c.padEnd(widths[i])).join("  ").trimEnd();
  return [fmt(head), fmt(widths.map((w) => "-".repeat(w))), ...rows.map(fmt), "", "? = unknown. tph is informational: OmniRoute has no tokens-per-hour limit field."].join("\n");
}

export interface ApplyOptions {
  connection: string;
  provider: string;
  model?: string;
  /** Plan whose rows to use: free (default), paid or bundled. */
  plan?: string;
  file?: string;
  yes?: boolean;
  baseUrl?: string;
  env?: NodeJS.ProcessEnv;
  fetch?: FetchLike;
  out?: (s: string) => void;
}

export async function applyLimits(o: ApplyOptions): Promise<number> {
  const out = o.out ?? ((s: string) => process.stdout.write(s + "\n"));
  const env = o.env ?? process.env;
  const { entries, error, path } = loadLimits(o.file);
  if (error) {
    out(error);
    return 1;
  }
  const list = entriesFor(entries, o.provider, o.model, o.plan);
  if (!list.length) {
    out(`No limits for provider "${o.provider}"${o.model ? ` and model "${o.model}"` : ""} on the ${o.plan ?? "free"} plan in ${path}.`);
    return 1;
  }
  const overrides = buildOverrides(list);
  if (!Object.keys(overrides).length) {
    out(`All rpm/rpd/tpm/tpd values for "${o.provider}" are unknown (null); nothing to apply.`);
    return 1;
  }
  const loaded = loadConfig({ env });
  const configured = loaded.endpoints?.base;
  let base = configured;
  const given = cleanValue(o.baseUrl);
  if (given) {
    try {
      base = normaliseBase(given);
    } catch (e) {
      out(messageOf(e));
      return 1;
    }
    // The management key belongs to the configured server; an argument must not send it elsewhere.
    if (configured && new URL(base).origin !== new URL(configured).origin) {
      out(`--base-url is not the configured server (${configured}), so the management key is not sent there. To use another server, change ${ENV.baseUrl} or run setup.`);
      return 1;
    }
  }
  if (!base) {
    out(`Server address unknown: set ${ENV.baseUrl} or pass --base-url. ${loaded.endpointError ?? ""}`);
    return 1;
  }
  const url = `${base}/api/providers/${encodeURIComponent(o.connection)}`;
  const body = { rateLimitOverrides: overrides };
  out(`Source: ${path} (${list.length} entr${list.length === 1 ? "y" : "ies"} for ${o.provider}${list.length > 1 ? "; smallest value per field used" : ""})`);
  if (list.length > 1) out(`Models: ${list.map((e) => e.model_pattern ?? "*").join(", ")}. Use --model <substring> to apply one model's limits instead.`);
  out(`PATCH ${url}`);
  out(JSON.stringify(body, null, 2));
  const tph = list.map((e) => e.tph).filter((v) => typeof v === "number");
  if (tph.length) out(`Note: tokens-per-hour (${tph.join(", ")}) cannot be set in OmniRoute and is not sent.`);
  if (!o.yes) {
    out(`\nDry run: nothing sent. Re-run with --yes to apply (needs the management key: ${MANAGE_KEY_ENV} in the environment, or manageKey in the config file).`);
    return 0;
  }
  const key = cleanValue(loaded.config.manageKey);
  if (!key) {
    out(`\nNo management key is set (${MANAGE_KEY_ENV}). Applying limits needs a manage-scoped key, read from the environment or the config file only (never pass keys as arguments).`);
    return 1;
  }
  registerSecret(key);
  let insecure = false;
  try {
    insecure = isInsecureRemote(url);
  } catch {
    out(`\n"${base}" is not a valid URL; nothing sent.`);
    return 1;
  }
  if (insecure) out(`\nWarning: ${new URL(url).host} is reached over plain http, so the manage key travels unencrypted. Use HTTPS or a VPN outside a trusted LAN.`);
  const f = o.fetch ?? fetch;
  try {
    const res = await f(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const text = await readTextCapped(res, 1_048_576);
    if (!res.ok) {
      out(redact(`\nFailed: HTTP ${res.status} ${errorBodyText(text).slice(0, 300)}`));
      if (res.status === 401 || res.status === 403) out(`The key ${maskKey(key)} is not accepted for management routes; it needs the manage scope.`);
      if (res.status === 404) out("Connection id not found. List connection ids in the OmniRoute dashboard (Providers) or with GET /api/providers.");
      return 1;
    }
    out(`\nApplied to connection ${o.connection}. OmniRoute applies rate-limit overrides without a restart.`);
    return 0;
  } catch (e) {
    out(redact(`\nFailed: ${messageOf(e)}`));
    return 1;
  }
}
