# Hermes Agent

Download `oz-omniroute-hermes-<version>.zip` and unzip it. You get the folder `oz-omniroute-hermes`. Needs Node.js 20 or later.

## Install with the installer

Open a terminal in the unzipped `oz-omniroute-hermes` folder and run:

```sh
node install-hermes.mjs --dry-run
node install-hermes.mjs
node <Hermes home>/oz-omniroute/oz-omniroute-mcp.mjs setup
```

The Hermes home is `HERMES_HOME` if set, else `%LOCALAPPDATA%\hermes` on Windows when that folder exists, else `~/.hermes`.

What the installer does:

- Backs up `config.yaml`.
- Adds one marked block under `mcp_servers:` for the server `oz-omniroute`. It runs the bridge over stdio with `timeout: 130` and `connect_timeout: 30`.
- Lists every `OZ_*` variable in the block as `"${VAR}"`. Hermes passes only the variables a server lists. Unset ones are dropped.
- Copies the bridge to `<Hermes home>/oz-omniroute/` and the skill to `<Hermes home>/skills/oz-omniroute-guide`.
- Running it again updates the block in place. It never reads or prints keys.

Options: `--dry-run`, `--no-skill`, `--hermes-home DIR`, `--home DIR`, `--force` (replace an `oz-omniroute:` entry the installer did not write) and `--uninstall`.

The installer stops if the marker lines were edited or moved. It refuses an inline `mcp_servers: {...}` map; merge `config.yaml.snippet` by hand in that case. Edits you make to the copied skill are lost on the next install.

## Keys

`setup` asks for the API key, a separate MCP key (optional) and a management key (optional), and saves them in the bridge config file. Instead, you can put `OZ_API_KEY=...` (and optionally `OZ_MCP_KEY`, `OZ_MANAGE_KEY`) in `~/.hermes/.env`. Which key to use: [API keys](../API-KEYS.md).

## Plugin route

Copy the `oz-omniroute/` folder to `~/.hermes/plugins/oz-omniroute`, run `hermes plugins enable oz-omniroute`, then run `setup`. Use the installer or the plugin, not both. Hermes updates plugins on its own by default (`plugins.auto_apply`); the installer route is not affected.

## Use OmniRoute as Hermes's model provider (optional)

`provider.yaml.snippet` sets `model.provider: custom`, `base_url` and `key_env: OZ_API_KEY`. Merge it by hand into your `model:` block. The installer never edits it.

## Check it

Ask the agent: "Run the OZ OmniRoute self-test". It prints one PASS, FAIL or SKIP line per feature. More: [Getting started](../getting-started.md#1-run-the-self-test). Or check the connection in a terminal:

```sh
node <Hermes home>/oz-omniroute/oz-omniroute-mcp.mjs doctor
```

## Problems

- Connection fails at start: raise `connect_timeout`, then run `doctor`.
- No `omniroute_*` tools appear, only `oz_*` tools: ask the agent to call `oz_status`, which names the cause and the fix. Common causes: a wrong address or port, or an API key without `mcp:connect` (or not found). Run `setup`, or set it in `~/.hermes/.env`.

More: [Troubleshooting](../troubleshooting.md). Status on this platform: [TESTED-VERSIONS.md](../TESTED-VERSIONS.md).
