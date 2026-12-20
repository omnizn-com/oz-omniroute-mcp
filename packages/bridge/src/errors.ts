/**
 * Turn upstream failures into text an agent (and its user) can act on.
 * Error shapes and texts come from OmniRoute's source (version 3.8.55).
 * OmniRoute-specific hints are only given when the server is known to be OmniRoute.
 */
import { NEEDS_MANAGE_KEY, lookupTool } from "./classify.js";
import { BRIDGE_NAME, HELP_URL, cliCommand, envName } from "./brand.js";

/** An HTTP failure with status and body text, raised by the bridge's own fetches. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: string,
    readonly url?: string,
  ) {
    super(`HTTP ${status}${body ? `: ${truncate(body, 400)}` : ""}`);
    this.name = "HttpError";
  }
}

/** OmniRoute's text when the provider behind a model refused the call (HTTP 400, "Provider returned error"). */
export const providerRejected = (a: { status?: number; detail?: string }): boolean => a.status !== undefined && a.status !== 401 && a.status !== 403 && /provider returned error/i.test(a.detail ?? "");
export const PROVIDER_REJECTED_FIX = "The provider behind this model rejected the call. The plugin and the server are fine. Try another model, or set a Default model in the plugin settings.";

export function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n)}…` : s;
}

/** Best-effort HTTP status of any error (SDK StreamableHTTPError has `code`). */
export function statusOf(err: unknown): number | undefined {
  if (err instanceof HttpError) return err.status;
  const e = err as { code?: unknown; status?: unknown; name?: string } | undefined;
  if (!e) return undefined;
  if (typeof e.status === "number") return e.status;
  // StreamableHTTPError.code is the HTTP status; McpError.code is a JSON-RPC code (negative).
  if (e.name !== "McpError" && typeof e.code === "number" && e.code >= 100 && e.code < 600) return e.code;
  const m = /\bHTTP (\d{3})\b/.exec(messageOf(err));
  return m ? Number(m[1]) : undefined;
}

export function messageOf(err: unknown): string {
  if (err instanceof Error) {
    const cause = (err as { cause?: unknown }).cause;
    if (!(cause instanceof Error)) return err.message;
    // Keep the cause's own text: for a failed connection it names the address that was tried.
    const code = (cause as { code?: string }).code;
    const detail = !code ? cause.message : cause.message.includes(code) ? cause.message : [code, cause.message].filter(Boolean).join(": ");
    return `${err.message} (${detail})`;
  }
  return String(err);
}

/** The TCP connection itself timed out: the server is unreachable, not slow. */
function isConnectTimeout(err: unknown): boolean {
  return /UND_ERR_CONNECT_TIMEOUT|ETIMEDOUT|Connect Timeout Error/i.test(messageOf(err));
}

export function isTimeout(err: unknown): boolean {
  const e = err as { code?: unknown; name?: string } | undefined;
  if (!e || isConnectTimeout(err)) return false;
  if (e.name === "TimeoutError" || e.name === "AbortError") return true;
  if (e.code === -32001) return true; // SDK ErrorCode.RequestTimeout
  return /timed? ?out/i.test(messageOf(err));
}

export function isNetworkError(err: unknown): boolean {
  return isConnectTimeout(err) || /ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ENETUNREACH|ECONNRESET|EAI_AGAIN|fetch failed|socket hang up/i.test(messageOf(err));
}

/** Name of the active transport in OmniRoute's 400 answer: `MCP transport is set to "sse", not "streamable-http"` gives "sse". */
export function parseTransportMismatch(text: string): string | undefined {
  const m = /transport is set to \\?"([\w-]+)\\?"/i.exec(text);
  return m?.[1];
}

export function scopesFor(tool: string | undefined): string[] {
  return tool ? lookupTool(tool).scopes : [];
}

const MANAGE_HINT = (tool: string | undefined, ctx: ExplainContext) => {
  const what = tool ? `"${tool}"` : "This tool";
  if (ctx.keyKind === "manage") {
    return (
      `${what} was sent with the management key, and the server did not accept it as a management key. ` +
      `Check ${envName("MANAGE_KEY")} (the plugin's "Management key (optional)" setting): it must be a key with the "manage" scope. ` +
      `Leave it blank if you do not need these tools: ${[...NEEDS_MANAGE_KEY].join(", ")}, or the details in omniroute_get_health.`
    );
  }
  // No tool: the MCP connection itself was refused, so the key is wrong or lacks mcp:connect.
  if (!tool) {
    return (
      `The server did not accept the key for MCP. Check the API key in the plugin settings (${envName("API_KEY")}), or the separate MCP key (${envName("MCP_KEY")}) if one is set: ` +
      `it must be copied in full, active, and have the mcp:connect scope plus read scopes (OmniRoute dashboard, API Keys). ` +
      `Then restart and run \`${cliCommand("doctor")}\`. Help: ${HELP_URL}`
    );
  }
  return (
    `${what} calls an OmniRoute management route, so it only works with a key that has the "manage" scope. ` +
    `Your API/MCP key is fine for the other tools; this is a known server limitation, not a broken key. ` +
    `To use it, the user can set the optional "Management key" in the plugin settings (${envName("MANAGE_KEY")}); the bridge then uses it for these read tools only, never for write tools. ` +
    `Otherwise read the same data in the OmniRoute dashboard, or skip this tool. ` +
    `Tools affected: ${[...NEEDS_MANAGE_KEY].join(", ")}.`
  );
};

