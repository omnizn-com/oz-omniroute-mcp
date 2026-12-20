import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import { loadConfig } from "../src/config.js";
import { Bridge, createServer } from "../src/server.js";
import {
  CORPUS_MAX_LINES,
  SkillCatalog,
  formatSkillText,
  parseCorpusRead,
  parseIndexJson,
  parseIndexMarkdown,
  parseSkillToolText,
  parseSkillUri,
  perSkillToolName,
  skillUri,
  versionAtLeast,
  type SkillUpstream,
} from "../src/skills.js";
import { UpstreamManager, type Connector, type UpstreamSession } from "../src/upstream.js";
import { BASE, SSE, STREAM, manualScheduler, probeWith, tool } from "./fakes.js";
import { envName as E, SKILL_LIST_TOOL_NAME } from "../src/brand.js";

const text = (r: CallToolResult) => (r.content[0] as { text: string }).text;
const lines = (n: number, tag = "L") => Array.from({ length: n }, (_, i) => `${tag}${i + 1}`).join("\n");

const INDEX = [
  {
    slug: "cloudflare",
    name: "cloudflare",
    description: "Build on Cloudflare Workers, Pages, R2 and D1.",
    source: "https://github.com/cloudflare/skills",
    commit: "0123456789abcdef",
    skillPath: "cloudflare/SKILL.md",
    skillLines: 3,
    files: ["cloudflare/SKILL.md", "cloudflare/references/workers.md"],
    excluded: [{ path: "cloudflare/scripts/build.cjs", reason: "file type not served" }],
    risk: "medium",
    riskNotes: ["runs wrangler"],
  },
  {
    slug: "it-service-manager",
    name: "IT Service Manager",
    description: "ITIL service management practices.",
    source: "https://github.com/x/itsm",
    commit: "abc",
    skillPath: "it-service-manager/SKILL.md",
    skillLines: 950,
    files: ["SKILL.md", "references/itil.md"],
    excluded: [],
    risk: "low",
    riskNotes: [],
  },
  { slug: "azure-quotas", name: "azure-quotas", description: "Check Azure quotas.", skillPath: "azure-quotas/SKILL.md", files: ["SKILL.md"], risk: "low" },
  { slug: "azure-compliance", name: "azure-compliance", description: "Azure compliance checks.", skillPath: "azure-compliance/SKILL.md", files: ["SKILL.md"], risk: "low" },
];

function corpusFiles(over: Record<string, string | undefined> = {}): Record<string, string> {
  const base: Record<string, string> = {
    "index.json": JSON.stringify(INDEX, null, 2),
    "cloudflare/SKILL.md": "# Cloudflare\nUse wrangler.\nEnd.",
    "cloudflare/references/workers.md": "Workers ref",
    "it-service-manager/SKILL.md": lines(950),
    "it-service-manager/references/itil.md": lines(2500, "R"),
    "azure-quotas/SKILL.md": "quota skill",
    "azure-compliance/SKILL.md": "compliance skill",
  };
  for (const [k, v] of Object.entries(over)) {
    if (v === undefined) delete base[k];
    else base[k] = v;
  }
  return base;
}

/** OmniRoute 3.8.55 local_corpus_read semantics (src/lib/localCorpus/index.ts). */
function corpusRead(files: Record<string, string> | "unconfigured", args: Record<string, unknown>): CallToolResult {
  if (files === "unconfigured") {
    return { content: [{ type: "text", text: "Error: Local corpus is not configured. Pass absoluteRootPath or set a root in Settings > Context Sources" }], isError: true };
  }
  const rel = String(args.relativePath);
  const content = files[rel];
  if (content === undefined) return { content: [{ type: "text", text: "Error: Local corpus file is not accessible" }], isError: true };
  const ls = content.split(/\r?\n/);
  const reqStart = (args.startLine as number) ?? 1;
  const reqEnd = (args.endLine as number) ?? reqStart + CORPUS_MAX_LINES - 1;
  const startLine = Math.min(reqStart, Math.max(ls.length, 1));
  const endLine = Math.min(ls.length, reqEnd, startLine + CORPUS_MAX_LINES - 1);
  const body = { relativePath: rel, content: ls.slice(startLine - 1, endLine).join("\n"), startLine, endLine, totalLines: ls.length, // Live 3.8.55 check (2026-12-19): `truncated` stays true even on the last page of a
  // paged file, so the bridge must stop on endLine >= totalLines, not on truncated.
  truncated: ls.length > CORPUS_MAX_LINES || startLine > 1 || endLine < ls.length };
  return { content: [{ type: "text", text: JSON.stringify(body, null, 2) }] };
}

