# OZ OmniRoute MCP Client

> **Alpha release.** Tested with Claude Code, Claude Desktop and the Antigravity CLI (`agy`) against OmniRoute 3.8.55. Expect rough edges, and changes that break your setup before version 1.0. Please report problems in [Issues](https://github.com/omnizn-com/oz-omniroute-mcp/issues).

Connect AI agents to your [OmniRoute](https://github.com/cheaper-inference/OmniRoute) server. By [OmniZen Apps](https://apps.omnizn.com).

> Unofficial: not affiliated with or endorsed by the OmniRoute project.

**What is OmniRoute?** An open-source (MIT), self-hosted LLM gateway that puts many model providers, including free tiers, behind one OpenAI-compatible API and an MCP server. See its [GitHub repository](https://github.com/cheaper-inference/OmniRoute) and [website](https://omniroute.online).

The plugin gives an agent three things:

1. **An LLM proxy client.** `oz_chat` sends a prompt to the model you choose through OmniRoute's OpenAI-compatible API. If that model fails or times out, it tries your fallback models and says which one answered. It can send project files, save replies to files and continue a conversation. `oz_models` lists the model ids your key can use. This part also works with other OpenAI-compatible proxies.
2. **OmniRoute's MCP gateway tools**, read-only by default. The **Tool profile** setting allows more; see [Configuration](docs/configuration.md).
3. **A bundled usage guide** (a skill); see [below](#what-the-bundled-skill-does). Claude Code also gets a subagent that owns a longer task, has gateway models do the work and checks it.

You enter the server address once, in your agent's plugin settings. The API, MCP stream and MCP SSE URLs fill in from it and stay editable.

## What the bundled skill does

It teaches your agent to:

- Decide what to delegate, and split large jobs into parts for other models.
- Own a longer task: review and correct the other models' work, and keep a work log in your project.
- Pick a model and reasoning effort for each task.
- Keep secrets and customer data away from providers that may train on prompts.
- Follow the limits and terms of your plan with each provider.
- Handle rate limits, fallbacks and empty replies.
- Find and explain connection problems.

### How it can save tokens, money and context

No token benchmark has been measured yet. These are the reasons to expect savings:

- **Money and quota:** bulk work and second opinions can go to free or cheap models you choose.
- **Context:** the other model's working stays out of your agent's context. So do files it sends by path and replies it saves to a file. The main skill file is about 14 KB; about 190 KB of reference files load only when needed.
- **Tool list:** the default profile lists 65 of OmniRoute 3.8.55's 126 tools, plus the plugin's own.
- **Fewer wasted calls:** guidance on reasoning settings, rate limits and fallbacks.

## Before you start

- **Node.js 20 or later** on the machine where the agent runs ([nodejs.org](https://nodejs.org/)). Check with `node --version`.
- **An OmniRoute server** that the agent's machine can reach. The default port is 20128.
- **MCP turned on in OmniRoute, with the streamable-http transport.** OmniRoute ships with its HTTP MCP transports off. In the OmniRoute dashboard open **Endpoints** and enable MCP, or run this on the server:

  ```sh
  omniroute mcp enable --transport streamable-http
  ```

- **Remote MCP access**, if the agent runs on another machine. By default OmniRoute accepts `/api/mcp/*` only from the server itself and trusted private LAN addresses, and answers others with `403 LOCAL_ONLY`. To allow other addresses, turn on OmniRoute's `localOnlyManageScopeBypassEnabled` setting. Keys with the `mcp:connect` scope can then use local-only routes.
- **An API key** with the `mcp:connect` scope and read scopes. Do not give an agent a manage key. See [API keys](docs/API-KEYS.md).

## Install

Download the build for your agent from the [Releases page](https://github.com/omnizn-com/oz-omniroute-mcp/releases), or build it from source (see [Contributing](CONTRIBUTING.md)). Then follow the guide for your agent:

| Agent | Guide |
|---|---|
| Claude Code | [docs/install/claude-code.md](docs/install/claude-code.md) |
| Claude Cowork | [docs/install/claude-code.md#cowork](docs/install/claude-code.md#cowork) |
| Claude Desktop (extension) | [docs/install/claude-desktop.md](docs/install/claude-desktop.md) |
| Google Antigravity and `agy` | [docs/install/antigravity.md](docs/install/antigravity.md) |
| OpenAI Codex | [docs/install/codex.md](docs/install/codex.md) |
| OpenCode | [docs/install/opencode.md](docs/install/opencode.md) |
| Hermes Agent | [docs/install/hermes.md](docs/install/hermes.md) |
| Other Agent Plugins 1.0 clients | [docs/install/agent-plugin.md](docs/install/agent-plugin.md) |

Every guide uses the same settings, in this order: server address, API key, separate MCP key (optional), management key (optional), provider plans (optional).

## Check that it works

Ask your agent: **"Run the OZ OmniRoute self-test."** You get one PASS, FAIL or SKIP line per feature, and the fix for each failure. In Claude Code, type `/oz-omniroute:selftest`. It sends one short prompt to one model.

Steps per agent, and first prompts: [Getting started](docs/getting-started.md).

Each plugin contains the bridge program `server/oz-omniroute-mcp.mjs`. In a terminal, `selftest` runs the same test and `doctor` checks the connection in more detail:

```sh
node "<plugin folder>/server/oz-omniroute-mcp.mjs" doctor
```

It tests every URL and key and prints `OK`, `WARN` or `FAIL` for each, with the exact fix for each problem. It never prints a key. Your agent's guide says where the plugin folder is.

For agents without a settings dialog, run the same program with `setup` instead of `doctor`. It asks for the address and keys, tests them and saves a config file.

## Tested on

| Agent | Status |
|---|---|
| Claude Code | Tested: the self-test passed |
| Claude Desktop extension | Tested: the self-test passed |
| Antigravity CLI (`agy`) | Tested: the self-test passed |
| Google Antigravity desktop app | Tool calls worked with 0.3.0; not tested with later versions yet |
| Codex, OpenCode, Hermes | Not tested yet. Help wanted. |

Exact versions are in [docs/TESTED-VERSIONS.md](docs/TESTED-VERSIONS.md). If you try the plugin on any agent, please [report the result](https://github.com/omnizn-com/oz-omniroute-mcp/issues/new?template=tested_on.yml), whether it worked or not.

## Security

- Keys come only from the agent's settings dialog, environment variables or the config file. The bridge never accepts a key as a command-line argument. Logs, `doctor` output and tool results mask keys.
- The config file is private to your user account (mode 0600 on macOS and Linux).
- The default tool profile is read-only. Write and destructive tools need an explicit profile change.
- Files: the plugin reads and writes only inside the project folder or the folders you set. It refuses files whose name or text suggests a key. What it sends goes to the model's provider.
- Text from web results, skills and other models' replies is marked as third-party content, so the agent treats it as data.

Report security problems privately. See [SECURITY.md](SECURITY.md).

## Help and feedback

- Something does not work: read [Troubleshooting](docs/troubleshooting.md), then [open an issue](https://github.com/omnizn-com/oz-omniroute-mcp/issues/new/choose) with the `doctor` output.
- Questions and ideas: [Discussions](https://github.com/omnizn-com/oz-omniroute-mcp/discussions).
- All documentation: [docs/README.md](docs/README.md).

## License

MIT. See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). OmniRoute is MIT-licensed by its own authors. Other product names belong to their owners.
