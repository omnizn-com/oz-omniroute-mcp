# oz-omniroute-mcp

The bridge program of OZ OmniRoute MCP Client, by OmniZen Apps (https://apps.omnizn.com). It is a stdio MCP server and a command-line tool. Agents start it with `serve`; you run `setup` and `doctor` yourself.

Unofficial. Made by OmniZen Apps; not affiliated with or endorsed by the OmniRoute project.

What `serve` does:

- Connects to the OmniRoute MCP gateway (`/api/mcp/stream` or `/api/mcp/sse`, chosen automatically) and reconnects when the server drops the session.
- Shows only the tools your tool profile allows. The default profile is read-only.
- Adds `oz_chat` and `oz_models`, which use the server's OpenAI-compatible API (`/v1`) with fallback models.
- Adds `oz_status` and `oz_selftest` to check the connection, `oz_profile` and `oz_profile_set` for provider plans, and `oz_worklog` for task logs.
- Makes the server's installed skills readable through `oz_skill_list`, `oz_skill_read`, MCP prompts and resources. See [Installed skills](../../docs/installed-skills.md).
- Sends the five management-only read tools and the health tool through a separate session when a management key is set.
- Turns server errors into exact fixes.

Needs Node.js 20 or later. Logs go to stderr. Keys are masked in logs, `doctor` output and tool results. Text from third parties (web results, skill text, files) is marked off with a random id so it cannot pose as bridge output.

## Commands

| Command | What it does |
|---|---|
| `serve [--config FILE]` | Run as a stdio MCP server. Agents use this. |
| `setup` | Ask for the server address, show the derived URLs to edit, ask for the keys, test them, and save the config file. |
| `setup --non-interactive --base-url ADDR [...]` | Scripted setup. Keys come from the environment or from `--keys-stdin`. Run `help` for all options. |
| `doctor [--json] [--config FILE]` | Check the URLs, keys, transport and tools. Prints a fix for each problem. Exits with code 1 on failure. |
| `selftest [--model ID] [--json] [--config FILE]` | Print one PASS, FAIL or SKIP line per feature. Sends one short prompt to a model. |
| `limits show [--provider P] [--json]` | Show the free-tier limits data that ships with the skill. |
| `limits apply --connection ID --provider P [--yes]` | Print the request that sets those limits on a provider connection. Sends it only with `--yes` and a management key. |
| `version`, `help` | Print the version or the help text. |

Keys are never accepted as command-line arguments.

## Settings

Every setting can come from an `OZ_*` environment variable or from the config file. See [Configuration](../../docs/configuration.md) for the full list and [API keys](../../docs/API-KEYS.md) for which key to use. Tool classes for every known OmniRoute tool: [tool-classes.md](../../docs/tool-classes.md).

To add the bridge to an agent by hand, use command `node` with args `["<absolute path>/oz-omniroute-mcp.mjs", "serve"]`. On Windows, use the full path to `node.exe` if the agent cannot find `node`.

## Development

```sh
npm run build            # compile to dist/
npm run bundle           # single-file bundle in bundle/
npm test                 # vitest
npm run typecheck        # source and tests
npm run gen:tool-classes # regenerate docs/tool-classes.md after editing src/classify.ts
```

See [CONTRIBUTING.md](../../CONTRIBUTING.md).
