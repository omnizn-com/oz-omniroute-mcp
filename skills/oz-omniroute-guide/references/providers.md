# Providers: quirks and recommended parameters

Checked 2026-12-19 unless a row in [limits.json](limits.json) says otherwise. Numbers here match that file; links and status per fact are there too. Data terms are in [privacy.md](privacy.md). Plans per provider (free, paid, bundled) and how they change these rules: [provider-plans.md](provider-plans.md). Every provider also has a generated page with all rows and sources: <https://github.com/omnizn-com/oz-omniroute-mcp/blob/main/docs/providers/README.md>. Status words: **verified** (provider's own page), **secondary** (OmniRoute docs, Radar, forums), **inferred** (deduced, not stated anywhere).

## Contents
- Groq
- Cloudflare Workers AI
- Google Gemini API
- Google Gemini through Antigravity (`agy`)
- NVIDIA hosted trial
- Kilo free routes
- OpenRouter `:free`
- Cerebras, SambaNova, Cohere, Mistral, Z.AI
- AI Horde
- Radar-only providers
- Retired offers
- Rules for any provider

## Groq

Limits (verified): `gpt-oss-120b`, `gpt-oss-20b` and `qwen3.8-27b` each allow 10 RPM, 100 RPD, 8,000 TPM and 200,000 TPD. Limits apply per organization and the first one hit wins. Cached tokens do not count. A 429 carries `retry-after`.

