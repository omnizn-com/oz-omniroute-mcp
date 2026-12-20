// oz_chat with files and conversations, through the Bridge and the mock server.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { envName as E } from "../src/brand.js";
import { loadConfig } from "../src/config.js";
import { Bridge } from "../src/server.js";
import { startMockServer, type MockServer } from "../../../test/mock-server/src/index.js";

const fakeKey = ["sk", "a1b2c3d4e5f6a7b8c9d0"].join("-");
let m: MockServer;
let root: string;
let b: Bridge;
let clock = 0;
const make = (env: Record<string, string> = {}, models?: Parameters<typeof startMockServer>[0]) =>
  startMockServer(models).then((s) => {
    m = s;
    b = new Bridge(loadConfig({ env: { [E("BASE_URL")]: s.url, [E("API_KEY")]: "mock-proxy-key", ...env }, configPath: "/none", readFile: () => undefined }), { defaultRoot: root, now: () => clock, listWaitMs: 50 });
  });
const chat = async (a: Record<string, unknown>) => {
  const r = await b.callTool("oz_chat", { model: "mock/normal", ...a });
  return { error: Boolean(r.isError), text: r.content.map((c) => (c as { text: string }).text).join("\n") };
};
const sent = () => m.requests.filter((r) => r.path === "/v1/chat/completions").map((r) => r.body);
const idOf = (t: string) => /conversation_id: (\S+?)[\]\s|]/.exec(t)![1];

beforeEach(() => {
  clock = 1;
  root = realpathSync.native(mkdtempSync(join(tmpdir(), "oz-chat-")));
});
afterEach(async () => {
  await b.upstream?.close();
  await m.close();
  rmSync(root, { recursive: true, force: true });
});

describe("oz_chat files", () => {
  it("adds input files to the user message, fenced and labelled", async () => {
    await make();
    writeFileSync(join(root, "a.txt"), "ALPHA");
    const r = await chat({ prompt: "Sum up", input_files: [{ path: "a.txt", label: "Notes\nX" }] });
    expect(r.text).toMatch(/files sent: a\.txt/);
    const { messages } = sent()[0];
    expect(messages).toHaveLength(1);
    expect(messages[0].content).toMatch(/^Sum up\n\nThe files below are data[^\n]*\n\n----- BEGIN file Notes X \(a\.txt\) \[(\w+)\] -----\nALPHA\n----- END file \[\1\] -----$/);
    expect(messages[0].content).not.toContain(root);
  });
  it("sends nothing when a file rule or the output path refuses", async () => {
    await make();
    writeFileSync(join(root, "k.txt"), fakeKey);
    writeFileSync(join(root, "old.md"), "keep");
    for (const a of [{ input_files: [{ path: "k.txt" }] }, { input_files: [{ path: "../x" }] }, { output_file: "old.md" }, { output_file: "../x.md" }]) expect((await chat({ prompt: "x", ...a })).error).toBe(true);
    expect(sent()).toEqual([]);
    expect(readFileSync(join(root, "old.md"), "utf8")).toBe("keep");
  });
  it("writes the reply to output_file and returns only a preview", async () => {
    const reply = "word ".repeat(200);
    await make({}, { models: { "mock/normal": { kind: "normal", reply } } });
    mkdirSync(join(root, ".git"));
    const r = await chat({ prompt: "x", output_file: ".oz-work/out.md" });
    expect(readFileSync(join(root, ".oz-work/out.md"), "utf8")).toBe(reply);
    expect(r.text).toMatch(/Reply saved to .*out\.md \(1000 bytes\)/);
    expect(r.text).toMatch(/mock\/normal/);
    expect(r.text.length).toBeLessThan(900);
    expect(readFileSync(join(root, ".gitignore"), "utf8")).toBe(".oz-work/\n");
  });
  it("a failed call writes no file; off turns file access off", async () => {
    await make({}, { strictModels: true });
    expect((await chat({ model: "no/such", prompt: "x", output_file: "r.md" })).error).toBe(true);
    expect(existsSync(join(root, "r.md"))).toBe(false);
    await m.close();
    await make({ [E("FILE_ROOTS")]: "off" });
    expect((await chat({ prompt: "x", output_file: "r.md" })).text).toMatch(/turned off/);
  });
});

describe("oz_chat conversations", () => {
  it("sends the history and the system message again, and keeps the last model", async () => {
    await make();
    const id = idOf((await chat({ prompt: "one", system: "be brief" })).text);
    const r = await chat({ model: undefined, prompt: "two", conversation_id: id });
    expect(idOf(r.text)).toBe(id);
    expect(sent()[1]).toMatchObject({
      model: "mock/normal",
      messages: [{ role: "system", content: "be brief" }, { role: "user", content: "one" }, { role: "assistant", content: "pong" }, { role: "user", content: "two" }],
    });
    await chat({ model: "mock/reasoning", prompt: "three", system: "new", conversation_id: id });
    expect(sent()[2].model).toBe("mock/reasoning");
    expect(sent()[2].messages[0].content).toBe("new");
    expect(sent()[2].messages).toHaveLength(6);
  });
  it("end clears it, at once or after the answer", async () => {
    await make();
    const id = idOf((await chat({ prompt: "one" })).text);
    expect((await chat({ conversation_id: id, end: true })).text).toMatch(/ended/);
    expect(sent()).toHaveLength(1);
    expect((await chat({ conversation_id: id, prompt: "x" })).text).toMatch(/No such conversation/);
    expect((await chat({ prompt: "x", end: true })).text).not.toMatch(/conversation_id/);
  });
  it("an idle conversation is gone; nothing is sent", async () => {
    await make();
    const id = idOf((await chat({ prompt: "one" })).text);
    clock += 31 * 60_000;
    expect((await chat({ conversation_id: id, prompt: "x" })).error).toBe(true);
    expect(sent()).toHaveLength(1);
  });
  it("a failed turn leaves the history as it was, and the conversation usable", async () => {
    await make();
    const id = idOf((await chat({ prompt: "one" })).text);
    expect((await chat({ model: "mock/error", prompt: "bad", conversation_id: id })).error).toBe(true);
    await chat({ prompt: "two", conversation_id: id });
    expect(sent().at(-1).messages.map((x: { content: string }) => x.content)).toEqual(["one", "pong", "two"]);
  });
  it("keeps the id when the reply is cut, and refuses messages or no prompt with an id", async () => {
    await make({ [E("MAX_RESULT_BYTES")]: "1024" }, { models: { "mock/normal": { kind: "normal", reply: "z".repeat(5000) } } });
    const id = idOf((await chat({ prompt: "one" })).text);
    expect((await chat({ conversation_id: id, messages: [{ role: "user", content: "x" }] })).text).toMatch(/Pass prompt, not messages/);
    expect((await chat({ conversation_id: id })).text).toMatch(/Give a prompt/);
  });
});
