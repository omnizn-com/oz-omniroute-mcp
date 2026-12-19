import { StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { McpError } from "@modelcontextprotocol/sdk/types.js";
import { describe, expect, it } from "vitest";
import { HttpError, annotateToolResult, explainError, explainText, parseTransportMismatch, statusOf } from "../src/errors.js";

const omni = { omniroute: true };

describe("error translation", () => {
  it("manage-token failures name the manage key", () => {
    const t = explainText("Error: 403 Invalid management token", { ...omni, tool: "omniroute_list_combos" });
    expect(t).toMatch(/manage/);
    expect(t).toMatch(/omniroute_list_combos/);
  });

  it("scope denials name the missing scope from the inventory", () => {
    const t = explainText("Error: Insufficient MCP scopes for tool omniroute_web_search", { ...omni, tool: "omniroute_web_search" });
    expect(t).toMatch(/execute:search/);
  });

  it("mcp:connect, LOCAL_ONLY, INVALID_ORIGIN, disabled", () => {
    expect(explainText("API key lacks 'mcp:connect' (or 'manage') scope. Enable it in the API Keys dashboard.", omni)).toMatch(/mcp:connect/);
    expect(explainText('{"error":"LOCAL_ONLY"}', omni)).toMatch(/server machine/);
    expect(explainText('{"code":-32000,"data":{"code":"INVALID_ORIGIN"}}', omni)).toMatch(/Origin/);
    expect(explainText('{"error":"MCP server is disabled. Enable it from the Endpoints page."}', omni)).toMatch(/open Endpoints and enable MCP/);
  });

  it("parses the transport mismatch message", () => {
    const body = 'Error POSTing to endpoint: {"error":"MCP transport is set to \\"sse\\", not \\"streamable-http\\". Change it from Settings."}';
    expect(parseTransportMismatch(body)).toBe("sse");
    expect(parseTransportMismatch('MCP transport is set to "streamable-http", not "sse"')).toBe("streamable-http");
    expect(parseTransportMismatch("nothing")).toBeUndefined();
  });

  it("status of SDK, Mcp and own errors", () => {
    expect(statusOf(new StreamableHTTPError(404, "x"))).toBe(404);
    expect(statusOf(new McpError(-32001, "Request timed out"))).toBeUndefined();
    expect(statusOf(new HttpError(401, "nope"))).toBe(401);
  });

  it("timeouts say which tool and how long", () => {
    const t = explainError(new McpError(-32001, "Request timed out"), { tool: "omniroute_test_combo", timeoutMs: 90_000, omniroute: true });
    expect(t).toMatch(/omniroute_test_combo/);
    expect(t).toMatch(/90 s/);
  });

  it("401 and 403 advice; 403 management token via HTTP", () => {
    expect(explainError(new StreamableHTTPError(401, "Error POSTing to endpoint: Invalid API key"), { omniroute: true, keyKind: "mcp" })).toMatch(/OZ_MCP_KEY/);
    expect(explainError(new HttpError(401, "bad"), { omniroute: false, keyKind: "proxy" })).toMatch(/OZ_API_KEY/);
    expect(explainError(new StreamableHTTPError(403, "Invalid management token"), { omniroute: true, tool: "omniroute_cache_stats" })).toMatch(/manage/);
  });

  it("network errors point at doctor", () => {
    const e = new TypeError("fetch failed", { cause: Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }) });
    expect(explainError(e, { omniroute: false })).toMatch(/could not reach/);
  });

  it("no OmniRoute hints for generic servers", () => {
    const t = explainError(new StreamableHTTPError(400, 'MCP transport is set to "sse"'), { omniroute: false });
    expect(t).not.toMatch(/OZ_MCP_MODE/);
  });
});

describe("annotateToolResult (scope denials arrive as 200 + isError)", () => {
  it("keeps content and appends a hint", () => {
    const r = annotateToolResult({ content: [{ type: "text", text: "Error: Invalid management token" }], isError: true }, { ...omni, tool: "omniroute_check_quota" });
    expect(r.content).toHaveLength(2);
    expect((r.content as Array<{ text: string }>)[0].text).toBe("Error: Invalid management token");
    expect((r.content as Array<{ text: string }>)[1].text).toMatch(/^oz-omniroute-mcp: .*manage/);
  });
  it("leaves successes and unknown errors alone", () => {
    const ok = { content: [{ type: "text", text: "Invalid management token" }] };
    expect(annotateToolResult(ok, omni)).toBe(ok);
    const other = { content: [{ type: "text", text: "boom" }], isError: true };
    expect(annotateToolResult(other, omni)).toBe(other);
  });
});
