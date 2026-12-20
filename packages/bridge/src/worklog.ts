/**
 * Work logs: one Markdown file per task in .oz-work/ under the first allowed folder, so the
 * decisions and results of a subagent outlive its session. Local only; never sent to the server.
 */
import { closeSync, constants, existsSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, writeSync } from "node:fs";
import { join } from "node:path";
import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { FileAccess, FileRuleError, WORK_DIR, ignoreWorkDir } from "./files.js";
import { stripKeys } from "./keyscan.js";
import { WORKLOG_TOOL_NAME } from "./tool-names.js";

export const MAX_ENTRY_BYTES = 64 * 1024;
export const MAX_LOG_BYTES = 1_048_576;

export const WORKLOG_TOOL: Tool = {
  name: WORKLOG_TOOL_NAME,
  description:
    `Keep a work log for a task in ${WORK_DIR}/ in the project folder, so decisions and results are not lost when a session or subagent ends. ` +
    "append adds Markdown to a log (task starts today's log for that task; file continues an existing one), read returns one, list names them all. " +
    "Write: requirements, models and effort per step, decisions and why, sources, open points, and before you finish the result itself or the path of the file that holds it. Never write keys, customer data or personal data; key-like text is removed. " +
    "Local files only; nothing is sent to the server.",
  inputSchema: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["append", "read", "list"] },
      task: { type: "string", description: "Short task name, for append. The file becomes <date>-<task>.md." },
      file: { type: "string", description: "Log file name, as returned by append or list." },
      text: { type: "string", description: "Markdown to add, for append." },
    },
    required: ["action"],
  },
  annotations: { title: "Work log", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
};

const Args = z.object({ action: z.enum(["append", "read", "list"]), task: z.string().optional(), file: z.string().optional(), text: z.string().optional() });
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.md$/;
const DEVICE = /^(con|prn|aux|nul|com\d|lpt\d)\./i;

export function taskSlug(task: string): string {
  return task
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
}

const localDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** The work folder, checked to be a real folder and not a link. */
function workFolder(root: string, create: boolean): string | undefined {
  const dir = join(root, WORK_DIR);
  if (!existsSync(dir)) {
    if (!create) return undefined;
    mkdirSync(dir);
  }
  const st = lstatSync(dir);
  if (st.isSymbolicLink() || !st.isDirectory()) throw new FileRuleError(`${WORK_DIR} is not a regular folder, so logs are not read or written there.`);
  return dir;
}

function checkedName(file: string): string {
  const name = file.trim().replace(/^\.oz-work[\\/]/, "");
  if (!FILE_NAME.test(name) || DEVICE.test(name)) throw new FileRuleError(`"${file}" is not a log name. Use a name from the list action; logs are .md files directly in ${WORK_DIR}/.`);
  return name;
}

export function callWorklog(files: FileAccess, raw: Record<string, unknown> | undefined, now: Date = new Date()): CallToolResult {
  const say = (t: string, isError = false): CallToolResult => ({ content: [{ type: "text", text: t }], ...(isError ? { isError: true } : {}) });
  const parsed = Args.safeParse(raw ?? {});
  if (!parsed.success) return say(`Invalid arguments: ${parsed.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ")}`, true);
  const a = parsed.data;
  try {
    const root = files.roots()[0];
    if (a.action === "list") {
      const dir = workFolder(root, false);
      const names = dir ? readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && FILE_NAME.test(e.name)).map((e) => e.name).sort() : [];
      return say(names.length ? `${names.length} work log(s) in ${join(root, WORK_DIR)}:\n${names.map((n) => `- ${n}`).join("\n")}` : `No work logs in ${join(root, WORK_DIR)}.`);
    }
    if (a.action === "read") {
      if (!a.file) return say("Give file: the log's name, from the list action.", true);
      const name = checkedName(a.file);
      const dir = workFolder(root, false);
      const st = dir ? lstatSync(join(dir, name), { throwIfNoEntry: false }) : undefined;
      if (!dir || !st?.isFile()) return say(`No work log "${name}".`, true);
      if (st.size > MAX_LOG_BYTES) return say(`"${name}" is over ${MAX_LOG_BYTES / 1024} KB; open it in an editor.`, true);
      return say(readFileSync(join(dir, name), "utf8"));
    }
    if (!a.text?.trim()) return say("Give text: the Markdown to add.", true);
    if (Buffer.byteLength(a.text, "utf8") > MAX_ENTRY_BYTES) return say(`The entry is over ${MAX_ENTRY_BYTES / 1024} KB. Save long results with the chat tool's output_file and log the path.`, true);
    const slug = taskSlug(a.task ?? "");
    if (!a.file && !slug) return say("Give task (a short name) to start a log, or file to continue one.", true);
    // A key in the task name would end up in the file name.
    if (a.task && stripKeys(a.task).removed) return say("The task name looks like it holds a key. Use a plain name.", true);
    const name = a.file ? checkedName(a.file) : `${localDate(now)}-${slug}.md`;
    const dir = workFolder(root, !a.file);
    const path = dir ? join(dir, name) : undefined;
    const st = path ? lstatSync(path, { throwIfNoEntry: false }) : undefined;
    if (!path || (a.file && !st)) return say(`No work log "${name}". Pass task to start one.`, true);
    if (st && !st.isFile()) throw new FileRuleError(`"${name}" is not a regular file.`);
    const note = ignoreWorkDir(root);
    const { text, removed } = stripKeys(a.text);
    const entry = `${st ? "\n" : `# ${a.task!.replace(/[\r\n]+/g, " ").trim()}\n\n`}${text.trimEnd()}\n`;
    // O_NOFOLLOW where the system has it; the link check above covers Windows.
    const fd = openSync(path, constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | (constants.O_NOFOLLOW ?? 0), 0o600);
    try {
      if (fstatSync(fd).size + Buffer.byteLength(entry, "utf8") > MAX_LOG_BYTES) return say(`"${name}" would go over ${MAX_LOG_BYTES / 1024} KB. Start a new log with another task name.`, true);
      writeSync(fd, entry);
    } finally {
      closeSync(fd);
    }
    return say(`${st ? "Added to" : "Started"} ${path}.${removed ? ` Removed ${removed} key-like string(s) before writing.` : ""}${note ? ` ${note}` : ""}`);
  } catch (e) {
    return say(e instanceof FileRuleError ? e.message : `Work log failed: ${(e as Error).message}`, true);
  }
}
