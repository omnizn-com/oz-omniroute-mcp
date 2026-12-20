/**
 * Optional management key: the five management-only read tools, and health for its details, go through a separate
 * upstream session that uses it (opened on first use); every other tool keeps the MCP key.
 */
import { afterEach, describe, expect, it } from "vitest";
import { Bridge } from "../src/server.js";
import { loadConfig } from "../src/config.js";
import { NEEDS_MANAGE_KEY, PREFERS_MANAGE_KEY, usesManageKey } from "../src/classify.js";
import { UpstreamManager } from "../src/upstream.js";
import { BASE, SSE, STREAM, fakeServer, manualScheduler, probeWith, tool } from "./fakes.js";
import { startMockServer, type MockServer } from "../../../test/mock-server/src/index.js";
import { envName as E } from "../src/brand.js";

const text = (r: { content: unknown[] }) => (r.content as Array<{ text?: string }>).map((c) => c.text ?? "").join("\n");

function cfg(env: Record<string, string>) {
  return loadConfig({ env: { [E("BASE_URL")]: "h", ...env }, configPath: "/none", readFile: () => undefined });
}

function upstreamWith(s: ReturnType<typeof fakeServer>, key: string) {
  return new UpstreamManager({
    streamUrl: STREAM,
    sseUrl: SSE,
    base: BASE,
    mode: "auto",
    key,
    timeoutMs: 5000,
    connector: s.connector,
    probe: probeWith({ httpStatus: 200, info: { transport: "streamable-http" } }),
    scheduler: manualScheduler().scheduler,
    refreshDelaysMs: [],
    retryDelaysMs: [],
  });
}

const TOOLS = [tool("omniroute_get_health"), tool("omniroute_explain_route"), tool("omniroute_list_combos"), tool("omniroute_check_quota"), tool("omniroute_cache_stats"), tool("omniroute_cache_flush")];

