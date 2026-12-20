import { afterEach, describe, expect, it } from "vitest";
import { startMockServer, type MockServer } from "../../../test/mock-server/src/index.js";
import { Bridge, buildInstructions } from "../src/server.js";
import { loadConfig } from "../src/config.js";
import { BUNDLE_FILE, envName as E } from "../src/brand.js";
import { STATUS_HINT, callStatusTool } from "../src/status.js";

const text = (r: { content: unknown[] }) => (r.content as Array<{ text?: string }>).map((c) => c.text ?? "").join("\n");

describe("oz_status (mock OmniRoute server)", () => {
  const bridges: Bridge[] = [];
  const servers: MockServer[] = [];
  afterEach(async () => {
    for (const b of bridges.splice(0)) await b.upstream?.close();
    for (const s of servers.splice(0)) await s.close();
  });

  function bridgeFor(baseUrl: string, env: Record<string, string> = {}) {
    const l = loadConfig({ env: { [E("BASE_URL")]: baseUrl, [E("TIMEOUT_MS")]: "5000", ...env }, configPath: "/none", readFile: () => undefined });
    const b = new Bridge(l, { listWaitMs: 3000 });
    bridges.push(b);
    return b;
  }

  it("working server: proxy OK, MCP connected, tool counts, no key values", async () => {
    const m = await startMockServer();
    servers.push(m);
    const b = bridgeFor(m.url, { [E("API_KEY")]: "mock-mcp-key" });
    await b.listTools();
    const r = await b.callTool("oz_status", {});
    expect(r.isError).toBeFalsy();
    const t = text(r);
    expect(t).toMatch(/GET .*\/v1\/models: OK, \d+ models/);
    expect(t).toMatch(/State: connected/);
    expect(t).toMatch(/Gateway tools: \d+ listed by the server, \d+ visible with tool profile "read"/);
    expect(t).toMatch(/API key \(OZ_API_KEY\): set/);
    expect(t).toMatch(/MCP key: same as the API key/);
    expect(t).not.toContain("mock-mcp-key");
    expect(t).toContain("docs/troubleshooting.md");
  });

  it("wrong port: listed with only the proxy tools, explains both failures, instructions and oz_chat point to it", async () => {
    const m = await startMockServer();
    const port = m.port;
    await m.close(); // nothing listens on this port now
    const b = bridgeFor(`http://127.0.0.1:${port}`, { [E("API_KEY")]: "mock-mcp-key" });
    const names = (await b.listTools()).map((t) => t.name);
    expect(names).toContain("oz_status");
    expect(names.some((n) => n.startsWith("omniroute_"))).toBe(false);
    const t = text(await b.callTool("oz_status", {}));
    expect(t).toContain(`Server address: http://127.0.0.1:${port}`);
    expect(t).toMatch(/\/v1\/models: FAILED/);
    expect(t).toMatch(/could not reach the server/);
    expect(t).toMatch(/State: FAILED/);
    expect(t).toMatch(/Fix: .*address and port/);
    expect(b.instructions()).toMatch(/Connection problem at startup: the MCP gateway could not be reached/);
    expect(b.instructions()).toContain("oz_status");
    const chat = await b.callTool("oz_chat", { prompt: "hi" });
    expect(chat.isError).toBe(true);
    expect(text(chat)).toContain(STATUS_HINT);
    const models = await b.callTool("oz_models", {});
    expect(models.isError).toBe(true);
    expect(text(models)).toContain(STATUS_HINT);
  });

  it("plugin install: names the doctor command once, with the path of the installed program", async () => {
    const m = await startMockServer();
    const port = m.port;
    await m.close();
    const argv1 = process.argv[1];
    process.argv[1] = `/plugins/oz/server/${BUNDLE_FILE}`;
    try {
      const b = bridgeFor(`http://127.0.0.1:${port}`, { [E("API_KEY")]: "mock-mcp-key" });
      await b.listTools();
      const t = text(await b.callTool("oz_status", {}));
      expect(t).toContain(`run \`node "/plugins/oz/server/${BUNDLE_FILE}" doctor\` in a terminal`);
      expect(t.match(/ doctor`/g)).toHaveLength(1);
    } finally {
      process.argv[1] = argv1!;
    }
  });

  it("server that never answers: says to check the address, not to pick a faster model", async () => {
    const loaded = loadConfig({ env: { [E("BASE_URL")]: "http://127.0.0.1:9", [E("API_KEY")]: "mock-mcp-key" }, configPath: "/none", readFile: () => undefined });
    const hang = (_u: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)));
    const t = text(await callStatusTool({ loaded, upstream: undefined, isVisible: () => true, profile: "read", fetch: hang as typeof fetch, timeoutMs: 50 }, {}));
    expect(t).toMatch(/\/v1\/models: FAILED[^\n]*\n\s+The server did not answer in time\. Check the address/);
    expect(t).not.toMatch(/faster model/);
  });

  it("MCP disabled on the server: proxy OK, MCP failed with the enable steps", async () => {
    const m = await startMockServer({ mcpEnabled: false });
    servers.push(m);
    const b = bridgeFor(m.url, { [E("API_KEY")]: "mock-mcp-key" });
    await b.listTools();
    const t = text(await b.callTool("oz_status", {}));
    expect(t).toMatch(/\/v1\/models: OK/);
    expect(t).toMatch(/OmniRoute status: MCP disabled/);
    expect(t).toMatch(/State: FAILED/);
    expect(t).toMatch(/Fix: Turn on OmniRoute's MCP server/);
  });

  it("key without mcp:connect: MCP failed with the scope fix", async () => {
    const m = await startMockServer();
    servers.push(m);
    const b = bridgeFor(m.url, { [E("API_KEY")]: "mock-proxy-key" });
    await b.listTools();
    const t = text(await b.callTool("oz_status", {}));
    expect(t).toMatch(/State: FAILED/);
    expect(t).toMatch(/mcp:connect/);
    expect(t).not.toContain("mock-proxy-key");
  });

  it("reconnect: true retries now and still answers without throwing", async () => {
    const m = await startMockServer({ mcpEnabled: false });
    servers.push(m);
    const b = bridgeFor(m.url, { [E("API_KEY")]: "mock-mcp-key", [E("MCP_MODE")]: "stream" });
    await b.listTools();
    expect(text(await b.callTool("oz_status", {}))).toMatch(/State: FAILED/);
    const before = m.requests.length;
    const again = await b.callTool("oz_status", { reconnect: true });
    expect(again.isError).toBeFalsy();
    expect(text(again)).toMatch(/State: FAILED/);
    expect(m.requests.length).toBeGreaterThan(before);
  });
});

describe("oz_status without a working setup", () => {
  it("no address: the only listed tool, says how to set it", async () => {
    const b = new Bridge(loadConfig({ env: {}, configPath: "/none", readFile: () => undefined }));
    expect((await b.listTools()).map((t) => t.name)).toEqual(["oz_status", "oz_selftest"]);
    const t = text(await b.callTool("oz_status", {}));
    expect(t).toMatch(/Server address: NOT CONFIGURED/);
    expect(t).toMatch(/setup/);
    expect(b.instructions()).toMatch(/the server address is not configured\. Call oz_status/);
  });

  it("profile none and a deny glob do not hide it", async () => {
    const l = loadConfig({ env: { [E("BASE_URL")]: "h", [E("TOOL_PROFILE")]: "none", [E("TOOL_DENY")]: "oz_*" }, configPath: "/none", readFile: () => undefined });
    expect((await new Bridge(l).listTools()).map((t) => t.name)).toEqual(["oz_status", "oz_selftest"]);
  });

  it("no key: MCP off with the key fix; the proxy check failing does not throw", async () => {
    const fail = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    const l = loadConfig({ env: { [E("BASE_URL")]: "127.0.0.1:9" }, configPath: "/none", readFile: () => undefined });
    const t = text(await new Bridge(l, { fetch: fail }).callTool("oz_status", {}));
    expect(t).toMatch(/State: off, because no API key or MCP key is set/);
    expect(t).toMatch(/FAILED/);
  });

  it("instructions mention oz_status in the normal case too", () => {
    expect(buildInstructions("read", true, true)).toContain("oz_status");
  });
});
