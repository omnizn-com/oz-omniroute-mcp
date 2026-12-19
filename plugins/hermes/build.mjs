import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { writePortable } from "../agent-plugin/layout.mjs";
import { BRAND, copyLegal, copyWithBrand, writeBrandModule } from "../brand.mjs";
import { buildBlock, PROVIDER_SNIPPET } from "./install-hermes.mjs";

// Output: <slug>/ (portable Agent Plugins package), config.yaml.snippet, provider.yaml.snippet,
// install-hermes.mjs and its brand.mjs.
export default async function build(ctx) {
  const { outDir, version } = ctx;
  writePortable({ ...ctx, outDir: join(outDir, BRAND.slug) });
  writeFileSync(join(outDir, "config.yaml.snippet"), buildBlock(`<ABSOLUTE-PATH>/${BRAND.bundleFile}`, { created: true }).join("\n") + "\n");
  writeFileSync(join(outDir, "provider.yaml.snippet"), PROVIDER_SNIPPET);
  copyWithBrand(join(import.meta.dirname, "install-hermes.mjs"), join(outDir, "install-hermes.mjs"));
  writeBrandModule(outDir);
  copyLegal(outDir);
  writeFileSync(
    join(outDir, "README.md"),
    `# ${BRAND.displayName} for Hermes (v${version})

Made by ${BRAND.authorString}.

Open a terminal in this folder, then:

1. \`node install-hermes.mjs --dry-run\` shows what would change.
2. \`node install-hermes.mjs\` installs the bridge and the skill.
3. Run the \`setup\` command it prints, to save the server address and keys.

Manual route: copy ${BRAND.slug}/ to ~/.hermes/plugins/${BRAND.slug}. Do not use both routes.
Optional: provider.yaml.snippet uses the server as Hermes' model provider.

Guide: ${BRAND.docsUrl}/install/hermes.md
License: MIT (LICENSE). Third-party notices: THIRD-PARTY-NOTICES.md.
`,
  );
}
