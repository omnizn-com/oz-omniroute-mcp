import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { VERSION } from "../src/version.js";
import { Bridge, buildInstructions, cleanSchema, createServer } from "../src/server.js";
import { loadConfig } from "../src/config.js";
import { UpstreamManager } from "../src/upstream.js";
import type { FetchLike } from "../src/proxy.js";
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

const INV = [
  { ...tool("omniroute_get_health"), inputSchema: { $schema: "http://json-schema.org/draft-07/schema#", type: "object" as const, properties: {}, additionalProperties: false } },
  tool("omniroute_cache_flush"),
  tool("omniroute_web_search"),
  tool("omniroute_pick_fastest_model"),
  tool("omniroute_list_combos"),
];

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("Bridge tools/list", () => {
  it("filters by profile, strips $schema, adds annotations, adds proxy tools", async () => {
    const s = fakeServer({ tools: INV });
    const b = new Bridge(cfg({ [E("MCP_KEY")]: "k" }), { upstream: upstreamWith(s) });
    const tools = await b.listTools();
    const names = tools.map((t) => t.name);
    expect(names).toEqual(["omniroute_get_health", "omniroute_list_combos", "oz_chat", "oz_models", "oz_profile", "oz_profile_set", "oz_worklog", "oz_status", "oz_selftest"]);
    const h = tools[0];
    expect("$schema" in h.inputSchema).toBe(false);
    expect((h.inputSchema as Record<string, unknown>).additionalProperties).toBe(false);
    expect(h.annotations?.readOnlyHint).toBe(true);
    expect(h.annotations?.destructiveHint).toBe(false);
  });

  it("full profile with strip flag; deny hides bridge tools too", async () => {
    const s = fakeServer({ tools: INV });
    const b = new Bridge(cfg({ [E("MCP_KEY")]: "k", [E("TOOL_PROFILE")]: "full", [E("STRIP_ADDITIONAL_PROPERTIES")]: "1", [E("TOOL_DENY")]: "oz_chat" }), { upstream: upstreamWith(s) });
    const tools = await b.listTools();
    expect(tools.map((t) => t.name)).toEqual([...INV.map((t) => t.name), "oz_models", "oz_profile", "oz_profile_set", "oz_worklog", "oz_status", "oz_selftest"]);
    expect("additionalProperties" in tools[0].inputSchema).toBe(false);
    expect(tools.find((t) => t.name === "omniroute_cache_flush")?.annotations?.destructiveHint).toBe(true);
    expect(tools.find((t) => t.name === "omniroute_pick_fastest_model")?.annotations?.readOnlyHint).toBe(false);
  });

  it("without an MCP key only proxy tools are served", async () => {
    const b = new Bridge(cfg({}));
    expect(b.upstream).toBeUndefined();
    expect((await b.listTools()).map((t) => t.name)).toEqual(["oz_chat", "oz_models", "oz_profile", "oz_profile_set", "oz_worklog", "oz_status", "oz_selftest"]);
    const r = await b.callTool("omniroute_get_health", {});
    expect(r.isError).toBe(true);
    expect((r.content[0] as { text: string }).text).toMatch(/OZ_MCP_KEY/);
  });

  it("an API key alone also opens MCP (the MCP key reuses it)", () => {
    const b = new Bridge(cfg({ [E("API_KEY")]: "pk" }));
    expect(b.upstream).toBeDefined();
    expect(b.upstream!.opts.key).toBe("pk");
    expect(b.manageUpstream).toBeUndefined();
    const sep = new Bridge(cfg({ [E("API_KEY")]: "pk", [E("MCP_KEY")]: "mk", [E("MANAGE_KEY")]: "gk" }));
    expect(sep.upstream!.opts.key).toBe("mk");
    expect(sep.manageUpstream!.opts.key).toBe("gk");
    expect(sep.manageUpstream!.opts.keyKind).toBe("manage");
    expect(sep.manageUpstream!.opts.refreshDelaysMs).toEqual([]);
  });

  it("without any address only oz_status is listed and calls explain setup", async () => {
    const l = loadConfig({ env: {}, configPath: "/none", readFile: () => undefined });
    const b = new Bridge(l);
    expect((await b.listTools()).map((t) => t.name)).toEqual(["oz_status", "oz_selftest"]);
    const r = await b.callTool("oz_chat", { prompt: "x" });
    expect((r.content[0] as { text: string }).text).toMatch(/proxy URL is not configured/);
  });

  it("answers with bridge tools when upstream is down", async () => {
    const s = fakeServer({ connect: { [STREAM]: new TypeError("fetch failed"), [SSE]: new TypeError("fetch failed") } });
    const b = new Bridge(cfg({ [E("MCP_KEY")]: "k" }), { upstream: upstreamWith(s) });
    expect((await b.listTools()).map((t) => t.name)).toEqual(["oz_chat", "oz_models", "oz_profile", "oz_profile_set", "oz_worklog", "oz_status", "oz_selftest"]);
    const r = await b.callTool("omniroute_get_health", {});
    expect((r.content[0] as { text: string }).text).toMatch(/Could not connect/);
    expect((r.content[0] as { text: string }).text).toMatch(/oz_status/);
  });
});

