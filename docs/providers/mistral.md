# Mistral AI

Generated from the skill's `references/limits.json` and `references/privacy.json` by `node scripts/gen-skill-tables.mjs`. Do not edit by hand: change the JSON and run the script.

Route ids in OmniRoute and in the JSON: `mistral`. Profile id for `oz_profile_set`: `mistral`.

Oldest check on this page: 2026-12-19. A fact checked more than 45 days ago may be out of date: open its Verify link before relying on it. Live data from the server (`omniroute_check_quota`) beats this page.

## Plans and limits

| Plan | Route | Models | RPM | RPD | TPM | TPH | TPD | Other limits | Key | Card | Trains? | Status | Checked | Verify at |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| free: Experiment (free) | mistral | `*` |  |  |  |  |  |  | yes | no | **yes** | conflicting | 2026-12-19 | [help.mistral.ai](https://help.mistral.ai/en/articles/455206-how-can-i-try-the-api-for-free-with-the-experiment-plan) |
| paid: Pay as you go (Scale), Pro or Team | mistral | `*` |  |  |  |  |  | Per-model limits in the Admin Panel | yes | yes | unknown | VERIFIED, with caveats | 2026-12-19 | [docs.mistral.ai](https://docs.mistral.ai/admin/billing-usage/usage-limits) |

## Privacy

| Plan | Routes | Trains on prompts? | What the source says | Status | Page date | Checked | Verify at |
|---|---|---|---|---|---|---|---|
| free | Free Experiment plan | **yes** | Help article: "API requests made under the Experiment plan may be used to train Mistral's models." Conflict: the docs tier page says Free mode has no API usage and free keys get HTTP 402. Treat as paid unless the key proves otherwise; if free, it trains. | conflicting | none shown | 2026-12-19 | [help.mistral.ai](https://help.mistral.ai/en/articles/455206-how-can-i-try-the-api-for-free-with-the-experiment-plan) |

## Notes

### mistral: * (free)

- Privacy: help.mistral.ai Experiment article (re-read 2026-12-19, 'Updated over a month ago'): free API with a verified phone number; 'API requests made under the Experiment plan may be used to train Mistral's models.'
- CONFLICT (both pages re-read 2026-12-19): docs.mistral.ai tier page says Free mode has 'no API usage' and free keys fail with HTTP 402 (code 2314) until pay-as-you-go; the help article still offers a free Experiment plan. OmniRoute FREE_TIERS says 2 RPM/500K TPM (secondary). Treat as paid unless the key proves otherwise; if free, it trains.

### mistral: * (paid)

- Privacy: Training stance for paid API use was not read on a Mistral page in this check.
- usage-limits page: Free mode has no API usage; requests fail with HTTP 402 (code 2314) until pay-as-you-go credits or a Pro/Team plan
- per-model rate limits shown in the Admin Panel
- Not verified: training on paid API use

## Sources

- <https://docs.mistral.ai/admin/billing-usage/usage-limits> (accessed 2026-12-19)
- <https://docs.mistral.ai/deployment/laplateforme/tier/> (accessed 2026-12-19)
- <https://help.mistral.ai/en/articles/455206-how-can-i-try-the-api-for-free-with-the-experiment-plan> (accessed 2026-12-19)
- <https://raw.githubusercontent.com/diegosouzapw/OmniRoute/main/docs/reference/FREE_TIERS.md> (accessed 2026-12-19)
