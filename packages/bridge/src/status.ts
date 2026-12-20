/**
 * The `oz_status` bridge tool: a quick connection report the agent can call when tools
 * are missing or calls fail. It is listed in every tool profile, also when the server
 * address is wrong or the MCP connection failed, because then it is the one tool that
 * can say why.
 *
 * Unlike `doctor` it stays fast: one GET {proxy}/models with a short timeout, and the
 * MCP part reports the bridge's own last connect result (cached) instead of probing again,
 * unless the caller asks for a reconnect. It never throws and never prints a key.
 */
import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import { BRIDGE_NAME, DISPLAY_NAME_VERSION, HELP_URL, STATUS_TOOL_NAME, cliCommand, envName } from "./brand.js";
import type { LoadedConfig } from "./config.js";
import { MCP_DISABLED_FIX, MCP_STDIO_FIX } from "./doctor.js";
import { explainError, isTimeout, messageOf, statusOf, truncate } from "./errors.js";
import { listModels, type FetchLike } from "./proxy.js";
import type { UpstreamManager } from "./upstream.js";

/** Timeout of the model-list check, and the longest wait for a connect already under way. */
export const STATUS_TIMEOUT_MS = 5_000;

/** One line that error texts and the server instructions append. */
export const STATUS_HINT = `Call ${STATUS_TOOL_NAME} to see what is wrong with the connection and how to fix it.`;

export const STATUS_TOOL: Tool = {
  name: STATUS_TOOL_NAME,
  description:
    "Connection report for this plugin: version, the server address and the proxy/MCP URLs in use, which keys are set (never their values), " +
    "whether the model list answers, the MCP connection state with the error and the fix, and how many gateway tools are visible. " +
    "Call it when tools seem missing or a call fails. reconnect: true retries the MCP connection now instead of reporting the last result.",
  inputSchema: {
    type: "object",
    properties: { reconnect: { type: "boolean", description: "Retry the MCP connection now (takes up to a few seconds). Default false." } },
  },
  annotations: { title: "Connection status", readOnlyHint: true, destructiveHint: false, openWorldHint: false },
};

export interface StatusDeps {
  loaded: LoadedConfig;
  upstream?: UpstreamManager;
  /** Which upstream tool names the current profile and allow/deny show. */
  isVisible: (name: string) => boolean;
  profile: string;
  fetch?: FetchLike;
  timeoutMs?: number;
}

