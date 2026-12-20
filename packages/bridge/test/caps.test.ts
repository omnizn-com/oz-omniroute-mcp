/**
 * Response and result size caps, and the overall time budget of one chat call.
 */
import { describe, expect, it } from "vitest";
import { cappedFetch, requestIds, tooLargeMessage, type FetchFn } from "../src/capfetch.js";
import { DEFAULT_CHAT_BUDGET_MS, DEFAULT_MAX_RESPONSE_BYTES, DEFAULT_MAX_RESULT_BYTES, loadConfig } from "../src/config.js";
import { capResult, cutNotice, cutUtf8 } from "../src/fence.js";
import { chatWithFallback, formatChatOutcome, type FetchLike } from "../src/proxy.js";
import { Bridge } from "../src/server.js";
import { UpstreamManager } from "../src/upstream.js";
import { BASE, SSE, STREAM, fakeServer, manualScheduler, probeWith, tool } from "./fakes.js";
import { envName as E } from "../src/brand.js";

function cfg(env: Record<string, string>) {
  return loadConfig({ env: { [E("BASE_URL")]: "h", ...env }, configPath: "/none", readFile: () => undefined });
}

function upstreamWith(s: ReturnType<typeof fakeServer>) {
  return new UpstreamManager({
    streamUrl: STREAM,
    sseUrl: SSE,
    base: BASE,
    mode: "auto",
    key: "k",
    timeoutMs: 5000,
    connector: s.connector,
    probe: probeWith({ httpStatus: 200, info: { transport: "streamable-http" } }),
    scheduler: manualScheduler().scheduler,
  });
}

/** A Response whose body arrives in the given chunks. */
function chunked(chunks: string[], headers: Record<string, string>, status = 200): Response {
  const enc = new TextEncoder();
  let i = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (i < chunks.length) c.enqueue(enc.encode(chunks[i++]));
      else c.close();
    },
  });
  return new Response(body, { status, headers });
}

const post = (id: number | string) => ({ method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name: "t" } }) });

describe("config: caps and budget", () => {
  it("defaults, env and file values, bad values warn", () => {
    const d = cfg({}).config;
    expect(d.maxResponseBytes).toBe(DEFAULT_MAX_RESPONSE_BYTES);
    expect(d.maxResultBytes).toBe(DEFAULT_MAX_RESULT_BYTES);
    expect(d.chatBudgetMs).toBe(DEFAULT_CHAT_BUDGET_MS);
    const e = cfg({ [E("MAX_RESPONSE_BYTES")]: "1048576", [E("MAX_RESULT_BYTES")]: "4096", [E("CHAT_BUDGET_MS")]: "60000" });
    expect(e.config).toMatchObject({ maxResponseBytes: 1_048_576, maxResultBytes: 4096, chatBudgetMs: 60_000 });
    expect(e.sources.chatBudgetMs).toBe("env");
    const f = loadConfig({ env: {}, configPath: "/c", readFile: () => JSON.stringify({ baseUrl: "h", maxResultBytes: 2048, chatBudgetMs: "5000", maxResponseBytes: 100000 }) });
    expect(f.config).toMatchObject({ maxResultBytes: 2048, chatBudgetMs: 5000, maxResponseBytes: 100_000 });
    expect(f.warnings).toEqual([]);
    const bad = cfg({ [E("MAX_RESPONSE_BYTES")]: "10", [E("CHAT_BUDGET_MS")]: "soon" });
    expect(bad.config.maxResponseBytes).toBe(DEFAULT_MAX_RESPONSE_BYTES);
    expect(bad.config.chatBudgetMs).toBe(DEFAULT_CHAT_BUDGET_MS);
    expect(bad.warnings.join("\n")).toMatch(/OZ_MAX_RESPONSE_BYTES="10".*OZ_CHAT_BUDGET_MS="soon"/s);
  });
});

