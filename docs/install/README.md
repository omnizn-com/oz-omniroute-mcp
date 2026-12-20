# Install guides

Download the file for your agent from the [Releases page](https://github.com/omnizn-com/oz-omniroute-mcp/releases). `<version>` stands for the release number, for example `0.3.3`. Unzip a `.zip` first: it holds one folder with the same name without the version, and the guides use that folder. You can also build the folders yourself into `dist/plugins/` (`npm ci`, then `npm run build:plugins`; see [Contributing](../../CONTRIBUTING.md)).

| Agent | Guide | Download | How settings are entered |
|---|---|---|---|
| Claude Code | [claude-code.md](claude-code.md) | `oz-omniroute-claude-code-<version>.zip` | Claude Code asks when you enable the plugin |
| Claude Cowork | [claude-code.md#cowork](claude-code.md#cowork) | `oz-omniroute-claude-code-<version>.zip` | Run `setup` once |
| Claude Desktop | [claude-desktop.md](claude-desktop.md) | `oz-omniroute-<version>.mcpb` | Settings dialog |
| Antigravity and `agy` | [antigravity.md](antigravity.md) | `oz-omniroute-antigravity-<version>.zip` | Setup dialog |
| OpenAI Codex | [codex.md](codex.md) | `oz-omniroute-codex-<version>.zip` | Run `setup` once |
| OpenCode | [opencode.md](opencode.md) | `oz-omniroute-opencode-<version>.zip` | Run `setup` once, or environment variables |
| Hermes Agent | [hermes.md](hermes.md) | `oz-omniroute-hermes-<version>.zip` | Run `setup` once, or `~/.hermes/.env` |
| Other Agent Plugins 1.0 clients | [agent-plugin.md](agent-plugin.md) | `oz-omniroute-agent-plugin-<version>.zip` | Run `setup` once |

Check [Before you start](../../README.md#before-you-start) first: OmniRoute must have MCP turned on, and remote access allowed if the agent runs on another machine.

## The settings

Every dialog and the `setup` command ask in this order:

1. **Server address**: an IP, `IP:port`, host or URL, for example `192.168.1.10` or `https://gateway.example.com`. A bare host gets `http://` and port 20128. The API (`/v1`), MCP stream (`/api/mcp/stream`) and MCP SSE (`/api/mcp/sse`) URLs fill in from it.
2. **API key**. See [API keys](../API-KEYS.md).
3. **Separate MCP key** (optional). Leave blank to reuse the API key.
4. **Management key** (optional). Leave blank unless you need the five management-only read tools or full health details.
5. **Provider plans** (optional, in the dialogs only). Elsewhere set `OZ_PROVIDER_PLANS`, or tell the agent your plans and it saves them. See [Provider plans](../configuration.md#provider-plans).
6. Optional: URL overrides, MCP transport mode (`auto`), tool profile (`read`), default model, fallback models.

The same settings as environment variables: `OZ_BASE_URL`, `OZ_API_KEY`, `OZ_MCP_KEY`, `OZ_MANAGE_KEY`, `OZ_TOOL_PROFILE`, `OZ_DEFAULT_MODEL`, `OZ_FALLBACK_MODELS`, `OZ_PROVIDER_PLANS`. The full list is in [Configuration](../configuration.md).

`setup` saves them in the config file:

- Windows: `%APPDATA%\oz-omniroute-mcp\config.json`
- macOS and Linux: `~/.config/oz-omniroute-mcp/config.json` (or under `$XDG_CONFIG_HOME`)

Environment variables and dialog values win over the config file.

## The bridge program

Every download contains `server/oz-omniroute-mcp.mjs`, the bridge that the agent starts. You can run it yourself in a terminal:

```sh
node "<plugin folder>/server/oz-omniroute-mcp.mjs" setup    # ask for the settings, test them, save them
node "<plugin folder>/server/oz-omniroute-mcp.mjs" doctor   # check the set-up
node "<plugin folder>/server/oz-omniroute-mcp.mjs" help     # all commands and settings
```

Use the full path in quotes. There is no global `oz-omniroute-mcp` command. If something fails, see [Troubleshooting](../troubleshooting.md).