/** Drop the doctor/help pointers that errors.ts appends: the report ends with both once. */
function lean(text: string): string {
  return text
    .replace(/ ?Run `[^`]* doctor`\.?/g, "")
    .replace(/ ?Help: https?:\/\/\S+/g, "")
    .trim();
}

const NO_ANSWER_FIX = "The server did not answer in time. Check the address, that the server is up, and that no firewall drops the connection.";

/** Fix for a failed MCP connect, from the cached status probe and the explained error. */
export function mcpFix(up: UpstreamManager): string {
  const info = up.status?.info;
  if (info?.enabled === false) return MCP_DISABLED_FIX;
  if (info?.transport === "stdio") return MCP_STDIO_FIX;
  const status = statusOf(up.lastError);
  if (up.lastErrorText && /not answer|timed? ?out/i.test(up.lastErrorText) && !status) {
    return NO_ANSWER_FIX;
  }
  return up.lastErrorText ? lean(up.lastErrorText) : "No details were recorded.";
}

function keyLines(l: LoadedConfig): string[] {
  const c = l.config;
  const mcp = !c.mcpKey ? "not set (MCP tools are off)" : l.sources.mcpKey === "apiKey" ? "same as the API key" : "set (separate key)";
  return [
    `- API key (${envName("API_KEY")}): ${c.apiKey ? "set" : "not set"}`,
    `- MCP key: ${mcp}`,
    `- Management key (${envName("MANAGE_KEY")}): ${c.manageKey ? "set" : "not set (optional)"}`,
  ];
}

async function proxyLines(deps: StatusDeps, timeoutMs: number): Promise<string[]> {
  const e = deps.loaded.endpoints!;
  const t0 = Date.now();
  try {
    const models = await listModels({ proxyUrl: e.proxyUrl, key: deps.loaded.config.apiKey, timeoutMs, fetch: deps.fetch });
    return [`- GET ${e.proxyUrl}/models: OK, ${models.length} models in ${Date.now() - t0} ms`];
  } catch (err) {
    const status = statusOf(err);
    // This check lists models; it runs none, so "pick a faster model" would mislead.
    const why = isTimeout(err) ? NO_ANSWER_FIX : lean(explainError(err, { omniroute: deps.upstream?.omniroute ?? false, keyKind: "proxy", timeoutMs }));
    const lines = [`- GET ${e.proxyUrl}/models: FAILED after ${Date.now() - t0} ms`, `  ${why}`];
    if (status === 404) lines.push(`  The proxy URL looks wrong: it should end in /v1. Fix ${envName("BASE_URL")} or set ${envName("PROXY_URL")}.`);
    return lines;
  }
}

async function mcpLines(deps: StatusDeps, reconnect: boolean, timeoutMs: number): Promise<string[]> {
  const up = deps.upstream;
  const c = deps.loaded.config;
  if (!up) {
    return [
      "- State: off, because no API key or MCP key is set.",
      `- Fix: set the API key (${envName("API_KEY")}) to an OmniRoute key with the mcp:connect scope (it is used for MCP too), or a separate MCP key (${envName("MCP_KEY")}), and restart.`,
    ];
  }
  // A connect already under way (startup) or asked for: wait for it, but not long.
  if (reconnect || (!up.connected && up.lastError === undefined)) {
    await Promise.race([up.connect().catch(() => undefined), new Promise((r) => setTimeout(r, timeoutMs).unref?.())]);
  }
  const tried = up.attempts.length ? up.attempts.map((a) => `${a.url} (${a.ok ? "ok" : truncate(a.error ?? "failed", 160)})`).join("; ") : "none yet";
  const lines = [`- Mode: ${c.mcpMode}; URLs tried: ${tried}`];
  if (up.status?.info) {
    const i = up.status.info;
    lines.push(`- OmniRoute status: MCP ${i.enabled === false ? "disabled" : "enabled"}, transport ${i.transport ?? "?"}`);
  }
  if (up.connected) {
    const visible = up.tools.filter((t) => deps.isVisible(t.name)).length;
    lines.push(`- State: connected to ${up.serverName ?? "server"} ${up.serverVersion ?? ""}`.trimEnd());
    lines.push(`- Gateway tools: ${up.tools.length} listed by the server, ${visible} visible with tool profile "${deps.profile}"${c.toolAllow.length || c.toolDeny.length ? " and the allow/deny lists" : ""}`);
    return lines;
  }
  if (up.lastError === undefined) {
    lines.push(`- State: still connecting after ${Math.round(timeoutMs / 1000)} s. Call ${STATUS_TOOL_NAME} again in a moment.`);
    return lines;
  }
  lines.push(`- State: FAILED. ${truncate(messageOf(up.lastError), 300)}`);
  lines.push(`- Fix: ${mcpFix(up)}`);
  lines.push(`- Gateway tools: none visible until the connection works. The bridge retries in the background; ${STATUS_TOOL_NAME} {"reconnect": true} retries now.`);
  return lines;
}

/** The report text. Never throws. */
export async function statusReport(deps: StatusDeps, args: Record<string, unknown> | undefined): Promise<string> {
  const timeoutMs = deps.timeoutMs ?? STATUS_TIMEOUT_MS;
  const l = deps.loaded;
  const out = [`${DISPLAY_NAME_VERSION} (${BRIDGE_NAME}) status`, "", "Keys (values are never shown):", ...keyLines(l), ""];
  const e = l.endpoints;
  if (!e) {
    out.push(
      "Server address: NOT CONFIGURED",
      `- ${l.endpointError ?? `${envName("BASE_URL")} is empty`}`,
      `- Fix: set the server address in the plugin settings (${envName("BASE_URL")}: IP, IP:port or URL; OmniRoute's default port is 20128), or run \`${cliCommand("setup")}\`, then restart the agent.`,
    );
  } else {
    const mark = (k: string) => (e.overridden.includes(k as never) ? " (set by hand)" : "");
    out.push(
      `Server address: ${e.base}`,
      `- Proxy URL: ${e.proxyUrl}${mark("proxyUrl")}`,
      `- MCP stream URL: ${e.mcpStreamUrl}${mark("mcpStreamUrl")}`,
      `- MCP SSE URL: ${e.mcpSseUrl}${mark("mcpSseUrl")}`,
      "",
      "Proxy (chat and model list):",
    );
    try {
      out.push(...(await proxyLines(deps, timeoutMs)));
    } catch (err) {
      out.push(`- check failed: ${messageOf(err)}`);
    }
    out.push("", "MCP gateway:");
    try {
      out.push(...(await mcpLines(deps, args?.reconnect === true, timeoutMs)));
    } catch (err) {
      out.push(`- check failed: ${messageOf(err)}`);
    }
  }
  out.push("", `Full check: run \`${cliCommand("doctor")}\` in a terminal. Help: ${HELP_URL}`);
  return out.join("\n");
}

export async function callStatusTool(deps: StatusDeps, args: Record<string, unknown> | undefined): Promise<CallToolResult> {
  return { content: [{ type: "text", text: await statusReport(deps, args) }] };
}
