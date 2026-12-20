# NVIDIA API catalog (build.nvidia.com)

Generated from the skill's `references/limits.json` and `references/privacy.json` by `node scripts/gen-skill-tables.mjs`. Do not edit by hand: change the JSON and run the script.

Route ids in OmniRoute and in the JSON: `nvidia`. Profile id for `oz_profile_set`: `nvidia`.

Oldest check on this page: 2026-12-19. A fact checked more than 45 days ago may be out of date: open its Verify link before relying on it. Live data from the server (`omniroute_check_quota`) beats this page.

## Plans and limits

| Plan | Route | Models | RPM | RPD | TPM | TPH | TPD | Other limits | Key | Card | Trains? | Status | Checked | Verify at |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| free: API trial (build.nvidia.com) | nvidia | `*  (build.nvidia.com hosted NIM, integrate.api.nvidia.com)` | 40 |  |  |  |  | 40 RPM and 1,000 starter credits per NVIDIA developer forum threads (secondary, 2026); 10,000 requests/day per OmniRoute FREE_TIERS (secondary) | yes | no | **yes** | VERIFIED, with caveats | 2026-12-19 | [assets.ngc.nvidia.com](https://assets.ngc.nvidia.com/products/api-catalog/legal/NVIDIA%20API%20Trial%20Terms%20of%20Service.pdf) |

## Privacy

| Plan | Routes | Trains on prompts? | What the source says | Status | Page date | Checked | Verify at |
|---|---|---|---|---|---|---|---|
| free | Hosted trial endpoints (nvidia/*), also through Kilo as nvidia/*:free | **yes** | Trial Terms s3.3(iv): NVIDIA collects User Content and Generated Content "to improve NVIDIA products and services, including AI models". s1.4: testing and evaluation only, "not in production". | VERIFIED | 2025-09-19 | 2026-12-19 | [assets.ngc.nvidia.com](https://assets.ngc.nvidia.com/products/api-catalog/legal/NVIDIA%20API%20Trial%20Terms%20of%20Service.pdf) |

## Notes

### nvidia: *  (build.nvidia.com hosted NIM, integrate.api.nvidia.com) (free)

- Privacy: NVIDIA API Trial Terms s3.3(iv): NVIDIA collects User Content and Generated Content 'to improve NVIDIA products and services, including AI models'. s1.4: without a Subscription, 'internal testing and evaluation purposes, not in production'. s2.4: 30-day storage applies to some services such as fine-tuning; s3.3 logs usage for security, fraud and abuse. Re-read 2026-12-19.
- trial/eval only - not production
- ~40 RPM is user/forum-reported and in OmniRoute FREE_TIERS, not in the terms
- credit-style allowance reported by users (e.g. 1,000 credits) - unverified
- Kilo docs (re-read 2026-12-19): NVIDIA free endpoints are 'Trial use only - do not submit personal or confidential data'; use is logged for security and to improve NVIDIA products
- Recommended parameters: `{"max_tokens":4096}`
- Not verified: rpm; credits; daily cap

## Sources

- <https://assets.ngc.nvidia.com/products/api-catalog/legal/NVIDIA%20API%20Trial%20Terms%20of%20Service.pdf> (accessed 2026-12-19)
- <https://forums.developer.nvidia.com/t/is-nim-free/369368> (accessed 2026-12-19)
- <https://kilo.ai/docs/code-with-ai/agents/free-and-budget-models> (accessed 2026-12-19)
- <https://raw.githubusercontent.com/diegosouzapw/OmniRoute/main/docs/reference/FREE_TIERS.md> (accessed 2026-12-19)
