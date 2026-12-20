# Troubleshooting

To see what works and what does not, ask the agent to "run the OZ OmniRoute self-test" ([how, per agent](getting-started.md#1-run-the-self-test)). It prints one PASS, FAIL or SKIP line per feature and the fix for each failure.

Inside the agent, ask it to call `oz_status`. That tool is always listed, even when the address is wrong or the MCP connection failed. It shows the server address and URLs in use, which keys are set (never their values), whether the model list answers, the MCP connection state with the fix, and how many gateway tools are visible.

For a full check, run the health check in a terminal. It tests each URL and key and prints the fix for each problem:

```sh
node "<plugin folder>/server/oz-omniroute-mcp.mjs" doctor
```

Your agent's [install guide](install/README.md) says where the plugin folder is. `doctor` never prints a key, so you can paste its output into an issue.

## Common problems

| What you see | Cause | Fix |
|---|---|---|
| The agent lists `oz_*` tools but no `omniroute_*` tools, and shows no error | The MCP connection failed (wrong address or port, MCP disabled, `LOCAL_ONLY`, or a key without `mcp:connect`) | Ask the agent to call `oz_status`. The MCP section names the cause and the fix. |
| `FAIL proxy ... ECONNREFUSED` or a timeout | The agent's machine cannot reach the server | Check the address and port (default 20128), that OmniRoute is running, and firewalls. |
| `FAIL mcp status ... disabled`, or HTTP 503 "MCP server is disabled" | MCP is off in OmniRoute | In the OmniRoute dashboard open **Endpoints** and enable MCP, or run `omniroute mcp enable --transport streamable-http` on the server. |
| `mcp status ... transport stdio` | OmniRoute serves MCP only to local programs | Switch the transport to streamable-http (same command as above). |
| HTTP 403 `LOCAL_ONLY` | OmniRoute accepts MCP only from its own machine | Turn on OmniRoute's `localOnlyManageScopeBypassEnabled` setting, which lets `mcp:connect` keys use local-only routes, or run the agent on the server. |
| HTTP 403 `INVALID_ORIGIN` | A reverse proxy adds an `Origin` header | Remove the header in the proxy, or set `OMNIROUTE_PUBLIC_BASE_URL` on the server to the address the agent uses. |
| HTTP 403 "lacks 'mcp:connect'" | The key used for MCP cannot connect | Add `mcp:connect` and read scopes to the key. See [API keys](API-KEYS.md). |
| `WARN mcp connect ... MCP tools are off` | Same as above, with the API key | Chat and the model list still work. Add `mcp:connect` to the key for the tools. |
| `FAIL proxy GET /models: HTTP 401` | The key is wrong or inactive, or may not list models | Check the key in the OmniRoute dashboard under **API Keys**. If `doctor` shows `WARN` instead, the key is valid and only the model list is off for it. |
| `WARN key scope ... has management rights` | The agent's key can change the server | Create a limited key without the manage scope and use that. |
| `WARN proxy auth ... also accepted an invalid key` | OmniRoute's `REQUIRE_API_KEY` setting is off | Not an error. Turn the setting on if you want keys enforced. |
| `omniroute_get_health` says `degraded`, with "Invalid management token" inside | Its resilience and rate-limit parts need a manage key | Your API key is fine. Set the optional management key to see those parts. |
| "Provider returned error" from a chat call | The provider behind this model refused the call | The plugin and the server are fine. Try another model, or set a default model. |
| "Requested ... failed on the server; OmniRoute served ... instead" | The model's provider failed and OmniRoute answered with another model | Check that provider's account in the OmniRoute dashboard, or pick another model. |
| A tool answers "Invalid management token" | The tool needs a manage key | Expected for five tools. Set the optional management key, or skip those tools. |
| A tool answers "Insufficient MCP scopes" | The key lacks that tool's scope | Add the scope the message names to the key. |
| A tool you expect is missing | It is outside the tool profile, or not on this OmniRoute version | Raise the tool profile only if you need it. Some tools appear a minute after a server restart: reconnect the MCP server. |
| `oz_chat` times out | A slow combo or a rate-limited free provider | Name a specific model, set fallback models, or raise `OZ_CHAT_BUDGET_MS`. |
| `oz_chat` returns reasoning text instead of an answer | A reasoning model used all of `max_tokens` while thinking | Pass a larger `max_tokens` (4096 or more). The bridge already retries once with more room. |
| `setup needs an interactive terminal` | No terminal (an IDE output pane, or Git Bash without a pty) | On Windows, run it in Windows Terminal or cmd.exe. For scripts, use `setup --non-interactive`. |
| `WARN encryption ... plain http` | Keys travel unencrypted to a remote host | Fine on a trusted LAN. Elsewhere use HTTPS or a VPN. |

## Agent-specific checks

- **Claude Code:** `/mcp` shows whether `oz-omniroute` is connected. After a change, run `/reload-plugins`.
- **Antigravity and `agy`:** type `/mcp` inside `agy`. (`agy mcp list` leaves out servers that come from plugins.) In print mode `agy` cannot approve MCP tools; use it interactively or set an [allow rule](install/antigravity.md#check-it).
- **Codex:** tool timeouts come from `tool_timeout_sec` in `config.toml` (the installer sets 130 seconds).
- **Everything else:** set `OZ_LOG_LEVEL=debug` in the agent's environment. The bridge logs to stderr only, with keys masked.

## Still stuck

[Open an issue](https://github.com/omnizn-com/oz-omniroute-mcp/issues/new?template=bug_report.yml) with the `doctor` output, your agent and its version, and your OmniRoute version. For questions, use [Discussions](https://github.com/omnizn-com/oz-omniroute-mcp/discussions).
