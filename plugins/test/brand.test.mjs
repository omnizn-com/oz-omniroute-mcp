// Names come from brand.json only; manifests show the author in each format's shape; the key
// settings appear in the fixed order and wording everywhere.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BRAND, brandModuleSource, copyLegal, copyWithBrand, ENV_SUFFIXES, nameWithVersion, withVersion } from "../brand.mjs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SETTINGS, envFromUserConfig, userConfigEntries } from "../settings.mjs";
import { buildManifests as claudeCode } from "../claude-code/build.mjs";
import { buildManifest as mcpb } from "../claude-desktop/build.mjs";
import { buildPortableManifest } from "../agent-plugin/layout.mjs";
import { buildManifests as antigravity } from "../antigravity/build.mjs";
import buildClaudeCode from "../claude-code/build.mjs";
import buildCodex from "../codex/build.mjs";
import buildOpencode from "../opencode/build.mjs";

const root = new URL("../../", import.meta.url);
const json = (p) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const AUTHOR = { name: "OmniZen Apps", url: "https://apps.omnizn.com" };
const AUTHOR_STRING = "OmniZen Apps (https://apps.omnizn.com)";

test("brand.json holds the agreed names and texts", () => {
  assert.equal(BRAND.displayName, "OZ OmniRoute MCP Client");
  assert.equal(BRAND.slug, "oz-omniroute");
  assert.equal(BRAND.bridgeName, "oz-omniroute-mcp");
  assert.equal(BRAND.configDir, "oz-omniroute-mcp");
  assert.equal(BRAND.skillName, "oz-omniroute-guide");
  assert.equal(BRAND.localMarketplace, "omnizen-apps");
  assert.equal(BRAND.bundleFile, `${BRAND.bridgeName}.mjs`);
  assert.deepEqual(BRAND.tools, { chat: "oz_chat", models: "oz_models", skillList: "oz_skill_list", skillRead: "oz_skill_read", profile: "oz_profile", profileSet: "oz_profile_set", status: "oz_status", worklog: "oz_worklog", selftest: "oz_selftest" });
  assert.equal(BRAND.env.BASE_URL, "OZ_BASE_URL");
  assert.equal(BRAND.env.API_KEY, "OZ_API_KEY");
  assert.equal(BRAND.legacy, undefined);
  assert.equal(BRAND.legacyEnv, undefined);
  assert.deepEqual(BRAND.author, AUTHOR);
  assert.equal(BRAND.authorString, AUTHOR_STRING);
  assert.equal(BRAND.repository, "https://github.com/omnizn-com/oz-omniroute-mcp");
  assert.equal(BRAND.shortDescription, "Connect AI agents to OmniRoute: LLM proxy with model fallback, MCP gateway tools and built-in usage skills. By OmniZen Apps.");
  for (const d of [BRAND.longDescription, BRAND.longDescriptionMcpb]) {
    assert.ok(d.includes("Unofficial. Made by OmniZen Apps; not affiliated with or endorsed by the OmniRoute project."));
    assert.ok(d.includes("other OpenAI-compatible proxies"));
    assert.doesNotMatch(d, /\u2014/, "no em-dashes");
  }
  assert.ok(BRAND.longDescriptionMcpb.includes(`docs/${BRAND.skillName}`));
  const L = BRAND.longDescription;
  assert.ok(L.indexOf("LLM proxy client") < L.indexOf("MCP gateway tools"), "proxy client first, MCP second");
  assert.ok(L.indexOf("MCP gateway tools") < L.indexOf("bundled skills"), "skills third");
});

const VERSION = json("packages/bridge/package.json").version;

test("package.json files agree with brand.json and with each other", () => {
  const rootPkg = json("package.json");
  const bridge = json("packages/bridge/package.json");
  assert.equal(rootPkg.name, BRAND.slug);
  assert.equal(bridge.name, BRAND.bridgeName);
  assert.deepEqual(Object.keys(bridge.bin), [BRAND.bridgeName]);
  for (const p of [rootPkg, bridge]) {
    assert.equal(p.author, AUTHOR_STRING);
    assert.equal(p.version, VERSION);
    assert.equal(p.repository.url, `git+${BRAND.repository}.git`);
    assert.equal(p.bugs.url, `${BRAND.repository}/issues`);
  }
  assert.equal(VERSION, "0.3.3");
  assert.equal(json("plugins/opencode/plugin/package.json").version, VERSION);
  assert.equal(json("test/mock-server/package.json").version, VERSION);
  assert.match(rootPkg.scripts.build, new RegExp(`-w ${BRAND.bridgeName}\\b`));
});

