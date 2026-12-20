/**
 * Provider plan profile: which plan (free, paid, bundled) the user has with each provider
 * behind one OmniRoute server.
 *
 * The same provider behaves differently by plan. A Google account on a consumer plan
 * (for example Google AI Pro, used through Antigravity or Gemini CLI) sees few models but
 * a large quota; a free Gemini API key sees more models, small limits, and its prompts
 * may be used to improve Google's products. The agent needs the plan to pick models and
 * to apply the right privacy rule, so the bridge keeps a small profile per server.
 *
 * Where the plan comes from, highest first:
 *   1. user     – an entry the agent saved with the profile_set tool after the user stated
 *                 or confirmed the plan. Stored in the profile file.
 *   2. setting  – the "Provider plans" plugin setting (PROVIDER_PLANS), e.g.
 *                 "google=bundled:Pro, groq=free".
 *   3. detected – the provider appears in this key's model list. The plan stays "unknown".
 *
 * What OmniRoute exposes (checked in the 3.8.56 source): nothing
 * that gives the user's plan to an API key. /v1/models names each model's provider in
 * owned_by and marks some OpenRouter models `free: true`, which is the model's price, not the
 * account's plan. Antigravity and agy connections store a Code Assist tier, and the
 * provider tier overrides (free/cheap/premium) live under /api/settings/tier-config, but
 * both are dashboard data behind management routes, and no MCP tool returns them.
 * omniroute_check_quota returns quota numbers without a plan. So detection only finds which
 * providers are present, and a plan is never guessed: "paid" comes only from the user.
 *
 * The profile file never leaves the user's machine and is never sent to the server.
 * File: <config dir>/profiles/<host>_<port>.json, next to config.json, mode 0600 on POSIX.
 */
import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { BRAND, envName } from "./brand.js";
import type { LoadedConfig } from "./config.js";
import { redact } from "./log.js";
import type { ModelEntry } from "./proxy.js";

export const PROFILE_TOOL_NAME = `${BRAND.toolPrefix}profile`;
export const PROFILE_SET_TOOL_NAME = `${BRAND.toolPrefix}profile_set`;

export const PLANS = ["free", "paid", "bundled", "unknown"] as const;
export type Plan = (typeof PLANS)[number];
export type PlanSource = "user" | "setting" | "detected";

export interface ProviderPlan {
  plan: Plan;
  planName?: string;
  models?: string[];
  notes?: string;
  source: PlanSource;
  /** YYYY-MM-DD when the user stated or confirmed the plan. */
  confirmed?: string;
}

export interface ProfileFile {
  server: string;
  updated: string;
  providers: Record<string, ProviderPlan>;
}

/** Limits on what profile_set stores, so the file stays small and readable. */
export const MAX_MODELS = 50;
export const MAX_TEXT = 500;

/**
 * Other names for the same provider account, mapped to one profile id. Keys are route
 * prefixes and OmniRoute provider ids as they appear in model ids and owned_by.
 * All Google routes share "google": the plan belongs to the Google account, whichever
 * client (Gemini API key, Antigravity, Gemini CLI) reaches it.
 * "github" stays as is: in OmniRoute it is GitHub Copilot, not GitHub Models.
 */
export const PROVIDER_ALIASES: Readonly<Record<string, string>> = {
  gemini: "google",
  "gemini-api": "google",
  "gemini-cli": "google",
  "ai-studio": "google",
  aistudio: "google",
  "google-ai-studio": "google",
  antigravity: "google",
  agy: "google",
  kilocode: "kilo",
  "kilo-gateway": "kilo",
  kc: "kilo",
  "cloudflare-ai": "cloudflare",
  "workers-ai": "cloudflare",
  cf: "cloudflare",
  "gh-models": "github-models",
  "nvidia-nim": "nvidia",
  nim: "nvidia",
  hf: "huggingface",
  "hugging-face": "huggingface",
  "together-ai": "together",
  togetherai: "together",
  "z-ai": "zai",
  "z.ai": "zai",
  zhipu: "zai",
  dashscope: "alibaba",
  qwen: "alibaba",
  "alibaba-cloud": "alibaba",
  modelstudio: "alibaba",
  "mistral-ai": "mistral",
  "sambanova-cloud": "sambanova",
  "cohere-ai": "cohere",
};

const ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;

/** Lowercase, spaces to "-", aliases resolved. Returns undefined for an unusable id. */
export function normaliseProviderId(raw: string): string | undefined {
  const t = raw.trim().toLowerCase().replace(/\s+/g, "-");
  const id = PROVIDER_ALIASES[t] ?? t;
  return ID_RE.test(id) ? id : undefined;
}

