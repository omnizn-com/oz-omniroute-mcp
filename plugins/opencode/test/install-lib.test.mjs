import test from "node:test";
import assert from "node:assert/strict";
import { applyInstall, applyUninstall, detectShape, parseConfigText } from "../install-lib.mjs";
import { defaultConfigPath, normalizeBase, resolveSettings } from "../plugin/derive.mjs";
import { BRAND } from "../../brand.mjs";

const B = `/opt/oc/${BRAND.slug}/${BRAND.bundleFile}`;
const K = BRAND.serverKey;
const E = BRAND.env;

test("install into empty config uses V2 shape", () => {
  const { config, shape } = applyInstall({}, { bundlePath: B });
  assert.equal(shape, "v2");
  assert.deepEqual(config.mcp.servers[K].command, ["node", B, "serve"]);
  const env = config.mcp.servers[K].environment;
  assert.equal(env[E.MCP_KEY], `{env:${E.MCP_KEY}}`);
  assert.equal(env[E.MANAGE_KEY], `{env:${E.MANAGE_KEY}}`);
  assert.deepEqual(Object.keys(env), ["BASE_URL", "API_KEY", "MCP_KEY", "MANAGE_KEY", "TOOL_PROFILE"].map((x) => E[x]));
  assert.equal(config.mcp.servers[K].enabled, undefined);
});

test("V1-shaped config stays V1", () => {
  const cfg = { mcp: { other: { type: "remote", url: "x" } }, provider: {} };
  assert.equal(detectShape(cfg), "v1");
  const { config } = applyInstall(cfg, { bundlePath: B });
  assert.equal(config.mcp[K].enabled, true);
  assert.deepEqual(config.mcp.other, cfg.mcp.other);
});

test("merge preserves unrelated keys and does not mutate input", () => {
  const cfg = { theme: "x", mcp: { servers: { a: { type: "local", command: ["a"] } } } };
  const copy = structuredClone(cfg);
  const { config } = applyInstall(cfg, { bundlePath: B });
  assert.deepEqual(cfg, copy);
  assert.equal(config.theme, "x");
  assert.ok(config.mcp.servers.a && config.mcp.servers[K]);
});

test("foreign entry of our name is protected unless forced", () => {
  const cfg = { mcp: { servers: { [K]: { type: "remote", url: "u" } } } };
  assert.throws(() => applyInstall(cfg, { bundlePath: B }), /not ours/);
  assert.ok(applyInstall(cfg, { bundlePath: B, force: true }).config.mcp.servers[K].command);
});

test("provider registration is opt-in and shape-specific", () => {
  assert.equal(applyInstall({}, { bundlePath: B }).config.providers, undefined);
  const v2 = applyInstall({}, { bundlePath: B, provider: { baseURL: "http://h:20128/v1", models: ["m1"] } }).config;
  assert.equal(v2.providers[K].settings.baseURL, "http://h:20128/v1");
  assert.deepEqual(v2.providers[K].env, [E.API_KEY]);
  const v1 = applyInstall({ provider: {} }, { bundlePath: B, provider: { baseURL: "http://h:20128/v1" } }).config;
  assert.equal(v1.provider[K].options.apiKey, `{env:${E.API_KEY}}`);
});

test("uninstall removes only ours and restores the original", () => {
  const orig = { theme: "x", mcp: { servers: { a: { type: "local", command: ["a"] } } } };
  const inst = applyInstall(orig, { bundlePath: B, provider: { baseURL: "http://h/v1" } }).config;
  const { config, changes } = applyUninstall(inst);
  assert.equal(changes.length, 2);
  assert.equal(config.providers, undefined);
  assert.equal(config.$schema, "https://opencode.ai/config.json"); // $schema kept (harmless)
  delete config.$schema;
  assert.deepEqual(config, orig);
});

test("uninstall leaves a foreign entry alone and cleans empty containers", () => {
  const foreign = { mcp: { servers: { [K]: { type: "remote", url: "u" } } } };
  assert.equal(applyUninstall(foreign).changes.length, 0);
  const only = applyInstall({}, { bundlePath: B }).config;
  assert.equal(applyUninstall(only).config.mcp, undefined);
});

test("entries the user named omniroute are not ours: kept on install and uninstall", () => {
  const mine = { mcp: { servers: { omniroute: { type: "local", command: ["node", "/x/omniroute-mcp.mjs", "serve"] } } }, providers: { omniroute: { name: "OmniRoute" } } };
  const { config } = applyInstall(mine, { bundlePath: B, provider: { baseURL: "http://h/v1" } });
  assert.deepEqual(config.mcp.servers.omniroute, mine.mcp.servers.omniroute);
  assert.deepEqual(config.providers.omniroute, mine.providers.omniroute);
  assert.deepEqual(applyUninstall(mine).changes, []);
});

test("parseConfigText accepts JSON/BOM/empty, refuses JSONC", () => {
  assert.equal(parseConfigText("").ok, true);
  assert.equal(parseConfigText('\uFEFF{"a":1}').config.a, 1);
  assert.equal(parseConfigText('{\n // c\n "a":1}').ok, false);
  assert.equal(parseConfigText('{"a":1,}').ok, false);
  assert.equal(parseConfigText("[]").ok, false);
});

test("URL derivation and placeholder handling; other prefixes are ignored", () => {
  assert.equal(normalizeBase("192.168.1.10"), "http://192.168.1.10:20128");
  assert.equal(normalizeBase("host:1234/"), "http://host:1234");
  assert.equal(normalizeBase("https://gateway.example.com/"), "https://gateway.example.com");
  assert.equal(normalizeBase(`{env:${E.BASE_URL}}`), undefined);
  assert.equal(normalizeBase("  "), undefined);
  const s = resolveSettings({ [E.BASE_URL]: "10.0.0.2" }, {});
  assert.equal(s.proxyUrl, "http://10.0.0.2:20128/v1");
  assert.equal(resolveSettings({ [E.BASE_URL]: "10.0.0.2", [E.PROXY_URL]: "http://p/v1" }, {}).proxyUrl, "http://p/v1");
  assert.equal(resolveSettings({}, { baseUrl: "h" }).proxyUrl, "http://h:20128/v1");
  assert.equal(resolveSettings({ OMNIROUTE_BASE_URL: "10.0.0.3" }, {}).proxyUrl, undefined);
});

test("config file: the configDir location; the CONFIG variable wins", () => {
  assert.match(defaultConfigPath({ XDG_CONFIG_HOME: "/cfg", APPDATA: "/cfg" }), new RegExp(`${BRAND.configDir}[\\\\/]config\\.json$`));
  assert.equal(defaultConfigPath({ [E.CONFIG]: "/y.json" }), "/y.json");
});
