# Free-tier limits

Checked 2026-12-19. Machine-readable copy with quirks, recommended parameters and all source URLs: [limits.json](limits.json) (`null` = unknown). Blank cells = unknown. These numbers drift; when OmniRoute is available, live state from `omniroute_check_quota` (manage key) or `omniroute_get_health` wins over this table.

Status column: **verified** = read on the provider's own page; **verified, with caveats** = some fields are not (see `unverified_fields` in the JSON); **unverified (Radar)** = stated only by OmniRoute Radar or other secondary sources, not checked at the provider.

Columns: RPM requests/minute, RPD requests/day, TPM tokens/minute, TPH tokens/hour, TPD tokens/day. Key = an account API key is needed. Card = a payment card is needed.

## Contents
- Reading the table
- Pacing rules
- Pushing limits into OmniRoute (OmniRoute)
- Table

## Reading the table

- Kilo's anonymous limit is requests per hour per IP (100 per Kilo docs, 200 per OmniRoute); it is in "Other limits".
- Cloudflare's budget is neurons, not tokens: 10,000 neurons/day ≈ 49K output tokens on a 70B model (inferred from neuron prices).
- Gemini's free numbers are not published; check AI Studio for the project.
- Antigravity's weekly quota has no published size.
- One-time credits (Cerebras, SambaNova per Radar, Scaleway, BytePlus) run out; they are not ongoing free tiers.
- GitHub Models and Chutes rows are kept to record that the free offer is gone.

## Pacing rules

1. Respect 429: wait for `Retry-After` (or `retry-after`, `X-RateLimit-Reset`), otherwise back off 2 s, 4 s, 8 s, then stop.
2. Count both requests and tokens; Groq's 8K TPM is reached by one long prompt.
3. Batch small items into one request.
4. Spread bulk work across providers with headroom, but never move sensitive data to a provider that may train on it just to find headroom.
5. Tell the user when a daily cap is reached.

## Pushing limits into OmniRoute (OmniRoute)

OmniRoute can enforce per-connection limits (`rateLimitOverrides`: `rpm`, `rpd`, `tpm`, `tpd`, `minTime`, `maxConcurrent`) so the gateway paces requests before the provider returns 429. With the optional management key set (setting "Management key" or `OZ_MANAGE_KEY`), the user can run:

- the bridge's `limits show` command to show these limits next to the server's connections.
- the bridge's `limits apply` command to write them. It is a dry run by default and changes nothing until confirmed.

Agents must not run `limits apply` unless the user explicitly asks, and must show the dry-run output first. There is no tokens-per-hour field in OmniRoute; TPH values are informational.

## Table

