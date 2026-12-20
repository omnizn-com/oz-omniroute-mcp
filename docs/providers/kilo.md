# Kilo

Generated from the skill's `references/limits.json` and `references/privacy.json` by `node scripts/gen-skill-tables.mjs`. Do not edit by hand: change the JSON and run the script.

Route ids in OmniRoute and in the JSON: `kilocode`. Profile id for `oz_profile_set`: `kilo`.

Oldest check on this page: 2026-12-19. A fact checked more than 45 days ago may be out of date: open its Verify link before relying on it. Live data from the server (`omniroute_check_quota`) beats this page.

## Plans and limits

| Plan | Route | Models | RPM | RPD | TPM | TPH | TPD | Other limits | Key | Card | Trains? | Status | Checked | Verify at |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| free: Free routes | kilocode | `kilo-auto/free` |  |  |  |  |  | Anonymous: 100 requests/hour per IP (Kilo authentication page, re-read 2026-12-19). OmniRoute states 200/hour per IP; conflict, use the lower figure. | no | no | **yes** | VERIFIED | 2026-12-19 | [kilo.ai](https://kilo.ai/docs/code-with-ai/agents/free-and-budget-models) |
| free: Free routes | kilocode | `*:free / nvidia/nemotron-*:free / stealth/*` |  |  |  |  |  | Per-account when signed in, per-IP when anonymous. | no | no | **yes** | VERIFIED, with caveats | 2026-12-19 | [kilo.ai](https://kilo.ai/docs/code-with-ai/agents/free-and-budget-models) |

## Privacy

| Plan | Routes | Trains on prompts? | What the source says | Status | Page date | Checked | Verify at |
|---|---|---|---|---|---|---|---|
| free | kilo-auto/free and *:free | **yes** | "Auto Free may route your requests to providers that log prompts and outputs and use them to improve their services." "Do not submit personal or confidential data when using Auto Free." | VERIFIED | none shown | 2026-12-19 | [kilo.ai](https://kilo.ai/docs/code-with-ai/agents/free-and-budget-models) |
| free | stealth/* | **yes** | Kilo's page says nothing about stealth models. OpenRouter's stealth terms say content is logged in full when a model is listed for training. Treated as may-train by inference. | UNVERIFIED (inferred) | none shown | 2026-12-19 | [openrouter.ai](https://openrouter.ai/terms/stealth) |

## Notes

### kilocode: kilo-auto/free (free)

- Privacy: Kilo docs (re-read 2026-12-19): 'Auto Free may route your requests to providers that log prompts and outputs and use them to improve their services.' 'Do not submit personal or confidential data when using Auto Free.' It may route to NVIDIA's free endpoints.
- routes to a rotating free set chosen server-side
- `kilocode/scaledown/toolcall:free` only accepts requests that include tools (Radar test)
- some listed free IDs 404 (glm-5.3:free, muse-ember) - catalog churns
- hosted promotions can end

### kilocode: *:free / nvidia/nemotron-*:free / stealth/* (free)

- Privacy: NVIDIA free endpoints via Kilo: 'Trial use only'; use logged for security and improvement. Stealth/partner models: OpenRouter stealth terms say content may be 'logged in full' for training when listed (applies to OpenRouter stealth; Kilo-stealth terms not found - INFERRED).
- free tier available without signup; account raises limits
- tool calling worked on nemotron/solar/flint/glyph in Radar tests
- Not verified: stealth/* privacy: Kilo docs say nothing about stealth models (re-read 2026-12-19); treated as may-train by inference from OpenRouter stealth terms

## Sources

- <https://kilo.ai/docs/code-with-ai/agents/free-and-budget-models> (accessed 2026-12-19)
- <https://kilo.ai/docs/gateway/authentication> (accessed 2026-12-19)
- <https://kilo.ai/docs/gateway/models-and-providers> (accessed 2026-12-19)
- <https://kilo.ai/landing/free-models> (accessed 2026-12-19)
- <https://openrouter.ai/terms/stealth> (accessed 2026-12-19)
