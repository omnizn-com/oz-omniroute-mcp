# OpenAI Codex (CLI, desktop app, IDE extension)

Download `oz-omniroute-codex-<version>.zip` and unzip it. You get the folder `oz-omniroute-codex`. Needs Node.js 20 or later.

## Install with the installer

Open a terminal in the unzipped `oz-omniroute-codex` folder and run:

```sh
node install-codex.mjs --dry-run
node install-codex.mjs
node ~/.codex/oz-omniroute/oz-omniroute-mcp.mjs setup
```

The first command shows what would change. The second makes the change. The third asks for the server address and keys, tests them, and saves them. On Windows, use `%USERPROFILE%\.codex` in place of `~/.codex`.

What the installer does:

- Finds the Codex home: `CODEX_HOME`, else `~/.codex`.
- Backs up `config.toml` to `config.toml.bak-<time>`.
- Writes one block, `[mcp_servers.oz-omniroute]`, between `# >>> oz-omniroute` marker lines. It runs the bridge over stdio with `startup_timeout_sec = 30` and `tool_timeout_sec = 130`. Its `env_vars` list passes the `OZ_*` variables, `APPDATA` and `XDG_CONFIG_HOME` to the bridge.
- Copies the bridge to `<Codex home>/oz-omniroute/` and the skill to `~/.agents/skills/oz-omniroute-guide`.
- Leaves the rest of `config.toml` alone. Running it again updates the block in place.
- Never reads or prints keys.

Options:

| Option | Effect |
|---|---|
| `--dry-run` | Show the changes and write nothing |
| `--no-skill` | Do not copy the skill |
| `--codex-home DIR` | Use this Codex home |
| `--home DIR` | Use this home folder |
| `--force` | Replace an `[mcp_servers.oz-omniroute]` table the installer did not write |
| `--uninstall` | Remove the block, the bridge copy and the skill |

Without `--force`, the installer stops if it finds a table it did not write. It also stops if the marker lines were edited or moved. Edits you make to the copied skill are lost on the next install.

## Keys

`setup` asks for the API key, a separate MCP key (optional) and a management key (optional), and saves them in the bridge config file. Instead, you can set `OZ_API_KEY` (and optionally `OZ_MCP_KEY`, `OZ_MANAGE_KEY`) in the shell that starts Codex. Which key to use: [API keys](../API-KEYS.md).

## Install by hand

Paste `config.toml.snippet` into `config.toml`. Replace `<ABSOLUTE-PATH>` with the bridge path, using forward slashes on Windows. Copy `skills/oz-omniroute-guide` to `~/.agents/skills/`.

## Plugin route

`codex plugin marketplace add "<path>/oz-omniroute-codex"` adds the marketplace `omnizen-apps`, which offers the plugin in `plugins/oz-omniroute`. Then run `setup` as above. Use the installer or the plugin, not both: both register a server named `oz-omniroute`.

## Use OmniRoute as Codex's model provider (optional)

`provider.toml.snippet` registers the server as a Codex model provider with `wire_api = "responses"`. Codex supports only the Responses API for custom providers. Check that your server answers `/v1/responses` first; the snippet has a `curl` command for that, and a 404 means it does not. The installer never changes `model` or `model_provider`.

## Check it

Ask the agent: "Run the OZ OmniRoute self-test". It prints one PASS, FAIL or SKIP line per feature. More: [Getting started](../getting-started.md#1-run-the-self-test). Or check the connection in a terminal:

```sh
node ~/.codex/oz-omniroute/oz-omniroute-mcp.mjs doctor
```

## Problems

- A tool times out: Codex defaults are 10 s to start and 60 s per tool. The installer sets 30 s and 130 s.
- No `omniroute_*` tools: run `doctor`. The API key (or separate MCP key) needs the `mcp:connect` scope.
- `config.toml` fails to parse after a manual edit: restore the `.bak-*` file.
- Codex rejects the `env_vars` list: remove `APPDATA` and `XDG_CONFIG_HOME` from it, and run `setup` so the bridge reads its config file.

More: [Troubleshooting](../troubleshooting.md). Status on this platform: [TESTED-VERSIONS.md](../TESTED-VERSIONS.md).
