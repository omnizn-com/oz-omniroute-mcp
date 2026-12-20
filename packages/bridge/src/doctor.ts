/**
 * `<bridge> doctor`: check every URL and each key against what it is for.
 * The API key is tested with GET /v1/models, never with chat: OmniRoute's chat
 * route accepts any key when its REQUIRE_API_KEY setting is off, so a chat
 * request proves nothing about the key (and may cost money).
 */
import { NEEDS_MANAGE_KEY, PROFILE_CLASSES, makeToolFilter, lookupTool, type Profile } from "./classify.js";
import { BRAND, BRIDGE_NAME, CHAT_TOOL_NAME, DISPLAY_NAME, HELP_URL, MODELS_TOOL_NAME, cliCommand } from "./brand.js";
import { ENV, type LoadedConfig } from "./config.js";
import { errorBodyText, readTextCapped, type FetchLike } from "./proxy.js";
import { explainText, messageOf, resultText, statusOf, truncate } from "./errors.js";
import { isInsecureRemote } from "./urls.js";
import { UpstreamManager, fetchStatus, statusUrlFor, type Connector } from "./upstream.js";
import { maskKey, redact, registerSecret } from "./log.js";
import { VERSION } from "./version.js";

export type CheckStatus = "ok" | "warn" | "fail" | "skip" | "info";

export interface Check {
  status: CheckStatus;
  name: string;
  detail: string;
  fix?: string;
}

export interface DoctorReport {
  ok: boolean;
  version: string;
  checks: Check[];
  endpoints?: { base: string; proxyUrl: string; mcpStreamUrl: string; mcpSseUrl: string; overridden: string[] };
  mcp?: { url?: string; transport?: string; serverName?: string; serverVersion?: string; protocolVersion?: string; omniroute: boolean; tools: number; byProfile: Record<string, number>; visible: number };
}

export interface DoctorDeps {
  fetch?: FetchLike;
  connector?: Connector;
  timeoutMs?: number;
}

const BAD_KEY = `${BRIDGE_NAME}-doctor-invalid-key`;
const KEYS_URL = `${BRAND.docsUrl}/API-KEYS.md`;

/** Exact steps for the two server-side MCP settings that block remote agents. */
export const MCP_DISABLED_FIX =
  "Turn on OmniRoute's MCP server with the streamable-http transport: in the OmniRoute dashboard open Endpoints and enable MCP, " +
  "or run `omniroute mcp enable --transport streamable-http` on the server.";
export const MCP_STDIO_FIX =
  "OmniRoute's MCP transport is stdio, which only local programs can use. Switch it to streamable-http in the OmniRoute settings, " +
  "or run `omniroute mcp enable --transport streamable-http` on the server.";

/** Read tool used to check the management key: cheap, changes nothing, prints nothing of its result. */
export const MANAGE_CHECK_TOOLS = ["omniroute_cache_stats", ...NEEDS_MANAGE_KEY];

