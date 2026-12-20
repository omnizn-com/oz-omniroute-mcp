/**
 * Bridge tools that use the OpenAI-compatible proxy (`{proxyUrl}` = …/v1):
 * The chat and models bridge tools. Work with any OpenAI-compatible server.
 */
import { HttpError, isTimeout, messageOf, providerRejected, truncate } from "./errors.js";
import { MODELS_TOOL_NAME, cliCommand, envName } from "./brand.js";

export type FetchLike = typeof fetch;

/** Largest chat or model-list body the bridge reads (a misbehaving server must not exhaust memory). */
export const MAX_BODY_BYTES = 32 * 1_048_576;

/** Read a response body as text, refusing more than maxBytes. */
export async function readTextCapped(res: Response, maxBytes = MAX_BODY_BYTES): Promise<string> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await res.body?.cancel().catch(() => undefined);
    throw new Error(`response too large (${declared} bytes; limit ${maxBytes})`);
  }
  if (!res.body) return res.text();
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new Error(`response too large (over ${maxBytes} bytes)`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatRequest {
  messages: ChatMessage[];
  max_tokens?: number;
  reasoning_effort?: string;
  temperature?: number;
}

export interface ParsedChat {
  content?: string;
  reasoning?: string;
  model?: string;
  finishReason?: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

/**
 * Read an OpenAI chat.completion body. Reasoning models behind OmniRoute often
 * return `content: null` with the answer in `reasoning_content` (DeepSeek/OmniRoute
 * style) or `reasoning` (Groq and OpenRouter style). Both are read.
 */
export function parseChatResponse(json: unknown): ParsedChat {
  const j = (json ?? {}) as Record<string, unknown>;
  const choices = Array.isArray(j.choices) ? (j.choices as Array<Record<string, unknown>>) : [];
  const c0 = choices[0] ?? {};
  const msg = (c0.message ?? c0.delta ?? {}) as Record<string, unknown>;
  const content = textOf(msg.content);
  const reasoning = textOf(msg.reasoning_content) ?? textOf(msg.reasoning) ?? textOf(msg.thinking);
  return {
    content,
    reasoning,
    model: typeof j.model === "string" ? j.model : undefined,
    finishReason: typeof c0.finish_reason === "string" ? c0.finish_reason : undefined,
    usage: (j.usage as ParsedChat["usage"]) ?? undefined,
  };
}

/** content can be a string or an array of parts ({type:"text",text}). */
function textOf(v: unknown): string | undefined {
  if (typeof v === "string") return v.trim() === "" ? undefined : v;
  if (Array.isArray(v)) {
    const s = v
      .map((p) => (typeof p === "string" ? p : p && typeof p === "object" && typeof (p as { text?: unknown }).text === "string" ? (p as { text: string }).text : ""))
      .join("");
    return s.trim() === "" ? undefined : s;
  }
  return undefined;
}

export interface Attempt {
  model: string;
  outcome: "answered" | "timeout" | "http-error" | "network-error" | "empty";
  status?: number;
  detail?: string;
  ms: number;
}

export interface ChatOutcome {
  ok: boolean;
  text: string;
  /** True when the answer came from reasoning_content/reasoning because content was null. */
  fromReasoning: boolean;
  requestedModel?: string;
  /** Model id the server reported in the response. */
  servedModel?: string;
  finishReason?: string;
  usage?: ParsedChat["usage"];
  /** Routing, cost and cache details from the server's response headers ("name: value"), when it sends any. */
  routeInfo?: string[];
  /** Set when OmniRoute's emergency fallback answered with another model than the one asked for. */
  substitutedBy?: string;
  attempts: Attempt[];
  /** Models not tried because the overall chat budget was spent. */
  notTried?: string[];
  /** The budget that applied, in ms. */
  budgetMs?: number;
}

export interface ChatOptions {
  proxyUrl: string;
  key?: string;
  /** Ordered list: requested/default model first, then fallbacks. */
  models: string[];
  request: ChatRequest;
  /** Per-attempt timeout. */
  timeoutMs: number;
  /**
   * Overall time for the whole call: every attempt (and the finish_reason=length retry)
   * gets min(timeoutMs, what is left); no new attempt starts with less than
   * MIN_ATTEMPT_MS left. Default: no overall budget.
   */
  budgetMs?: number;
  fetch?: FetchLike;
  /** Clock (tests). */
  now?: () => number;
}

/** No model is tried with less time than this left in the chat budget. */
export const MIN_ATTEMPT_MS = 1_000;

/** Build the ordered, de-duplicated model list. */
export function modelOrder(requested: string | undefined, defaultModel: string | undefined, fallbacks: string[]): string[] {
  const out: string[] = [];
  for (const m of [requested ?? defaultModel, ...fallbacks]) if (m && !out.includes(m)) out.push(m);
  return out;
}

/** Failures worth trying the next model for: timeouts, network, 404 (unknown model), 408, 429, 5xx, a provider that rejected the call, empty answers. */
export function isRetryable(a: Attempt): boolean {
  if (a.outcome === "timeout" || a.outcome === "network-error" || a.outcome === "empty") return true;
  if (a.outcome === "http-error" && a.status !== undefined) return a.status >= 500 || a.status === 404 || a.status === 408 || a.status === 429 || providerRejected(a);
  return false;
}

function authHeaders(key?: string): Record<string, string> {
  return key ? { Authorization: `Bearer ${key}` } : {};
}

export async function chatWithFallback(opts: ChatOptions): Promise<ChatOutcome> {
  const f = opts.fetch ?? fetch;
  const attempts: Attempt[] = [];
  if (opts.models.length === 0) {
    return {
      ok: false,
      text: `No model given. Pass \`model\`, or set ${envName("DEFAULT_MODEL")}. Use ${MODELS_TOOL_NAME} to list model ids (OmniRoute also offers auto/* combos).`,
      fromReasoning: false,
      attempts,
    };
  }
  const now = opts.now ?? Date.now;
  const deadline = opts.budgetMs !== undefined ? now() + opts.budgetMs : Infinity;
  /** Time for the next request: the per-attempt timeout, shortened to what is left of the budget. */
  const slot = () => Math.min(opts.timeoutMs, deadline - now());
  const failed = (notTried: string[]): ChatOutcome => ({
    ok: false,
    text: "",
    fromReasoning: false,
    attempts,
    ...(notTried.length ? { notTried } : {}),
    ...(opts.budgetMs !== undefined ? { budgetMs: opts.budgetMs } : {}),
  });
  for (const [i, model] of opts.models.entries()) {
    const attemptMs = slot();
    if (attemptMs < MIN_ATTEMPT_MS) return failed(opts.models.slice(i));
    const t0 = now();
    const body = JSON.stringify({ model, stream: false, ...stripUndefined(opts.request) });
    try {
      const res = await f(`${opts.proxyUrl}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", ...authHeaders(opts.key) },
        body,
        signal: AbortSignal.timeout(attemptMs),
      });
      const text = await readTextCapped(res);
      if (!res.ok) {
        const a: Attempt = { model, outcome: "http-error", status: res.status, detail: truncate(errorBodyText(text), 300), ms: now() - t0 };
        attempts.push(a);
        if (isRetryable(a)) continue;
        break;
      }
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        attempts.push({ model, outcome: "http-error", status: res.status, detail: `response is not JSON: ${truncate(text, 200)}`, ms: now() - t0 });
        break;
      }
      let p = parseChatResponse(json);
      // Reasoning models (e.g. gpt-oss on Groq) can spend the whole max_tokens on reasoning and
      // stop with finish_reason "length" and no reply. Retry the same model
      // once with more room and low effort before falling back to the reasoning text.
      // The retry counts against the budget too; skipped when too little is left.
      if (p.content === undefined && p.finishReason === "length") {
        const retryMs = slot();
        const retry = retryMs >= MIN_ATTEMPT_MS ? await retryWithRoom(f, opts, model, retryMs) : undefined;
        if (retry) p = retry;
      }
      const answer = p.content ?? p.reasoning;
      if (!answer) {
        attempts.push({ model, outcome: "empty", detail: `no content${p.finishReason ? ` (finish_reason ${p.finishReason})` : ""}`, ms: now() - t0 });
        continue;
      }
      attempts.push({ model, outcome: "answered", ms: now() - t0 });
      const routeInfo = routeHeaders(res.headers);
      const substitutedBy = emergencyFallback(res.headers);
      return {
        ok: true,
        text: answer,
        fromReasoning: p.content === undefined,
        requestedModel: model,
        servedModel: p.model,
        finishReason: p.finishReason,
        usage: p.usage,
        ...(routeInfo.length ? { routeInfo } : {}),
        ...(substitutedBy ? { substitutedBy } : {}),
        attempts,
      };
    } catch (err) {
      attempts.push({
        model,
        outcome: isTimeout(err) ? "timeout" : "network-error",
        detail: isTimeout(err)
          ? `no answer within ${Math.round(attemptMs / 1000)} s${attemptMs < opts.timeoutMs ? " (the rest of the chat budget)" : ""}`
          : truncate(messageOf(err), 200),
        ms: now() - t0,
      });
    }
  }
  return failed([]);
}

/** One retry for a reply cut off by max_tokens: more tokens (4x, at least 4096, at most 16384) and reasoning_effort "low" unless the caller set one. */
async function retryWithRoom(f: typeof fetch, opts: ChatOptions, model: string, timeoutMs: number): Promise<ReturnType<typeof parseChatResponse> | undefined> {
  const prev = opts.request.max_tokens;
  const max_tokens = Math.min(16384, Math.max(4096, (prev ?? 1024) * 4));
  const request = { ...opts.request, max_tokens, reasoning_effort: opts.request.reasoning_effort ?? "low" };
  try {
    const res = await f(`${opts.proxyUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...authHeaders(opts.key) },
      body: JSON.stringify({ model, stream: false, ...stripUndefined(request) }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return undefined;
    const p = parseChatResponse(JSON.parse(await readTextCapped(res)));
    return p.content !== undefined ? p : undefined;
  } catch {
    return undefined;
  }
}

/** Header names that may carry routing, cost or cache details (proxies use different names). */
const ROUTE_HEADER = /^x-.*(model|provider|route|combo|cost|price|cache)/i;
const SECRET_HEADER = /key|auth|token|cookie|secret|session/i;
const MAX_ROUTE_HEADERS = 8;

/**
 * Routing, cost and cache details a proxy reports in response headers, for example the model
 * that actually served a combo or the cost of the call. Names vary between proxies, so this
 * takes any x-* header whose name mentions model, provider, route, combo, cost, price or cache,
 * skips anything that looks like a credential, and keeps values short and printable.
 */
export function routeHeaders(h: Headers | undefined): string[] {
  if (!h || typeof h.forEach !== "function") return [];
  const out: string[] = [];
  h.forEach((value, name) => {
    if (out.length >= MAX_ROUTE_HEADERS || !ROUTE_HEADER.test(name) || SECRET_HEADER.test(name)) return;
    const v = value.replace(/[^\x20-\x7e]/g, "").trim();
    if (v) out.push(`${name.toLowerCase()}: ${truncate(v, 120)}`);
  });
  return out;
}

/**
 * OmniRoute can answer with another model when the requested one fails. It says so only in a header:
 * "x-omniroute-emergency-fallback: from=<provider/model>; to=<provider/model>" (seen on 3.8.55).
 * Returns the model that answered.
 */
export function emergencyFallback(h: Headers | undefined): string | undefined {
  const v = h?.get?.("x-omniroute-emergency-fallback")?.replace(/[^\x20-\x7e]/g, "").trim();
  if (!v) return undefined;
  return truncate(/(?:^|;)\s*to=([^;]+)/i.exec(v)?.[1].trim() || "another model", 120);
}

/** The sentence about a substitution, or "" when the requested model answered. */
export function substitutionNote(o: ChatOutcome): string {
  return o.substitutedBy ? `Requested ${o.requestedModel} failed on the server; OmniRoute served ${o.substitutedBy} instead.` : "";
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** Pull `error.message` out of an OpenAI-style error body when there is one. */
export function errorBodyText(text: string): string {
  try {
    const j = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
    if (typeof j.error === "string") return j.error;
    if (j.error?.message) return j.error.message;
    if (j.message) return j.message;
  } catch {
    /* not JSON */
  }
  return text;
}

/** Render a chat outcome as tool output. */
export function formatChatOutcome(o: ChatOutcome): string {
  const tried = o.attempts
    .map((a) => `${a.model}: ${a.outcome}${a.status ? ` ${a.status}` : ""}${a.detail ? ` (${a.detail})` : ""} [${a.ms} ms]`)
    .join("; ");
  if (!o.ok) {
    const skipped = o.notTried?.length
      ? `${o.attempts.length ? " " : ""}Not tried, because the chat budget of ${+((o.budgetMs ?? 0) / 1000).toFixed(1)} s (${envName("CHAT_BUDGET_MS")}) was spent: ${o.notTried.join(", ")}.`
      : "";
    if (!o.attempts.length) return o.text ? o.text + skipped : skipped.trim();
    const hints: string[] = [];
    if (o.attempts.some((a) => a.outcome === "http-error" && a.status === 404)) {
      hints.push(`For a 404, check the model id: call ${MODELS_TOOL_NAME} with a filter to find one this key can use.`);
    }
    if (o.attempts.every((a) => a.outcome === "network-error")) {
      hints.push(`The server could not be reached: check the "Server address" setting (${envName("BASE_URL")}) and that the server is running, then run \`${cliCommand("doctor")}\`.`);
    }
    return `All models failed. Tried: ${tried}${skipped ? "." + skipped : ""}${hints.length ? `\n${hints.join("\n")}` : ""}`;
  }
  const meta = [`model: ${o.requestedModel}${o.servedModel && o.servedModel !== o.requestedModel ? ` (served by ${o.servedModel})` : ""}`];
  if (o.fromReasoning) meta.push("content was empty; showing the model's reasoning text");
  if (o.finishReason && o.finishReason !== "stop") meta.push(`finish_reason: ${o.finishReason}`);
  if (o.usage?.total_tokens) meta.push(`tokens: ${o.usage.total_tokens}`);
  if (o.routeInfo?.length) meta.push(`server: ${o.routeInfo.join("; ")}`);
  if (o.attempts.length > 1) meta.push(`tried: ${tried}`);
  const swapped = substitutionNote(o);
  return `${swapped ? `${swapped}\n\n` : ""}${o.text}\n\n---\n[${meta.join(" | ")}]`;
}

export interface ModelEntry {
  id: string;
  contextLength?: number;
  ownedBy?: string;
}

export async function listModels(opts: { proxyUrl: string; key?: string; timeoutMs: number; fetch?: FetchLike }): Promise<ModelEntry[]> {
  const f = opts.fetch ?? fetch;
  const res = await f(`${opts.proxyUrl}/models`, {
    headers: { Accept: "application/json", ...authHeaders(opts.key) },
    signal: AbortSignal.timeout(opts.timeoutMs),
  });
  const text = await readTextCapped(res);
  if (!res.ok) throw new HttpError(res.status, errorBodyText(text), `${opts.proxyUrl}/models`);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`GET ${opts.proxyUrl}/models did not return JSON: ${truncate(text, 200)}`);
  }
  return parseModels(json);
}

export function parseModels(json: unknown): ModelEntry[] {
  const j = json as { data?: unknown; models?: unknown } | unknown[];
  const arr = Array.isArray(j) ? j : Array.isArray((j as { data?: unknown }).data) ? ((j as { data: unknown[] }).data) : Array.isArray((j as { models?: unknown }).models) ? ((j as { models: unknown[] }).models) : [];
  const out: ModelEntry[] = [];
  for (const m of arr) {
    if (!m || typeof m !== "object") continue;
    const r = m as Record<string, unknown>;
    const id = typeof r.id === "string" ? r.id : typeof r.name === "string" ? r.name : undefined;
    if (!id) continue;
    const ctx = r.context_length ?? r.context_window ?? r.max_context_length ?? r.contextLength;
    out.push({ id, contextLength: typeof ctx === "number" ? ctx : undefined, ownedBy: typeof r.owned_by === "string" ? r.owned_by : undefined });
  }
  return out;
}

export const MODELS_DEFAULT_LIMIT = 100;
export const MODELS_MAX_LIMIT = 500;

export function formatModels(all: ModelEntry[], filter: string | undefined, limit: number | undefined): string {
  const f = filter?.trim().toLowerCase();
  const matches = f ? all.filter((m) => m.id.toLowerCase().includes(f) || m.ownedBy?.toLowerCase().includes(f)) : all;
  const cap = Math.min(Math.max(1, limit ?? MODELS_DEFAULT_LIMIT), MODELS_MAX_LIMIT);
  const shown = matches.slice(0, cap);
  const lines = shown.map((m) => `${m.id}${m.contextLength ? `  (context ${m.contextLength})` : ""}${m.ownedBy === "combo" ? "  [combo]" : ""}`);
  const head = `${matches.length} model(s)${f ? ` matching "${filter}"` : ""} of ${all.length}; showing ${shown.length}.`;
  const more = matches.length > shown.length ? `\n… ${matches.length - shown.length} more. Narrow with \`filter\` or raise \`limit\` (max ${MODELS_MAX_LIMIT}).` : "";
  return `${head}\n${lines.join("\n")}${more}`;
}
