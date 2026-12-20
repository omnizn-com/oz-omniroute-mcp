// Product names for the plugin builders and installers, read from the repository's brand.json
// (the one place to change a name). Built plugins get a generated copy of this module with the
// values inlined (writeBrandModule), so an installer copied into dist/ needs no file outside
// its own folder.
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Every setting the bridge reads from the environment, without the prefix (see packages/bridge/src/config.ts). */
export const ENV_SUFFIXES = [
  "BASE_URL", "PROXY_URL", "MCP_URL", "SSE_URL", "MCP_MODE",
  "API_KEY", "MCP_KEY", "MANAGE_KEY",
  "TOOL_PROFILE", "TOOL_ALLOW", "TOOL_DENY", "TIMEOUT_MS", "DEFAULT_MODEL", "FALLBACK_MODELS",
  "STRIP_ADDITIONAL_PROPERTIES", "LOG_LEVEL", "SKILL_TOOLS", "SHOW_UPSTREAM_SKILL_TOOLS", "SKILL_PROMPTS",
  "MAX_RESPONSE_BYTES", "MAX_RESULT_BYTES", "CHAT_BUDGET_MS", "PROVIDER_PLANS",
  "FILE_ROOTS", "FILE_MAX_BYTES", "FILES_MAX_TOTAL", "CONFIG",
];

/** brand.json plus the names that follow from it. Data only, so it can be inlined as JSON. */
export function deriveBrand(raw) {
  const p = raw.toolPrefix;
  const env = Object.fromEntries(ENV_SUFFIXES.map((s) => [s, raw.envPrefix + s]));
  return {
    ...raw,
    /** package.json form: "Name (url)". */
    authorString: `${raw.author.name} (${raw.author.url})`,
    bundleFile: `${raw.bridgeName}.mjs`,
    /** MCP server key in agent configs. */
    serverKey: raw.slug,
    coworkSlug: `${raw.slug}-cowork`,
    mcpbFile: `${raw.slug}.mcpb`,
    tools: { chat: `${p}chat`, models: `${p}models`, skillList: `${p}skill_list`, skillRead: `${p}skill_read`, profile: `${p}profile`, profileSet: `${p}profile_set`, status: `${p}status`, worklog: `${p}worklog`, selftest: `${p}selftest` },
    env,
    allEnvNames: Object.values(env),
  };
}

const raw = JSON.parse(readFileSync(new URL("../brand.json", import.meta.url), "utf8"));
export const BRAND = deriveBrand(raw);

/**
 * A description that starts with the version. Several apps show the description, but not the
 * version field, in their plugin list and settings screen.
 */
export const withVersion = (version, text) => `v${version} \u00b7 ${text}`;

/**
 * Product name with the version, for apps whose plugin list and settings screen show only the
 * name (Claude Desktop). Not for names an installer later compares with, such as provider names.
 */
export const nameWithVersion = (version) => `${BRAND.displayName} v${version}`;

/** Source of a standalone brand.mjs with the values inlined (same exports: BRAND, ENV_SUFFIXES). */
export function brandModuleSource() {
  return (
    "// Generated from brand.json by the plugin build. Do not edit: change brand.json and rebuild.\n" +
    `export const ENV_SUFFIXES = ${JSON.stringify(ENV_SUFFIXES)};\n` +
    `export const BRAND = ${JSON.stringify(BRAND, null, 2)};\n`
  );
}

/** Files every built plugin ships next to its bridge copy: the project license and the third-party notices. */
export const LEGAL_FILES = ["LICENSE", "THIRD-PARTY-NOTICES.md"];

/** Copy LICENSE and THIRD-PARTY-NOTICES.md from the repository root into dir. */
export function copyLegal(dir) {
  for (const f of LEGAL_FILES) copyFileSync(new URL(`../${f}`, import.meta.url), join(dir, f));
}

export function writeBrandModule(dir) {
  writeFileSync(join(dir, "brand.mjs"), brandModuleSource());
}

/**
 * Copy a source module that imports "../brand.mjs" (or "../../brand.mjs") into a built folder,
 * pointing the import at a generated brand.mjs that sits `rel` away ("./brand.mjs" by default).
 */
export function copyWithBrand(src, dst, rel = "./brand.mjs") {
  const text = readFileSync(src, "utf8").replace(/(["'])(?:\.\.\/)+brand\.mjs\1/g, `$1${rel}$1`);
  writeFileSync(dst, text);
}