/** Route prefixes that are not providers (combos and OmniRoute's own auto routes). */
const NOT_PROVIDERS = new Set(["combo", "auto", "omniroute", "system", "openai-compatible"]);

/**
 * Providers present in a model list: owned_by when given, else the id's first path
 * segment. Returns provider id -> model ids (as listed).
 */
export function providersInModels(models: ModelEntry[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const m of models) {
    if (m.ownedBy === "combo") continue;
    const raw = m.ownedBy?.trim() || (m.id.includes("/") ? m.id.split("/")[0] : undefined);
    if (!raw || NOT_PROVIDERS.has(raw.toLowerCase())) continue;
    const id = normaliseProviderId(raw);
    if (!id) continue;
    const list = out.get(id) ?? [];
    list.push(m.id);
    out.set(id, list);
  }
  return out;
}

export interface ParsedSetting {
  entries: Record<string, ProviderPlan>;
  problems: string[];
}

/**
 * Parse the Provider plans setting: entries "provider=plan" or "provider=plan:plan name",
 * separated by commas, semicolons or new lines. Plan names may contain spaces.
 */
export function parsePlansSetting(text: string | undefined): ParsedSetting {
  const entries: Record<string, ProviderPlan> = {};
  const problems: string[] = [];
  if (!text) return { entries, problems };
  for (const part of text.split(/[,;\n]+/)) {
    const item = part.trim();
    if (!item || item === "-") continue;
    const eq = item.indexOf("=");
    if (eq < 1) {
      problems.push(`"${item}" is not provider=plan`);
      continue;
    }
    const id = normaliseProviderId(item.slice(0, eq));
    const rest = item.slice(eq + 1).trim();
    const colon = rest.indexOf(":");
    const plan = (colon < 0 ? rest : rest.slice(0, colon)).trim().toLowerCase();
    const planName = colon < 0 ? undefined : rest.slice(colon + 1).trim() || undefined;
    if (!id) {
      problems.push(`"${item}": provider id must be letters, digits, ".", "_" or "-"`);
      continue;
    }
    if (!(PLANS as readonly string[]).includes(plan)) {
      problems.push(`"${item}": plan must be one of ${PLANS.join(", ")}`);
      continue;
    }
    entries[id] = { plan: plan as Plan, ...(planName ? { planName: planName.slice(0, MAX_TEXT) } : {}), source: "setting" };
  }
  return { entries, problems };
}

/** host_port of the configured server, safe as a file name. */
export function serverKey(base: string): string {
  const u = new URL(base);
  const port = u.port || (u.protocol === "https:" ? "443" : "80");
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/[^a-z0-9.-]/g, "_");
  return `${host}_${port}`;
}

/** The profile file for the configured server, in the folder that holds config.json. */
export function profilePath(loaded: Pick<LoadedConfig, "configPath" | "endpoints">): string | undefined {
  if (!loaded.endpoints) return undefined;
  return join(dirname(loaded.configPath), "profiles", `${serverKey(loaded.endpoints.base)}.json`);
}

