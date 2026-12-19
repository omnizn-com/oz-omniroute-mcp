# omniroute-mock-server

Private workspace package for tests. It imitates an OmniRoute 3.8.55 server on one HTTP port. Behaviour was copied from a real 3.8.55 server; it is not OmniRoute code.

```ts
import { startMockServer } from "omniroute-mock-server";
const m = await startMockServer({ port: 0, transport: "streamable-http" });
// m.url, m.port, m.requests (recorded log), await m.close()
```
CLI (after `npm run build -w omniroute-mock-server`): `node dist/cli.js --port 20128 --transport streamable-http|sse [--host 127.0.0.1]`.

## Options (`MockOptions`)
| option | default | meaning |
|---|---|---|
| `port` / `host` | 0 / 127.0.0.1 | 0 = random port |
| `transport` | `streamable-http` | which of `/api/mcp/stream` / `/api/mcp/sse` works; other → 400 `MCP transport is set to "<x>", not "<other>". Change it from Settings.` In `sse` mode every `initialize` evicts all existing sessions (shared singleton). |
| `mcpEnabled` | true | false → 503 |
| `keys` | see below | `{key, scopes[], models?}` |
| `tools` | all 126 tools in `data/tools.json` (same list as `test/fixtures/omniroute-3.8.55-tools-manage.json`) | tool list |
| `lateTools` | none | `{afterMs, tools}` added later + `notifications/tools/list_changed` |
| `models` | `mock/normal`, `mock/reasoning` (content null + reasoning_content), `mock/slow` (1.5 s), `mock/error` (500), `mock/hang` | `{kind:"normal"|"null-content"|"slow"|"error500"|"hang"}`; unknown ids behave as normal |
| `scopesEnforced` | false | enforce per-tool scopes for manage keys too |

Default keys: `mock-manage-key` (manage), `mock-mcp-key` (mcp:connect + read:health/models/combos/quota/usage/catalog/tools/cache/skills), `mock-proxy-key` (no scopes; may list `/v1/models`), `mock-chatonly-key` (`/v1/models` → 401, like the real standard key).

## Returned handle
`url, port, requests[]` (`{method,path,headers,body,status,at}`), `close()`, `expireSessions()` (next use → 404 `Not Found: Unknown Mcp-Session-Id header`; a fresh `initialize` works), `setTransport(t)`, `addTools(tools)` (notifies all sessions), `sessionCount()`.

## Endpoints
`GET /api/health`; `GET /v1/models` (valid key else 401 AUTH_002); `POST /v1/chat/completions` (no key needed; `stream:true` supported); `GET /api/mcp/status` (Bearer; 401 AUTH_001 otherwise); MCP at `/api/mcp/stream|sse` (401 AUTH_001 → 403 missing scope → 503 → 400 transport → 403 INVALID_ORIGIN for non-local `Origin` → 400 missing session header → 404 unknown session; `initialize` with a stale id creates a fresh session); `PATCH /api/providers/:id` (manage key; echoes and records body).

Tool calls: scope denial → 200 `isError` "Error: Insufficient MCP scopes …" (non-manage keys, or all keys with `scopesEnforced`); `omniroute_{list_combos,check_quota,cost_report,radar_catalog,cache_stats}` → `isError` "Error: Invalid management token" without `manage`. Other tools echo `{tool, mock:true, arguments}`.

Tests: `npx vitest run` in this directory.