interface FakeOpts {
  files?: Record<string, string> | "unconfigured";
  skillText?: Record<string, CallToolResult>;
  extraTools?: string[];
  corpus?: boolean;
  version?: string;
}

/** Fake SkillUpstream for catalog unit tests. */
function fakeUp(o: FakeOpts & { returnsText?: boolean; deny?: string[] } = {}) {
  const files = o.files ?? corpusFiles();
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const names = [...(o.corpus === false ? [] : ["local_corpus_status", "local_corpus_search", "local_corpus_read"]), ...(o.extraTools ?? [])];
  const up: SkillUpstream = {
    toolNames: () => names,
    tool: (n) => (names.includes(n) ? tool(n) : undefined),
    async call(name, args) {
      calls.push({ name, args });
      if (name === "local_corpus_read") return corpusRead(files, args);
      const r = o.skillText?.[name];
      if (r) return r;
      return { content: [{ type: "text", text: "null" }] };
    },
    skillToolsReturnText: () => o.returnsText ?? false,
    allowed: (n) => !(o.deny ?? []).includes(n),
  };
  return { up, calls, names };
}

describe("index parsing", () => {
  it("index.json with root- and skill-relative file lists", () => {
    const e = parseIndexJson(JSON.stringify(INDEX));
    expect(e.map((x) => x.slug)).toEqual(["cloudflare", "it-service-manager", "azure-quotas", "azure-compliance"]);
    expect(e[0]).toMatchObject({ dir: "cloudflare", skillFile: "SKILL.md", files: ["SKILL.md", "references/workers.md"], risk: "medium", riskNotes: ["runs wrangler"] });
    expect(e[0].excluded).toEqual([{ path: "scripts/build.cjs", reason: "file type not served" }]);
    expect(e[1]).toMatchObject({ name: "IT Service Manager", dir: "it-service-manager", files: ["SKILL.md", "references/itil.md"] });
    expect(parseIndexJson(JSON.stringify({ skills: [{ name: "Only Name" }] }))[0]).toMatchObject({ slug: "only-name", dir: "only-name", files: ["SKILL.md"] });
  });

  it("drops traversal paths from the index and rejects bad JSON", () => {
    const e = parseIndexJson(JSON.stringify([{ slug: "x", skillPath: "../etc/SKILL.md", files: ["../../secret.md", "/abs.md", "ok.md"] }]));
    expect(e[0].dir).toBe("x");
    expect(e[0].files).toEqual(["SKILL.md", "ok.md"]);
    expect(() => parseIndexJson("not json")).toThrow();
    expect(() => parseIndexJson('{"a":1}')).toThrow(/not a list/);
  });

  it("INDEX.md headings and tables", () => {
    const md = [
      "# Skills corpus",
      "",
      "## [Cloudflare](cloudflare/SKILL.md)",
      "Build on Cloudflare.",
      "- Risk: medium",
      "- [references/workers.md](cloudflare/references/workers.md)",
      "",
      "### IT Service Manager",
      "- Slug: `it-service-manager`",
      "- Path: `it-service-manager/SKILL.md`",
      "- Description: ITIL practices.",
    ].join("\n");
    const e = parseIndexMarkdown(md);
    expect(e.map((x) => [x.slug, x.name, x.description, x.risk])).toEqual([
      ["cloudflare", "Cloudflare", "Build on Cloudflare.", "medium"],
      ["it-service-manager", "IT Service Manager", "ITIL practices.", undefined],
    ]);
    expect(e[0].files).toEqual(["SKILL.md", "references/workers.md"]);
    const table = "| Skill | Description |\n|---|---|\n| [azure-quotas](azure-quotas/SKILL.md) | Check Azure subscription quotas. |";
    expect(parseIndexMarkdown(table).map((x) => [x.slug, x.description])).toEqual([["azure-quotas", "Check Azure subscription quotas."]]);
  });
});