describe("Bridge tools/call", () => {
  it("forwards visible tools; refuses hidden ones with a reason", async () => {
    const s = fakeServer({ tools: INV });
    const b = new Bridge(cfg({ [E("MCP_KEY")]: "k" }), { upstream: upstreamWith(s) });
    const ok = await b.callTool("omniroute_get_health", {});
    expect((ok.content[0] as { text: string }).text).toBe("ok omniroute_get_health s1");
    const no = await b.callTool("omniroute_cache_flush", {});
    expect(no.isError).toBe(true);
    expect((no.content[0] as { text: string }).text).toMatch(/destructive.*OZ_TOOL_PROFILE=full/);
    expect(s.state.calls.map((c) => c.name)).toEqual(["omniroute_get_health"]);
  });

  it("appends the manage-key hint to isError results", async () => {
    const s = fakeServer({ tools: INV, onCall: () => ({ content: [{ type: "text", text: "Error: Invalid management token" }], isError: true }) });
    const b = new Bridge(cfg({ [E("MCP_KEY")]: "k" }), { upstream: upstreamWith(s) });
    const r = await b.callTool("omniroute_list_combos", {});
    expect(r.isError).toBe(true);
    expect(r.content).toHaveLength(2);
    expect((r.content[1] as { text: string }).text).toMatch(/manage/);
  });

  it("oz_chat uses default + fallbacks and the proxy key", async () => {
    const seen: Array<{ model: string; auth: string | null }> = [];
    const f: FetchLike = async (url, init) => {
      expect(String(url)).toBe("http://h:20128/v1/chat/completions");
      const body = JSON.parse(String(init!.body)) as { model: string; messages: Array<{ role: string }> };
      seen.push({ model: body.model, auth: new Headers(init!.headers).get("authorization") });
      expect(body.messages.map((m) => m.role)).toEqual(["system", "user"]);
      if (body.model === "def") return json(503, { error: { message: "busy" } });
      return json(200, { model: "fb", choices: [{ message: { content: null, reasoning_content: "deep" }, finish_reason: "stop" }] });
    };
    const b = new Bridge(cfg({ [E("API_KEY")]: "pk", [E("DEFAULT_MODEL")]: "def", [E("FALLBACK_MODELS")]: "fb" }), { fetch: f });
    const r = await b.callTool("oz_chat", { prompt: "hi", system: "be brief" });
    expect(r.isError).toBeUndefined();
    expect((r.content[0] as { text: string }).text).toMatch(/comes from another model/);
    expect((r.content[2] as { text: string }).text).toMatch(/end of untrusted content/);
    const text = (r.content[1] as { text: string }).text;
    expect(text).toMatch(/^deep/);
    expect(text).toMatch(/model: fb/);
    expect(text).toMatch(/def: http-error 503/);
    expect(seen).toEqual([
      { model: "def", auth: "Bearer pk" },
      { model: "fb", auth: "Bearer pk" },
    ]);
  });

  it("oz_chat validates input", async () => {
    const b = new Bridge(cfg({}));
    const r = await b.callTool("oz_chat", {});
    expect(r.isError).toBe(true);
    expect((r.content[0] as { text: string }).text).toMatch(/prompt or messages/);
  });

  it("oz_models lists with filter; explains 401", async () => {
    const f: FetchLike = async (url, init) => {
      expect(String(url)).toBe("http://h:20128/v1/models");
      if (new Headers(init!.headers).get("authorization") === "Bearer bad") return json(401, { error: { message: "Invalid API key" } });
      return json(200, { data: [{ id: "a/free", context_length: 8000 }, { id: "b/paid" }] });
    };
    const ok = await new Bridge(cfg({ [E("API_KEY")]: "good" }), { fetch: f }).callTool("oz_models", { filter: "free" });
    expect((ok.content[0] as { text: string }).text).toMatch(/1 model\(s\) matching "free" of 2[\s\S]*a\/free {2}\(context 8000\)/);
    const bad = await new Bridge(cfg({ [E("API_KEY")]: "bad" }), { fetch: f }).callTool("oz_models", {});
    expect(bad.isError).toBe(true);
    expect((bad.content[0] as { text: string }).text).toMatch(/OZ_API_KEY/);
  });
});

