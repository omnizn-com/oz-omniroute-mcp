// OpenCode: V2 + V1 config snippets, V2 plugin package, installer, bridge, skill.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BRAND, copyLegal, copyWithBrand, withVersion, writeBrandModule } from "../brand.mjs";
import { mcpEntry, providerEntry } from "./install-lib.mjs";

export default async function build({ root, bundlePath, skillDir, outDir, version }) {
  const src = join(root, "plugins/opencode");
  mkdirSync(join(outDir, "server"), { recursive: true });
  cpSync(bundlePath, join(outDir, "server", BRAND.bundleFile));
  cpSync(skillDir, join(outDir, "skills", BRAND.skillName), { recursive: true });
  // Installer + its libs; their "../brand.mjs" imports point at a generated brand.mjs beside them.
  copyWithBrand(join(src, "install-opencode.mjs"), join(outDir, "install-opencode.mjs"));
  copyWithBrand(join(src, "install-lib.mjs"), join(outDir, "install-lib.mjs"));
  writeBrandModule(outDir);
  copyLegal(outDir);
  // V2 plugin package (directory install: "plugins": ["<abs>/plugin"]); the bridge/skill sit next to it.
  // It must work on its own when copied elsewhere, so it gets its own brand.mjs.
  const pdir = join(outDir, "plugin");
  mkdirSync(join(pdir, "server"), { recursive: true });
  for (const f of ["index.mjs", "derive.mjs", "server.js"]) copyWithBrand(join(src, "plugin", f), join(pdir, f));
  writeBrandModule(pdir);
  copyLegal(pdir);
  const pkg = JSON.parse(readFileSync(join(src, "plugin/package.json"), "utf8"));
  writeFileSync(join(pdir, "package.json"), JSON.stringify({ ...pkg, name: `opencode-${BRAND.slug}`, version, description: withVersion(version, BRAND.shortDescription), author: BRAND.authorString, homepage: BRAND.homepage, repository: BRAND.repository }, null, 2) + "\n");
  cpSync(bundlePath, join(pdir, "server", BRAND.bundleFile));
  cpSync(skillDir, join(pdir, "skills", BRAND.skillName), { recursive: true });
  // Snippets use the placeholder path; the installer writes the real one.
  const P = `<abs path>/server/${BRAND.bundleFile}`;
  const key = BRAND.serverKey;
  const v2 = { $schema: "https://opencode.ai/config.json", mcp: { servers: { [key]: mcpEntry("v2", P) } } };
  const v1 = { $schema: "https://opencode.ai/config.json", mcp: { [key]: mcpEntry("v1", P) } };
  const url = "http://HOST:20128/v1";
  const prov = { v2: { providers: { [key]: providerEntry("v2", url, ["<model-id>"]) } }, v1: { provider: { [key]: providerEntry("v1", url, ["<model-id>"]) } } };
  writeFileSync(join(outDir, "opencode.snippet.json"), JSON.stringify(v2, null, 2) + "\n");
  writeFileSync(join(outDir, "opencode.v1.snippet.json"), JSON.stringify(v1, null, 2) + "\n");
  writeFileSync(join(outDir, "opencode.provider.snippet.json"), JSON.stringify({ "//": "Optional: registers the server as an OpenCode model provider. Merge the v2 part or the v1 part, not both.", ...prov }, null, 2) + "\n");
  writeFileSync(
    join(outDir, "README.md"),
    `# ${BRAND.displayName} for OpenCode (v${version})

Made by ${BRAND.authorString}.

Open a terminal in this folder, then:

1. \`node install-opencode.mjs --dry-run\` shows what would change.
2. \`node install-opencode.mjs\` installs the bridge and the skill and adds the MCP server to \`opencode.json\`.
3. \`node ~/.config/opencode/${BRAND.slug}/${BRAND.bundleFile} setup\` saves the server address and keys.

Other ways to install: paste \`opencode.snippet.json\`, or load the \`plugin/\` folder as an OpenCode V2 plugin.

Guide: ${BRAND.docsUrl}/install/opencode.md

License: MIT (LICENSE). Third-party notices: THIRD-PARTY-NOTICES.md.
`,
  );
}
