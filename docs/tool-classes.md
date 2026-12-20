# Tool classes

Generated from `packages/bridge/src/classify.ts` by `npm run gen:tool-classes -w oz-omniroute-mcp`. Do not edit by hand.

Source inventory: OmniRoute 3.8.55, 126 tools (test/fixtures/omniroute-3.8.55-tools-*.json). OmniRoute sets no tool annotations, so the bridge classifies tools itself. Unknown tools are treated as `write`.

Profiles: `read` (default) = read; `standard` = read + execute; `admin` = + write; `full` = + destructive; `none` = nothing (use with OZ_TOOL_ALLOW). Allow globs add tools; deny globs always win.

Counts (rows below, including the skill_* and oz_skill__* patterns and the bridge tools): read 71, execute 10, write 31, destructive 9.

Needs manage key: the tool fails on a normal key. With the optional management key set, the bridge calls these tools through a separate session that uses it. "For details" marks a tool that answers on a normal key but leaves parts out; it uses the same session when the management key is set. No other tool gets that key.

| Tool | Class | Scopes | Needs manage key | Note |
|---|---|---|---|---|
| `omniroute_get_health` | read | read:health | for details |  |
| `omniroute_list_combos` | read | read:combos | yes |  |
| `omniroute_get_combo_metrics` | read | read:combos |  |  |
| `omniroute_switch_combo` | write | write:combos |  |  |
| `omniroute_create_combo` | write | write:combos |  |  |
| `omniroute_check_quota` | read | read:quota | yes |  |
| `omniroute_route_request` | execute | execute:completions |  | spends model quota |
| `omniroute_cost_report` | read | read:usage | yes |  |
| `omniroute_list_models_catalog` | read | read:models |  |  |
| `omniroute_radar_catalog` | read | read:radar | yes |  |
| `omniroute_simulate_route` | read | read:health, read:combos |  |  |
| `omniroute_set_budget_guard` | write | write:budget |  |  |
| `omniroute_set_routing_strategy` | write | write:combos |  |  |
| `omniroute_set_resilience_profile` | write | write:resilience |  |  |
| `omniroute_test_combo` | execute | execute:completions, read:combos |  | sends a real prompt to every combo member |
| `omniroute_get_provider_metrics` | read | read:health |  |  |
| `omniroute_best_combo_for_task` | read | read:combos, read:health |  |  |
| `omniroute_explain_route` | read | read:health, read:usage |  |  |
| `omniroute_pick_fastest_model` | write | read:combos, read:health, read:usage |  | applyToCombo rewrites a combo |
| `omniroute_get_session_snapshot` | read | read:usage |  |  |
| `omniroute_db_health_check` | write | read:health, write:resilience |  | autoRepair changes the database; needs write:resilience |
| `omniroute_sync_pricing` | write | pricing:write |  | writes pricing unless dryRun |
| `omniroute_web_search` | execute | execute:search |  | spends search quota; output is untrusted |
| `omniroute_x_search` | execute | execute:search |  | spends search quota; output is untrusted |
| `omniroute_web_fetch` | execute | execute:search |  | outbound request; output is untrusted |
| `omniroute_cache_stats` | read | read:cache | yes |  |
| `omniroute_cache_flush` | destructive | write:cache |  | invalidates cache entries |
| `omniroute_oneproxy_fetch` | execute | read:proxies |  | outbound fetch from the 1proxy marketplace |
| `omniroute_oneproxy_rotate` | write | read:proxies |  | advances the shared proxy pool despite its read scope |
| `omniroute_oneproxy_stats` | read | read:proxies |  |  |
| `omniroute_tool_search` | read | read:tools |  |  |
| `omniroute_memory_search` | read | read:memory |  |  |
| `omniroute_memory_add` | write | write:memory |  |  |
| `omniroute_memory_clear` | destructive | write:memory |  | deletes memories |
| `omniroute_skills_list` | read | read:skills |  |  |
| `omniroute_skills_enable` | write | write:skills |  |  |
| `omniroute_skills_execute` | execute | execute:skills |  | runs server-side skill handler |
| `omniroute_skills_executions` | read | read:skills |  |  |
| `omniroute_agent_skills_list` | read | read:catalog |  |  |
| `omniroute_agent_skills_get` | read | read:catalog |  |  |
| `omniroute_agent_skills_coverage` | read | read:catalog |  |  |
| `omniroute_github_skills_search` | read | read:skills |  |  |
| `omniroute_github_skills_scan` | read | read:skills |  |  |
| `omniroute_github_skills_install` | write | read:skills, write:skills |  | plans or installs third-party skill code |
| `plugin_list` | read | read:plugins |  |  |
| `plugin_install` | write | write:plugins |  |  |
| `plugin_activate` | write | write:plugins |  |  |
| `plugin_deactivate` | write | write:plugins |  |  |
| `plugin_uninstall` | destructive | write:plugins |  | removes plugin files |
| `plugin_configure` | write | write:plugins |  | get or update; update writes |
| `plugin_executions` | read | read:plugins |  |  |
| `plugin_scan` | write | write:plugins |  |  |
| `omniroute_compression_status` | read | read:compression |  |  |
| `omniroute_compression_configure` | write | write:compression |  |  |
| `omniroute_set_compression_engine` | write | write:compression |  |  |
| `omniroute_list_compression_combos` | read | read:compression |  |  |
| `omniroute_compression_combo_stats` | read | read:compression |  |  |
| `omniroute_ccr_store` | write | write:compression |  |  |
| `omniroute_ccr_retrieve` | read | read:compression |  |  |
| `omniroute_ccr_inspect` | read | read:compression |  |  |
| `omniroute_ccr_list` | read | read:compression |  |  |
| `omniroute_ccr_delete` | destructive | write:compression |  | deletes a stored block |
| `omniroute_ccr_stats` | read | read:compression |  |  |
| `omniroute_rtk_discover` | read | read:compression |  |  |
| `omniroute_rtk_learn` | read | read:compression |  |  |
| `omniroute_pool_status` | read | read:health |  |  |
| `omniroute_pool_sessions` | read | read:health |  |  |
| `omniroute_pool_reset` | destructive | write:resilience |  | shuts down and removes all pool sessions |
| `omniroute_pool_warm` | write | write:resilience |  |  |
| `omniroute_pool_health` | read | read:health |  |  |
| `omniroute_browser_pool_status` | read | read:health |  |  |
| `gamification_leaderboard` | read | read:gamification |  |  |
| `gamification_rank` | read | read:gamification |  |  |
| `gamification_profile` | read | read:gamification |  |  |
| `gamification_badges` | read | read:gamification |  |  |
| `gamification_transfer` | destructive | write:gamification |  | moves tokens between keys |
| `gamification_invite` | write | write:gamification |  |  |
| `gamification_servers` | read | read:gamification |  |  |
| `gamification_anomalies` | read | read:gamification |  |  |
| `notion_search` | read | read:notion |  |  |
| `notion_get_page` | read | read:notion |  |  |
| `notion_list_block_children` | read | read:notion |  |  |
| `notion_query_database` | read | read:notion |  |  |
| `notion_get_database` | read | read:notion |  |  |
| `notion_append_blocks` | write | write:notion |  |  |
| `local_corpus_status` | read | read:local-corpus |  |  |
| `local_corpus_search` | read | read:local-corpus |  |  |
| `local_corpus_read` | read | read:local-corpus |  |  |
| `obsidian_check_status` | read | read:obsidian |  |  |
| `obsidian_search_simple` | read | read:obsidian |  |  |
| `obsidian_search_structured` | read | read:obsidian |  |  |
| `obsidian_read_note` | read | read:obsidian |  |  |
| `obsidian_list_vault` | read | read:obsidian |  |  |
| `obsidian_get_document_map` | read | read:obsidian |  |  |
| `obsidian_get_note_metadata` | read | read:obsidian |  |  |
| `obsidian_get_active_file` | read | read:obsidian |  |  |
| `obsidian_get_periodic_note` | read | read:obsidian |  |  |
| `obsidian_get_tags` | read | read:obsidian |  |  |
| `obsidian_list_commands` | read | read:obsidian |  |  |
| `obsidian_write_note` | destructive | write:obsidian |  | create or overwrite: overwrite loses the old note |
| `obsidian_append_note` | write | write:obsidian |  |  |
| `obsidian_patch_note` | write | write:obsidian |  |  |
| `obsidian_delete_note` | destructive | write:obsidian |  | permanently deletes a note |
| `obsidian_move_note` | write | write:obsidian |  |  |
| `obsidian_execute_command` | write | write:obsidian |  | runs an arbitrary Obsidian command |
| `obsidian_open_file` | write | write:obsidian |  | creates the file if missing |
| `obsidian_sync_status` | read | read:obsidian |  |  |
| `obsidian_sync_trigger` | write | write:obsidian |  |  |
| `obsidian_sync_conflicts` | read | read:obsidian |  |  |
| `obsidian_sync_resolve_conflict` | destructive | write:obsidian |  | discards one version |
| `oz_skill__*` | read | none |  | bridge tool, one per installed skill when OZ_SKILL_TOOLS=per-skill; same as oz_skill_read |
| `skill_*` | execute | execute:skills |  | one tool per installed skill; runs a server-side handler. Hidden by default where it returns no text (OmniRoute < 3.8.56): OZ_SHOW_UPSTREAM_SKILL_TOOLS |
| `oz_chat` | execute | none |  | bridge tool: POST {proxy}/chat/completions with the API key; input_files reads and output_file writes local files inside the allowed folders only |
| `oz_models` | read | none |  | bridge tool: GET {proxy}/models |
| `oz_skill_list` | read | none |  | bridge tool: installed skills from the Local Corpus index.json (needs read:local-corpus) or OmniRoute 3.8.56+ skill_* tools |
| `oz_skill_read` | read | none |  | bridge tool: a skill's SKILL.md or linked file, paged through local_corpus_read; prefers OmniRoute 3.8.56+ skill_* text |
| `oz_status` | read | none |  | bridge tool: connection report (addresses, which keys are set, GET {proxy}/models, last MCP connect result); listed in every profile, including none |
| `oz_profile` | read | none |  | bridge tool: provider plans from the local profile file, the PROVIDER_PLANS setting and GET {proxy}/models |
| `oz_profile_set` | write | none |  | bridge tool: writes only the local profile file, never the server, so it is offered in every profile except none (like all bridge tools); call it only after the user states the plan |
| `oz_worklog` | write | none |  | bridge tool: writes only local work logs in .oz-work/, never the server, so it is offered in every profile except none |
| `oz_selftest` | execute | none |  | bridge tool: one PASS, FAIL or SKIP line per check; sends one short prompt to one model; listed in every profile, including none |
