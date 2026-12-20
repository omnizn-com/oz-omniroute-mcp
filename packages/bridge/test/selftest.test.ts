// The self-test against the mock server, and the CLI command.
import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { envName as E } from "../src/brand.js";
import { main } from "../src/cli.js";
import { loadConfig } from "../src/config.js";
import { NO_SUCH_MODEL, formatSelftest, pickTestModels, runSelftest, type CheckState } from "../src/selftest.js";
import { Bridge } from "../src/server.js";
import { startMockServer, type MockOptions, type MockServer } from "../../../test/mock-server/src/index.js";

let m: MockServer | undefined;
let b: Bridge | undefined;
const setup = async (env: Record<string, string> = {}, opts: MockOptions = {}) => {
  m = await startMockServer({ strictModels: true, ...opts });
  b = new Bridge(loadConfig({ env: { [E("BASE_URL")]: m.url, [E("API_KEY")]: "mock-mcp-key", ...env }, configPath: "/none", readFile: () => undefined }), { listWaitMs: 50 });
  return b;
};
const states = (r: Awaited<ReturnType<typeof runSelftest>>) => Object.fromEntries(r.checks.map((c) => [c.name, c.state])) as Record<string, CheckState>;
const chats = () => m!.requests.filter((r) => r.path === "/v1/chat/completions").map((r) => r.body);
afterEach(async () => {
  await b?.upstream?.close();
  await b?.manageUpstream?.close();
  await m?.close();
  m = b = undefined;
});

const KEYS = ["mock-mcp-key", "mock-manage-key", "mock-proxy-key"];
const free = { "x/embed:free": { kind: "normal" }, "x/small:free": { kind: "normal" } } as const;

