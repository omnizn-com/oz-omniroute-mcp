# Z.AI (GLM)

Generated from the skill's `references/limits.json` and `references/privacy.json` by `node scripts/gen-skill-tables.mjs`. Do not edit by hand: change the JSON and run the script.

Route ids in OmniRoute and in the JSON: `zai`. Profile id for `oz_profile_set`: `zai`.

Oldest check on this page: 2026-12-19. A fact checked more than 45 days ago may be out of date: open its Verify link before relying on it. Live data from the server (`omniroute_check_quota`) beats this page.

## Plans and limits

| Plan | Route | Models | RPM | RPD | TPM | TPH | TPD | Other limits | Key | Card | Trains? | Status | Checked | Verify at |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| free: Free Flash models | zai | `glm-4.7-flash, glm-4.5-flash, glm-4.6v-flash` |  |  |  |  |  |  | yes | no | unknown | conflicting | 2026-12-19 | [docs.z.ai](https://docs.z.ai/guides/overview/pricing) |

## Privacy

| Plan | Routes | Trains on prompts? | What the source says | Status | Page date | Checked | Verify at |
|---|---|---|---|---|---|---|---|
| free | Free GLM Flash models | unknown | Conflict: Radar says Z.AI trains on prompts. The Z.AI DPA for API customers says customer content 'is not saved on our servers' and limits processing to providing the API. Treat as may-train. | conflicting | 2025-09-29 | 2026-12-19 | [docs.z.ai](https://docs.z.ai/legal-agreement/privacy-policy) |

## Notes

### zai: glm-4.7-flash, glm-4.5-flash, glm-4.6v-flash (free)

- Privacy: Conflict: Radar marks Z.AI as training on prompts; the Z.AI DPA for API customers says customer content 'is not saved on our servers' and limits processing to providing the API. Treat as may-train until resolved.
- listed as free price on pricing page; free concurrency limits not retrieved
- Not verified: rate limits (not published); training (conflicting sources)

## Sources

- <https://docs.z.ai/guides/overview/pricing> (accessed 2026-12-19)
- <https://docs.z.ai/legal-agreement/privacy-policy> (accessed 2026-12-19)
