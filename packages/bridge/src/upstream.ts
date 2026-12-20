/**
 * MCP client to the remote server (OmniRoute or any Streamable HTTP MCP server).
 *
 * OmniRoute facts this relies on (checked against OmniRoute 3.8.55):
 *  - Both /api/mcp/stream and /api/mcp/sse speak Streamable HTTP; only one is
 *    active, chosen by the server's `mcpTransport` setting. The inactive one
 *    answers 400 `MCP transport is set to "x", not "y"`.
 *  - GET /api/mcp/status accepts an mcp:connect key and reports `transport`.
 *  - An unknown or reaped session (idle 5 min) answers 404 "Unknown
 *    Mcp-Session-Id"; in "sse" mode any other client's initialize resets the
 *    shared session. Either way: re-initialize and replay the call once.
 *  - A non-local Origin header is rejected (INVALID_ORIGIN). Node's fetch sends
 *    no Origin, and the bridge never adds one.
 *  - skill_* tools can appear after connect, so the tool list is refreshed on
 *    list_changed, after every re-initialize, and on a timer for the first minutes.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  CallToolResultSchema,
  ToolListChangedNotificationSchema,
  type CallToolResult,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { DEFAULT_MAX_RESPONSE_BYTES, type McpMode } from "./config.js";
import { cappedFetch, formatBytes, type FetchFn } from "./capfetch.js";
import { classify } from "./classify.js";
import { explainError, messageOf, parseTransportMismatch, statusOf } from "./errors.js";
import { log } from "./log.js";
import { VERSION } from "./version.js";
import { readTextCapped, type FetchLike } from "./proxy.js";
import { BRIDGE_NAME, envName } from "./brand.js";

export interface CallOptions {
  timeoutMs: number;
  signal?: AbortSignal;
}

/** One initialized MCP session. */
export interface UpstreamSession {
  readonly url: string;
  readonly serverName?: string;
  readonly serverVersion?: string;
  readonly protocolVersion?: string;
  readonly instructions?: string;
  listTools(timeoutMs: number): Promise<Tool[]>;
  callTool(name: string, args: Record<string, unknown> | undefined, opts: CallOptions): Promise<CallToolResult>;
  close(): Promise<void>;
}

export interface ConnectHooks {
  onToolListChanged(): void;
  onClose(): void;
}

export type Connector = (url: string, key: string | undefined, hooks: ConnectHooks, timeoutMs: number) => Promise<UpstreamSession>;

/** Real connector: SDK Client over StreamableHTTPClientTransport, with the default response cap. */
export const sdkConnector: Connector = (url, key, hooks, timeoutMs) => makeSdkConnector()(url, key, hooks, timeoutMs);

export interface SdkConnectorOptions {
  /** Largest single response body / SSE message read from the server Default 8 MiB. */
  maxResponseBytes?: number;
  /** Underlying fetch (tests). */
  fetch?: FetchFn;
}

export function makeSdkConnector(o: SdkConnectorOptions = {}): Connector {
  const maxBytes = o.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
  return (url, key, hooks, timeoutMs) => connectSdk(url, key, hooks, timeoutMs, maxBytes, o.fetch);
}

