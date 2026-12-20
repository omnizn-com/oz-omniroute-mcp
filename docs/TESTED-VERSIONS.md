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
| Claude Code CLI (terminal) | 2.1.353 | 0.3.3 | Tested. The self-test gave 7 passed, 0 failed. The `gateway-task-owner` subagent completed a task on an earlier build. |
| Claude Desktop extension (`.mcpb`) | app 19.39161.4.0 | 0.3.3 | Tested. The self-test gave 7 passed, 0 failed. |
| Claude desktop app, Code tab (Claude Code) | app 19.39161.4.0 | 0.3.0 | Connected; one chat call with a named model worked. Full check pending. |
| Google Antigravity CLI (`agy`) | 1.6.1 | 0.3.1 | Tested. The self-test gave 7 passed, 0 failed. The setup dialog rejects empty fields; `-` works for optional fields. |
| Google Antigravity desktop | 2.42.0 | development build after 0.3.0 | Connected, 72 tools listed in the plugin page. Tool calls through the desktop app pending. |
| OpenAI Codex | | | Not tested. Help wanted. |
| OpenCode | | | Not tested. Help wanted. |
| Hermes Agent | | | Not tested. Help wanted. |
| Other Agent Plugins 1.0 clients | | | Not tested. Help wanted. |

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
