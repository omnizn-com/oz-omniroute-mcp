import { StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { McpError } from "@modelcontextprotocol/sdk/types.js";
import { describe, expect, it } from "vitest";
import { UpstreamError, UpstreamManager, sessionLossKind, statusUrlFor, type UpstreamOptions } from "../src/upstream.js";
import { BASE, SSE, STREAM, fakeServer, manualScheduler, mismatch, probeWith, tool, unknownSession } from "./fakes.js";

function manager(over: Partial<UpstreamOptions>) {
  const sched = manualScheduler();
  const m = new UpstreamManager({
    streamUrl: STREAM,
    sseUrl: SSE,
    base: BASE,
    mode: "auto",
    key: "k",
    timeoutMs: 5000,
    probe: probeWith({ httpStatus: 404, error: "not found" }),
    scheduler: sched.scheduler,
    ...over,
  });
  return { m, sched };
}

describe("transport selection", () => {
  it("status says streamable-http → stream URL", async () => {
    const s = fakeServer();
    const { m } = manager({ connector: s.connector, probe: probeWith({ httpStatus: 200, info: { transport: "streamable-http", enabled: true } }) });
    await m.connect();
    expect(s.state.connects).toEqual([STREAM]);
    expect(m.omniroute).toBe(true);
    expect(m.tools.map((t) => t.name)).toEqual(["omniroute_get_health"]);
  });

  it("status says sse → SSE URL first", async () => {
    const s = fakeServer();
    const { m } = manager({ connector: s.connector, probe: probeWith({ httpStatus: 200, info: { transport: "sse" } }) });
    await m.connect();
    expect(s.state.connects).toEqual([SSE]);
  });

  it("no status: stream first, 400 'transport is set to sse' → SSE", async () => {
    const s = fakeServer({ connect: { [STREAM]: mismatch("sse", "streamable-http") } });
    const { m } = manager({ connector: s.connector });
    await m.connect();
    expect(s.state.connects).toEqual([STREAM, SSE]);
    expect(m.session?.url).toBe(SSE);
    expect(m.omniroute).toBe(true);
  });

  it("status sse but server actually stream: mismatch on SSE switches back", async () => {
    const s = fakeServer({ connect: { [SSE]: mismatch("streamable-http", "sse") } });
    const { m } = manager({ connector: s.connector, probe: probeWith({ httpStatus: 200, info: { transport: "sse" } }) });
    await m.connect();
    expect(s.state.connects).toEqual([SSE, STREAM]);
  });

  it("generic server: 404 on stream → try SSE path", async () => {
    const s = fakeServer({ connect: { [STREAM]: new StreamableHTTPError(404, "Not Found") }, serverName: "other" });
    const { m } = manager({ connector: s.connector });
    await m.connect();
    expect(s.state.connects).toEqual([STREAM, SSE]);
    expect(m.omniroute).toBe(false);
  });

  it("401/403 stop immediately with an explanation and no retry timer", async () => {
    const s = fakeServer({ connect: { [STREAM]: new StreamableHTTPError(403, "Error POSTing to endpoint: API key lacks 'mcp:connect' (or 'manage') scope.") } });
    const { m, sched } = manager({ connector: s.connector, probe: probeWith({ httpStatus: 200, info: { transport: "streamable-http" } }) });
    await expect(m.connect()).rejects.toThrow(UpstreamError);
    expect(s.state.connects).toEqual([STREAM]);
    expect(m.lastErrorText).toMatch(/mcp:connect/);
    expect(sched.jobs).toHaveLength(0);
  });

  it("network failure schedules a background retry that reconnects", async () => {
    const err = new TypeError("fetch failed");
    const s = fakeServer({ connect: { [STREAM]: err, [SSE]: err } });
    const { m, sched } = manager({ connector: s.connector, retryDelaysMs: [10] });
    await expect(m.connect()).rejects.toThrow(/could not reach/);
    const retry = sched.jobs.find((j) => j.ms === 10)!;
    expect(retry).toBeDefined();
    const s2 = fakeServer();
    (m as unknown as { connector: unknown }).connector = s2.connector;
    retry.fn();
    await new Promise((r) => setTimeout(r, 0));
    expect(m.connected).toBe(true);
  });

  it("mode stream / sse use only that URL", async () => {
    const s = fakeServer({ connect: { [STREAM]: new StreamableHTTPError(404, "nf") } });
    const { m } = manager({ connector: s.connector, mode: "stream" });
    await expect(m.connect()).rejects.toThrow();
    expect(s.state.connects).toEqual([STREAM]);
    const s2 = fakeServer();
    const { m: m2 } = manager({ connector: s2.connector, mode: "sse" });
    await m2.connect();
    expect(s2.state.connects).toEqual([SSE]);
  });

  it("concurrent connects share one attempt", async () => {
    const s = fakeServer();
    const { m } = manager({ connector: s.connector });
    await Promise.all([m.connect(), m.connect(), m.connect()]);
    expect(s.state.sessions).toBe(1);
  });

  it("status URL sits next to the MCP URL", () => {
    expect(statusUrlFor(STREAM, BASE)).toBe("http://h:20128/api/mcp/status");
    expect(statusUrlFor("https://gw/x/api/mcp/sse", "https://gw/x")).toBe("https://gw/x/api/mcp/status");
    expect(statusUrlFor("https://gw/mcp", "https://gw")).toBe("https://gw/api/mcp/status");
  });
});

describe("session recovery", () => {
  it("404 unknown session → re-initialize and replay once", async () => {
    const s = fakeServer({
      onCall: (name, session) => {
        if (session === 1) throw unknownSession();
        return { content: [{ type: "text", text: `ok ${name} s${session}` }] };
      },
    });
    const { m } = manager({ connector: s.connector });
    const r = await m.callTool("omniroute_get_health", {});
    expect((r.content[0] as { text: string }).text).toBe("ok omniroute_get_health s2");
    expect(s.state.sessions).toBe(2);
    expect(s.state.calls).toHaveLength(2);
  });

  it("replays only once", async () => {
    const s = fakeServer({ onCall: () => Promise.reject(unknownSession()) });
    const { m } = manager({ connector: s.connector });
    await expect(m.callTool("omniroute_get_health", {})).rejects.toThrow(/Unknown Mcp-Session-Id/);
    expect(s.state.calls).toHaveLength(2);
  });

  it("'Server not initialized' (sse singleton reset by another client) also recovers", async () => {
    const s = fakeServer({
      onCall: (_n, session) => {
        if (session === 1) throw new StreamableHTTPError(400, 'Error POSTing to endpoint: {"error":{"message":"Bad Request: Server not initialized"}}');
        return { content: [{ type: "text", text: "ok" }] };
      },
    });
    const { m } = manager({ connector: s.connector });
    await m.callTool("omniroute_get_health", {});
    expect(s.state.sessions).toBe(2);
  });

  it("connection dropped mid-call: read tools replay, write tools do not", async () => {
    const drop = () => new McpError(-32000, "Connection closed");
    const s = fakeServer({ onCall: (_n, session) => (session === 1 ? Promise.reject(drop()) : { content: [{ type: "text", text: "ok" }] }) });
    const { m } = manager({ connector: s.connector });
    await expect(m.callTool("omniroute_switch_combo", {})).rejects.toThrow(/may or may not have completed/);
    expect(s.state.calls).toHaveLength(1);
    const s2 = fakeServer({ onCall: (_n, session) => (session === 1 ? Promise.reject(drop()) : { content: [{ type: "text", text: "ok" }] }) });
    const { m: m2 } = manager({ connector: s2.connector });
    await m2.callTool("omniroute_get_health", {});
    expect(s2.state.calls).toHaveLength(2);
  });

  it("other errors are not retried", async () => {
    const s = fakeServer({ onCall: () => Promise.reject(new McpError(-32602, "Invalid params")) });
    const { m } = manager({ connector: s.connector });
    await expect(m.callTool("omniroute_get_health", {})).rejects.toThrow(/Invalid params/);
    expect(s.state.sessions).toBe(1);
  });

  it("concurrent session losses share one re-initialize", async () => {
    const s = fakeServer({ onCall: (_n, session) => (session === 1 ? Promise.reject(unknownSession()) : { content: [{ type: "text", text: "ok" }] }) });
    const { m } = manager({ connector: s.connector });
    await m.connect();
    await Promise.all([m.callTool("omniroute_get_health", {}), m.callTool("omniroute_get_health", {}), m.callTool("omniroute_get_health", {})]);
    expect(s.state.sessions).toBe(2);
  });

  it("session loss kinds", () => {
    expect(sessionLossKind(unknownSession())).toBe("definite");
    expect(sessionLossKind(new StreamableHTTPError(400, "Bad Request: Mcp-Session-Id header is required"))).toBe("definite");
    expect(sessionLossKind(new McpError(-32000, "Connection closed"))).toBe("ambiguous");
    expect(sessionLossKind(new StreamableHTTPError(500, "MCP transport error"))).toBeUndefined();
  });
});

describe("tool list refresh", () => {
  it("timer refresh notices new tools and notifies", async () => {
    const s = fakeServer();
    const { m, sched } = manager({ connector: s.connector, refreshDelaysMs: [15, 30] });
    let notified = 0;
    m.onToolsChanged(() => notified++);
    await m.connect();
    expect(notified).toBe(1); // first load
    expect(sched.jobs.map((j) => j.ms)).toEqual([15, 30]);
    s.state.tools.push(tool("skill_late"));
    sched.jobs[0].fn();
    await new Promise((r) => setTimeout(r, 0));
    expect(m.tools.map((t) => t.name)).toContain("skill_late");
    expect(notified).toBe(2);
    sched.jobs[1].fn();
    await new Promise((r) => setTimeout(r, 0));
    expect(notified).toBe(2); // unchanged → no notification
  });

  it("upstream list_changed triggers a refresh", async () => {
    const s = fakeServer();
    const { m } = manager({ connector: s.connector, refreshDelaysMs: [] });
    let notified = 0;
    m.onToolsChanged(() => notified++);
    await m.connect();
    s.state.tools = [tool("a"), tool("b")];
    s.state.hooks[0].onToolListChanged();
    await new Promise((r) => setTimeout(r, 0));
    expect(m.tools.map((t) => t.name)).toEqual(["a", "b"]);
    expect(notified).toBe(2);
  });

  it("re-initialize refreshes the list and resets the timers", async () => {
    const s = fakeServer({ onCall: (_n, session) => (session === 1 ? Promise.reject(unknownSession()) : { content: [] }) });
    const { m, sched } = manager({ connector: s.connector, refreshDelaysMs: [15] });
    await m.connect();
    s.state.tools = [tool("new_after_reinit")];
    await m.callTool("omniroute_get_health", {});
    expect(m.tools.map((t) => t.name)).toEqual(["new_after_reinit"]);
    expect(sched.jobs.filter((j) => !j.cancelled)).toHaveLength(1);
  });

  it("close cancels timers and closes the session", async () => {
    const s = fakeServer();
    const { m, sched } = manager({ connector: s.connector, refreshDelaysMs: [15] });
    await m.connect();
    await m.close();
    expect(sched.jobs.every((j) => j.cancelled)).toBe(true);
    expect(s.state.closed).toBe(1);
    await expect(m.connect()).rejects.toThrow(/shutting down/);
  });
});
