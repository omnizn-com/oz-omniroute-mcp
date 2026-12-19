# Tested versions

This page lists what has been tested by hand and what has not. Automated tests run on every change (see [CONTRIBUTING.md](/CONTRIBUTING.md)); they do not replace a test in the real agent.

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
| Claude desktop app, Code tab (Claude Code) | app 19.39161.4.0; Claude Code 2.1.221 to 2.1.353 | 0.1.0 | Tested. MCP connected; model list, chat, skill list and skill read worked in a session. |
| Claude Desktop extension (`.mcpb`) | app 19.39161.4.0 | 0.1.0 | Installed. Tool calls pending. |
| Google Antigravity CLI (`agy`) | 1.0.3 and 1.6.1 | 0.1.0 | Installed and validated. Tool calls pending. |
| Google Antigravity desktop | 2.42.0 | 0.1.0 | Installed and enabled. Tool calls pending. |
| OpenAI Codex | | | Not tested. Help wanted. |
| OpenCode | | | Not tested. Help wanted. |
| Hermes Agent | | | Not tested. Help wanted. |
| Other Agent Plugins 1.0 clients | | | Not tested. Help wanted. |

Version 0.3.0 renames the plugin and its settings. It passes the automated tests. The rows above will move to 0.3.0 after a reinstall on each agent.

<!-- Maintainer: after reinstalling 0.3.0, update the Plugin version and Result columns above and the "Last updated" date. -->

## Help test it

If you run the plugin on any agent, please report the result with the [Tested on form](https://github.com/omnizn-com/oz-omniroute-mcp/issues/new?template=tested_on.yml). It asks for the agent, agent version, operating system, OmniRoute version, plugin version and result. Reports for the "not tested" rows help most.

## Known limitations

These points come from the agents' documentation, not from a test. Reports that confirm or correct them are welcome.

- **Codex:** the `source` format of the local plugin marketplace file, and whether Codex passes environment variables to a server started by a plugin. The installer route does not depend on either.
- **Codex:** whether Codex accepts `APPDATA` and `XDG_CONFIG_HOME` in `env_vars`. If not, remove them and run `setup`.
- **Codex, OpenCode:** the Windows config folders (`%USERPROFILE%\.codex`, `%USERPROFILE%\.config\opencode`).
- **OpenCode V2 plugin:** the argument shapes of `ctx.mcp`, `ctx.skill` and `ctx.provider`. Each call is wrapped, so a mismatch logs one warning and does not stop OpenCode. Tested against a stub only.
- **OpenCode:** whether V2 fills `{env:VAR}` in a server's `environment`. If it does not, the bridge sees the text as unset; run `setup` so it reads the config file.
- **Hermes:** the plugin route has no documented local install command. The config folder on Windows (`%LOCALAPPDATA%\hermes`) and the handling of `cwd` are untested.
- **Agent Plugins 1.0:** whether the layout accepts an object for `author` in `plugin.json`, and whether clients pass their environment to MCP servers.
- **Antigravity:** its documentation does not say where the plugin settings dialog stores values. `agy` in print mode denies MCP tools unless an allow rule is set.
