import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../src/config.js";
import { Bridge } from "../src/server.js";
import { classify } from "../src/classify.js";
import { clearSecrets, registerSecret } from "../src/log.js";
import {
  PROFILE_SET_TOOL_NAME,
  PROFILE_TOOL_NAME,
  callProfileTool,
  mergeProfile,
  normaliseProviderId,
  parsePlansSetting,
  profilePath,
  providersInModels,
  serverKey,
  type ProfileContext,
} from "../src/profile.js";
import type { FetchLike } from "../src/proxy.js";
import { envName as E } from "../src/brand.js";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "oz-profile-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  clearSecrets();
});

const cfg = (env: Record<string, string> = {}) =>
  loadConfig({ env: { [E("BASE_URL")]: "192.168.1.10", ...env }, configPath: join(dir, "config.json"), readFile: () => undefined });

const MODELS = [
  { id: "gemini/gemini-3.5-flash", ownedBy: "gemini" },
  { id: "antigravity/gemini-pro-x", ownedBy: "antigravity" },
  { id: "groq/openai/gpt-oss-120b", ownedBy: "groq" },
  { id: "kilocode/kilo-auto/free", ownedBy: "kilocode" },
  { id: "openrouter/some/model:free" },
  { id: "my-combo", ownedBy: "combo" },
  { id: "auto/best-free" },
];

function ctx(env: Record<string, string> = {}, models: () => Promise<typeof MODELS> = async () => MODELS): ProfileContext {
  return { loaded: cfg(env), models, now: () => "2026-12-19" };
}
const out = (r: { content: unknown[] }) => (r.content[0] as { text: string }).text;

describe("provider ids and detection", () => {
  it("normalises case, spaces and aliases; keeps GitHub Copilot apart from GitHub Models", () => {
    expect(normaliseProviderId(" Gemini ")).toBe("google");
    expect(normaliseProviderId("antigravity")).toBe("google");
    expect(normaliseProviderId("KiloCode")).toBe("kilo");
    expect(normaliseProviderId("cloudflare-ai")).toBe("cloudflare");
    expect(normaliseProviderId("github")).toBe("github");
    expect(normaliseProviderId("gh-models")).toBe("github-models");
    expect(normaliseProviderId("bad/id")).toBeUndefined();
  });

  it("finds providers from owned_by or the id prefix, skipping combos and auto routes", () => {
    const p = providersInModels(MODELS);
    expect([...p.keys()].sort()).toEqual(["google", "groq", "kilo", "openrouter"]);
    expect(p.get("google")).toEqual(["gemini/gemini-3.5-flash", "antigravity/gemini-pro-x"]);
  });
});

describe("Provider plans setting", () => {
  it("parses provider=plan[:name], names with spaces, aliases and '-'", () => {
    const r = parsePlansSetting("gemini=bundled:Google AI Pro, groq=free; openrouter=FREE\n-");
    expect(r.problems).toEqual([]);
    expect(r.entries).toEqual({
      google: { plan: "bundled", planName: "Google AI Pro", source: "setting" },
      groq: { plan: "free", source: "setting" },
      openrouter: { plan: "free", source: "setting" },
    });
  });

  it("reports bad entries and keeps the good ones", () => {
    const r = parsePlansSetting("groq, mistral=premium, cerebras=paid");
    expect(Object.keys(r.entries)).toEqual(["cerebras"]);
    expect(r.problems).toHaveLength(2);
    expect(r.problems[1]).toMatch(/free, paid, bundled, unknown/);
  });

  it("reaches the bridge as OZ_PROVIDER_PLANS or providerPlans in the config file", () => {
    expect(cfg({ [E("PROVIDER_PLANS")]: "groq=free" }).config.providerPlans).toBe("groq=free");
    const l = loadConfig({ env: { [E("BASE_URL")]: "h" }, configPath: "/x/c.json", readFile: () => JSON.stringify({ providerPlans: ["groq=free", "google=paid"] }) });
    expect(l.config.providerPlans).toBe("groq=free, google=paid");
    expect(l.warnings).toEqual([]);
  });
});

