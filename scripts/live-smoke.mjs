// Live smoke test for the oz-omniroute-mcp bridge against a real OmniRoute server.
// Usage (keys come from env, never args):
//   set OZ_BASE_URL, OZ_API_KEY (the "API key"), optionally
//   OZ_MCP_KEY and OZ_MANAGE_KEY, then
//   node live-smoke.mjs <path-to-oz-omniroute-mcp.mjs>
// Prints a JSON report to stdout. Calls read-only tools plus one short oz_chat (spends a little model quota).
import { spawn } from "node:child_process";
const bundle = process.argv[2];
const p = spawn(process.execPath, [bundle, "serve"], { stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, OZ_SKILL_TOOLS: "catalog" } });
let buf = "", err = "";
const waiters = new Map();
p.stdout.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); try { const m = JSON.parse(l); if (waiters.has(m.id)) { waiters.get(m.id)(m); waiters.delete(m.id); } } catch {} } });
p.stderr.on("data", (d) => { err += d; });
let id = 0;
const rpc = (method, params, ms = 180000) => new Promise((res) => {
  const n = ++id;
  const timer = setTimeout(() => { waiters.delete(n); res({ timeout: true }); }, ms);
  waiters.set(n, (m) => { clearTimeout(timer); res(m); });
  p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }) + "\n");
});
// A bridge that died answers nothing more: stop instead of waiting for every timeout.
let done = false;
p.on("exit", (code) => { if (!done) { console.error(`The bridge stopped early (exit code ${code}).`); process.exit(1); } });
const text = (r) => (r?.result?.content ?? []).map((c) => c.text).join("\n");
const report = {};
const t0 = Date.now();
const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "live-smoke", version: "0" } });
report.server = init.result?.serverInfo;
p.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
console.error("Waiting 12 s for the bridge to connect and read the skill index…");
await new Promise((r) => setTimeout(r, 12000));
const tl = await rpc("tools/list", {});
const names = (tl.result?.tools ?? []).map((t) => t.name);
report.toolCount = names.length;
report.hasSkillTools = ["oz_skill_list", "oz_skill_read"].map((n) => names.includes(n));
report.upstreamSkillToolsShown = names.filter((n) => n.startsWith("skill_")).length;
const sl = await rpc("tools/call", { name: "oz_skill_list", arguments: {} });
report.skillList = { isError: sl.result?.isError ?? false, head: text(sl).slice(0, 1200) };
const sr = await rpc("tools/call", { name: "oz_skill_read", arguments: { skill: "it service manager" } });
const srt = text(sr);
report.skillReadLong = { isError: sr.result?.isError ?? false, chars: srt.length, lines: srt.split("\n").length, head: srt.slice(0, 400), tail: srt.slice(-300) };
const lf = await rpc("tools/call", { name: "oz_skill_read", arguments: { skill: "azure-quotas", file: "references/commands.md" } });
report.linkedFile = { isError: lf.result?.isError ?? false, lines: text(lf).split("\n").length, head: text(lf).slice(0, 300) };
const bad = await rpc("tools/call", { name: "oz_skill_read", arguments: { skill: "azure-quotas", file: "../../secret.txt" } });
report.traversal = { isError: bad.result?.isError ?? false, text: text(bad).slice(0, 200) };
const pl = await rpc("prompts/list", {});
report.prompts = (pl.result?.prompts ?? []).length;
const h = await rpc("tools/call", { name: "omniroute_get_health", arguments: {} });
report.health = text(h).slice(0, 200);
const ch = await rpc("tools/call", { name: "oz_chat", arguments: { prompt: "Reply with the single word: pong", max_tokens: 50 } });
report.chat = text(ch).slice(0, 400);
const lc = await rpc("tools/call", { name: "omniroute_list_combos", arguments: {} });
report.manageOnly = text(lc).slice(0, 400); // works with a management key, else explained
report.elapsedMs = Date.now() - t0;
const keys = ["API_KEY", "MCP_KEY", "MANAGE_KEY"]
  .map((k) => process.env[`OZ_${k}`])
  .filter(Boolean);
report.stderrLeaksKey = keys.some((k) => err.includes(k) || JSON.stringify(report).includes(k));
report.stderrTail = err.split("\n").slice(-12).join("\n");
done = true;
p.kill();
if (report.stderrLeaksKey || !report.server || !report.toolCount) process.exitCode = 1;
// Never print a key, even when the bridge leaked one (that is what stderrLeaksKey reports).
let out = JSON.stringify(report, null, 2);
for (const k of keys) out = out.split(k).join("****");
console.log(out);
