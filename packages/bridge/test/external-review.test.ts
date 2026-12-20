// Regression tests for the bugs an external review found. Key-like strings are built at run time.
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { describe, expect, it } from "vitest";
import { envName as E } from "../src/brand.js";
import { ChatExtras } from "../src/chat-extras.js";
import { loadConfig } from "../src/config.js";
import { fenceResult, redactResult } from "../src/fence.js";
import { FileAccess } from "../src/files.js";
import { findKeys } from "../src/keyscan.js";
import { applyLimits, entriesFor } from "../src/limits.js";
import { redact } from "../src/log.js";
import { Bridge } from "../src/server.js";
import { existingExtras } from "../src/setup.js";
import { SkillCatalog, parseIndexMarkdown } from "../src/skills.js";
import { UpstreamManager } from "../src/upstream.js";
import { isInsecureRemote } from "../src/urls.js";
import { BASE, SSE, STREAM, fakeServer, manualScheduler, probeWith, tool } from "./fakes.js";
// @ts-expect-error plain JavaScript without types
import { scanText } from "../../../scripts/export-public.mjs";

const a1 = (n: number) => "a1B2".repeat(Math.ceil(n / 4)).slice(0, n);
const SAMPLES = [
  ["sk", a1(20)].join("-"), ["omr", a1(20)].join("-"), ["gsk", a1(24)].join("_"), ["nvapi", a1(24)].join("-"), ["xai", a1(24)].join("-"),
  "AI" + "za" + a1(35), "GOC" + "SPX-" + a1(24), "gh" + "p_" + a1(24), "glp" + "at-" + a1(20), "np" + "m_" + a1(36),
  ["sk", "live", a1(24)].join("_"), "S" + "G." + a1(22) + "." + a1(43), "xo" + "xc-" + a1(20), "AK" + "IA" + "ABCD1234EFGH5678",
  "bearer  " + a1(24), ["-----BEGIN PGP", "PRIVATE KEY BLOCK-----"].join(" "),
];

const upstream = (connector: ConstructorParameters<typeof UpstreamManager>[0]["connector"]) =>
  new UpstreamManager({ streamUrl: STREAM, sseUrl: SSE, base: BASE, mode: "stream", key: "k", timeoutMs: 1000, connector, probe: probeWith({ httpStatus: 404 }), scheduler: manualScheduler().scheduler });

describe("connection", () => {
  it("a session whose tool list fails is closed, and the next connect starts again", async () => {
    const s = fakeServer();
    let broken = true;
    const up = upstream(async (...a) => {
      const session = await s.connector(...a);
      return { ...session, listTools: async (t: number) => (broken ? Promise.reject(new Error("list failed")) : session.listTools(t)) };
    });
    await expect(up.connect()).rejects.toThrow(/list failed/);
    expect(up.connected).toBe(false);
    expect(up.attempts).toMatchObject([{ ok: false }]);
    expect(s.state.closed).toBe(1);
    broken = false;
    await up.connect();
    expect(up.tools).toHaveLength(1);
  });
  it("tools/list waits for a dead server once, not twice", async () => {
    const up = upstream(() => new Promise(() => undefined));
    const b = new Bridge(loadConfig({ env: { [E("BASE_URL")]: "h", [E("API_KEY")]: "k" }, configPath: "/none", readFile: () => undefined }), { upstream: up, listWaitMs: 400 });
    const t0 = Date.now();
    await b.listTools();
    expect(Date.now() - t0).toBeLessThan(750);
  });
});

describe("untrusted text", () => {
  it("structuredContent never travels outside the fence", () => {
    const both = fenceResult({ content: [{ type: "text", text: "a" }], structuredContent: { x: "evil" } }, "t");
    expect(JSON.stringify(both)).not.toContain("evil");
    const only = fenceResult({ content: [], structuredContent: { x: "kept" } } as CallToolResult, "t");
    expect(only.structuredContent).toBeUndefined();
    expect(only.content).toHaveLength(3);
    expect((only.content[1] as { text: string }).text).toContain("kept");
  });
  it("a tool with fenced output declares no output schema", async () => {
    const schema = { type: "object" as const };
    const s = fakeServer({ tools: [{ ...tool("omniroute_web_search"), outputSchema: schema }, { ...tool("omniroute_get_health"), outputSchema: schema }] });
    const b = new Bridge(loadConfig({ env: { [E("BASE_URL")]: "h", [E("API_KEY")]: "k", [E("TOOL_PROFILE")]: "full" }, configPath: "/none", readFile: () => undefined }), { upstream: upstream(s.connector) });
    const tools = await b.listTools();
    expect(tools.find((t) => t.name === "omniroute_web_search")).not.toHaveProperty("outputSchema");
    expect(tools.find((t) => t.name === "omniroute_get_health")).toHaveProperty("outputSchema");
  });
});

describe("keys", () => {
  it("every known key shape is found in files, masked in logs and caught by the publish scan", () => {
    for (const k of SAMPLES) {
      expect(findKeys(`x ${k} y`), k).not.toEqual([]);
      expect(redact(`x ${k} y`), k).not.toContain(k);
      expect(scanText(`x ${k} y`), k).not.toEqual([]);
    }
  });
  it("finds unquoted secrets in env and YAML lines, and leaves code and prose alone", () => {
    for (const bad of ["DB_PASSWORD=hunter2hunter2x", "  api_key: Abc123def456ghi", "export APP_TOKEN=zz11yy22xx33"]) expect(findKeys(bad), bad).toHaveLength(1);
    for (const ok of ["API_KEY=your-api-key-here", "const token = deriveKey256(input12);", "max_tokens: 4096", "bearer authentication/authorization", "token: getToken12(user34, x)"]) expect(findKeys(ok), ok).toEqual([]);
  });
  it("an unregistered key in an error's structuredContent is masked", () => {
    const key = ["sk", a1(20)].join("-");
    expect(JSON.stringify(redactResult({ content: [], structuredContent: { e: key }, isError: true }))).not.toContain(key);
  });
});

