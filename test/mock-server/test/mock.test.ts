import { describe, it, expect, afterEach } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ToolListChangedNotificationSchema } from "@modelcontextprotocol/sdk/types.js";
import { startMockServer, type MockServer } from "../src/index.js";

let m: MockServer; const clients: Client[] = [];
afterEach(async () => { for (const c of clients.splice(0)) await c.close().catch(() => {}); await m?.close(); });

async function connect(path = "/api/mcp/stream", key = "mock-manage-key", headers: Record<string, string> = {}) {
  const c = new Client({ name: "t", version: "0" });
  clients.push(c);
  await c.connect(new StreamableHTTPClientTransport(new URL(m.url + path), { requestInit: { headers: { Authorization: `Bearer ${key}`, ...headers } } }));
  return c;
}
const text = (r: any) => r.content[0].text as string;

describe("mock OmniRoute", () => {
  it("initialize + tools/list = 126", async () => {
    m = await startMockServer();
    const c = await connect();
    expect(c.getServerVersion()?.name).toBe("omniroute");
    expect((await c.listTools()).tools).toHaveLength(126);
  });
  it("wrong transport path → 400 with real wording; status has transport", async () => {
    m = await startMockServer();
    const r = await fetch(m.url + "/api/mcp/sse", { method: "POST", headers: { Authorization: "Bearer mock-manage-key", "content-type": "application/json" }, body: "{}" });
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: 'MCP transport is set to "streamable-http", not "sse". Change it from Settings.' });
    m.setTransport("sse");
    const r2 = await fetch(m.url + "/api/mcp/stream", { method: "POST", headers: { Authorization: "Bearer mock-manage-key" }, body: "{}" });
    expect((await r2.json()).error).toContain('is set to "sse", not "streamable-http"');
    const st = await (await fetch(m.url + "/api/mcp/status", { headers: { Authorization: "Bearer mock-mcp-key" } })).json();
    expect(st.transport).toBe("sse");
  });
  it("auth: missing/invalid → 401 AUTH_001", async () => {
    m = await startMockServer();
    for (const h of [{}, { Authorization: "Bearer nope" }]) {
      const r = await fetch(m.url + "/api/mcp/stream", { method: "POST", headers: h, body: "{}" });
      expect(r.status).toBe(401);
      expect((await r.json()).error.code).toBe("AUTH_001");
    }
    expect((await fetch(m.url + "/api/mcp/status")).status).toBe(401);
    expect((await fetch(m.url + "/api/health")).status).toBe(200);
  });
  it("expired session → 404, re-init works", async () => {
    m = await startMockServer();
    const c = await connect();
    await c.listTools();
    const sid = (c.transport as StreamableHTTPClientTransport).sessionId!;
    await m.expireSessions();
    const r = await fetch(m.url + "/api/mcp/stream", {
      method: "POST", headers: { Authorization: "Bearer mock-manage-key", "mcp-session-id": sid, "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(r.status).toBe(404);
    expect((await r.json()).error.message).toBe("Not Found: Unknown Mcp-Session-Id header");
    const c2 = await connect();
    expect((await c2.listTools()).tools).toHaveLength(126);
  });
  it("scope denial and manage-only tools are isError", async () => {
    m = await startMockServer();
    const c = await connect("/api/mcp/stream", "mock-mcp-key");
    const denied = await c.callTool({ name: "omniroute_cache_flush", arguments: {} }) as any;
    expect(denied.isError).toBe(true);
    expect(text(denied)).toContain("Insufficient MCP scopes");
    const ok = await c.callTool({ name: "omniroute_get_health", arguments: {} }) as any;
    expect(ok.isError).toBeFalsy();
    const mo = await c.callTool({ name: "omniroute_list_combos", arguments: {} }) as any;
    expect(mo.isError).toBe(true); expect(text(mo)).toContain("Invalid management token");
    const cm = await connect("/api/mcp/stream", "mock-manage-key");
    const okm = await cm.callTool({ name: "omniroute_list_combos", arguments: {} }) as any;
    expect(okm.isError).toBeFalsy();
  });
  it("rejects non-local Origin with INVALID_ORIGIN", async () => {
    m = await startMockServer();
    const r = await fetch(m.url + "/api/mcp/stream", { method: "POST", headers: { Authorization: "Bearer mock-manage-key", origin: "https://evil.example" }, body: "{}" });
    expect(r.status).toBe(403);
    expect((await r.json()).error.data.code).toBe("INVALID_ORIGIN");
  });
  it("/v1/models 401 vs 200; chat accepts no key", async () => {
    m = await startMockServer();
    expect((await fetch(m.url + "/v1/models")).status).toBe(401);
    expect((await fetch(m.url + "/v1/models", { headers: { Authorization: "Bearer bad" } })).status).toBe(401);
    expect((await fetch(m.url + "/v1/models", { headers: { Authorization: "Bearer mock-chatonly-key" } })).status).toBe(401);
    const ok = await fetch(m.url + "/v1/models", { headers: { Authorization: "Bearer mock-proxy-key" } });
    expect(ok.status).toBe(200);
    expect((await ok.json()).data.length).toBeGreaterThan(0);
    const chat = await fetch(m.url + "/v1/chat/completions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: "mock/normal", messages: [] }) });
    expect(chat.status).toBe(200);
    expect((await chat.json()).choices[0].message.content).toBe("pong");
  });
  it("model behaviours: null-content, 500, slow", async () => {
    m = await startMockServer({ models: { r: { kind: "null-content" }, e: { kind: "error500" }, s: { kind: "slow", delayMs: 200 } } });
    const post = (model: string) => fetch(m.url + "/v1/chat/completions", { method: "POST", body: JSON.stringify({ model }) });
    const r = (await (await post("r")).json()).choices[0].message;
    expect(r.content).toBeNull(); expect(r.reasoning_content).toBeTruthy();
    expect((await post("e")).status).toBe(500);
    const t0 = Date.now(); expect((await post("s")).status).toBe(200); expect(Date.now() - t0).toBeGreaterThanOrEqual(180);
  });
  it("delivers list_changed after addTools", async () => {
    m = await startMockServer();
    const c = await connect();
    const got = new Promise<void>((res) => c.setNotificationHandler(ToolListChangedNotificationSchema, () => res()));
    await new Promise((r) => setTimeout(r, 200)); // let the GET stream open
    await m.addTools([{ name: "skill_demo", description: "late", inputSchema: { type: "object", properties: {} } }]);
    await Promise.race([got, new Promise((_, rej) => setTimeout(() => rej(new Error("no list_changed")), 3000))]);
    expect((await c.listTools()).tools).toHaveLength(127);
  });
  it("PATCH /api/providers/:id records body, needs manage", async () => {
    m = await startMockServer();
    const body = { rateLimitOverrides: { rpm: 30 } };
    const deny = await fetch(m.url + "/api/providers/abc", { method: "PATCH", headers: { Authorization: "Bearer mock-mcp-key" }, body: JSON.stringify(body) });
    expect(deny.status).toBe(403);
    const ok = await fetch(m.url + "/api/providers/abc", { method: "PATCH", headers: { Authorization: "Bearer mock-manage-key", "content-type": "application/json" }, body: JSON.stringify(body) });
    expect(ok.status).toBe(200);
    const rec = m.requests.filter((r) => r.method === "PATCH").pop()!;
    expect(rec.body).toEqual(body); expect(rec.status).toBe(200);
  });
});
