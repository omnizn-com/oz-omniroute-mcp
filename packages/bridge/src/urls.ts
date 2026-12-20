/**
 * Endpoint derivation: the user gives one server IP or URL and
 * the proxy, MCP Stream and MCP SSE URLs are derived from it. Any URL the user
 * sets explicitly wins and is never re-derived.
 */

import { envName } from "./brand.js";

export const DEFAULT_PORT = 20128;

export interface EndpointOverrides {
  proxyUrl?: string;
  mcpStreamUrl?: string;
  mcpSseUrl?: string;
}

export interface Endpoints {
  /** Normalised origin + base path, no trailing slash, e.g. http://10.0.0.5:20128 */
  base: string;
  proxyUrl: string;
  mcpStreamUrl: string;
  mcpSseUrl: string;
  /** Which fields came from overrides rather than derivation. */
  overridden: Array<keyof EndpointOverrides>;
}

const KNOWN_SUFFIXES = [/\/v1\/?$/i, /\/api\/mcp\/(stream|sse)\/?$/i, /\/api\/?$/i, /\/dashboard(\/.*)?$/i];

/** Treat empty or whitespace-only strings as unset. */
export function blankToUndefined(v: string | undefined | null): string | undefined {
  if (v === undefined || v === null) return undefined;
  const t = v.trim();
  return t === "" ? undefined : t;
}

/**
 * Normalise what a user typed into a base URL.
 * Accepts: "10.0.0.5", "10.0.0.5:20128", "host", "http://host", "https://gw.example.com/gateway",
 * with or without a trailing /v1, /api/mcp/stream, /api/mcp/sse or /dashboard.
 * A bare host gets http:// and port 20128. An explicit scheme keeps its default port.
 */
export function normaliseBase(input: string): string {
  const raw = blankToUndefined(input);
  if (!raw) throw new Error("Server address is empty. Enter an IP, host name or URL.");
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw);
  let url: URL;
  try {
    url = new URL(hasScheme ? raw : `http://${raw}`);
  } catch {
    throw new Error(`"${raw}" is not a valid server address.`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`Unsupported scheme "${url.protocol}". Use http:// or https://.`);
  }
  if (!hasScheme && url.port === "") url.port = String(DEFAULT_PORT);
  url.search = "";
  url.hash = "";
  url.username = "";
  url.password = "";
  let path = url.pathname.replace(/\/+$/, "");
  for (const re of KNOWN_SUFFIXES) path = path.replace(re, "");
  path = path.replace(/\/+$/, "");
  return `${url.protocol}//${url.host}${path}`;
}

export function deriveEndpoints(baseInput: string | undefined, overrides: EndpointOverrides = {}): Endpoints {
  const o: EndpointOverrides = {
    proxyUrl: blankToUndefined(overrides.proxyUrl),
    mcpStreamUrl: blankToUndefined(overrides.mcpStreamUrl),
    mcpSseUrl: blankToUndefined(overrides.mcpSseUrl),
  };
  const baseRaw = blankToUndefined(baseInput);
  let base: string;
  if (baseRaw) {
    base = normaliseBase(baseRaw);
  } else {
    const any = o.mcpStreamUrl ?? o.mcpSseUrl ?? o.proxyUrl;
    if (!any) throw new Error(`Set the server address (${envName("BASE_URL")}) or at least one endpoint URL`);
    base = normaliseBase(any);
  }
  const overridden = (Object.keys(o) as Array<keyof EndpointOverrides>).filter((k) => o[k] !== undefined);
  for (const k of overridden) checkEndpointUrl(k, o[k]!);
  return {
    base,
    proxyUrl: stripSlash(o.proxyUrl ?? `${base}/v1`),
    mcpStreamUrl: stripSlash(o.mcpStreamUrl ?? `${base}/api/mcp/stream`),
    mcpSseUrl: stripSlash(o.mcpSseUrl ?? `${base}/api/mcp/sse`),
    overridden,
  };
}

const OVERRIDE_ENV: Record<keyof EndpointOverrides, string> = {
  proxyUrl: envName("PROXY_URL"),
  mcpStreamUrl: envName("MCP_URL"),
  mcpSseUrl: envName("SSE_URL"),
};

/**
 * An edited endpoint must be a full http(s) URL without credentials, query or fragment:
 * the bridge appends paths to it, and a key in the URL would show in logs and doctor output.
 */
export function checkEndpointUrl(field: keyof EndpointOverrides, value: string): void {
  const name = OVERRIDE_ENV[field];
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    throw new Error(`${name} is not a full URL. Use e.g. http://host:${DEFAULT_PORT}${field === "proxyUrl" ? "/v1" : field === "mcpSseUrl" ? "/api/mcp/sse" : "/api/mcp/stream"}, or leave it empty to derive it.`);
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error(`${name} must use http:// or https://, not ${u.protocol}`);
  if (u.username || u.password) throw new Error(`${name} must not contain a user name or password; put keys in ${envName("API_KEY")} / ${envName("MCP_KEY")}.`);
  if (u.search || u.hash) throw new Error(`${name} must not contain a query string or #fragment.`);
}

function stripSlash(u: string): string {
  return u.replace(/\/+$/, "");
}

/** True when keys would travel unencrypted to a non-loopback host. */
export function isInsecureRemote(url: string): boolean {
  const u = new URL(url);
  if (u.protocol === "https:") return false;
  const h = u.hostname.replace(/^\[|\]$/g, "");
  return !(h === "localhost" || h === "::1" || /^127\.\d+\.\d+\.\d+$/.test(h) || h.endsWith(".localhost"));
}