describe("result parsing", () => {
  it("local_corpus_read JSON, structuredContent, raw text, errors", () => {
    expect(parseCorpusRead(corpusRead({ a: "x\ny" }, { relativePath: "a" }))).toMatchObject({ content: "x\ny", startLine: 1, endLine: 2, totalLines: 2 });
    expect(parseCorpusRead({ content: [], structuredContent: { lines: ["a", "b"], totalLines: 2 } })).toMatchObject({ content: "a\nb", totalLines: 2 });
    expect(parseCorpusRead({ content: [{ type: "text", text: "plain" }] })).toEqual({ content: "plain" });
    expect(() => parseCorpusRead({ content: [{ type: "text", text: "Error: nope" }], isError: true })).toThrow("nope");
  });

  it("skill_* text (3.8.56 {result}) vs 3.8.55 failures", () => {
    expect(parseSkillToolText({ content: [{ type: "text", text: JSON.stringify({ result: "# Skill" }) }] })).toBe("# Skill");
    expect(parseSkillToolText({ content: [{ type: "text", text: "null" }] })).toBeUndefined();
    expect(parseSkillToolText({ content: [{ type: "text", text: "Error: Handler not found: // SKILL.md content:" }] })).toBeUndefined();
    expect(parseSkillToolText({ content: [{ type: "text", text: "x" }], isError: true })).toBeUndefined();
  });

  it("versions, uris, tool names", () => {
    expect(versionAtLeast("3.8.56", "3.8.56")).toBe(true);
    expect(versionAtLeast("3.10.0", "3.8.56")).toBe(true);
    expect(versionAtLeast("3.8.55", "3.8.56")).toBe(false);
    expect(versionAtLeast(undefined, "3.8.56")).toBe(false);
    const u = skillUri("it-service-manager", "references/a b.md");
    expect(u).toBe("oz-skill://it-service-manager/references/a%20b.md");
    expect(parseSkillUri(u)).toEqual({ slug: "it-service-manager", file: "references/a b.md" });
    expect(parseSkillUri("file:///etc/passwd")).toBeUndefined();
    const taken = new Set<string>();
    expect(perSkillToolName("IT Service Manager", taken)).toBe("oz_skill__it_service_manager");
    const long = perSkillToolName("x".repeat(100), taken);
    expect(long.length).toBeLessThanOrEqual(64);
    const dup = perSkillToolName("x".repeat(100), taken);
    expect(dup).not.toBe(long);
    expect(dup.length).toBeLessThanOrEqual(64);
    expect(perSkillToolName("ünï/cødé!", taken)).toMatch(/^oz_skill__[a-z0-9_-]+$/);
    expect(perSkillToolName("!!!", taken)).toBe("oz_skill__skill");
  });
});

