import { StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { describe, expect, it } from "vitest";
import { cliCommand } from "../src/brand.js";
import { loadConfig } from "../src/config.js";
import { explainError, isNetworkError, isTimeout } from "../src/errors.js";
import { chatWithFallback, formatChatOutcome } from "../src/proxy.js";
import { Bridge } from "../src/server.js";

const connectTimeout = () =>
  new TypeError("fetch failed", { cause: Object.assign(new Error("Connect Timeout Error (attempted address: 10.0.0.1:20999, timeout: 10000ms)"), { code: "UND_ERR_CONNECT_TIMEOUT" }) });
const chat = (fetchImpl: () => Promise<Response>) =>
  chatWithFallback({ proxyUrl: "http://x/v1", models: ["p/nope"], request: { messages: [{ role: "user", content: "hi" }] }, timeoutMs: 120_000, fetch: fetchImpl as typeof fetch });

describe("messages name the real fix (found by the live tests of 0.3.0)", () => {
  it("a key refused while connecting is not called fine", () => {
    const t = explainError(new StreamableHTTPError(403, "Error POSTing to endpoint: Invalid management token"), { omniroute: true, keyKind: "mcp" });
    expect(t).not.toMatch(/key is fine/);
    expect(t).toMatch(/API key/);
    expect(t).toMatch(/mcp:connect/);
  });

  it("the management hint stays for a tool call", () => {
    const t = explainError(new StreamableHTTPError(403, "Invalid management token"), { omniroute: true, keyKind: "mcp", tool: "omniroute_cache_stats" });
    expect(t).toMatch(/Management key/);
  });

  it("a connect timeout is an unreachable server, not a slow model", () => {
    expect(isNetworkError(connectTimeout())).toBe(true);
    expect(isTimeout(connectTimeout())).toBe(false);
    const t = explainError(connectTimeout(), { omniroute: false, tool: "oz_models" });
    expect(t).toMatch(/could not reach/);
    expect(t).toMatch(/address and port/);
    expect(t).not.toMatch(/faster model/);
  });

  it("chat: an unreachable server says to check the address", async () => {
    const t = formatChatOutcome(await chat(() => Promise.reject(connectTimeout())));
    expect(t).toMatch(/network-error/);
    expect(t).toMatch(/Server address/);
  });

  it("chat: an unknown model points at oz_models", async () => {
    const t = formatChatOutcome(await chat(() => Promise.resolve(new Response('{"error":{"message":"Model not available"}}', { status: 404 }))));
    expect(t).toMatch(/oz_models/);
  });

  it("cliCommand gives a command that exists: the bundle path, or the bin name", () => {
    expect(cliCommand("doctor", "C:\\p\\server\\oz-omniroute-mcp.mjs")).toBe('node "C:\\p\\server\\oz-omniroute-mcp.mjs" doctor');
    expect(cliCommand("doctor", "/usr/lib/node_modules/oz-omniroute-mcp/dist/cli.js")).toBe("oz-omniroute-mcp doctor");
  });

  it("a 401 without any key says the key is not set, not that it was refused", async () => {
    const loaded = loadConfig({ env: { OZ_BASE_URL: "10.0.0.1" }, readFile: () => undefined });
    const deny = (() => Promise.resolve(new Response('{"error":{"message":"Authentication required"}}', { status: 401 }))) as typeof fetch;
    const b = new Bridge(loaded, { fetch: deny });
    for (const [tool, args] of [["oz_models", {}], ["oz_chat", { model: "m", prompt: "q" }]] as const) {
      const r = await b.callTool(tool, args);
      const text = (r.content as Array<{ text: string }>)[0].text;
      expect(r.isError).toBe(true);
      expect(text).toMatch(/No API key is set/);
      expect(text).not.toMatch(/did not accept the key|rejected the key/);
    }
  });

  it("an unreachable server: the message shows the address that was tried", async () => {
    expect(explainError(connectTimeout(), { omniroute: false })).toMatch(/10\.0\.0\.1:20999/);
    expect(formatChatOutcome(await chat(() => Promise.reject(connectTimeout())))).toMatch(/10\.0\.0\.1:20999/);
    const refused = new TypeError("fetch failed", { cause: Object.assign(new Error("connect ECONNREFUSED 10.0.0.2:20128"), { code: "ECONNREFUSED" }) });
    expect(explainError(refused, { omniroute: false })).toMatch(/ECONNREFUSED 10\.0\.0\.2:20128/);
  });
});
