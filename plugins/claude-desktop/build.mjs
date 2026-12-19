// Builds the Claude Desktop MCPB folder (manifest_version 0.3) and packs it to
// dist/plugins/<slug>.mcpb when @anthropic-ai/mcpb is available.
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { BRAND, copyLegal } from "../brand.mjs";
import { SETTINGS, userConfigEntries } from "../settings.mjs";

const wj = (p, o) => writeFileSync(p, JSON.stringify(o, null, 2) + "\n");

export function buildManifest(version) {
  return {
    manifest_version: "0.3",
    name: BRAND.slug,
    display_name: BRAND.displayName,
    version,
    description: BRAND.shortDescription,
    long_description: BRAND.longDescriptionMcpb,
    author: { name: BRAND.author.name, url: BRAND.author.url },
    license: BRAND.license,
    homepage: BRAND.homepage,
    repository: { type: "git", url: BRAND.repository },
    support: `${BRAND.repository}/issues`,
    keywords: BRAND.keywords,
    server: {
      type: "node",
      entry_point: `server/${BRAND.bundleFile}`,
      mcp_config: {
        command: "node",
        args: [`\${__dirname}/server/${BRAND.bundleFile}`, "serve"],
        env: Object.fromEntries(SETTINGS.map((s) => [s.env, "${user_config." + s.id + "}"])),
      },
    },
    user_config: userConfigEntries(),
    compatibility: { platforms: ["darwin", "win32", "linux"], runtimes: { node: ">=20.0.0" } },
  };
}

export default async function build({ root, bundlePath, skillDir, outDir, version }) {
  mkdirSync(join(outDir, "server"), { recursive: true });
  cpSync(bundlePath, join(outDir, "server", BRAND.bundleFile));
  // MCPB has no skill concept: ship the skill as documentation inside the bundle.
  cpSync(skillDir, join(outDir, "docs", BRAND.skillName), { recursive: true });
  wj(join(outDir, "manifest.json"), buildManifest(version));
  copyLegal(outDir);
  writeFileSync(
    join(outDir, "README.md"),
    `# ${BRAND.displayName} (Claude Desktop extension)\n\nMade by ${BRAND.authorString}.\n\nTo pack: \`npx -y @anthropic-ai/mcpb pack <this folder> ${BRAND.mcpbFile}\`. To check the set-up: \`node server/${BRAND.bundleFile} doctor\`.\n\nGuide: ${BRAND.docsUrl}/install/claude-desktop.md\n\nLicense: MIT (LICENSE). Third-party notices: THIRD-PARTY-NOTICES.md.\n`,
  );
  const out = join(dirname(outDir), BRAND.mcpbFile);
  // Windows: npx is npx.cmd, which Node only runs through a shell (CVE-2024-27980 hardening); quote paths for it.
  const win = process.platform === "win32";
  const q = (a) => (win && /[\s"&^|<>]/.test(a) ? `"${a.replace(/"/g, '""')}"` : a);
  const run = (args) => execFileSync(win ? "npx.cmd" : "npx", ["-y", "@anthropic-ai/mcpb", ...args].map(q), { stdio: "inherit", cwd: root, shell: win });
  try { run(["validate", join(outDir, "manifest.json")]); run(["pack", outDir, out]); console.log("packed", out); }
  catch (e) { console.warn("mcpb pack skipped:", e.message, "\nRun: npx -y @anthropic-ai/mcpb pack", outDir, out); }
}
