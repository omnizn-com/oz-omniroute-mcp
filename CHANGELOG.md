# Changelog

Notable changes to this project. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow [Semantic Versioning](https://semver.org/).

## 0.3.0 - Unreleased

First public version. Versions 0.1 and 0.2 were internal and were not released.

### Features

- Bridge program `oz-omniroute-mcp` (Node.js 20 or later) with the commands `serve`, `setup`, `doctor` and `limits`.
- One server address fills in the API, MCP stream and MCP SSE URLs. Each URL stays editable.
- Three key settings: API key, separate MCP key (optional) and management key (optional). See [docs/API-KEYS.md](docs/API-KEYS.md).
- `oz_chat` with a default model and fallback models. Answers show the model that served them and any route, cost or cache details from the response headers.
- `oz_models` lists model ids.
- OmniRoute MCP tools behind tool profiles. The default profile is read-only. Allow and deny lists add or hide tools.
- Installed skills readable in full through `oz_skill_list`, `oz_skill_read`, MCP prompts and resources.
- Usage skill `oz-omniroute-guide`, with provider notes, free-tier limits and troubleshooting.
- `doctor` prints an exact fix for: MCP turned off, stdio-only transport, `LOCAL_ONLY` and `INVALID_ORIGIN` refusals, and a key without `mcp:connect`. It warns when the agent's key has management rights, and it no longer tells a valid chat-only key to be copied again.
- Packages for Claude Code and Cowork, Claude Desktop (`.mcpb`), Antigravity and `agy`, OpenAI Codex, OpenCode, Hermes Agent, and the portable Agent Plugins 1.0 layout.
- Installers for Codex, Hermes and OpenCode. Each backs up the config and supports `--dry-run` and `--uninstall`.

### Security

- Keys come only from environment variables, settings dialogs or the config file, never from command-line arguments. They are masked in logs, `doctor` output and tool results.
- The config file is saved with mode 0600 on macOS and Linux.
- `serve` and `doctor` warn when keys would travel over plain http to another machine.
- Tool calls are forwarded only for tools the server lists and the profile allows.
- Text from third parties is marked off with a random id so it cannot pose as bridge output.
- Response sizes and paths are checked.

### Project

- MIT license. Every package ships `LICENSE` and `THIRD-PARTY-NOTICES.md`.
- `scripts/export-public.mjs` copies the public files and fails if it finds local paths, key-like strings, or anything listed in an optional local `.private-patterns.txt`.
- Continuous integration on Linux and Windows.
