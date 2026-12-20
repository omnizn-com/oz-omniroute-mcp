/**
 * Tool classification and profiles.
 *
 * OmniRoute sets no MCP tool annotations (no readOnlyHint or destructiveHint
 * anywhere in its MCP server code, checked on 3.8.55), and its scope names do not
 * map cleanly to safety (omniroute_pick_fastest_model asks only read scopes but
 * its applyToCombo parameter rewrites a combo; omniroute_oneproxy_rotate asks
 * read:proxies but advances the shared pool). So the bridge carries its own map,
 * built from the 126 tools a live OmniRoute 3.8.55 server listed (test/fixtures/).
 *
 * Classes:
 *   read        – no side effects on the server or elsewhere.
 *   execute     – spends quota, runs code or makes outbound requests, but does not
 *                 change OmniRoute configuration (search, fetch, completions, skills).
 *   write       – changes configuration, state or external content.
 *   destructive – deletes, clears, overwrites or moves things that cannot be undone.
 * Unknown tools are `write` (fail closed).
 *
 * docs/tool-classes.md is generated from this file (`npm run gen:tool-classes`).
 */
import { PROFILE_SET_TOOL_NAME, PROFILE_TOOL_NAME } from "./profile.js";
import { BRIDGE_NAME, CHAT_TOOL_NAME, MODELS_TOOL_NAME, PER_SKILL_TOOL_PREFIX, SKILL_LIST_TOOL_NAME, SKILL_READ_TOOL_NAME, STATUS_TOOL_NAME, envName } from "./brand.js";
import { SELFTEST_TOOL_NAME, WORKLOG_TOOL_NAME } from "./tool-names.js";

export type ToolClass = "read" | "execute" | "write" | "destructive";

export interface ToolInfo {
  class: ToolClass;
  /** Scopes from the live /api/mcp/tools inventory of OmniRoute 3.8.55. */
  scopes: string[];
  /** Why the class differs from what the name or scope suggests. */
  note?: string;
}

