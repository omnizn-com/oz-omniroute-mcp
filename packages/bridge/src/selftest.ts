/**
 * The self-test: one PASS, FAIL or SKIP line per thing the plugin can do, and the fix for each
 * failure. Used by the MCP tool and by `<bridge> selftest`, so both print the same report.
 *
 * It sends one short prompt to one model. Only when it picks the model itself, or the user set
 * fallback models, does a failure lead to the next one, up to three calls. The unknown-model check sends a second request that the
 * server must refuse before any model runs. Keys are reported as set or not set, never shown.
 */
import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { BRIDGE_NAME, CHAT_TOOL_NAME, DISPLAY_NAME, MODELS_TOOL_NAME, SKILL_LIST_TOOL_NAME, SKILL_READ_TOOL_NAME, envName } from "./brand.js";
import { NO_ACCOUNT_FIX, noProviderAccount } from "./chat-extras.js";
import { HttpError, PROVIDER_REJECTED_FIX, explainError, isNetworkError, isTimeout, messageOf, providerRejected, resultText, statusOf, truncate, type ExplainContext } from "./errors.js";
import { redact } from "./log.js";
import { chatWithFallback, listModels, modelOrder, substitutionNote, type Attempt, type FetchLike, type ModelEntry } from "./proxy.js";
import type { Bridge } from "./server.js";
import { SELFTEST_TOOL_NAME } from "./tool-names.js";
import { VERSION } from "./version.js";

export const SELFTEST_BUDGET_MS = 60_000;
/** A model id no server has. */
export const NO_SUCH_MODEL = "selftest-no-such-provider/no-such-model";
/** Room for a reasoning model to think and still answer. */
const CHAT_MAX_TOKENS = 1024;
/** Chat calls at most, when the first model fails. */
export const MAX_CHAT_CALLS = 3;
/** Time for a model when another one is waiting behind it. */
const CANDIDATE_MS = 12_000;

export const SELFTEST_TOOL: Tool = {
  name: SELFTEST_TOOL_NAME,
  description:
    "Test everything this plugin does and report one PASS, FAIL or SKIP line per check, with the fix for each failure: connection and keys, model list, one short chat call, installed skills, a gateway tool, and the error for an unknown model. " +
    "Call it when the user asks to test or check the plugin, and show the result unchanged. It sends one short prompt to one model (model argument, else the default and fallback models, else a small free one), tries up to two others if a model it may choose fails, and takes up to a minute.",
  inputSchema: {
    type: "object",
    properties: { model: { type: "string", description: "Model id for the chat check. Default: the configured default and fallback models, else small free models from the list." } },
  },
  annotations: { title: "Self-test", readOnlyHint: false, destructiveHint: false, openWorldHint: true },
};

export const SELFTEST_PROMPT_TEXT = `Run the plugin self-test: call the ${SELFTEST_TOOL_NAME} tool once, then copy its whole result to me word for word, in a code block, starting with the version line. ` +
  `Do not run checks of your own, call other tools, or turn the result into a table or summary. If a check failed, repeat the fix it gives in one sentence. ` +
  `If you have no ${SELFTEST_TOOL_NAME} tool, do not improvise a test: tell me the installed plugin is older than 0.3.1 and has to be updated.`;

export type CheckState = "PASS" | "FAIL" | "SKIP";
export interface SelftestCheck {
  name: string;
  state: CheckState;
  detail: string;
  fix?: string;
}
export interface SelftestReport {
  ok: boolean;
  version: string;
  passed: number;
  failed: number;
  skipped: number;
  checks: SelftestCheck[];
}

export interface SelftestOptions {
  model?: string;
  fetch?: FetchLike;
  budgetMs?: number;
  /** Time limit of each check except the chat call. */
  checkMs?: number;
  chatMs?: number;
}

const pass = (detail: string) => ({ state: "PASS" as const, detail });
const skip = (detail: string) => ({ state: "SKIP" as const, detail });
const fail = (detail: string, fix: string) => ({ state: "FAIL" as const, detail, fix });
type Outcome = ReturnType<typeof pass> | ReturnType<typeof skip> | ReturnType<typeof fail>;

