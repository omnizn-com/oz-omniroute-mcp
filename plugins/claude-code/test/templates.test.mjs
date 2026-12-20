// The subagent and slash command shipped in the Claude Code and Cowork plugins.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { BRAND } from "../../brand.mjs";
import { mcpToolName, renderTemplate } from "../build.mjs";

const files = readdirSync(new URL("../templates/", import.meta.url));
const front = (text, key) => new RegExp(`^${key}: (.+)$`, "m").exec(text.split("\n---\n")[0])?.[1];

test("both variants get their own tool names and no placeholder is left", () => {
  assert.deepEqual(files.sort(), ["gateway-task-owner.md", "selftest.md"]);
  for (const plugin of [BRAND.slug, BRAND.coworkSlug]) {
    for (const f of files) {
      const t = renderTemplate(f, plugin);
      assert.doesNotMatch(t, /\{\{|\}\}/, f);
      assert.ok(t.startsWith("---\n"), f);
      for (const m of t.matchAll(/mcp__\w[\w-]*/g)) assert.ok(m[0].startsWith(`mcp__plugin_${plugin}_${BRAND.serverKey}__`), m[0]);
    }
  }
});

test("the subagent can use the chat and work-log tools, and no shell", () => {
  const t = renderTemplate("gateway-task-owner.md", BRAND.slug);
  const tools = front(t, "tools").split(", ");
  assert.equal(front(t, "name"), "gateway-task-owner");
  assert.equal(front(t, "model"), "sonnet");
  for (const k of ["chat", "models", "profile", "worklog"]) assert.ok(tools.includes(mcpToolName(BRAND.slug, BRAND.tools[k])), k);
  assert.ok(!tools.includes("Bash"));
  assert.ok(front(t, "description").length <= 1024);
});

test("the subagent must record the result in the log", () => {
  const t = renderTemplate("gateway-task-owner.md", BRAND.slug);
  assert.match(t, /Append a `## Result` section with the full final result, or with the path of the file/);
  assert.match(t, /- \[ \] Result recorded in the log/);
});

test("the command calls the self-test tool", () => {
  const t = renderTemplate("selftest.md", BRAND.slug);
  assert.equal(front(t, "allowed-tools"), mcpToolName(BRAND.slug, BRAND.tools.selftest));
  assert.match(t, /\$ARGUMENTS/);
  assert.match(t, /word for word/);
  assert.match(t, /Do not run checks of your own/);
});