async function connectSdk(url: string, key: string | undefined, hooks: ConnectHooks, timeoutMs: number, maxBytes: number, baseFetch?: FetchFn): Promise<UpstreamSession> {
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    // Size cap per response / per SSE message; the SDK has none.
    fetch: cappedFetch(maxBytes, baseFetch ?? fetch, (i) => log.warn(`dropped an upstream ${i.kind === "json" ? "response" : "SSE message"} over ${formatBytes(i.limit)} (${i.method}); ${envName("MAX_RESPONSE_BYTES")} sets the limit`)),
    // Only Authorization. No Origin header: OmniRoute rejects non-local origins.
    requestInit: { headers: key ? { Authorization: `Bearer ${key}` } : {} },
    reconnectionOptions: { initialReconnectionDelay: 1000, maxReconnectionDelay: 30000, reconnectionDelayGrowFactor: 1.5, maxRetries: 2 },
  });
  const client = new Client({ name: BRIDGE_NAME, version: VERSION }, { capabilities: {} });
  client.setNotificationHandler(ToolListChangedNotificationSchema, () => hooks.onToolListChanged());
  client.onclose = () => hooks.onClose();
  client.onerror = (e) => log.debug(`upstream transport: ${e.message}`);
  try {
    await client.connect(transport, { timeout: timeoutMs });
  } catch (err) {
    await transport.close().catch(() => undefined);
    throw err;
  }
  const info = client.getServerVersion();
  return {
    url,
    serverName: info?.name,
    serverVersion: info?.version,
    protocolVersion: transport.protocolVersion,
    instructions: client.getInstructions(),
    async listTools(t) {
      const tools: Tool[] = [];
      let cursor: string | undefined;
      // Page through; OmniRoute returns everything at once, other servers may page.
      for (let i = 0; i < 50; i++) {
        const r = await client.listTools(cursor ? { cursor } : undefined, { timeout: t });
        tools.push(...r.tools);
        cursor = r.nextCursor;
        if (!cursor) break;
      }
      return tools;
    },
    async callTool(name, args, opts) {
      // client.request instead of client.callTool: callTool validates structuredContent
      // against outputSchema, and a bridge should pass results through untouched.
      const r = await client.request({ method: "tools/call", params: { name, arguments: args ?? {} } }, CallToolResultSchema, {
        timeout: opts.timeoutMs,
        resetTimeoutOnProgress: true,
        signal: opts.signal,
      });
      return r as CallToolResult;
    },
    async close() {
      await transport.terminateSession().catch(() => undefined); // DELETE, frees the server session
      await client.close().catch(() => undefined);
    },
  };
}

export interface StatusInfo {
  status?: string;
  enabled?: boolean;
  /** Configured transport: "streamable-http" | "sse" | "stdio". */
  transport?: string;
  scopesEnforced?: boolean;
}

export interface StatusResult {
  httpStatus?: number;
  info?: StatusInfo;
  error?: string;
  ms: number;
}

/** /api/mcp/status next to the MCP URL, else under the base. */
export function statusUrlFor(streamUrl: string, base: string): string {
  const m = /^(.*)\/api\/mcp\/(stream|sse)$/i.exec(streamUrl);
  return m ? `${m[1]}/api/mcp/status` : `${base}/api/mcp/status`;
}

