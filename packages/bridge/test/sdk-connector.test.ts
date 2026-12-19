/**
 * Real HTTP round trip through sdkConnector against an in-process SDK server that
 * mimics OmniRoute's session handling (404 "Unknown Mcp-Session-Id" for a
 * forgotten session) and checks no Origin header is sent.
 */
import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { UpstreamManager } from "../src/upstream.js";

const sessions = new Map<string, StreamableHTTPServerTransport>();
const seen = { origins: [] as Array<string | undefined>, auth: [] as Array<string | undefined> };
let http: HttpServer;
let base = "";

function makeMcp(): McpServer {
  const s = new McpServer({ name: "omniroute", version: "9.9.9" });
  s.registerTool("omniroute_get_health", { description: "health" }, async () => ({ content: [{ type: "text", text: "healthy" }] }));
  s.registerTool("omniroute_big", { description: "returns 200 KB" }, async () => ({ content: [{ type: "text", text: "b".repeat(200_000) }] }));
  return s;
}

async function body(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const t = Buffer.concat(chunks).toString("utf8");
  return t ? JSON.parse(t) : undefined;
}

beforeAll(async () => {
  http = createServer(async (req, res) => {
    seen.origins.push(req.headers.origin);
    seen.auth.push(req.headers.authorization);
    if (req.url === "/api/mcp/status") {
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ status: "online", enabled: true, transport: "streamable-http" }));
      return;
    }
    if (req.url === "/api/mcp/sse") {
      res.writeHead(400, { "Content-Type": "application/json" }).end(JSON.stringify({ error: 'MCP transport is set to "streamable-http", not "sse". Change it from Settings.' }));
      return;
    }
    // Same server answering with application/json instead of SSE (enableJsonResponse).
    const jsonMode = req.url === "/json/api/mcp/stream";
    if (req.url !== "/api/mcp/stream" && !jsonMode) {
      res.writeHead(404).end();
      return;
    }
    const parsed = req.method === "POST" ? await body(req) : undefined;
    const sid = req.headers["mcp-session-id"] as string | undefined;
    let transport = sid ? sessions.get(sid) : undefined;
    const isInit = (parsed as { method?: string } | undefined)?.method === "initialize";
    if (!transport && sid && !isInit) {
      res.writeHead(404, { "Content-Type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message: "Not Found: Unknown Mcp-Session-Id header" }, id: null }));
      return;
    }
    if (!transport) {
      transport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => randomUUID(), enableJsonResponse: jsonMode, onsessioninitialized: (id) => void sessions.set(id, transport!) });
      await makeMcp().connect(transport);
    }
    await transport.handleRequest(req, res, parsed);
  });
  await new Promise<void>((r) => http.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
});

afterAll(async () => {
  for (const t of sessions.values()) await t.close().catch(() => undefined);
  await new Promise<void>((r) => http.close(() => r()));
});

describe("sdkConnector over real HTTP", () => {
  it("connects, lists, calls, recovers from a forgotten session, sends no Origin", async () => {
    const m = new UpstreamManager({
      streamUrl: `${base}/api/mcp/stream`,
      sseUrl: `${base}/api/mcp/sse`,
      base,
      mode: "auto",
      key: "test-key-1234",
      timeoutMs: 10_000,
      refreshDelaysMs: [],
      retryDelaysMs: [],
    });
    await m.connect();
    expect(m.omniroute).toBe(true);
    expect(m.session?.serverName).toBe("omniroute");
    expect(m.tools.map((t) => t.name)).toEqual(["omniroute_get_health", "omniroute_big"]);
    const r1 = await m.callTool("omniroute_get_health", {});
    expect((r1.content[0] as { text: string }).text).toBe("healthy");

    // Server restart / idle reap: forget every session.
    sessions.clear();
    const r2 = await m.callTool("omniroute_get_health", {});
    expect((r2.content[0] as { text: string }).text).toBe("healthy");
    expect(sessions.size).toBe(1);

    await m.close();
    expect(seen.origins.every((o) => o === undefined)).toBe(true);
    expect(seen.auth.every((a) => a === "Bearer test-key-1234")).toBe(true);
  });

  for (const path of ["/api/mcp/stream", "/json/api/mcp/stream"]) {
    it(`a response over maxResponseBytes fails the call at once and the session keeps working (${path.startsWith("/json") ? "JSON" : "SSE"})`, async () => {
      const url = `${base}${path}`;
      const m = new UpstreamManager({ streamUrl: url, sseUrl: url, base, mode: "stream", key: "k", timeoutMs: 20_000, maxResponseBytes: 100_000, refreshDelaysMs: [], retryDelaysMs: [] });
      await m.connect();
      const t0 = Date.now();
      await expect(m.callTool("omniroute_big", {})).rejects.toThrow(/larger than the bridge's limit \(97\.7 KiB; OZ_MAX_RESPONSE_BYTES\)/);
      expect(Date.now() - t0).toBeLessThan(5_000); // not left waiting for the 20 s timeout
      const r = await m.callTool("omniroute_get_health", {});
      expect((r.content[0] as { text: string }).text).toBe("healthy");
      await m.close();
    });
  }

  it("mode sse on a stream server switches via the 400 message", async () => {
    const m = new UpstreamManager({ streamUrl: `${base}/api/mcp/stream`, sseUrl: `${base}/api/mcp/sse`, base, mode: "auto", key: "k", timeoutMs: 10_000, refreshDelaysMs: [], retryDelaysMs: [], probe: async () => ({ ms: 0, httpStatus: 200, info: { transport: "sse" } }) });
    await m.connect();
    expect(m.session?.url).toBe(`${base}/api/mcp/stream`);
    expect(m.attempts.map((a) => a.ok)).toEqual([false, true]);
    await m.close();
  });
});
