import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { writePortable, PLUGIN_NAME } from "../agent-plugin/layout.mjs";
import { BRAND, copyLegal, copyWithBrand, nameWithVersion, writeBrandModule } from "../brand.mjs";
import { buildBlock, PROVIDER_SNIPPET } from "./install-codex.mjs";

// Output dir doubles as a local Codex marketplace root:
//   .agents/plugins/marketplace.json + plugins/<slug>/ (portable Agent Plugins layout)
// plus config.toml.snippet, provider.toml.snippet, install-codex.mjs and its brand.mjs.
export default async function build(ctx) {
  const { outDir, version } = ctx;
  writePortable({ ...ctx, outDir: join(outDir, "plugins", PLUGIN_NAME) });
  mkdirSync(join(outDir, ".agents", "plugins"), { recursive: true });
  writeFileSync(
    join(outDir, ".agents", "plugins", "marketplace.json"),
    JSON.stringify(
      {
        name: BRAND.localMarketplace,
        interface: { displayName: nameWithVersion(version) },
        plugins: [
          { name: PLUGIN_NAME, source: { source: "local", path: `./plugins/${PLUGIN_NAME}` }, policy: { installation: "AVAILABLE" }, category: "Developer Tools" },
        ],
      },
      null,
      2,
    ) + "\n",
  );
  const snippet = buildBlock(`<ABSOLUTE-PATH>/${BRAND.bundleFile}`).join("\n") + "\n";
  writeFileSync(join(outDir, "config.toml.snippet"), snippet);
  writeFileSync(join(outDir, "provider.toml.snippet"), PROVIDER_SNIPPET);
  copyWithBrand(join(import.meta.dirname, "install-codex.mjs"), join(outDir, "install-codex.mjs"));
  writeBrandModule(outDir);
  copyLegal(outDir);
  writeFileSync(
    join(outDir, "README.md"),
    `# ${BRAND.displayName} for Codex (v${version})

Made by ${BRAND.authorString}.

Open a terminal in this folder, then:

1. \`node install-codex.mjs --dry-run\` shows what would change.
2. \`node install-codex.mjs\` installs the bridge and the skill.
3. \`node ~/.codex/${BRAND.slug}/${BRAND.bundleFile} setup\` saves the server address and keys.

Manual route: paste config.toml.snippet into ~/.codex/config.toml.
Optional: provider.toml.snippet uses the server as Codex's model provider.

Guide: ${BRAND.docsUrl}/install/codex.md
License: MIT (LICENSE). Third-party notices: THIRD-PARTY-NOTICES.md.
`,
  );
}