test("generated brand.mjs has the same values; copied modules import it", async () => {
  const dir = mkdtempSync(join(tmpdir(), "brand-"));
  writeFileSync(join(dir, "brand.mjs"), brandModuleSource());
  const gen = await import(new URL(`file://${join(dir, "brand.mjs").replace(/\\/g, "/")}`).href);
  assert.deepEqual(gen.BRAND, JSON.parse(JSON.stringify(BRAND)));
  assert.deepEqual(gen.ENV_SUFFIXES, ENV_SUFFIXES);
  const src = join(dir, "src.mjs");
  writeFileSync(src, 'import { BRAND } from "../brand.mjs";\nimport x from "../../brand.mjs";\n');
  copyWithBrand(src, join(dir, "out.mjs"));
  assert.equal(readFileSync(join(dir, "out.mjs"), "utf8"), 'import { BRAND } from "./brand.mjs";\nimport x from "./brand.mjs";\n');
});

test("key settings: API key, separate MCP key, management key, in this order and wording", () => {
  const keys = SETTINGS.filter((s) => s.kind === "key");
  assert.deepEqual(keys.map((s) => [s.id, s.title]), [
    ["api_key", "API key"],
    ["mcp_key", "Separate MCP key (optional)"],
    ["manage_key", "Management key (optional)"],
  ]);
  assert.match(keys[0].description, /chat and model lists, and for MCP unless/);
  assert.match(keys[0].description, /under API Keys, with the mcp:connect scope and read scopes/);
  assert.match(keys[0].description, /Do not use a manage key/);
  assert.match(keys[1].description, /Leave blank to reuse the API key/);
  assert.match(keys[2].description, /limits apply/);
  assert.match(keys[2].description, /never used for write tools/);
  const uc = userConfigEntries();
  for (const k of keys) assert.equal(uc[k.id].sensitive, true);
  const env = envFromUserConfig();
  assert.equal(env[BRAND.env.API_KEY], "${user_config.api_key}");
  assert.equal(env[BRAND.env.MCP_KEY], "${user_config.mcp_key}");
  assert.equal(env[BRAND.env.MANAGE_KEY], "${user_config.manage_key}");
});

test("Claude Code manifests: ids, author {name,url}, repository, no engines, userConfig and env", () => {
  const v = claudeCode(VERSION);
  assert.deepEqual(Object.keys(v), [BRAND.slug, BRAND.coworkSlug]);
  const main = v[BRAND.slug];
  assert.deepEqual(main.manifest.author, AUTHOR);
  assert.equal(main.manifest.displayName, BRAND.displayName);
  assert.equal(main.manifest.description, withVersion(VERSION, BRAND.shortDescription));
  assert.equal(main.manifest.repository, BRAND.repository);
  assert.equal(main.manifest.engines, undefined);
  assert.deepEqual(Object.keys(main.manifest.userConfig).slice(0, 4), ["server_address", "api_key", "mcp_key", "manage_key"]);
  const server = main.mcp.mcpServers[BRAND.serverKey];
  assert.deepEqual(server.args, [`\${CLAUDE_PLUGIN_ROOT}/server/${BRAND.bundleFile}`, "serve"]);
  assert.equal(server.env[BRAND.env.MANAGE_KEY], "${user_config.manage_key}");
  assert.ok(!JSON.stringify(v[BRAND.coworkSlug].mcp).includes("user_config"));
  assert.deepEqual(v[BRAND.coworkSlug].manifest.author, AUTHOR);
});

test("MCPB manifest: author {name,url}, skill shipped as docs, manage key field", () => {
  const m = mcpb(VERSION);
  assert.equal(m.name, BRAND.slug);
  assert.equal(m.display_name, nameWithVersion(VERSION));
  assert.deepEqual(m.author, AUTHOR);
  assert.equal(m.long_description, `Version ${VERSION}\n\n${BRAND.longDescriptionMcpb}`);
  assert.equal(m.server.entry_point, `server/${BRAND.bundleFile}`);
  assert.deepEqual(Object.keys(m.user_config).slice(0, 4), ["server_address", "api_key", "mcp_key", "manage_key"]);
  assert.equal(m.user_config.manage_key.title, "Management key (optional)");
  assert.equal(m.server.mcp_config.env[BRAND.env.MANAGE_KEY], "${user_config.manage_key}");
  assert.equal(m.repository.url, BRAND.repository);
});

test("portable plugin.json: slug and author", () => {
  const p = buildPortableManifest(VERSION);
  assert.equal(p.name, BRAND.slug);
  assert.deepEqual(p.author, AUTHOR);
});

