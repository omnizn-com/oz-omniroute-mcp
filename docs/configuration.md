# Configuration

The bridge reads each setting from two places, in this order:

1. An environment variable (`OZ_...`). Plugin settings dialogs set these for you.
2. The config file written by `setup`.

The first value found wins. Empty values, a single `-`, and unfilled placeholders such as `${user_config.x}` count as unset.

Config file location:

| System | Path |
|---|---|
| Windows | `%APPDATA%\oz-omniroute-mcp\config.json` |
| macOS, Linux | `$XDG_CONFIG_HOME/oz-omniroute-mcp/config.json`, else `~/.config/oz-omniroute-mcp/config.json` |

Set `OZ_CONFIG` to use another path. On macOS and Linux, `setup` saves the file readable only by you (mode 0600).

## Connection

| Variable | File key | Meaning |
|---|---|---|
| `OZ_BASE_URL` | `baseUrl` | Server address: IP, `host:port` or URL. A bare host gets `http://` and port 20128. |
| `OZ_PROXY_URL` | `proxyUrl` | Override for the API URL. Default `<address>/v1`. |
| `OZ_MCP_URL` | `mcpUrl` | Override for the MCP stream URL. Default `<address>/api/mcp/stream`. |
| `OZ_SSE_URL` | `sseUrl` | Override for the MCP SSE URL. Default `<address>/api/mcp/sse`. |
| `OZ_MCP_MODE` | `mcpMode` | `auto` (default), `stream` or `sse`. |

## Keys

See [API keys](API-KEYS.md) for which key to create.

| Variable | File key | Meaning |
|---|---|---|
| `OZ_API_KEY` | `apiKey` | Chat and model list. Also used for MCP unless `OZ_MCP_KEY` is set. |
| `OZ_MCP_KEY` | `mcpKey` | Optional separate key for MCP. |
| `OZ_MANAGE_KEY` | `manageKey` | Optional. Only for the five management-only read tools and `limits apply`. |

## Tools

| Variable | File key | Meaning |
|---|---|---|
| `OZ_TOOL_PROFILE` | `toolProfile` | `read` (default), `standard`, `admin`, `full` or `none`. See [tool classes](tool-classes.md). |
| `OZ_TOOL_ALLOW` | `toolAllow` | Comma list of globs to add, for example `omniroute_web_search,notion_*`. |
| `OZ_TOOL_DENY` | `toolDeny` | Comma list of globs to hide. Deny always wins. |
| `OZ_SKILL_TOOLS` | `skillTools` | `catalog` (default), `per-skill` or `off`. |
| `OZ_SHOW_UPSTREAM_SKILL_TOOLS` | `showUpstreamSkillTools` | `auto` (default), `show` or `hide`. |
| `OZ_STRIP_ADDITIONAL_PROPERTIES` | `stripAdditionalProperties` | `1` to remove `additionalProperties` from tool schemas, for agents that reject it. |

## Chat

| Variable | File key | Meaning |
|---|---|---|
| `OZ_DEFAULT_MODEL` | `defaultModel` | Model for `oz_chat` when a call names none. |
| `OZ_FALLBACK_MODELS` | `fallbackModels` | Comma list tried in order after a timeout, 429 or 5xx. |
| `OZ_CHAT_BUDGET_MS` | `chatBudgetMs` | Time limit for one `oz_chat` call, fallbacks included. Default 110000. |

## Limits and logs

| Variable | File key | Meaning |
|---|---|---|
| `OZ_TIMEOUT_MS` | `timeoutMs` | Per tool call and per chat model. Default 120000, minimum 1000. |
| `OZ_MAX_RESPONSE_BYTES` | `maxResponseBytes` | Largest MCP response the bridge reads. Default 8388608. |
| `OZ_MAX_RESULT_BYTES` | `maxResultBytes` | Most tool result text passed to the agent. Default 262144. |
| `OZ_LOG_LEVEL` | `logLevel` | `error`, `warn`, `info` (default) or `debug`. Logs go to stderr. Keys are masked. |

## Example file

```json
{
  "baseUrl": "192.168.1.10:20128",
  "apiKey": "<your API key>",
  "toolProfile": "read",
  "defaultModel": "<model id>",
  "fallbackModels": ["<model id>", "<model id>"]
}
```

Run `node <path>/oz-omniroute-mcp.mjs doctor` to see the URLs and keys the bridge uses, and which settings came from the environment or the file. Keys are masked. `setup --dry-run --print-env` shows the settings `setup` would save, also with keys masked.
