# Alibaba Cloud Model Studio (Qwen)

Generated from the skill's `references/limits.json` and `references/privacy.json` by `node scripts/gen-skill-tables.mjs`. Do not edit by hand: change the JSON and run the script.

Route ids in OmniRoute and in the JSON: `alibaba`. Profile id for `oz_profile_set`: `alibaba`.

Oldest check on this page: 2026-12-19. A fact checked more than 45 days ago may be out of date: open its Verify link before relying on it. Live data from the server (`omniroute_check_quota`) beats this page.

## Plans and limits

| Plan | Route | Models | RPM | RPD | TPM | TPH | TPD | Other limits | Key | Card | Trains? | Status | Checked | Verify at |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| free: Model Studio new-user quota (Singapore region) | alibaba | `Qwen and other Model Studio models in Singapore` |  |  |  |  |  | ~1M tokens per model, 90 days, one-time | yes | no | unknown | VERIFIED | 2026-12-19 | [www.alibabacloud.com](https://www.alibabacloud.com/help/en/model-studio/new-free-quota) |

## Privacy

| Plan | Routes | Trains on prompts? | What the source says | Status | Page date | Checked | Verify at |
|---|---|---|---|---|---|---|---|
| free | Model Studio new-user quota | unknown | The free-quota page does not address data use. | VERIFIED (not stated) | none shown | 2026-12-19 | [www.alibabacloud.com](https://www.alibabacloud.com/help/en/model-studio/new-free-quota) |

## Notes

### alibaba: Qwen and other Model Studio models in Singapore (free)

- Privacy: The quota page does not address data use.
- typically 1,000,000 tokens per model, 90 days, one time; not renewed
- turn on 'Free Quota Only' or calls continue at pay-as-you-go prices; with it on, an exhausted quota returns HTTP 403 AllocationQuota.FreeTierOnly
- other regions have no free quota
- Not verified: training stance

## Sources

- <https://www.alibabacloud.com/help/en/model-studio/new-free-quota> (accessed 2026-12-19)
- <https://www.alibabacloud.com/help/en/model-studio/new-free-quota.md> (accessed 2026-12-19)
