import test from "node:test";
import assert from "node:assert/strict";
import { mergeToml, uninstallToml, buildBlock } from "../install-codex.mjs";
import { BRAND } from "../../brand.mjs";

const K = BRAND.serverKey;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const block = buildBlock(`C:\\x\\${BRAND.bundleFile}`);
const other = 'model = "gpt-x"\n\n[mcp_servers.other]\ncommand = "foo"\n';

test("inserts and preserves other content", () => {
  const r = mergeToml(other, block);
  assert.equal(r.action, "inserted");
  assert.ok(r.text.startsWith(other));
  assert.ok(r.text.includes(`[mcp_servers.${K}]`));
  assert.ok(r.text.includes(`args = ["C:/x/${BRAND.bundleFile}", "serve"]`));
});
test("idempotent", () => {
  const a = mergeToml(other, block).text;
  const b = mergeToml(a, block);
  assert.equal(b.text, a);
  assert.equal(b.action, "updated");
});
test("updates in place when path changes", () => {
  const a = mergeToml(other + "\n[tail]\nx = 1\n", block).text;
  const b = mergeToml(a, buildBlock("/new/path.mjs")).text;
  assert.ok(b.includes('"/new/path.mjs"') && !b.includes("C:/x"));
  assert.ok(b.endsWith("[tail]\nx = 1\n") || b.includes("[tail]"));
  assert.equal(b.match(new RegExp(`\\[mcp_servers\\.${esc(K)}\\]`, "g")).length, 1);
});
test("replaces an unmanaged table of ours with its subtables, keeps neighbours", () => {
  const src = `[mcp_servers.${K}]\ncommand="old"\n[mcp_servers.${K}.env]\nA="1"\n[keep]\nz=1\n`;
  const r = mergeToml(src, block);
  assert.equal(r.action, "replaced-unmanaged");
  assert.ok(!r.text.includes('"old"') && !r.text.includes('A="1"'));
  assert.ok(r.text.includes("[keep]\nz=1"));
});
test("uninstall removes only our block and round-trips", () => {
  const a = mergeToml(other, block).text;
  assert.equal(uninstallToml(a).text, other);
  assert.equal(uninstallToml(other).action, "absent");
  assert.equal(uninstallToml(mergeToml("", block).text).text, "");
});
test("CRLF preserved", () => {
  const src = 'a = 1\r\n';
  const r = mergeToml(src, block).text;
  assert.ok(!/[^\r]\n/.test(r));
});
test("unbalanced markers are refused instead of splicing user lines", () => {
  const a = mergeToml(other, block).text;
  const endRe = new RegExp(`# <<< ${esc(BRAND.slug)} <<<\\r?\\n`);
  const noEnd = a.replace(endRe, "") + `\n[mine]\nkeep = 1\n# <<< ${BRAND.slug} <<<\n`;
  assert.throws(() => mergeToml(a.replace(endRe, ""), block), /incomplete or repeated/);
  assert.throws(() => uninstallToml(a + a), /incomplete or repeated/);
  // A moved END marker that now encloses the user's own table is refused too.
  assert.throws(() => mergeToml(noEnd, block), /not ours \(\[mine\]\)/);
});
test("env_vars forwards every bridge setting and the config-path variables, never a value", () => {
  const t = block.join("\n");
  for (const v of [...BRAND.allEnvNames, "APPDATA", "XDG_CONFIG_HOME"]) assert.ok(t.includes(`"${v}"`), v);
  for (const s of ["BASE_URL", "API_KEY", "MANAGE_KEY", "SKILL_TOOLS", "CHAT_BUDGET_MS", "CONFIG"]) assert.ok(t.includes(`"${BRAND.envPrefix}${s}"`), s);
  assert.ok(!/KEY\s*=/.test(t), "no key values in the block");
});

test("tables and managed blocks of other tools are left alone", () => {
  const foreign = ["# >>> some-other-tool (managed) >>>", "[mcp_servers.other-tool]", 'command = "x"', "# <<< some-other-tool <<<"].join("\n");
  const src = '[mcp_servers.omniroute]\ncommand = "mine"\n\n' + foreign + "\n";
  const r = mergeToml(src, block);
  assert.equal(r.action, "inserted");
  assert.ok(r.text.startsWith(src));
  assert.equal(uninstallToml(r.text).text, src);
});
