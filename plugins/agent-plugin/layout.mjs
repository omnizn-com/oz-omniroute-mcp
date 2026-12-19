// Shared writer for the portable "Agent Plugins 1.0" layout.
import { cpSync, copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BRAND, copyLegal } from "../brand.mjs";

export const PLUGIN_NAME = BRAND.slug;
export const DESCRIPTION = BRAND.shortDescription;

export function buildPortableManifest(version) {
  return {
    $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
    name: PLUGIN_NAME,
    version,
    description: DESCRIPTION,
    // Same {name, url} shape as Claude Code and Antigravity.
    author: { name: BRAND.author.name, url: BRAND.author.url },
    license: BRAND.license,
    homepage: BRAND.homepage,
    repository: BRAND.repository,
  };
}

export function writePortable({ outDir, bundlePath, skillDir, version }) {
  mkdirSync(join(outDir, "server"), { recursive: true });
  copyFileSync(bundlePath, join(outDir, "server", BRAND.bundleFile));
  cpSync(skillDir, join(outDir, "skills", BRAND.skillName), { recursive: true });
  writeFileSync(join(outDir, "plugin.json"), JSON.stringify(buildPortableManifest(version), null, 2) + "\n");
  // Agent Plugins 1.0 expands only ${PLUGIN_ROOT}/${PLUGIN_DATA}; no secrets or URLs here.
  // The bridge reads its settings from the environment the client passes through, or from the
  // config file written by `node server/<bundle> setup`.
  const mcp = {
    $schema: "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
    mcpServers: {
      [BRAND.serverKey]: {
        type: "stdio",
        command: "node",
        args: [`\${PLUGIN_ROOT}/server/${BRAND.bundleFile}`, "serve"],
      },
    },
  };
  writeFileSync(join(outDir, "mcp.json"), JSON.stringify(mcp, null, 2) + "\n");
  copyLegal(outDir);
  writeFileSync(
    join(outDir, "README.md"),
    `# ${BRAND.displayName} (Agent Plugins 1.0 layout)

Version ${version}. Made by ${BRAND.authorString}. Requires Node.js 20 or later.

${BRAND.longDescription}

1. Install this folder with your agent.
2. In a terminal, run \`node server/${BRAND.bundleFile} setup\` from this folder. It asks for the server address and the keys, tests them and saves a config file.
3. Restart the agent. To check the set-up, run \`node server/${BRAND.bundleFile} doctor\`.

This layout has no settings dialog, so URLs and keys are never stored in the manifest.

Help: ${BRAND.helpUrl}
License: MIT (LICENSE). Third-party notices: THIRD-PARTY-NOTICES.md.
`,
  );
}
