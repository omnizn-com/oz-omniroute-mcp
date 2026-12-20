// File rules, conversations and work logs. Key-like strings are built at run time, so no test value looks like a key here.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { ConversationStore, CONVERSATION_TTL_MS, MAX_CONVERSATIONS, MAX_HISTORY_BYTES } from "../src/conversations.js";
import { FileAccess, projectFolder, resolveRoots } from "../src/files.js";
import { findKeys, stripKeys } from "../src/keyscan.js";
import { clearSecrets, registerSecret } from "../src/log.js";
import { callWorklog, taskSlug } from "../src/worklog.js";

const fakeKey = ["sk", "a1b2c3d4e5f6a7b8c9d0"].join("-");
let base: string;
let root: string;
let outside: string;
let files: FileAccess;
const put = (p: string, data: string | Buffer, at = root) => {
  mkdirSync(dirname(join(at, p)), { recursive: true });
  writeFileSync(join(at, p), data);
};
/** A folder link that needs no admin rights on Windows. */
const linkDir = (target: string, path: string) => symlinkSync(target, path, process.platform === "win32" ? "junction" : "dir");

beforeEach(() => {
  base = realpathSync.native(mkdtempSync(join(tmpdir(), "oz-files-")));
  root = join(base, "project");
  outside = join(base, "outside");
  mkdirSync(root);
  mkdirSync(outside);
  files = new FileAccess(() => ({ roots: [root] }), 1000, 1500);
});
afterEach(() => {
  clearSecrets();
  rmSync(base, { recursive: true, force: true });
});

describe("allowed folders", () => {
  it("setting wins, entries may hold spaces, missing and relative folders are dropped", () => {
    const spaced = join(base, "my docs");
    mkdirSync(spaced);
    expect(resolveRoots({ setting: `${spaced}; ${join(base, "none")}, ./rel`, defaultRoot: root }).roots).toEqual([spaced]);
    expect(resolveRoots({ setting: "./rel", defaultRoot: root })).toMatchObject({ roots: [], problem: expect.stringMatching(/OZ_FILE_ROOTS/) });
    expect(resolveRoots({ setting: "off", defaultRoot: root })).toMatchObject({ roots: [], problem: expect.stringMatching(/turned off/) });
  });
  it("defaults to the project folder, but not to the home folder or a drive root", () => {
    expect(resolveRoots({ defaultRoot: root }).roots).toEqual([root]);
    expect(resolveRoots({ defaultRoot: root, home: root })).toMatchObject({ roots: [], problem: expect.stringMatching(/did not start the plugin in a project/) });
    const top = process.platform === "win32" ? `${root.slice(0, 2)}\\` : "/";
    expect(resolveRoots({ defaultRoot: top }).roots).toEqual([]);
    expect(projectFolder({ CLAUDE_PROJECT_DIR: root }, outside)).toBe(root);
    expect(projectFolder({}, outside)).toBe(outside);
  });
});

