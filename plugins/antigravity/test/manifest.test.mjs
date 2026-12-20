import test from "node:test";
import assert from "node:assert/strict";
import { buildManifests, PLUGIN_JSON_KEYS } from "../build.mjs";
import { BRAND } from "../../brand.mjs";

const { plugin, mcp } = buildManifests("0.2.0");
const server = mcp.mcpServers[BRAND.serverKey];

test("plugin.json uses only verified closed-schema keys", () => {
  for (const k of Object.keys(plugin)) assert.ok(PLUGIN_JSON_KEYS.includes(k), `unknown key ${k}`);
  assert.match(plugin.name, /^[a-z][a-z0-9-]*$/);
  assert.equal(plugin.name, BRAND.slug);
  assert.equal(plugin.version, "0.2.0");
  assert.deepEqual(plugin.author, BRAND.author);
  assert.equal(plugin.repository, BRAND.repository);
  assert.equal(plugin.homepage, BRAND.homepage);
  assert.match(plugin.author.url, /^https:\/\//);
});

test("mcp_config.json: stdio bridge, ${} env, variables match env refs", () => {
  assert.equal(server.command, "node");
  assert.deepEqual(server.args, [`\${PLUGIN_ROOT}/server/${BRAND.bundleFile}`, "serve"]);
  const refs = Object.values(server.env).map((v) => v.match(/^\$\{([A-Z_]+)\}$/)?.[1]);
  assert.ok(refs.every(Boolean));
  assert.deepEqual([...refs].sort(), server.variables.map((v) => v.name).sort());
  for (const v of server.variables) {
    assert.ok(v.name && v.title && v.description);
    for (const k of Object.keys(v)) assert.ok(["name", "title", "description", "link"].includes(k));
  }
});

test("variables: address, then API key, separate MCP key, management key, provider plans, in that order", () => {
  assert.deepEqual(
    server.variables.map((v) => v.name),
    ["BASE_URL", "API_KEY", "MCP_KEY", "MANAGE_KEY", "PROVIDER_PLANS"].map((x) => BRAND.env[x]),
  );
  assert.deepEqual(server.variables.slice(1).map((v) => v.title), [
    "API key",
    "Separate MCP key (optional: enter - to reuse the API key)",
    "Management key (optional: enter - to skip)",
    "Provider plans (optional: enter - to skip)",
  ]);
  assert.match(server.variables[1].description, /mcp:connect/);
  assert.match(server.variables[1].description, /not use a manage key/);
  assert.match(server.variables[2].description, /reuse the API key\. Pasting the API key again works too\./);
  assert.match(server.variables[3].description, /never used for write tools/i);
});

test("optional variables say how to skip them, since the dialog has no required flag or default", () => {
  const optional = server.variables.slice(2);
  for (const v of optional) {
    assert.match(v.title, /optional: enter - to/);
    assert.match(v.description, /^Enter - \(a single dash\) to /);
    assert.doesNotMatch(v.description, /leave blank/i);
    assert.equal("required" in v || "default" in v, false);
  }
  // The required fields carry no skip text.
  for (const v of server.variables.slice(0, 2)) assert.doesNotMatch(v.title + v.description, /enter -|single dash/i);
  for (const v of server.variables) if (v.link) assert.match(v.link, /^https:\/\/github\.com\/omnizn-com\//);
});

test("descriptions do not point at fields the dialog does not show", () => {
  const address = server.variables[0].description;
  assert.match(address, /URLs are derived from it\. To override them, run the bridge's setup command \(see https:\S*\/configuration\.md\)\./);
  for (const v of server.variables) assert.doesNotMatch(v.description, /\b(below|above)\b/i);
});

test("no secrets or URLs hard-coded", () => {
  assert.doesNotMatch(JSON.stringify(server.env), /(sk-|http:\/\/)/);
});
