# Claude Code and Cowork

Download `oz-omniroute-claude-code-<version>.zip` and unzip it. You get the folder `oz-omniroute-claude-code`. It is a local plugin marketplace named `omnizen-apps` with two plugins:

| Plugin | For | Settings |
|---|---|---|
| `oz-omniroute` | Claude Code | Claude Code asks for them when you enable the plugin. Change them later in `/plugin`. |
| `oz-omniroute-cowork` | Cowork | Cowork does not ask. Run `setup` once (below). |

Keep the folder where it is after you install: Claude Code runs the plugin from it.

## Install in Claude Code

In a terminal:

```sh
claude plugin marketplace add "<path>/oz-omniroute-claude-code"
claude plugin install oz-omniroute@omnizen-apps
```

Or inside a Claude Code session: `/plugin marketplace add <path>/oz-omniroute-claude-code`, then `/plugin install oz-omniroute@omnizen-apps`, then `/reload-plugins`.

Claude Code then asks for the settings: server address, API key, separate MCP key (optional), management key (optional), provider plans (optional), and optional URL overrides, transport mode, tool profile and models. Leave an optional field blank to use its default. Claude Code stores the keys as sensitive values. Which key to use: [API keys](../API-KEYS.md).

## Check it

- Type `/oz-omniroute:selftest`. It prints one PASS, FAIL or SKIP line per feature. More: [Getting started](../getting-started.md#1-run-the-self-test).
- In a session, `/mcp` should list `oz-omniroute` as connected.
- Ask Claude to call `oz_models`.
- In a terminal: `node "<path>/oz-omniroute-claude-code/plugins/oz-omniroute/server/oz-omniroute-mcp.mjs" doctor`. The terminal does not see the values you typed into Claude Code, so run `setup` with the same program first, or set the `OZ_*` variables in that terminal.

## Cowork

Cowork does not ask for plugin settings, so `oz-omniroute-cowork` has none. It reads the bridge config file instead.

1. Zip the `plugins/oz-omniroute-cowork` folder.
2. In Cowork, open **Customize**, then **Plugins**, **Add**, **Upload plugin**, and pick the zip.
3. On the same computer, run once:

   ```sh
   node "<path>/oz-omniroute-claude-code/plugins/oz-omniroute-cowork/server/oz-omniroute-mcp.mjs" setup
   ```

Local MCP servers work only when the Cowork session runs on your computer. The [Claude Desktop extension](claude-desktop.md) is the other option: it has its own settings dialog.

## Uninstall

```sh
claude plugin uninstall oz-omniroute@omnizen-apps
claude plugin marketplace remove omnizen-apps
```

The config file written by `setup` stays. Delete it to remove the saved keys (paths in [Install guides](README.md#the-settings)).

## Problems

- No `omniroute_*` tools appear, only `oz_*` tools: ask the agent to call `oz_status`, which names the cause and the fix. Common causes: a wrong address or port, MCP disabled on the server, or an API key without `mcp:connect`. Run `doctor`.
- A tool explains that it needs a management key: set the optional management key, or skip that tool.
- `node` is not found: install Node.js 20 or later and restart Claude Code.

More: [Troubleshooting](../troubleshooting.md). Tested versions: [TESTED-VERSIONS.md](../TESTED-VERSIONS.md).