test("every package carries the same version, in its version field and at the start of its description", async () => {
  const cc = claudeCode(VERSION);
  const manifests = { claudeCode: cc[BRAND.slug].manifest, cowork: cc[BRAND.coworkSlug].manifest, mcpb: mcpb(VERSION), antigravity: antigravity(VERSION).plugin, portable: buildPortableManifest(VERSION) };
  // Formats whose files are only written by build(): run it with a stand-in bundle.
  const dir = mkdtempSync(join(tmpdir(), "ver-"));
  const bundlePath = join(dir, "bundle.mjs");
  writeFileSync(bundlePath, "");
  const ctx = { root: fileURLToPath(root), bundlePath, skillDir: fileURLToPath(new URL(`skills/${BRAND.skillName}`, root)), version: VERSION };
  await buildClaudeCode({ ...ctx, outDir: join(dir, "cc") });
  await buildOpencode({ ...ctx, outDir: join(dir, "oc") });
  manifests.opencode = JSON.parse(readFileSync(join(dir, "oc/plugin/package.json"), "utf8"));
  for (const [name, m] of Object.entries(manifests)) {
    assert.equal(m.version, VERSION, name);
    assert.ok(m.description.startsWith(`v${VERSION} \u00b7 `), name);
  }
  // Apps that show only the name get the version there; Claude Code shows the version itself.
  assert.equal(manifests.mcpb.display_name, `${BRAND.displayName} v${VERSION}`);
  assert.equal(manifests.antigravity.displayName, `${BRAND.displayName} v${VERSION}`);
  assert.equal(manifests.claudeCode.displayName, BRAND.displayName);
  await buildCodex({ ...ctx, outDir: join(dir, "cx") });
  assert.equal(JSON.parse(readFileSync(join(dir, "cx/.agents/plugins/marketplace.json"), "utf8")).interface.displayName, `${BRAND.displayName} v${VERSION}`);
  for (const uc of [manifests.mcpb.user_config, manifests.claudeCode.userConfig]) {
    assert.ok(Object.values(uc)[0].description.startsWith(`Version ${VERSION}. `));
    assert.equal(Object.values(uc).filter((o) => o.description.includes(VERSION)).length, 1);
  }
  assert.ok(antigravity(VERSION).mcp.mcpServers[BRAND.serverKey].variables[0].description.startsWith(`Version ${VERSION}. `));
  const market = JSON.parse(readFileSync(join(dir, "cc/.claude-plugin/marketplace.json"), "utf8"));
  for (const d of [market.description, ...market.plugins.map((p) => p.description)]) assert.ok(d.startsWith(`v${VERSION} \u00b7 `), d);
  const skill = readFileSync(new URL(`skills/${BRAND.skillName}/SKILL.md`, root), "utf8");
  assert.ok(skill.includes(`version: "${VERSION}"`), "SKILL.md");
  assert.ok(readFileSync(new URL("CHANGELOG.md", root), "utf8").includes(`\n## ${VERSION} - `), "CHANGELOG.md");
});

test("copyLegal puts LICENSE and THIRD-PARTY-NOTICES.md into a plugin folder", () => {
  const dir = mkdtempSync(join(tmpdir(), "legal-"));
  copyLegal(dir);
  assert.match(readFileSync(join(dir, "LICENSE"), "utf8"), /MIT License[\s\S]*Copyright \(c\) 2026 OmniZen Apps \(https:\/\/apps\.omnizn\.com\)/);
  assert.match(readFileSync(join(dir, "THIRD-PARTY-NOTICES.md"), "utf8"), /## OmniRoute[\s\S]*@modelcontextprotocol\/sdk/);
});

// Names used before the product got its current name. None may appear in files that ship
// (tests may name them on purpose, to check that they are ignored).
const RETIRED = [/omnizen-gateway/, /using-llm-gateway/, /using-omniroute/, /LLM_GATEWAY_/, /\bgateway_(chat|models|skill)/, /OmniZen LLM Gateway/, /omnizen-local/, /\bOMNIROUTE_(BASE_URL|PROXY_URL|MCP_URL|PROXY_KEY|API_KEY|MCP_KEY|MANAGE_KEY|TOOL_PROFILE|CONFIG)\b/, /\bPROXY_KEY\b/];

test("public files carry no retired names", () => {
  const out = spawnSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: fileURLToPath(root), encoding: "utf8" });
  if (out.status !== 0) return; // not a git checkout (an exported copy): nothing to compare against
  const files = out.stdout.split("\n").filter((f) => f && !f.startsWith("internal/") && !/package-lock\.json$|\.png$|(^|\/)test\//.test(f));
  const hits = [];
  for (const f of files) {
    let text;
    try { text = readFileSync(new URL(f, root), "utf8"); } catch { continue; }
    for (const re of RETIRED) if (re.test(text)) hits.push(`${f}: ${re}`);
  }
  assert.deepEqual(hits, []);
});

test("installers forward every setting the bridge reads (ENV_SUFFIXES matches packages/bridge/src/config.ts)", () => {
  const src = readFileSync(new URL("packages/bridge/src/config.ts", root), "utf8");
  const block = /export const ENV_SUFFIX = \{([\s\S]*?)\} as const;/.exec(src)[1];
  const bridge = [...block.matchAll(/:\s*"([A-Z_]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...bridge, "CONFIG"].sort(), [...ENV_SUFFIXES].sort());
});

test("formats with URL fields say the URLs can be edited below", () => {
  const entries = userConfigEntries();
  const ids = Object.keys(entries);
  assert.match(entries.server_address.description, /can be edited below/);
  for (const id of ["proxy_url", "mcp_url", "sse_url"]) assert.ok(ids.indexOf(id) > ids.indexOf("server_address"), id);
});
