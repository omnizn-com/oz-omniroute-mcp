// Builds every installable plugin into dist/plugins/<slug>-<name>/ (slug from brand.json).
// Each plugins/<name>/build.mjs default-exports
//   async function build({ root, bundlePath, skillDir, outDir, version }) -> void
// and must copy the bridge bundle and the skill into outDir itself.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { BRAND } from "../plugins/brand.mjs";

const root = resolve(import.meta.dirname, "..");
const only = process.argv.slice(2);
execFileSync(process.execPath, ["scripts/bundle.mjs"], { cwd: join(root, "packages/bridge"), stdio: "inherit" });
// Every plugin ships THIRD-PARTY-NOTICES.md, so regenerate it from the bundle just built.
execFileSync(process.execPath, ["scripts/gen-notices.mjs"], { cwd: root, stdio: "inherit" });
const bundlePath = join(root, "packages/bridge/bundle", BRAND.bundleFile);
const skillDir = join(root, "skills", BRAND.skillName);
const version = JSON.parse(readFileSync(join(root, "packages/bridge/package.json"), "utf8")).version;

for (const name of readdirSync(join(root, "plugins"))) {
  if (only.length && !only.includes(name)) continue;
  const script = join(root, "plugins", name, "build.mjs");
  if (!existsSync(script)) continue;
  const outDir = join(root, "dist/plugins", `${BRAND.slug}-${name}`);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const mod = await import(pathToFileURL(script).href);
  await mod.default({ root, bundlePath, skillDir, outDir, version });
  console.log(`built ${name} -> ${outDir}`);
}
