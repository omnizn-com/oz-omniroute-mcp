// Antigravity (App, IDE, agy CLI) native plugin: plugin.json + mcp_config.json + skills/ + server/.
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BRAND, copyLegal, nameWithVersion, withVersion } from "../brand.mjs";
import { SETTINGS, withVersionLine } from "../settings.mjs";

// plugin.json has a closed schema: Antigravity rejects unknown keys. These are the keys it accepts (agy 1.0.3 and 1.6.1).
export const PLUGIN_JSON_KEYS = [
  "$schema", "name", "displayName", "version", "description", "logo", "suggestedPrompts",
  "skills", "disabled", "author", "homepage", "repository", "license", "keywords", "extensions",
];

// Settings in the setup dialog: the address, the three keys in their fixed order, then provider plans.
export const VARIABLE_IDS = ["server_address", "api_key", "mcp_key", "manage_key", "provider_plans"];

// Antigravity's variable format has only name, title, description and link (no required flag and
// no default; antigravity.google/docs/build-plugins, checked 2026-12-19), and its setup dialog asks
// for a value for every variable. So each optional field says in its title what to type to skip it,
// and the bridge reads "-" as blank. A separate MCP key equal to the API key also counts as reuse.
export const SKIP_TITLES = {
  mcp_key: "Separate MCP key (optional: enter - to reuse the API key)",
  manage_key: "Management key (optional: enter - to skip)",
  provider_plans: "Provider plans (optional: enter - to skip)",
};
/** First sentence of each optional field's help text; the shared "Leave blank ..." advice is dropped here. */
export const SKIP_NOTES = {
  mcp_key: "Enter - (a single dash) to reuse the API key. Pasting the API key again works too.",
  manage_key: "Enter - (a single dash) to skip.",
  provider_plans: "Enter - (a single dash) to skip, and the agent asks when it needs to know.",
};
const withoutLeaveBlank = (text) => text.replace(/\s*Leave blank[^.]*\./g, "").trim();
/** Help pages opened by the dialog's link button. */
export const VARIABLE_LINKS = {
  api_key: `${BRAND.docsUrl}/API-KEYS.md`,
  mcp_key: `${BRAND.docsUrl}/install/antigravity.md#setup-dialog`,
  manage_key: `${BRAND.docsUrl}/API-KEYS.md`,
  provider_plans: `${BRAND.docsUrl}/install/antigravity.md#setup-dialog`,
};

// URL overrides, tool profile, models etc. are not variables: they live in the bridge config file
// (`node server/<bundle> setup`) or in the user's environment.
export function buildManifests(version) {
  const plugin = {
    name: BRAND.slug,
    displayName: nameWithVersion(version),
    version,
    description: withVersion(version, BRAND.shortDescription),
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
        variables: vars.map((s) => {
          const description = withVersionLine(version, s.id, s.descriptionWithoutUrlFields ?? s.description);
          return {
            name: s.env,
            title: SKIP_TITLES[s.id] ?? s.title,
            description: SKIP_NOTES[s.id] ? `${SKIP_NOTES[s.id]} ${withoutLeaveBlank(description)}` : description,
            ...(VARIABLE_LINKS[s.id] ? { link: VARIABLE_LINKS[s.id] } : {}),
          };
        }),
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
2. Switch the plugin on and fill in the setup dialog. The dialog asks for every field: type \`-\` in an optional field to leave it unset.
3. Inside \`agy\`, type \`/mcp\` to check that \`${BRAND.serverKey}\` is connected.

Health check: \`node server/${BRAND.bundleFile} doctor\`.

Guide: ${BRAND.docsUrl}/install/antigravity.md

License: MIT (LICENSE). Third-party notices: THIRD-PARTY-NOTICES.md.
`,
  );
}