describe("output files", () => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), "oz-review-")));
  const files = new FileAccess(() => ({ roots: [root] }), 1000, 1000);
  it("refuses names that builds, tests and agents load, and existing scripts", () => {
    for (const p of ["package.json", "app/Makefile", "Dockerfile.dev", "vite.config.ts", "conftest.py", "AGENTS.md", "compose.yaml"]) expect(() => files.checkOutput(p, true), p).toThrow(/by name/);
    mkdirSync(join(root, "bin"));
    writeFileSync(join(root, "bin", "run.sh"), "x");
    writeFileSync(join(root, "notes.md"), "x");
    expect(() => files.checkOutput("bin/run.sh", true)).toThrow(/existing script/);
    for (const p of ["bin/new.sh", "notes.md", "src/app.ts", "data.json"]) expect(files.checkOutput(p, true).path, p).toContain(root);
  });
  it("refuses more names that hold secrets", () => {
    for (const p of [".kube/config", ".docker/config.json", "prod.tfvars", "terraform.tfstate.backup", "vault.kdbx"]) expect(() => files.checkOutput(p), p).toThrow(/may hold secrets/);
  });
});

describe("conversations", () => {
  it("cannot be ended while an answer is on its way", () => {
    const x = new ChatExtras(new FileAccess(() => ({ roots: [] }), 1, 1));
    const id = x.conversations.add(undefined, { messages: [{ role: "user", content: "a" }] }, {}).id!;
    const call = x.prepare({ prompt: "b", conversation_id: id });
    expect(x.prepare({ conversation_id: id, end: true })).toMatchObject({ kind: "reply", isError: true });
    if (call.kind === "call") call.release();
    expect(x.prepare({ conversation_id: id, end: true })).toMatchObject({ kind: "reply", isError: false });
  });
});

describe("settings", () => {
  const file = (text: string) => loadConfig({ env: {}, configPath: "/c.json", readFile: () => text });
  it("a broken config file turns file access off instead of widening it", () => {
    expect(file("{ broken").config.fileRoots).toBe("off");
    expect(file('{"baseUrl": 5}').config.fileRoots).toBe("off");
    expect(file("{}").config.fileRoots).toBeUndefined();
  });
  it("setup keeps file rules and provider plans", () => {
    expect(existingExtras(file('{"fileRoots":"off","fileMaxBytes":9999,"providerPlans":"groq=free","toolDeny":"x_*"}'))).toEqual({ fileRoots: "off", fileMaxBytes: 9999, providerPlans: "groq=free", toolDeny: ["x_*"] });
  });
  it("a host name that only starts with 127. is remote", () => {
    expect(isInsecureRemote("http://127.0.0.1.example.com/v1")).toBe(true);
    expect(isInsecureRemote("http://127.0.0.2/v1")).toBe(false);
  });
});

describe("limits", () => {
  it("never sends the management key to a server other than the configured one", async () => {
    const dir = mkdtempSync(join(tmpdir(), "oz-limits-"));
    writeFileSync(join(dir, "limits.json"), JSON.stringify([{ provider: "groq", model_pattern: "*", rpm: 3 }]));
    const urls: string[] = [];
    const run = (baseUrl: string) =>
      applyLimits({ connection: "c", provider: "groq", yes: true, baseUrl, file: join(dir, "limits.json"), env: { [E("BASE_URL")]: "h", [E("MANAGE_KEY")]: "manage-secret-9999" }, out: () => undefined, fetch: async (u) => (urls.push(String(u)), new Response("{}")) });
    expect(await run("https://other.example.com")).toBe(1);
    expect(urls).toEqual([]);
    expect(await run("http://h:20128/")).toBe(0);
    expect(urls).toEqual(["http://h:20128/api/providers/c"]);
  });
  it("plan names ignore case", () => {
    expect(entriesFor([{ provider: "groq", plan: "paid", rpm: 1 }] as never, "Groq", undefined, "Paid")).toHaveLength(1);
  });
});

describe("skill index", () => {
  it("a link that is not valid percent-encoding is used as written", () => {
    expect(() => parseIndexMarkdown("# Skills\n\n## a\n[a](a/SKILL.md)\n- [x](a/50%_off.md)\n")).not.toThrow();
  });
  it("a timeout keeps the last good catalog even when the server has skill_* tools", async () => {
    let down = false;
    const index = JSON.stringify([{ slug: "good", name: "good", description: "d", skillPath: "good/SKILL.md", files: ["good/SKILL.md"] }]);
    const c = new SkillCatalog({
      toolNames: () => ["local_corpus_read", "skill_other"],
      tool: (n: string) => tool(n),
      call: async () => {
        if (down) throw new Error("request timed out");
        return { content: [{ type: "text", text: JSON.stringify({ relativePath: "index.json", startLine: 1, endLine: 1, totalLines: 1, content: index }) }] };
      },
      skillToolsReturnText: () => true,
      allowed: () => true,
    });
    await c.ensure();
    const before = c.entries.map((e) => e.slug);
    expect(before).toContain("good");
    down = true;
    c.invalidate();
    await c.ensure();
    expect(c.entries.map((e) => e.slug)).toEqual(before);
  });
});
