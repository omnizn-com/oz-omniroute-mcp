# Troubleshooting

Start with `oz_status`: the agent can call it any time, it is listed in every tool profile even when the address is wrong or MCP failed, and it reports the server address and URLs in use, which keys are set (never their values), the `/v1/models` result, the MCP connection state with the fix, and how many gateway tools are visible. `oz_status {"reconnect": true}` retries MCP after a fix.

For a full check, use the bridge's `doctor` command (`node "<plugin folder>/server/oz-omniroute-mcp.mjs" doctor`). It checks each URL and each key against what it is for (`/v1/models` for the API key, MCP `initialize` for the MCP key, one harmless management read for the management key), the MCP transport, tool counts per profile, latency, and warns about plain `http://` off-machine. Keys are masked in its output. Chat cannot validate a key: some servers accept chat with any key.

Behaviour below was seen on OmniRoute 3.8.54–3.8.55 or read in its source; other gateways differ.

## Contents
- The three keys
- Symptom table
- Error text reference
- When to involve the user

## The three keys

Set by the user in the plugin settings or the bridge's `setup` command; full guide in [API keys](https://github.com/omnizn-com/oz-omniroute-mcp/blob/main/docs/API-KEYS.md).

| Setting | Used for | Notes |
|---|---|---|
| API key | Proxy (chat, models) and, unless a separate MCP key is set, MCP tools | Create it in the OmniRoute dashboard under API Keys with `mcp:connect` plus the `read:*` scopes. Do not use a manage key here. |
| Separate MCP key (optional) | MCP tools only | Blank reuses the API key. |
| Management key (optional) | Only the five management-only read tools, `omniroute_get_health` and `limits apply` | Opened in its own session; never used for write tools. Masked everywhere. |

`doctor` reports which keys are set and checks each one.

## Symptom table