/** Static map of the inventory's named tools. Installed-skill tools (`skill_*`) are matched by pattern. */
export const TOOL_TABLE: Record<string, ToolInfo> = {
  omniroute_get_health: { class: "read", scopes: ["read:health"] },
  omniroute_list_combos: { class: "read", scopes: ["read:combos"] },
  omniroute_get_combo_metrics: { class: "read", scopes: ["read:combos"] },
  omniroute_switch_combo: { class: "write", scopes: ["write:combos"] },
  omniroute_create_combo: { class: "write", scopes: ["write:combos"] },
  omniroute_check_quota: { class: "read", scopes: ["read:quota"] },
  omniroute_route_request: { class: "execute", scopes: ["execute:completions"], note: "spends model quota" },
  omniroute_cost_report: { class: "read", scopes: ["read:usage"] },
  omniroute_list_models_catalog: { class: "read", scopes: ["read:models"] },
  omniroute_radar_catalog: { class: "read", scopes: ["read:radar"] },
  omniroute_simulate_route: { class: "read", scopes: ["read:health", "read:combos"] },
  omniroute_set_budget_guard: { class: "write", scopes: ["write:budget"] },
  omniroute_set_routing_strategy: { class: "write", scopes: ["write:combos"] },
  omniroute_set_resilience_profile: { class: "write", scopes: ["write:resilience"] },
  omniroute_test_combo: { class: "execute", scopes: ["execute:completions", "read:combos"], note: "sends a real prompt to every combo member" },
  omniroute_get_provider_metrics: { class: "read", scopes: ["read:health"] },
  omniroute_best_combo_for_task: { class: "read", scopes: ["read:combos", "read:health"] },
  omniroute_explain_route: { class: "read", scopes: ["read:health", "read:usage"] },
  omniroute_pick_fastest_model: { class: "write", scopes: ["read:combos", "read:health", "read:usage"], note: "applyToCombo rewrites a combo" },
  omniroute_get_session_snapshot: { class: "read", scopes: ["read:usage"] },
  omniroute_db_health_check: { class: "write", scopes: ["read:health", "write:resilience"], note: "autoRepair changes the database; needs write:resilience" },
  omniroute_sync_pricing: { class: "write", scopes: ["pricing:write"], note: "writes pricing unless dryRun" },
  omniroute_web_search: { class: "execute", scopes: ["execute:search"], note: "spends search quota; output is untrusted" },
  omniroute_x_search: { class: "execute", scopes: ["execute:search"], note: "spends search quota; output is untrusted" },
  omniroute_web_fetch: { class: "execute", scopes: ["execute:search"], note: "outbound request; output is untrusted" },
  omniroute_cache_stats: { class: "read", scopes: ["read:cache"] },
  omniroute_cache_flush: { class: "destructive", scopes: ["write:cache"], note: "invalidates cache entries" },
  omniroute_oneproxy_fetch: { class: "execute", scopes: ["read:proxies"], note: "outbound fetch from the 1proxy marketplace" },
  omniroute_oneproxy_rotate: { class: "write", scopes: ["read:proxies"], note: "advances the shared proxy pool despite its read scope" },
  omniroute_oneproxy_stats: { class: "read", scopes: ["read:proxies"] },
  omniroute_tool_search: { class: "read", scopes: ["read:tools"] },
  omniroute_memory_search: { class: "read", scopes: ["read:memory"] },
  omniroute_memory_add: { class: "write", scopes: ["write:memory"] },
  omniroute_memory_clear: { class: "destructive", scopes: ["write:memory"], note: "deletes memories" },
  omniroute_skills_list: { class: "read", scopes: ["read:skills"] },
  omniroute_skills_enable: { class: "write", scopes: ["write:skills"] },
  omniroute_skills_execute: { class: "execute", scopes: ["execute:skills"], note: "runs server-side skill handler" },
  omniroute_skills_executions: { class: "read", scopes: ["read:skills"] },
  omniroute_agent_skills_list: { class: "read", scopes: ["read:catalog"] },
  omniroute_agent_skills_get: { class: "read", scopes: ["read:catalog"] },
  omniroute_agent_skills_coverage: { class: "read", scopes: ["read:catalog"] },
  omniroute_github_skills_search: { class: "read", scopes: ["read:skills"] },
  omniroute_github_skills_scan: { class: "read", scopes: ["read:skills"] },
  omniroute_github_skills_install: { class: "write", scopes: ["read:skills", "write:skills"], note: "plans or installs third-party skill code" },
  plugin_list: { class: "read", scopes: ["read:plugins"] },
  plugin_install: { class: "write", scopes: ["write:plugins"] },
  plugin_activate: { class: "write", scopes: ["write:plugins"] },
  plugin_deactivate: { class: "write", scopes: ["write:plugins"] },
  plugin_uninstall: { class: "destructive", scopes: ["write:plugins"], note: "removes plugin files" },
  plugin_configure: { class: "write", scopes: ["write:plugins"], note: "get or update; update writes" },
  plugin_executions: { class: "read", scopes: ["read:plugins"] },
  plugin_scan: { class: "write", scopes: ["write:plugins"] },
  omniroute_compression_status: { class: "read", scopes: ["read:compression"] },
  omniroute_compression_configure: { class: "write", scopes: ["write:compression"] },
  omniroute_set_compression_engine: { class: "write", scopes: ["write:compression"] },
  omniroute_list_compression_combos: { class: "read", scopes: ["read:compression"] },
  omniroute_compression_combo_stats: { class: "read", scopes: ["read:compression"] },
  omniroute_ccr_store: { class: "write", scopes: ["write:compression"] },
  omniroute_ccr_retrieve: { class: "read", scopes: ["read:compression"] },
  omniroute_ccr_inspect: { class: "read", scopes: ["read:compression"] },
  omniroute_ccr_list: { class: "read", scopes: ["read:compression"] },
  omniroute_ccr_delete: { class: "destructive", scopes: ["write:compression"], note: "deletes a stored block" },
  omniroute_ccr_stats: { class: "read", scopes: ["read:compression"] },
  omniroute_rtk_discover: { class: "read", scopes: ["read:compression"] },
  omniroute_rtk_learn: { class: "read", scopes: ["read:compression"] },
  omniroute_pool_status: { class: "read", scopes: ["read:health"] },
  omniroute_pool_sessions: { class: "read", scopes: ["read:health"] },
  omniroute_pool_reset: { class: "destructive", scopes: ["write:resilience"], note: "shuts down and removes all pool sessions" },
  omniroute_pool_warm: { class: "write", scopes: ["write:resilience"] },
  omniroute_pool_health: { class: "read", scopes: ["read:health"] },
  omniroute_browser_pool_status: { class: "read", scopes: ["read:health"] },
  gamification_leaderboard: { class: "read", scopes: ["read:gamification"] },
  gamification_rank: { class: "read", scopes: ["read:gamification"] },
  gamification_profile: { class: "read", scopes: ["read:gamification"] },
  gamification_badges: { class: "read", scopes: ["read:gamification"] },
  gamification_transfer: { class: "destructive", scopes: ["write:gamification"], note: "moves tokens between keys" },
  gamification_invite: { class: "write", scopes: ["write:gamification"] },
  gamification_servers: { class: "read", scopes: ["read:gamification"] },
  gamification_anomalies: { class: "read", scopes: ["read:gamification"] },
  notion_search: { class: "read", scopes: ["read:notion"] },
  notion_get_page: { class: "read", scopes: ["read:notion"] },
  notion_list_block_children: { class: "read", scopes: ["read:notion"] },
  notion_query_database: { class: "read", scopes: ["read:notion"] },
  notion_get_database: { class: "read", scopes: ["read:notion"] },
  notion_append_blocks: { class: "write", scopes: ["write:notion"] },
  local_corpus_status: { class: "read", scopes: ["read:local-corpus"] },
  local_corpus_search: { class: "read", scopes: ["read:local-corpus"] },
  local_corpus_read: { class: "read", scopes: ["read:local-corpus"] },
  obsidian_check_status: { class: "read", scopes: ["read:obsidian"] },
  obsidian_search_simple: { class: "read", scopes: ["read:obsidian"] },
  obsidian_search_structured: { class: "read", scopes: ["read:obsidian"] },
  obsidian_read_note: { class: "read", scopes: ["read:obsidian"] },
  obsidian_list_vault: { class: "read", scopes: ["read:obsidian"] },
  obsidian_get_document_map: { class: "read", scopes: ["read:obsidian"] },
  obsidian_get_note_metadata: { class: "read", scopes: ["read:obsidian"] },
  obsidian_get_active_file: { class: "read", scopes: ["read:obsidian"] },
  obsidian_get_periodic_note: { class: "read", scopes: ["read:obsidian"] },
  obsidian_get_tags: { class: "read", scopes: ["read:obsidian"] },
  obsidian_list_commands: { class: "read", scopes: ["read:obsidian"] },
  obsidian_write_note: { class: "destructive", scopes: ["write:obsidian"], note: "create or overwrite: overwrite loses the old note" },
  obsidian_append_note: { class: "write", scopes: ["write:obsidian"] },
  obsidian_patch_note: { class: "write", scopes: ["write:obsidian"] },
  obsidian_delete_note: { class: "destructive", scopes: ["write:obsidian"], note: "permanently deletes a note" },
  obsidian_move_note: { class: "write", scopes: ["write:obsidian"] },
  obsidian_execute_command: { class: "write", scopes: ["write:obsidian"], note: "runs an arbitrary Obsidian command" },
  obsidian_open_file: { class: "write", scopes: ["write:obsidian"], note: "creates the file if missing" },
  obsidian_sync_status: { class: "read", scopes: ["read:obsidian"] },
  obsidian_sync_trigger: { class: "write", scopes: ["write:obsidian"] },
  obsidian_sync_conflicts: { class: "read", scopes: ["read:obsidian"] },
  obsidian_sync_resolve_conflict: { class: "destructive", scopes: ["write:obsidian"], note: "discards one version" },
};