export async function runDoctor(loaded: LoadedConfig, deps: DoctorDeps = {}): Promise<DoctorReport> {
  const f = deps.fetch ?? fetch;
  const timeoutMs = deps.timeoutMs ?? 15_000;
  const c = loaded.config;
  registerSecret(c.apiKey);
  registerSecret(c.mcpKey);
  registerSecret(c.manageKey);
  const checks: Check[] = [];
  const report: DoctorReport = { ok: true, version: VERSION, checks };

  const fromEnv = (Object.keys(ENV) as Array<keyof typeof ENV>).filter((k) => loaded.sources[k] === "env").map((k) => ENV[k]);
  const fromFile = (Object.keys(ENV) as Array<keyof typeof ENV>).filter((k) => loaded.sources[k] === "file");
  checks.push({
    status: "info",
    name: "config",
    detail:
      `file ${loaded.configPath} (${loaded.configFileFound ? "found" : "not found"})` +
      (fromEnv.length ? `; from env: ${fromEnv.join(", ")}` : "") +
      (fromFile.length ? `; from file: ${fromFile.join(", ")}` : "") +
      `; profile ${c.toolProfile}; timeout ${c.timeoutMs} ms`,
  });
  for (const w of loaded.warnings) checks.push({ status: "warn", name: "config", detail: w });
  checks.push({
    status: "info",
    name: "keys",
    detail:
      `API key ${maskKey(c.apiKey)}; MCP key ${c.mcpKey ? (loaded.sources.mcpKey === "apiKey" ? "same as the API key" : `${maskKey(c.mcpKey)}, separate`) : "(not set)"}; ` +
      `management key ${c.manageKey ? "set" : "not set"}`,
  });

  const e = loaded.endpoints;
  if (!e) {
    checks.push({ status: "fail", name: "endpoints", detail: loaded.endpointError ?? "no address", fix: `Set ${ENV.baseUrl} (IP, IP:port or URL) or run \`${cliCommand("setup")}\`.` });
    return finish(report);
  }
  report.endpoints = { base: e.base, proxyUrl: e.proxyUrl, mcpStreamUrl: e.mcpStreamUrl, mcpSseUrl: e.mcpSseUrl, overridden: e.overridden };
  const mark = (k: string) => (e.overridden.includes(k as never) ? " (edited)" : "");
  checks.push({
    status: "ok",
    name: "endpoints",
    detail: `base ${e.base}; proxy ${e.proxyUrl}${mark("proxyUrl")}; mcp stream ${e.mcpStreamUrl}${mark("mcpStreamUrl")}; mcp sse ${e.mcpSseUrl}${mark("mcpSseUrl")}; mode ${c.mcpMode}`,
  });
  const insecure = [...new Set([e.proxyUrl, e.mcpStreamUrl, e.mcpSseUrl].filter(isInsecureRemote).map((u) => new URL(u).host))];
  if (insecure.length) {
    checks.push({
      status: "warn",
      name: "encryption",
      detail: `plain http to ${insecure.join(", ")}: keys and tool output travel unencrypted`,
      fix: "Fine on a trusted LAN. Elsewhere, put HTTPS in front of the server (for example Caddy or nginx) or use a VPN such as Tailscale or WireGuard.",
    });
  }

  // API key: GET /models with the key, then with a bogus key to see whether keys are enforced.
  if (!c.apiKey) {
    checks.push({
      status: "warn",
      name: "api key",
      detail: `${ENV.apiKey} (API key) not set; proxy calls go without a key`,
      fix: `Create a key in the OmniRoute dashboard under API Keys, with the mcp:connect scope and read scopes (not a manage key). Set it as the API key (${ENV.apiKey}). Guide: ${KEYS_URL}`,
    });
  }
  let proxyRefused: Check | undefined;
  const models = await getModels(f, e.proxyUrl, c.apiKey, timeoutMs);
  if (models.status === 200) {
    checks.push({ status: "ok", name: "proxy", detail: `GET /models: ${models.count} models in ${models.ms} ms${c.apiKey ? ` with key ${maskKey(c.apiKey)}` : " without a key"}` });
    if (c.apiKey) {
      const bad = await getModels(f, e.proxyUrl, BAD_KEY, timeoutMs);
      if (bad.status === 200) {
        checks.push({
          status: "warn",
          name: "proxy auth",
          detail: "the server also accepted an invalid key, so this check cannot confirm your key (OmniRoute: REQUIRE_API_KEY is off; wrong keys fall back to anonymous)",
          fix: "To make keys count, turn on OmniRoute's REQUIRE_API_KEY setting.",
        });
      } else if (bad.status === 401 || bad.status === 403) {
        checks.push({
          status: "ok",
          name: "proxy auth",
          detail: "the model list (/models) rejects invalid keys and accepted yours. This covers the model list only: OmniRoute may still accept any key for chat unless REQUIRE_API_KEY is on",
        });
      }
    }
  } else if (models.status === 401 || models.status === 403) {
    // OmniRoute answers 401 on /v1/models for some valid keys that may chat but not list models.
    // The MCP check below can prove the key is valid; until then, name both causes.
    proxyRefused = {
      status: "fail",
      name: "proxy",
      detail: `GET /models: HTTP ${models.status} ${models.error ?? ""}`.trim(),
      fix:
        `The server refused the API key (${ENV.apiKey}) for the model list. Either the key is wrong or inactive (check it in the OmniRoute dashboard under API Keys), ` +
        "or it is valid but not allowed to list models (allow the read:models scope or the /v1/models endpoint for it).",
    };
    checks.push(proxyRefused);
  } else {
    checks.push({
      status: "fail",
      name: "proxy",
      detail: `GET ${e.proxyUrl}/models: ${models.status ? `HTTP ${models.status} ` : ""}${models.error ?? ""}`.trim(),
      fix:
        models.status === 404
          ? `The proxy URL looks wrong. It should end in /v1 (set ${ENV.proxyUrl} or fix ${ENV.baseUrl}).`
          : "Check the address and port (OmniRoute's default port is 20128), that the server is running, and that no firewall blocks it.",
    });
  }

  // MCP (the API key doubles as the MCP key unless a separate one is set)
  const mcpFromProxy = loaded.sources.mcpKey === "apiKey";
  if (!c.mcpKey) {
    checks.push({
      status: "warn",
      name: "mcp",
      detail: `no API key or MCP key: MCP tools are off; only ${CHAT_TOOL_NAME} and ${MODELS_TOOL_NAME} are served`,
      fix: `Set the API key (${ENV.apiKey}) to a key with the mcp:connect scope plus the read scopes you want; it is used for MCP too.`,
    });
    return finish(report);
  }
  const statusUrl = statusUrlFor(e.mcpStreamUrl, e.base);
  const st = await fetchStatus(statusUrl, c.mcpKey, timeoutMs, f);
  if (st.info) {
    const i = st.info;
    checks.push({
      status: i.enabled === false ? "fail" : "ok",
      name: "mcp status",
      detail: `OmniRoute MCP ${i.enabled === false ? "disabled" : "enabled"}, transport ${i.transport ?? "?"}${i.scopesEnforced !== undefined ? `, scopes enforced: ${i.scopesEnforced}` : ""} (${st.ms} ms)`,
      fix: i.enabled === false ? MCP_DISABLED_FIX : i.transport === "stdio" ? MCP_STDIO_FIX : undefined,
    });
  } else if (st.httpStatus === 401 || st.httpStatus === 403) {
    checks.push({
      status: mcpFromProxy ? "warn" : "fail",
      name: "mcp status",
      detail: `HTTP ${st.httpStatus}: ${truncate(errorBodyText(st.error ?? ""), 200)}`,
      fix: explainText(st.error ?? "", { omniroute: true }) ?? "Check that the key used for MCP has the mcp:connect scope.",
    });
  } else {
    checks.push({ status: "info", name: "mcp status", detail: `no OmniRoute status at ${statusUrl} (${st.httpStatus ? `HTTP ${st.httpStatus}` : st.error ?? "no answer"}); will try the MCP URLs directly` });
  }

  const up = new UpstreamManager({
    streamUrl: e.mcpStreamUrl,
    sseUrl: e.mcpSseUrl,
    base: e.base,
    mode: c.mcpMode,
    key: c.mcpKey,
    timeoutMs: c.timeoutMs,
    maxResponseBytes: c.maxResponseBytes,
    connectTimeoutMs: timeoutMs * 2,
    connector: deps.connector,
    probe: async () => st,
    refreshDelaysMs: [],
    retryDelaysMs: [],
  });
  const t0 = Date.now();
  try {
    await up.connect();
    const s = up.session!;
    const transport = /\/sse$/i.test(s.url) ? "sse path" : "stream path";
    const byProfile: Record<string, number> = {};
    for (const p of Object.keys(PROFILE_CLASSES) as Profile[]) {
      if (p === "none") continue;
      const fil = makeToolFilter({ profile: p, allow: [], deny: [] });
      byProfile[p] = up.tools.filter((t) => fil(t.name)).length;
    }
    const visibleFilter = makeToolFilter({ profile: c.toolProfile, allow: c.toolAllow, deny: c.toolDeny });
    const visible = up.tools.filter((t) => visibleFilter(t.name)).length;
    report.mcp = { url: s.url, transport, serverName: s.serverName, serverVersion: s.serverVersion, protocolVersion: s.protocolVersion, omniroute: up.omniroute, tools: up.tools.length, byProfile, visible };
    const switched = up.attempts.filter((a) => !a.ok).map((a) => `${a.url} failed (${truncate(a.error ?? "", 80)})`);
    checks.push({
      status: "ok",
      name: "mcp connect",
      detail: `${s.serverName ?? "server"} ${s.serverVersion ?? ""} via ${s.url} (${transport}), protocol ${s.protocolVersion ?? "?"}, ${Date.now() - t0} ms${switched.length ? `; before that: ${switched.join("; ")}` : ""}`,
    });
    checks.push({
      status: up.tools.length ? "ok" : "warn",
      name: "mcp tools",
      detail: `${up.tools.length} upstream tools; by profile: ${Object.entries(byProfile).map(([p, n]) => `${p} ${n}`).join(", ")}; visible now (${c.toolProfile}${c.toolAllow.length || c.toolDeny.length ? " + globs" : ""}): ${visible}`,
      fix: up.tools.length ? undefined : "The server listed no tools. Check the key's scopes and the server's MCP tool allow/deny settings.",
    });
    const unknown = up.tools.filter((t) => !lookupTool(t.name).known).map((t) => t.name);
    if (unknown.length) {
      checks.push({ status: "info", name: "unclassified", detail: `${unknown.length} tools unknown to the bridge are treated as write: ${unknown.slice(0, 10).join(", ")}${unknown.length > 10 ? ", …" : ""}` });
    }
    if (proxyRefused && mcpFromProxy) {
      // MCP accepted the same key, so the key is valid: only the model list is off for it.
      proxyRefused.status = "warn";
      proxyRefused.fix =
        `The API key is valid (MCP accepted it) but may not list models, so ${MODELS_TOOL_NAME} will fail. Chat still works. ` +
        "To allow the model list, add the read:models scope or the /v1/models endpoint to the key in the OmniRoute dashboard.";
    }
    const manage = up.tools.filter((t) => NEEDS_MANAGE_KEY.has(t.name)).map((t) => t.name);
    const probe = up.omniroute ? await probeManageScope(up, manage) : undefined;
    if (probe?.accepted) {
      checks.push({
        status: "warn",
        name: "key scope",
        detail: `the ${mcpFromProxy ? "API key" : "MCP key"} has management rights: OmniRoute ran the management-only tool ${probe.tool} with it. An agent that holds this key can change the server`,
        fix: `Create a limited key (mcp:connect and read scopes, no manage scope) for the agent and use it as the ${mcpFromProxy ? "API key" : "MCP key"}. Guide: ${KEYS_URL}`,
      });
    } else if (manage.length && up.omniroute && !c.manageKey) {
      checks.push({
        status: "info",
        name: "manage-only",
        detail: `these read tools need the optional management key and fail without it (expected): ${manage.join(", ")}. omniroute_get_health works, but its resilience and rate-limit details need that key too`,
      });
    }
    if (c.manageKey) checks.push(await checkManageKey(loaded, up.tools.map((t) => t.name), st, deps, timeoutMs));
  } catch {
    const authFail = up.attempts.length > 0 && [401, 403].includes(statusOf(up.lastError) ?? 0);
    checks.push({
      status: mcpFromProxy && authFail ? "warn" : "fail",
      name: "mcp connect",
      detail: (mcpFromProxy && authFail ? "the API key is not accepted for MCP, so MCP tools are off; " : "") + (up.attempts.map((a) => `${a.url}: ${truncate(a.error ?? "", 160)}`).join("; ") || "no attempt"),
      fix:
        mcpFromProxy && authFail
          ? "Add the mcp:connect scope (plus read scopes) to the API key, or set a separate MCP key. Chat and model lists still work."
          : up.lastErrorText?.replaceAll(` Run \`${cliCommand("doctor")}\`.`, "").replaceAll(` and run \`${cliCommand("doctor")}\`.`, "."),
    });
  } finally {
    await up.close().catch(() => undefined);
  }
  return finish(report);
}

