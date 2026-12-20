#!/usr/bin/env node
import { startMockServer, type MockOptions } from "./index.js";

const args = process.argv.slice(2);
const get = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const opts: MockOptions = {
  port: get("port") ? Number(get("port")) : 20128,
  host: get("host") ?? "127.0.0.1",
  transport: (get("transport") as MockOptions["transport"]) ?? "streamable-http",
};
if (args.includes("--help")) {
  console.log("omniroute-mock-server [--port 20128] [--host 127.0.0.1] [--transport streamable-http|sse]");
  process.exit(0);
}
const m = await startMockServer(opts);
console.log(`mock OmniRoute listening on ${m.url} (transport ${opts.transport})`);
console.log("keys: mock-manage-key (manage), mock-mcp-key (mcp:connect + read scopes), mock-proxy-key (chat and models), mock-chatonly-key (chat only)");
process.on("SIGINT", () => void m.close().then(() => process.exit(0)));
