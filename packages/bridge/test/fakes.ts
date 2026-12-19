import { StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import type { Connector, ConnectHooks, Scheduler, StatusResult, UpstreamSession } from "../src/upstream.js";

export const STREAM = "http://h:20128/api/mcp/stream";
export const SSE = "http://h:20128/api/mcp/sse";
export const BASE = "http://h:20128";

export const tool = (name: string): Tool => ({ name, description: `desc ${name}`, inputSchema: { type: "object", properties: {} } });

export function mismatch(active: "sse" | "streamable-http", path: "sse" | "streamable-http"): StreamableHTTPError {
  return new StreamableHTTPError(400, `Error POSTing to endpoint: {"error":"MCP transport is set to \\"${active}\\", not \\"${path}\\". Change it from Settings."}`);
}

export const unknownSession = () =>
  new StreamableHTTPError(404, 'Error POSTing to endpoint: {"jsonrpc":"2.0","error":{"code":-32000,"message":"Not Found: Unknown Mcp-Session-Id header"},"id":null}');

export interface FakeServerOpts {
  /** Per-URL connect behaviour: an error to throw, or "ok". */
  connect?: Record<string, Error | "ok">;
  tools?: Tool[];
  serverName?: string;
  /** Called on every tools/call; may throw. */
  onCall?: (name: string, sessionNo: number, callNo: number) => CallToolResult | Promise<CallToolResult>;
}

/** A fake MCP server behind a Connector. */
export function fakeServer(o: FakeServerOpts = {}) {
  const state = {
    connects: [] as string[],
    sessions: 0,
    calls: [] as Array<{ name: string; session: number }>,
    tools: o.tools ?? [tool("omniroute_get_health")],
    hooks: [] as ConnectHooks[],
    closed: 0,
  };
  const connector: Connector = async (url, _key, hooks) => {
    state.connects.push(url);
    const b = o.connect?.[url] ?? "ok";
    if (b !== "ok") throw b;
    const no = ++state.sessions;
    state.hooks.push(hooks);
    const s: UpstreamSession = {
      url,
      serverName: o.serverName ?? "omniroute",
      serverVersion: "3.8.55",
      protocolVersion: "2025-06-18",
      async listTools() {
        return [...state.tools];
      },
      async callTool(name) {
        const callNo = state.calls.push({ name, session: no });
        if (o.onCall) return o.onCall(name, no, callNo);
        return { content: [{ type: "text", text: `ok ${name} s${no}` }] };
      },
      async close() {
        state.closed++;
      },
    };
    return s;
  };
  return { state, connector };
}

export const probeWith = (r: Partial<StatusResult>) => async (): Promise<StatusResult> => ({ ms: 1, ...r });

/** Scheduler that records callbacks so tests can fire them. */
export function manualScheduler() {
  const jobs: Array<{ fn: () => void; ms: number; cancelled: boolean }> = [];
  const scheduler: Scheduler = (fn, ms) => {
    const j = { fn, ms, cancelled: false };
    jobs.push(j);
    return { cancel: () => (j.cancelled = true) };
  };
  return { jobs, scheduler };
}
