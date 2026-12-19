import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildConfigFile, envLines, parseKeyLines, writeConfigFile } from "../src/setup.js";
import { loadConfig } from "../src/config.js";

describe("setup helpers", () => {
  it("stores only edited URLs", () => {
    const f = buildConfigFile({
      baseUrl: "10.0.0.5",
      proxyUrl: "http://10.0.0.5:20128/v1/",
      mcpUrl: "https://proxy.lan/api/mcp/stream",
      sseUrl: "",
      apiKey: "pk",
      toolProfile: "read",
      fallbackModels: [],
    });
    expect(f).toEqual({ baseUrl: "10.0.0.5", mcpUrl: "https://proxy.lan/api/mcp/stream", apiKey: "pk" });
  });

  it("parses key lines from stdin", () => {
    expect(parseKeyLines("OZ_API_KEY=abc\n  OZ_MCP_KEY = 'def'\nother=1\nOZ_MCP_KEY=")).toEqual({ apiKey: "abc", mcpKey: "def" });
    expect(parseKeyLines("proxy=x\nmcp=y")).toEqual({ apiKey: "x", mcpKey: "y" });
    expect(parseKeyLines("api=x\nmanage=z")).toEqual({ apiKey: "x", manageKey: "z" });
    expect(parseKeyLines("OZ_MANAGE_KEY=g")).toEqual({ manageKey: "g" });
    // Names with another prefix are not keys.
    expect(parseKeyLines("OMNIROUTE_API_KEY=a\nOMNIROUTE_MCP_KEY=b")).toEqual({});
  });

  it("stores the management key; a separate MCP key equal to the API key is not stored", () => {
    const f = buildConfigFile({ baseUrl: "h", apiKey: "same-key", mcpKey: "same-key", manageKey: "mg" });
    expect(f).toEqual({ baseUrl: "h", apiKey: "same-key", manageKey: "mg" });
    expect(buildConfigFile({ baseUrl: "h", apiKey: "a", mcpKey: "b" }).mcpKey).toBe("b");
  });

  it("env lines mask keys unless revealed", () => {
    const f = { baseUrl: "h", apiKey: "sk-123456789abcd", fallbackModels: ["a", "b"] };
    const masked = envLines(f, false).join("\n");
    expect(masked).not.toContain("sk-123456789abcd");
    expect(masked).toContain("OZ_FALLBACK_MODELS=a,b");
    expect(envLines(f, true).join("\n")).toContain("OZ_API_KEY=sk-123456789abcd");
    const g = envLines({ baseUrl: "h", manageKey: "manage-123456789" }, false).join("\n");
    expect(g).toMatch(/OZ_MANAGE_KEY=<\*\*\*\* \(set\)/);
    expect(g).not.toContain("manage-123456789");
  });

  it("writes the file 0600 and it loads back", () => {
    const dir = mkdtempSync(join(tmpdir(), "setup-"));
    const p = join(dir, "sub", "config.json");
    const msg = writeConfigFile(p, { baseUrl: "h", mcpKey: "mk" }, "linux");
    expect(msg).toMatch(/0600/);
    if (process.platform !== "win32") expect(statSync(p).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(p, "utf8"))).toEqual({ baseUrl: "h", mcpKey: "mk" });
    const l = loadConfig({ env: {}, configPath: p });
    expect(l.config.mcpKey).toBe("mk");
    expect(writeConfigFile(p, { baseUrl: "h" }, "win32")).toMatch(/Windows/);
  });
});
