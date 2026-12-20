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
| `OZ_MCP_KEY` | `mcpKey` | Optional separate key for MCP. A value equal to `OZ_API_KEY` counts as reuse. |
| `OZ_MANAGE_KEY` | `manageKey` | Optional. Only for the five management-only read tools, the details in `omniroute_get_health`, and `limits apply`. Ignored, with a warning, when it equals the MCP key. |

## Provider plans

The same provider behaves differently by plan. For example, a Google account on a consumer plan such as Google AI Pro, used through Antigravity or Gemini CLI, may see only a few models with a large quota, while a free Gemini API key sees more models with small limits, and Google may use its prompts to improve its products. The bridge keeps the plan per provider so the agent can apply the right limits and privacy rules.

| Variable | File key | Meaning |
|---|---|---|
| `OZ_PROVIDER_PLANS` | `providerPlans` | Optional. `provider=plan` or `provider=plan:plan name`, separated by commas. Plans: `free`, `paid`, `bundled` (a consumer or team subscription used through a client login), `unknown`. Example: `google=bundled:Google AI Pro, groq=free, openrouter=free`. In the file, a string or a list. |

Provider ids are the prefixes in model ids, in lower case. Some names are mapped to one id: `gemini`, `antigravity`, `agy` and `gemini-cli` to `google`; `kilocode` to `kilo`; `cloudflare-ai` to `cloudflare`. `github` stays separate from `github-models`, because in OmniRoute it means GitHub Copilot.

The agent also keeps a local profile per server, through two bridge tools:

- `oz_profile` shows the plan for each provider and lists the providers in this key's model list whose plan is unknown. It only reads.
- `oz_profile_set` saves the plan for one provider after you state or confirm it. It writes only the profile file, never the server, so it is offered in the default `read` tool profile.

Where a plan comes from, highest first:

1. An entry you confirmed, saved by `oz_profile_set`.
2. The `OZ_PROVIDER_PLANS` setting.
3. Detected: the provider appears in the model list. The plan stays `unknown`. The bridge never guesses a plan.

OmniRoute does not tell an API key which plan each provider connection is on, so detection finds only which providers are present.

Profile file: `profiles/<host>_<port>.json` in the config file's folder, for example `~/.config/oz-omniroute-mcp/profiles/192.168.1.10_20128.json`. It is private to your user account (mode 0600 on macOS and Linux) and stays on your machine. It holds no keys: `oz_profile_set` refuses text that looks like a key. Delete the file to start over.

## Tools

| Variable | File key | Meaning |
|---|---|---|
| `OZ_TOOL_PROFILE` | `toolProfile` | `read` (default), `standard`, `admin`, `full` or `none`. See [tool classes](tool-classes.md). |
| `OZ_TOOL_ALLOW` | `toolAllow` | Comma list of globs to add, for example `omniroute_web_search,notion_*`. |
| `OZ_TOOL_DENY` | `toolDeny` | Comma list of globs to hide. Deny always wins. |
| `OZ_SKILL_TOOLS` | `skillTools` | `catalog` (default), `per-skill` or `off`. |
| `OZ_SHOW_UPSTREAM_SKILL_TOOLS` | `showUpstreamSkillTools` | `auto` (default), `show` or `hide`. |
| `OZ_SKILL_PROMPTS` | `skillPrompts` | `on` (default) or `off`. One MCP prompt per installed skill. The Claude Desktop extension sets `off`. |
| `OZ_STRIP_ADDITIONAL_PROPERTIES` | `stripAdditionalProperties` | `1` to remove `additionalProperties` from tool schemas, for agents that reject it. |

## Chat

| Variable | File key | Meaning |
|---|---|---|
| `OZ_DEFAULT_MODEL` | `defaultModel` | Model for `oz_chat` when a call names none. |
| `OZ_FALLBACK_MODELS` | `fallbackModels` | Comma list tried in order after a timeout, 429 or 5xx. |
| `OZ_CHAT_BUDGET_MS` | `chatBudgetMs` | Time limit for one `oz_chat` call, fallbacks included. Default 110000. |

## Files, conversations and work logs

`oz_chat` can send text files (`input_files`) and save the reply (`output_file`). `oz_worklog` keeps task logs in `.oz-work/`. Both work in every tool profile except `none` and never change the server.

| Variable | File key | Meaning |
|---|---|---|
| `OZ_FILE_ROOTS` | `fileRoots` | Folders these tools may use: full paths, separated by commas or semicolons. `off` turns file access off. Default: the project folder the agent works in. |
| `OZ_FILE_MAX_BYTES` | `fileMaxBytes` | Largest input file. Default 262144. |
| `OZ_FILES_MAX_TOTAL` | `filesMaxTotal` | All input files of one call. Default 1048576. |

**File contents go to the chosen model's provider**, and to a fallback model's provider if the first one fails. Some providers train on prompts; see the [provider pages](providers/README.md).

- The default folder is the project folder that Claude Code names, else the folder the app started the plugin in. If that is your home folder, a drive root or a system folder, file access stays off until you set `OZ_FILE_ROOTS`. Expect this in Claude Desktop.
- A path must end up inside an allowed folder after links are followed.
- Refused by name: `.env*`, `*.env`, `*.pem`, `*.key` and other key stores, SSH keys, names with "credentials" or "secret", `.git/`, `.ssh/`, `.aws/` and `node_modules/`.
- Refused by content: binary files and files with text that looks like a key or password. The message gives the line, not the text. This finds known key shapes only. It does not find customer or personal data.
- `output_file` never replaces a file unless the call says `overwrite: true`. It cannot write into folders that start with a dot, except `.oz-work/`. It also refuses files that builds, tests or agents load by name (such as `package.json`, `Makefile`, `conftest.py` or `AGENTS.md`), and it does not replace existing scripts.

**Conversations.** Each `oz_chat` answer has a `conversation_id`. A call with that id and a new prompt sends the whole history again, so it costs tokens each time, and changing the model sends the history to the new provider. The plugin keeps up to 20 conversations in memory, for 30 idle minutes, up to 200 KB each. It drops file contents first, then the oldest turns, and says so. `end: true` clears one.

**Work logs.** One Markdown file per task: `.oz-work/YYYY-MM-DD-<task>.md` in the first allowed folder. Key-like text is removed before writing. In a git repository the plugin adds `.oz-work/` to `.gitignore`. The files stay until you delete them.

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

Run `node "<path>/oz-omniroute-mcp.mjs" doctor` to see the URLs and keys the bridge uses, and which settings came from the environment or the file. Keys are masked. `setup --dry-run --print-env` shows the settings `setup` would save, also with keys masked.
