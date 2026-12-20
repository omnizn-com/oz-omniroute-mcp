# API keys

This is the one place that explains the plugin's keys. The install guides link here.

The plugin has three key settings. Most people need only the first.

| Setting | Variable | Needed? | Used for |
|---|---|---|---|
| **API key** | `OZ_API_KEY` | Yes, unless your server accepts calls without a key | Chat and the model list (`/v1`), and OmniRoute's MCP tools |
| **Separate MCP key** | `OZ_MCP_KEY` | Optional | MCP tools only. Leave it blank to reuse the API key. |
| **Management key** | `OZ_MANAGE_KEY` | Optional, rarely | Five management-only read tools, the details in `omniroute_get_health`, and `limits apply`. Nothing else. |

Never put a management key in the API key or MCP key field. An agent should not hold a key that can change your server. `doctor` warns when the API key or MCP key has management rights.

## Does MCP need a manage key?

No. On OmniRoute 3.8.55, a normal key with the `mcp:connect` scope and read scopes opens the MCP endpoint, and the same key works for `/v1`. The `manage` scope is needed only for:

- `omniroute_list_combos`, `omniroute_check_quota`, `omniroute_cost_report`, `omniroute_radar_catalog` and `omniroute_cache_stats`. With any other key, OmniRoute answers "Invalid management token".
- The resilience and rate-limit parts of `omniroute_get_health`. The tool works with any key, but without `manage` those parts show "Invalid management token" and the overall state can read `degraded`. That is a missing permission, not a server fault.
- The management API, which `limits apply` uses to write free-tier limits to provider connections.

If a key you were given has `manage` turned on, create a limited key as below and use that.

## Create the key in OmniRoute

1. Open the OmniRoute dashboard (`http://<server>:20128`) and sign in.
2. Open **API Keys** (in some versions **API Manager**, then **API Keys**) and add a key. Name it after the agent that uses it, for example `claude-code-workstation`. Use one key per agent, so you can revoke one without breaking the others.
3. Leave **manage** and **admin** off.
4. Turn on these scopes:
   - `mcp:connect`, which lets the key open the MCP endpoint.
   - The read scopes for the tools you want: `read:health`, `read:models`, `read:combos`, `read:catalog`, `read:quota`, `read:usage`, `read:tools`, `read:cache`, `read:compression`, `read:radar`, `read:skills`, `read:local-corpus`, `read:memory`, `read:plugins`, `read:gamification`, `read:notion`, `read:obsidian`. Skip any you do not need.
   - Leave `read:proxies` off unless you need it. It can reveal upstream proxy addresses.
   - Leave every `write:*` and `execute:*` scope off for the default read-only profile. Add `execute:search`, `execute:completions` or `execute:skills` only if you set the plugin's tool profile to `standard`.
5. Optional: limit the key to some models or combos, set a daily spending limit, or set rate limits.
6. Save. OmniRoute shows the secret **once**. Copy it into the plugin's **API key** setting or your password manager. Do not paste it into a chat.

Scopes have no hierarchy: `read:combos` does not include `read:models`. If a tool answers "Insufficient MCP scopes", add the scope it names to the key.

## Separate keys for chat and MCP

One key for both is the default and the simplest set-up. Split them only if you want separate usage tracking, limits or revocation.

- A key **without** `mcp:connect` cannot open the MCP endpoint (OmniRoute answers 403). It is a chat-only key. Put it in **API key** and a second key with `mcp:connect` in **Separate MCP key**.
- Some valid keys may chat but not list models (OmniRoute answers 401 on `/v1/models`). `doctor` reports this as a warning when MCP accepts the same key. To allow the list, add `read:models` or the `/v1/models` endpoint to the key.
- If OmniRoute's `REQUIRE_API_KEY` setting is off, `/v1` accepts any key or none. `doctor` tells you when this is the case.

## Check the key

```sh
node "<plugin folder>/server/oz-omniroute-mcp.mjs" doctor
```

It reports which keys are set (never their values), whether chat, the model list and MCP answer, how many tools the key can see, and whether the key has more rights than it needs.

## Management key (optional)

Fill this in only if you want the five management-only read tools above, full health details, or `limits apply`. Create it the same way with **manage** turned on. The plugin opens a separate session with it for those five read tools and `omniroute_get_health` only. Write tools never use it.

## Other proxies

The chat tools work with any OpenAI-compatible proxy. Use the key that proxy issues as the API key. The MCP part needs whatever Bearer token that server's MCP endpoint accepts.
