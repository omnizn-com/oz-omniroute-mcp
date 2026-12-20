# Cloudflare Workers AI

Generated from the skill's `references/limits.json` and `references/privacy.json` by `node scripts/gen-skill-tables.mjs`. Do not edit by hand: change the JSON and run the script.

Route ids in OmniRoute and in the JSON: `cloudflare-ai`. Profile id for `oz_profile_set`: `cloudflare`.

Oldest check on this page: 2026-12-19. A fact checked more than 45 days ago may be out of date: open its Verify link before relying on it. Live data from the server (`omniroute_check_quota`) beats this page.

## Plans and limits

| Plan | Route | Models | RPM | RPD | TPM | TPH | TPD | Other limits | Key | Card | Trains? | Status | Checked | Verify at |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| free: Workers Free (daily neuron allocation) | cloudflare-ai | `@cf/* (llama-3.3-70b-instruct-fp8-fast, llama-3.1-8b*, gpt-oss-*, etc.)` | 300 |  |  |  |  | 10,000 neurons/day; requests fail after the allocation until 00:00 UTC | yes | no | no | VERIFIED | 2026-12-19 | [developers.cloudflare.com](https://developers.cloudflare.com/workers-ai/platform/pricing/) |
| paid: Workers Paid | cloudflare-ai | `@cf/*` |  |  |  |  |  | Billed past 10,000 neurons/day | yes | yes | no | VERIFIED | 2026-12-19 | [developers.cloudflare.com](https://developers.cloudflare.com/workers-ai/platform/pricing/) |

## Privacy

| Plan | Routes | Trains on prompts? | What the source says | Status | Page date | Checked | Verify at |
|---|---|---|---|---|---|---|---|
| free | Workers AI models (@cf/*) | no | "does not use Customer Content processed by Workers AI to train AI models". Does not cover content that AI Gateway forwards to other providers. | VERIFIED | 2026-10-16 | 2026-12-19 | [developers.cloudflare.com](https://developers.cloudflare.com/workers-ai/platform/data-usage/) |

## Notes

### cloudflare-ai: @cf/* (llama-3.3-70b-instruct-fp8-fast, llama-3.1-8b*, gpt-oss-*, etc.) (free)

- Privacy: Cloudflare: 'does not use Customer Content processed by Workers AI to train AI models' (data-usage page).
- free = 10,000 Neurons/day, reset 00:00 UTC, then requests fail with error (no overage on Free)
- max_tokens defaults to 256 on llama-3.3-70b page -> silently short answers unless set
- llama-3.3-70b-fp8-fast context 24,000 tokens (model page); many models state no context
- function calling is labelled Beta; OpenAI-compat page does not confirm tools/streaming/response_format
- Responses API only for gpt-oss, non-streaming
- newer models (Kimi, GLM-5.x, DeepSeek V4) need Workers Paid / credits
- Beta models may have lower limits
- INFERRED: 10k neurons ~= 49k output tokens/day on 70B-fp8-fast (204,805 neurons/M out), ~286k on 8B-fp8-fast
- Recommended parameters: `{"max_tokens":1024,"temperature":0.6}`

### cloudflare-ai: @cf/* (paid)

- Privacy: Same data terms as Workers Free.
- 10,000 neurons/day included, then $0.011 per 1,000 neurons

## Sources

- <https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/> (accessed 2026-12-19)
- <https://developers.cloudflare.com/workers-ai/features/function-calling/> (accessed 2026-12-19)
- <https://developers.cloudflare.com/workers-ai/models/> (accessed 2026-12-19)
- <https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/> (accessed 2026-12-19)
- <https://developers.cloudflare.com/workers-ai/platform/data-usage/> (accessed 2026-12-19)
- <https://developers.cloudflare.com/workers-ai/platform/limits/> (accessed 2026-12-19)
- <https://developers.cloudflare.com/workers-ai/platform/pricing/> (accessed 2026-12-19)
