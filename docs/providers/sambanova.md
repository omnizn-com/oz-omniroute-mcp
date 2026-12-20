# SambaNova Cloud

Generated from the skill's `references/limits.json` and `references/privacy.json` by `node scripts/gen-skill-tables.mjs`. Do not edit by hand: change the JSON and run the script.

Route ids in OmniRoute and in the JSON: `sambanova`. Profile id for `oz_profile_set`: `sambanova`.

Oldest check on this page: 2026-12-18. A fact checked more than 45 days ago may be out of date: open its Verify link before relying on it. Live data from the server (`omniroute_check_quota`) beats this page.

## Plans and limits

| Plan | Route | Models | RPM | RPD | TPM | TPH | TPD | Other limits | Key | Card | Trains? | Status | Checked | Verify at |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| free: Free tier (no payment method) | sambanova | `gpt-oss-120b, gemma-4-31B-it` | 20 | 20 |  |  | 200,000 |  | yes | no | unknown | VERIFIED | 2026-12-19 | [docs.sambanova.ai](https://docs.sambanova.ai/docs/en/models/rate-limits) |
| paid: Developer (payment method linked) | sambanova | `gpt-oss-120b, gemma-4-31B-it` | 60 | 12,000 |  |  |  | 20,000,000 tokens/day across all models | yes | yes | unknown | VERIFIED | 2026-12-19 | [docs.sambanova.ai](https://docs.sambanova.ai/docs/en/models/rate-limits) |

## Privacy

| Plan | Routes | Trains on prompts? | What the source says | Status | Page date | Checked | Verify at |
|---|---|---|---|---|---|---|---|
| free | Free tier | unknown | The website privacy policy does not address API data or training. | VERIFIED (not stated) | 2023 (revision shown) | 2026-12-18 | [sambanova.ai](https://sambanova.ai/privacy-policy) |

## Notes

### sambanova: gpt-oss-120b, gemma-4-31B-it (free)

- Privacy: No statement on API data or training found in the docs or the website privacy policy.
- Free Tier applies when no payment method linked; Radar says $5 signup credit (30-day) - conflicting description
- context limits for free tier not stated

### sambanova: gpt-oss-120b, gemma-4-31B-it (paid)

- Privacy: No statement on API data or training found.
- 20M tokens per day across all models

## Sources

- <https://docs.sambanova.ai/docs/en/models/rate-limits> (accessed 2026-12-19)
- <https://sambanova.ai/privacy-policy> (accessed 2026-12-19)
