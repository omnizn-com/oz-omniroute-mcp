# Tested versions

This is an alpha release, tested on one Windows PC and one OmniRoute server so far.

This page lists what has been tested by hand and what has not. Automated tests run on every change (see [CONTRIBUTING.md](../CONTRIBUTING.md)); they do not replace a test in the real agent.

Last updated: 2026-12-19.

## Test setup

| Component | Version |
|---|---|
| Operating system | Windows 10 |
| Node.js | 24.16.0 |
| OmniRoute server | 3.8.55 (MCP protocol 2025-11-25, streamable-http transport) |

## Results

| Agent | Agent version | Plugin version | Result |
|---|---|---|---|
| Claude Code CLI (terminal) | 2.1.353 | 0.3.4 | Tested. The self-test gave 7 passed, 0 failed. The `gateway-task-owner` subagent completed a task on an earlier build. |
| Claude Desktop extension (`.mcpb`) | app 19.39161.4.0 | 0.3.4 | Tested. The self-test gave 7 passed, 0 failed when asked for in words. Picking it in the **+** menu fails up to 0.3.4; fixed in 0.3.5, not yet tested there. |
| Claude desktop app, Code tab (Claude Code) | app 19.39161.4.0 | 0.3.0 | Connected, and chat with a named model worked. Not tested with 0.3.3 yet. |
| Google Antigravity CLI (`agy`) | 1.6.1 | 0.3.4 | Tested. The self-test gave 7 passed, 0 failed. The setup dialog rejects empty fields; `-` works for optional fields. |
| Google Antigravity desktop | 2.42.0 | 0.3.0 | Chat, the skill list, reading a skill and a management-only read worked. Version 0.3.3 is installed; tool calls with it are not tested yet. |
| OpenAI Codex | | | Not tested. Help wanted. |
| OpenCode | | | Not tested. Help wanted. |
| Hermes Agent | | | Not tested. Help wanted. |
| Other Agent Plugins 1.0 clients | | | Not tested. Help wanted. |

## Help test it

If you run the plugin on any agent, please report the result with the [Tested on form](https://github.com/omnizn-com/oz-omniroute-mcp/issues/new?template=tested_on.yml). It asks for the agent, agent version, operating system, OmniRoute version, plugin version and result. Reports for the "not tested" rows help most.

## Known limitations

Unless a point says otherwise, it comes from the agent's documentation, not from a test. Reports that confirm or correct them are welcome.

- **Codex:** the `source` format of the local plugin marketplace file, and whether Codex passes environment variables to a server started by a plugin. The installer route does not depend on either.
- **Codex:** whether Codex accepts `APPDATA` and `XDG_CONFIG_HOME` in `env_vars`. If not, remove them and run `setup`.
- **Codex, OpenCode:** the Windows config folders (`%USERPROFILE%\.codex`, `%USERPROFILE%\.config\opencode`).
- **OpenCode V2 plugin:** the argument shapes of `ctx.mcp`, `ctx.skill` and `ctx.provider`. Each call is wrapped, so a mismatch logs one warning and does not stop OpenCode. Tested against a stub only.
- **OpenCode:** whether V2 fills `{env:VAR}` in a server's `environment`. If it does not, the bridge sees the text as unset; run `setup` so it reads the config file.
- **Hermes:** the plugin route has no documented local install command. The config folder on Windows (`%LOCALAPPDATA%\hermes`) and the handling of `cwd` are untested.
- **Agent Plugins 1.0:** whether the layout accepts an object for `author` in `plugin.json`, and whether clients pass their environment to MCP servers.
- **Antigravity** (seen in the app, not in its documentation): the settings dialog stores its values, keys included, as plain text in `.gemini/config/config.json` in your home folder, and shows saved keys unmasked when it opens again. `agy` in print mode denies MCP tools unless an allow rule is set.
