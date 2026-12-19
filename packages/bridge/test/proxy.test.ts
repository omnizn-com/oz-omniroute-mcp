import { describe, expect, it } from "vitest";
import { chatWithFallback, formatChatOutcome, formatModels, isRetryable, modelOrder, parseChatResponse, parseModels, type FetchLike } from "../src/proxy.js";

function respond(status: number, body: unknown): Response {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const completion = (content: string | null, extra: Record<string, unknown> = {}, model = "served/x") => ({
  id: "c1",
  object: "chat.completion",
  model,
  choices: [{ index: 0, message: { role: "assistant", content, ...extra }, finish_reason: "stop" }],
  usage: { prompt_tokens: 3, completion_tokens: 5, total_tokens: 8 },
});

describe("parseChatResponse", () => {
  it("reads content", () => {
    expect(parseChatResponse(completion("hi")).content).toBe("hi");
  });
  it("content null → reasoning_content", () => {
    const p = parseChatResponse(completion(null, { reasoning_content: "thought answer" }));
    expect(p.content).toBeUndefined();
    expect(p.reasoning).toBe("thought answer");
  });
  it("content null → reasoning (Groq/OpenRouter style)", () => {
    expect(parseChatResponse(completion(null, { reasoning: "r" })).reasoning).toBe("r");
  });
  it("content as parts; empty string counts as empty", () => {
    expect(parseChatResponse(completion(null, {})).content).toBeUndefined();
    const parts = { choices: [{ message: { content: [{ type: "text", text: "a" }, { type: "text", text: "b" }] } }] };
    expect(parseChatResponse(parts).content).toBe("ab");
    expect(parseChatResponse(completion("  ")).content).toBeUndefined();
    expect(parseChatResponse(null).content).toBeUndefined();
  });
});

describe("model order and fallback", () => {
  it("dedupes requested/default + fallbacks", () => {
    expect(modelOrder(undefined, "a", ["b", "a", "c"])).toEqual(["a", "b", "c"]);
    expect(modelOrder("x", "a", ["b"])).toEqual(["x", "b"]);
    expect(modelOrder(undefined, undefined, [])).toEqual([]);
  });

  it("retryable rules", () => {
    expect(isRetryable({ model: "m", outcome: "http-error", status: 503, ms: 0 })).toBe(true);
    expect(isRetryable({ model: "m", outcome: "http-error", status: 429, ms: 0 })).toBe(true);
    expect(isRetryable({ model: "m", outcome: "http-error", status: 400, ms: 0 })).toBe(false);
    expect(isRetryable({ model: "m", outcome: "timeout", ms: 0 })).toBe(true);
  });

  it("tries fallbacks in order on 5xx and timeout, reports which answered", async () => {
    const seen: string[] = [];
    const f: FetchLike = async (_url, init) => {
      const body = JSON.parse(String(init!.body)) as { model: string; stream: boolean; max_tokens?: number };
      seen.push(body.model);
      expect(body.stream).toBe(false);
      if (body.model === "a") return respond(502, { error: { message: "upstream down" } });
      if (body.model === "b") throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
      return respond(200, completion(null, { reasoning_content: "from c" }, "provider/c-1"));
    };
    const o = await chatWithFallback({ proxyUrl: "http://h/v1", key: "k", models: ["a", "b", "c", "d"], request: { messages: [{ role: "user", content: "q" }] }, timeoutMs: 1000, fetch: f });
    expect(seen).toEqual(["a", "b", "c"]);
    expect(o.ok).toBe(true);
    expect(o.text).toBe("from c");
    expect(o.fromReasoning).toBe(true);
    expect(o.requestedModel).toBe("c");
    expect(o.attempts.map((a) => a.outcome)).toEqual(["http-error", "timeout", "answered"]);
    const text = formatChatOutcome(o);
    expect(text).toMatch(/model: c \(served by provider\/c-1\)/);
    expect(text).toMatch(/a: http-error 502/);
    expect(text).toMatch(/b: timeout/);
    expect(text).toMatch(/reasoning/);
  });

  it("stops on a non-retryable 4xx", async () => {
    const seen: string[] = [];
    const f: FetchLike = async (_u, init) => {
      seen.push((JSON.parse(String(init!.body)) as { model: string }).model);
      return respond(400, { error: { message: "bad request" } });
    };
    const o = await chatWithFallback({ proxyUrl: "http://h/v1", models: ["a", "b"], request: { messages: [] }, timeoutMs: 1000, fetch: f });
    expect(seen).toEqual(["a"]);
    expect(o.ok).toBe(false);
    expect(formatChatOutcome(o)).toMatch(/All models failed.*a: http-error 400 \(bad request\)/);
  });

  it("empty answer moves on; no model gives a clear message", async () => {
    const f: FetchLike = async (_u, init) => {
      const m = (JSON.parse(String(init!.body)) as { model: string }).model;
      return respond(200, m === "a" ? completion(null) : completion("ok"));
    };
    const o = await chatWithFallback({ proxyUrl: "http://h/v1", models: ["a", "b"], request: { messages: [] }, timeoutMs: 1000, fetch: f });
    expect(o.text).toBe("ok");
    expect(o.attempts[0].outcome).toBe("empty");
    const none = await chatWithFallback({ proxyUrl: "http://h/v1", models: [], request: { messages: [] }, timeoutMs: 1000, fetch: f });
    expect(none.ok).toBe(false);
    expect(none.text).toMatch(/OZ_DEFAULT_MODEL/);
  });

  it("sends the key and the parameters", async () => {
    let auth: string | null = null;
    let body: Record<string, unknown> = {};
    const f: FetchLike = async (url, init) => {
      expect(String(url)).toBe("http://h/v1/chat/completions");
      auth = new Headers(init!.headers).get("authorization");
      body = JSON.parse(String(init!.body)) as Record<string, unknown>;
      return respond(200, completion("x"));
    };
    await chatWithFallback({ proxyUrl: "http://h/v1", key: "secret", models: ["m"], request: { messages: [], max_tokens: 50, reasoning_effort: "low" }, timeoutMs: 1000, fetch: f });
    expect(auth).toBe("Bearer secret");
    expect(body.max_tokens).toBe(50);
    expect(body.reasoning_effort).toBe("low");
    expect("temperature" in body).toBe(false);
  });
});

describe("models", () => {
  it("parses and filters with a cap", () => {
    const all = parseModels({ object: "list", data: [{ id: "groq/llama", context_length: 131072 }, { id: "auto/best-free", owned_by: "combo" }, { id: "kilo/free-x" }, { nope: 1 }] });
    expect(all).toHaveLength(3);
    const out = formatModels(all, "FREE", 1);
    expect(out).toMatch(/2 model\(s\) matching "FREE" of 3; showing 1/);
    expect(out).toMatch(/auto\/best-free {2}\[combo\]/);
    expect(out).toMatch(/1 more/);
    expect(formatModels(all, undefined, undefined)).toMatch(/groq\/llama {2}\(context 131072\)/);
  });
});

describe("reply cut off by max_tokens", () => {
  it("retries the same model once with more room and low effort", async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const f: FetchLike = async (_url, init) => {
      const b = JSON.parse(String(init?.body));
      bodies.push(b);
      if (bodies.length === 1) {
        return respond(200, { model: "m", choices: [{ finish_reason: "length", message: { role: "assistant", content: null, reasoning_content: "thinking..." } }] });
      }
      return respond(200, { model: "m", choices: [{ finish_reason: "stop", message: { role: "assistant", content: "pong" } }] });
    };
    const o = await chatWithFallback({ proxyUrl: "http://h/v1", models: ["m"], request: { messages: [{ role: "user", content: "q" }], max_tokens: 50 }, timeoutMs: 1000, fetch: f });
    expect(o.ok).toBe(true);
    expect(o.text).toBe("pong");
    expect(o.fromReasoning).toBe(false);
    expect(bodies[1]).toMatchObject({ model: "m", max_tokens: 4096, reasoning_effort: "low" });
  });

  it("falls back to the reasoning text when the retry also has no reply", async () => {
    let n = 0;
    const f: FetchLike = async () => {
      n++;
      return respond(200, { model: "m", choices: [{ finish_reason: "length", message: { role: "assistant", content: null, reasoning_content: "still thinking" } }] });
    };
    const o = await chatWithFallback({ proxyUrl: "http://h/v1", models: ["m"], request: { messages: [], reasoning_effort: "medium" }, timeoutMs: 1000, fetch: f });
    expect(n).toBe(2);
    expect(o.text).toBe("still thinking");
    expect(o.fromReasoning).toBe(true);
  });
});

