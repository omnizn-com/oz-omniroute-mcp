// Settings shown in every config UI (Claude Code userConfig, MCPB user_config, Antigravity
// variables), in display order, with one wording. Each entry names the bridge env var it feeds.
import { BRAND } from "./brand.mjs";

const ADDRESS_INTRO = "IP, host or URL of your OmniRoute server, for example 192.168.1.10, 192.168.1.10:20128 or https://gateway.example.com. ";
const ADDRESS_DEFAULTS = " A bare host gets http:// and OmniRoute's default port 20128.";
const MANAGE_TOOLS = "list_combos, check_quota, cost_report, radar_catalog, cache_stats";

/**
 * id: the option key in the manifest; env: the bridge variable it sets; kind: "required" | "key" | "optional".
 * descriptionWithoutUrlFields: replaces description in a config UI that does not show the URL override fields.
 * Keys always appear in this order: API key, separate MCP key, management key.
 */
export const SETTINGS = [
  {
    id: "server_address",
    env: BRAND.env.BASE_URL,
    kind: "required",
    title: "Server address",
    description: `${ADDRESS_INTRO}The API (/v1), MCP stream and MCP SSE URLs fill in from it and can be edited below.${ADDRESS_DEFAULTS}`,
    descriptionWithoutUrlFields:
      `${ADDRESS_INTRO}API, MCP stream and MCP SSE URLs are derived from it. ` +
      `To override them, run the bridge's setup command (see ${BRAND.docsUrl}/configuration.md).${ADDRESS_DEFAULTS}`,
  },
  {
    id: "api_key",
    env: BRAND.env.API_KEY,
    kind: "key",
    title: "API key",
    description:
      "Used for chat and model lists, and for MCP unless you give a separate MCP key. " +
      "Create it in the OmniRoute dashboard under API Keys, with the mcp:connect scope and read scopes. Do not use a manage key.",
  },
  {
    id: "mcp_key",
    env: BRAND.env.MCP_KEY,
    kind: "key",
    title: "Separate MCP key (optional)",
    description: "Leave blank to reuse the API key. Set it only if you keep MCP on its own key, for example when the API key has no mcp:connect scope.",
  },
  {
    id: "manage_key",
    env: BRAND.env.MANAGE_KEY,
    kind: "key",
    title: "Management key (optional)",
    description:
      `Only used for the management-only read tools (${MANAGE_TOOLS}), the details in get_health, and \`limits apply\`. ` +
      "Not needed for normal use, and never used for write tools. Leave blank unless you want those tools.",
  },
  {
    id: "provider_plans",
    env: BRAND.env.PROVIDER_PLANS,
    kind: "optional",
    title: "Provider plans (optional)",
    description:
      "Your plan with each provider behind this server, so the agent applies the right limits and privacy rules. " +
      "Format: provider=plan or provider=plan:plan name, comma-separated, with plan free, paid, bundled or unknown. " +
      "Example: google=bundled:Google AI Pro, groq=free, openrouter=free. " +
      "Plans the agent learns from you are saved in a local file, never on the server. Leave blank and the agent asks when it needs to know.",
  },
  {
    id: "file_roots",
    env: BRAND.env.FILE_ROOTS,
    kind: "optional",
    title: "File folders (optional)",
    description:
      `Folders whose text files ${BRAND.tools.chat} may send to a model and where it may save replies and work logs. ` +
      "Separate several full paths with commas or semicolons. Leave blank to use the project folder the agent works in, or enter off to turn file access off.",
  },
  { id: "proxy_url", env: BRAND.env.PROXY_URL, kind: "optional", title: "LLM proxy (API) URL", description: "Optional override. Leave blank to use <server address>/v1." },
  { id: "mcp_url", env: BRAND.env.MCP_URL, kind: "optional", title: "MCP stream URL", description: "Optional override. Leave blank to use <server address>/api/mcp/stream." },
  { id: "sse_url", env: BRAND.env.SSE_URL, kind: "optional", title: "MCP SSE URL", description: "Optional override. Leave blank to use <server address>/api/mcp/sse." },
  { id: "mcp_mode", env: BRAND.env.MCP_MODE, kind: "optional", title: "MCP transport mode", description: "auto (default: ask the server, else try stream, then SSE), stream, or sse.", default: "auto" },
  {
    id: "tool_profile",
    env: BRAND.env.TOOL_PROFILE,
    kind: "optional",
    title: "Tool profile",
    description: "Which OmniRoute tools to expose: read (default, read-only); standard adds search, fetch, completions and skills; admin adds changes to routing, budgets, caches and combos; full adds deletes.",
    default: "read",
  },
  { id: "default_model", env: BRAND.env.DEFAULT_MODEL, kind: "optional", title: "Default model", description: `Optional model id used by ${BRAND.tools.chat}. Leave blank to name a model in each call.` },
  { id: "fallback_models", env: BRAND.env.FALLBACK_MODELS, kind: "optional", title: "Fallback models", description: "Optional comma-separated model ids tried in order when the default fails." },
];

/** First field of every settings screen: its help text starts with the version. */
export const withVersionLine = (version, id, text) => (version && id === SETTINGS[0].id ? `Version ${version}. ${text}` : text);

/** Claude Code userConfig / MCPB user_config entries (same option shape). */
export function userConfigEntries(version) {
  return Object.fromEntries(
    SETTINGS.map((s) => {
      const o = { type: "string", title: s.title, description: withVersionLine(version, s.id, s.description), required: s.kind === "required" };
      if (s.kind === "key") o.sensitive = true;
      if (s.kind === "optional") o.default = s.default ?? "";
      return [s.id, o];
    }),
  );
}

/** env block that maps each setting to its bridge variable through the host's placeholder syntax. */
export function envFromUserConfig() {
  return Object.fromEntries(SETTINGS.map((s) => [s.env, "${user_config." + s.id + "}"]));
}
