# Contributing

Thank you for helping. Bug reports, test reports and pull requests are all welcome.

## Ways to help

- **Test on an agent.** The agents marked "not tested" in [TESTED-VERSIONS.md](docs/TESTED-VERSIONS.md) need someone to try them. Report the result with the [Tested on form](https://github.com/omnizn-com/oz-omniroute-mcp/issues/new?template=tested_on.yml).
- **Report a bug** with the [bug form](https://github.com/omnizn-com/oz-omniroute-mcp/issues/new?template=bug_report.yml). Include `doctor` output; it never prints keys.
- **Ask a question or share an idea** in [Discussions](https://github.com/omnizn-com/oz-omniroute-mcp/discussions).
- **Security problems** go through private reporting. See [SECURITY.md](SECURITY.md).

## Development setup

You need Git and Node.js 22.12 or later for development. The test runner (vitest 5) needs it. The built plugin runs on Node.js 20 or later.

```sh
git clone https://github.com/omnizn-com/oz-omniroute-mcp.git
cd oz-omniroute-mcp
npm ci
npm test
npm run build:plugins
```

`npm run build:plugins` writes every package to `dist/plugins/`. Build one platform with `node scripts/build-plugins.mjs <name>`, for example `codex`.

## Layout

| Path | Contents |
|---|---|
| `brand.json` | Every name, prefix and description. Change names here only. |
| `packages/bridge/` | The bridge program (TypeScript). Tests in `test/`. |
| `test/mock-server/` | A test server that imitates OmniRoute 3.8.55. |
| `plugins/<platform>/` | One builder per agent, plus installers and their tests. |
| `skills/oz-omniroute-guide/` | The usage skill shipped in every package. |
| `scripts/` | Build, notices, export and smoke-test scripts. |
| `docs/` | User documentation. |

## Tests

- `npm test` runs the bridge tests (vitest), the mock server tests and the plugin and script tests (`node --test`).
- `npm run typecheck -w oz-omniroute-mcp` checks types in source and tests.
- `node scripts/live-smoke.mjs <bundle>` runs read-only calls against a real server. Set `OZ_BASE_URL` and `OZ_API_KEY` first. It spends a little model quota on one chat call.

Add a test for every bug fix and every new behaviour. Never put a real key, server address or personal path in a test. Use values like `192.168.1.10` and `gateway.example.com`.

## Style

- TypeScript and modern JavaScript modules. Keep functions small and named for what they do.
- Comments explain why, and must make sense without other documents.
- User-facing text: short sentences, exact steps, no filler. Error messages say what to do next.
- Names and prefixes come from `brand.json` through `packages/bridge/src/brand.ts` or `plugins/brand.mjs`. Do not hard-code them.

## Updating provider facts

Provider limits and data terms live in `skills/oz-omniroute-guide/references/limits.json` and `privacy.json`. Each row has `checked` (the date you read the provider's page), `verify_at` (the page), `page_date` (the page's own "last updated" date, or "none shown") and `status`.

1. Open the row's `verify_at` link and compare. Mark anything you could not confirm as unverified; do not state it as fact.
2. Update the row and set `checked` to today.
3. Run `node scripts/gen-skill-tables.mjs` to rewrite the tables in `limits.md` and `privacy.md`. Never edit those tables by hand; a test fails when they differ from the JSON.
4. `node scripts/check-freshness.mjs` lists rows not checked in the last 45 days. CI runs it as a warning.

Keep numbers out of `SKILL.md`. A test checks this.

## Adding a platform

1. Create `plugins/<name>/build.mjs`. It default-exports `async function build({ root, bundlePath, skillDir, outDir, version })`, copies the bundle and the skill into `outDir`, and calls `copyLegal(outDir)` from `plugins/brand.mjs`.
2. Use `SETTINGS` from `plugins/settings.mjs` for any settings dialog, so the wording matches the other platforms.
3. Add tests in `plugins/<name>/test/`.
4. Add an install guide in `docs/install/<name>.md` and a row in `docs/install/README.md` and `docs/TESTED-VERSIONS.md`.

## Pull requests

- Keep each pull request to one change.
- Run `npm test` and `npm run build:plugins` before you push.
- Update the docs and `CHANGELOG.md` when behaviour changes.
- Run `npm run export:public -- <empty folder outside the repo>` to check for private details. It copies the public files there and fails if it finds a key-like string or a personal path. Keys and personal paths must never be committed.

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE).