| Symptom | Likely cause | Fix |
|---|---|---|
| `oz_*` tools are listed but no `omniroute_*` tools, with no error shown | The MCP connection failed: wrong address or port, MCP disabled, `LOCAL_ONLY`, or the key lacks `mcp:connect` | Call `oz_status`; its MCP section names the cause and the fix. |
| 401 on `/v1/models` or `oz_models` | API key missing, wrong, expired or disabled; or the server requires API keys | Check the key in the gateway's API Keys page; rerun the bridge's `setup` command. |
| Chat works with a bad key but models fails | Server lets anonymous chat through (`REQUIRE_API_KEY` off) | Nothing broken; validate keys with `doctor`, not with chat. |
| 401 `AUTH_001` on `/api/mcp/*` | No key sent to MCP | Set the API key (or a separate MCP key) in the plugin settings. |
| 403 "API key lacks 'mcp:connect' (or 'manage') scope" | The key used for MCP (the API key, unless a separate MCP key is set) cannot connect | Add `mcp:connect` plus the needed `read:*` scopes to the key, or set a separate MCP key. |
| 403 "Invalid management token" | Tool needs a manage key (`list_combos`, `check_quota`, `cost_report`, `radar_catalog`, `cache_stats`) | Expected on a limited key. The user may set the optional Management key in the plugin settings; otherwise skip the tool. Never ask for a key in chat. |
| Tool result: error mentioning "Insufficient MCP scopes" / scope | Key lacks that tool's scope (arrives as a tool error, HTTP 200) | Add the named scope to the key, or use another tool. |
| 403 `LOCAL_ONLY` | MCP is limited to local callers | Admin turns on remote MCP access for keys with `mcp:connect` (local-only bypass). |
| 403 `INVALID_ORIGIN` | Client sent a browser `Origin` header | Use the stdio bridge (sends none) or set the server's public base URL. |
| 400 "MCP transport is set to "sse", not "streamable-http"" (or the reverse) | Client used the other MCP path | Set mode to `auto`, or point the MCP URL at the active path (`/api/mcp/stream` or `/api/mcp/sse`). |
| 503 "MCP server is disabled" | MCP off on the server | Admin enables it on the Endpoints page. |
| 404 "Unknown Mcp-Session-Id" | Session expired (5 min idle) or server restarted | Bridge re-initializes and retries once. If the client shows the error, reconnect the MCP server. |
| Calls fail after another agent connected | Server in "sse" mode shares one session; a new client resets it | Admin switches MCP transport to streamable-http (one session per client). |
| Timeout on chat | Slow combo (`auto/best-free` timed out on the test server) or rate-limited free providers | Use a tested combo or a specific model; set fallbacks; keep timeout ≥ 120 s. |
| Timeout on web fetch or search | Upstream limit is 60 s | Retry once; try a simpler page or another provider. |
| Empty `content`, `finish_reason: length` | Reasoning used the whole `max_tokens` | `oz_chat` retries once with more room and low effort, then returns the reasoning text. Raise `max_tokens` to 4096–8192 or lower `reasoning_effort`. |
| Empty `content`, `finish_reason: content_filter` | Provider safety block (Gemini) | Rephrase or use another provider. |
| 400 from Groq about `reasoning_format` | Sent to gpt-oss, or `raw` with JSON or tools | Use `include_reasoning` for gpt-oss; `parsed` or `hidden` for others. |
| Gemini `MALFORMED_FUNCTION_CALL` or schema error | `additionalProperties`, `$schema`, or empty-object tool | Simplify the schema; add a dummy optional property. |
| 429 | Provider or gateway rate limit | Wait for `Retry-After`; back off; spread load. See [limits.md](limits.md). |
| 402 from OpenRouter on a free model | Negative account balance | Admin tops up or removes the route. |
| Cloudflare errors after a busy day | Daily neuron budget used | Wait until 00:00 UTC or use another provider. |
| 503 from AI Horde | No volunteer worker for that model | Use another model. |
| 404 `model_not_found` | Id changed, not on this key, or retired | List models again; pick a current id. |
| Fewer models than expected | Key limited to some models or combos; catalog differs per key | Expected. Admin can widen the key. |
| Tools missing right after a server restart | `skill_*` and some other tools load late | Reconnect the MCP server after a minute. |
| Expected tool missing at any time | Outside the tool profile, denied by allow/deny lists, or not on this server version | Check the profile; raise it only if the task needs it. |
| MCP tool calls denied in Antigravity `agy` print mode | Print mode cannot ask for tool approval | Run `agy` interactively, or the user adds an allow rule. |
| `omniroute_simulate_route` says "No matching combo found" | Known quirk with user combos on 3.8.55 | Test the combo with a small `oz_chat` call instead. |
| `obsidian_*` fail or `obsidian_check_status` reports not reachable | Obsidian Local REST API not configured on the server | Ignore unless the user uses Obsidian with OmniRoute. |
| `omniroute_agent_skills_get` says "Skill not found" for an installed skill | That tool covers OmniRoute's own agent skills only | Use `oz_skill_list` and `oz_skill_read` for skills installed on the server. |
| `omniroute_skills_list` finds nothing by name | Filter is case-sensitive | Try lower case or a shorter part of the name. |
| Server health shows `cryptography: missing_or_invalid` | Server storage encryption key not set | Server admin task; doesn't affect the agent. |
| `omniroute_get_health` shows `unknown` version/uptime, empty lists, `degraded`, or 403 AUTH_001 "Invalid management token" in its resilience and rate-limit parts | No management key set: those parts need one | The API key is fine. For full details the user can set the optional Management key, or look at the dashboard. |

## Error text reference

- `API key lacks 'manage' scope. Enable it in the API Keys dashboard.`: management route with a normal key.
- `Bad Request: Mcp-Session-Id header is required`: request sent before `initialize`; reconnect.
- `MCP transport error` (500): server-side transport failure; retry, then check server logs.

## When to involve the user

- Any fix that changes keys, scopes or server settings is for the user or admin. Explain the fix; don't attempt it.
- Never ask the user to paste a key into the chat. Keys go into the plugin settings or the bridge's `setup` command.
- If `doctor` passes but a tool still fails, report the exact error text and tool name.
