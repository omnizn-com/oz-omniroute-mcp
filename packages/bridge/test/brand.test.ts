// Every derived name follows from brand.json, so a rename touches brand.json only.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  AUTHOR_STRING,
  BRAND,
  BRIDGE_NAME,
  BUNDLE_FILE,
  CHAT_TOOL_NAME,
  CONFIG_DIR,
  MADE_BY,
  MODELS_TOOL_NAME,
  PER_SKILL_TOOL_PREFIX,
  SKILL_LIST_TOOL_NAME,
  SKILL_READ_TOOL_NAME,
  SKILL_URI_SCHEME,
  envName,
} from "../src/brand.js";
import { BRIDGE_TOOLS, PROXY_TOOLS } from "../src/classify.js";
import { HELP } from "../src/cli.js";

const raw = JSON.parse(readFileSync(new URL("../../../brand.json", import.meta.url), "utf8"));
const P = raw.toolPrefix as string;

describe("brand", () => {
  it("reads brand.json and derives the names", () => {
    expect(BRAND.displayName).toBe(raw.displayName);
    expect(BRIDGE_NAME).toBe(raw.bridgeName);
    expect(BUNDLE_FILE).toBe(`${raw.bridgeName}.mjs`);
    expect(CONFIG_DIR).toBe(raw.configDir);
    expect(AUTHOR_STRING).toBe(`${raw.author.name} (${raw.author.url})`);
    expect(MADE_BY).toBe(`by ${raw.author.name} (${raw.author.url})`);
    expect([CHAT_TOOL_NAME, MODELS_TOOL_NAME, SKILL_LIST_TOOL_NAME, SKILL_READ_TOOL_NAME]).toEqual([`${P}chat`, `${P}models`, `${P}skill_list`, `${P}skill_read`]);
    expect(PER_SKILL_TOOL_PREFIX).toBe(`${P}skill__`);
    expect(SKILL_URI_SCHEME).toBe(`${P.replace(/_+$/, "")}-skill`);
    expect(envName("BASE_URL")).toBe(`${raw.envPrefix}BASE_URL`);
  });

  it("holds the published names (change this test only on a rename)", () => {
    expect(raw.displayName).toBe("OZ OmniRoute MCP Client");
    expect(raw.toolPrefix).toBe("oz_");
    expect(raw.envPrefix).toBe("OZ_");
    expect(raw.author).toEqual({ name: "OmniZen Apps", url: "https://apps.omnizn.com" });
    expect(raw).not.toHaveProperty("legacy");
  });

  it("bridge tools carry the prefix", () => {
    expect(Object.keys(BRIDGE_TOOLS).sort()).toEqual([`${P}chat`, `${P}models`, `${P}profile`, `${P}profile_set`, `${P}selftest`, `${P}skill_list`, `${P}skill_read`, `${P}status`, `${P}worklog`]);
    expect([...PROXY_TOOLS]).toEqual([`${P}chat`, `${P}models`]);
  });

  it("help names the CLI, the maker, the env names, the key guide and where to get help", () => {
    expect(HELP.startsWith(`${raw.bridgeName} `)).toBe(true);
    expect(HELP).toContain(raw.displayName);
    expect(HELP).toContain(`by ${raw.author.name} (${raw.author.url})`);
    expect(HELP).toContain(`${raw.envPrefix}MANAGE_KEY`);
    expect(HELP).toContain(`${raw.envPrefix}API_KEY`);
    expect(HELP).toContain(raw.disclaimer);
    expect(HELP).toContain(`${raw.docsUrl}/API-KEYS.md`);
    expect(HELP).toContain(raw.helpUrl);
    expect(HELP).toContain(`${raw.repository}/issues`);
    expect(HELP).toMatch(new RegExp(`${raw.configDir}[\\\\/]+config\\.json`));
    expect(HELP).not.toMatch(/OMNIROUTE_\*|old .* names/);
  });
});
