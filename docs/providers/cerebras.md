# Cerebras

Generated from the skill's `references/limits.json` and `references/privacy.json` by `node scripts/gen-skill-tables.mjs`. Do not edit by hand: change the JSON and run the script.

Route ids in OmniRoute and in the JSON: `cerebras`. Profile id for `oz_profile_set`: `cerebras`.

Oldest check on this page: 2026-12-19. A fact checked more than 45 days ago may be out of date: open its Verify link before relying on it. Live data from the server (`omniroute_check_quota`) beats this page.

## Plans and limits

| Plan | Route | Models | RPM | RPD | TPM | TPH | TPD | Other limits | Key | Card | Trains? | Status | Checked | Verify at |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| free: Free Trial ($5 credit, card required) | cerebras | `gpt-oss-120b` | 5 |  | 90,000 | 1,000,000 | 1,000,000 |  | yes | yes | unknown | VERIFIED | 2026-12-19 | [inference-docs.cerebras.ai](https://inference-docs.cerebras.ai/support/rate-limits) |
| free: Free Trial ($5 credit, card required) | cerebras | `inkling-2-small` | 15 |  | 150,000 | 1,000,000 | 1,000,000 |  | yes | yes | unknown | VERIFIED | 2026-12-19 | [inference-docs.cerebras.ai](https://inference-docs.cerebras.ai/support/rate-limits) |
| free: Free Trial ($5 credit, card required) | cerebras | `qwen-3.8-27b` | 300 |  | 750,000 |  |  |  | yes | yes | unknown | VERIFIED | 2026-12-19 | [inference-docs.cerebras.ai](https://inference-docs.cerebras.ai/support/rate-limits) |
| paid: Developer (pay as you go) | cerebras | `gpt-oss-120b` | 1,000 |  | 1,500,000 |  |  |  | yes | yes | unknown | VERIFIED | 2026-12-19 | [inference-docs.cerebras.ai](https://inference-docs.cerebras.ai/support/rate-limits) |
| paid: Developer (pay as you go) | cerebras | `inkling-2-small` | 750 |  | 750,000 |  |  |  | yes | yes | unknown | VERIFIED | 2026-12-19 | [inference-docs.cerebras.ai](https://inference-docs.cerebras.ai/support/rate-limits) |
| paid: Developer (pay as you go) | cerebras | `qwen-3.8-27b` | 300 |  | 750,000 |  |  |  | yes | yes | unknown | VERIFIED | 2026-12-19 | [inference-docs.cerebras.ai](https://inference-docs.cerebras.ai/support/rate-limits) |

## Privacy

| Plan | Routes | Trains on prompts? | What the source says | Status | Page date | Checked | Verify at |
|---|---|---|---|---|---|---|---|
| free | Trial credit | unknown | "We do not retain inputs and outputs." Training is not stated. | VERIFIED (training not stated) | none shown | 2026-12-19 | [www.cerebras.ai](https://www.cerebras.ai/privacy-policy) |

## Notes

### cerebras: gpt-oss-120b (free)

- Privacy: Cerebras privacy policy: 'We do not retain inputs and outputs' for inference services; training use not stated.
- Free Trial = $5 credit, expires after 30 days; no permanent free tier
- uncached TPM 30K, total TPM 90K
- needs payment method (OmniRoute/Radar; secondary)

### cerebras: inkling-2-small (free)

- Privacy: As above.
- uncached TPM 30K; 2 images/request; 10 MiB payload

### cerebras: qwen-3.8-27b (free)

- Privacy: As above.
- uncached TPM 150K; total TPM temporarily raised 450K->750K; no hourly/daily caps

### cerebras: gpt-oss-120b (paid)

- Privacy: As the free trial: 'We do not retain inputs and outputs'; training not stated.
- uncached TPM 500K
- no hourly or daily caps on Developer

### cerebras: inkling-2-small (paid)

- Privacy: As the free trial: 'We do not retain inputs and outputs'; training not stated.
- uncached TPM 150K
- no hourly or daily caps on Developer

### cerebras: qwen-3.8-27b (paid)

- Privacy: As the free trial: 'We do not retain inputs and outputs'; training not stated.
- uncached TPM 150K
- no hourly or daily caps on Developer

## Sources

- <https://inference-docs.cerebras.ai/support/rate-limits> (accessed 2026-12-19)
- <https://www.cerebras.ai/privacy-policy> (accessed 2026-12-19)