export async function fetchStatus(url: string, key: string | undefined, timeoutMs: number, f: FetchLike = fetch): Promise<StatusResult> {
  const t0 = Date.now();
  try {
    const res = await f(url, {
      headers: { Accept: "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await readTextCapped(res, 1_048_576);
    if (!res.ok) return { httpStatus: res.status, error: text.slice(0, 400), ms: Date.now() - t0 };
    try {
      const j = JSON.parse(text) as Record<string, unknown>;
      if (typeof j.transport !== "string" && typeof j.enabled !== "boolean") {
        return { httpStatus: res.status, error: "not an OmniRoute status body", ms: Date.now() - t0 };
      }
      return {
        httpStatus: res.status,
        info: {
          status: typeof j.status === "string" ? j.status : undefined,
          enabled: typeof j.enabled === "boolean" ? j.enabled : undefined,
          transport: typeof j.transport === "string" ? j.transport : undefined,
          scopesEnforced: typeof j.scopesEnforced === "boolean" ? j.scopesEnforced : undefined,
        },
        ms: Date.now() - t0,
      };
    } catch {
      return { httpStatus: res.status, error: "status body is not JSON", ms: Date.now() - t0 };
    }
  } catch (err) {
    return { error: messageOf(err), ms: Date.now() - t0 };
  }
}

export type StatusProbe = (url: string, key: string | undefined) => Promise<StatusResult>;

/** Kind of session loss: "definite" = the call never ran; "ambiguous" = connection dropped mid-call. */
export function sessionLossKind(err: unknown): "definite" | "ambiguous" | undefined {
  const msg = messageOf(err);
  // A JSON-RPC error (McpError) is an answer from the server or the tool itself, so the
  // session is alive. Its text can still say "HTTP 404", "not initialized" or "session
  // expired" (e.g. a tool reporting its own backend's state); treating that as session loss
  // would replay write tools. Only "Connection closed" (-32000) is a transport loss.
  if ((err as { name?: string } | undefined)?.name === "McpError") {
    return (err as { code?: unknown }).code === -32000 && /Connection closed/i.test(msg) ? "ambiguous" : undefined;
  }
  const status = statusOf(err);
  if (status === 404) return "definite";
  if (/Unknown Mcp-Session-Id|Session not found|session (has )?expired|Mcp-Session-Id header is required|Server not initialized|not initialized/i.test(msg)) {
    return "definite";
  }
  const code = (err as { code?: unknown })?.code;
  if (code === -32000 && /Connection closed/i.test(msg)) return "ambiguous";
  return undefined;
}

export interface TimerHandle {
  cancel(): void;
}
export type Scheduler = (fn: () => void, ms: number) => TimerHandle;

const realScheduler: Scheduler = (fn, ms) => {
  const t = setTimeout(fn, ms);
  t.unref?.();
  return { cancel: () => clearTimeout(t) };
};

export interface UpstreamOptions {
  streamUrl: string;
  sseUrl: string;
  /** Base URL, used for the status probe when the MCP URLs are custom. */
  base: string;
  mode: McpMode;
  key?: string;
  /** Which key this session uses; shapes error advice. Default "mcp". */
  keyKind?: "mcp" | "manage";
  /** Per tool call. */
  timeoutMs: number;
  /** initialize / tools/list. Default 30 s. */
  connectTimeoutMs?: number;
  connector?: Connector;
  /** Cap for the default connector (ignored when connector is given). */
  maxResponseBytes?: number;
  probe?: StatusProbe;
  /** Delays after each connect at which the tool list is re-read. */
  refreshDelaysMs?: number[];
  /** Background reconnect delays after a failed (non-auth) connect. */
  retryDelaysMs?: number[];
  scheduler?: Scheduler;
}

export const DEFAULT_REFRESH_DELAYS_MS = [15_000, 30_000, 60_000, 120_000];
export const DEFAULT_RETRY_DELAYS_MS = [30_000, 60_000, 120_000, 300_000];

export class UpstreamError extends Error {
  constructor(
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = "UpstreamError";
  }
}

export class UpstreamManager {
  session?: UpstreamSession;
  tools: Tool[] = [];
  /** True when serverInfo.name is "omniroute" or the status probe answered. */
  omniroute = false;
  status?: StatusResult;
  lastError?: unknown;
  /** Human text for lastError. */
  lastErrorText?: string;
  /** URLs tried by the last connect, in order, with outcomes. */
  attempts: Array<{ url: string; ok: boolean; error?: string }> = [];
  connectMs?: number;
  /** serverInfo of the last successful connect (kept while reconnecting). */
  serverName?: string;
  serverVersion?: string;

  private readonly connector: Connector;
  private readonly probe: StatusProbe;
  private readonly scheduler: Scheduler;
  private connecting?: Promise<void>;
  private timers: TimerHandle[] = [];
  private retryTimer?: TimerHandle;
  private retryCount = 0;
  private closed = false;
  private fingerprint = "";
  private listeners = new Set<() => void>();

  constructor(readonly opts: UpstreamOptions) {
    this.connector = opts.connector ?? makeSdkConnector({ maxResponseBytes: opts.maxResponseBytes });
    const statusUrl = statusUrlFor(opts.streamUrl, opts.base);
    this.probe = opts.probe ?? ((_u, key) => fetchStatus(statusUrl, key, Math.min(this.connectTimeout, 10_000)));
    this.scheduler = opts.scheduler ?? realScheduler;
  }

  private get connectTimeout(): number {
    return this.opts.connectTimeoutMs ?? 30_000;
  }

  /** Called whenever the visible upstream tool list changes. */
  onToolsChanged(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  get connected(): boolean {
    return this.session !== undefined;
  }

  /** Connect if not connected. Concurrent callers share one attempt. Throws UpstreamError on failure. */
  async connect(): Promise<void> {
    if (this.closed) throw new UpstreamError("Bridge is shutting down.");
    if (this.session) return;
    if (!this.connecting) {
      this.connecting = this.connectInternal().finally(() => {
        this.connecting = undefined;
      });
    }
    return this.connecting;
  }

  /** Ordered URL list according to mode and the status probe. */
  async candidates(preferred?: string): Promise<string[]> {
    const { streamUrl, sseUrl, mode, key } = this.opts;
    let list: string[];
    if (mode === "stream") list = [streamUrl];
    else if (mode === "sse") list = [sseUrl];
    else {
      if (!this.status?.info) {
        this.status = await this.probe(statusUrlFor(streamUrl, this.opts.base), key);
        if (this.status.info) this.omniroute = true;
      }
      const t = this.status.info?.transport;
      list = t === "sse" ? [sseUrl, streamUrl] : [streamUrl, sseUrl];
    }
    if (preferred && list.includes(preferred)) list = [preferred, ...list.filter((u) => u !== preferred)];
    return [...new Set(list)];
  }

  private async connectInternal(preferred?: string): Promise<void> {
    const t0 = Date.now();
    this.attempts = [];
    const queue = await this.candidates(preferred);
    const tried = new Set<string>();
    let lastErr: unknown;
    while (queue.length) {
      const url = queue.shift()!;
      if (tried.has(url)) continue;
      tried.add(url);
      let opened: UpstreamSession | undefined;
      try {
        // The hooks can fire before the connector returns (e.g. close during a failed
        // initialize), so they look the session up through a holder, not a const.
        const holder: { s?: UpstreamSession } = {};
        const session = await this.connector(url, this.opts.key, this.hooksFor(() => holder.s !== undefined && this.session === holder.s), this.connectTimeout);
        holder.s = session;
        opened = session;
        this.session = session;
        if (session.serverName === "omniroute") this.omniroute = true;
        this.serverName = session.serverName;
        this.serverVersion = session.serverVersion;
        this.lastError = undefined;
        this.lastErrorText = undefined;
        this.connectMs = Date.now() - t0;
        log.info(`connected to ${url} (${session.serverName ?? "unknown server"} ${session.serverVersion ?? ""}, protocol ${session.protocolVersion ?? "?"})`);
        await this.loadTools();
        this.attempts.push({ url, ok: true });
        this.retryCount = 0;
        this.scheduleRefreshes();
        return;
      } catch (err) {
        // A session whose tool list cannot be read is no use: drop it, so the next connect() starts again.
        if (opened) {
          if (this.session === opened) this.session = undefined;
          void opened.close().catch(() => undefined);
        }
        lastErr = err;
        const text = messageOf(err);
        this.attempts.push({ url, ok: false, error: text });
        log.debug(`connect ${url} failed: ${text}`);
        // 400 "MCP transport is set to x": go to the URL for x.
        const t = parseTransportMismatch(text);
        if (t) {
          this.omniroute = true;
          const target = t === "sse" ? this.opts.sseUrl : this.opts.streamUrl;
          if (!tried.has(target)) queue.unshift(target);
          continue;
        }
        const status = statusOf(err);
        // Auth failures and a disabled MCP server are the same on both paths: stop.
        if (status === 401 || status === 403 || /MCP server is disabled/i.test(text)) break;
      }
    }
    this.lastError = lastErr;
    const keyKind = this.opts.keyKind ?? "mcp";
    this.lastErrorText = explainError(lastErr, { omniroute: this.omniroute, keyKind, timeoutMs: this.connectTimeout });
    this.scheduleRetry(lastErr);
    throw new UpstreamError(`Could not connect to the MCP server${keyKind === "manage" ? " with the management key" : ""}. ${this.lastErrorText}`, lastErr);
  }

  private hooksFor(isCurrent: () => boolean): ConnectHooks {
    return {
      onToolListChanged: () => {
        if (isCurrent()) void this.refreshTools("list_changed");
      },
      onClose: () => {
        if (isCurrent() && !this.closed) {
          log.debug("upstream connection closed; will re-initialize on next use");
          this.session = undefined;
        }
      },
    };
  }

  private scheduleRetry(err: unknown): void {
    const status = statusOf(err);
    if (this.closed || status === 401 || status === 403) return;
    const delays = this.opts.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
    if (delays.length === 0) return;
    const ms = delays[Math.min(this.retryCount, delays.length - 1)];
    this.retryCount++;
    this.retryTimer?.cancel();
    this.retryTimer = this.scheduler(() => {
      this.retryTimer = undefined;
      if (!this.session && !this.closed) this.connect().catch(() => undefined);
    }, ms);
  }

  private scheduleRefreshes(): void {
    for (const t of this.timers) t.cancel();
    this.timers = (this.opts.refreshDelaysMs ?? DEFAULT_REFRESH_DELAYS_MS).map((ms) =>
      this.scheduler(() => void this.refreshTools("timer"), ms),
    );
  }

  private async loadTools(): Promise<boolean> {
    const session = this.session;
    if (!session) return false;
    const tools = await session.listTools(this.connectTimeout);
    const fp = JSON.stringify(tools.map((t) => [t.name, t.description, t.inputSchema]));
    const changed = fp !== this.fingerprint;
    this.tools = tools;
    if (changed) {
      this.fingerprint = fp;
      log.debug(`upstream tools: ${tools.length}`);
      for (const l of this.listeners) l();
    }
    return changed;
  }

  /** Re-read the tool list; returns true if it changed. Never throws. */
  async refreshTools(reason: string): Promise<boolean> {
    if (!this.session) return false;
    try {
      const changed = await this.loadTools();
      if (changed) log.info(`tool list changed (${reason}); ${this.tools.length} upstream tools`);
      return changed;
    } catch (err) {
      if (sessionLossKind(err) === "definite") {
        try {
          await this.reconnect();
          return true;
        } catch {
          return false;
        }
      }
      log.debug(`tool refresh (${reason}) failed: ${messageOf(err)}`);
      return false;
    }
  }

  private reconnecting?: Promise<void>;

  /** Drop the session and initialize a new one, preferring the URL that worked. */
  async reconnect(): Promise<void> {
    if (this.reconnecting) return this.reconnecting;
    const old = this.session;
    this.session = undefined;
    // Closing sends DELETE with the stale id; harmless if the server already forgot it.
    void old?.close().catch(() => undefined);
    this.reconnecting = (async () => {
      if (this.connecting) {
        await this.connecting.catch(() => undefined);
        if (this.session) return;
      }
      this.connecting = this.connectInternal(old?.url);
      try {
        await this.connecting;
      } finally {
        this.connecting = undefined;
      }
    })().finally(() => {
      this.reconnecting = undefined;
    });
    return this.reconnecting;
  }

  /**
   * Call a tool. On session loss (404 / unknown session / not initialized) re-initialize
   * and replay once. A connection drop mid-call is replayed only for read tools,
   * because a write may already have run.
   */
  async callTool(name: string, args: Record<string, unknown> | undefined, opts: Partial<CallOptions> = {}): Promise<CallToolResult> {
    await this.connect();
    const callOpts: CallOptions = { timeoutMs: opts.timeoutMs ?? this.opts.timeoutMs, signal: opts.signal };
    const session = this.session!;
    try {
      return await session.callTool(name, args, callOpts);
    } catch (err) {
      const kind = sessionLossKind(err);
      if (!kind) throw err;
      if (kind === "ambiguous" && classify(name) !== "read") {
        if (this.session === session) this.session = undefined;
        throw new UpstreamError(
          `The connection to the MCP server dropped while "${name}" was running. It may or may not have completed; check its effect before retrying.`,
          err,
        );
      }
      log.info(`MCP session lost (${messageOf(err).slice(0, 120)}); re-initializing and replaying "${name}" once`);
      if (this.session === session || !this.session) await this.reconnect();
      const fresh = this.session as UpstreamSession | undefined;
      if (!fresh) throw new UpstreamError(`The MCP session was lost and could not be re-initialized; "${name}" was not retried.`, err);
      return await fresh.callTool(name, args, callOpts);
    }
  }

  async close(): Promise<void> {
    this.closed = true;
    for (const t of this.timers) t.cancel();
    this.retryTimer?.cancel();
    const s = this.session;
    this.session = undefined;
    await s?.close();
  }
}
