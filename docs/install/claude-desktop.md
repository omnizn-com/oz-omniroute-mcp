# Claude Desktop (extension)

Download: `oz-omniroute-<version>.mcpb`, a Claude Desktop extension file. `oz-omniroute-claude-desktop-<version>.zip` holds the same files unpacked.

## Install

1. Open Claude Desktop **Settings**, then **Extensions** (in newer versions **Desktop app**, **Extensions**, **Manage**).
2. Choose **Advanced settings**, then **Install Extension**, and pick the `.mcpb` file. Dragging the file onto the Extensions page also works. The extension's name ends with its version, so you can see which one is installed.
3. Fill in the settings dialog: server address, API key, separate MCP key (optional), management key (optional), provider plans (optional), and optional URL overrides, transport mode, tool profile and models. Leave an optional field blank to use its default. Which key to use: [API keys](../API-KEYS.md).
4. Enable the extension.

Claude Desktop ships with Node.js for extensions. You need your own Node.js 20 or later only to run `doctor` or `setup` in a terminal.

The extension format has no skills, so the usage guide ships as documents inside the extension, in `docs/oz-omniroute-guide/`. To give Claude the guide as a skill, use the [Claude Code plugin](claude-code.md).

## Check it

- Press **+** next to the message box and pick "Run the OZ OmniRoute self-test" under OZ OmniRoute MCP Client, or ask for it in words. It prints one PASS, FAIL or SKIP line per feature. More: [Getting started](../getting-started.md#1-run-the-self-test).
- Ask Claude to call `oz_models`.
- In a terminal, run the bridge from the unpacked folder:

  ```sh
  node "<path>/oz-omniroute-claude-desktop/server/oz-omniroute-mcp.mjs" doctor
  ```

  The terminal does not see the values in Claude Desktop's dialog. Run `setup` with the same program first, or set the `OZ_*` variables in that terminal.

## Uninstall

Remove the extension on the Extensions page. A config file written by `setup` stays until you delete it (paths in [Install guides](README.md#the-settings)).

## Problems

- The extension shows an error: open its entry on the Extensions page and read the log, then run `doctor`.
- No `omniroute_*` tools appear, only `oz_*` tools: ask the agent to call `oz_status`, which names the cause and the fix. Common causes: a wrong address or port, MCP disabled on the server, or an API key without `mcp:connect`.
- Tools that change things are missing: the tool profile is `read` by default. Raise it in the extension settings only if you need to.

More: [Troubleshooting](../troubleshooting.md). Status on this platform: [TESTED-VERSIONS.md](../TESTED-VERSIONS.md).