Reasoning controls (verified, https://console.groq.com/docs/reasoning):

| Model | `reasoning_effort` | Reasoning output |
|---|---|---|
| `openai/gpt-oss-20b`, `openai/gpt-oss-120b` | `low`, `medium`, `high` (default not documented) | `include_reasoning` (default true) puts reasoning in `message.reasoning`. `reasoning_format` is not supported here. |
| `qwen/qwen3.8-27b` | `none`, `default`, `low`, `medium`, `high`; `default` returns no reasoning tokens | `reasoning_format`: `parsed`, `raw`, `hidden` |

Tune effort per job:
- Quick jobs (titles, labels, short rewrites): `gpt-oss-20b`, `reasoning_effort: low`.
- Coding and analysis: `gpt-oss-120b`, `reasoning_effort: medium`, `include_reasoning: false`, `max_tokens` 8192.
- Hard problems: `gpt-oss-120b`, `reasoning_effort: high`, `max_tokens` 8192 or more. Watch the 200,000 TPD cap.

Traps:
- Default `max_completion_tokens` is 1024. Groq says that "may be too low" for reasoning. With a low cap, reasoning can use it all and `content` comes back empty with `finish_reason: length` (inferred).
- `reasoning_format` defaults to `raw`. With JSON mode or tools, `raw` returns HTTP 400. Use `parsed` or `hidden`.
- One prompt over 8,000 tokens exceeds the TPM cap on its own. Expect 429 or 413 (inferred).
- Put instructions in the user message, not the system message (verified). Temperature 0.5 to 0.7, top_p 0.95.

## Cloudflare Workers AI

Use it for simple outputs only: classification, titles, commit messages, short rewrites, summaries, embeddings, speech to text.

- Free allowance: 10,000 neurons a day, reset at 00:00 UTC. After that requests fail (verified). Text generation allows 300 RPM.
- 10,000 neurons buy about 49,000 output tokens on `llama-3.3-70b-instruct-fp8-fast` and about 286,000 on `llama-3.1-8b-instruct-fp8-fast` (inferred from neuron prices).
- `max_tokens` defaults to 256 (verified, model page). Set 512 to 1024.
- Context is 24,000 tokens on `llama-3.3-70b-instruct-fp8-fast` (verified). Keep prompts under about 8,000 tokens.
- Function calling is labelled Beta. Use tools only on models whose page says "Function calling: Yes".
- Newer large models need Workers Paid.
- Catch the daily-budget error and fail over to another provider.

## Google Gemini API

- Free numeric limits are not published. The user sees them per project in AI Studio. Requests per day reset at midnight Pacific (verified).
- The free tier covers the Flash, Flash-Lite, 2.5 Pro and Gemma families. 3.1 Pro Preview has no free tier. 2.0 Flash is shut down (verified).
- Thinking (verified): through the OpenAI-compatible API, `reasoning_effort` maps to a thinking budget on 2.5 (low 1,024, medium 8,192, high 24,576 tokens) and to `thinking_level` on 3.x. `none` turns thinking off only on 2.5 Flash models. 2.5 Pro and 3.x cannot turn it off. Do not combine `reasoning_effort` with `thinking_level` or `thinking_budget`.
- `max_tokens` includes thought tokens. Set 4,096 to 8,192 or replies come back empty or cut.
- In multi-turn tool use, return thought signatures unchanged (verified).
- Tool schemas (secondary, forum reports): `additionalProperties` caused `MALFORMED_FUNCTION_CALL`; empty `properties` objects were rejected. Strip `$schema`, `additionalProperties` and unresolved `$ref`. Give a tool with no parameters one optional dummy property (inferred). OmniRoute strips some of this itself.
- A safety block can arrive as empty content with `finish_reason` `content_filter` or `SAFETY` (inferred). Rephrase or use another provider.

## Google Gemini through Antigravity (`agy`)

Antigravity is also one of the agents this plugin installs into. Two separate things:

1. **Running this plugin inside Antigravity** is fine. Print mode denies MCP tools; the setup dialog cannot set a default model. See [SKILL.md](../SKILL.md), section "When something fails".
2. **Using an Antigravity account as an OmniRoute provider** is risky. The FAQ (verified 2026-12-19) forbids using Antigravity credentials "directly inside third-party software", using the harness as "a raw model proxy for an external agent loop or inference backend", and sharing or pooling entitlements. Violations "may result in suspension of your Antigravity access". OmniRoute Radar rates it "avoid".

Rules:
- Use `agy` routes only for one person's own interactive work, after warning the user.
- Never use `agy` routes on a shared gateway or in automation.
- Free and Google AI Plus plans get "a meaningful quota, refreshed weekly" of unstated size; models are Gemini Helium and Gemini Hydrogen (verified, plans page). Pro and Ultra refresh every five hours up to a weekly cap.
- Gemini thinking and schema rules above apply.
- Community posts report multi-day lockouts after the weekly quota runs out (secondary).

## NVIDIA hosted trial

- Terms (verified 2026-12-19, document dated 2025-09-19): internal testing and evaluation only, not production. NVIDIA may use content to improve its products, including AI models. Usage is logged for security, fraud and abuse.
- Applies to every hosted trial model, including those reached through Kilo as `nvidia/*:free`.
- About 40 RPM (secondary: forums and OmniRoute docs; not in the terms). Credits and daily caps are unverified.
- Use for non-sensitive experiments and second opinions. Set `max_tokens`. Stay under about 30 requests a minute.

## Kilo free routes

- Anonymous use works for `:free` ids and is limited to 100 requests an hour per IP (verified 2026-12-19). OmniRoute and Radar say 200; use 100.
- The free set rotates server-side. Auto Free picks among it and may route to NVIDIA's free endpoints (verified).
- Tests on the project's test server (secondary): chat and tool calls worked on `kilo-auto/free`, `openrouter/free`, several `nvidia/nemotron-*:free`, `upstage/solar-mini-4-5-free`, `recursive/flint-v1.1:free` and `stealth/glyph-cluster`. `scaledown/toolcall:free` only accepts requests that include tools. Some listed ids returned 404.
- Use for throw-away work and tool-call smoke tests. One busy agent can use up the hourly limit.

## OpenRouter `:free`

- 20 RPM. 50 requests a day with under $10 of lifetime credit, 1,000 a day at $10 or more. A negative balance can return 402 even on free models; check `error.metadata` (verified).
- 429 responses carry `X-RateLimit-*` headers.
- The free set changes. Training depends on the account setting; stealth models are logged in full.

## Cerebras, SambaNova, Cohere, Mistral, Z.AI

- **Cerebras** (verified): $5 trial credit that expires after 30 days; no permanent free tier. `gpt-oss-120b` 5 RPM and 1,000,000 tokens an hour and a day.
- **SambaNova** (verified): without a payment method, `gpt-oss-120b` and `gemma-4-31B-it` each allow 20 RPM, 20 RPD and 200,000 TPD.
- **Cohere** (verified): trial key, 1,000 calls a month; chat 20 a minute. Not for production (secondary).
- **Mistral** (conflicting, both pages re-read 2026-12-19): the help article offers a free Experiment plan whose requests "may be used to train Mistral's models"; the docs tier page says free keys fail with HTTP 402 (code 2314). Treat as paid unless the key proves otherwise. If free, it trains.
- **Z.AI**: several GLM Flash models are priced free (verified). No published limits. Radar says it trains (secondary).

## AI Horde

- Volunteer GPUs, shared queue, small models, no tool calling, 503 when no worker is online (Radar and tests on the test server).
- Volunteer workers could read prompts (secondary). Write prompts as if posting in a public forum.

## Radar-only providers

OmniRoute Radar lists many more free offers. Their rows in [limits.json](limits.json) are marked "unverified (Radar)". Warnings:
- Lucidity collects prompts for training by default (opt-out in account settings).
- onomeo trains and appends a credit line to free replies.
- Kiro, iFlytek, DuckDuckGo web, Meta Muse Spark web and t3.chat: Radar rates their terms "avoid" (third-party or automated use forbidden, or browser-session scraping). Do not use.

## Retired offers

- GitHub Models: retired 2026-07-30 (verified). Do not recommend.
- Chutes free tier: ended March 2026 (verified).

## Rules for any provider

1. Set `max_tokens` on every call. Reasoning models need 4,096 to 8,192.
2. Read `content` and `reasoning_content` or `reasoning`. Empty `content` with `finish_reason: length` means the budget went to thinking.
3. Send reasoning fields only in the form the target accepts. Groq and Gemini differ. When the target is a combo, send `reasoning_effort` only.
4. For Gemini-family targets keep tool schemas simple.
5. Keep the main loop on a paid or subscription route. Free daily caps are small.