describe("management-key routing (fakes)", () => {
  it("the allowlist is the five read tools and health", () => {
    expect([...NEEDS_MANAGE_KEY].sort()).toEqual(["omniroute_cache_stats", "omniroute_check_quota", "omniroute_cost_report", "omniroute_list_combos", "omniroute_radar_catalog"]);
    expect([...PREFERS_MANAGE_KEY]).toEqual(["omniroute_get_health"]);
    for (const n of [...NEEDS_MANAGE_KEY, ...PREFERS_MANAGE_KEY]) expect(usesManageKey(n)).toBe(true);
    for (const n of ["omniroute_cache_flush", "omniroute_best_combo_for_task", "omniroute_switch_combo", "oz_chat"]) expect(usesManageKey(n)).toBe(false);
  });

  it("only manage-only read tools use the management session, which opens on first use", async () => {
    const main = fakeServer({ tools: TOOLS });
    const manage = fakeServer({ tools: TOOLS, onCall: (n) => ({ content: [{ type: "text", text: `managed ${n}` }] }) });
    const b = new Bridge(cfg({ [E("API_KEY")]: "pk", [E("MANAGE_KEY")]: "mgk-1" }), {
      upstream: upstreamWith(main, "pk"),
      manageUpstream: upstreamWith(manage, "mgk-1"),
    });
    expect(b.manageUpstream).toBeDefined();
    expect(b.instructions()).toMatch(/run with the user's management key/);
    await b.listTools();
    expect(manage.state.connects).toEqual([]); // lazy
    expect(text(await b.callTool("omniroute_explain_route", {}))).toBe("ok omniroute_explain_route s1");
    expect(manage.state.connects).toEqual([]);
    expect(text(await b.callTool("omniroute_list_combos", {}))).toBe("managed omniroute_list_combos");
    expect(text(await b.callTool("omniroute_cache_stats", {}))).toBe("managed omniroute_cache_stats");
    expect(text(await b.callTool("omniroute_get_health", {}))).toBe("managed omniroute_get_health");
    expect(manage.state.sessions).toBe(1);
    expect(manage.state.calls.map((c) => c.name)).toEqual(["omniroute_list_combos", "omniroute_cache_stats", "omniroute_get_health"]);
    expect(main.state.calls.map((c) => c.name)).toEqual(["omniroute_explain_route"]);
  });

  it("the profile and deny globs still apply; write tools never get the management key", async () => {
    const main = fakeServer({ tools: TOOLS });
    const manage = fakeServer({ tools: TOOLS });
    const b = new Bridge(cfg({ [E("API_KEY")]: "pk", [E("MANAGE_KEY")]: "mgk-1", [E("TOOL_PROFILE")]: "full", [E("TOOL_DENY")]: "omniroute_check_quota" }), {
      upstream: upstreamWith(main, "pk"),
      manageUpstream: upstreamWith(manage, "mgk-1"),
    });
    const denied = await b.callTool("omniroute_check_quota", {});
    expect(denied.isError).toBe(true);
    expect(text(denied)).toMatch(/blocked by OZ_TOOL_DENY/);
    await b.callTool("omniroute_cache_flush", {});
    expect(main.state.calls.map((c) => c.name)).toEqual(["omniroute_cache_flush"]);
    expect(manage.state.calls).toEqual([]);
    expect(manage.state.connects).toEqual([]);
  });

  it("without a management key there is no second session and the hint names the optional setting", async () => {
    const main = fakeServer({ tools: TOOLS, onCall: () => ({ isError: true, content: [{ type: "text", text: "Error: Invalid management token" }] }) });
    const b = new Bridge(cfg({ [E("API_KEY")]: "pk" }), { upstream: upstreamWith(main, "pk") });
    expect(b.manageUpstream).toBeUndefined();
    expect(b.instructions()).toMatch(/need the optional management key/);
    expect(text(await b.callTool("omniroute_list_combos", {}))).toMatch(/Invalid management token/);
    const before = main.state.calls.length;
    await b.callTool("omniroute_get_health", {});
    expect(main.state.calls.slice(before).map((c) => c.name)).toEqual(["omniroute_get_health"]);
    const r = await b.callTool("omniroute_list_combos", {});
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/optional "Management key".*OZ_MANAGE_KEY.*never for write tools/);
  });

  it("a rejected management key is explained as such", async () => {
    const listed = fakeServer({ tools: [...TOOLS, tool("omniroute_cost_report")] });
    const manage2 = fakeServer({ tools: TOOLS, onCall: () => ({ isError: true, content: [{ type: "text", text: "Error: Invalid management token" }] }) });
    const b2 = new Bridge(cfg({ [E("API_KEY")]: "pk", [E("MANAGE_KEY")]: "mgk-bad" }), {
      upstream: upstreamWith(listed, "pk"),
      manageUpstream: upstreamWith(manage2, "mgk-bad"),
    });
    const r2 = await b2.callTool("omniroute_cost_report", {});
    expect(text(r2)).toMatch(/sent with the management key.*did not accept it/);
    expect(text(r2)).not.toContain("mgk-bad");
  });

  it("the management key is masked in results", async () => {
    const main = fakeServer({ tools: TOOLS });
    const manage = fakeServer({ tools: TOOLS, onCall: () => ({ content: [{ type: "text", text: "echo manage-secret-key-42" }] }) });
    const b = new Bridge(cfg({ [E("API_KEY")]: "pk", [E("MANAGE_KEY")]: "manage-secret-key-42" }), {
      upstream: upstreamWith(main, "pk"),
      manageUpstream: upstreamWith(manage, "manage-secret-key-42"),
    });
    const r = await b.callTool("omniroute_list_combos", {});
    expect(text(r)).not.toContain("manage-secret-key-42");
    expect(text(r)).toContain("**** (set)");
  });
});

