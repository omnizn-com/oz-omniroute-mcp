# Hugging Face Inference Providers

Generated from the skill's `references/limits.json` and `references/privacy.json` by `node scripts/gen-skill-tables.mjs`. Do not edit by hand: change the JSON and run the script.

Route ids in OmniRoute and in the JSON: `huggingface`. Profile id for `oz_profile_set`: `huggingface`.

Oldest check on this page: 2026-12-19. A fact checked more than 45 days ago may be out of date: open its Verify link before relying on it. Live data from the server (`omniroute_check_quota`) beats this page.

## Plans and limits

| Plan | Route | Models | RPM | RPD | TPM | TPH | TPD | Other limits | Key | Card | Trains? | Status | Checked | Verify at |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| free: Free account | huggingface | `Inference Providers router` |  |  |  |  |  | No included credits | yes | no | unknown | VERIFIED | 2026-12-19 | [huggingface.co](https://huggingface.co/docs/inference-providers/pricing) |
| bundled: PRO subscription, or Team/Enterprise seat | huggingface | `Inference Providers router` |  |  |  |  |  | $2.00 credits/month | yes | yes | unknown | VERIFIED | 2026-12-19 | [huggingface.co](https://huggingface.co/docs/inference-providers/pricing) |

## Privacy

| Plan | Routes | Trains on prompts? | What the source says | Status | Page date | Checked | Verify at |
|---|---|---|---|---|---|---|---|
| free | Inference Providers router (all plans) | depends | "Hugging Face does not store any user data for training purposes. We do not store the request body or response." Each upstream provider's own policy applies. | VERIFIED | none shown | 2026-12-19 | [huggingface.co](https://huggingface.co/docs/inference-providers/security) |

## Notes

### huggingface: Inference Providers router (free)

- Privacy: Hugging Face: does not store request or response bodies and stores no user data for training; logs up to 30 days. Each upstream provider's own policy applies.
- free users get no monthly credits; buy credits to use the router
- the upstream provider is chosen per model; check its policy

### huggingface: Inference Providers router (bundled)

- Privacy: As the free account; upstream provider policies apply.
- $2.00 of credits per month (PRO) or per seat (Team/Enterprise), then pay as you go

## Sources

- <https://huggingface.co/docs/inference-providers/pricing> (accessed 2026-12-19)
- <https://huggingface.co/docs/inference-providers/security> (accessed 2026-12-19)