/**
 * The management key, when set: one harmless management read (a manage-only read tool, through
 * its own MCP session). Only the outcome is reported; the key and the tool's result are not shown.
 */
async function checkManageKey(loaded: LoadedConfig, listed: string[], st: Awaited<ReturnType<typeof fetchStatus>>, deps: DoctorDeps, timeoutMs: number): Promise<Check> {
  const c = loaded.config;
  const e = loaded.endpoints!;
  const tool = MANAGE_CHECK_TOOLS.find((t) => listed.includes(t));
  if (!tool) {
    return { status: "info", name: "manage key", detail: "set, but this server lists none of the management-only read tools, so the bridge does not use it" };
  }
  const up = new UpstreamManager({
    streamUrl: e.mcpStreamUrl,
    sseUrl: e.mcpSseUrl,
    base: e.base,
    mode: c.mcpMode,
    key: c.manageKey,
    keyKind: "manage",
    timeoutMs: Math.min(c.timeoutMs, timeoutMs * 2),
    maxResponseBytes: c.maxResponseBytes,
    connectTimeoutMs: timeoutMs * 2,
    connector: deps.connector,
    probe: async () => st,
    refreshDelaysMs: [],
    retryDelaysMs: [],
  });
  const fix = `Check the management key (${ENV.manageKey}): it needs the "manage" scope. Leave it blank if you do not need ${[...NEEDS_MANAGE_KEY].join(", ")} or the details in omniroute_get_health.`;
  try {
    const r = await up.callTool(tool, {});
    if (r.isError) {
      const text = resultText(r);
      return { status: "fail", name: "manage key", detail: `set; ${tool} with it failed: ${truncate(text, 160)}`, fix };
    }
    return { status: "ok", name: "manage key", detail: `set; accepted for management reads (${tool} answered)` };
  } catch (err) {
    return { status: "fail", name: "manage key", detail: `set; ${tool} with it failed: ${truncate(messageOf(err), 200)}`, fix };
  } finally {
    await up.close().catch(() => undefined);
  }
}

