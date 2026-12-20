# Cohere

Generated from the skill's `references/limits.json` and `references/privacy.json` by `node scripts/gen-skill-tables.mjs`. Do not edit by hand: change the JSON and run the script.

Route ids in OmniRoute and in the JSON: `cohere`. Profile id for `oz_profile_set`: `cohere`.

Oldest check on this page: 2026-12-19. A fact checked more than 45 days ago may be out of date: open its Verify link before relying on it. Live data from the server (`omniroute_check_quota`) beats this page.

## Plans and limits

| Plan | Route | Models | RPM | RPD | TPM | TPH | TPD | Other limits | Key | Card | Trains? | Status | Checked | Verify at |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| free: Trial key | cohere | `command-*` | 20 |  |  |  |  | 1,000 calls/month | yes | no | depends | VERIFIED | 2026-12-19 | [docs.cohere.com](https://docs.cohere.com/docs/rate-limits) |
| paid: Production key (card on file) | cohere | `command-a, command-r+, command-r, command-r7b` | 500 |  |  |  |  |  | yes | yes | depends | VERIFIED | 2026-12-19 | [docs.cohere.com](https://docs.cohere.com/docs/rate-limits) |

## Privacy

| Plan | Routes | Trains on prompts? | What the source says | Status | Page date | Checked | Verify at |
|---|---|---|---|---|---|---|---|
| free | Trial key | depends | Data usage policy: you can opt out of prompts and generations being used to train Cohere models under Settings > Data Controls. Trial keys fall under the Terms of Use and Privacy Policy. | VERIFIED | none shown | 2026-12-19 | [cohere.com](https://cohere.com/data-usage-policy) |
| paid | Production keys (card on file) | depends | Enterprise Data Commitments cover paying customers: logged prompts and generations deleted after 30 days; training opt-out under Data Controls; zero data retention for enterprise customers on request. | VERIFIED | none shown | 2026-12-19 | [cohere.com](https://cohere.com/data-usage-policy) |

## Notes

### cohere: command-* (free)

- Privacy: Data usage policy: prompts and generations may be used to train Cohere models unless you switch it off under Settings > Data Controls. Trial keys fall under the Terms of Use and Privacy Policy, not the Enterprise Data Commitments.
- trial key: 1,000 API calls/month total
- chat 20 req/min; embed 2,000 inputs/min; rerank 10/min

### cohere: command-a, command-r+, command-r, command-r7b (paid)

- Privacy: Enterprise Data Commitments cover paying SaaS customers; logged prompts and generations deleted after 30 days; training opt-out under Data Controls.
- newer Command A variants (Reasoning, Vision, Translate, A+): contact sales
- embed 2,000 inputs/min, rerank 1,000/min

## Sources

- <https://cohere.com/data-usage-policy> (accessed 2026-12-19)
- <https://docs.cohere.com/docs/rate-limits> (accessed 2026-12-19)
