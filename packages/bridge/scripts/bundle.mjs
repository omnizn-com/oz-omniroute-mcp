// Builds a single-file bridge (bundle/<bridgeName>.mjs, name from the repo's brand.json) that
// plugins ship, so installs need only Node 20+, no npm install.
import { build } from "esbuild";
import { readFileSync, rmSync, readdirSync, writeFileSync } from "node:fs";
const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const brandText = readFileSync(new URL("../../../brand.json", import.meta.url), "utf8");
const brand = JSON.parse(brandText);
const outDir = new URL("../bundle/", import.meta.url);
// Old bundles under other names (e.g. after a rename in brand.json) must not ship by mistake.
try {
  for (const f of readdirSync(outDir)) if (!f.startsWith(`${brand.bridgeName}.mjs`)) rmSync(new URL(f, outDir));
} catch {
  /* no bundle dir yet */
}
const result = await build({
  entryPoints: ["src/cli.ts"],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  outfile: `bundle/${brand.bridgeName}.mjs`,
  minify: true,
  // License comments stay at the end of the bundle; THIRD-PARTY-NOTICES.md (scripts/gen-notices.mjs)
  // carries the full license text of every bundled package.
  legalComments: "eof",
  metafile: true,
  banner: { js: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" },
  define: { __BRIDGE_VERSION__: JSON.stringify(version), __BRAND_JSON__: JSON.stringify(JSON.stringify(brand)) },
  logLevel: "warning",
});
// The list of bundled source files, read by scripts/gen-notices.mjs to find the bundled packages.
writeFileSync(new URL(`${brand.bridgeName}.meta.json`, outDir), JSON.stringify({ inputs: Object.keys(result.metafile.inputs).sort() }, null, 2) + "\n");