describe("cappedFetch (#25a)", () => {
  it("passes small JSON bodies through unchanged", async () => {
    const f = cappedFetch(100, async () => chunked(['{"jsonrpc":"2.0",', '"id":1,"result":{}}'], { "content-type": "application/json" }));
    const r = await f("http://x", post(1));
    expect(await r.json()).toEqual({ jsonrpc: "2.0", id: 1, result: {} });
  });

  it("replaces an oversized JSON answer with a JSON-RPC error for the request id", async () => {
    const caps: string[] = [];
    const big = JSON.stringify({ jsonrpc: "2.0", id: 7, result: { content: [{ type: "text", text: "x".repeat(500) }] } });
    const f = cappedFetch(200, async () => chunked([big.slice(0, 150), big.slice(150)], { "content-type": "application/json" }), (i) => caps.push(i.kind));
    const r = await f("http://x", post(7));
    const j = (await r.json()) as { id: number; error: { message: string } };
    expect(j.id).toBe(7);
    expect(j.error.message).toBe(tooLargeMessage(200));
    expect(caps).toEqual(["json"]);
  });

  it("refuses by Content-Length before reading", async () => {
    let read = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        read++;
        c.enqueue(new Uint8Array(10));
      },
    });
    const f = cappedFetch(100, async () => new Response(body, { headers: { "content-type": "application/json", "content-length": "5000" } }));
    const j = (await (await f("http://x", post("a"))).json()) as { id: string; error: unknown };
    expect(j.id).toBe("a");
    expect(j.error).toBeDefined();
    expect(read).toBeLessThanOrEqual(2);
  });

  it("an oversized error body (no request) makes reading fail", async () => {
    const f = cappedFetch(10, async () => chunked(["0123456789abcdef"], { "content-type": "text/plain" }, 500));
    const r = await f("http://x", { method: "GET" });
    expect(r.status).toBe(500);
    await expect(r.text()).rejects.toThrow(/larger than the bridge's limit/);
  });

  it("SSE: caps per event, not per stream; drops only the oversized event on a GET stream", async () => {
    const small = (n: number) => `event: message\ndata: {"n":${n}}\n\n`;
    const huge = `data: ${"y".repeat(300)}\n\n`;
    // Total far over the cap, every event but one under it; events split across chunks.
    const stream = [small(1), small(2).slice(0, 10), small(2).slice(10) + huge.slice(0, 100), huge.slice(100), small(3) + small(4)];
    for (let i = 5; i < 40; i++) stream.push(small(i));
    const caps: string[] = [];
    const f = cappedFetch(100, async () => chunked(stream, { "content-type": "text/event-stream" }), (i) => caps.push(i.kind));
    const text = await (await f("http://x", { method: "GET" })).text();
    expect(text).not.toContain("yyyy");
    const ns = [...text.matchAll(/"n":(\d+)/g)].map((m) => Number(m[1]));
    expect(ns).toEqual([1, 2, ...Array.from({ length: 37 }, (_, i) => i + 3)]);
    expect(caps).toEqual(["sse-event"]);
  });

  it("SSE: handles CRLF event ends", async () => {
    const f = cappedFetch(40, async () => chunked([`data: {"a":1}\r\n\r\ndata: ${"z".repeat(80)}\r\n\r\n`, `data: {"b":2}\r\n\r\n`], { "content-type": "text/event-stream" }));
    const text = await (await f("http://x", { method: "GET" })).text();
    expect(text).toBe(`data: {"a":1}\r\n\r\ndata: {"b":2}\r\n\r\n`);
  });

  it("SSE on a POST: an oversized event becomes a JSON-RPC error for the request and the stream ends", async () => {
    let cancelled = false;
    const enc = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(enc.encode(`event: message\ndata: {"jsonrpc":"2.0","method":"notifications/progress","params":{}}\n\n`));
        c.enqueue(enc.encode(`event: message\ndata: ${"q".repeat(1000)}`));
      },
      cancel() {
        cancelled = true;
      },
    });
    const f = cappedFetch(200, async () => new Response(body, { headers: { "content-type": "text/event-stream" } }));
    const text = await (await f("http://x", post(3))).text();
    const events = text.split("\n\n").filter(Boolean);
    expect(events).toHaveLength(2);
    expect(events[0]).toContain("notifications/progress");
    const err = JSON.parse(events[1].replace(/^event: message\ndata: /, "")) as { id: number; error: { message: string } };
    expect(err.id).toBe(3);
    expect(err.error.message).toMatch(/OZ_MAX_RESPONSE_BYTES/);
    expect(cancelled).toBe(true);
  });

  it("leaves redirects and 202/204 answers alone", async () => {
    const redirect = new Response(null, { status: 302, headers: { location: "/x" } });
    expect(await cappedFetch(10, async () => redirect)("http://x")).toBe(redirect);
    const accepted = new Response(null, { status: 202 });
    expect(await cappedFetch(10, async () => accepted)("http://x", post(1))).toBe(accepted);
  });

  it("requestIds reads single and batch bodies, ignores notifications", () => {
    expect(requestIds(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "a" }))).toEqual([1]);
    expect(requestIds(JSON.stringify([{ id: "x", method: "a" }, { method: "notifications/x" }]))).toEqual(["x"]);
    expect(requestIds(JSON.stringify({ jsonrpc: "2.0", id: 1, result: {} }))).toEqual([]);
    expect(requestIds(undefined)).toEqual([]);
  });

  it("the SDK transport accepts it as its fetch (type check)", () => {
    const fn: FetchFn = cappedFetch(1, fetch);
    expect(typeof fn).toBe("function");
  });
});

