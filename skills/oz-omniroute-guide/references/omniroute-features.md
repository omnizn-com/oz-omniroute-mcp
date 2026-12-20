# OmniRoute features worth using (OmniRoute)

These need an OmniRoute server. Tool names and behaviour were checked on OmniRoute 3.8.54 and 3.8.55. Every tool with its class, scope and key: [tools.md](tools.md).

## Inspect before you spend

| Tool | Gives | Notes |
|---|---|---|
| `omniroute_explain_route` | Why a request would route where it does | Read-only. Use it before a large batch. |
| `omniroute_simulate_route` | A dry run of routing for a model or combo | Answered "No matching combo found" for a working user combo on 3.8.55. That is not proof the combo is broken. |
| `omniroute_best_combo_for_task` | A suggested combo for a task type | A suggestion. Check its privacy before use. |
| `omniroute_get_provider_metrics`, `omniroute_get_combo_metrics` | Latency and error rates | Pick providers with headroom. |
| `omniroute_get_health` | Uptime, circuit breakers, rate-limit state | Its resilience and rate-limit parts need the optional management key, and the bridge uses that key when it is set. Without it they show "Invalid management token" or placeholders and the state can read `degraded`: that means "no data", not a fault and not healthy. |

## Combos and `auto/*`

- A combo is a chain of models the admin configured, tried in order or by strategy. `oz_models` lists combos, often with `owned_by: "combo"`.
- `omniroute_list_combos` shows members and strategy. It needs the management key.
- `auto` and `auto/<variant>` pick a model at request time. Documented variants include `auto/coding`, `auto/fast`, `auto/cheap` and category forms such as `auto/coding:fast`. A live server listed `auto/best-coding`, `auto/best-fast`, `auto/cheap` and `auto/best-free` instead. List them before use.
- A key can be blocked from auto combos. A short model list is a key setting, not an error.
- If you cannot see a combo's members, treat it as may-train.

## Quota, cost and free offers

These five tools need the optional management key: `omniroute_list_combos`, `omniroute_check_quota`, `omniroute_cost_report`, `omniroute_radar_catalog`, `omniroute_cache_stats`. On a normal key OmniRoute answers 403 "Invalid management token". With the management key set, the bridge sends only these five and `omniroute_get_health` through it. Without it, the bridge explains why. Tell the user; never ask for a key in chat.

- `omniroute_check_quota`: live provider quotas. Beats [limits.md](limits.md).
- `omniroute_cost_report`: spend so far.
- `omniroute_radar_catalog`: Radar's list of free offers, including ones not connected. Radar data is secondary; see [privacy.md](privacy.md).
- `omniroute_cache_stats`, `omniroute_compression_status`: whether caching and prompt compression are saving tokens.

## Guides and skills on the server

- `omniroute_agent_skills_list` and `omniroute_agent_skills_get` (`id`; text in `markdown.body`) return OmniRoute's own guides on auth, MCP, combos, routing, resilience and compression. Read one before guessing.
- `oz_skill_list` and `oz_skill_read` list and read skills the user installed on the server. Prefer them over the upstream `skill_*` runner tools.
- `omniroute_skills_list` lists installed skills. Its `name` filter is case-sensitive.

## Changing the gateway

Write tools change routing, budgets, combos, caches and memory on a server that may serve other people. Use one only when the user asked for that change. State the change and get a yes. `omniroute_pick_fastest_model` is read-only unless `applyToCombo` is set; then it rewrites a combo.
