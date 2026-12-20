# Portable Agent Plugin (Agent Plugins 1.0 layout)

Download `oz-omniroute-agent-plugin-<version>.zip` and unzip it. You get the folder `oz-omniroute-agent-plugin`. It works with clients that read the Agent Plugins 1.0 layout:

```
plugin.json   mcp.json   skills/oz-omniroute-guide/   server/oz-omniroute-mcp.mjs
```

`mcp.json` starts `node ${PLUGIN_ROOT}/server/oz-omniroute-mcp.mjs serve` over stdio as the server `oz-omniroute`. The layout has no settings dialog, so the plugin stores no address or key.

## Install

1. Install the folder with your client's plugin command. Client guides: [Codex](codex.md), [Hermes](hermes.md), [Antigravity](antigravity.md).
2. Run once:

   ```sh
   node "<plugin folder>/server/oz-omniroute-mcp.mjs" setup
   ```

   It asks for the server address, shows the API, stream and SSE URLs it derived so you can edit them, asks for the keys, tests them, and saves a config file: `%APPDATA%\oz-omniroute-mcp\config.json` on Windows, `~/.config/oz-omniroute-mcp/config.json` elsewhere. Which key to use: [API keys](../API-KEYS.md).
3. Restart the client.

Instead of `setup`, you can set `OZ_BASE_URL` and `OZ_API_KEY` (plus optional `OZ_MCP_KEY`, `OZ_MANAGE_KEY`) in the shell that starts the client. This works only if the client passes its environment to MCP servers.

## Check it

Ask the agent: "Run the OZ OmniRoute self-test". It prints one PASS, FAIL or SKIP line per feature. More: [Getting started](../getting-started.md#1-run-the-self-test). Or check the connection in a terminal:

```sh
node "<plugin folder>/server/oz-omniroute-mcp.mjs" doctor
```

## Uninstall

Remove the plugin with your client. Delete the config file to remove the saved keys.

## Problems

- No `omniroute_*` tools appear, only `oz_*` tools: ask the agent to call `oz_status`, which names the cause and the fix. Common causes: a wrong address or port, MCP disabled on the server, or an API key without `mcp:connect`. Run `setup` again or run `doctor`.
- The bridge cannot find its config: the client removed `APPDATA` or `HOME` from the environment. Set `OZ_CONFIG` to the config file path, or use the client's own installer.
- Plugin updates change `${PLUGIN_ROOT}`. The config file lives outside it, so settings survive updates.

More: [Troubleshooting](../troubleshooting.md). Status on this platform: [TESTED-VERSIONS.md](../TESTED-VERSIONS.md).
