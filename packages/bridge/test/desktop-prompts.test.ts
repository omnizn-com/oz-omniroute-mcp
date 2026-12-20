/**
 * Claude Desktop refuses prompts/get ("attempted undeclared prompt") unless the extension's
 * manifest declares the prompt with the exact text. Skill prompts are not known at build time,
 * so the extension turns them off and keeps Desktop's text check on.
 */
import { describe, expect, it } from "vitest";
import { Bridge } from "../src/server.js";
import { loadConfig } from "../src/config.js";
import { envName } from "../src/brand.js";

interface Manifest {
  prompts?: { name: string; description?: string; text: string }[];
  prompts_generated?: boolean;
  server: { mcp_config: { env: Record<string, string> } };
}

const builder = new URL("../../../plugins/claude-desktop/build.mjs", import.meta.url).href;
const manifest = ((await import(/* @vite-ignore */ builder)) as { buildManifest(v: string): Manifest }).buildManifest("0.0.0");

describe("prompts in the Claude Desktop manifest", () => {
  it("declares the self-test with the exact text the bridge returns", async () => {
    const bridge = new Bridge(loadConfig({ env: {}, configPath: "does-not-exist.json" }));
    const own = await bridge.listPrompts();
    expect(own.length).toBeGreaterThan(0);
    for (const p of own) {
      const declared = manifest.prompts?.find((d) => d.name === p.name);
      expect(declared, `prompt ${p.name} is not declared`).toBeDefined();
      const text = (await bridge.getPrompt(p.name)).messages.map((m) => (m.content.type === "text" ? m.content.text : "")).join("\n").trim();
      expect(text).toBe(declared!.text);
    }
  });

  it("keeps Desktop's text check on and turns the skill prompts off", () => {
    expect(manifest.prompts_generated).toBeUndefined();
    expect(manifest.server.mcp_config.env[envName("SKILL_PROMPTS")]).toBe("off");
  });
});
