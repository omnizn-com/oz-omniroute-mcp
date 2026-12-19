// Antigravity (App, IDE, agy CLI) native plugin: plugin.json + mcp_config.json + skills/ + server/.
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BRAND, copyLegal } from "../brand.mjs";
import { SETTINGS } from "../settings.mjs";

// plugin.json has a closed schema: Antigravity rejects unknown keys. These are the keys it accepts (agy 1.0.3 and 1.6.1).
export const PLUGIN_JSON_KEYS = [
  "$schema", "name", "displayName", "version", "description", "logo", "suggestedPrompts",
  "skills", "disabled", "author", "homepage", "repository", "license", "keywords", "extensions",
];

// Settings in the setup dialog: the address and the three keys, in the fixed order.
export const VARIABLE_IDS = ["server_address", "api_key", "mcp_key", "manage_key"];
const SKIP_NOTE = " If the dialog will not accept an empty value, enter - (a single dash): the bridge treats it as blank.";

// Antigravity's setup dialog may require every declared variable, so only the essentials are
// variables (an optional one accepts "-" as blank). URL overrides, profile, model etc. live in the bridge config file
// (`node server/<bundle> setup`) or in the user's environment.
export function buildManifests(version) {
  const plugin = {
    name: BRAND.slug,
    displayName: BRAND.displayName,
    version,
    description: BRAND.shortDescription,
    author: { name: BRAND.author.name, url: BRAND.author.url },
    homepage: BRAND.homepage,
    repository: BRAND.repository,
    license: BRAND.license,
    keywords: BRAND.keywords,
  };
  const vars = VARIABLE_IDS.map((id) => SETTINGS.find((s) => s.id === id));
  const mcp = {
    mcpServers: {
      [BRAND.serverKey]: {
        command: "node",
        args: [`\${PLUGIN_ROOT}/server/${BRAND.bundleFile}`, "serve"],
        env: Object.fromEntries(vars.map((s) => [s.env, `\${${s.env}}`])),
        variables: vars.map((s) => ({
          name: s.env,
          title: s.title,
          description: s.title.endsWith("(optional)") ? s.description + SKIP_NOTE : s.description,
        })),
      },
    },
  };
  return { plugin, mcp };
}

export default async function build({ bundlePath, skillDir, outDir, version }) {
  const { plugin, mcp } = buildManifests(version);
  mkdirSync(join(outDir, "server"), { recursive: true });
  cpSync(bundlePath, join(outDir, "server", BRAND.bundleFile));
  cpSync(skillDir, join(outDir, "skills", BRAND.skillName), { recursive: true });
  writeFileSync(join(outDir, "plugin.json"), JSON.stringify(plugin, null, 2) + "\n");
  writeFileSync(join(outDir, "mcp_config.json"), JSON.stringify(mcp, null, 2) + "\n");
  copyLegal(outDir);
  writeFileSync(
    join(outDir, "README.md"),
    `# ${BRAND.displayName} for Antigravity (v${version})

Made by ${BRAND.authorString}.

1. \`agy plugin install "<path to this folder>"\`, or use **Plugins** in Antigravity desktop.
2. Switch the plugin on and fill in the setup dialog. Type \`-\` in an optional field to leave it unset.
3. Inside \`agy\`, type \`/mcp\` to check that \`${BRAND.serverKey}\` is connected.

Health check: \`node server/${BRAND.bundleFile} doctor\`.

Guide: ${BRAND.docsUrl}/install/antigravity.md

License: MIT (LICENSE). Third-party notices: THIRD-PARTY-NOTICES.md.
`,
  );
}
