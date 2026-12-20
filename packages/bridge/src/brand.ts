/**
 * Product names, in one place. The values come from the repository's brand.json
 * (the bundle inlines it at build time through __BRAND_JSON__; dist/ and src/ read
 * ../../../brand.json). Change a name there, not here: this module only derives
 * the names that follow from it (tool names, file names, env names).
 *
 * Names of the upstream server's own tools (OmniRoute's omniroute_get_health and the rest)
 * are not brand names and do not come from here.
 */
import { readFileSync } from "node:fs";
import { VERSION } from "./version.js";

// Set by scripts/bundle.mjs: the JSON text of brand.json.
declare const __BRAND_JSON__: string | undefined;

export interface BrandFile {
  displayName: string;
  slug: string;
  bridgeName: string;
  skillName: string;
  toolPrefix: string;
  envPrefix: string;
  configDir: string;
  localMarketplace: string;
  author: { name: string; url: string };
  license: string;
  repository: string;
  homepage: string;
  docsUrl: string;
  helpUrl: string;
  upstream: { name: string; url: string; license: string };
  keywords: string[];
  shortDescription: string;
  longDescription: string;
  longDescriptionMcpb: string;
  compatibility: string;
  disclaimer: string;
  /** The self-test prompt. {{selftest}} in text stands for the tool name. */
  selftestPrompt: { name: string; title: string; description: string; text: string };
}

function loadBrand(): BrandFile {
  if (typeof __BRAND_JSON__ === "string") return JSON.parse(__BRAND_JSON__) as BrandFile;
  return JSON.parse(readFileSync(new URL("../../../brand.json", import.meta.url), "utf8")) as BrandFile;
}

export const BRAND: Readonly<BrandFile> = loadBrand();

/** Product name shown to people, e.g. in help text and manifests. */
export const DISPLAY_NAME = BRAND.displayName;
/** Product name with the version, as shown at the top of every report. */
export const DISPLAY_NAME_VERSION = `${DISPLAY_NAME} v${VERSION}`;
/** Plugin / extension id and MCP server key in agent configs. */
export const SLUG = BRAND.slug;
/** CLI name, bundle base name and MCP serverInfo name. */
export const BRIDGE_NAME = BRAND.bridgeName;
/** Bundle file name: <bridgeName>.mjs */
export const BUNDLE_FILE = `${BRAND.bridgeName}.mjs`;
export const SKILL_NAME = BRAND.skillName;
/** "Name (url)": the package.json author form. */
export const AUTHOR_STRING = `${BRAND.author.name} (${BRAND.author.url})`;
/** "by Name (url)": the maker line in help and version output. */
export const MADE_BY = `by ${BRAND.author.name} (${BRAND.author.url})`;
/** Config folder under %APPDATA% / XDG_CONFIG_HOME. */
export const CONFIG_DIR = BRAND.configDir;
export const ENV_PREFIX = BRAND.envPrefix;
/** Troubleshooting page, appended to failure messages. */
export const HELP_URL = BRAND.helpUrl;

const P = BRAND.toolPrefix;
/** Bridge tools. */
export const CHAT_TOOL_NAME = `${P}chat`;
export const MODELS_TOOL_NAME = `${P}models`;
/** Connection report; listed in every tool profile, even when nothing else works. */
export const STATUS_TOOL_NAME = `${P}status`;
export const SKILL_LIST_TOOL_NAME = `${P}skill_list`;
export const SKILL_READ_TOOL_NAME = `${P}skill_read`;
/** Per-skill bridge tools: <prefix>skill__<slug>. */
export const PER_SKILL_TOOL_PREFIX = `${P}skill__`;
/** URI scheme of skill resources: the tool prefix without its trailing "_", plus "-skill" (oz_ gives "oz-skill"). */
export const SKILL_URI_SCHEME = `${P.replace(/[_-]+$/, "").replace(/_/g, "-")}-skill`;

/**
 * A shell command that works for this install. Plugins run the bundle by path and put nothing
 * on PATH, so the bare CLI name only works for an npm install.
 */
export function cliCommand(sub: string, script: string | undefined = process.argv[1]): string {
  return script && script.replace(/\\/g, "/").endsWith(`/${BUNDLE_FILE}`) ? `node "${script}" ${sub}` : `${BRIDGE_NAME} ${sub}`;
}

/** Name of a bridge setting's environment variable: envName("BASE_URL") is ENV_PREFIX + "BASE_URL". */
export const envName = (suffix: string): string => `${ENV_PREFIX}${suffix}`;
