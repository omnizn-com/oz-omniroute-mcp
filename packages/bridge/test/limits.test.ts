import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { applyLimits, buildOverrides, entriesFor, formatLimitsTable, loadLimits, parseLimits } from "../src/limits.js";
import type { FetchLike } from "../src/proxy.js";
import { envName as E } from "../src/brand.js";

const ENTRIES = [
  { provider: "groq", model_pattern: "openai/gpt-oss-120b", rpm: 30, rpd: 1000, tpm: 8000, tph: null, tpd: 200000 },
  { provider: "groq", model_pattern: "openai/gpt-oss-safeguard-20b", rpm: 3, rpd: null, tpm: 2000, tph: 50000, tpd: null },
  { provider: "kilo", model_pattern: "*", rpm: null, rpd: null, tpm: null, tph: null, tpd: null },
];

function tmpFile(content: unknown): string {
  const d = mkdtempSync(join(tmpdir(), "limits-"));
  const p = join(d, "limits.json");
  writeFileSync(p, JSON.stringify(content));
  return p;
}

describe("limits", () => {
  it("parses arrays and wrapped arrays", () => {
    expect(parseLimits(ENTRIES)).toHaveLength(3);
    expect(parseLimits({ entries: ENTRIES })).toHaveLength(3);
    expect(() => parseLimits({ x: 1 })).toThrow();
  });

  it("builds the override from non-null values, smallest wins", () => {
    expect(buildOverrides(entriesFor(ENTRIES, "GROQ"))).toEqual({ rpm: 3, rpd: 1000, tpm: 2000, tpd: 200000 });
    expect(buildOverrides(entriesFor(ENTRIES, "groq", "120b"))).toEqual({ rpm: 30, rpd: 1000, tpm: 8000, tpd: 200000 });
    // Rows for other plans are left out unless that plan is asked for; rows without a plan are free.
    const withPaid = [...ENTRIES, { provider: "groq", model_pattern: "openai/gpt-oss-120b", plan: "paid", rpm: 1000, rpd: 500000, tpm: 250000, tph: null, tpd: null }];
    expect(buildOverrides(entriesFor(withPaid, "groq", "120b"))).toEqual({ rpm: 30, rpd: 1000, tpm: 8000, tpd: 200000 });
    expect(buildOverrides(entriesFor(withPaid, "groq", "120b", "paid"))).toEqual({ rpm: 1000, rpd: 500000, tpm: 250000 });
    expect(buildOverrides(entriesFor(ENTRIES, "kilo"))).toEqual({});
  });

  it("missing file is handled", () => {
    const r = loadLimits("/definitely/not/here.json");
    expect(r.entries).toEqual([]);
    expect(r.error).toMatch(/No limits file/);
  });

  it("table shows unknowns as ?", () => {
    const t = formatLimitsTable(ENTRIES, "kilo");
    expect(t).toMatch(/kilo/);
    expect(t).toMatch(/\? = unknown/);
  });

  it("apply is a dry run by default and prints the PATCH body", async () => {
    const lines: string[] = [];
    let called = false;
    const f: FetchLike = async () => {
      called = true;
      return new Response("{}");
    };
    const code = await applyLimits({ connection: "conn-1", provider: "groq", model: "120b", file: tmpFile(ENTRIES), env: { [E("BASE_URL")]: "10.0.0.5" }, fetch: f, out: (s) => lines.push(s) });
    expect(code).toBe(0);
    expect(called).toBe(false);
    const all = lines.join("\n");
    expect(all).toMatch(/PATCH http:\/\/10\.0\.0\.5:20128\/api\/providers\/conn-1/);
    expect(all).toContain('"rateLimitOverrides"');
    expect(all).toMatch(/Dry run/);
  });

  it("--yes without a manage key refuses", async () => {
    const lines: string[] = [];
    const code = await applyLimits({ connection: "c", provider: "groq", yes: true, file: tmpFile(ENTRIES), env: { [E("BASE_URL")]: "h" }, out: (s) => lines.push(s) });
    expect(code).toBe(1);
    expect(lines.join("\n")).toMatch(/No management key is set \(OZ_MANAGE_KEY\)/);
  });

  it("--yes with a manage key sends PATCH with the body", async () => {
    let req: { url: string; method?: string; body?: string; auth: string | null } | undefined;
    const f: FetchLike = async (url, init) => {
      req = { url: String(url), method: init?.method, body: String(init?.body), auth: new Headers(init?.headers).get("authorization") };
      return new Response("{}", { status: 200 });
    };
    const lines: string[] = [];
    const code = await applyLimits({ connection: "c 1", provider: "groq", yes: true, file: tmpFile(ENTRIES), env: { [E("BASE_URL")]: "h", [E("MANAGE_KEY")]: "manage-secret-9999" }, fetch: f, out: (s) => lines.push(s) });
    expect(code).toBe(0);
    expect(req?.method).toBe("PATCH");
    expect(req?.url).toBe("http://h:20128/api/providers/c%201");
    expect(JSON.parse(req!.body!)).toEqual({ rateLimitOverrides: { rpm: 3, rpd: 1000, tpm: 2000, tpd: 200000 } });
    expect(req?.auth).toBe("Bearer manage-secret-9999");
    expect(lines.join("\n")).not.toContain("manage-secret-9999");
    expect(lines.join("\n")).toMatch(/plain http.*manage key travels unencrypted/);
  });

  it("all-null provider has nothing to apply", async () => {
    const code = await applyLimits({ connection: "c", provider: "kilo", file: tmpFile(ENTRIES), env: { [E("BASE_URL")]: "h" }, out: () => undefined });
    expect(code).toBe(1);
  });
});