describe("routing details from response headers", () => {
  it("shows the routed model and cost or cache headers; skips credentials and odd bytes", async () => {
    const f: FetchLike = async () =>
      new Response(JSON.stringify(completion("ok", {}, "groq/llama-3.3-70b")), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "X-OmniRoute-Model": "groq/llama-3.3-70b",
          "x-request-cost": "0.00012",
          "x-cache-status": "MISS",
          "x-api-key-model": "must-not-show",
          "x-session-model": "must-not-show",
          "x-other": "ignored",
        },
      });
    const o = await chatWithFallback({ proxyUrl: "http://p/v1", models: ["auto/cheap"], request: { messages: [{ role: "user", content: "hi" }] }, timeoutMs: 5000, fetch: f });
    expect(o.ok).toBe(true);
    expect(o.routeInfo).toEqual(["x-cache-status: MISS", "x-omniroute-model: groq/llama-3.3-70b", "x-request-cost: 0.00012"]);
    const text = formatChatOutcome(o);
    expect(text).toMatch(/model: auto\/cheap \(served by groq\/llama-3\.3-70b\)/);
    expect(text).toMatch(/server: x-cache-status: MISS; x-omniroute-model: groq\/llama-3\.3-70b; x-request-cost: 0\.00012/);
    expect(text).not.toMatch(/must-not-show|ignored/);
  });

  it("no such headers: no server line", async () => {
    const f: FetchLike = async () => respond(200, completion("ok"));
    const o = await chatWithFallback({ proxyUrl: "http://p/v1", models: ["m"], request: { messages: [{ role: "user", content: "hi" }] }, timeoutMs: 5000, fetch: f });
    expect(o.routeInfo).toBeUndefined();
    expect(formatChatOutcome(o)).not.toMatch(/server:/);
  });
});
