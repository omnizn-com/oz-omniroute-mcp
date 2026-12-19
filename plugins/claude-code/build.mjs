// Builds two Claude Code-format plugins plus a local marketplace (names from brand.json):
//   <slug>        - Claude Code: prompts for settings via userConfig
//   <slug>-cowork - Cowork: no ${user_config.*} refs (Cowork ignores such servers
//                   when an option has no default and never prompts); settings come
//                   from the bridge config file (`<bridge> setup`) or env.
// Output: <outDir>/.claude-plugin/marketplace.json, <outDir>/plugins/{<slug>,<slug>-cowork}
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BRAND, copyLegal } from "../brand.mjs";
import { envFromUserConfig, userConfigEntries } from "../settings.mjs";

const serve = [`\${CLAUDE_PLUGIN_ROOT}/server/${BRAND.bundleFile}`, "serve"];
const wj = (p, o) => writeFileSync(p, JSON.stringify(o, null, 2) + "\n");

export function buildManifests(version) {
  const common = {
    version,
    author: { name: BRAND.author.name, url: BRAND.author.url },
    homepage: BRAND.homepage,
    repository: BRAND.repository,
    license: BRAND.license,
    keywords: BRAND.keywords,
  };
  return {
    [BRAND.slug]: {
      manifest: { name: BRAND.slug, displayName: BRAND.displayName, description: BRAND.shortDescription, ...common, userConfig: userConfigEntries() },
      mcp: { mcpServers: { [BRAND.serverKey]: { command: "node", args: serve, env: envFromUserConfig() } } },
      readme: `Claude Code variant. When you enable it, Claude Code asks for the settings. Guide: ${BRAND.docsUrl}/install/claude-code.md`,
    },
    [BRAND.coworkSlug]: {
      manifest: {
        name: BRAND.coworkSlug,
        displayName: `${BRAND.displayName} (Cowork)`,
        description: `${BRAND.shortDescription} Cowork does not prompt for plugin settings: configure once with \`node server/${BRAND.bundleFile} setup\`.`,
        ...common,
      },
      mcp: { mcpServers: { [BRAND.serverKey]: { command: "node", args: serve } } },
      readme: `Cowork variant. Cowork does not ask for plugin settings, so this variant has none. Settings come from the bridge config file (run \`node server/${BRAND.bundleFile} setup\` once) or from ${BRAND.envPrefix}* environment variables. Guide: ${BRAND.docsUrl}/install/claude-code.md`,
    },
  };
}

export default async function build({ bundlePath, skillDir, outDir, version }) {
  const variants = buildManifests(version);
  mkdirSync(join(outDir, ".claude-plugin"), { recursive: true });
  const entries = [];
  for (const [name, v] of Object.entries(variants)) {
    const d = join(outDir, "plugins", name);
    mkdirSync(join(d, ".claude-plugin"), { recursive: true });
    mkdirSync(join(d, "server"), { recursive: true });
    wj(join(d, ".claude-plugin/plugin.json"), v.manifest);
    wj(join(d, ".mcp.json"), v.mcp);
    cpSync(bundlePath, join(d, "server", BRAND.bundleFile));
    cpSync(skillDir, join(d, "skills", BRAND.skillName), { recursive: true });
    copyLegal(d);
    writeFileSync(
      join(d, "README.md"),
      `# ${v.manifest.displayName}\n\nMade by ${BRAND.authorString}.\n\n${BRAND.longDescription}\n\n${v.readme}\n\nTo check the set-up: \`node server/${BRAND.bundleFile} doctor\`.\n\nLicense: MIT (LICENSE). Third-party notices: THIRD-PARTY-NOTICES.md.\n`,
    );
    entries.push({ name, source: `./plugins/${name}`, description: v.manifest.description });
  }
  wj(join(outDir, ".claude-plugin/marketplace.json"), {
    name: BRAND.localMarketplace,
    description: `${BRAND.displayName} by ${BRAND.author.name}`,
    owner: { name: BRAND.author.name, url: BRAND.author.url },
    plugins: entries,
  });
  writeFileSync(
    join(outDir, "README.md"),
    `# ${BRAND.displayName} for Claude Code\n\nLocal marketplace. Run \`claude plugin marketplace add <this folder>\`, then \`claude plugin install ${BRAND.slug}@${BRAND.localMarketplace}\`.\n\nGuide: ${BRAND.docsUrl}/install/claude-code.md\n`,
  );
  copyLegal(outDir);
}
