# Check the connection and try your first prompts

This is an alpha release. If a step does not work as written, please [open an issue](https://github.com/omnizn-com/oz-omniroute-mcp/issues/new/choose).

Installing the plugin connects your agent to the server and adds the usage skill. This page shows how to confirm it works and what to ask first.

## 1. Run the self-test

It checks the connection and keys, the model list, one short chat call, the skills on your server, a gateway tool and the error for an unknown model. Each check prints PASS, FAIL or SKIP, and each failure comes with its fix. It sends one short prompt to a model and never shows a key.

| Agent | How to run it |
|---|---|
| Claude Code (terminal, or the Claude desktop app's Code tab) | Type `/oz-omniroute:selftest`. Add a model id to choose the model for the chat check. |
| Claude Cowork | Type `/oz-omniroute-cowork:selftest`. |
| Claude Desktop (chat) | Press **+** next to the message box, find OZ OmniRoute MCP Client (the name ends with the version) and pick "Run the OZ OmniRoute self-test". Or ask for it in words. |
| Antigravity, `agy`, Codex, OpenCode, Hermes | Ask: "Run the OZ OmniRoute self-test". The agent calls `oz_selftest`. |
| Any terminal | `node "<plugin folder>/server/oz-omniroute-mcp.mjs" selftest`, with `--model <id>` or `--json` if you want. |

The terminal does not see settings typed into an app's dialog. Run `setup` with the same program first, or set the `OZ_*` variables there. The exit code is 0 when nothing failed.

SKIP means there was nothing to test, for example no skills on the server. With no model named, the chat check uses your default and fallback models. If you set none, it picks small free models from the list, and skips if there are none. When one of these fails it tries the next, three at most, and names the ones that failed. A model you name is the only one tried. "Provider returned error" means the provider behind that model refused the call; the plugin and the server are fine.

## 2. If the agent does not know the self-test

| Agent | Where to look |
|---|---|
| Claude Code (terminal) | Type `/mcp`. `oz-omniroute` should show as connected. |
| Claude desktop app, Code tab | Type `/mcp` in a session, or open the tools list next to the prompt box. |
| Claude Desktop (chat) | Settings > Extensions: OZ OmniRoute MCP Client is enabled. In a chat, the tools menu lists `oz_` tools. |
| Antigravity desktop | Plugins > Installed > OZ OmniRoute MCP Client is on. |
| `agy` | Type `/mcp` inside `agy`. |
| Codex, OpenCode, Hermes | Use the agent's MCP list command, or run `doctor` below. |

**Tip:** a session opened before the API key was saved runs without a key. Start a new session after saving keys.

If the server is missing or shows an error, run the health check from a terminal:

```sh
node "<plugin folder>/server/oz-omniroute-mcp.mjs" doctor
```

## 3. First prompts

Paste these one at a time. The agent picks the right tool; the names are shown so you can see what to expect.

1. "Check the OmniRoute connection." The agent calls `oz_status` and reports the server, which keys are set and whether the proxy and MCP answer.
2. "List the free models on my gateway." Calls `oz_models` with a filter.
3. "Ask groq/openai/gpt-oss-120b to reply with pong." Calls `oz_chat` with that model. Use any model id from the list.
4. "What skills are installed on my OmniRoute server?" Calls `oz_skill_list`.
5. "Have a free model summarise docs/notes.md and save the summary to .oz-work/summary.md." Calls `oz_chat` with `input_files` and `output_file`, so the long text stays out of the agent's context. Use a file in your project; its contents go to the model's provider.
6. "Which providers am I on a free plan with?" Calls `oz_profile`. The agent asks you once for any plan it does not know and saves it on your machine.

For a longer task in Claude Code, ask: "Use the gateway-task-owner agent to compare these three libraries from their docs and write a recommendation." It plans the work, has gateway models do it, checks it, and keeps a log in `.oz-work/`. Other agents follow the same steps in the main session.

After that, ask in plain words, for example "get a second opinion on this function from a free model" or "summarise these 40 issue titles with a cheap model". The skill tells the agent when to use the gateway, which models suit the job and what must never be sent to free models.

## 4. Does it differ by agent?

- **Claude Code, Claude Desktop, Antigravity:** the skill loads by itself when you mention OmniRoute, the gateway, free models or a second opinion. Naming a tool is never required.
- **Claude Desktop (chat):** extensions cannot carry skills, so the guide ships as documents inside the extension. Ask "use the OZ OmniRoute guide" if the agent seems unaware of the rules.
- **Codex, OpenCode, Hermes:** the installer adds the skill or an instructions snippet. Behaviour should match Claude Code; these agents are not tested yet.
- **`agy` in print mode** cannot approve MCP tools. Use it interactively, or add an allow rule for `oz-omniroute` tools.

Problems: see [Troubleshooting](troubleshooting.md).