/**
 * Whether the key of an open MCP session has management rights: call one cheap, read-only
 * management tool with it. Only the outcome is used; the tool's result is never shown.
 */
async function probeManageScope(up: UpstreamManager, listed: string[]): Promise<{ tool: string; accepted: boolean } | undefined> {
  const tool = MANAGE_CHECK_TOOLS.find((t) => listed.includes(t));
  if (!tool) return undefined;
  try {
    const r = await up.callTool(tool, {});
    return { tool, accepted: !r.isError };
  } catch {
    return { tool, accepted: false };
  }
}

function finish(r: DoctorReport): DoctorReport {
  r.ok = !r.checks.some((c) => c.status === "fail");
  return r;
}

async function getModels(f: FetchLike, proxyUrl: string, key: string | undefined, timeoutMs: number): Promise<{ status?: number; count?: number; error?: string; ms: number }> {
  const t0 = Date.now();
  try {
    const res = await f(`${proxyUrl}/models`, { headers: { Accept: "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) }, signal: AbortSignal.timeout(timeoutMs) });
    const text = await readTextCapped(res);
    if (!res.ok) return { status: res.status, error: truncate(errorBodyText(text), 200), ms: Date.now() - t0 };
    try {
      const j = JSON.parse(text) as { data?: unknown[] };
      return { status: res.status, count: Array.isArray(j.data) ? j.data.length : 0, ms: Date.now() - t0 };
    } catch {
      return { status: 502, error: "response is not JSON (is this an OpenAI-compatible /v1 URL?)", ms: Date.now() - t0 };
    }
  } catch (err) {
    return { error: messageOf(err), ms: Date.now() - t0 };
  }
}

const ICON: Record<CheckStatus, string> = { ok: "OK  ", warn: "WARN", fail: "FAIL", skip: "SKIP", info: "INFO" };

export function formatReport(r: DoctorReport): string {
  const w = Math.max(...r.checks.map((c) => c.name.length), 5);
  const lines = [`${DISPLAY_NAME} v${r.version} (${BRIDGE_NAME}) doctor`, ""];
  for (const c of r.checks) lines.push(`${ICON[c.status]}  ${c.name.padEnd(w)}  ${c.detail}`);
  const fixes = r.checks.filter((c) => c.fix && c.status !== "ok" && c.status !== "info");
  if (fixes.length) {
    lines.push("", "What to do:");
    for (const c of fixes) lines.push(`  - ${c.name}: ${c.fix}`);
  }
  lines.push("", r.ok ? "Result: OK" : `Result: problems found. More help: ${HELP_URL}`);
  return redact(lines.join("\n"));
}

/** JSON form of the report, with the same redaction as the text form (error bodies can echo keys). */
export function formatReportJson(r: DoctorReport): string {
  return redact(JSON.stringify(r, null, 2));
}