| Provider | Model pattern | RPM | RPD | TPM | TPH | TPD | Key | Card | Trains? | Status | Other limits | Source | Checked |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| groq | `openai/gpt-oss-120b` | 10 | 100 | 8,000 |  | 200,000 | yes | no | no | verified, with caveats (see JSON `unverified_fields`) | Per-model caps; whichever limit hit first applies; org-level; cached tokens not counted; 429 + retry-after | [console.groq.com](https://console.groq.com/docs/rate-limits) | 2026-12-19 |
| groq | `openai/gpt-oss-20b` | 10 | 100 | 8,000 |  | 200,000 | yes | no | no | verified |  | [console.groq.com](https://console.groq.com/docs/rate-limits) | 2026-12-19 |
| groq | `openai/gpt-oss-safeguard-20b` | 3 | 100 | 2,000 |  | 200,000 | yes | no | no | verified |  | [console.groq.com](https://console.groq.com/docs/rate-limits) | 2026-12-19 |
| groq | `qwen/qwen3.8-27b` | 10 | 100 | 8,000 |  | 200,000 | yes | no | no | verified |  | [console.groq.com](https://console.groq.com/docs/rate-limits) | 2026-12-19 |
| groq | `meta-models/muse-spark-open` |  |  |  |  |  | yes | no | unknown | unverified (Radar/secondary) |  | [console.groq.com](https://console.groq.com/docs/reasoning) | 2026-12-19 |
| groq | `llama-3.3-70b-versatile` |  |  |  |  |  | yes | no | unknown | unverified (Radar/secondary) |  | [console.groq.com](https://console.groq.com/docs/models) | 2026-12-19 |
| groq | `whisper-large-v3*` | 10 | 100 |  |  |  | yes | no | no | verified |  | [console.groq.com](https://console.groq.com/docs/rate-limits) | 2026-12-19 |
| nvidia | `*  (build.nvidia.com hosted NIM, integrate.api.nvidia.com)` | 40 |  |  |  |  | yes | no | **yes** | verified; unverified: rpm, credits, daily cap | 10,000 requests/day (OmniRoute FREE_TIERS, secondary) | [assets.ngc.nvidia.com](https://assets.ngc.nvidia.com/products/api-catalog/legal/NVIDIA%20API%20Trial%20Terms%20of%20Service.pdf) | 2026-12-19 |
| kilocode | `kilo-auto/free` |  |  |  |  |  | no | no | **yes** | verified | Anonymous: 100 requests/hour per IP (Kilo docs authentication page, 2026-12-18 copy). OmniRoute states 200/hour per IP - conflict; use the lower figure. | [kilo.ai](https://kilo.ai/docs/code-with-ai/agents/free-and-budget-models) | 2026-12-19 |
| kilocode | `*:free / nvidia/nemotron-*:free / stealth/*` |  |  |  |  |  | no | no | **yes** | verified | Per-account when signed in, per-IP when anonymous. | [kilo.ai](https://kilo.ai/docs/code-with-ai/agents/free-and-budget-models) | 2026-12-19 |
| cloudflare-ai | `@cf/* (llama-3.3-70b-instruct-fp8-fast, llama-3.1-8b*, gpt-oss-*, etc.)` | 300 |  |  |  |  | yes | no | no | verified | Neurons: 10,000/day free | [developers.cloudflare.com](https://developers.cloudflare.com/workers-ai/platform/pricing/) | 2026-12-19 |
| gemini | `gemini-3.5-flash / 3.1-flash-lite / 3-flash-preview / 2.5-flash / 2.5-flash-lite / 2.5-pro / gemma-4` |  |  |  |  |  | yes | no | **yes** | verified, with caveats (see JSON `unverified_fields`) | Free per-model numeric limits not published in docs fetched (null). | [ai.google.dev](https://ai.google.dev/gemini-api/docs/rate-limits) | 2026-12-19 |
| agy | `antigravity (Gemini 4 Hydrogen on Free/Plus)` |  |  |  |  |  | no | no | unknown | verified | Weekly quota, size not quantified | [antigravity.google](https://antigravity.google/docs/plans.md) | 2026-12-19 |
| openrouter | `*:free` | 20 | 50 |  |  |  | yes | no | unknown | verified | Paid tier >=$10 lifetime: 1000 req/day | [openrouter.ai](https://openrouter.ai/docs/api-reference/limits) | 2026-12-19 |
| cerebras | `gpt-oss-120b` | 5 |  | 90,000 | 1,000,000 | 1,000,000 | yes | yes | unknown | verified |  | [inference-docs.cerebras.ai](https://inference-docs.cerebras.ai/support/rate-limits) | 2026-12-19 |
| cerebras | `inkling-2-small` | 15 |  | 150,000 | 1,000,000 | 1,000,000 | yes | yes | unknown | verified |  | [inference-docs.cerebras.ai](https://inference-docs.cerebras.ai/support/rate-limits) | 2026-12-19 |
| cerebras | `qwen-3.8-27b` | 300 |  | 750,000 |  |  | yes | yes | unknown | verified |  | [inference-docs.cerebras.ai](https://inference-docs.cerebras.ai/support/rate-limits) | 2026-12-19 |
| mistral | `*` |  |  |  |  |  | yes | no | **yes** | unverified (Radar/secondary) |  | [help.mistral.ai](https://help.mistral.ai/en/articles/455206-how-can-i-try-the-api-for-free-with-the-experiment-plan) | 2026-12-19 |
| github-models | `*` |  |  |  |  |  | yes | no | unknown | verified |  | [blog.github.com](https://blog.github.com/changelog/2026-07-30-github-models-is-now-retired/) | 2026-12-19 |
| aihorde | `koboldcpp/*` |  |  |  |  |  | no | no | unknown | unverified (Radar/secondary) |  | [neura.market](https://neura.market/directories/md-directory/faq-md-ai-horde-faq-monrbsqr) | 2026-12-19 |
| sambanova | `gpt-oss-120b, gemma-4-31B-it` | 20 | 20 |  |  | 200,000 | yes | no | unknown | verified |  | [docs.sambanova.ai](https://docs.sambanova.ai/docs/en/models/rate-limits) | 2026-12-19 |
| chutes | `*` |  |  |  |  |  | yes | no | unknown | verified |  | [chutes.ai](https://chutes.ai/news/community-announcement-february) | 2026-12-19 |
| cohere | `command-*` | 20 |  |  |  |  | yes | no | unknown | verified | 1,000 calls/month | [docs.cohere.com](https://docs.cohere.com/docs/rate-limits) | 2026-12-19 |
| zai | `glm-4.7-flash, glm-4.5-flash, glm-4.6v-flash` |  |  |  |  |  | yes | no | **yes** | unverified (Radar/secondary) |  | [docs.z.ai](https://docs.z.ai/guides/overview/pricing) | 2026-12-19 |
| xkiro | `free chat models` |  |  |  |  | 500,000 | yes | no | unknown | unverified (Radar) | 1M tokens/day after Telegram verification; no card | Radar list | 2026-12-19 |
| plugsky | `micro/lite` |  |  |  |  | 250,000 | yes | no | unknown | unverified (Radar) | rolling 5-hour allowance, account must be 24h old | Radar list | 2026-12-19 |
| zylo-api | `free models` |  |  |  |  | 200,000 | yes | no | unknown | unverified (Radar) |  | Radar list | 2026-12-19 |
| requesty | `free models` |  | 200 |  |  |  | yes | no | **yes** | unverified (Radar) |  | Radar list | 2026-12-19 |
| routeway | `free models` |  | 200 |  |  |  | yes | no | unknown | unverified (Radar) |  | Radar list | 2026-12-19 |
| gitlawb | `mimo-v2.6-pro` |  |  |  |  |  | yes | no | unknown | unverified (Radar) | 30 requests per 5-hour window at zero balance; shared daily budget | Radar list | 2026-12-19 |
| onomeo | `free` | 12 |  |  |  |  | yes | no | **yes** | unverified (Radar) | 30 calls per 5 hours per account; replies add 'via onomeo.com' | Radar list | 2026-12-19 |
| meldport | `free aliases` |  |  |  |  |  | yes | no | unknown | unverified (Radar) | 3,000,000 tokens/month shared | Radar list | 2026-12-19 |
| dgrid | `free router` | 10 | 100 |  |  |  | yes | no | unknown | unverified (Radar) | 1,000/day after >=$5 top-up; model varies per request | Radar list | 2026-12-19 |
| naga-ac | `free models` |  | 100 |  |  |  | yes | no | unknown | unverified (Radar) |  | Radar list | 2026-12-19 |
| lucidity | `free aliases` |  | 80 |  |  |  | yes | no | **yes** | unverified (Radar) | Synth: no daily cap, 5 RPM | Radar list | 2026-12-19 |
| bazaarlink | `auto:free` |  |  |  |  | 4,000,000 | yes | no | unknown | unverified (Radar) | no card | Radar list | 2026-12-19 |
| meganova-ai | `eligible chat` |  | 50 |  |  |  | yes | no | unknown | unverified (Radar) |  | Radar list | 2026-12-19 |
| kenari | `:free` | 5 | 50 |  |  |  | yes | no | unknown | unverified (Radar) |  | Radar list | 2026-12-19 |
| kiosapi | `free models` |  | 50 |  |  |  | yes | no | unknown | unverified (Radar) |  | Radar list | 2026-12-19 |
| septor | `free models` |  | 50 |  |  | 250,000 | yes | no | unknown | unverified (Radar) |  | Radar list | 2026-12-19 |
| free-ai | `self-hosted models` |  |  |  |  | 30,000 | yes | no | unknown | unverified (Radar) | 1,000 API requests/month | Radar list | 2026-12-19 |
| sealion | `SEA-LION models` | 10 |  |  |  |  | yes | no | unknown | unverified (Radar) | permanently free | Radar list | 2026-12-19 |
| anyapi | `free/basic models` | 100 |  |  |  | 100,000 | yes | no | unknown | unverified (Radar) | 100,000 ANY tokens/day; no card | Radar list | 2026-12-19 |
| typhoon | `*` | 200 |  |  |  |  | yes | no | **yes** | unverified (Radar) | 5 req/s | Radar list | 2026-12-19 |
| tokenharbor | `:free` | 60 |  |  |  |  | yes | no | unknown | unverified (Radar) | 1,800 req/hour; prompts may be retained after opting in | Radar list | 2026-12-19 |
| navy | `free plan` |  |  |  |  | 150,000 | yes | no | unknown | unverified (Radar) | Discord sign-in | Radar list | 2026-12-19 |
| nara | `agnes-2.5-flash` |  |  |  |  | 7,000,000 | yes | no | unknown | unverified (Radar) | Telegram link required; no card | Radar list | 2026-12-19 |
| aion | `free API tier` |  |  |  |  | 20,000 | yes | yes | unknown | unverified (Radar) | card verification required, not charged | Radar list | 2026-12-19 |
| scaleway | `new serverless` |  |  |  |  |  | yes | yes | unknown | unverified (Radar) | 1,000,000 tokens one-time per org; card required | Radar list | 2026-12-19 |
| vertex | `gemini express mode` |  |  |  |  |  | yes | no | unknown | unverified (Radar) | up to 90 days for new Google Cloud users, no billing info | Radar list | 2026-12-19 |
| byteplus | `new accounts` |  |  |  |  |  | yes | no | unknown | unverified (Radar) | 500,000 tokens per model once; identity verification | Radar list | 2026-12-19 |
| bigmodel | `free models` |  |  |  |  |  | yes | no | unknown | unverified (Radar) | phone number required | Radar list | 2026-12-19 |
| duckduckgo-web | `ddgw/*` |  |  |  |  |  | no | no | unknown | unverified (Radar) |  | Radar list | 2026-12-19 |
| kiro | `kiro` |  |  |  |  |  | yes | no | unknown | unverified (Radar) | 50 credits/month; Kiro ToS prohibits third-party proxy use - avoid | Radar list | 2026-12-19 |
| muse-spark-web | `meta ai web` |  |  |  |  |  | yes | no | unknown | unverified (Radar) |  | Radar list | 2026-12-19 |
| t3-web | `t3.chat` |  |  |  |  |  | yes | no | unknown | unverified (Radar) |  | Radar list | 2026-12-19 |
| iflytek | `spark lite` |  |  |  |  |  | yes | no | unknown | unverified (Radar) |  | Radar list | 2026-12-19 |