export interface ExplainContext {
  tool?: string;
  timeoutMs?: number;
  /** True when serverInfo.name is "omniroute" or /api/mcp/status answered. */
  omniroute: boolean;
  /** Which key was used: shapes the 401/403 advice. */
  keyKind?: "mcp" | "proxy" | "manage";
}

/**
 * Explain a text that came back from the server (an HTTP body, an error message
 * or an isError tool result). Returns undefined when nothing specific applies.
 */
export function explainText(text: string, ctx: ExplainContext): string | undefined {
  if (/Invalid management token/i.test(text)) return MANAGE_HINT(ctx.tool, ctx);
  if (/insufficient (mcp )?scopes?|missing (required )?scopes?|requires? scopes?|lacks? .*scope/i.test(text) && !/mcp:connect/i.test(text)) {
    const scopes = scopesFor(ctx.tool);
    return (
      `The MCP key lacks the scope this tool needs${scopes.length ? `: ${scopes.join(", ")}` : ""}. ` +
      (ctx.omniroute ? "Add the scope to the key in the OmniRoute dashboard (API Keys, edit the key, scopes), then retry. " : "Grant the scope on the server, then retry. ") +
      "Keep agent keys limited: only add write/execute scopes you intend the agent to use."
    );
  }
  if (/mcp:connect/i.test(text) && /lacks|scope/i.test(text)) {
    return "The key used for MCP lacks the 'mcp:connect' scope. The API key is used for MCP unless a separate MCP key is set. In the OmniRoute dashboard open API Keys, edit the key, and enable 'mcp:connect' plus the read scopes you want.";
  }
  if (/LOCAL_ONLY/.test(text)) {
    return (
      "OmniRoute accepts /api/mcp/* only from the server machine itself (LOCAL_ONLY). To allow agents on other machines, turn on the OmniRoute setting " +
      "that lets keys with the mcp:connect or manage scope bypass local-only routes (localOnlyManageScopeBypassEnabled), then retry. " +
      "Or run the agent on the server machine."
    );
  }
  if (/INVALID_ORIGIN/.test(text)) {
    return (
      "OmniRoute rejected the request's Origin header (INVALID_ORIGIN). The bridge sends none, so a reverse proxy in between adds one. " +
      "Remove the Origin header in the proxy, or set OMNIROUTE_PUBLIC_BASE_URL on the OmniRoute server to the address the agent uses."
    );
  }
  if (/MCP server is disabled/i.test(text)) {
    return (
      "The MCP server is turned off in OmniRoute. In the OmniRoute dashboard open Endpoints and enable MCP with the streamable-http transport, " +
      "or run `omniroute mcp enable --transport streamable-http` on the server. Then retry."
    );
  }
  const t = parseTransportMismatch(text);
  if (t) {
    return `The server's MCP transport is "${t}". Set ${envName("MCP_MODE")}=auto (default) so the bridge picks the right URL, or set ${envName("MCP_MODE")}=${t === "sse" ? "sse" : "stream"}.`;
  }
  return undefined;
}

