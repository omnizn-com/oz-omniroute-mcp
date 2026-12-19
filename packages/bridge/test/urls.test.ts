import { describe, expect, it } from "vitest";
import { deriveEndpoints, isInsecureRemote, normaliseBase } from "../src/urls.js";

describe("normaliseBase", () => {
  it.each([
    ["10.0.0.5", "http://10.0.0.5:20128"],
    ["10.0.0.5:8080", "http://10.0.0.5:8080"],
    ["  10.0.0.5  ", "http://10.0.0.5:20128"],
    ["omni.lan", "http://omni.lan:20128"],
    ["http://10.0.0.5", "http://10.0.0.5"],
    ["http://10.0.0.5:20128/", "http://10.0.0.5:20128"],
    ["http://10.0.0.5:20128/v1", "http://10.0.0.5:20128"],
    ["http://10.0.0.5:20128/v1/", "http://10.0.0.5:20128"],
    ["http://10.0.0.5:20128/api/mcp/stream", "http://10.0.0.5:20128"],
    ["http://10.0.0.5:20128/api/mcp/sse", "http://10.0.0.5:20128"],
    ["http://10.0.0.5:20128/dashboard/api-manager", "http://10.0.0.5:20128"],
    ["https://gw.example.com", "https://gw.example.com"],
    ["https://gw.example.com/omniroute/v1", "https://gw.example.com/omniroute"],
    ["https://user:pw@gw.example.com/?x=1#h", "https://gw.example.com"],
    ["[::1]", "http://[::1]:20128"],
  ])("%s -> %s", (input, expected) => {
    expect(normaliseBase(input)).toBe(expected);
  });

  it("rejects empty and bad input", () => {
    expect(() => normaliseBase("")).toThrow(/empty/);
    expect(() => normaliseBase("ftp://x")).toThrow(/scheme/);
    expect(() => normaliseBase("http://")).toThrow();
  });
});

describe("deriveEndpoints", () => {
  it("derives all three from a bare IP", () => {
    const e = deriveEndpoints("192.168.1.10");
    expect(e.proxyUrl).toBe("http://192.168.1.10:20128/v1");
    expect(e.mcpStreamUrl).toBe("http://192.168.1.10:20128/api/mcp/stream");
    expect(e.mcpSseUrl).toBe("http://192.168.1.10:20128/api/mcp/sse");
    expect(e.overridden).toEqual([]);
  });

  it("keeps user edits and treats blanks as unset", () => {
    const e = deriveEndpoints("https://gw.example.com", { proxyUrl: "https://llm.example.com/v1/", mcpStreamUrl: "  " });
    expect(e.proxyUrl).toBe("https://llm.example.com/v1");
    expect(e.mcpStreamUrl).toBe("https://gw.example.com/api/mcp/stream");
    expect(e.overridden).toEqual(["proxyUrl"]);
  });

  it("falls back to an override when no base is given", () => {
    const e = deriveEndpoints(undefined, { mcpStreamUrl: "http://h:1/api/mcp/stream" });
    expect(e.base).toBe("http://h:1");
    expect(e.proxyUrl).toBe("http://h:1/v1");
  });

  it("errors when nothing is configured", () => {
    expect(() => deriveEndpoints("")).toThrow(/OZ_BASE_URL/);
  });
});

describe("isInsecureRemote", () => {
  it("flags plain http to LAN, not loopback or https", () => {
    expect(isInsecureRemote("http://10.0.0.5:20128/v1")).toBe(true);
    expect(isInsecureRemote("http://localhost:20128/v1")).toBe(false);
    expect(isInsecureRemote("http://127.0.0.1:20128")).toBe(false);
    expect(isInsecureRemote("http://[::1]:20128")).toBe(false);
    expect(isInsecureRemote("https://gw.example.com")).toBe(false);
  });
});