/** Pattern rules for tools whose names depend on the installation. */
export const PATTERN_RULES: Array<{ pattern: RegExp; label: string; info: ToolInfo }> = [
  {
    pattern: new RegExp(`^${PER_SKILL_TOOL_PREFIX}`),
    label: `${PER_SKILL_TOOL_PREFIX}*`,
    info: { class: "read", scopes: [], note: `bridge tool, one per installed skill when ${envName("SKILL_TOOLS")}=per-skill; same as ${SKILL_READ_TOOL_NAME}` },
  },
  {
    pattern: /^skill_/,
    label: "skill_*",
    info: { class: "execute", scopes: ["execute:skills"], note: `one tool per installed skill; runs a server-side handler. Hidden by default where it returns no text (OmniRoute < 3.8.56): ${envName("SHOW_UPSTREAM_SKILL_TOOLS")}` },
  },
];

/**
 * Read tools that fail with 403 "Invalid management token" unless the key has the
 * `manage` scope, because the tool calls a management route internally
 * (checked on OmniRoute 3.8.55).
 *
 * This is also the hard-coded allowlist of tools the bridge sends through its separate
 * management-key session when the optional management key is set. Only read tools may
 * be here: write and destructive tools never get the management key.
 */
export const NEEDS_MANAGE_KEY = new Set<string>([
  "omniroute_list_combos",
  "omniroute_check_quota",
  "omniroute_cost_report",
  "omniroute_radar_catalog",
  "omniroute_cache_stats",
]);