/** Explain any thrown error. Always returns text. */
export function explainError(err: unknown, ctx: ExplainContext): string {
  const msg = messageOf(err);
  const what = ctx.tool ? `Tool "${ctx.tool}"` : "The request";
  if (isTimeout(err)) {
    const secs = ctx.timeoutMs ? Math.round(ctx.timeoutMs / 1000) : undefined;
    return (
      `${what} did not answer${secs ? ` within ${secs} s` : ""}. ` +
      (ctx.omniroute ? "OmniRoute's own upstream timeout is 60 s, so slow providers or combos may still be working. " : "") +
      `Retry, pick a faster model/combo, or raise ${envName("TIMEOUT_MS")}.`
    );
  }
  if (isNetworkError(err)) {
    return `${what} could not reach the server (${truncate(msg, 200)}). Check the address and port in the "Server address" setting (OmniRoute's default port is 20128), that the server is running, and firewalls. Run \`${cliCommand("doctor")}\`. Help: ${HELP_URL}`;
  }
  const specific = ctx.omniroute || /Invalid management token|LOCAL_ONLY|INVALID_ORIGIN/.test(msg) ? explainText(msg, ctx) : undefined;
  const status = statusOf(err);
  const base = `${what} failed${status ? ` (HTTP ${status})` : ""}: ${truncate(msg, 400)}`;
  if (specific) return `${base}\n${specific}`;
  if (status === 401) {
    const env =
      ctx.keyKind === "proxy"
        ? envName("API_KEY")
        : ctx.keyKind === "manage"
          ? envName("MANAGE_KEY")
          : `${envName("MCP_KEY")} (or ${envName("API_KEY")}, which is used for MCP when no separate MCP key is set)`;
    return `${base}\nThe server did not accept the key. Check ${env} (no quotes or spaces), that the key is active, and run \`${cliCommand("doctor")}\`. Help: ${HELP_URL}`;
  }
  if (status === 403) {
    const scopes = scopesFor(ctx.tool);
    return `${base}\nThe key was recognised but is not allowed to do this. Check the key's scopes on the server${scopes.length ? ` (this tool needs: ${scopes.join(", ")})` : ""}. Help: ${HELP_URL}`;
  }
  return base;
}

interface ContentItem {
  type: string;
  text?: string;
}

/** Text of all text items in a tool result. */
export function resultText(result: { content?: unknown }): string {
  const content = Array.isArray(result.content) ? (result.content as ContentItem[]) : [];
  return content
    .filter((c) => c && c.type === "text" && typeof c.text === "string")
    .map((c) => c.text)
    .join("\n");
}

/**
 * Scope denials and management-token failures arrive as a normal result with
 * isError:true (OmniRoute 3.8.55 does this). Keep the original content and append a hint.
 */
export function annotateToolResult<T extends { content?: unknown; isError?: boolean }>(result: T, ctx: ExplainContext): T {
  if (!result.isError) return result;
  const hint = explainText(resultText(result), ctx);
  if (!hint) return result;
  const content = Array.isArray(result.content) ? [...(result.content as unknown[])] : [];
  content.push({ type: "text", text: `${BRIDGE_NAME}: ${hint}` });
  return { ...result, content };
}