describe("precedence", () => {
  it("user entry > setting > detected; a stored non-user entry loses to the setting", () => {
    const file = {
      server: "h_1",
      updated: "2026-12-01",
      providers: {
        google: { plan: "bundled" as const, planName: "Pro", source: "user" as const, confirmed: "2026-12-01" },
        groq: { plan: "paid" as const, source: "detected" as const },
      },
    };
    const merged = mergeProfile(file, parsePlansSetting("google=free, groq=free").entries, new Map([["openrouter", ["openrouter/x"]]]));
    expect(merged.map((e) => [e.id, e.plan, e.source])).toEqual([
      ["google", "bundled", "user"],
      ["groq", "free", "setting"],
      ["openrouter", "unknown", "detected"],
    ]);
  });
});

describe("profile file", () => {
  it("lives next to config.json under profiles/<host>_<port>.json", () => {
    expect(serverKey("http://192.168.1.10:20128")).toBe("192.168.1.10_20128");
    expect(serverKey("https://gw.example.com/omniroute")).toBe("gw.example.com_443");
    expect(serverKey("http://[::1]:20128")).toBe("__1_20128");
    expect(profilePath(cfg())).toBe(join(dir, "profiles", "192.168.1.10_20128.json"));
  });

  it("oz_profile_set writes only the local file, private, and oz_profile reads it back", async () => {
    const c = ctx();
    const r = await callProfileTool(PROFILE_SET_TOOL_NAME, { provider: "Gemini", plan: "bundled", planName: "Google AI Pro", models: ["m1", "m1", "m2"], notes: "large quota" }, c);
    expect(r.isError).toBeUndefined();
    expect(out(r)).toMatch(/Saved google: bundled \(Google AI Pro\), confirmed 2026-12-19/);
    const path = profilePath(c.loaded)!;
    const saved = JSON.parse(readFileSync(path, "utf8"));
    expect(saved).toEqual({
      server: "192.168.1.10_20128",
      updated: "2026-12-19",
      providers: { google: { plan: "bundled", planName: "Google AI Pro", models: ["m1", "m2"], notes: "large quota", source: "user", confirmed: "2026-12-19" } },
    });
    if (process.platform !== "win32") expect(statSync(path).mode & 0o777).toBe(0o600);

    const show = out(await callProfileTool(PROFILE_TOOL_NAME, {}, c));
    expect(show).toMatch(/google: bundled \(Google AI Pro\), confirmed by the user on 2026-12-19\. Models on this plan: m1, m2\. 2 model\(s\) in this key's list\. Notes: large quota/);
    expect(show).toMatch(/Plan unknown for: groq, kilo, openrouter\./);
    expect(show).toMatch(/one question/);
  });

  it("the setting fills plans; detection never marks a plan as paid", async () => {
    const show = out(await callProfileTool(PROFILE_TOOL_NAME, {}, ctx({ [E("PROVIDER_PLANS")]: "groq=free, mistral=paid" })));
    expect(show).toMatch(/groq: free, from the Provider plans setting\. 1 model\(s\) in this key's list\./);
    expect(show).toMatch(/mistral: paid, from the Provider plans setting\. Not in this key's model list\./);
    expect(show).toMatch(/google: unknown, not known\./);
    expect(show).not.toMatch(/(google|kilo|openrouter): paid/);
  });

  it("remove deletes an entry; bad input and secrets are refused", async () => {
    const c = ctx();
    await callProfileTool(PROFILE_SET_TOOL_NAME, { provider: "groq", plan: "free" }, c);
    expect(out(await callProfileTool(PROFILE_SET_TOOL_NAME, { provider: "groq", remove: true }, c))).toMatch(/Removed/);
    expect(JSON.parse(readFileSync(profilePath(c.loaded)!, "utf8")).providers).toEqual({});
    expect((await callProfileTool(PROFILE_SET_TOOL_NAME, { provider: "groq" }, c)).isError).toBe(true);
    expect((await callProfileTool(PROFILE_SET_TOOL_NAME, { provider: "groq", plan: "premium" }, c)).isError).toBe(true);
    expect((await callProfileTool(PROFILE_SET_TOOL_NAME, { provider: "../etc", plan: "free" }, c)).isError).toBe(true);
    const leak = await callProfileTool(PROFILE_SET_TOOL_NAME, { provider: "groq", plan: "paid", notes: "key sk-abcd1234wxyz" }, c);
    expect(leak.isError).toBe(true);
    registerSecret("my-own-api-key-123");
    expect((await callProfileTool(PROFILE_SET_TOOL_NAME, { provider: "groq", plan: "paid", planName: "my-own-api-key-123" }, c)).isError).toBe(true);
  });

  it("a broken profile file is reported, not overwritten", async () => {
    const c = ctx();
    const path = profilePath(c.loaded)!;
    mkdirSync(join(dir, "profiles"));
    writeFileSync(path, "{not json");
    expect(out(await callProfileTool(PROFILE_TOOL_NAME, { detect: false }, c))).toMatch(/could not be read and was ignored/);
    const r = await callProfileTool(PROFILE_SET_TOOL_NAME, { provider: "groq", plan: "free" }, c);
    expect(r.isError).toBe(true);
    expect(readFileSync(path, "utf8")).toBe("{not json");
  });

  it("a failed model list still shows stored plans", async () => {
    const c = ctx({ [E("PROVIDER_PLANS")]: "groq=free" }, async () => {
      throw new Error("connect ECONNREFUSED");
    });
    const show = out(await callProfileTool(PROFILE_TOOL_NAME, {}, c));
    expect(show).toMatch(/groq: free/);
    expect(show).toMatch(/Could not read the model list.*ECONNREFUSED/);
    // Without a model list the bridge does not claim a provider is missing from it.
    expect(show).not.toMatch(/Not in this key's model list/);
    expect(existsSync(profilePath(c.loaded)!)).toBe(false);
  });
});

describe("bridge wiring", () => {
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

  it("listed in the default read profile, hidden by none and by deny", async () => {
    const names = async (env: Record<string, string>) => (await new Bridge(cfg(env)).listTools()).map((t) => t.name);
    expect(await names({})).toEqual(["oz_chat", "oz_models", PROFILE_TOOL_NAME, PROFILE_SET_TOOL_NAME, "oz_worklog", "oz_status", "oz_selftest"]);
    expect(await names({ [E("TOOL_PROFILE")]: "none" })).toEqual(["oz_status", "oz_selftest"]);
    expect(await names({ [E("TOOL_DENY")]: "oz_profile_set" })).toEqual(["oz_chat", "oz_models", PROFILE_TOOL_NAME, "oz_worklog", "oz_status", "oz_selftest"]);
    expect(classify(PROFILE_TOOL_NAME)).toBe("read");
    expect(classify(PROFILE_SET_TOOL_NAME)).toBe("write");
  });

  it("oz_profile detects providers through the proxy's model list", async () => {
    const f: FetchLike = async (url) => {
      expect(String(url)).toBe("http://192.168.1.10:20128/v1/models");
      return json({ data: [{ id: "groq/openai/gpt-oss-20b", owned_by: "groq" }] });
    };
    const b = new Bridge(cfg({ [E("API_KEY")]: "pk-123456" }), { fetch: f, upstream: undefined });
    const r = await b.callTool(PROFILE_TOOL_NAME, {});
    expect(out(r)).toMatch(/groq: unknown/);
    const blocked = new Bridge(cfg({ [E("TOOL_DENY")]: "oz_profile*" }));
    expect((await blocked.callTool(PROFILE_SET_TOOL_NAME, { provider: "groq", plan: "free" })).isError).toBe(true);
    expect(existsSync(join(dir, "profiles"))).toBe(false);
  });
});
