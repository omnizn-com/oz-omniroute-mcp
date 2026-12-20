# Groq

Generated from the skill's `references/limits.json` and `references/privacy.json` by `node scripts/gen-skill-tables.mjs`. Do not edit by hand: change the JSON and run the script.

Route ids in OmniRoute and in the JSON: `groq`. Profile id for `oz_profile_set`: `groq`.

Oldest check on this page: 2026-12-19. A fact checked more than 45 days ago may be out of date: open its Verify link before relying on it. Live data from the server (`omniroute_check_quota`) beats this page.

## Plans and limits

| Plan | Route | Models | RPM | RPD | TPM | TPH | TPD | Other limits | Key | Card | Trains? | Status | Checked | Verify at |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| free: Free plan | groq | `openai/gpt-oss-120b` | 10 | 100 | 8,000 |  | 200,000 | Per-model caps; whichever limit hit first applies; org-level; cached tokens not counted; 429 + retry-after | yes | no | no | VERIFIED, with caveats | 2026-12-19 | [console.groq.com](https://console.groq.com/docs/rate-limits) |
| free: Free plan | groq | `openai/gpt-oss-20b` | 10 | 100 | 8,000 |  | 200,000 |  | yes | no | no | VERIFIED, with caveats | 2026-12-19 | [console.groq.com](https://console.groq.com/docs/rate-limits) |
| free: Free plan | groq | `openai/gpt-oss-safeguard-20b` | 3 | 100 | 2,000 |  | 200,000 |  | yes | no | no | VERIFIED, with caveats | 2026-12-19 | [console.groq.com](https://console.groq.com/docs/rate-limits) |
| free: Free plan | groq | `qwen/qwen3.8-27b` | 10 | 100 | 8,000 |  | 200,000 |  | yes | no | no | VERIFIED, with caveats | 2026-12-19 | [console.groq.com](https://console.groq.com/docs/rate-limits) |
| free: Free plan | groq | `meta-models/muse-spark-open` |  |  |  |  |  |  | yes | no | unknown | UNVERIFIED (secondary) | 2026-12-19 | [console.groq.com](https://console.groq.com/docs/reasoning) |
| free: Free plan | groq | `llama-3.3-70b-versatile` |  |  |  |  |  |  | yes | no | unknown | UNVERIFIED (secondary) | 2026-12-19 | [console.groq.com](https://console.groq.com/docs/models) |
| free: Free plan | groq | `whisper-large-v3*` | 10 | 100 |  |  |  |  | yes | no | no | VERIFIED, with caveats | 2026-12-19 | [console.groq.com](https://console.groq.com/docs/rate-limits) |
| paid: Developer (pay as you go) | groq | `*` |  |  |  |  |  | Higher per-org limits; read them in the console | yes | yes | no | VERIFIED, with caveats | 2026-12-19 | [console.groq.com](https://console.groq.com/docs/billing-faqs) |

## Privacy

| Plan | Routes | Trains on prompts? | What the source says | Status | Page date | Checked | Verify at |
|---|---|---|---|---|---|---|---|
| free | All Groq models, Free and Developer plans | no | Services Agreement s4.2: Groq may not use Inputs or Outputs for training. Your-data page (re-read 2026-12-19): logs kept up to 30 days for reliability and abuse unless Zero Data Retention is on; no difference between plans. | VERIFIED | none shown | 2026-12-19 | [console.groq.com](https://console.groq.com/docs/your-data) |

## Notes

### groq: openai/gpt-oss-120b (free)

- Privacy: Groq Services Agreement s4.2: Groq may not use Inputs/Outputs for training unless customer permits; no free-tier exception found. Logs for abuse/reliability up to 30 days unless ZDR enabled.
- reasoning_effort: low|medium|high (default not documented)
- use include_reasoning (true default) NOT reasoning_format; the two are mutually exclusive and reasoning_format is unsupported on GPT-OSS
- reasoning goes to message.reasoning when include_reasoning=true
- default max_completion_tokens is 1024 per docs - too low for reasoning; reasoning tokens share the budget (INFERRED: can yield empty/truncated content with finish_reason=length)
- JSON object/schema mode and tool use supported
- 131k context, 65,536 max output
- Recommended parameters: `{"reasoning_effort":"medium","include_reasoning":false,"max_completion_tokens":8192,"temperature":0.6,"top_p":0.95}`
- Not verified: rate-limits table labelled 'Free Plan Limits / Developer Plan Limits' - plan attribution ambiguous; effort default; rate-limits table header names both Free and Developer plans and the text calls the values Developer base limits (re-read 2026-12-19); Radar lists 6,000,000 tokens/month recurring daily for this model, which matches 200,000 TPD on the free plan

### groq: openai/gpt-oss-20b (free)

- Privacy: Same as gpt-oss-120b.
- same reasoning params as gpt-oss-120b
- 131k context, 65,536 max output
- Recommended parameters: `{"reasoning_effort":"low","include_reasoning":false,"max_completion_tokens":8192}`
- Not verified: rate-limits table header names both Free and Developer plans and the text calls the values Developer base limits (re-read 2026-12-19); Radar lists 6,000,000 tokens/month recurring daily for this model, which matches 200,000 TPD on the free plan

### groq: openai/gpt-oss-safeguard-20b (free)

- Privacy: Same as other Groq models (Services Agreement s4.2).
- safety-classification model, preview; not a general coding model
- Not verified: rate-limits table header names both Free and Developer plans and the text calls the values Developer base limits (re-read 2026-12-19); Radar lists 6,000,000 tokens/month recurring daily for this model, which matches 200,000 TPD on the free plan

### groq: qwen/qwen3.8-27b (free)

- Privacy: Same as other Groq models.
- reasoning_effort: none|default|low|medium|high; at 'default' Groq returns no reasoning tokens
- reasoning_format: parsed|raw|hidden; with JSON mode or tools 'raw' is rejected (HTTP 400) -> use parsed/hidden
- preview model; 131k context, 16,384 max output
- Groq advises instructions in user messages rather than system prompt for reasoning models
- Recommended parameters: `{"reasoning_effort":"medium","reasoning_format":"parsed","max_completion_tokens":8192}`
- Not verified: rate-limits table header names both Free and Developer plans and the text calls the values Developer base limits (re-read 2026-12-19); Radar lists 6,000,000 tokens/month recurring daily for this model, which matches 200,000 TPD on the free plan

### groq: meta-models/muse-spark-open (free)

- Privacy: Enterprise pricing listed; free-tier availability not shown on rate-limits page.
- always reasons; reasoning_effort low|medium|high|xhigh, default xhigh; 'none' unsupported
- preview
- Recommended parameters: `{"reasoning_effort":"low"}`

### groq: llama-3.3-70b-versatile (free)

- Privacy: Not on the free rate-limit table (Enterprise pricing on models page). OmniRoute FREE_TIERS says it left the free tier 2026-08-16 (secondary).
- do not rely on for free tier

### groq: whisper-large-v3* (free)

- Privacy: As other Groq models.
- audio limits: 1.8K audio-seconds/hour, 7.2K/day; 100MB file
- Not verified: rate-limits table header names both Free and Developer plans and the text calls the values Developer base limits (re-read 2026-12-19); Radar lists 6,000,000 tokens/month recurring daily for this model, which matches 200,000 TPD on the free plan

### groq: * (paid)

- Privacy: Same terms as the free plan: Services Agreement s4.2, logs up to 30 days unless Zero Data Retention is on.
- billing FAQ: 'Significantly increased rate limits for production workloads'; no numbers published there; per-org limits show in the console
- Batch and Flex processing on the Developer plan
- Not verified: numeric Developer limits

## Sources

- <https://console.groq.com/docs/billing-faqs> (accessed 2026-12-19)
- <https://console.groq.com/docs/legal/services-agreement> (accessed 2026-12-19)
- <https://console.groq.com/docs/model/openai/gpt-oss-120b> (accessed 2026-12-19)
- <https://console.groq.com/docs/models> (accessed 2026-12-19)
- <https://console.groq.com/docs/rate-limits> (accessed 2026-12-19)
- <https://console.groq.com/docs/reasoning> (accessed 2026-12-19)
- <https://console.groq.com/docs/your-data> (accessed 2026-12-19)
- <https://raw.githubusercontent.com/diegosouzapw/OmniRoute/main/docs/reference/FREE_TIERS.md> (accessed 2026-12-19)