const EntrySchema = z.object({
  plan: z.enum(PLANS),
  planName: z.string().max(MAX_TEXT).optional(),
  models: z.array(z.string().max(200)).max(MAX_MODELS).optional(),
  notes: z.string().max(MAX_TEXT).optional(),
  source: z.enum(["user", "setting", "detected"]),
  confirmed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
const FileSchema = z.object({
  server: z.string(),
  updated: z.string(),
  providers: z.record(z.string(), EntrySchema),
});

export interface ReadResult {
  file?: ProfileFile;
  /** Set when the file exists but cannot be used. */
  problem?: string;
}

export function readProfile(path: string): ReadResult {
  if (!existsSync(path)) return {};
  try {
    const parsed = FileSchema.safeParse(JSON.parse(readFileSync(path, "utf8")));
    if (!parsed.success) return { problem: `The profile file ${path} has an unexpected shape and was ignored: ${parsed.error.issues[0]?.message ?? "invalid"}.` };
    return { file: parsed.data as ProfileFile };
  } catch (e) {
    return { problem: `The profile file ${path} could not be read and was ignored: ${(e as Error).message}.` };
  }
}

/** Private, atomic write: a temp file with mode 0600 renamed over the old one. */
export function writeProfile(path: string, file: ProfileFile, platform: NodeJS.Platform = process.platform): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const tmp = `${path}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify(file, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
    if (platform !== "win32") chmodSync(tmp, 0o600);
    renameSync(tmp, path);
  } finally {
    rmSync(tmp, { force: true });
  }
}

export interface MergedEntry extends ProviderPlan {
  id: string;
  /** Model ids of this provider in the key's model list (detection), when read. */
  seen?: string[];
}

/** Precedence: user entry in the file > setting > detected. Sorted by provider id. */
export function mergeProfile(file: ProfileFile | undefined, setting: Record<string, ProviderPlan>, detected: Map<string, string[]> | undefined): MergedEntry[] {
  const ids = new Set<string>([...Object.keys(file?.providers ?? {}), ...Object.keys(setting), ...(detected?.keys() ?? [])]);
  const out: MergedEntry[] = [];
  for (const id of [...ids].sort()) {
    const stored = file?.providers[id];
    const seen = detected?.get(id);
    const base: ProviderPlan =
      stored && stored.source === "user" ? stored : setting[id] ?? stored ?? { plan: "unknown", source: "detected" };
    out.push({ id, ...base, ...(seen ? { seen } : {}) });
  }
  return out;
}

const today = () => new Date().toISOString().slice(0, 10);

function describe(e: MergedEntry, listRead: boolean): string {
  const plan = e.planName ? `${e.plan} (${e.planName})` : e.plan;
  const from = e.source === "user" ? `confirmed by the user${e.confirmed ? ` on ${e.confirmed}` : ""}` : e.source === "setting" ? "from the Provider plans setting" : "not known";
  const parts = [`- ${e.id}: ${plan}, ${from}.`];
  if (e.models?.length) parts.push(`Models on this plan: ${e.models.join(", ")}.`);
  if (e.seen) parts.push(`${e.seen.length} model(s) in this key's list.`);
  else if (listRead && e.source !== "detected") parts.push("Not in this key's model list.");
  if (e.notes) parts.push(`Notes: ${e.notes}`);
  return parts.join(" ");
}

export interface ProfileContext {
  loaded: LoadedConfig;
  /** The key's model list (oz_models); rejects when the proxy cannot be reached. */
  models: () => Promise<ModelEntry[]>;
  platform?: NodeJS.Platform;
  now?: () => string;
}

export const PROFILE_TOOL: Tool = {
  name: PROFILE_TOOL_NAME,
  description:
    "Show the plan (free, paid, bundled consumer plan, unknown) the user has with each provider behind this server, from the local profile, " +
    "the Provider plans setting and this key's model list. Call it at the start of gateway work. It lists the providers whose plan is unknown: " +
    `ask the user about those once, in one question, then save each answer with ${PROFILE_SET_TOOL_NAME}. Reads only; nothing is sent to the server except the model list request.`,
  inputSchema: {
    type: "object",
    properties: {
      detect: { type: "boolean", description: "Read the key's model list to find providers with no known plan. Default true." },
    },
  },
  annotations: { title: "Show provider plans", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
};

export const PROFILE_SET_TOOL: Tool = {
  name: PROFILE_SET_TOOL_NAME,
  description:
    "Save the user's plan for one provider in the local profile for this server (a file on the user's machine; the server is not changed). " +
    "Call it only after the user has stated or confirmed the plan in this conversation. Never guess a plan, and never store keys or other secrets in any field. " +
    "plan: free (free tier or trial), paid (billed API account), bundled (a consumer or team subscription such as Google AI Pro used through a client login), unknown. " +
    "Set remove to true to delete the entry.",
  inputSchema: {
    type: "object",
    properties: {
      provider: { type: "string", description: "Provider id as in model ids, e.g. google, openrouter, groq, kilo, cloudflare, nvidia, mistral, github-models. Aliases such as gemini or kilocode are mapped." },
      plan: { type: "string", enum: [...PLANS] },
      planName: { type: "string", description: "The plan's own name, e.g. \"Google AI Pro\", \"Developer\", \"Experiment\". Optional." },
      models: { type: "array", items: { type: "string" }, maxItems: MAX_MODELS, description: "Models this plan gives access to, when the user names them. Optional." },
      notes: { type: "string", description: "Short note in the user's words, e.g. \"bundled with another subscription; large quota\". Optional." },
      remove: { type: "boolean", description: "Delete this provider's entry instead of saving it." },
    },
    required: ["provider"],
  },
  annotations: { title: "Save a provider plan", readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
};

export const PROFILE_TOOLS: Tool[] = [PROFILE_TOOL, PROFILE_SET_TOOL];

export function isProfileToolName(name: string): boolean {
  return name === PROFILE_TOOL_NAME || name === PROFILE_SET_TOOL_NAME;
}

const ShowArgs = z.object({ detect: z.boolean().optional() });
const SetArgs = z
  .object({
    provider: z.string().trim().min(1),
    plan: z.enum(PLANS).optional(),
    planName: z.string().trim().max(MAX_TEXT).optional(),
    models: z.array(z.string().trim().min(1).max(200)).max(MAX_MODELS).optional(),
    notes: z.string().trim().max(MAX_TEXT).optional(),
    remove: z.boolean().optional(),
  })
  .refine((a) => a.remove || a.plan, { message: "Give plan, or remove: true." });

const text = (t: string, isError = false): CallToolResult => ({ content: [{ type: "text", text: t }], ...(isError ? { isError: true } : {}) });

export async function callProfileTool(name: string, args: Record<string, unknown> | undefined, ctx: ProfileContext): Promise<CallToolResult> {
  const path = profilePath(ctx.loaded);
  if (!path || !ctx.loaded.endpoints) return text(`The server address is not configured (${envName("BASE_URL")}), so there is no profile to read or change.`, true);
  return name === PROFILE_SET_TOOL_NAME ? setPlan(path, args, ctx) : showProfile(path, args, ctx);
}

async function showProfile(path: string, args: Record<string, unknown> | undefined, ctx: ProfileContext): Promise<CallToolResult> {
  const a = ShowArgs.safeParse(args ?? {});
  if (!a.success) return text(`Invalid arguments: ${a.error.issues.map((i) => i.message).join("; ")}`, true);
  const notes: string[] = [];
  const { file, problem } = readProfile(path);
  if (problem) notes.push(problem);
  const setting = parsePlansSetting(ctx.loaded.config.providerPlans);
  if (setting.problems.length) notes.push(`Provider plans setting (${envName("PROVIDER_PLANS")}): ignored ${setting.problems.join("; ")}.`);
  let detected: Map<string, string[]> | undefined;
  if (a.data.detect !== false) {
    try {
      detected = providersInModels(await ctx.models());
    } catch (e) {
      notes.push(`Could not read the model list, so providers were not detected: ${redact((e as Error).message)}`);
    }
  }
  const merged = mergeProfile(file, setting.entries, detected);
  const server = serverKey(ctx.loaded.endpoints!.base).replace(/_(\d+)$/, ":$1");
  const lines = [`Provider plans for ${server}. Profile file: ${path}${file ? "" : " (not created yet)"}.`];
  lines.push("Precedence: an entry the user confirmed > the Provider plans setting > detected from the model list.");
  if (merged.length === 0) lines.push("No providers known yet.");
  for (const e of merged) lines.push(describe(e, detected !== undefined));
  const unknown = merged.filter((e) => e.plan === "unknown" && e.seen);
  if (unknown.length) {
    lines.push(
      `Plan unknown for: ${unknown.map((e) => e.id).join(", ")}. Before you rely on one of these, ask the user in one question which plan they have ` +
        `(free tier, paid API, or a bundled subscription, and its name), then save each answer with ${PROFILE_SET_TOOL_NAME}. Until then treat it as a free tier for privacy and limits.`,
    );
  }
  lines.push(...notes);
  return text(lines.join("\n"));
}

async function setPlan(path: string, args: Record<string, unknown> | undefined, ctx: ProfileContext): Promise<CallToolResult> {
  const a = SetArgs.safeParse(args ?? {});
  if (!a.success) return text(`Invalid arguments: ${a.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ")}`, true);
  const id = normaliseProviderId(a.data.provider);
  if (!id) return text(`"${a.data.provider}" is not a usable provider id. Use the id from the model list, e.g. google, groq or openrouter.`, true);
  // Free text must not carry a key: refuse when redaction would change it.
  for (const v of [a.data.planName, a.data.notes, ...(a.data.models ?? [])]) {
    if (v && redact(v) !== v) return text("A field looks like it holds a key or token. Profiles must not store secrets; remove it and try again.", true);
  }
  const { file, problem } = readProfile(path);
  if (problem) return text(`${problem} Fix or delete that file, then try again.`, true);
  const now = ctx.now?.() ?? today();
  const next: ProfileFile = {
    server: serverKey(ctx.loaded.endpoints!.base),
    updated: now,
    providers: { ...(file?.providers ?? {}) },
  };
  if (a.data.remove) {
    if (!next.providers[id]) return text(`No saved entry for ${id}; nothing changed.`);
    delete next.providers[id];
  } else {
    next.providers[id] = {
      plan: a.data.plan!,
      ...(a.data.planName ? { planName: a.data.planName } : {}),
      ...(a.data.models?.length ? { models: [...new Set(a.data.models)] } : {}),
      ...(a.data.notes ? { notes: a.data.notes } : {}),
      source: "user",
      confirmed: now,
    };
  }
  try {
    writeProfile(path, next, ctx.platform);
  } catch (e) {
    return text(`Could not write ${path}: ${(e as Error).message}`, true);
  }
  const e = next.providers[id];
  return text(
    a.data.remove
      ? `Removed the saved plan for ${id} from ${path}.`
      : `Saved ${id}: ${e.plan}${e.planName ? ` (${e.planName})` : ""}, confirmed ${now}, in ${path}. This entry now wins over the Provider plans setting.`,
  );
}
