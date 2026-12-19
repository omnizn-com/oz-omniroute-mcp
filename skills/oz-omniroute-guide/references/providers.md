# Providers: privacy and quirks

Checked 2026-12-19. Status tags: **verified** = read on the provider's own page; **secondary** = OmniRoute docs, Radar, forums or other third parties; **inferred** = deduced, not stated anywhere. Quotes are short excerpts. Free tiers change often; re-check before relying on a number. Limits are in [limits.md](limits.md).

## Contents
- Privacy summary
- Groq
- NVIDIA (hosted NIM trial)
- Kilo (free routes)
- Cloudflare Workers AI
- Gemini API (AI Studio free tier)
- Antigravity (`agy`)
- OpenRouter (`:free`)
- Cerebras, SambaNova, Cohere, Mistral, Z.AI
- AI Horde
- Radar-only providers
- Retired or gone
- Cross-provider rules for requests

## Privacy summary

| Provider | Trains on / logs prompts? | Status |
|---|---|---|
| Groq | No: Services Agreement says Groq "is not permitted to use Inputs or Outputs for training"; abuse logs up to 30 days unless Zero Data Retention | verified |
| Cloudflare Workers AI | No: does not use Customer Content "to train AI models" | verified |
| NVIDIA hosted trial | Yes: may use content "to improve NVIDIA products and services"; stored 30 days without a subscription | verified (trial terms PDF) |
| Kilo Auto Free and `:free` | Yes: Auto Free "may route your requests to providers that log prompts"; Kilo says do not submit personal or confidential data | verified |
| Kilo `stealth/*` | Treat as yes (OpenRouter's stealth terms: content "logged in full") | inferred from OpenRouter terms |
| Gemini API free tier | Yes: free-tier models "Used to improve our products: Yes"; human reviewers may read input and output. EEA, Switzerland and UK get paid-tier data terms | verified |
| OpenRouter `:free` | Depends on the upstream and the account privacy setting; stealth models logged | verified (policy); per-model status unknown |
| Mistral free (Experiment plan) | Yes per Mistral help page; another Mistral page says free keys have no API access (conflict) | verified, conflicting |
| Z.AI, Lucidity (opt-out available), onomeo, Requesty (some), Typhoon | Yes per Radar | secondary |
| Meldport, Septor (mainland China upstreams), Naga.ac | Forward to undisclosed upstreams that may retain data | secondary |
| Antigravity (`agy`) | Unknown; FAQ offers an opt-out in Settings | verified (silent) |
| AI Horde | Horde does not store prompts, but volunteer workers could read them | secondary |
| Cerebras | No retention stated; training not stated | verified (privacy policy) |
| SambaNova, Cohere | Not stated | unknown |

## Groq

Limits (verified): `gpt-oss-120b`, `gpt-oss-20b`, `qwen3.8-27b`: 10 RPM, 100 RPD, 8K TPM, 200K TPD. Org-level; the first limit hit wins; cached tokens don't count; 429 carries `retry-after`. The page header reads "Free Plan Limits / Developer Plan Limits", so plan attribution is slightly ambiguous. `llama-3.3-70b-versatile` left the free table (secondary).

Reasoning controls (verified, console.groq.com/docs/reasoning):

| Model | `reasoning_effort` | Reasoning output |
|---|---|---|
| `openai/gpt-oss-20b`, `-120b` | `low`, `medium`, `high` (default undocumented) | `include_reasoning` (default true) puts reasoning in `message.reasoning`. `reasoning_format` is not supported and is mutually exclusive with `include_reasoning`. |
| `qwen/qwen3.8-27b` | `none`, `default`, `low`, `medium`, `high`; `default` returns no reasoning tokens | `reasoning_format`: `parsed`, `raw`, `hidden` |
| `meta-models/muse-spark-open` | `low`, `medium`, `high`, `xhigh` (default `xhigh`; `none` unsupported) | `reasoning_format` |

- `reasoning_format` defaults to `raw`; with JSON mode or tool use, `raw` is rejected with 400. Use `parsed` or `hidden`.
- Default `max_completion_tokens` is 1024, which Groq says "may be too low" for reasoning. With a low cap the reasoning can use it all and `content` comes back empty with `finish_reason: length` (inferred).
- Recommended: temperature 0.5–0.7 (default 0.6), top_p 0.95, instructions in the user message, not the system message (verified).
- A 10K-token prompt exceeds the 8K TPM limit on its own; expect 429 or 413 (inferred).

Recommended request: coding or analysis on `openai/gpt-oss-120b` with `reasoning_effort: medium`, `include_reasoning: false`, `max_tokens` 8192. Quick jobs on `gpt-oss-20b` with `low`.

## NVIDIA (hosted NIM trial)

- Terms (verified, NVIDIA API Trial Terms of Service): internal testing and evaluation only, no production use; content may be used to improve NVIDIA products; usage logged for security and abuse; no building competing products with outputs.
- Limits: about 40 RPM; credits and daily caps vary (secondary: forums, OmniRoute docs). No card.
- Applies to every hosted trial model, including those reached through Kilo as `nvidia/nemotron-*:free`.
- Use for non-sensitive experiments and second opinions. Set `max_tokens`. Keep under ~30 requests a minute.

## Kilo (free routes)

- Anonymous use works for `:free` ids, identified by IP (verified). Kilo docs: 100 requests/hour per IP; OmniRoute and Radar say 200. Use 100.
- Free set rotates server-side; Auto Free picks among them (verified).
- Tests on the test server (secondary): chat and tool calling worked on `kilo-auto/free`, `openrouter/free`, several `nvidia/nemotron-*:free`, `upstage/solar-mini-4-5-free`, `recursive/flint-v1.1:free`, `stealth/glyph-cluster`. `scaledown/toolcall:free` only accepts requests that include tools. Some listed ids returned 404.
- Use for throw-away work and tool-call smoke tests. One busy agent can exhaust the hourly limit.

## Cloudflare Workers AI

- 10,000 neurons/day free, reset 00:00 UTC; beyond that requests fail (verified). 300 RPM for text generation; paid-only models need Workers Paid.
- About 49K output tokens a day on `llama-3.3-70b-instruct-fp8-fast`, about 286K on `llama-3.1-8b-instruct-fp8-fast` (inferred from neuron prices).
- `max_tokens` default 256 (verified, model page): set 512–1024.
- Context 24,000 tokens on `llama-3.3-70b-instruct-fp8-fast` (verified); most catalog entries state no output limit.
- Function calling is labelled Beta; only use tools on models whose page says "Function calling: Yes" (llama-3.3-70b-fp8-fast, glm-4.7-flash and a few others).
- Rely on it only for simple outputs: classification, titles, commit messages, short rewrites, summaries, embeddings, Whisper. Catch the daily-exhausted error and fail over.

## Gemini API (AI Studio free tier)

- Free numeric limits are not published in the docs; view them in AI Studio. Limits are per project; RPD resets at midnight Pacific (verified). Old blog tables are outdated.
- Free tier covers Flash, Flash-Lite, 2.5 Pro and Gemma families; 3.1 Pro Preview has no free tier; 2.0 Flash is shut down (verified).
- Thinking (verified): through the OpenAI-compatible API, `reasoning_effort` maps to a thinking budget on 2.5 (low 1,024; medium 8,192; high 24,576 tokens) and to `thinking_level` on 3.x. `none` disables thinking only on 2.5 Flash models; 2.5 Pro and 3.x cannot turn it off. Do not combine `reasoning_effort` with `thinking_level` or `thinking_budget`.
- `max_output_tokens` includes thought tokens: set ≥ 4096–8192 or replies come back empty or cut.
- Multi-turn with tools: return thought signatures unchanged (verified).
- Tool schemas (secondary, forum reports): `additionalProperties` caused `MALFORMED_FUNCTION_CALL`; empty `properties` objects were rejected. Strip `$schema`, `additionalProperties` and unresolved `$ref`; give parameter-less tools one optional dummy property (inferred). OmniRoute strips some of this itself.
- Safety blocks can surface as empty content with `finish_reason` `content_filter` or `SAFETY` (inferred); retry with a rephrase or another provider.

## Antigravity (`agy`)

- Free and Google AI Plus: a weekly quota of unstated size; Pro and Ultra add 5-hour windows (verified).
- Google's FAQ permits wrapping the official harness, but not using Antigravity OAuth tokens in third-party software or using the harness as a raw model proxy (verified). Exposing `agy` through a shared gateway risks suspension (inferred). Radar rates it "avoid".
- Gemini schema and thinking rules above apply.
- Only for personal, single-user use, after warning the user. Never on a shared server.

## OpenRouter (`:free`)

- 20 RPM; 50 requests/day with under $10 lifetime credit, 1,000/day at $10 or more; 402 possible on a negative balance even for free models (verified).
- Training depends on the upstream; the account setting can exclude providers that train; stealth models are logged in full (verified). The free set changes.

## Cerebras, SambaNova, Cohere, Mistral, Z.AI

- **Cerebras** (verified): $5 trial credit, expires after 30 days, no permanent free tier. `gpt-oss-120b` 5 RPM, 1M tokens/hour and /day. Card needed to unlock (secondary).
- **SambaNova** (verified): no payment method: `gpt-oss-120b` and `gemma-4-31B-it` each 20 RPM, 20 RPD, 200K TPD. Radar describes a different $5 credit (secondary, possibly stale).
- **Cohere** (verified): trial key 1,000 calls/month; chat 20/min. Not for production (secondary).
- **Mistral**: conflicting pages (see privacy table). Treat as paid unless the key proves otherwise; if free, it trains.
- **Z.AI**: several GLM Flash models are priced free (verified); no published limits; Radar says it trains.

## AI Horde

- Volunteer GPUs, no RPM cap, shared queue; small 3B–8B models; no tool calling; 503 when no worker is online (Radar, tests on the test server).
- Ask as if posting in a public forum: workers could read prompts (secondary).

## Radar-only providers

OmniRoute Radar lists dozens more free offers. Numbers in [limits.md](limits.md) marked "unverified (Radar)" come only from Radar. Warnings worth repeating:
- Lucidity collects prompts for training by default (opt-out in account settings).
- onomeo trains and appends "via onomeo.com" to free replies.
- Kiro, iFlytek, DuckDuckGo web, Meta Muse Spark web, t3.chat: Radar rates their terms "avoid" (third-party or automated use forbidden, or browser-session scraping). Do not use.
- Daily caps are tiny: Requesty and Routeway 200 requests; Naga and DGrid 100; MegaNova, Kenari, Kiosapi, Septor 50.

## Retired or gone

- GitHub Models: retired 2026-07-30 (verified). Do not recommend.
- Chutes free tier: ended March 2026 (verified).

## Cross-provider rules for requests

1. Always set `max_tokens`; reasoning models need 4096–8192.
2. Read both `content` and `reasoning_content`/`reasoning`; empty `content` with `finish_reason: length` means the budget went to thinking.
3. Send reasoning parameters only in the form the target provider accepts (Groq and Gemini differ). With combos you may not know the target; send `reasoning_effort` only.
4. For Gemini-family targets keep tool schemas simple: no `$schema`, no `additionalProperties`, no empty-object tools.
5. Free daily caps are small compared with agent loops; keep the main loop on a paid or subscription route.
