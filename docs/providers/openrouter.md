# OpenRouter

Generated from the skill's `references/limits.json` and `references/privacy.json` by `node scripts/gen-skill-tables.mjs`. Do not edit by hand: change the JSON and run the script.

Route ids in OmniRoute and in the JSON: `openrouter`. Profile id for `oz_profile_set`: `openrouter`.

Oldest check on this page: 2026-12-19. A fact checked more than 45 days ago may be out of date: open its Verify link before relying on it. Live data from the server (`omniroute_check_quota`) beats this page.

## Plans and limits

| Plan | Route | Models | RPM | RPD | TPM | TPH | TPD | Other limits | Key | Card | Trains? | Status | Checked | Verify at |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| free: Free models, under $10 lifetime credits | openrouter | `*:free` | 20 | 50 |  |  |  | Paid tier >=$10 lifetime: 1000 req/day | yes | no | unknown | VERIFIED | 2026-12-19 | [openrouter.ai](https://openrouter.ai/docs/api-reference/limits) |
| paid: Free models with at least $10 lifetime credits | openrouter | `*:free` | 20 | 1,000 |  |  |  | 1,000 requests/day on :free models | yes | no | unknown | VERIFIED | 2026-12-19 | [openrouter.ai](https://openrouter.ai/docs/api-reference/limits) |

## Privacy

| Plan | Routes | Trains on prompts? | What the source says | Status | Page date | Checked | Verify at |
|---|---|---|---|---|---|---|---|
| free | :free models | depends | Separate training settings for paid and free models; with training opted out, OpenRouter does not route to providers that train. Per-model status of each :free upstream was not checked. | VERIFIED (account level); per model UNVERIFIED | none shown | 2026-12-19 | [openrouter.ai](https://openrouter.ai/docs/guides/privacy/logging) |
| free | Stealth models | **yes** | Content is logged in full and retained by the stealth provider when the model is listed for training. | VERIFIED | none shown | 2026-12-19 | [openrouter.ai](https://openrouter.ai/terms/stealth) |

## Notes

### openrouter: *:free (free)

- Privacy: Each upstream provider sets own retention; account privacy settings control routing to providers that may train; if opted out OpenRouter 'will not route to providers that train'. Stealth models: content may be 'logged in full' for training.
- 50 req/day below $10 lifetime credits, 1,000/day at >=$10 (>=9 accepted)
- negative balance can give 402 even for free models
- 429 includes X-RateLimit-* headers; GET /api/v1/key shows free_model_daily_requests
- free model set churns; some free models moved paid-only

### openrouter: *:free (paid)

- Privacy: Same account-level training setting as free use; separate settings exist for paid and free models.
- a negative credit balance can block free models too
- paid (non-free) models follow each provider's own limits

## Sources

- <https://openrouter.ai/blog/announcements/updates-to-our-free-tier-sustaining-accessible-ai-for-everyone/> (accessed 2026-12-19)
- <https://openrouter.ai/docs/api-reference/limits> (accessed 2026-12-19)
- <https://openrouter.ai/docs/guides/privacy/data-collection> (accessed 2026-12-19)
- <https://openrouter.ai/docs/guides/privacy/logging> (accessed 2026-12-19)
- <https://openrouter.ai/terms/stealth> (accessed 2026-12-19)