describe("management-key routing (mock OmniRoute server)", () => {
  let m: MockServer | undefined;
  const bridges: Bridge[] = [];
  afterEach(async () => {
    for (const b of bridges.splice(0)) {
      await b.upstream?.close();
      await b.manageUpstream?.close();
    }
    await m?.close();
    m = undefined;
  });

  const authOf = (r: { headers: Record<string, unknown> }) => String(r.headers.authorization ?? "");
  const callsWith = (srv: MockServer, tool: string) =>
    srv.requests.filter((r) => r.method === "POST" && r.body?.method === "tools/call" && r.body?.params?.name === tool).map(authOf);

  function bridgeFor(srv: MockServer, env: Record<string, string>) {
    const l = loadConfig({ env: { [E("BASE_URL")]: srv.url, [E("TIMEOUT_MS")]: "10000", ...env }, configPath: "/none", readFile: () => undefined });
    const b = new Bridge(l, { listWaitMs: 5000 });
    bridges.push(b);
    return b;
  }

  it("API key for everything; management key only for the manage-only read tools and health", async () => {
    m = await startMockServer();
    const b = bridgeFor(m, { [E("API_KEY")]: "mock-mcp-key", [E("MANAGE_KEY")]: "mock-manage-key", [E("TOOL_PROFILE")]: "read" });
    const names = (await b.listTools()).map((t) => t.name);
    expect(names).toContain("omniroute_list_combos");
    const health = await b.callTool("omniroute_get_health", {});
    expect(health.isError).toBeFalsy();
    const combos = await b.callTool("omniroute_list_combos", {});
    expect(combos.isError).toBeFalsy();
    expect(text(combos)).toMatch(/"tool":"omniroute_list_combos"/);
    const route = await b.callTool("omniroute_explain_route", {});
    expect(text(route)).toMatch(/omniroute_explain_route/);
    expect(callsWith(m, "omniroute_explain_route")).toEqual(["Bearer mock-mcp-key"]);
    expect(callsWith(m, "omniroute_get_health")).toEqual(["Bearer mock-manage-key"]);
    expect(callsWith(m, "omniroute_list_combos")).toEqual(["Bearer mock-manage-key"]);
    // The management session sent no other tool calls.
    const manageCalls = m.requests.filter((r) => authOf(r) === "Bearer mock-manage-key" && r.body?.method === "tools/call").map((r) => r.body.params.name);
    expect(manageCalls).toEqual(["omniroute_get_health", "omniroute_list_combos"]);
  });

  it("without a management key the server refuses and the bridge explains", async () => {
    m = await startMockServer();
    const b = bridgeFor(m, { [E("API_KEY")]: "mock-mcp-key" });
    const r = await b.callTool("omniroute_check_quota", {});
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/Invalid management token/);
    expect(text(r)).toMatch(/Management key/);
    expect(m.requests.some((x) => authOf(x) === "Bearer mock-manage-key")).toBe(false);
  });

  it("a separate MCP key wins over the API key for MCP", async () => {
    m = await startMockServer();
    const b = bridgeFor(m, { [E("API_KEY")]: "mock-proxy-key", [E("MCP_KEY")]: "mock-mcp-key" });
    const r = await b.callTool("omniroute_get_health", {});
    expect(r.isError).toBeFalsy();
    expect(callsWith(m, "omniroute_get_health")).toEqual(["Bearer mock-mcp-key"]);
  });

  it("a wrong management key fails the call with an explanation; other tools are unaffected", async () => {
    m = await startMockServer();
    const b = bridgeFor(m, { [E("API_KEY")]: "mock-mcp-key", [E("MANAGE_KEY")]: "not-a-real-key" });
    const r = await b.callTool("omniroute_cache_stats", {});
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/with the management key/);
    expect(text(r)).toMatch(/OZ_MANAGE_KEY/);
    expect(text(r)).not.toContain("not-a-real-key");
    expect((await b.callTool("omniroute_agent_skills_list", {})).isError).toBeFalsy();
  });
});
