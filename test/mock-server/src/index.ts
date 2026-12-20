import http from "node:http";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

export type Transport = "streamable-http" | "sse";
export interface MockTool { name: string; description?: string; requiredScopes?: string[]; inputSchema?: any }
export interface MockKey { key: string; scopes: string[]; /** may call /v1/models (default true) */ models?: boolean }
export type ModelBehavior =
  | { kind: "normal"; reply?: string }
  | { kind: "null-content"; reasoning?: string }
  | { kind: "slow"; delayMs: number; reply?: string }
  | { kind: "error500" }
  /** the provider behind the model refused the call */
  | { kind: "provider-error" }
  /** OmniRoute answered with another model */
  | { kind: "substituted"; by: string }
  | { kind: "hang" };
export interface MockOptions {
  port?: number; host?: string; transport?: Transport; mcpEnabled?: boolean;
  keys?: MockKey[]; tools?: MockTool[];
  /** tools added after N ms (emits notifications/tools/list_changed) */
  lateTools?: { afterMs: number; tools: MockTool[] };
  models?: Record<string, ModelBehavior>;
  /** enforce per-tool scopes even for manage keys */
  scopesEnforced?: boolean;
  version?: string;
  /** answer 404 for a chat model that is not in `models`, as OmniRoute does (default: answer it) */
  strictModels?: boolean;
}
export interface RecordedRequest { method: string; path: string; headers: http.IncomingHttpHeaders; body: any; status?: number; at: number }
export interface MockServer {
  url: string; port: number; requests: RecordedRequest[];
  close(): Promise<void>; expireSessions(): Promise<void>; setTransport(t: Transport): void;
  addTools(tools: MockTool[]): Promise<void>; sessionCount(): number;
}

export const MANAGE_ONLY_TOOLS = ["list_combos", "check_quota", "cost_report", "radar_catalog", "cache_stats"].map((n) => `omniroute_${n}`);
export const DEFAULT_KEYS: MockKey[] = [
  { key: "mock-manage-key", scopes: ["manage"] },
  {
    key: "mock-mcp-key",
    scopes: ["mcp:connect", "read:health", "read:models", "read:combos", "read:quota", "read:usage", "read:catalog", "read:tools", "read:cache", "read:skills"],
  },
  { key: "mock-proxy-key", scopes: [] },
  { key: "mock-chatonly-key", scopes: [], models: false },
];
export const DEFAULT_MODELS: Record<string, ModelBehavior> = {
  "mock/normal": { kind: "normal" },
  "mock/reasoning": { kind: "null-content" },
  "mock/slow": { kind: "slow", delayMs: 1500 },
  "mock/error": { kind: "error500" },
  "mock/hang": { kind: "hang" },
};

const loadTools = (): MockTool[] =>
  JSON.parse(readFileSync(new URL("../data/tools.json", import.meta.url), "utf8"));

const jsonBody = (res: http.ServerResponse, status: number, body: unknown, extra: Record<string, string> = {}) => {
  res.writeHead(status, { "content-type": "application/json", ...extra });
  res.end(JSON.stringify(body));
};
const rpcErr = (res: http.ServerResponse, status: number, code: number, message: string, data?: unknown) =>
  jsonBody(res, status, { jsonrpc: "2.0", error: { code, message, ...(data ? { data } : {}) }, id: null });
const authErr = (res: http.ServerResponse) =>
  jsonBody(res, 401, { error: { code: "AUTH_001", message: "Authentication required", type: "authentication_error" } });

async function readBody(req: http.IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return undefined;
  try { return JSON.parse(raw); } catch { return raw; }
}

interface Session { transport: StreamableHTTPServerTransport; server: Server }

