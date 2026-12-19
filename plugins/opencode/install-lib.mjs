// Pure merge/uninstall logic for opencode.json. No I/O, so it is unit-tested directly.
// Only the keys named after the plugin (brand.json slug) are touched, and only when they look like ours.
import { BRAND } from "../brand.mjs";

export const SERVER_NAME = BRAND.serverKey;
export const PROVIDER_NAME = BRAND.displayName;
// Settings passed to the bridge from OpenCode's environment.
const ENV_PASSED = ["BASE_URL", "API_KEY", "MCP_KEY", "MANAGE_KEY", "TOOL_PROFILE"];

export function mcpEntry(shape, bundlePath) {
  const environment = {};
  for (const s of ENV_PASSED) environment[BRAND.env[s]] = `{env:${BRAND.env[s]}}`;
  const entry = { type: "local", command: ["node", bundlePath, "serve"], environment };
  if (shape === "v1") entry.enabled = true; // V2 uses inverse `disabled`; omitted = enabled
  return entry;
}

export function providerEntry(shape, baseURL, models = []) {
  const m = Object.fromEntries(models.map((id) => [id, { name: id }]));
  return shape === "v1"
    ? { npm: "@ai-sdk/openai-compatible", name: PROVIDER_NAME, options: { baseURL, apiKey: `{env:${BRAND.env.API_KEY}}` }, models: m }
    : { name: PROVIDER_NAME, env: [BRAND.env.API_KEY], package: "@opencode/ai/providers/openai-compatible", settings: { baseURL }, models: m };
}

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** v2 if the file already uses mcp.servers / providers; v1 if it uses a flat mcp / provider map; else v2 (current). */
export function detectShape(cfg) {
  if (isObj(cfg.mcp?.servers) || isObj(cfg.providers) || isObj(cfg.plugins)) return "v2";
  if (isObj(cfg.mcp) || isObj(cfg.provider) || Array.isArray(cfg.plugin)) return "v1";
  return "v2";
}

const looksOurs = (e) => isObj(e) && Array.isArray(e.command) && e.command.some((c) => typeof c === "string" && c.endsWith(BRAND.bundleFile));

/** Delete holder[key] when match(holder[key]); drop the container from parent when that emptied it. */
function remove(parent, cKey, key, match, label, changes) {
  const holder = parent?.[cKey];
  if (!isObj(holder) || !match(holder[key])) return;
  delete holder[key];
  changes.push(label);
  if (!Object.keys(holder).length) delete parent[cKey];
}

/** Returns { config, changes[] }; never mutates the input. Throws on a foreign entry of our name unless force. */
export function applyInstall(cfg, { shape, bundlePath, provider, force = false }) {
  const out = structuredClone(cfg);
  const s = shape ?? detectShape(out);
  const changes = [];
  if (!out.$schema) { out.$schema = "https://opencode.ai/config.json"; changes.push("set $schema"); }
  let holder;
  if (s === "v2") { out.mcp = isObj(out.mcp) ? out.mcp : {}; out.mcp.servers = isObj(out.mcp.servers) ? out.mcp.servers : {}; holder = out.mcp.servers; }
  else { out.mcp = isObj(out.mcp) ? out.mcp : {}; holder = out.mcp; }
  if (holder[SERVER_NAME] && !looksOurs(holder[SERVER_NAME]) && !force) throw new Error(`A "${SERVER_NAME}" MCP entry that is not ours already exists; use --force to replace it.`);
  holder[SERVER_NAME] = mcpEntry(s, bundlePath);
  changes.push(`mcp ${s === "v2" ? "mcp.servers" : "mcp"}.${SERVER_NAME}`);
  if (provider) {
    const key = s === "v2" ? "providers" : "provider";
    out[key] = isObj(out[key]) ? out[key] : {};
    const cur = out[key][SERVER_NAME];
    if (cur && cur.name !== PROVIDER_NAME && !force) throw new Error(`A provider "${SERVER_NAME}" that is not ours already exists; use --force to replace it.`);
    out[key][SERVER_NAME] = providerEntry(s, provider.baseURL, provider.models);
    changes.push(`${key}.${SERVER_NAME}`);
  }
  return { config: out, changes, shape: s };
}

/** Removes only entries that look like ours; drops containers it leaves empty only if it emptied them. */
export function applyUninstall(cfg) {
  const out = structuredClone(cfg);
  const changes = [];
  remove(out.mcp, "servers", SERVER_NAME, looksOurs, `mcp.servers.${SERVER_NAME}`, changes);
  remove(out, "mcp", SERVER_NAME, looksOurs, `mcp.${SERVER_NAME}`, changes);
  if (isObj(out.mcp) && !Object.keys(out.mcp).length && changes.length) delete out.mcp;
  for (const key of ["providers", "provider"]) remove(out, key, SERVER_NAME, (e) => e?.name === PROVIDER_NAME, `${key}.${SERVER_NAME}`, changes);
  return { config: out, changes };
}

/** Strict JSON only. JSONC with comments/trailing commas is refused so comments are never destroyed. */
export function parseConfigText(text) {
  const t = text.replace(/^\uFEFF/, "");
  if (t.trim() === "") return { ok: true, config: {} };
  try {
    const v = JSON.parse(t);
    return isObj(v) ? { ok: true, config: v } : { ok: false, reason: "top-level value is not an object" };
  } catch (e) {
    return { ok: false, reason: "not strict JSON (comments or trailing commas?): " + e.message };
  }
}
