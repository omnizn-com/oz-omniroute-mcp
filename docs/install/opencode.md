# OpenCode

Download `oz-omniroute-opencode-<version>.zip` and unzip it. You get the folder `oz-omniroute-opencode`. Needs Node.js 20 or later. Built for OpenCode V2 (2.6.x). V2 also reads V1 config files.

## Option A: installer

Open a terminal in the unzipped `oz-omniroute-opencode` folder and run:

```sh
node install-opencode.mjs --dry-run
node install-opencode.mjs
```

What the installer does:

- Copies the bridge to `~/.config/opencode/oz-omniroute/` and the skill to `~/.config/opencode/skills/oz-omniroute-guide/`. On Windows the folder is `%USERPROFILE%\.config\opencode`.
- Backs up `opencode.json` to `.bak-<time>`.
- Adds only `mcp.servers.oz-omniroute` (V2 shape) or `mcp.oz-omniroute` (V1 shape). It keeps the shape your file already uses; new files get V2.
- Refuses to rewrite a file with comments (JSONC). It prints the snippet to paste instead and exits with code 2.
- Never reads or prints keys.

Options:

| Option | Effect |
|---|---|
| `--dry-run` | Show the changes and write nothing |
| `--project` | Use `./.opencode` instead of the global config |
| `--config FILE` | Use this config file |
| `--shape v1\|v2` | Force a config shape |
| `--force` | Replace an `oz-omniroute` entry the installer did not write |
| `--uninstall` | Remove only the entries the installer wrote |

Then save your settings. Either run:

```sh
node ~/.config/opencode/oz-omniroute/oz-omniroute-mcp.mjs setup
```

or set these in the shell that starts OpenCode: `OZ_BASE_URL`, `OZ_API_KEY`, and optionally `OZ_MCP_KEY`, `OZ_MANAGE_KEY`, `OZ_TOOL_PROFILE`. The bridge treats empty values as unset. Which key to use: [API keys](../API-KEYS.md).

## Option B: paste the snippet

Use `opencode.snippet.json` (V2) or `opencode.v1.snippet.json` (V1). Replace `<abs path>` with the absolute path of `server/oz-omniroute-mcp.mjs`, using forward slashes on Windows.

## Option C: V2 plugin package

The `plugin/` folder is an OpenCode V2 plugin (package `opencode-oz-omniroute`) with the bridge and the skill inside. Add it to your config:

```json
{ "plugins": ["<abs path>/plugin"] }
```

or with options:

```json
{ "plugins": [{ "package": "<abs path>/plugin", "options": { "baseUrl": "192.168.1.10:20128", "toolProfile": "read" } }] }
```

You can also copy the folder into `~/.config/opencode/plugins/`. Keys come from the `OZ_*` variables or the bridge config file. Use Option A or Option C, not both: both register `oz-omniroute`, and the plugin wins.

## Use OmniRoute as OpenCode's model provider (optional)

Off by default. To turn it on:

```sh
node install-opencode.mjs --register-provider --base-url 192.168.1.10:20128 --model <model id>
```

This adds `providers.oz-omniroute` (V2) or `provider.oz-omniroute` (V1), reading the key from `OZ_API_KEY`. See `opencode.provider.snippet.json`. Models are then named `oz-omniroute/<model id>`. For the plugin package, set `OZ_REGISTER_PROVIDER=1` or the option `registerProvider: true`. OmniRoute's own package `@omniroute/opencode-plugin-v2` can fill OpenCode's model list from the server; this plugin does not need it.

## Check it

Ask the agent: "Run the OZ OmniRoute self-test". It prints one PASS, FAIL or SKIP line per feature. More: [Getting started](../getting-started.md#1-run-the-self-test). Or check the connection in a terminal:

```sh
node ~/.config/opencode/oz-omniroute/oz-omniroute-mcp.mjs doctor
```

## Problems

- No `oz-omniroute` tools: run `doctor`. If OpenCode does not pass `{env:VAR}` values to the bridge, run `setup` so the bridge reads its config file.
- Two `oz-omniroute` servers: you used both Option A and Option C. Remove one.

More: [Troubleshooting](../troubleshooting.md). Status on this platform: [TESTED-VERSIONS.md](../TESTED-VERSIONS.md).
