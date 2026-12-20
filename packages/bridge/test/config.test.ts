import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ENV, ENV_SUFFIX, cleanValue, defaultConfigPath, loadConfig, redactConfig, splitList } from "../src/config.js";
import { CONFIG_DIR, ENV_PREFIX } from "../src/brand.js";
import { envName as E } from "../src/brand.js";

const file = (obj: unknown) => () => JSON.stringify(obj);
const none = () => undefined;

describe("config precedence", () => {
  it("env beats file beats derived", () => {
    const l = loadConfig({
      env: { [E("BASE_URL")]: "10.0.0.9", [E("MCP_KEY")]: "env-mcp-key-1234" },
      configPath: "/x/config.json",
      readFile: file({ baseUrl: "10.0.0.1", mcpKey: "file-mcp-key", apiKey: "file-proxy-key-abcd", toolProfile: "admin" }),
    });
    expect(l.config.baseUrl).toBe("10.0.0.9");
    expect(l.sources.baseUrl).toBe("env");
    expect(l.config.mcpKey).toBe("env-mcp-key-1234");
    expect(l.config.apiKey).toBe("file-proxy-key-abcd");
    expect(l.sources.apiKey).toBe("file");
    expect(l.config.toolProfile).toBe("admin");
    expect(l.endpoints?.proxyUrl).toBe("http://10.0.0.9:20128/v1");
    expect(l.endpoints?.mcpStreamUrl).toBe("http://10.0.0.9:20128/api/mcp/stream");
    expect(l.configFileFound).toBe(true);
  });

  it("blank env values and unresolved placeholders fall through to the file", () => {
    const l = loadConfig({
      env: { [E("BASE_URL")]: "   ", [E("API_KEY")]: "${user_config.api_key}", [E("MCP_KEY")]: "{env:MCP}", [E("PROXY_URL")]: "" },
      configPath: "/x/c.json",
      readFile: file({ baseUrl: "https://gw.example.com", apiKey: "from-file-key" }),
    });
    expect(l.config.baseUrl).toBe("https://gw.example.com");
    expect(l.config.apiKey).toBe("from-file-key");
    // No MCP key anywhere: the API key is reused for MCP.
    expect(l.config.mcpKey).toBe("from-file-key");
    expect(l.sources.mcpKey).toBe("apiKey");
    expect(l.endpoints?.proxyUrl).toBe("https://gw.example.com/v1");
    expect(l.warnings.some((w) => w.includes("OZ_API_KEY") && w.includes("placeholder"))).toBe(true);
  });

  it("blank values in the file count as unset; edited URLs are kept", () => {
    const l = loadConfig({
      env: {},
      configPath: "/c.json",
      readFile: file({ baseUrl: "10.0.0.5", proxyUrl: "", mcpUrl: "http://10.0.0.5:9999/api/mcp/stream", fallbackModels: [] }),
    });
    expect(l.endpoints?.proxyUrl).toBe("http://10.0.0.5:20128/v1");
    expect(l.endpoints?.mcpStreamUrl).toBe("http://10.0.0.5:9999/api/mcp/stream");
    expect(l.endpoints?.overridden).toEqual(["mcpStreamUrl"]);
    expect(l.config.fallbackModels).toEqual([]);
  });

  it("defaults when nothing is set", () => {
    const l = loadConfig({ env: {}, configPath: "/none.json", readFile: none });
    expect(l.config.mcpMode).toBe("auto");
    expect(l.config.toolProfile).toBe("read");
    expect(l.config.timeoutMs).toBe(120_000);
    expect(l.endpoints).toBeUndefined();
    expect(l.endpointError).toMatch(/OZ_BASE_URL/);
    expect(l.configFileFound).toBe(false);
  });

  it("parses lists, numbers, modes and booleans; warns on bad values", () => {
    const l = loadConfig({
      env: {
        [E("BASE_URL")]: "h",
        [E("FALLBACK_MODELS")]: "a/b, c/d\n e",
        [E("TOOL_ALLOW")]: "omniroute_web_search notion_*",
        [E("TIMEOUT_MS")]: "500",
        [E("MCP_MODE")]: "streamable-http",
        [E("TOOL_PROFILE")]: "admn",
        [E("STRIP_ADDITIONAL_PROPERTIES")]: "true",
      },
      configPath: "/n",
      readFile: none,
    });
    expect(l.config.fallbackModels).toEqual(["a/b", "c/d", "e"]);
    expect(l.config.toolAllow).toEqual(["omniroute_web_search", "notion_*"]);
    expect(l.config.timeoutMs).toBe(120_000);
    expect(l.config.mcpMode).toBe("stream");
    expect(l.config.toolProfile).toBe("read");
    expect(l.config.stripAdditionalProperties).toBe(true);
    expect(l.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it("ignores an invalid file with a warning", () => {
    const l = loadConfig({ env: { [E("BASE_URL")]: "h" }, configPath: "/c", readFile: () => "{not json" });
    expect(l.config.baseUrl).toBe("h");
    expect(l.warnings[0]).toMatch(/not valid JSON/);
    const l2 = loadConfig({ env: {}, configPath: "/c", readFile: file({ baseUrl: 5, extra: 1 }) });
    expect(l2.warnings[0]).toMatch(/invalid/);
  });

  it("warns on unknown file keys", () => {
    const l = loadConfig({ env: {}, configPath: "/c", readFile: file({ baseUrl: "h", base_url: "x" }) });
    expect(l.warnings.join()).toMatch(/unknown keys.*base_url/);
  });
});

describe("config path", () => {
  it(`uses APPDATA on Windows, XDG elsewhere, the CONFIG variable when set`, () => {
    expect(defaultConfigPath({ env: { APPDATA: "C:\\Users\\u\\AppData\\Roaming" }, platform: "win32", home: "C:\\Users\\u" })).toMatch(new RegExp(`${CONFIG_DIR}[\\\\/]config\\.json$`));
    expect(defaultConfigPath({ env: { APPDATA: "C:\\R" }, platform: "win32", home: "C:\\Users\\u" }).startsWith("C:\\R")).toBe(true);
    expect(defaultConfigPath({ env: { XDG_CONFIG_HOME: "/xdg" }, platform: "linux", home: "/home/u" })).toBe(join("/xdg", CONFIG_DIR, "config.json"));
    expect(defaultConfigPath({ env: {}, platform: "darwin", home: "/Users/u" })).toBe(join("/Users/u/.config", CONFIG_DIR, "config.json"));
    expect(defaultConfigPath({ env: { [E("CONFIG")]: "/etc/o.json" }, platform: "linux", home: "/h" })).toBe("/etc/o.json");
  });

  it("reads only the current location", () => {
    const files: Record<string, string> = { [join("/xdg", CONFIG_DIR, "config.json")]: JSON.stringify({ baseUrl: "10.0.0.8" }) };
    const l = loadConfig({ env: { XDG_CONFIG_HOME: "/xdg" }, platform: "linux", home: "/home/u", readFile: (p) => files[p] });
    expect(l.configFileFound).toBe(true);
    expect(l.configPath).toBe(join("/xdg", CONFIG_DIR, "config.json"));
    expect(l.savePath).toBe(l.configPath);
    expect(l.config.baseUrl).toBe("10.0.0.8");
    const l3 = loadConfig({ env: { XDG_CONFIG_HOME: "/xdg" }, platform: "linux", home: "/home/u", configPath: "/missing.json", readFile: (p) => files[p] });
    expect(l3.configFileFound).toBe(false);
  });
});

describe("env names", () => {
  it("every setting is ENV_PREFIX + its suffix", () => {
    for (const [field, suffix] of Object.entries(ENV_SUFFIX)) {
      expect(ENV[field as keyof typeof ENV]).toBe(`${ENV_PREFIX}${suffix}`);
    }
  });

  it("names with any other prefix are ignored", () => {
    const l = loadConfig({ env: { OMNIROUTE_BASE_URL: "10.0.0.1", LLM_GATEWAY_API_KEY: "other-key-1" }, configPath: "/n", readFile: none });
    expect(l.config.baseUrl).toBeUndefined();
    expect(l.config.apiKey).toBeUndefined();
    expect(l).not.toHaveProperty("legacyEnvUsed");
  });
});

describe("keys", () => {
  it("a blank MCP key reuses the API key; a separate MCP key (env or file) wins", () => {
    const reuse = loadConfig({ env: { [E("BASE_URL")]: "h", [E("API_KEY")]: "api-key-1234", [E("MCP_KEY")]: "" }, configPath: "/n", readFile: none });
    expect(reuse.config.mcpKey).toBe("api-key-1234");
    expect(reuse.sources.mcpKey).toBe("apiKey");
    const sep = loadConfig({ env: { [E("BASE_URL")]: "h", [E("API_KEY")]: "api-key-1234", [E("MCP_KEY")]: "mcp-key-5678" }, configPath: "/n", readFile: none });
    expect(sep.config.mcpKey).toBe("mcp-key-5678");
    expect(sep.sources.mcpKey).toBe("env");
    const fromFile = loadConfig({ env: { [E("API_KEY")]: "api-key-1234" }, configPath: "/c", readFile: file({ baseUrl: "h", mcpKey: "file-mcp-key" }) });
    expect(fromFile.config.mcpKey).toBe("file-mcp-key");
    const none2 = loadConfig({ env: { [E("BASE_URL")]: "h" }, configPath: "/n", readFile: none });
    expect(none2.config.mcpKey).toBeUndefined();
    expect(none2.sources.mcpKey).toBe("default");
  });

  it("management key: env or file, never derived from the other keys", () => {
    const l = loadConfig({ env: { [E("API_KEY")]: "api-key-1234" }, configPath: "/c", readFile: file({ baseUrl: "h", manageKey: "file-manage-key" }) });
    expect(l.config.manageKey).toBe("file-manage-key");
    expect(loadConfig({ env: { [E("API_KEY")]: "api-key-1234" }, configPath: "/n", readFile: none }).config.manageKey).toBeUndefined();
  });

  it("a lone dash counts as blank (dialogs that refuse an empty optional field)", () => {
    const l = loadConfig({ env: { [E("BASE_URL")]: "h", [E("API_KEY")]: "api-key-1234", [E("MCP_KEY")]: " - ", [E("MANAGE_KEY")]: "-" }, configPath: "/n", readFile: none });
    expect(l.config.mcpKey).toBe("api-key-1234");
    expect(l.config.manageKey).toBeUndefined();
  });

  it("the API key pasted again into the optional fields counts as reuse (Antigravity's dialog insists on a value)", () => {
    const same = loadConfig({
      env: { [E("BASE_URL")]: "h", [E("API_KEY")]: "api-key-1234", [E("MCP_KEY")]: "api-key-1234", [E("MANAGE_KEY")]: "api-key-1234" },
      configPath: "/n",
      readFile: none,
    });
    expect(same.config.mcpKey).toBe("api-key-1234");
    expect(same.sources.mcpKey).toBe("apiKey");
    // The MCP session already uses this key, so a management session with it would add nothing.
    expect(same.config.manageKey).toBeUndefined();
    expect(same.sources.manageKey).toBe("default");
    expect(same.warnings.some((w) => /management key is the same as the MCP key/.test(w))).toBe(true);
    // A management key that differs from the MCP key is kept, even when it equals the API key.
    const split = loadConfig({
      env: { [E("BASE_URL")]: "h", [E("API_KEY")]: "api-key-1234", [E("MCP_KEY")]: "mcp-key-5678", [E("MANAGE_KEY")]: "api-key-1234" },
      configPath: "/n",
      readFile: none,
    });
    expect(split.config.manageKey).toBe("api-key-1234");
  });
});

describe("helpers", () => {
  it("cleanValue and splitList", () => {
    expect(cleanValue("  ")).toBeUndefined();
    expect(cleanValue("${X}")).toBeUndefined();
    expect(cleanValue(" v ")).toBe("v");
    expect(splitList(["a", " ", "${X}"])).toEqual(["a"]);
  });
  it("redactConfig masks keys", () => {
    const l = loadConfig({ env: { [E("BASE_URL")]: "h", [E("API_KEY")]: "sk-abcdefghijkl1234" }, configPath: "/n", readFile: none });
    const r = redactConfig(l.config);
    expect(JSON.stringify(r)).not.toContain("abcdefghijkl");
    expect(r.apiKey).toBe("**** (set)");
    expect(JSON.stringify(r)).not.toContain("1234");
    const m = redactConfig(loadConfig({ env: { [E("BASE_URL")]: "h", [E("MANAGE_KEY")]: "manage-secret-9876" }, configPath: "/n", readFile: none }).config);
    expect(m.manageKey).toBe("**** (set)");
    expect(JSON.stringify(m)).not.toContain("manage-secret");
  });
});
