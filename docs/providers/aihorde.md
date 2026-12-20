# AI Horde

Generated from the skill's `references/limits.json` and `references/privacy.json` by `node scripts/gen-skill-tables.mjs`. Do not edit by hand: change the JSON and run the script.

Route ids in OmniRoute and in the JSON: `aihorde`. Profile id for `oz_profile_set`: `aihorde`.

Oldest check on this page: 2026-12-18. A fact checked more than 45 days ago may be out of date: open its Verify link before relying on it. Live data from the server (`omniroute_check_quota`) beats this page.

## Plans and limits

| Plan | Route | Models | RPM | RPD | TPM | TPH | TPD | Other limits | Key | Card | Trains? | Status | Checked | Verify at |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| free | aihorde | `koboldcpp/*` |  |  |  |  |  |  | no | no | unknown | UNVERIFIED (secondary) | 2026-12-19 | [neura.market](https://neura.market/directories/md-directory/faq-md-ai-horde-faq-monrbsqr) |

## Privacy

| Plan | Routes | Trains on prompts? | What the source says | Status | Page date | Checked | Verify at |
|---|---|---|---|---|---|---|---|
| free | Volunteer workers | unknown | FAQ mirror: the horde does not store prompts, but volunteer workers could read them. The official privacy text was not read. | UNVERIFIED (secondary) | none shown | 2026-12-18 | [neura.market](https://neura.market/directories/md-directory/faq-md-ai-horde-faq-monrbsqr) |

## Notes

### aihorde: koboldcpp/* (free)

- Privacy: AI Horde FAQ (mirror copy): horde does not store prompts (held briefly in memory); workers could technically see prompts via modified software; treat as public forum.
- no RPM/RPD; shared queue ordered by kudos - waits grow when busy; 503 when no worker online
- no tool calling (per OmniRoute); small models (3B-8B)
- text not censored by horde, workers may apply own rules
- OmniRoute test: 2 of 3 models worked
- Recommended parameters: `{"max_tokens":512}`
- Not verified: FAQ is a third-party mirror; official privacy page text not retrievable

## Sources

- <https://aihorde.net/privacy> (accessed 2026-12-19)
- <https://neura.market/directories/md-directory/faq-md-ai-horde-faq-monrbsqr> (accessed 2026-12-19)
