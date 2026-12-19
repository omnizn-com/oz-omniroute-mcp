import { describe, expect, it } from "vitest";
import { StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { formatReport, runDoctor } from "../src/doctor.js";
import { loadConfig } from "../src/config.js";
import type { FetchLike } from "../src/proxy.js";
import { fakeServer, tool } from "./fakes.js";
import { NEEDS_MANAGE_KEY } from "../src/classify.js";
import { BRAND } from "../src/brand.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

/** Like OmniRoute with a normal key: management-only tools answer "Invalid management token". */
const limitedKey = (n: string): CallToolResult =>
  NEEDS_MANAGE_KEY.has(n) ? { isError: true, content: [{ type: "text", text: "Error: Invalid management token" }] } : { content: [{ type: "text", text: `ok ${n}` }] };
import { envName as E } from "../src/brand.js";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

function cfg(env: Record<string, string>) {
  return loadConfig({ env: { [E("BASE_URL")]: "h", ...env }, configPath: "/none", readFile: () => undefined });
}

function fetchFor(opts: { anyKeyWorks?: boolean; statusTransport?: string; proxyStatus?: number }): FetchLike {
  return async (url, init) => {
    const u = String(url);
    const auth = new Headers(init?.headers).get("authorization");
    if (u.endsWith("/v1/models")) {
      if (opts.proxyStatus) return json(opts.proxyStatus, { error: { message: "Invalid API key" } });
      if (auth === "Bearer pk" || opts.anyKeyWorks) return json(200, { data: [{ id: "a" }, { id: "b" }] });
      return json(401, { error: { message: "Invalid API key" } });
    }
    if (u.endsWith("/api/mcp/status")) return json(200, { status: "online", enabled: true, transport: opts.statusTransport ?? "streamable-http", scopesEnforced: false });
    return json(404, {});
  };
}

describe("doctor", () => {
  it("all good: endpoints, proxy auth, transport, tool counts per profile", async () => {
    const s = fakeServer({ tools: [tool("omniroute_get_health"), tool("omniroute_web_search"), tool("omniroute_cache_flush"), tool("omniroute_list_combos"), tool("mystery")], onCall: limitedKey });
    const r = await runDoctor(cfg({ [E("API_KEY")]: "pk", [E("MCP_KEY")]: "mk" }), { fetch: fetchFor({}), connector: s.connector });
    expect(r.ok).toBe(true);
    expect(r.mcp?.byProfile).toEqual({ read: 2, standard: 3, admin: 4, full: 5 });
    expect(r.mcp?.visible).toBe(2);
    const text = formatReport(r);
    expect(text).toMatch(/plain http/);
    expect(text).toMatch(/rejects invalid keys/);
    expect(text).toMatch(/transport streamable-http/);
    expect(text).toMatch(/unknown to the bridge.*mystery/);
    expect(text).toMatch(/need the optional management key.*omniroute_list_combos/);
    expect(text).toMatch(/MCP key \*\*\*\* \(set\), separate; management key not set/);
    expect(text).not.toContain("pk\n");
  });

  it("warns when any key is accepted on /v1", async () => {
    const r = await runDoctor(cfg({ [E("API_KEY")]: "pk" }), { fetch: fetchFor({ anyKeyWorks: true }), connector: fakeServer().connector });
    expect(formatReport(r)).toMatch(/also accepted an invalid key/);
  });

  it("fails with a fix on a rejected proxy key and on MCP 403", async () => {
    const s = fakeServer({ connect: { "http://h:20128/api/mcp/stream": new StreamableHTTPError(403, "Error POSTing to endpoint: API key lacks 'mcp:connect' (or 'manage') scope.") } });
    const r = await runDoctor(cfg({ [E("API_KEY")]: "pk", [E("MCP_KEY")]: "mk" }), { fetch: fetchFor({ proxyStatus: 401 }), connector: s.connector });
    expect(r.ok).toBe(false);
    const t = formatReport(r);
    expect(t).toMatch(/FAIL {2}proxy/);
    expect(t).toMatch(/FAIL {2}mcp connect/);
    expect(t).toMatch(/What to do:[\s\S]*mcp:connect/);
  });

  it("no address → fail; no key at all → warn only", async () => {
    const none = await runDoctor(loadConfig({ env: {}, configPath: "/none", readFile: () => undefined }), { fetch: fetchFor({}) });
    expect(none.ok).toBe(false);
    const nokey = await runDoctor(cfg({}), { fetch: fetchFor({ anyKeyWorks: true }) });
    expect(nokey.ok).toBe(true);
    expect(formatReport(nokey)).toMatch(/no API key or MCP key: MCP tools are off/);
  });

  it("API key reused for MCP: the MCP session uses it; a rejection is a warning, not a failure", async () => {
    const used: Array<string | undefined> = [];
    const ok = fakeServer({ tools: [tool("omniroute_get_health")] });
    const r = await runDoctor(cfg({ [E("API_KEY")]: "pk" }), { fetch: fetchFor({}), connector: (u, k, h, t) => (used.push(k), ok.connector(u, k, h, t)) });
    expect(r.ok).toBe(true);
    expect(used).toEqual(["pk"]);
    expect(formatReport(r)).toMatch(/MCP key same as the API key/);
    const denied = fakeServer({ connect: { "http://h:20128/api/mcp/stream": new StreamableHTTPError(403, "Error POSTing to endpoint: API key lacks 'mcp:connect' (or 'manage') scope.") } });
    const r2 = await runDoctor(cfg({ [E("API_KEY")]: "pk" }), { fetch: fetchFor({}), connector: denied.connector });
    expect(r2.ok).toBe(true);
    const t = formatReport(r2);
    expect(t).toMatch(/WARN {2}mcp connect +the API key is not accepted for MCP/);
    expect(t).toMatch(/Add the mcp:connect scope .* or set a separate MCP key/);
  });

  it("management key: reported as set (never shown) and checked with one management read", async () => {
    const keys: Array<string | undefined> = [];
    const calls: string[] = [];
    const s = fakeServer({ tools: [tool("omniroute_get_health"), tool("omniroute_list_combos"), tool("omniroute_cache_stats")], onCall: (n, session) => (calls.push(n), session === 1 ? limitedKey(n) : { content: [{ type: "text", text: "secret stats" }] }) });
    const conn = (u: string, k: string | undefined, h: Parameters<typeof s.connector>[2], t: number) => (keys.push(k), s.connector(u, k, h, t));
    const r = await runDoctor(cfg({ [E("API_KEY")]: "pk", [E("MANAGE_KEY")]: "manage-key-777" }), { fetch: fetchFor({}), connector: conn });
    expect(r.ok).toBe(true);
    expect(keys).toEqual(["pk", "manage-key-777"]);
    // First the scope probe with the API key (refused), then the check with the management key.
    expect(calls).toEqual(["omniroute_cache_stats", "omniroute_cache_stats"]);
    const t = formatReport(r);
    expect(t).toMatch(/management key set/);
    expect(t).toMatch(/OK +manage key +set; accepted for management reads \(omniroute_cache_stats answered\)/);
    expect(t).not.toContain("manage-key-777");
    expect(t).not.toContain("secret stats");
    expect(t).not.toMatch(/manage-only/);
  });

  it("management key rejected → fail with a fix; no management-only tools → info", async () => {
    const s = fakeServer({ tools: [tool("omniroute_cache_stats")], onCall: () => ({ isError: true, content: [{ type: "text", text: "Error: Invalid management token" }] }) });
    const r = await runDoctor(cfg({ [E("API_KEY")]: "pk", [E("MANAGE_KEY")]: "bad-manage-key" }), { fetch: fetchFor({}), connector: s.connector });
    expect(r.ok).toBe(false);
    const t = formatReport(r);
    expect(t).toMatch(/FAIL {2}manage key +set; omniroute_cache_stats with it failed: Error: Invalid management token/);
    expect(t).toMatch(/What to do:[\s\S]*OZ_MANAGE_KEY[\s\S]*"manage" scope/);
    const other = fakeServer({ tools: [tool("search")] });
    const r2 = await runDoctor(cfg({ [E("API_KEY")]: "pk", [E("MANAGE_KEY")]: "m-key-1" }), { fetch: fetchFor({}), connector: other.connector });
    expect(r2.ok).toBe(true);
    expect(formatReport(r2)).toMatch(/INFO  manage key +set, but this server lists none of the management-only read tools/);
  });
  it("warns when the API key itself has management rights", async () => {
    const s = fakeServer({ tools: [tool("omniroute_get_health"), tool("omniroute_cache_stats")] });
    const r = await runDoctor(cfg({ [E("API_KEY")]: "pk" }), { fetch: fetchFor({}), connector: s.connector });
    expect(r.ok).toBe(true);
    const t = formatReport(r);
    expect(t).toMatch(/WARN {2}key scope +the API key has management rights: OmniRoute ran the management-only tool omniroute_cache_stats/);
    expect(t).toMatch(/What to do:[\s\S]*Create a limited key[\s\S]*API-KEYS\.md/);
    expect(t).not.toMatch(/fail without it/);
  });

  it("a key refused on /v1/models but accepted by MCP is valid: a warning about the model list, not 'copy the key again'", async () => {
    const s = fakeServer({ tools: [tool("omniroute_get_health")], onCall: limitedKey });
    const r = await runDoctor(cfg({ [E("API_KEY")]: "pk" }), { fetch: fetchFor({ proxyStatus: 401 }), connector: s.connector });
    expect(r.ok).toBe(true);
    const t = formatReport(r);
    expect(t).toMatch(/WARN {2}proxy +GET \/models: HTTP 401/);
    expect(t).toMatch(/The API key is valid \(MCP accepted it\) but may not list models/);
    expect(t).not.toMatch(/copy the key again/i);
  });

  it("a key refused everywhere names both causes", async () => {
    const s = fakeServer({ connect: { "http://h:20128/api/mcp/stream": new StreamableHTTPError(401, "Error POSTing to endpoint: Invalid API key"), "http://h:20128/api/mcp/sse": new StreamableHTTPError(401, "Invalid API key") } });
    const r = await runDoctor(cfg({ [E("API_KEY")]: "pk", [E("MCP_KEY")]: "mk" }), { fetch: fetchFor({ proxyStatus: 401 }), connector: s.connector });
    expect(r.ok).toBe(false);
    const t = formatReport(r);
    expect(t).toMatch(/Either the key is wrong or inactive[\s\S]*or it is valid but not allowed to list models/);
    expect(t).toContain(`Result: problems found. More help: ${BRAND.helpUrl}`);
  });

  it("MCP turned off on the server: exact command to turn it on", async () => {
    const f: FetchLike = async (url) => (String(url).endsWith("/api/mcp/status") ? json(200, { enabled: false, transport: "streamable-http" }) : fetchFor({})(url));
    const s = fakeServer({ connect: { "http://h:20128/api/mcp/stream": new StreamableHTTPError(503, "MCP server is disabled. Enable it from the Endpoints page."), "http://h:20128/api/mcp/sse": new StreamableHTTPError(503, "MCP server is disabled.") } });
    const r = await runDoctor(cfg({ [E("API_KEY")]: "pk" }), { fetch: f, connector: s.connector });
    const t = formatReport(r);
    expect(t).toMatch(/FAIL {2}mcp status +OmniRoute MCP disabled/);
    expect(t).toMatch(/omniroute mcp enable --transport streamable-http/);
  });

  it("LOCAL_ONLY and INVALID_ORIGIN refusals get the exact server setting to change", async () => {
    const local = fakeServer({ connect: { "http://h:20128/api/mcp/stream": new StreamableHTTPError(403, '{"error":{"code":"LOCAL_ONLY","message":"local only"}}'), "http://h:20128/api/mcp/sse": new StreamableHTTPError(403, "LOCAL_ONLY") } });
    const r1 = await runDoctor(cfg({ [E("API_KEY")]: "pk", [E("MCP_KEY")]: "mk" }), { fetch: fetchFor({}), connector: local.connector });
    expect(formatReport(r1)).toMatch(/localOnlyManageScopeBypassEnabled/);
    const origin = fakeServer({ connect: { "http://h:20128/api/mcp/stream": new StreamableHTTPError(403, '{"jsonrpc":"2.0","error":{"code":-32000,"message":"Forbidden: invalid Origin","data":{"code":"INVALID_ORIGIN"}}}'), "http://h:20128/api/mcp/sse": new StreamableHTTPError(403, "INVALID_ORIGIN") } });
    const r2 = await runDoctor(cfg({ [E("API_KEY")]: "pk", [E("MCP_KEY")]: "mk" }), { fetch: fetchFor({}), connector: origin.connector });
    expect(formatReport(r2)).toMatch(/OMNIROUTE_PUBLIC_BASE_URL/);
  });
});