describe("self-test", () => {
  it("working server: no failure, one real model call, no key in the report", async () => {
    await setup({ [E("MANAGE_KEY")]: "mock-manage-key" }, { models: free });
    const r = await runSelftest(b!);
    expect(states(r)).toEqual({ connection: "PASS", "model list": "PASS", chat: "PASS", "skill list": "SKIP", "skill read": "SKIP", "gateway tool": "PASS", "unknown model": "PASS" });
    expect(chats().map((c) => c.model)).toEqual(["x/small:free", NO_SUCH_MODEL]);
    const t = formatSelftest(r);
    expect(t).toMatch(/5 passed, 0 failed, 2 skipped/);
    expect(t).toMatch(/omniroute_cache_stats answered/);
    expect(t).toMatch(/API key set, MCP key same as API key, management key set/);
    for (const k of KEYS) expect(t).not.toContain(k);
  });

  it("uses the model argument, then the default model; without a manage key it calls the health tool", async () => {
    await setup({ [E("DEFAULT_MODEL")]: "mock/normal" });
    expect(formatSelftest(await runSelftest(b!))).toMatch(/omniroute_get_health answered/);
    await runSelftest(b!, { model: "mock/reasoning" });
    expect(chats().map((c) => c.model)).toEqual(["mock/normal", NO_SUCH_MODEL, "mock/reasoning", NO_SUCH_MODEL]);
  });

  it("no free model and no default: chat is skipped with advice", async () => {
    await setup();
    const fetchNoFree: typeof fetch = async (u, i) => {
      const res = await fetch(u, i);
      if (!String(u).endsWith("/models")) return res;
      const j = (await res.json()) as { data: Array<{ id: string }> };
      return Response.json({ ...j, data: j.data.filter((x) => !x.id.includes("free")) });
    };
    const r = await runSelftest(b!, { fetch: fetchNoFree });
    expect(r.checks.find((c) => c.name === "chat")).toMatchObject({ state: "SKIP", detail: expect.stringMatching(/with a model id/) });
    expect(chats().map((c) => c.model)).toEqual([NO_SUCH_MODEL]);
  });

  it("wrong address: connection fails with the fix, the rest is skipped", async () => {
    m = await startMockServer();
    const port = m.port;
    await m.close();
    m = undefined;
    b = new Bridge(loadConfig({ env: { [E("BASE_URL")]: `http://127.0.0.1:${port}`, [E("API_KEY")]: "mock-mcp-key" }, configPath: "/none", readFile: () => undefined }));
    const r = await runSelftest(b);
    expect(r).toMatchObject({ ok: false, failed: 1, skipped: 6 });
    expect(formatSelftest(r)).toMatch(/To fix:\n- connection: Check the server address and port/);
  });

  it("no address at all", async () => {
    b = new Bridge(loadConfig({ env: {}, configPath: "/none", readFile: () => undefined }));
    const t = formatSelftest(await runSelftest(b));
    expect(t).toMatch(/FAIL {2}connection .*no server address/);
    expect(t).toMatch(/setup/);
  });

  it("no key: says so and how to enter one", async () => {
    await setup({ [E("API_KEY")]: "" });
    const r = await runSelftest(b!);
    expect(states(r)).toMatchObject({ connection: "FAIL", "model list": "FAIL", chat: "SKIP" });
    expect(r.checks[0]).toMatchObject({ detail: expect.stringMatching(/API key not set/), fix: expect.stringMatching(/Enter the API key/) });
  });

  it("MCP turned off: names the fix, and chat still runs", async () => {
    await setup({ [E("DEFAULT_MODEL")]: "mock/normal" }, { mcpEnabled: false });
    const r = await runSelftest(b!);
    expect(states(r)).toMatchObject({ connection: "FAIL", "model list": "PASS", chat: "PASS", "gateway tool": "SKIP", "unknown model": "PASS" });
    expect(r.checks[0].fix).toMatch(/enable/i);
  });

  it("a server that answers for an unknown model fails that check", async () => {
    await setup({ [E("DEFAULT_MODEL")]: "mock/normal" }, { strictModels: false });
    expect(states(await runSelftest(b!))["unknown model"]).toBe("FAIL");
  });

  it("OmniRoute's 401 for an unknown provider counts as a clear error, and nothing blames the key", async () => {
    await setup();
    const omni: typeof fetch = async (u, i) => (String(u).endsWith("/chat/completions") ? Response.json({ error: { message: "No active credentials for provider: x." } }, { status: 401 }) : fetch(u, i));
    const r = await runSelftest(b!, { model: "x/y", fetch: omni });
    expect(r.checks.at(-1)).toMatchObject({ state: "PASS", detail: expect.stringMatching(/HTTP 401/) });
    expect(r.checks.find((c) => c.name === "chat")).toMatchObject({ state: "FAIL", fix: expect.stringMatching(/The API key is fine/) });
    const c = new Bridge(b!.loaded, { fetch: omni, upstream: b!.upstream });
    const t = ((await c.callTool("oz_chat", { model: "x/y", prompt: "x" })).content[0] as { text: string }).text;
    expect(t).toMatch(/The API key is fine/);
    expect(t).not.toMatch(/rejected the key/);
  });

  it("never retries the chat call, even when the reply ran out of room", async () => {
    await setup();
    const bodies: string[] = [];
    const cut: typeof fetch = async (u, i) => {
      if (!String(u).endsWith("/chat/completions")) return fetch(u, i);
      bodies.push(JSON.parse(String(i!.body)).model);
      if (bodies.at(-1) === NO_SUCH_MODEL) return Response.json({ error: { message: "model not found" } }, { status: 404 });
      return Response.json({ model: "m", choices: [{ message: { content: null, reasoning: "hm" }, finish_reason: "length" }] });
    };
    await runSelftest(b!, { model: "m", fetch: cut });
    expect(bodies).toEqual(["m", NO_SUCH_MODEL]);
  });

  it("a hanging model is cut off and reported", async () => {
    await setup();
    const r = await runSelftest(b!, { model: "mock/hang", chatMs: 1_500 });
    expect(r.checks.find((c) => c.name === "chat")).toMatchObject({ state: "FAIL", fix: expect.stringMatching(/another model/) });
  });

  it("says when a failing model was its own pick", async () => {
    await setup({}, { models: { "a/b:free": { kind: "error500" } } });
    expect((await runSelftest(b!)).checks.find((c) => c.name === "chat")).toMatchObject({ state: "FAIL", fix: expect.stringMatching(/picked the model itself/) });
  });

  it("respects a setting that blocks chat", async () => {
    await setup({ [E("TOOL_DENY")]: "oz_chat" });
    expect(states(await runSelftest(b!))).toMatchObject({ chat: "SKIP", "unknown model": "SKIP" });
    expect(chats()).toEqual([]);
  });

  it("tool and prompt: listed without a server address, and the prompt names the tool", async () => {
    b = new Bridge(loadConfig({ env: {}, configPath: "/none", readFile: () => undefined }));
    expect((await b.listTools()).map((t) => t.name)).toContain("oz_selftest");
    expect((await b.listPrompts()).map((p) => p.name)).toEqual(["selftest"]);
    expect(JSON.stringify(await b.getPrompt("selftest"))).toContain("oz_selftest");
    const r = await b.callTool("oz_selftest", {});
    expect(r.isError).toBeFalsy();
    expect((r.content[0] as { text: string }).text).toMatch(/1 failed/);
  });

  it("tries the next model when a provider rejects its own pick, and names the failure", async () => {
    await setup({}, { models: { "a/big:free": { kind: "provider-error" }, "b/small:free": { kind: "normal" }, "c/other:free": { kind: "normal" } } });
    const r = await runSelftest(b!);
    expect(r.checks.find((c) => c.name === "chat")).toMatchObject({ state: "PASS", detail: expect.stringMatching(/^b\/small:free replied "pong" in \d+ ms \(after 1 failed: a\/big:free: HTTP 400: \[400\]: Provider returned error\)$/) });
    expect(chats().map((c) => c.model)).toEqual(["a/big:free", "b/small:free", NO_SUCH_MODEL]);
  });

  it("stops after three models, lists each and does not blame the plugin", async () => {
    await setup({}, { models: Object.fromEntries(["a/1:free", "b/2:free", "c/3:free", "d/4:free"].map((id) => [id, { kind: "provider-error" as const }])) });
    const c = (await runSelftest(b!)).checks.find((x) => x.name === "chat")!;
    expect(c).toMatchObject({ state: "FAIL", detail: expect.stringMatching(/none of 3 models answered: a\/1:free: .*b\/2:free: .*c\/3:free/), fix: expect.stringMatching(/provider behind this model rejected the call\. The plugin and the server are fine/) });
    expect(chats()).toHaveLength(4);
  });

  it("uses the default model, then the configured fallbacks; a named model is the only one tried", async () => {
    await setup({ [E("DEFAULT_MODEL")]: "a/x", [E("FALLBACK_MODELS")]: "b/y" }, { models: { "a/x": { kind: "provider-error" }, "b/y": { kind: "normal" }, "c/z:free": { kind: "normal" } } });
    expect(states(await runSelftest(b!)).chat).toBe("PASS");
    expect(states(await runSelftest(b!, { model: "a/x" })).chat).toBe("FAIL");
    expect(chats().map((c) => c.model)).toEqual(["a/x", "b/y", NO_SUCH_MODEL, "a/x", NO_SUCH_MODEL]);
  });

  it("a refused key stops the search", async () => {
    await setup({}, { models: { "a/1:free": { kind: "normal" }, "b/2:free": { kind: "normal" } } });
    const tried: string[] = [];
    const refuse: typeof fetch = async (u, i) => (String(u).endsWith("/chat/completions") ? (tried.push(JSON.parse(String(i!.body)).model), Response.json({ error: { message: "Invalid API key" } }, { status: 401 })) : fetch(u, i));
    expect(states(await runSelftest(b!, { fetch: refuse })).chat).toBe("FAIL");
    expect(tried).toEqual(["a/1:free", NO_SUCH_MODEL]);
  });

  it("says when OmniRoute served another model, in the self-test and in oz_chat", async () => {
    await setup({}, { models: { "x/grok": { kind: "substituted", by: "nvidia/nemo" } } });
    const note = "Requested x/grok failed on the server; OmniRoute served nvidia/nemo instead.";
    expect((await runSelftest(b!, { model: "x/grok" })).checks.find((c) => c.name === "chat")!.detail).toContain(note);
    const t = ((await b!.callTool("oz_chat", { model: "x/grok", prompt: "x" })).content[1] as { text: string }).text;
    expect(t.split("\n")[0]).toBe(note);
  });

  it("oz_chat: a provider's refusal does not point at the connection", async () => {
    await setup({}, { models: { "a/x": { kind: "provider-error" }, "a/down": { kind: "error500" } } });
    const ask = async (model: string) => JSON.stringify((await b!.callTool("oz_chat", { model, prompt: "x" })).content);
    expect(await ask("a/x")).toMatch(/provider behind this model rejected the call/);
    expect(await ask("a/x")).not.toMatch(/oz_status/);
    expect(await ask("a/down")).toMatch(/oz_status/);
  });

  it("picks small models from different providers, skips models that cannot chat, auto last", () => {
    const pick = (...ids: string[]) => pickTestModels(ids.map((id) => ({ id })) as never);
    expect(pick("auto/best-free", "kc/v/ultra:free", "kilocode/v/ultra:free", "kc/v/tiny:free", "groq/whisper", "groq/a", "groq/openai/gpt-oss-20b", "nvidia/v/nano-1")).toEqual(["groq/openai/gpt-oss-20b", "nvidia/v/nano-1", "kc/v/ultra:free"]);
    expect(pick("kc/v/ultra:free", "kilocode/v/ultra:free", "kc/v/tiny:free")).toEqual(["kc/v/ultra:free", "kc/v/tiny:free"]);
    expect(pick("auto/coding:free", "a/free-model", "a/embed:free")).toEqual(["a/free-model", "auto/coding:free"]);
    expect(pick("a/b")).toEqual([]);
  });
});

describe("selftest command", () => {
  it("prints the report or JSON, and exits with 1 on a failure", async () => {
    m = await startMockServer({ strictModels: true });
    const dir = mkdtempSync(join(tmpdir(), "oz-selftest-"));
    const file = join(dir, "config.json");
    const out: string[] = [];
    const spy = vi.spyOn(process.stdout, "write").mockImplementation((s) => (out.push(String(s)), true));
    try {
      writeFileSync(file, JSON.stringify({ baseUrl: m.url, apiKey: "mock-mcp-key" }));
      expect(await main(["selftest", "--config", file, "--model", "mock/normal"])).toBe(0);
      expect(out.join("")).toMatch(/0 failed/);
      out.length = 0;
      writeFileSync(file, JSON.stringify({ baseUrl: m.url }));
      expect(await main(["selftest", "--config", file, "--json"])).toBe(1);
      expect(JSON.parse(out.join(""))).toMatchObject({ ok: false, checks: expect.any(Array) });
    } finally {
      spy.mockRestore();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