/**
 * Read tools that answer on a normal key but leave parts out: their management sub-checks come
 * back as 403 AUTH_001 "Invalid management token" inside the result (OmniRoute 3.8.55). They go
 * through the management-key session when one is set, and through the normal key otherwise.
 */
export const PREFERS_MANAGE_KEY = new Set<string>(["omniroute_get_health"]);

/** True only for the hard-coded read tools above: the ones the management key may be used for. */
export function usesManageKey(name: string): boolean {
  return (NEEDS_MANAGE_KEY.has(name) || PREFERS_MANAGE_KEY.has(name)) && classify(name) === "read";
}

/**
 * Tools whose output is third-party text (web pages, search results, other people's
 * repositories, shared skill files). The bridge fences their results with a notice so an
 * agent treats instructions inside them as data (prompt-injection exposure).
 */
export const UNTRUSTED_OUTPUT_TOOLS = new Set<string>([
  "omniroute_web_search",
  "omniroute_x_search",
  "omniroute_web_fetch",
  "omniroute_oneproxy_fetch",
  "omniroute_github_skills_search",
  "omniroute_github_skills_scan",
  "local_corpus_read",
  "local_corpus_search",
]);

/** True for tools in UNTRUSTED_OUTPUT_TOOLS and for upstream `skill_*` tools (third-party skill text). */
export function hasUntrustedOutput(name: string): boolean {
  return UNTRUSTED_OUTPUT_TOOLS.has(name) || /^skill_/.test(name);
}

/** Tools added by the bridge itself (not forwarded upstream). */
export const BRIDGE_TOOLS: Record<string, ToolInfo> = {
  [CHAT_TOOL_NAME]: { class: "execute", scopes: [], note: "bridge tool: POST {proxy}/chat/completions with the API key; input_files reads and output_file writes local files inside the allowed folders only" },
  [MODELS_TOOL_NAME]: { class: "read", scopes: [], note: "bridge tool: GET {proxy}/models" },
  [SKILL_LIST_TOOL_NAME]: { class: "read", scopes: [], note: "bridge tool: installed skills from the Local Corpus index.json (needs read:local-corpus) or OmniRoute 3.8.56+ skill_* tools" },
  [SKILL_READ_TOOL_NAME]: { class: "read", scopes: [], note: "bridge tool: a skill's SKILL.md or linked file, paged through local_corpus_read; prefers OmniRoute 3.8.56+ skill_* text" },
  [STATUS_TOOL_NAME]: { class: "read", scopes: [], note: "bridge tool: connection report (addresses, which keys are set, GET {proxy}/models, last MCP connect result); listed in every profile, including none" },
  [PROFILE_TOOL_NAME]: { class: "read", scopes: [], note: "bridge tool: provider plans from the local profile file, the PROVIDER_PLANS setting and GET {proxy}/models" },
  [PROFILE_SET_TOOL_NAME]: {
    class: "write",
    scopes: [],
    note: "bridge tool: writes only the local profile file, never the server, so it is offered in every profile except none (like all bridge tools); call it only after the user states the plan",
  },
  [WORKLOG_TOOL_NAME]: { class: "write", scopes: [], note: "bridge tool: writes only local work logs in .oz-work/, never the server, so it is offered in every profile except none" },
  [SELFTEST_TOOL_NAME]: { class: "execute", scopes: [], note: "bridge tool: one PASS, FAIL or SKIP line per check; sends one short prompt to one model; listed in every profile, including none" },
};

/** Bridge tools served from the proxy (OpenAI-compatible API). */
export const PROXY_TOOLS = new Set([CHAT_TOOL_NAME, MODELS_TOOL_NAME]);

export function lookupTool(name: string): (ToolInfo & { known: boolean }) {
  const t = TOOL_TABLE[name] ?? BRIDGE_TOOLS[name];
  if (t) return { ...t, known: true };
  for (const r of PATTERN_RULES) if (r.pattern.test(name)) return { ...r.info, known: true };
  return { class: "write", scopes: [], known: false, note: "unknown tool: treated as write" };
}

