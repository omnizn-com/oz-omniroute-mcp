import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { mergeYaml, uninstallYaml, hermesHome } from "../install-hermes.mjs";

const P = "C:\\h\\oz-omniroute-mcp.mjs";
const withOthers = "model:\n  provider: custom\n\nmcp_servers:\n  other:\n    command: foo\n\nskills:\n  x: 1\n";

test("creates mcp_servers when missing, preserves content", () => {
  const src = "model:\n  provider: custom\n";
  const r = mergeYaml(src, P);
  assert.equal(r.action, "inserted");
  assert.ok(r.text.startsWith(src));
  assert.ok(r.text.includes("mcp_servers:\n  oz-omniroute:\n    command: node"));
  assert.ok(r.text.includes('"C:/h/oz-omniroute-mcp.mjs"'));
  assert.ok(r.text.includes('OZ_API_KEY: "${OZ_API_KEY}"'));
  assert.ok(r.text.includes('OZ_MANAGE_KEY: "${OZ_MANAGE_KEY}"'));
  assert.ok(!/OMNIROUTE_|LLM_GATEWAY_/.test(r.text), "only the current names are forwarded");
});
test("inserts under existing mcp_servers, idempotent", () => {
  const a = mergeYaml(withOthers, P).text;
  assert.ok(a.includes("  other:\n    command: foo"));
  assert.ok(a.includes("skills:\n  x: 1"));
  assert.equal((a.match(/mcp_servers:/g) || []).length, 1);
  const b = mergeYaml(a, P);
  assert.equal(b.text, a);
  assert.equal(b.action, "updated");
});
test("update in place changes path", () => {
  const a = mergeYaml(withOthers, P).text;
  const b = mergeYaml(a, "/new.mjs").text;
  assert.ok(b.includes('"/new.mjs"') && !b.includes("C:/h"));
});
test("replaces an unmanaged child of ours", () => {
  const src = "mcp_servers:\n  oz-omniroute:\n    command: old\n    args: [a]\n  keep:\n    command: k\n";
  const r = mergeYaml(src, P);
  assert.equal(r.action, "replaced-unmanaged");
  assert.ok(!r.text.includes("command: old"));
  assert.ok(r.text.includes("  keep:\n    command: k"));
});
test("uninstall round-trips both shapes", () => {
  assert.equal(uninstallYaml(mergeYaml(withOthers, P).text).text, withOthers);
  const src = "model:\n  provider: custom\n";
  assert.equal(uninstallYaml(mergeYaml(src, P).text).text, src);
  assert.equal(uninstallYaml(src).action, "absent");
});
test("rejects inline mcp_servers map", () => {
  assert.throws(() => mergeYaml("mcp_servers: {a: {command: x}}\n", P));
});
test("hermesHome honours HERMES_HOME", () => {
  assert.ok(hermesHome({ HERMES_HOME: "/tmp/hh" }, "/home/u", "linux").endsWith("hh"));
  assert.equal(hermesHome({}, "/home/u", "linux"), join("/home/u", ".hermes"));
});
test("uninstall keeps mcp_servers when the user added servers under our created key", () => {
  const src = "model:\n  provider: custom\n";
  const installed = mergeYaml(src, P).text + "  mine:\n    command: x\n";
  const r = uninstallYaml(installed);
  assert.equal(r.text, "model:\n  provider: custom\n\nmcp_servers:\n  mine:\n    command: x\n");
});
test("unbalanced markers are refused", () => {
  const a = mergeYaml(withOthers, P).text;
  assert.throws(() => mergeYaml(a.replace(/.*# <<< oz-omniroute <<<\n/, ""), P), /incomplete or repeated/);
  assert.throws(() => uninstallYaml(a.replace(/.*# >>> oz-omniroute.*\n/, "")), /incomplete or repeated/);
});
test("a moved END marker enclosing the user's server is refused", () => {
  const a = mergeYaml(withOthers, P).text;
  const moved = a.replace(/(.*# <<< oz-omniroute <<<\n)([\s\S]*?command: foo\n)/, "$2$1");
  assert.notEqual(moved, a);
  assert.throws(() => mergeYaml(moved, P), /not ours/);
});

test("an `omniroute:` server the user wrote is left alone", () => {
  const src = "mcp_servers:\n  omniroute:\n    command: mine\n";
  const r = mergeYaml(src, P);
  assert.equal(r.action, "inserted");
  assert.ok(r.text.includes("  omniroute:\n    command: mine"));
  assert.equal(uninstallYaml(r.text).text, src);
});
