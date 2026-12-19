import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  NEEDS_MANAGE_KEY,
  PROFILE_CLASSES,
  TOOL_TABLE,
  classify,
  hiddenReason,
  lookupTool,
  makeToolFilter,
  renderToolClassesMarkdown,
} from "../src/classify.js";

interface InvTool {
  name: string;
  requiredScopes?: string[];
}
const inv = (f: string) => (JSON.parse(readFileSync(new URL(`../../../test/fixtures/${f}`, import.meta.url), "utf8")) as { tools: InvTool[] }).tools;
const proxyInv = inv("omniroute-3.8.55-tools-limited.json");
const manageInv = inv("omniroute-3.8.55-tools-manage.json");

describe("classification", () => {
  it("knows every inventory tool (126), by table or pattern", () => {
    expect(manageInv.length).toBe(126);
    for (const t of [...proxyInv, ...manageInv]) {
      const info = lookupTool(t.name);
      expect(info.known, t.name).toBe(true);
    }
  });

  it("scopes in the table match the inventory", () => {
    for (const t of manageInv) {
      if (t.name.startsWith("skill_")) continue;
      expect(TOOL_TABLE[t.name]?.scopes, t.name).toEqual(t.requiredScopes ?? []);
    }
  });

  it("no table entry is stale", () => {
    const names = new Set(manageInv.map((t) => t.name));
    for (const n of Object.keys(TOOL_TABLE)) expect(names.has(n), n).toBe(true);
  });

  it("tools needing write/execute scopes are never read", () => {
    for (const t of manageInv) {
      const scopes = t.requiredScopes ?? [];
      if (scopes.some((s) => /^(write:|execute:)|:write$/.test(s))) expect(classify(t.name), t.name).not.toBe("read");
    }
  });

  it("name verbs that change things are never read", () => {
    const verbs = /(apply|set|create|delete|flush|clear|switch|enable|disable|add|sync_pricing|sync_trigger|rotate|install|uninstall|update|activate|deactivate|configure|reset|warm|store|write|append|patch|move|execute|transfer|invite|resolve|repair|pick_fastest)/;
    for (const t of manageInv) {
      if (verbs.test(t.name.replace(/^(omniroute_|obsidian_|plugin_|gamification_|notion_)/, ""))) {
        expect(classify(t.name), t.name).not.toBe("read");
      }
    }
  });

  it("specific decisions", () => {
    expect(classify("omniroute_pick_fastest_model")).toBe("write");
    expect(classify("omniroute_cache_flush")).toBe("destructive");
    expect(classify("omniroute_memory_clear")).toBe("destructive");
    expect(classify("omniroute_ccr_delete")).toBe("destructive");
    expect(classify("plugin_uninstall")).toBe("destructive");
    expect(classify("obsidian_delete_note")).toBe("destructive");
    for (const n of ["omniroute_web_search", "omniroute_web_fetch", "omniroute_route_request", "omniroute_test_combo", "omniroute_skills_execute"]) {
      expect(classify(n), n).toBe("execute");
    }
    expect(classify("skill_anything-new")).toBe("execute");
    expect(classify("omniroute_get_health")).toBe("read");
    expect(classify("omniroute_oneproxy_rotate")).toBe("write");
    expect(classify("brand_new_tool")).toBe("write");
    expect(lookupTool("brand_new_tool").known).toBe(false);
  });

  it("needs-manage set is read tools from the inventory", () => {
    for (const n of NEEDS_MANAGE_KEY) {
      expect(TOOL_TABLE[n], n).toBeDefined();
      expect(classify(n)).toBe("read");
    }
  });
});

describe("profiles and globs", () => {
  const names = manageInv.map((t) => t.name);

  it("read profile has no write/destructive/execute tools", () => {
    const f = makeToolFilter({ profile: "read", allow: [], deny: [] });
    const visible = names.filter(f);
    expect(visible.length).toBeGreaterThan(50);
    for (const n of visible) expect(classify(n)).toBe("read");
    expect(visible).not.toContain("omniroute_pick_fastest_model");
  });

  it("profiles nest", () => {
    const counts = (["none", "read", "standard", "admin", "full"] as const).map((p) => names.filter(makeToolFilter({ profile: p, allow: [], deny: [] })).length);
    expect(counts[0]).toBe(0);
    for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeGreaterThan(counts[i - 1]);
    expect(counts[4]).toBe(126);
    expect(PROFILE_CLASSES.standard).toEqual(["read", "execute"]);
  });

  it("allow adds, deny wins, globs are case-insensitive", () => {
    const f = makeToolFilter({ profile: "read", allow: ["omniroute_web_*"], deny: ["obsidian_*", "OMNIROUTE_WEB_FETCH"] });
    expect(f("omniroute_web_search")).toBe(true);
    expect(f("omniroute_web_fetch")).toBe(false);
    expect(f("obsidian_read_note")).toBe(false);
    expect(f("omniroute_get_health")).toBe(true);
    expect(f("omniroute_cache_flush")).toBe(false);
    const only = makeToolFilter({ profile: "none", allow: ["omniroute_get_?ealth"], deny: [] });
    expect(names.filter(only)).toEqual(["omniroute_get_health"]);
  });

  it("explains hidden tools", () => {
    const r = hiddenReason("omniroute_cache_flush", { profile: "read", allow: [], deny: [] });
    expect(r).toMatch(/destructive/);
    expect(r).toMatch(/OZ_TOOL_PROFILE=full/);
    expect(hiddenReason("x", { profile: "full", allow: [], deny: ["x"] })).toMatch(/DENY/);
  });
});

describe("docs/tool-classes.md", () => {
  it("matches the code (run npm run gen:tool-classes after changing classify.ts)", () => {
    const doc = readFileSync(new URL("../../../docs/tool-classes.md", import.meta.url), "utf8");
    expect(doc).toBe(renderToolClassesMarkdown());
  });
});
