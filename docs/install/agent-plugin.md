# Portable Agent Plugin (Agent Plugins 1.0 layout)

Download: the `oz-omniroute-agent-plugin` folder. It works with clients that read the Agent Plugins 1.0 layout:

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

   It asks for the server address, shows the API, stream and SSE URLs it derived so you can edit them, asks for the keys, tests them, and saves a config file: `%APPDATA%\oz-omniroute-mcp\config.json` on Windows, `~/.config/oz-omniroute-mcp/config.json` elsewhere. Which key to use: [API keys](/docs/API-KEYS.md).
3. Restart the client.

Instead of `setup`, you can set `OZ_BASE_URL` and `OZ_API_KEY` (plus optional `OZ_MCP_KEY`, `OZ_MANAGE_KEY`) in the shell that starts the client. This works only if the client passes its environment to MCP servers.

## Check it

```sh
node "<plugin folder>/server/oz-omniroute-mcp.mjs" doctor
```

## Uninstall

Remove the plugin with your client. Delete the config file to remove the saved keys.

## Problems

- Only `oz_chat` and `oz_models` appear: the API key lacks `mcp:connect`, or the separate MCP key is wrong. Run `setup` again or run `doctor`.
- The bridge cannot find its config: the client removed `APPDATA` or `HOME` from the environment. Set `OZ_CONFIG` to the config file path, or use the client's own installer.
- Plugin updates change `${PLUGIN_ROOT}`. The config file lives outside it, so settings survive updates.

More: [Troubleshooting](/docs/troubleshooting.md). Status on this platform: [TESTED-VERSIONS.md](/docs/TESTED-VERSIONS.md).
