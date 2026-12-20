# Google Gemini

Generated from the skill's `references/limits.json` and `references/privacy.json` by `node scripts/gen-skill-tables.mjs`. Do not edit by hand: change the JSON and run the script.

Route ids in OmniRoute and in the JSON: `gemini`, `agy`, `gemini-cli`. Profile id for `oz_profile_set`: `google`.

Oldest check on this page: 2026-12-19. A fact checked more than 45 days ago may be out of date: open its Verify link before relying on it. Live data from the server (`omniroute_check_quota`) beats this page.

## Plans and limits

| Plan | Route | Models | RPM | RPD | TPM | TPH | TPD | Other limits | Key | Card | Trains? | Status | Checked | Verify at |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| free: Gemini API free tier (AI Studio key, no billing) | gemini | `gemini-3.5-flash / 3.1-flash-lite / 3-flash-preview / 2.5-flash / 2.5-flash-lite / 2.5-pro / gemma-4` |  |  |  |  |  | Free per-model numbers are shown only in AI Studio. Tiers: Free (active project or trial), Tier 1 (billing linked), Tier 2 ($100 paid + 3 days), Tier 3 ($1,000 paid + 30 days). Gemini 3.1 Pro Preview and image/video models have no free tier. | yes | no | **yes** | VERIFIED, with caveats | 2026-12-19 | [ai.google.dev](https://ai.google.dev/gemini-api/docs/rate-limits) |
| paid: Gemini API paid tiers (Tier 1 to 3, billing linked) | gemini | `all Gemini API models, including those with no free tier` |  |  |  |  |  | Per-model limits per tier, shown in AI Studio | yes | yes | no | VERIFIED | 2026-12-19 | [ai.google.dev](https://ai.google.dev/gemini-api/docs/pricing) |
| free: Antigravity Free and Google AI Plus | agy | `antigravity (Gemini Helium and Gemini Hydrogen on Free and Google AI Plus)` |  |  |  |  |  | Weekly quota, size not quantified | no | no | unknown | VERIFIED, with caveats | 2026-12-19 | [antigravity.google](https://antigravity.google/docs/plans.md) |
| bundled: Google AI Pro or Ultra (consumer subscription, used through Antigravity) | agy | `Gemini Neon, Carbon, Helium, Hydrogen and paid-tier partner models (Pro); full frontier set (Ultra)` |  |  |  |  |  | 5-hour refresh plus a weekly cap; sizes not published | no | yes | unknown | VERIFIED, with caveats | 2026-12-19 | [antigravity.google](https://antigravity.google/docs/plans.md) |
| paid: Gemini Code Assist Standard or Enterprise | gemini-cli | `Gemini models chosen by Gemini CLI or agent mode` |  | 1,500 |  |  |  | Enterprise: 2,000 requests/user/day | no | yes | unknown | VERIFIED, with caveats | 2026-12-19 | [docs.cloud.google.com](https://docs.cloud.google.com/gemini/docs/quotas) |

## Privacy

| Plan | Routes | Trains on prompts? | What the source says | Status | Page date | Checked | Verify at |
|---|---|---|---|---|---|---|---|
| free | Gemini API free tier (AI Studio keys without billing) | **yes** | Unpaid content is used to provide, improve and develop Google products; "human reviewers may read, annotate, and process your API input and output"; "Do not submit sensitive, confidential, or personal information to the Unpaid Services." Users in the EEA, Switzerland and the UK get the paid data terms. | VERIFIED | 2026-04-28 | 2026-12-19 | [ai.google.dev](https://ai.google.dev/gemini-api/terms) |
| paid | Gemini API keys on a billed project (Tier 1 to 3) | no | Pricing page: 'Used to improve our products: No' for the paid tier; Gemini API Terms, Paid Services. | VERIFIED | none shown | 2026-12-19 | [ai.google.dev](https://ai.google.dev/gemini-api/docs/pricing) |
| free | Antigravity Free and Google AI Plus | unknown | FAQ: opt out of data collection in Settings; credentials must not be used inside third-party software or as a raw model proxy; no sharing or pooling; violations may suspend Antigravity access. Training on personal plans is not stated. | VERIFIED (training not stated) | none shown | 2026-12-19 | [antigravity.google](https://antigravity.google/docs/faq) |
| bundled | Google AI Pro and Ultra through Antigravity | unknown | FAQ: Team plans do not use company data to train by default; personal Pro and Ultra plans are not covered by that statement. Data collection can be switched off in Settings. | VERIFIED (training not stated) | none shown | 2026-12-19 | [antigravity.google](https://antigravity.google/docs/faq) |
| paid | Gemini Code Assist Standard and Enterprise | unknown | Governed by the Google Cloud Platform terms and the Google Cloud Privacy Notice (geminicli.com terms page). The Google Cloud text itself was not read in this check. | UNVERIFIED | 2026-04-10 | 2026-12-19 | [geminicli.com](https://geminicli.com/docs/resources/tos-privacy/) |

## Notes

### gemini: gemini-3.5-flash / 3.1-flash-lite / 3-flash-preview / 2.5-flash / 2.5-flash-lite / 2.5-pro / gemma-4 (free)

- Privacy: Gemini API Terms: Unpaid Services content used to 'provide, improve, and develop' Google products; human reviewers may read it; 'Do not submit sensitive' data. Pricing page: free tier 'Used to improve our products: Yes'. EEA/CH/UK: paid-service data terms apply even free.
- free RPM/RPD/TPM no longer on rate-limits page - read live values in AI Studio; limits per project, RPD resets midnight Pacific
- reasoning_effort via OpenAI-compat: minimal/low=1024, medium=8192, high=24576 budget on 2.5; 'none' disables thinking only on 2.5; Gemini 2.5 Pro and 3.x cannot disable thinking
- reasoning_effort and thinking_level/budget are mutually exclusive
- thinking_level per model: 3.5-flash-lite default minimal; 3-flash-preview default high; 3.1-pro-preview default high, low/medium/high only
- max_output_tokens includes thought tokens - low caps can truncate/empty answers
- thought signatures must round-trip in stateless multi-turn tool use (3.x)
- tool schemas: parameterless tools with empty properties rejected by some endpoints (forum 2025; workaround dummy property); additionalProperties caused MALFORMED_FUNCTION_CALL on gemini-3-flash-preview in one forum report (unresolved cause); OmniRoute opencode plugin strips $schema/additionalProperties for Gemini - do the same
- safety: adjustable categories default Off on 2.5+, but some harms always blocked; blocked request -> HTTP 400 / empty candidate (Interactions API doc)
- gemini-2.0-flash shut down 2026-06-01
- gemini-3.1-pro-preview has NO free tier on pricing page
- OpenAI-compat base: https://generativelanguage.googleapis.com/v1beta/openai/ (beta)
- Recommended parameters: `{"reasoning_effort":"low","max_tokens":8192}`
- Not verified: tool-schema keyword restrictions (forum-sourced)

### gemini: all Gemini API models, including those with no free tier (paid)

- Privacy: Pricing page: 'Used to improve our products: No' on the paid tier. Gemini API Terms, Paid Services.
- Tier 1: billing account linked, $250 cap; Tier 2: $100 paid + 3 days, $2,000 cap; Tier 3: $1,000 paid + 30 days

### agy: antigravity (Gemini Helium and Gemini Hydrogen on Free and Google AI Plus) (free)

- Privacy: Antigravity FAQ (re-read 2026-12-19): no OAuth tokens or entitlements 'directly inside third-party software'; no 'raw model proxy for an external agent loop or inference backend'; no sharing, pooling or reselling; violations may suspend Antigravity access. Opt out of data collection in Settings. Plans page is silent on training for personal accounts.
- Free/Plus: "A meaningful quota, refreshed weekly" (plans page, re-read 2026-12-19); Pro/Ultra refresh every 5h plus weekly cap
- permitted: ACP, `agy -p` headless, as tool/subagent from your own terminal/CI; NOT permitted: OAuth creds outside official runtime, proxy via gateway
- Google staff: wrapping agy inside third-party agents not supported on individual Pro plan
- OmniRoute fixes: parameter-less tools rejected by Claude Code (synthetic `reason` arg removed, #18269)
- community reports of multi-day quota lockouts
- Not verified: training on personal plans (not stated); quota size (not stated); community quota-lockout reports (forum titles only)

### agy: Gemini Neon, Carbon, Helium, Hydrogen and paid-tier partner models (Pro); full frontier set (Ultra) (bundled)

- Privacy: FAQ: Team plans do not train on company data by default; nothing is stated for personal Pro or Ultra plans. Data collection can be switched off in Settings. Credentials must not be used inside third-party software or as a raw model proxy.
- Pro: 'A high, generous quota, refreshed every five hours until the weekly limit is reached'; Ultra: highest quota, 5-hour refresh
- Pro trial: lower quota and fewer models, subject to capacity
- Workspace subscriptions do not include Antigravity usage
- Gemini CLI and Code Assist IDE extensions stopped serving consumer accounts on 2026-06-18; consumer plans now reach Gemini through Antigravity
- bundled offers (Pro included with another subscription) can show fewer models than paid Pro: ask the user which models they see
- Not verified: quota sizes; training on personal plans

### gemini-cli: Gemini models chosen by Gemini CLI or agent mode (paid)

- Privacy: Governed by the Google Cloud terms and privacy notice (geminicli.com terms page). Training stance not read on a Google page.
- Standard 1,500 and Enterprise 2,000 requests per user per day, shared by agent mode and Gemini CLI
- 2 requests per second per user per project
- Not verified: training stance

## Sources

- <https://ai.google.dev/gemini-api/docs/openai> (accessed 2026-12-19)
- <https://ai.google.dev/gemini-api/docs/pricing> (accessed 2026-12-19)
- <https://ai.google.dev/gemini-api/docs/rate-limits> (accessed 2026-12-19)
- <https://ai.google.dev/gemini-api/docs/safety-settings> (accessed 2026-12-19)
- <https://ai.google.dev/gemini-api/docs/thinking> (accessed 2026-12-19)
- <https://ai.google.dev/gemini-api/terms> (accessed 2026-12-19)
- <https://antigravity.google/docs/faq> (accessed 2026-12-19)
- <https://antigravity.google/docs/plans.md> (accessed 2026-12-19)
- <https://developers.google.com/gemini-code-assist/resources/privacy-notice-gemini-code-assist-individuals> (accessed 2026-12-19)
- <https://discuss.ai.google.dev/t/function-call-tool-with-additionalproperties-in-parameters-json-schema-fail-with-malformed-function-call/119910> (accessed 2026-12-19)
- <https://discuss.ai.google.dev/t/gemini-doesnt-accept-parameterless-functions/56501> (accessed 2026-12-19)
- <https://discuss.ai.google.dev/t/terms-section-6-may-a-local-script-run-the-official-agy-cli-when-launched-by-another-vendors-ai-tool/199021> (accessed 2026-12-19)
- <https://docs.cloud.google.com/gemini/docs/quotas> (accessed 2026-12-19)
- <https://geminicli.com/docs/resources/quota-and-pricing> (accessed 2026-12-19)
- <https://geminicli.com/docs/resources/tos-privacy/> (accessed 2026-12-19)
- <https://thenewstack.io/google-antigravity-orchestration-terms/> (accessed 2026-12-19)