describe("per-result cap (#25b)", () => {
  it("cutUtf8 keeps whole characters and prefers a line end", () => {
    expect(cutUtf8("ééé", 3)).toBe("é");
    expect(cutUtf8("line1\nline2 long", 10)).toBe("line1\n");
    expect(cutUtf8("short", 10)).toBe("short");
  });

  it("shares one budget across text items, keeps non-text items, drops oversized structuredContent", () => {
    const r = capResult(
      {
        content: [
          { type: "text", text: "a".repeat(60) },
          { type: "image", data: "AAAA", mimeType: "image/png" },
          { type: "text", text: "b".repeat(60) },
          { type: "resource", resource: { uri: "x://1", text: "c".repeat(60) } },
        ],
        structuredContent: { big: "s".repeat(200) },
      },
      100,
    );
    const c = r.result.content as Array<Record<string, unknown>>;
    expect(c.map((x) => x.type)).toEqual(["text", "image", "text"]);
    expect(c[2].text).toBe("b".repeat(40));
    expect(r.result.structuredContent).toBeUndefined();
    expect(r.cut).toEqual({ shown: 100, total: 180, limit: 100, droppedStructured: true });
    expect(cutNotice("t", r.cut!)).toMatch(/cut: 100 bytes of 180 bytes of text shown, 80 bytes left out.*OZ_MAX_RESULT_BYTES.*narrow the request/s);
  });

  it("leaves small results alone", () => {
    const res = { content: [{ type: "text" as const, text: "ok" }], structuredContent: { a: 1 } };
    expect(capResult(res, 100)).toEqual({ result: res });
  });

  it("bridge: a big upstream result is cut inside the fence; the note follows the end marker with the fence id", async () => {
    const s = fakeServer({ tools: [tool("omniroute_web_fetch")], onCall: () => ({ content: [{ type: "text", text: "w".repeat(5000) }] }) });
    const b = new Bridge(cfg({ [E("MCP_KEY")]: "mk", [E("TOOL_PROFILE")]: "standard", [E("MAX_RESULT_BYTES")]: "1024" }), { upstream: upstreamWith(s) });
    const r = await b.callTool("omniroute_web_fetch", { url: "https://x" });
    const items = r.content as Array<{ text: string }>;
    expect(items).toHaveLength(4);
    const id = /notice \[([0-9a-f]{12})\]/.exec(items[0].text)?.[1];
    expect(id).toBeDefined();
    expect(items[1].text).toBe("w".repeat(1024));
    expect(items[2].text).toBe(`oz-omniroute-mcp: end of untrusted content [${id}]`);
    expect(items[3].text).toMatch(new RegExp(`^oz-omniroute-mcp notice \\[${id}\\]: the result of omniroute_web_fetch was cut: 1 KB of 5 KB`));
  });

  it("bridge: unfenced read tools get a plain note", async () => {
    const s = fakeServer({ onCall: () => ({ content: [{ type: "text", text: "h".repeat(3000) }] }) });
    const b = new Bridge(cfg({ [E("MCP_KEY")]: "mk", [E("MAX_RESULT_BYTES")]: "2048" }), { upstream: upstreamWith(s) });
    const r = await b.callTool("omniroute_get_health", {});
    const items = r.content as Array<{ text: string }>;
    expect(items).toHaveLength(2);
    expect(items[0].text).toHaveLength(2048);
    expect(items[1].text).toMatch(/^oz-omniroute-mcp notice: the result of omniroute_get_health was cut/);
  });
});

