# Changelog

Notable changes to this project. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow [Semantic Versioning](https://semver.org/).

## 0.3.5 - 2026-12-19 (alpha)

### Fixed

- Claude Desktop: the self-test in the **+** menu works. It failed with "Failed to attach prompt", because the extension did not declare it.
- Claude Desktop: installed skills are no longer listed in the **+** menu, where they failed in the same way. Ask for a skill in words instead.

### Added

- `OZ_SKILL_PROMPTS=off` leaves out the prompt per installed skill. The Claude Desktop extension uses it.

## 0.3.4 - 2026-12-19 (alpha)

### Fixed

- Error messages name the setting to fix: a key that the server refused, a missing key, a missing server address, and an unknown model id.
- When the server cannot be reached, the message shows the address that was tried and says to check it. It no longer suggests a faster model.
- Commands in messages use the path of the installed program, so you can copy and run them.

## 0.3.3 - 2026-12-19 (alpha)

The first published release, as an alpha: expect changes that break your setup before version 1.0. Versions 0.3.0 to 0.3.2 were test builds. This version holds the fixes from an external review of the code, security and documentation.

### Security

- Replies from `oz_chat` are marked as another model's text, like web results, so the agent checks them and does not follow instructions in them.
- Structured output of web and skill tools no longer bypasses that marking.
- `output_file` refuses files that builds, tests or agents load by name (`package.json`, `Makefile`, `AGENTS.md` and similar) and does not replace existing scripts.
- The key scan for files, logs and error texts knows more formats (Stripe, GitLab, npm, PyPI, SendGrid, xAI, Google OAuth, PGP), and finds unquoted secrets in env and YAML files.
- `limits apply` sends the management key only to the configured server.
- A config file that cannot be read turns file access off. `setup` keeps the file access and provider plan settings; it used to drop them.

### Fixed

- When the server's tool list could not be read during the connect, the bridge stayed connected without tools. It now tries again.
- Listing tools waits once for an unreachable server, not twice.
- A short network failure no longer replaces the list of installed skills.
- A conversation cannot be ended while its answer is on the way.
- The Codex, Hermes and OpenCode installers check their own files before they change anything. The OpenCode installer rejects unknown and incomplete arguments.
- Documentation: correct tool names in the troubleshooting steps, how to set provider plans without a dialog, and links that work in a local copy.

## 0.3.2 - 2026-12-19

### Added

- The version is visible where the apps show the plugin. In Claude Desktop, Antigravity and the Codex marketplace the plugin's name ends with it. Every description and the first settings field start with it, and `oz_status`, `oz_selftest`, `doctor` and the startup instructions name it.
- `oz_chat` says on its first line when OmniRoute answered with another model because the requested one failed.
- Self-test: one PASS, FAIL or SKIP line per feature, with the fix for each failure. Run it with the `oz_selftest` tool, `/oz-omniroute:selftest` in Claude Code, the "Run the OZ OmniRoute self-test" prompt, or `selftest` on the command line. See [Getting started](docs/getting-started.md#1-run-the-self-test).
- `oz_chat` can send local text files (`input_files`) and save the reply to a file (`output_file`), inside the project folder or the folders in the new `OZ_FILE_ROOTS` setting. It refuses files that look like they hold keys. See [docs/configuration.md](docs/configuration.md#files-conversations-and-work-logs).
- `oz_chat` conversations: pass the `conversation_id` of an answer to ask for corrections without sending the earlier text again.
- `oz_worklog` keeps a log per task in the project's `.oz-work/` folder, so research and decisions outlive a session.
- Claude Code: the `gateway-task-owner` subagent owns a longer task, has gateway models do the work, reviews it and returns a summary.
- Skill: how one agent owns a task through the gateway, and what belongs in a work log.
- Provider plans: the `OZ_PROVIDER_PLANS` setting and a local profile per server record whether each provider is on a free, paid or bundled plan. See [docs/configuration.md](docs/configuration.md#provider-plans).
- `oz_profile` shows the plans. `oz_profile_set` saves a plan the user stated, in a local file only.
- `oz_status` reports the server address, which keys are set, whether the model list and MCP answer, and the fix for a failure. It is listed in every tool profile, even before setup is complete.
- Provider limits and data terms per plan: free, paid and bundled rows for Google Gemini, OpenRouter, Groq, Cerebras, Mistral, SambaNova, Cohere, Cloudflare Workers AI and Hugging Face, and new rows for Together AI, Alibaba Model Studio and DeepSeek. Checked on 2026-12-19.
- A page per provider in [docs/providers](docs/providers/README.md), linked from the skill, so an agent with web access can read newer facts than its installed skill holds.
- `limits apply --plan free|paid|bundled` picks the rows for one plan. Free rows stay the default.
- Skill: how to split a large job and delegate the parts, with a model tier and reasoning effort per task type.
- `scripts/check-freshness.mjs` flags provider facts older than 45 days. Continuous integration runs it as a warning.

### Changed

- The usage skill is rewritten: privacy rules per provider (hard block for secrets, customer and personal data; warn and ask for other content on routes that may train), model choice, retries and provider quirks. Every provider fact carries a check date and a link to verify it.
- The skill asks for the user's plan once, saves it, and applies the rules for that plan.
- User-facing text says "Google Gemini". Antigravity is named only as one way to reach it.
- Antigravity: the optional fields say in their titles to enter `-` to skip.
- A management key equal to the MCP key is ignored with a warning, because it adds nothing.

### Fixed

- `omniroute_get_health` uses the management key when one is set. Without it, its resilience and rate-limit parts answer "Invalid management token" and the server looks `degraded`.
- The self-test no longer fails because one free model is down. It uses the default and fallback models, else small free models from different providers, tries up to three, and names the ones that failed.
- "Provider returned error" is explained as the provider's fault, and the configured fallback models are tried.
- The self-test prompt and command tell the agent to copy the `oz_selftest` result word for word and not to run checks of its own.
- The `gateway-task-owner` subagent and the skill require the result itself, or its file path, in the work log.
- `oz_chat` no longer blames the API key when the server has no account for the model's provider (OmniRoute answers HTTP 401 for that too).
- Antigravity: setup insisted on a value in the optional MCP key field. `-` now skips it, and pasting the API key again counts as reuse.
- A missing or wrong server address no longer fails silently: the agent is told at startup, and errors point to `oz_status`.
- Antigravity: the "Server address" help text no longer mentions URL fields that its dialog does not have.

## 0.3.0 - 2026-12-19

First version under this name.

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