describe("MCP wiring", () => {
  it("serves tools over MCP and forwards list_changed", async () => {
    const s = fakeServer({ tools: [tool("omniroute_get_health")] });
    const up = upstreamWith(s);
    const b = new Bridge(cfg({ [E("MCP_KEY")]: "k" }), { upstream: up });
    const server = createServer(b);
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await server.connect(st);
    const client = new Client({ name: "t", version: "0" });
    let changed = 0;
    const { ToolListChangedNotificationSchema } = await import("@modelcontextprotocol/sdk/types.js");
    client.setNotificationHandler(ToolListChangedNotificationSchema, () => {
      changed++;
    });
    await client.connect(ct);
    expect(client.getInstructions()).toMatch(/oz-omniroute-guide skill/);
    const list = await client.listTools();
    expect(list.tools.map((t) => t.name)).toContain("omniroute_get_health");
    const r = await client.callTool({ name: "omniroute_get_health", arguments: {} });
    expect((r.content as Array<{ text: string }>)[0].text).toMatch(/^ok/);
    s.state.tools.push(tool("omniroute_tool_search"));
    await up.refreshTools("test");
    await new Promise((res) => setTimeout(res, 10));
    expect(changed).toBeGreaterThanOrEqual(1);
    await client.close();
  });
});

describe("instructions and schema cleaning", () => {
  it("first 512 chars are self-contained", () => {
    const t = buildInstructions("read", true, true);
    expect(t).toContain(`v${VERSION}.`);
    expect(buildInstructions("read", true, true, undefined, true, true).length).toBeLessThanOrEqual(512);
    expect(t.length).toBeLessThanOrEqual(512);
    expect(t).toMatch(/oz-omniroute-guide/);
  });
  it("cleanSchema strips nested additionalProperties only with the flag", () => {
    const sch = { $schema: "x", type: "object", properties: { a: { type: "object", additionalProperties: true, properties: { $schema: { type: "string" } } } } };
    const kept = cleanSchema(sch, false) as Record<string, unknown>;
    expect("$schema" in kept).toBe(false);
    expect(JSON.stringify(kept)).toContain("additionalProperties");
    expect(JSON.stringify(kept)).toContain('"$schema":{"type":"string"}'); // a property named $schema stays
    expect(JSON.stringify(cleanSchema(sch, true))).not.toContain("additionalProperties");
  });
});