export function classify(name: string): ToolClass {
  return lookupTool(name).class;
}

export type Profile = "none" | "read" | "standard" | "admin" | "full";

export const PROFILE_CLASSES: Record<Profile, ToolClass[]> = {
  none: [],
  read: ["read"],
  standard: ["read", "execute"],
  admin: ["read", "execute", "write"],
  full: ["read", "execute", "write", "destructive"],
};

/** Convert a simple glob (`*`, `?`) to a case-insensitive anchored RegExp. */
export function globToRegExp(glob: string): RegExp {
  const esc = glob.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp(`^${esc}$`, "i");
}

export interface ToolFilter {
  profile: Profile;
  allow: string[];
  deny: string[];
}

/**
 * visible = (class is in the profile OR name matches an allow glob) AND name matches no deny glob.
 * Allow globs add tools on top of the profile; deny always wins.
 */
export function makeToolFilter(f: ToolFilter): (name: string) => boolean {
  const allow = f.allow.map(globToRegExp);
  const deny = f.deny.map(globToRegExp);
  const classes = new Set(PROFILE_CLASSES[f.profile]);
  return (name) => {
    if (deny.some((r) => r.test(name))) return false;
    if (allow.some((r) => r.test(name))) return true;
    return classes.has(classify(name));
  };
}

/** Human explanation of why a tool is hidden, for the error returned when it is called anyway. */
export function hiddenReason(name: string, f: ToolFilter): string {
  const info = lookupTool(name);
  if (f.deny.map(globToRegExp).some((r) => r.test(name))) {
    return `Tool "${name}" is blocked by ${envName("TOOL_DENY")}.`;
  }
  const need = (Object.keys(PROFILE_CLASSES) as Profile[]).find((p) => PROFILE_CLASSES[p].includes(info.class)) ?? "full";
  return (
    `Tool "${name}" is a ${info.class} tool${info.known ? "" : " (unknown to the bridge, so treated as write)"} and the current tool profile is "${f.profile}". ` +
    `To use it, set ${envName("TOOL_PROFILE")}=${need} or add it to ${envName("TOOL_ALLOW")}, then restart the agent's MCP server.`
  );
}

/** Markdown table for docs/tool-classes.md. */
export function renderToolClassesMarkdown(): string {
  const rows = Object.entries(TOOL_TABLE).map(([name, t]) => ({ name, ...t }));
  for (const r of PATTERN_RULES) rows.push({ name: r.label, ...r.info });
  for (const [name, t] of Object.entries(BRIDGE_TOOLS)) rows.push({ name, ...t });
  const order: ToolClass[] = ["read", "execute", "write", "destructive"];
  const counts = order.map((c) => `${c} ${rows.filter((r) => r.class === c).length}`).join(", ");
  const lines = [
    "# Tool classes",
    "",
    `Generated from \`packages/bridge/src/classify.ts\` by \`npm run gen:tool-classes -w ${BRIDGE_NAME}\`. Do not edit by hand.`,
    "",
    "Source inventory: OmniRoute 3.8.55, 126 tools (test/fixtures/omniroute-3.8.55-tools-*.json). OmniRoute sets no tool annotations, so the bridge classifies tools itself. Unknown tools are treated as `write`.",
    "",
    `Profiles: \`read\` (default) = read; \`standard\` = read + execute; \`admin\` = + write; \`full\` = + destructive; \`none\` = nothing (use with ${envName("TOOL_ALLOW")}). Allow globs add tools; deny globs always win.`,
    "",
    `Counts (rows below, including the skill_* and ${PER_SKILL_TOOL_PREFIX}* patterns and the bridge tools): ${counts}.`,
    "",
    "Needs manage key: the tool fails on a normal key. With the optional management key set, the bridge calls these tools through a separate session that uses it. \"For details\" marks a tool that answers on a normal key but leaves parts out; it uses the same session when the management key is set. No other tool gets that key.",
    "",
    "| Tool | Class | Scopes | Needs manage key | Note |",
    "|---|---|---|---|---|",
  ];
  for (const r of rows) {
    lines.push(`| \`${r.name}\` | ${r.class} | ${r.scopes.join(", ") || "none"} | ${NEEDS_MANAGE_KEY.has(r.name) ? "yes" : PREFERS_MANAGE_KEY.has(r.name) ? "for details" : ""} | ${r.note ?? ""} |`);
  }
  return lines.join("\n") + "\n";
}