describe("input files", () => {
  it("reads text and reports the path inside the folder", () => {
    put("src/a.txt", "hello");
    expect(files.read({ path: "src/a.txt", label: "A" })).toEqual({ name: "src/a.txt", label: "A", text: "hello", bytes: 5 });
    expect(files.read({ path: join(root, "src", "a.txt") }).name).toBe("src/a.txt");
  });
  it("refuses paths outside, also through .. and links", () => {
    put("x.txt", "x", outside);
    linkDir(outside, join(root, "link"));
    for (const p of ["../outside/x.txt", join(outside, "x.txt"), "link/x.txt", "../outside/nothing.txt"]) expect(() => files.read({ path: p }), p).toThrow(/outside the allowed folders/);
    expect(() => files.read({ path: "//host.invalid/share/x.txt" })).toThrow(/outside the allowed folders/);
  });
  it("refuses names that may hold secrets", () => {
    const names = [".env", ".env.local", "prod.env", "server.pem", "server.key", "id_rsa", "id_rsa.pub", "aws-credentials.json", "my_Secrets.txt", ".git/config", "node_modules/a/index.js"];
    for (const n of names) {
      put(n, "x");
      expect(() => files.read({ path: n }), n).toThrow(/is refused/);
    }
  });
  it("refuses a missing file, a folder, binary data and files over the caps", () => {
    put("bin1", Buffer.from([0x41, 0, 0x42]));
    put("bin2", Buffer.from([0xff, 0xfe, 0x41]));
    put("big.txt", "a".repeat(1001));
    put("one.txt", "a".repeat(900));
    put("two.txt", "a".repeat(900));
    mkdirSync(join(root, "dir"));
    expect(() => files.read({ path: "no.txt" })).toThrow(/not found/);
    expect(() => files.read({ path: "dir" })).toThrow(/not a regular file/);
    expect(() => files.read({ path: "bin1" })).toThrow(/binary/);
    expect(() => files.read({ path: "bin2" })).toThrow(/binary/);
    expect(() => files.read({ path: "big.txt" })).toThrow(/OZ_FILE_MAX_BYTES/);
    expect(() => files.readAll([{ path: "one.txt" }, { path: "two.txt" }])).toThrow(/OZ_FILES_MAX_TOTAL/);
  });
  it("refuses key-like text by kind and line, without showing it", () => {
    put("notes.txt", `line one\nkey ${fakeKey}\n`);
    let msg = "";
    try {
      files.read({ path: "notes.txt" });
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).toMatch(/line 2: API key/);
    expect(msg).not.toContain(fakeKey);
    registerSecret("plain-looking-value");
    put("own.txt", "a\nplain-looking-value");
    expect(() => files.read({ path: "own.txt" })).toThrow(/line 2: one of this plugin's own keys/);
  });
});

describe("key scan", () => {
  it("finds common shapes and leaves ordinary text alone", () => {
    const hits = [["gh", "p_", "a1".repeat(12)].join(""), ["AK", "IA", "ABCD1234EFGH5678"].join(""), ["-----BEGIN", "PRIVATE KEY-----"].join(" "), `postgres://${["bob", "hunter22"].join(":")}@db/x`, `api_key = "${"a1b2".repeat(4)}"`];
    for (const h of hits) expect(findKeys(h), h).toHaveLength(1);
    for (const ok of ['apiKey: "your-api-key-here"', "task-skeleton-of-the-project", "https://example.com:8080/a@b", "const token = getToken(user1)"]) expect(findKeys(ok), ok).toEqual([]);
    expect(stripKeys(`a ${fakeKey} b ${fakeKey}`)).toMatchObject({ removed: 2, text: expect.not.stringContaining(fakeKey) });
  });
});

describe("output file", () => {
  it("creates folders inside the root and replaces a file only when asked", () => {
    expect(files.write(files.checkOutput("out/new/r.md"), "héllo")).toBe(6);
    expect(() => files.checkOutput("out/new/r.md")).toThrow(/overwrite: true/);
    files.write(files.checkOutput("out/new/r.md", true), "two");
    expect(readFileSync(join(root, "out/new/r.md"), "utf8")).toBe("two");
    expect(readdirSync(join(root, "out/new"))).toEqual(["r.md"]);
  });
  it("checking alone creates nothing", () => {
    files.checkOutput("later/r.md");
    expect(existsSync(join(root, "later"))).toBe(false);
  });
  it("refuses outside paths, links, secret names, settings folders and folders", () => {
    linkDir(outside, join(root, "link"));
    for (const p of ["../r.md", join(outside, "r.md"), "link/r.md", "link/new/r.md", "."]) expect(() => files.checkOutput(p), p).toThrow(/outside the allowed folders/);
    for (const p of [".env", ".git/hooks/x", ".github/workflows/x.yml", ".claude/settings.json", "src/.vscode/tasks.json", "a/secret.txt"]) expect(() => files.checkOutput(p, true), p).toThrow(/refused/);
    mkdirSync(join(root, "dir"));
    expect(() => files.checkOutput("dir", true)).toThrow(/not a regular file/);
    expect(files.checkOutput(".oz-work/r.md").path).toBe(join(root, ".oz-work", "r.md"));
  });
  it("a folder that became a link after the check is refused", () => {
    const t = files.checkOutput("sub/r.md");
    linkDir(outside, join(root, "sub"));
    expect(() => files.write(t, "x")).toThrow(/outside/);
    expect(readdirSync(outside)).toEqual([]);
  });
});

describe("conversations", () => {
  const turn = (text: string) => ({ messages: [{ role: "user" as const, content: text }, { role: "assistant" as const, content: "ok" }] });
  it("ends after 30 idle minutes", () => {
    let t = 0;
    const s = new ConversationStore(() => t);
    const id = s.add(undefined, turn("a"), {}).id!;
    t = CONVERSATION_TTL_MS - 1;
    expect(s.get(id)).toBeDefined();
    t = CONVERSATION_TTL_MS;
    expect(s.get(id)).toBeUndefined();
  });
  it("keeps 20: single calls go before a longer conversation, oldest first", () => {
    let t = 0;
    const s = new ConversationStore(() => t++);
    const long = s.add(undefined, turn("a"), {}).id!;
    s.add(s.get(long), turn("b"), {});
    const first = s.add(undefined, turn("c"), {}).id!;
    for (let i = 0; i < MAX_CONVERSATIONS; i++) s.add(undefined, turn("d"), {});
    expect(s.count).toBe(MAX_CONVERSATIONS);
    expect(s.get(long)).toBeDefined();
    expect(s.get(first)).toBeUndefined();
  });
  it("drops file contents first, then the oldest turns, and says so", () => {
    const s = new ConversationStore();
    const big = "x".repeat(MAX_HISTORY_BYTES * 0.7);
    const id = s.add(undefined, { ...turn(big), compact: turn("short").messages }, {}).id!;
    expect(s.add(s.get(id), turn(big), {}).note).toMatch(/file contents left out/);
    expect(s.get(id)!.turns).toHaveLength(2);
    expect(s.add(s.get(id), turn(big), {}).note).toMatch(/2 oldest turn\(s\) dropped/);
    expect(s.get(id)!.turns).toHaveLength(1);
    const huge = s.add(undefined, turn("x".repeat(MAX_HISTORY_BYTES + 1)), {});
    expect(huge.id).toBeUndefined();
    expect(huge.note).toMatch(/cannot be continued/);
  });
});

describe("work log", () => {
  const day = new Date(2026, 11, 19, 12);
  const log = (a: Record<string, unknown>) => {
    const r = callWorklog(files, a, day);
    return { error: Boolean(r.isError), text: (r.content[0] as { text: string }).text };
  };
  it("starts, continues, reads and lists a log", () => {
    expect(log({ action: "append", task: "Compare: Models & Costs", text: "## Task\nx" }).text).toMatch(/Started .*2026-12-19-compare-models-costs\.md/);
    log({ action: "append", file: "2026-12-19-compare-models-costs.md", text: "second" });
    expect(log({ action: "read", file: ".oz-work/2026-12-19-compare-models-costs.md" }).text).toBe("# Compare: Models & Costs\n\n## Task\nx\n\nsecond\n");
    expect(log({ action: "list" }).text).toMatch(/1 work log/);
    expect(existsSync(join(root, ".gitignore"))).toBe(false);
    expect(taskSlug("../../Évil")).toBe("e-vil");
  });
  it("adds .oz-work/ to .gitignore once, only in a git repository", () => {
    mkdirSync(join(root, ".git"));
    put(".gitignore", "dist");
    expect(log({ action: "append", task: "a", text: "x" }).text).toMatch(/Added \.oz-work\/ to \.gitignore/);
    log({ action: "append", task: "a", text: "y" });
    expect(readFileSync(join(root, ".gitignore"), "utf8")).toBe("dist\n.oz-work/\n");
  });
  it("removes key-like strings and reports how many", () => {
    expect(log({ action: "append", task: "k", text: `used ${fakeKey} and ${fakeKey}` }).text).toMatch(/Removed 2 key-like/);
    expect(readFileSync(join(root, ".oz-work/2026-12-19-k.md"), "utf8")).not.toContain(fakeKey);
    expect(log({ action: "append", task: fakeKey, text: "x" }).error).toBe(true);
  });
  it("refuses names and folders outside .oz-work, and a missing log", () => {
    put("a.md", "x");
    for (const file of ["../a.md", "/etc/a.md", "sub/a.md", "..\\a.md", "a.txt", ".hidden.md", "con.md", "a.md:x.md"]) {
      expect(log({ action: "read", file }), file).toMatchObject({ error: true, text: expect.stringMatching(/not a log name/) });
      expect(log({ action: "append", file, text: "x" }).error, file).toBe(true);
    }
    expect(log({ action: "append", file: "none.md", text: "x" })).toMatchObject({ error: true });
    expect(existsSync(join(root, ".oz-work"))).toBe(false);
    linkDir(outside, join(root, ".oz-work"));
    expect(log({ action: "append", task: "t", text: "x" })).toMatchObject({ error: true, text: expect.stringMatching(/not a regular folder/) });
    expect(readdirSync(outside)).toEqual([]);
  });
});