/** One line, without the pointers to other checks that errors.ts adds. */
function oneLine(s: string, max = 400): string {
  const t = redact(s)
    .replace(/,? ?(?:and )?run `[^`]* doctor`\.?/gi, ".")
    .replace(/\.\.(?!\.)/g, ".")
    .replace(/ ?Help: https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return truncate(t, max);
}

/** The advice of errors.ts without the error itself, which the check's line already shows. */
function fixFor(err: unknown, ctx: ExplainContext): string {
  const text = explainError(err, ctx);
  const at = text.indexOf("\n");
  return oneLine(at > 0 ? text.slice(at) : text);
}

class OutOfTime extends Error {}

const ADDRESS_FIX = "Check the server address and port (OmniRoute's default port is 20128), that the server is running, and that no firewall blocks it.";
const NO_KEY_FIX = `Enter the API key in the plugin settings (${envName("API_KEY")}), then start a new session. In a terminal the app's settings are not visible: run \`${BRIDGE_NAME} setup\` with this program first.`;

/** Turn a failed chat attempt into an error that errors.ts can explain. */
function attemptError(a: Attempt | undefined): Error {
  if (!a) return new Error("the model was not called");
  if (a.status !== undefined) return new HttpError(a.status, a.detail ?? "");
  if (a.outcome === "timeout") return Object.assign(new Error(a.detail ?? "timed out"), { name: "TimeoutError" });
  return new Error(a.detail ?? a.outcome);
}

const NOT_CHAT = /embed|rerank|whisper|tts|speech|audio|image|video|moderation|guard|ocr/i;

/** Small models that usually answer, best first. auto/* routes come last: they try many models and can take minutes. */
const PREFERRED = [/^groq\/openai\/gpt-oss-20b$/i, /^groq\//i, /^nvidia\/.*(lightning|nano)/i, /^(?!auto\b).*:free\b/i, /^(?!auto\b).*free/i];
const AUTO_FREE = /^auto\b.*free/i;

/**
 * Models for the chat check when the user named none: one per preference, so the candidates come
 * from different providers where possible, then more of the same kinds. The same model under two
 * provider names counts once.
 */
export function pickTestModels(models: ModelEntry[], max = MAX_CHAT_CALLS): string[] {
  const ids = models.map((m) => m.id).filter((id) => !NOT_CHAT.test(id));
  const out: string[] = [];
  const bare = (id: string) => id.slice(id.indexOf("/") + 1).toLowerCase();
  const add = (id: string | undefined) => {
    if (id && out.length < max && !out.some((o) => bare(o) === bare(id))) out.push(id);
  };
  for (const re of PREFERRED) add(ids.find((id) => re.test(id) && !out.some((o) => bare(o) === bare(id) || o.split("/")[0] === id.split("/")[0])));
  for (const re of [...PREFERRED, AUTO_FREE]) for (const id of ids) if (re.test(id)) add(id);
  return out;
}

export async function runSelftest(bridge: Bridge, opts: SelftestOptions = {}): Promise<SelftestReport> {
  const { loaded, upstream } = bridge;
  const c = loaded.config;
  const e = loaded.endpoints;
  const deadline = Date.now() + (opts.budgetMs ?? SELFTEST_BUDGET_MS);
  const checkMs = opts.checkMs ?? 12_000;
  const chatMs = opts.chatMs ?? 30_000;
  const checks: SelftestCheck[] = [];
  let models: ModelEntry[] | undefined;
  let reached = false;

  /** Run one check inside its own time limit and what is left of the whole. */
  const check = async (name: string, limitMs: number, run: (ms: number) => Promise<Outcome>): Promise<void> => {
    const ms = Math.min(limitMs, deadline - Date.now());
    if (ms < 1_000) {
      checks.push({ name, ...skip("no time left; run the self-test again") });
      return;
    }
    let timer: NodeJS.Timeout | undefined;
    const limit = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new OutOfTime()), ms);
    });
    const work = run(ms);
    work.catch(() => undefined); // it may still fail after the time limit
    let o: Outcome;
    try {
      o = await Promise.race([work, limit]);
    } catch (err) {
      o =
        err instanceof OutOfTime
          ? fail(`no answer within ${Math.round(ms / 1000)} s`, "The server is slow or busy. Run the self-test again; if it stays slow, check the server.")
          : fail(oneLine(messageOf(err), 200), fixFor(err, { omniroute: upstream?.omniroute ?? false, keyKind: "mcp" }));
    } finally {
      clearTimeout(timer);
    }
    checks.push({ name, ...o, detail: oneLine(o.detail) });
  };
  const request = (ms: number) => ({ proxyUrl: e!.proxyUrl, key: c.apiKey, timeoutMs: ms, fetch: opts.fetch });

  // 1. Connection. Also fetches the model list, which check 2 reports.
  let listError: unknown;
  const keys = [
    `API key ${c.apiKey ? "set" : "not set"}`,
    `MCP key ${loaded.sources.mcpKey === "apiKey" ? "same as API key" : c.mcpKey ? "set" : "not set"}`,
    `management key ${c.manageKey ? "set" : "not set"}`,
  ].join(", ");
  await check("connection", checkMs + 3_000, async (ms) => {
    if (!e) {
      return fail(
        `no server address; ${keys}`,
        `Enter the server address in the plugin settings (${envName("BASE_URL")}), then restart the app. In a terminal the app's settings are not visible: run \`${BRIDGE_NAME} setup\` with this program first.`,
      );
    }
    const connect = upstream?.connect().catch(() => undefined);
    const t0 = Date.now();
    try {
      models = await listModels(request(ms - 1_000));
      reached = true;
    } catch (err) {
      listError = err;
      reached = statusOf(err) !== undefined || !(isNetworkError(err) || isTimeout(err));
    }
    const took = Date.now() - t0;
    if (!reached) return fail(`the server did not answer (${oneLine(messageOf(listError), 120)}); ${keys}`, ADDRESS_FIX);
    if (!c.apiKey && statusOf(listError) === 401) return fail(`server reached, but it needs a key; ${keys}`, NO_KEY_FIX);
    if (!upstream) return fail(`server reached in ${took} ms; gateway tools (MCP) are off; ${keys}`, NO_KEY_FIX);
    await connect;
    if (!upstream.connected) {
      return fail(
        `server reached in ${took} ms; MCP not connected; ${keys}`,
        upstream.lastErrorText ? oneLine(upstream.lastErrorText) : "Check that MCP is enabled on the server and that the key has the mcp:connect scope.",
      );
    }
    return pass(`server reached in ${took} ms; MCP connected; ${keys}`);
  });

  const unreached = "the server was not reached";

  // 2. Model list, and the same list filtered.
  await check("model list", 2_000, async () => {
    if (!reached) return skip(unreached);
    if (!models) return fail(oneLine(messageOf(listError), 160), fixFor(listError, { tool: MODELS_TOOL_NAME, omniroute: upstream?.omniroute ?? false, keyKind: "proxy" }));
    if (!models.length) return fail("the server lists no models for this key", "Connect a provider on the server, or allow models for this key.");
    const prefixes = models.map((m) => /^([^/]+\/)/.exec(m.id)?.[1]).filter((p): p is string => Boolean(p));
    const filter = prefixes.find((p) => p.toLowerCase() === "groq/") ?? prefixes[0];
    const n = filter ? models.filter((m) => m.id.toLowerCase().includes(filter.toLowerCase())).length : 0;
    return pass(`${models.length} models${filter ? `; ${n} match "${filter}"` : ""}`);
  });

  // 3. One short chat call. The fetch guard stops chatWithFallback's retry, so each model gets one call.
  const chatBlocked = bridge.bridgeToolVisible(CHAT_TOOL_NAME) ? undefined : `${CHAT_TOOL_NAME} is turned off in the plugin settings`;
  await check("chat", chatMs + 1_000, async (ms) => {
    if (!reached) return skip(unreached);
    if (chatBlocked) return skip(chatBlocked);
    const asked = opts.model?.trim();
    const configured = modelOrder(undefined, c.defaultModel, c.fallbackModels);
    const picked = !asked && !configured.length;
    const candidates = (asked ? [asked] : picked ? pickTestModels(models ?? []) : configured).slice(0, MAX_CHAT_CALLS);
    if (!candidates.length) return skip("no default model is set and no free model is listed; run the self-test with a model id to test chat");
    const end = Date.now() + ms - 500;
    const failures: Array<{ model: string; reason: string; attempt: Attempt | undefined }> = [];
    for (const [i, model] of candidates.entries()) {
      const left = end - Date.now();
      if (left < 1_000) break;
      let calls = 0;
      const once: FetchLike = ((...a: Parameters<typeof fetch>) => (calls++ ? Promise.reject(new Error("one call only")) : (opts.fetch ?? fetch)(...a))) as FetchLike;
      const o = await chatWithFallback({
        ...request(i < candidates.length - 1 ? Math.min(left, CANDIDATE_MS) : left),
        fetch: once,
        models: [model],
        request: { messages: [{ role: "user", content: "Reply with: pong" }], max_tokens: CHAT_MAX_TOKENS, reasoning_effort: "low" },
      });
      const a = o.attempts.at(-1);
      if (o.ok) {
        const served = !o.substitutedBy && o.servedModel && o.servedModel !== model ? `, answered by ${o.servedModel}` : "";
        const before = failures.length ? ` (after ${failures.length} failed: ${failures.map((x) => `${x.model}: ${x.reason}`).join("; ")})` : "";
        const reply = `replied ${JSON.stringify(truncate(o.text.replace(/\s+/g, " ").trim(), 40))} in ${a?.ms ?? 0} ms`;
        return pass(o.substitutedBy ? `${substitutionNote(o)} It ${reply}${before}` : `${model}${served} ${reply}${before}`);
      }
      failures.push({ model, attempt: a, reason: a?.outcome === "empty" ? "empty reply" : oneLine(messageOf(attemptError(a)), candidates.length > 1 ? 100 : 160) });
      // Another model cannot help when the key was refused or the server went away.
      const keyRefused = (a?.status === 401 || a?.status === 403) && !noProviderAccount(a.detail);
      if (keyRefused || a?.outcome === "network-error") break;
    }
    if (!failures.length) return skip("no time was left for a chat call; run the self-test again");
    const last = failures.at(-1);
    const a = last?.attempt;
    const detail = failures.length > 1 ? `none of ${failures.length} models answered: ${failures.map((x) => `${x.model}: ${x.reason}`).join("; ")}` : `${last?.model}: ${last?.reason}`;
    const own = picked ? "The self-test picked the model itself, and free models often fail or run out. " : "";
    if (a?.status === 401 && !noProviderAccount(a.detail)) return fail(detail, fixFor(attemptError(a), { omniroute: false, keyKind: "proxy" }));
    if (failures.some((x) => providerRejected(x.attempt ?? {}))) return fail(detail, `${own}${PROVIDER_REJECTED_FIX}`);
    if (noProviderAccount(a?.detail)) return fail(detail, `${own}${NO_ACCOUNT_FIX} Run the self-test with another model id.`);
    return fail(detail, `${own}Run the self-test with another model id, such as one you use. The server may have no working account for this model, or its limit is used up.`);
  });

  // 4 and 5. Skills installed on the server. Optional there, so "none" is a SKIP.
  const noMcp = !reached ? unreached : !upstream?.connected ? "needs the MCP connection" : undefined;
  let firstSkill: string | undefined;
  let skillsSkip = "no skill to read";
  await check("skill list", checkMs, async () => {
    if (noMcp) return skip((skillsSkip = noMcp));
    if (!bridge.bridgeToolVisible(SKILL_LIST_TOOL_NAME)) return skip((skillsSkip = `${SKILL_LIST_TOOL_NAME} is turned off in the plugin settings`));
    const problem = await bridge.skillsReady();
    if (problem) return skip(`none available (optional). ${problem}`);
    const entries = bridge.skills!.entries;
    firstSkill = entries[0].slug;
    return pass(`${entries.length} skills installed on the server`);
  });
  await check("skill read", checkMs, async () => {
    if (!firstSkill) return skip(skillsSkip);
    if (!bridge.bridgeToolVisible(SKILL_READ_TOOL_NAME)) return skip(`${SKILL_READ_TOOL_NAME} is turned off in the plugin settings`);
    const t = await bridge.skills!.read(firstSkill);
    return pass(`${firstSkill}: lines ${t.from} to ${t.to} of ${t.total ?? "an unknown total"}`);
  });

  // 6. One of the gateway's own read tools.
  await check("gateway tool", checkMs, async () => {
    if (noMcp) return skip(noMcp);
    const offered = (n: string) => upstream!.tools.some((t) => t.name === n) && bridge.isVisible(n);
    const tool = bridge.manageUpstream && offered("omniroute_cache_stats") ? "omniroute_cache_stats" : offered("omniroute_get_health") ? "omniroute_get_health" : undefined;
    if (!tool) return skip("no OmniRoute read tool is visible with this server and tool profile");
    const r = await bridge.callTool(tool, {});
    const text = resultText(r);
    return r.isError ? fail(`${tool}: ${oneLine(text, 160)}`, oneLine(text)) : pass(`${tool} answered (${Buffer.byteLength(text, "utf8")} bytes)`);
  });

  // 7. An unknown model must give a clear error. No fallbacks, so no model runs.
  await check("unknown model", checkMs, async (ms) => {
    if (!reached) return skip(unreached);
    if (chatBlocked) return skip(chatBlocked);
    const o = await chatWithFallback({ ...request(ms - 500), models: [NO_SUCH_MODEL], request: { messages: [{ role: "user", content: "Reply with: pong" }], max_tokens: 1 } });
    const a = o.attempts.at(-1);
    if (o.ok || a?.outcome === "empty") return fail("the server answered for a model id that does not exist", "The server replaces unknown ids with another model. Copy model ids from the model list, and check which model answered.");
    const clear = a?.status === 404 || noProviderAccount(a?.detail) || ((a?.status === 400 || a?.status === 422) && /model|provider/i.test(a.detail ?? ""));
    if (clear) return pass(`refused with a clear error (HTTP ${a!.status})`);
    const err = attemptError(a);
    return fail(oneLine(messageOf(err), 160), a?.status === 401 ? fixFor(err, { omniroute: false, keyKind: "proxy" }) : "The server did not say that the model is unknown. Copy model ids from the model list, so this error does not come up.");
  });

  const count = (s: CheckState) => checks.filter((x) => x.state === s).length;
  const failed = count("FAIL");
  return { ok: failed === 0, version: VERSION, passed: count("PASS"), failed, skipped: count("SKIP"), checks };
}

export function formatSelftest(r: SelftestReport): string {
  const width = Math.max(...r.checks.map((c) => c.name.length));
  const lines = [`${DISPLAY_NAME} v${r.version} self-test`, "", ...r.checks.map((c) => `${c.state}  ${c.name.padEnd(width)}  ${c.detail}`)];
  lines.push("", `${r.passed} passed, ${r.failed} failed, ${r.skipped} skipped`);
  const failed = r.checks.filter((c) => c.state === "FAIL");
  if (failed.length) lines.push("", "To fix:", ...failed.map((c) => `- ${c.name}: ${c.fix}`));
  return redact(lines.join("\n"));
}

const Args = z.object({ model: z.string().optional() });

export async function callSelftest(bridge: Bridge, raw: Record<string, unknown> | undefined, opts: SelftestOptions = {}): Promise<CallToolResult> {
  const a = Args.safeParse(raw ?? {});
  if (!a.success) return { content: [{ type: "text", text: "Invalid arguments: model must be text." }], isError: true };
  return { content: [{ type: "text", text: formatSelftest(await runSelftest(bridge, { ...opts, ...a.data })) }] };
}