describe("chat time budget (#32)", () => {
  /** Fake clock: each fetch "takes" the given ms (or times out at its signal's limit). */
  function clocked(behave: (model: string, timeoutMs: number) => { ms: number; res?: Response; timeout?: boolean }) {
    let t = 0;
    const timeouts: number[] = [];
    const seen: string[] = [];
    const f: FetchLike = async (_u, init) => {
      const model = (JSON.parse(String(init!.body)) as { model: string }).model;
      seen.push(model);
      // AbortSignal.timeout(ms) is opaque; recover ms from the fake's plan instead.
      const planned = behave(model, NaN);
      const limit = lastTimeout.v;
      timeouts.push(limit);
      if (planned.timeout || planned.ms >= limit) {
        t += limit;
        throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
      }
      t += planned.ms;
      return planned.res!;
    };
    const lastTimeout = { v: 0 };
    const realTimeout = AbortSignal.timeout.bind(AbortSignal);
    return {
      f,
      now: () => t,
      seen,
      timeouts,
      install() {
        AbortSignal.timeout = (ms: number) => {
          lastTimeout.v = ms;
          return realTimeout(10 * 60_000);
        };
        return () => {
          AbortSignal.timeout = realTimeout;
        };
      },
    };
  }
  const ok = (text: string) => new Response(JSON.stringify({ model: "m", choices: [{ finish_reason: "stop", message: { content: text } }] }), { headers: { "content-type": "application/json" } });
  const cutOff = () => new Response(JSON.stringify({ model: "m", choices: [{ finish_reason: "length", message: { content: null, reasoning_content: "thinking" } }] }), { headers: { "content-type": "application/json" } });

  it("shortens attempts to the remaining budget and names the models not tried", async () => {
    const c = clocked(() => ({ ms: 0, timeout: true }));
    const restore = c.install();
    try {
      const o = await chatWithFallback({ proxyUrl: "http://h/v1", models: ["a", "b", "c", "d"], request: { messages: [] }, timeoutMs: 50_000, budgetMs: 110_000, fetch: c.f, now: c.now });
      expect(c.seen).toEqual(["a", "b", "c"]);
      expect(c.timeouts).toEqual([50_000, 50_000, 10_000]);
      expect(o.ok).toBe(false);
      expect(o.notTried).toEqual(["d"]);
      expect(o.attempts[2].detail).toMatch(/within 10 s \(the rest of the chat budget\)/);
      const text = formatChatOutcome(o);
      expect(text).toMatch(/^All models failed\. Tried: a: timeout.*c: timeout.*\. Not tried, because the chat budget of 110 s \(OZ_CHAT_BUDGET_MS\) was spent: d\.$/s);
    } finally {
      restore();
    }
  });

  it("the finish_reason=length retry counts against the budget", async () => {
    const c = clocked((model) => (model === "a" ? { ms: 95_000, res: cutOff() } : { ms: 1, res: ok("from b") }));
    const restore = c.install();
    try {
      const o = await chatWithFallback({ proxyUrl: "http://h/v1", models: ["a", "b"], request: { messages: [] }, timeoutMs: 100_000, budgetMs: 110_000, fetch: c.f, now: c.now });
      // a: first call 95 s; retry gets only the 15 s left and times out; b has no time left.
      expect(c.timeouts).toEqual([100_000, 15_000]);
      expect(c.seen).toEqual(["a", "a"]);
      // The reasoning text of the cut-off reply is still returned.
      expect(o.ok).toBe(true);
      expect(o.text).toBe("thinking");
    } finally {
      restore();
    }
  });

  it("no budget given: per-attempt timeout only (old behaviour)", async () => {
    const c = clocked(() => ({ ms: 0, timeout: true }));
    const restore = c.install();
    try {
      const o = await chatWithFallback({ proxyUrl: "http://h/v1", models: ["a", "b", "c"], request: { messages: [] }, timeoutMs: 100_000, fetch: c.f, now: c.now });
      expect(c.timeouts).toEqual([100_000, 100_000, 100_000]);
      expect(o.notTried).toBeUndefined();
    } finally {
      restore();
    }
  });

  it("bridge passes OZ_CHAT_BUDGET_MS to the chat (real timers)", async () => {
    const seen: string[] = [];
    const f: FetchLike = (_u, init) =>
      new Promise((_res, rej) => {
        seen.push((JSON.parse(String(init!.body)) as { model: string }).model);
        const sig = init!.signal!;
        sig.addEventListener("abort", () => rej(sig.reason), { once: true });
      });
    const b = new Bridge(cfg({ [E("DEFAULT_MODEL")]: "a", [E("FALLBACK_MODELS")]: "b,c", [E("CHAT_BUDGET_MS")]: "1500", [E("TIMEOUT_MS")]: "1000" }), { fetch: f });
    const t0 = Date.now();
    const r = await b.callTool("oz_chat", { prompt: "q" });
    // Generous limit for busy machines; the check that only "a" was asked proves the budget held.
    expect(Date.now() - t0).toBeLessThan(3000);
    expect(r.isError).toBe(true);
    expect(seen).toEqual(["a"]);
    const text = (r.content as Array<{ text: string }>)[0].text;
    expect(text).toMatch(/a: timeout.*Not tried, because the chat budget of 1.5 s \(OZ_CHAT_BUDGET_MS\) was spent: b, c\./s);
  });
});