describe("SkillCatalog", () => {
  it("reads a full-size index.json in the layout scripts/build-skills-corpus.py writes", async () => {
    // 16 skills in the corpus builder's format, pretty-printed as it does, so the index is paged.
    const entry = (slug: string, files: number) => ({
      slug,
      name: slug.replace(/-/g, " "),
      description: `Example skill ${slug}. Use when testing the catalog.`,
      source: `https://example.com/skills/${slug}`,
      commit: "0".repeat(40),
      skillPath: `${slug}/SKILL.md`,
      skillLines: 100,
      files: [`${slug}/SKILL.md`, ...Array.from({ length: files }, (_, i) => `${slug}/references/part-${i + 1}.md`)],
      excluded: [],
      risk: "low",
      riskNotes: [],
    });
    const slugs = ["it-service-manager", ...Array.from({ length: 15 }, (_, i) => `example-skill-${i + 1}`)];
    const real = JSON.stringify(slugs.map((s, i) => entry(s, i * 3)), null, 1);
    expect(real.split("\n").length).toBeGreaterThan(400);
    const f = fakeUp({ files: { "index.json": real, "it-service-manager/SKILL.md": lines(562) } });
    const c = new SkillCatalog(f.up);
    await c.ensure();
    expect(c.entries).toHaveLength(16);
    expect(c.indexSource).toBe("index.json");
    f.calls.length = 0;
    const t = await c.read("IT Service Manager");
    expect(t).toMatchObject({ from: 1, to: 562, total: 562, more: false });
    expect(f.calls).toHaveLength(2);
  });

  it("reads index.json and pages SKILL.md past the 400-line limit", async () => {
    const f = fakeUp();
    const c = new SkillCatalog(f.up);
    await c.ensure();
    expect(c.entries).toHaveLength(4);
    expect(c.indexSource).toBe("index.json");
    f.calls.length = 0;
    const t = await c.read("IT Service Manager");
    expect(t.text).toBe(lines(950));
    expect(t).toMatchObject({ from: 1, to: 950, total: 950, more: false, via: "corpus" });
    expect(f.calls.map((x) => [x.args.startLine, x.args.endLine])).toEqual([
      [1, 400],
      [401, 800],
      [801, 1200],
    ]);
  });

  it("caps at 2,000 lines and says how to continue; ranges work", async () => {
    const c = new SkillCatalog(fakeUp().up);
    const t = await c.read("it-service-manager", { file: "references/itil.md" });
    expect(t).toMatchObject({ from: 1, to: 2000, total: 2500, more: true });
    const out = formatSkillText(t);
    expect(out).toMatch(/"startLine":2001/);
    const rest = await c.read("it-service-manager", { file: "references/itil.md", startLine: 2001 });
    expect(rest).toMatchObject({ from: 2001, to: 2500, more: false });
    expect(rest.text.split("\n")[0]).toBe("R2001");
    const slice = await c.read("it-service-manager", { file: "references/itil.md", startLine: 10, endLine: 12 });
    expect(slice.text).toBe("R10\nR11\nR12");
    expect(slice.more).toBe(false);
    await expect(c.read("it-service-manager", { startLine: 5000 })).rejects.toThrow(/past the end/);
  });

  it("caps by bytes", async () => {
    const c = new SkillCatalog(fakeUp().up);
    const t = await c.read("it-service-manager", { file: "references/itil.md" }, { maxLines: 2000, maxBytes: 100 });
    expect(Buffer.byteLength(t.text)).toBeLessThanOrEqual(100);
    expect(t.more).toBe(true);
  });

  it("matches slug or name case-insensitively and suggests on a miss", async () => {
    const c = new SkillCatalog(fakeUp().up);
    await c.ensure();
    expect(c.find("it service manager")?.slug).toBe("it-service-manager");
    expect(c.find("IT-SERVICE-MANAGER")?.slug).toBe("it-service-manager");
    expect(c.find("Cloudflare")?.slug).toBe("cloudflare");
    expect(c.find("oz_skill__cloudflare")?.slug).toBe("cloudflare");
    await expect(c.read("azure-quota")).rejects.toThrow(/Closest: azure-quotas/);
    expect(c.suggest("azur")).toEqual(expect.arrayContaining(["azure-quotas", "azure-compliance"]));
  });

  it("rejects traversal and unlisted files; explains excluded ones", async () => {
    const f = fakeUp();
    const c = new SkillCatalog(f.up);
    await c.ensure();
    f.calls.length = 0;
    for (const bad of ["../azure-quotas/SKILL.md", "/etc/passwd", "references/../../index.json", "C:/x.md", "..%2f..%2fx.md"]) {
      await expect(c.read("cloudflare", { file: bad })).rejects.toThrow(/not allowed|not a file/);
    }
    await expect(c.read("cloudflare", { file: "secret.md" })).rejects.toThrow(/not a file of skill cloudflare/);
    await expect(c.read("cloudflare", { file: "scripts/build.cjs" })).rejects.toThrow(/file type not served/);
    expect(f.calls).toHaveLength(0);
    // Root-relative spelling of a listed file is accepted.
    const t = await c.read("cloudflare", { file: "cloudflare/references/workers.md" });
    expect(t.text).toBe("Workers ref");
    expect(f.calls[0].args.relativePath).toBe("cloudflare/references/workers.md");
  });

  it("falls back to INDEX.md when index.json is missing", async () => {
    const md = "# Index\n\n## [cloudflare](cloudflare/SKILL.md)\nBuild on Cloudflare.\n";
    const c = new SkillCatalog(fakeUp({ files: corpusFiles({ "index.json": undefined, "INDEX.md": md }) }).up);
    await c.ensure();
    expect(c.indexSource).toBe("INDEX.md");
    expect(c.entries.map((e) => e.slug)).toEqual(["cloudflare"]);
    expect((await c.read("cloudflare")).text).toMatch(/^# Cloudflare/);
  });

  it("no corpus: empty catalog with a clear reason", async () => {
    const none = new SkillCatalog(fakeUp({ corpus: false }).up);
    expect(none.hasSources()).toBe(false);
    await none.ensure();
    expect(none.entries).toEqual([]);
    expect(none.unavailableMessage()).toMatch(/no local_corpus_read tool[\s\S]*Local Corpus/);
    const unconf = new SkillCatalog(fakeUp({ files: "unconfigured" }).up);
    await unconf.ensure();
    expect(unconf.entries).toEqual([]);
    expect(unconf.unavailableMessage()).toMatch(/not configured/);
    const denied = new SkillCatalog(fakeUp({ deny: ["local_corpus_read"] }).up);
    expect(denied.hasSources()).toBe(false);
  });

  it("prefers skill_* text on 3.8.56+, falls back to the corpus and remembers failures", async () => {
    const f = fakeUp({
      returnsText: true,
      extraTools: ["skill_cloudflare", "skill_IT_Service_Manager", "skill_azure-quotas", "skill_only_upstream"],
      skillText: {
        skill_cloudflare: { content: [{ type: "text", text: JSON.stringify({ result: "# From tool" }) }] },
        skill_IT_Service_Manager: { content: [{ type: "text", text: "Error: Handler not found: x" }], isError: true },
        "skill_azure-quotas": { content: [{ type: "text", text: JSON.stringify({ result: "cut\n[SKILL.md truncated]" }) }] },
        skill_only_upstream: { content: [{ type: "text", text: JSON.stringify({ result: "only upstream text" }) }] },
      },
    });
    const c = new SkillCatalog(f.up);
    await c.ensure();
    expect(c.find("cloudflare")?.upstreamTool).toBe("skill_cloudflare");
    expect(c.find("it-service-manager")?.upstreamTool).toBe("skill_IT_Service_Manager");
    expect(c.find("only upstream")).toMatchObject({ origin: "upstream", upstreamTool: "skill_only_upstream" });

    const cf = await c.read("cloudflare");
    expect(cf).toMatchObject({ via: "skill_cloudflare", text: "# From tool" });
    // A linked file or a range always comes from the corpus.
    expect((await c.read("cloudflare", { file: "references/workers.md" })).via).toBe("corpus");

    const it1 = await c.read("it-service-manager");
    expect(it1.via).toBe("corpus");
    expect(c.skillToolWorks.get("skill_IT_Service_Manager")).toBe(false);
    f.calls.length = 0;
    await c.read("it-service-manager");
    expect(f.calls.some((x) => x.name === "skill_IT_Service_Manager")).toBe(false);

    // Cut at 32,000 characters: the corpus copy wins.
    expect((await c.read("azure-quotas")).text).toBe("quota skill");
    expect((await c.read("only upstream")).text).toBe("only upstream text");
    await expect(c.read("only upstream", { file: "references/x.md" })).rejects.toThrow(/not a file/);
  });

  it("ignores skill_* tools on servers that do not return text", async () => {
    const f = fakeUp({ returnsText: false, extraTools: ["skill_cloudflare", "skill_only_upstream"] });
    const c = new SkillCatalog(f.up);
    await c.ensure();
    expect(c.find("cloudflare")?.upstreamTool).toBeUndefined();
    expect(c.find("only upstream")).toBeUndefined();
    await c.read("cloudflare");
    expect(f.calls.some((x) => x.name.startsWith("skill_"))).toBe(false);
  });

  it("caches for the TTL and reloads after it", async () => {
    let now = 1000;
    const f = fakeUp();
    const c = new SkillCatalog(f.up, { ttlMs: 60_000, now: () => now });
    await c.ensure();
    await c.ensure();
    expect(c.loadCount).toBe(1);
    now += 61_000;
    await c.ensure();
    expect(c.loadCount).toBe(2);
    let changed = 0;
    c.onChange(() => changed++);
    await c.refresh();
    expect(changed).toBe(0); // same index: no change event
  });
});

// ───────────── Bridge integration over a fake MCP connection ─────────────

function connectorFor(o: FakeOpts & { tools?: Tool[] }) {
  const files = o.files ?? corpusFiles();
  const names = [...(o.corpus === false ? [] : ["local_corpus_status", "local_corpus_search", "local_corpus_read"]), ...(o.extraTools ?? [])];
  const tools: Tool[] = [tool("omniroute_get_health"), ...names.map(tool), ...(o.tools ?? [])];
  const calls: Array<{ name: string; args: Record<string, unknown> | undefined }> = [];
  const connector: Connector = async (url) => {
    const s: UpstreamSession = {
      url,
      serverName: "omniroute",
      serverVersion: o.version ?? "3.8.55",
      protocolVersion: "2025-06-18",
      async listTools() {
        return tools;
      },
      async callTool(name, args) {
        calls.push({ name, args });
        if (name === "local_corpus_read") return corpusRead(files, args ?? {});
        const r = o.skillText?.[name];
        if (r) return r;
        if (name.startsWith("skill_")) return { content: [{ type: "text", text: "Error: Handler not found: // SKILL.md content:" }], isError: true };
        return { content: [{ type: "text", text: `ok ${name}` }] };
      },
      async close() {},
    };
    return s;
  };
  return { connector, calls };
}

function bridgeWith(o: FakeOpts & { tools?: Tool[] }, env: Record<string, string> = {}) {
  const f = connectorFor(o);
  const up = new UpstreamManager({
    streamUrl: STREAM,
    sseUrl: SSE,
    base: BASE,
    mode: "auto",
    key: "k",
    timeoutMs: 5000,
    connector: f.connector,
    probe: probeWith({ httpStatus: 200, info: { transport: "streamable-http" } }),
    scheduler: manualScheduler().scheduler,
  });
  const loaded = loadConfig({ env: { [E("BASE_URL")]: "h", [E("MCP_KEY")]: "k", ...env }, configPath: "/none", readFile: () => undefined });
  return { bridge: new Bridge(loaded, { upstream: up, skillWaitMs: 2000 }), calls: f.calls, up };
}

describe("Bridge skill tools", () => {
  it("lists oz_skill_list/read in the read profile and hides 3.8.55 skill_* tools", async () => {
    const { bridge } = bridgeWith({ extraTools: ["skill_cloudflare"] }, { [E("TOOL_PROFILE")]: "standard" });
    const names = (await bridge.listTools()).map((t) => t.name);
    expect(names).toContain("oz_skill_list");
    expect(names).toContain("oz_skill_read");
    expect(names).not.toContain("skill_cloudflare");
    expect(names.some((n) => n.startsWith("oz_skill__"))).toBe(false);
    const hidden = await bridge.callTool("skill_cloudflare", {});
    expect(hidden.isError).toBe(true);
    expect(text(hidden)).toMatch(/oz_skill_read.*cloudflare[\s\S]*OZ_SHOW_UPSTREAM_SKILL_TOOLS/);
    const read = (await bridge.listTools()).find((t) => t.name === "oz_skill_read")!;
    expect(read.annotations?.readOnlyHint).toBe(true);
  });

  it("OZ_SKILL_PROMPTS=off leaves out the skill prompts and keeps the skill tools", async () => {
    const on = bridgeWith({}).bridge;
    expect((await on.listPrompts()).length).toBeGreaterThan(1);
    const off = bridgeWith({}, { [E("SKILL_PROMPTS")]: "off" }).bridge;
    expect((await off.listPrompts()).map((p) => p.name)).toEqual(["selftest"]);
    expect((await off.listTools()).map((t) => t.name)).toContain("oz_skill_read");
  });

  it("OZ_SHOW_UPSTREAM_SKILL_TOOLS=true shows them again", async () => {
    const { bridge } = bridgeWith({ extraTools: ["skill_cloudflare"] }, { [E("TOOL_PROFILE")]: "standard", [E("SHOW_UPSTREAM_SKILL_TOOLS")]: "true" });
    expect((await bridge.listTools()).map((t) => t.name)).toContain("skill_cloudflare");
  });

  it("list and read through tool calls", async () => {
    const { bridge } = bridgeWith({});
    const list = await bridge.callTool("oz_skill_list", {});
    expect(list.isError).toBeUndefined();
    expect(text(list)).toMatch(/4 installed skill\(s\)/);
    expect(text(list)).toMatch(/- it-service-manager \(IT Service Manager\): ITIL service management practices\. \[risk low; 1 linked file\(s\)\]/);
    expect(text(await bridge.callTool("oz_skill_list", { filter: "AZURE" }))).toMatch(/2 installed skill\(s\) matching "AZURE" of 4/);
    expect(text(await bridge.callTool("oz_skill_list", { filter: "zzz" }))).toMatch(/No skill matches "zzz"\. All 4/);
    const r = await bridge.callTool("oz_skill_read", { skill: "CLOUDFLARE" });
    const t = text(r);
    expect(t).toMatch(/^# Skill cloudflare \(cloudflare\): SKILL\.md/);
    expect(t).toMatch(/Source: https:\/\/github\.com\/cloudflare\/skills @ 0123456789ab\. Risk medium \(runs wrangler\)\./);
    expect(t).toMatch(/never run its scripts/);
    expect(t).toMatch(/Linked files \(1\).*references\/workers\.md/);
    expect(t).toMatch(/Not in the shared folder: scripts\/build\.cjs \(file type not served\)/);
    expect(t).toMatch(/----- BEGIN third-party skill text (\[[0-9a-f]{12}\]) -----\n# Cloudflare\nUse wrangler\.\nEnd\.\n----- END third-party skill text \1 -----$/);
    const bad = await bridge.callTool("oz_skill_read", { skill: "cloudflare", file: "../azure-quotas/SKILL.md" });
    expect(bad.isError).toBe(true);
    const miss = await bridge.callTool("oz_skill_read", { skill: "cloudflar" });
    expect(text(miss)).toMatch(/Closest: cloudflare/);
    const noArgs = await bridge.callTool("oz_skill_read", {});
    expect(text(noArgs)).toMatch(/Invalid arguments: skill/);
  });

  it("per-skill mode adds one tool per skill with the real description", async () => {
    const { bridge } = bridgeWith({}, { [E("SKILL_TOOLS")]: "per-skill" });
    const tools = await bridge.listTools();
    const per = tools.filter((t) => t.name.startsWith("oz_skill__"));
    expect(per.map((t) => t.name)).toEqual(["oz_skill__cloudflare", "oz_skill__it-service-manager", "oz_skill__azure-quotas", "oz_skill__azure-compliance"]);
    for (const t of per) expect(t.name).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
    expect(per[1].description).toBe("ITIL service management practices. Call to load this skill's instructions.");
    const r = await bridge.callTool("oz_skill__azure-quotas", {});
    expect(text(r)).toMatch(/\nquota skill\n----- END third-party skill text \[[0-9a-f]{12}\] -----$/);
  });

  it("profile none and deny globs hide the skill tools; off disables them", async () => {
    const none = bridgeWith({}, { [E("TOOL_PROFILE")]: "none" }).bridge;
    expect((await none.listTools()).map((t) => t.name)).toEqual(["oz_status", "oz_selftest"]);
    expect((await none.listPrompts()).map((p) => p.name)).toEqual(["selftest"]);
    const deny = bridgeWith({}, { [E("TOOL_DENY")]: `${SKILL_LIST_TOOL_NAME.replace(/list$/, "")}*` }).bridge;
    expect((await deny.listTools()).some((t) => t.name.startsWith(SKILL_LIST_TOOL_NAME.replace(/list$/, "")))).toBe(false);
    const off = bridgeWith({}, { [E("SKILL_TOOLS")]: "off" }).bridge;
    expect(off.skills).toBeUndefined();
    expect((await off.listTools()).some((t) => t.name.startsWith(SKILL_LIST_TOOL_NAME.replace(/list$/, "")))).toBe(false);
    expect(text(await off.callTool("oz_skill_list", {}))).toMatch(/OZ_SKILL_TOOLS=off/);
  });

  it("without a corpus the tools are not listed and calls explain why", async () => {
    const noTool = bridgeWith({ corpus: false }).bridge;
    expect((await noTool.listTools()).some((t) => t.name.startsWith(SKILL_LIST_TOOL_NAME.replace(/list$/, "")))).toBe(false);
    const r = await noTool.callTool("oz_skill_list", {});
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/No installed skills are readable[\s\S]*no local_corpus_read tool[\s\S]*read:local-corpus/);
    const unconf = bridgeWith({ files: "unconfigured" }).bridge;
    expect((await unconf.listTools()).some((t) => t.name.startsWith(SKILL_LIST_TOOL_NAME.replace(/list$/, "")))).toBe(false);
    expect(text(await unconf.callTool("oz_skill_read", { skill: "x" }))).toMatch(/not configured/);
  });

  it("3.8.56+: skill_* stays visible (standard profile) and supplies SKILL.md text", async () => {
    const { bridge, calls } = bridgeWith(
      { version: "3.8.56", extraTools: ["skill_cloudflare"], skillText: { skill_cloudflare: { content: [{ type: "text", text: JSON.stringify({ result: "# Tool text" }) }] } } },
      { [E("TOOL_PROFILE")]: "standard" },
    );
    expect((await bridge.listTools()).map((t) => t.name)).toContain("skill_cloudflare");
    const t = text(await bridge.callTool("oz_skill_read", { skill: "cloudflare" }));
    expect(t).toMatch(/Delivered via OmniRoute tool skill_cloudflare/);
    expect(t).toMatch(/\n# Tool text\n----- END third-party skill text \[[0-9a-f]{12}\] -----$/);
    expect(calls.filter((c) => c.name === "skill_cloudflare")).toHaveLength(1);
  });

  it("3.8.56+ skill_* that fails is hidden afterwards and the corpus answers", async () => {
    const { bridge } = bridgeWith({ version: "3.9.0", extraTools: ["skill_cloudflare"] }, { [E("TOOL_PROFILE")]: "standard" });
    expect((await bridge.listTools()).map((t) => t.name)).toContain("skill_cloudflare");
    expect(text(await bridge.callTool("oz_skill_read", { skill: "cloudflare" }))).toMatch(/Delivered via the shared skills folder/);
    expect((await bridge.listTools()).map((t) => t.name)).not.toContain("skill_cloudflare");
  });
});

describe("MCP prompts and resources", () => {
  it("serves skills as prompts and resources; instructions name the skill tools", async () => {
    const { bridge } = bridgeWith({});
    const server = createServer(bridge);
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await server.connect(st);
    const client = new Client({ name: "t", version: "0" });
    await client.connect(ct);
    expect(client.getInstructions()).toMatch(/oz_skill_list, then oz_skill_read/);
    expect(client.getServerCapabilities()?.prompts).toBeDefined();

    const prompts = await client.listPrompts();
    expect(prompts.prompts.map((p) => p.name)).toEqual(["selftest", "cloudflare", "it-service-manager", "azure-quotas", "azure-compliance"]);
    expect(prompts.prompts[2]).toMatchObject({ title: "IT Service Manager", description: "ITIL service management practices." });
    const p = await client.getPrompt({ name: "it-service-manager" });
    const body = (p.messages[0].content as { text: string }).text;
    expect(body).toMatch(/lines 1–950 of 950/);
    expect(body.replace(/\n----- END third-party skill text \[[0-9a-f]{12}\] -----$/, "").endsWith(lines(950))).toBe(true);
    await expect(client.getPrompt({ name: "nope" })).rejects.toThrow(/No skill matches/);

    const res = await client.listResources();
    const uris = res.resources.map((r) => r.uri);
    expect(uris).toContain("oz-skill://cloudflare/SKILL.md");
    expect(uris).toContain("oz-skill://cloudflare/references/workers.md");
    expect(uris).toContain("oz-skill://it-service-manager/references/itil.md");
    expect(res.resources.find((r) => r.uri === "oz-skill://cloudflare/SKILL.md")).toMatchObject({ mimeType: "text/markdown", description: "Build on Cloudflare Workers, Pages, R2 and D1." });
    const read = await client.readResource({ uri: "oz-skill://it-service-manager/references/itil.md" });
    expect((read.contents[0] as { text: string }).text).toBe(lines(2500, "R"));
    await expect(client.readResource({ uri: "oz-skill://cloudflare/../index.json" })).rejects.toThrow();
    const tpl = await client.listResourceTemplates();
    expect(tpl.resourceTemplates[0].uriTemplate).toBe("oz-skill://{slug}/{+path}");
    await client.close();
  });
});
