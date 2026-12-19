// OpenCode V2 plugin for the OmniRoute MCP client (names from brand.json via brand.mjs).
// API surface documented at opencode.ai/docs/build/plugins: Plugin.define({id, setup(ctx)}), ctx.mcp.transform,
// ctx.provider.transform(+reload), ctx.skill, ctx.options. Argument shapes marked "untested" below are each isolated
// in guard() so a mismatch logs one warning and never breaks OpenCode. The opencode.json snippet path does not need this plugin.
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BRAND } from "../../brand.mjs";
import { envSetting, resolveSettings } from "./derive.mjs";

const here = dirname(fileURLToPath(import.meta.url));
let define = (x) => x; // @opencode/plugin is optional at runtime: Plugin.define is an identity-style helper.
try { define = (await import("@opencode/plugin")).Plugin?.define ?? define; } catch {}

const warn = (m) => console.error(`[${BRAND.slug}] ${m}`);
async function guard(label, fn) { try { await fn(); } catch (e) { warn(`${label} skipped: ${e?.message ?? e}`); } }

function locate(name, ...candidates) {
  const p = candidates.find((c) => existsSync(c));
  if (!p) warn(`${name} not found; looked in ${candidates.join(", ")}`);
  return p;
}

export default define({
  id: BRAND.slug,
  async setup(ctx) {
    const opts = ctx.options ?? {};
    const bundle = opts.bundlePath ?? locate("bridge bundle", join(here, "server", BRAND.bundleFile), join(here, "..", "server", BRAND.bundleFile));
    const skillDir = opts.skillDir ?? locate("skill", join(here, "skills", BRAND.skillName), join(here, "..", "skills", BRAND.skillName));
    const env = process.env;

    // MCP: register the stdio bridge. Config-file/env settings are read by the bridge itself. (Untested against a real OpenCode: the "local" editor.set shape mirrors the config shape.)
    if (bundle) {
      await guard("MCP registration", () => ctx.mcp.transform((editor) => {
        editor.set(BRAND.serverKey, {
          type: "local",
          command: ["node", bundle, "serve"],
          environment: {
            [BRAND.env.BASE_URL]: opts.baseUrl ?? envSetting(env, "BASE_URL") ?? "",
            [BRAND.env.API_KEY]: envSetting(env, "API_KEY") ?? "",
            [BRAND.env.MCP_KEY]: envSetting(env, "MCP_KEY") ?? "",
            [BRAND.env.MANAGE_KEY]: envSetting(env, "MANAGE_KEY") ?? "",
            [BRAND.env.TOOL_PROFILE]: opts.toolProfile ?? envSetting(env, "TOOL_PROFILE") ?? "",
          },
        });
      }));
    }

    // Skill. (Untested against a real OpenCode: the ctx.skill.add argument shape. Fallback: copy the skill to ~/.config/opencode/skills via install-opencode.mjs.)
    if (skillDir) await guard("skill registration", () => ctx.skill.add({ name: BRAND.skillName, path: skillDir }));

    // Opt-in provider: the server's /v1 API as an OpenCode model provider. Off unless <envPrefix>REGISTER_PROVIDER=1 or options.registerProvider.
    const want = opts.registerProvider === true || envSetting(env, "REGISTER_PROVIDER") === "1";
    if (want) {
      const { proxyUrl } = resolveSettings(env);
      if (!proxyUrl) { warn(`provider registration requested but no server address is known (set ${BRAND.env.BASE_URL}).`); return; }
      const defaultModel = envSetting(env, "DEFAULT_MODEL");
      const models = (opts.models ?? (defaultModel ? [defaultModel] : [])).map((id) => ({ id, name: id }));
      await guard("provider registration", async () => {
        // Untested against a real OpenCode: the editor.add and models element shapes.
        ctx.provider.transform((editor) => editor.add({
          info: { name: BRAND.displayName, activation: { env: [BRAND.env.API_KEY] }, package: "@opencode/ai/providers/openai-compatible", settings: { baseURL: proxyUrl } },
          models,
        }));
        await ctx.provider.reload?.();
      });
    }
  },
});