export async function startMockServer(opts: MockOptions = {}): Promise<MockServer> {
  let transport: Transport = opts.transport ?? "streamable-http";
  const keys = opts.keys ?? DEFAULT_KEYS;
  const models = opts.models ?? DEFAULT_MODELS;
  const version = opts.version ?? "3.8.55";
  const tools: MockTool[] = [...(opts.tools ?? loadTools())];
  const sessions = new Map<string, Session>();
  const requests: RecordedRequest[] = [];
  const timers = new Set<NodeJS.Timeout>();
  const hung = new Set<http.ServerResponse>();
  const startedAt = new Date().toISOString();

  const findKey = (req: http.IncomingMessage) => {
    const m = /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization ?? ""));
    return m ? keys.find((k) => k.key === m[1]) : undefined;
  };
  const hasBearer = (req: http.IncomingMessage) => /^Bearer\s+\S/i.test(String(req.headers.authorization ?? ""));
  const isManage = (k: MockKey) => k.scopes.includes("manage") || k.scopes.includes("admin");

  function buildServer(): Server {
    const server = new Server({ name: "omniroute", version }, { capabilities: { tools: { listChanged: true } } });
    server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: tools.map((t) => ({ name: t.name, description: t.description ?? "", inputSchema: t.inputSchema ?? { type: "object", properties: {} } })),
    }));
    server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
      const name = request.params.name;
      const tool = tools.find((t) => t.name === name);
      const scopes: string[] = (extra.authInfo?.scopes as string[]) ?? [];
      const manage = scopes.includes("manage") || scopes.includes("admin");
      const err = (text: string) => ({ isError: true, content: [{ type: "text" as const, text }] });
      if (!tool) return err(`Error: Unknown tool: ${name}`);
      if (MANAGE_ONLY_TOOLS.includes(name) && !manage) return err("Error: Invalid management token");
      const required = tool.requiredScopes ?? [];
      if ((!manage || opts.scopesEnforced) && required.some((s) => !scopes.includes(s)))
        return err(`Error: Insufficient MCP scopes for ${name}: requires ${required.join(", ")}`);
      const payload =
        name === "omniroute_get_health"
          ? { status: "ok", version, uptime: 42, circuitBreakers: [] }
          : { tool: name, mock: true, arguments: request.params.arguments ?? {} };
      return { content: [{ type: "text" as const, text: JSON.stringify(payload) }], structuredContent: payload };
    });
    return server;
  }

  async function newSession(): Promise<StreamableHTTPServerTransport> {
    const server = buildServer();
    const t = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (id) => { sessions.set(id, { transport: t, server }); },
    });
    t.onclose = () => { if (t.sessionId) sessions.delete(t.sessionId); };
    await server.connect(t);
    return t;
  }
  async function closeAll() {
    const all = [...sessions.values()];
    sessions.clear();
    await Promise.allSettled(all.map((s) => s.transport.close()));
  }

  async function handleMcp(req: http.IncomingMessage, res: http.ServerResponse, which: Transport, body: any) {
    const key = findKey(req);
    if (!hasBearer(req) || !key) return authErr(res);
    if (!isManage(key) && !key.scopes.includes("mcp:connect"))
      return jsonBody(res, 403, { error: "API key lacks 'mcp:connect' (or 'manage') scope. Enable it in the API Keys dashboard." });
    if (opts.mcpEnabled === false) return jsonBody(res, 503, { error: "MCP server is disabled. Enable it from the Endpoints page." });
    if (transport !== which)
      return jsonBody(res, 400, { error: `MCP transport is set to "${transport}", not "${which}". Change it from Settings.` });
    const origin = req.headers.origin;
    if (origin) {
      let host = "";
      try { host = new URL(origin).hostname; } catch { /* invalid */ }
      if (!["localhost", "127.0.0.1", "[::1]", "::1"].includes(host))
        return rpcErr(res, 403, -32000, "Forbidden: invalid Origin", { code: "INVALID_ORIGIN" });
    }
    (req as any).auth = { token: key.key, clientId: key.key, scopes: key.scopes };

    const sid = req.headers["mcp-session-id"] as string | undefined;
    const isInit = (m: any) => m && typeof m === "object" && m.method === "initialize";
    const initCall = Array.isArray(body) ? body.some(isInit) : isInit(body);

    if (req.method === "POST" && initCall) {
      if (which === "sse") await closeAll(); // shared singleton reset
      delete req.headers["mcp-session-id"]; // stale id on initialize → fresh session
      const t = await newSession();
      return t.handleRequest(req, res, body);
    }
    if (!sid) return rpcErr(res, 400, -32000, "Bad Request: Mcp-Session-Id header is required");
    const s = sessions.get(sid);
    if (!s) return rpcErr(res, 404, -32000, "Not Found: Unknown Mcp-Session-Id header");
    return s.transport.handleRequest(req, res, body);
  }

  async function handleChat(req: http.IncomingMessage, res: http.ServerResponse, body: any) {
    const id = String(body?.model ?? "mock/normal");
    if (opts.strictModels && !models[id]) return jsonBody(res, 404, { error: { message: `Model not found: ${id}`, type: "invalid_request_error" } });
    const beh = models[id] ?? { kind: "normal" as const };
    const mk = (message: any) => ({
      id: "chatcmpl-mock", object: "chat.completion", created: Math.floor(Date.now() / 1000), model: id,
      choices: [{ index: 0, message: { role: "assistant", ...message }, finish_reason: "stop" }],
      usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
    });
    const send = (message: any) => {
      if (body?.stream) {
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
        const delta = { ...message };
        res.write(`data: ${JSON.stringify({ id: "chatcmpl-mock", object: "chat.completion.chunk", model: id, choices: [{ index: 0, delta, finish_reason: null }] })}\n\n`);
        res.write(`data: ${JSON.stringify({ id: "chatcmpl-mock", object: "chat.completion.chunk", model: id, choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\n`);
        res.end("data: [DONE]\n\n");
      } else jsonBody(res, 200, mk(message));
    };
    switch (beh.kind) {
      case "error500": return jsonBody(res, 500, { error: { message: "Upstream provider error", type: "server_error" } });
      case "provider-error": return jsonBody(res, 400, { error: { message: "[400]: Provider returned error", type: "invalid_request_error", code: "bad_request" } });
      case "substituted": res.setHeader("x-omniroute-emergency-fallback", `from=${id}; to=${beh.by}`); return jsonBody(res, 200, { ...mk({ content: "pong" }), model: beh.by });
      case "hang": hung.add(res); res.on("close", () => hung.delete(res)); return;
      case "slow": {
        const t = setTimeout(() => { timers.delete(t); if (!res.destroyed) send({ content: beh.reply ?? "pong" }); }, beh.delayMs);
        timers.add(t); res.on("close", () => { clearTimeout(t); timers.delete(t); }); return;
      }
      case "null-content": return send({ content: null, reasoning_content: beh.reasoning ?? "thinking... pong" });
      default: return send({ content: beh.reply ?? "pong" });
    }
  }

  const httpServer = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const path = url.pathname;
    const rec: RecordedRequest = { method: req.method ?? "GET", path, headers: req.headers, body: undefined, at: Date.now() };
    requests.push(rec);
    res.on("finish", () => { rec.status = res.statusCode; });
    try {
      const body = req.method === "POST" || req.method === "PATCH" || req.method === "PUT" ? await readBody(req) : undefined;
      rec.body = body;
      if (req.method === "GET" && path === "/api/health") return jsonBody(res, 200, { status: "ok", timestamp: new Date().toISOString() });
      if (req.method === "GET" && path === "/v1/models") {
        const k = findKey(req);
        if (!k || k.models === false) return jsonBody(res, 401, { error: { code: "AUTH_002", message: "Invalid API key" } });
        return jsonBody(res, 200, {
          object: "list",
          data: [...Object.keys(models), "auto/best-free"].map((id) => ({
            id, object: "model", owned_by: id.startsWith("auto/") ? "combo" : "mock", context_length: 128000,
            capabilities: { tool_calling: true, reasoning: id === "mock/reasoning" },
          })),
        });
      }
      if (req.method === "POST" && path === "/v1/chat/completions") return await handleChat(req, res, body);
      if (req.method === "GET" && path === "/api/mcp/status") {
        if (!hasBearer(req) || !findKey(req)) return authErr(res);
        return jsonBody(res, 200, {
          status: "online", online: true, enabled: opts.mcpEnabled !== false, transport,
          scopesEnforced: !!opts.scopesEnforced, heartbeatPath: "/tmp/mock-heartbeat.json", heartbeat: null,
          httpTransport: { online: sessions.size > 0, transport: sessions.size > 0 ? transport : null, startedAt, uptime: 1, sessionCount: sessions.size, oldestSessionAt: null, newestSessionAt: null },
          activity: { totalCalls24h: 0, successRate: 0, avgDurationMs: 0, topTools: [], lastCallAt: null, lastCallTool: null },
        });
      }
      if (path === "/api/mcp/stream") return await handleMcp(req, res, "streamable-http", body);
      if (path === "/api/mcp/sse") return await handleMcp(req, res, "sse", body);
      const pm = /^\/api\/providers\/([^/]+)$/.exec(path);
      if (req.method === "PATCH" && pm) {
        const k = findKey(req);
        if (!hasBearer(req) || !k) return authErr(res);
        if (!isManage(k)) return jsonBody(res, 403, { error: "API key lacks 'manage' scope. Enable it in the API Keys dashboard." });
        return jsonBody(res, 200, { id: decodeURIComponent(pm[1]), ...(typeof body === "object" ? body : {}) });
      }
      return jsonBody(res, 404, { error: "Not found" });
    } catch (e) {
      if (!res.headersSent) jsonBody(res, 500, { error: String((e as Error).message) });
      else res.end();
    }
  });

  await new Promise<void>((r) => httpServer.listen(opts.port ?? 0, opts.host ?? "127.0.0.1", r));
  const port = (httpServer.address() as AddressInfo).port;

  const addTools = async (extra: MockTool[]) => {
    tools.push(...extra);
    await Promise.allSettled([...sessions.values()].map((s) => s.server.sendToolListChanged()));
  };
  if (opts.lateTools) {
    const t = setTimeout(() => { timers.delete(t); void addTools(opts.lateTools!.tools); }, opts.lateTools.afterMs);
    timers.add(t);
  }

  return {
    url: `http://${opts.host ?? "127.0.0.1"}:${port}`, port, requests,
    sessionCount: () => sessions.size,
    setTransport: (t) => { transport = t; },
    addTools,
    expireSessions: closeAll,
    async close() {
      timers.forEach(clearTimeout);
      for (const r of hung) r.destroy();
      await closeAll();
      httpServer.closeAllConnections();
      await new Promise<void>((r) => httpServer.close(() => r()));
    },
  };
}
