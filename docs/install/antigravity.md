# Google Antigravity and the `agy` CLI

Download `oz-omniroute-antigravity-<version>.zip` and unzip it. You get the folder `oz-omniroute-antigravity`. Antigravity desktop and `agy` share one plugin install.

## Install

With `agy`:

```sh
agy plugin validate "<path>/oz-omniroute-antigravity"
agy plugin install "<path>/oz-omniroute-antigravity"
```

Do not add `--strict`: older versions of `agy` (seen on 1.0.3) read it as the plugin path. In Antigravity desktop, use **Plugins** in the left sidebar instead. On Windows the plugin is copied to `%USERPROFILE%\.gemini\config\plugins\oz-omniroute`.

The plugin installs switched off. Switch it on, and the setup dialog asks for five values.

### Update

Close Antigravity and every `agy` session first, then run `agy plugin install` again with the new folder. Antigravity keeps running in the background after you close its window, so quit it from the tray icon too. While it runs, the install can fail on Windows with "being used by another process" or "Access is denied".

Do not uninstall the old version: that can remove the saved keys. If the new version adds a setting, `agy plugin enable` refuses; switch the plugin on inside Antigravity and fill in the dialog.

## Setup dialog

Antigravity asks for a value in every field. Its plugin format has no way to mark a field optional or give it a default (checked on [antigravity.google/docs/build-plugins](https://antigravity.google/docs/build-plugins), 2026-12-19). So the optional fields say in their titles what to type to skip them: a single dash, `-`, which the bridge reads as "not set".

| Field | What to enter |
|---|---|
| Server address | IP, `host:port` or URL of your OmniRoute server |
| API key | See [API keys](../API-KEYS.md) |
| Separate MCP key (optional: enter - to reuse the API key) | `-`. Pasting the API key again also works: the bridge treats an MCP key equal to the API key as reuse. |
| Management key (optional: enter - to skip) | `-` unless you need the five management-only read tools or full health details. If it is the same key as the MCP key, the bridge ignores it, because it would add nothing. |
| Provider plans (optional: enter - to skip) | `-`, or your plans, for example `google=bundled:Google AI Pro, groq=free`. See [Provider plans](../configuration.md#provider-plans). |

Antigravity stores these values, keys included, as plain text in `.gemini/config/config.json` in your home folder. Do not share that file. The dialog shows saved keys unmasked when it opens again, so do not open it while you share your screen. (Seen on 2.42.0.)

## More settings

The dialog has only the address and the keys. For the tool profile, default and fallback models, URL overrides or transport mode, run once:

```sh
node "<plugin folder>/server/oz-omniroute-mcp.mjs" setup
```

It writes the bridge config file. Values from the dialog still win over the file. The default tool profile is read-only.

## Check it

- Ask the agent: "Run the OZ OmniRoute self-test". It prints one PASS, FAIL or SKIP line per feature. More: [Getting started](../getting-started.md#1-run-the-self-test).
- Inside `agy`, type `/mcp` to see whether `oz-omniroute` is connected. (`agy mcp list` does not help: in 1.6.1 it leaves out servers that come from plugins.)
- Ask the agent to call `oz_status`. It uses the dialog values and reports the address, the model list, and the MCP connection with the fix. If no `omniroute_*` tools are listed, its MCP section says why.
- `agy` in print mode cannot approve MCP tools and denies them. Use it interactively, or add an allow rule under `permissions.allow` in its `settings.json`. To allow a tool for one run only, pass `--settings <file>` with a rule such as `mcp(oz-omniroute_oz-omniroute/oz_selftest)` (tested on 1.6.1).
- In a terminal: `node "<plugin folder>/server/oz-omniroute-mcp.mjs" doctor`. It reads the config file and `OZ_*` variables, not the dialog.

## Skill

The usage guide `skills/oz-omniroute-guide/` loads with the plugin.

## Terms of service

Google's terms forbid using Antigravity's own model quota outside its official client. This plugin only adds tools to Antigravity. It never makes OmniRoute Antigravity's model provider and never touches Antigravity's credentials.

## Uninstall

`agy plugin uninstall oz-omniroute`, or remove it under **Plugins** in the desktop app.

More: [Troubleshooting](../troubleshooting.md). Status on this platform: [TESTED-VERSIONS.md](../TESTED-VERSIONS.md).
