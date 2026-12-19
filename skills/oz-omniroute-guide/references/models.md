# Models, combos and discovery

Checked 2026-12-19 against OmniRoute 3.8.55 docs and a live server. Model names change weekly; discover them before use.

## Contents
- Discovering models
- Kinds of model id
- `auto` combos (OmniRoute)
- User combos
- Fallbacks and timeouts
- Free models that worked on the test server
- Picking a model for a job
- Non-OmniRoute gateways

## Discovering models

| Way | Needs | Gives |
|---|---|---|
| `oz_models` (bridge) | API key | Ids this key may call, with context length and capability flags where the gateway provides them |
| `omniroute_list_models_catalog` (OmniRoute) | `read:models` | Capabilities and prices. Paginated: pass the returned `cursor`. Filters: `provider`, `capability`, `query`, `mode`, `limit` |
| `omniroute_radar_catalog` (OmniRoute) | management key | Radar's list of free offers, including ones not connected |
| `GET /v1/models` filters (OmniRoute) | API key | `?capability=`, `?min_context=`, `?kind=`, `?q=`, `?prefix=auto/` |

Model counts differ per key: a key can be limited to certain models or to combos only (`catalogScope`, `allowedModels`). A short list is a key setting, not an error. On the test server one key saw 758 ids and the manage key 759, after 866 earlier the same day (cause not investigated).

## Kinds of model id

- `provider/model`: one provider, e.g. `groq/openai/gpt-oss-120b`, `kilocode/kilo-auto/free`. Provider quirks apply directly. OmniRoute also accepts some short aliases.
- `auto` and `auto/<variant>`: OmniRoute picks a model at request time.
- A combo name: a chain of models the admin configured, tried in order or by strategy.
- No-thinking variants: some models have a variant with thinking off; look for them in the catalog.

## `auto` combos (OmniRoute)

Documented variants (3.8.5x docs): `auto`, `auto/coding`, `auto/fast`, `auto/cheap`, `auto/subscription` (503 if no subscription is connected), `auto/thrifty`, `auto/offline`, `auto/smart`, `auto/lkgp` (last known good provider), `auto/chaos` (parallel panel), and `auto/<category>[:<tier>]` such as `auto/coding:fast`, `auto/reasoning:pro`, `auto/vision`, `auto/multimodal:free`.

A live 3.8.54 server listed `auto/best-coding`, `auto/best-fast`, `auto/cheap` and `auto/best-free` instead. Names differ between versions, so list `auto/*` before choosing.

Cautions:
- `auto` may fall back to free providers that train on prompts. Don't send sensitive data through `auto/*` unless the user has confirmed the pool.
- `auto/best-free` timed out on the test server. Generic free pools can be slow when free providers are rate-limited.
- A key can be blocked from auto combos (`allowAutoCombos: false`).

## User combos

Admins build combos in the dashboard, for example a free combo with a tested model plus a fallback provider. A combo someone tested is usually more reliable than a generic `auto/*` variant. On the test server, a tested free combo answered while `auto/best-free` timed out.

- See combos: `oz_models` lists them (often `owned_by: "combo"`). `omniroute_list_combos` shows members and strategy but needs the optional management key.
- `omniroute_best_combo_for_task` recommends a combo for a task type.
- `omniroute_simulate_route` answered "No matching combo found" for a working user combo on 3.8.55; don't treat that as proof the combo is broken.
- If you can't see a combo's members, assume it may include providers that train on prompts.

## Fallbacks and timeouts

- The bridge has a default model and a fallback list set by the user (`OZ_DEFAULT_MODEL`, `OZ_FALLBACK_MODELS`). `oz_chat` tries them in order and reports which failed.
- Chat calls can take more than 15 s; `auto` more. The bridge allows at least 120 s.
- On timeout, try a specific `provider/model` or a tested combo rather than the same `auto` variant again.

## Free models that worked on the test server

From a test on 2026-12-18 with no Kilo account (secondary; the free set rotates):

| Model id | Chat | Tools |
|---|---|---|
| `kilocode/kilo-auto/free` | yes | yes |
| `kilocode/openrouter/free` | yes | yes |
| `kilocode/nvidia/nemotron-3-ultra-550b-a55b:free` | yes | yes |
| `kilocode/nvidia/nemotron-3.5-super-vl:free` | yes | yes |
| `kilocode/nvidia/nemotron-3.5-lightning:free` | yes | yes |
| `kilocode/upstage/solar-mini-4-5-free` | yes | yes |
| `kilocode/recursive/flint-v1.1:free` | yes | yes |
| `kilocode/stealth/glyph-cluster` | yes | yes |
| `kilocode/scaledown/toolcall:free` | only with tools in the request | not tested |
| `aihorde/koboldcpp/Llama-3.2-3B-Instruct` | yes | no |

All Kilo and NVIDIA routes above may train on prompts. Groq, Cloudflare, Gemini and NVIDIA need the admin to add an account key on the server.

## Picking a model for a job

| Job | Prefer | Avoid |
|---|---|---|
| Confidential or proprietary code | Paid or subscription route; Groq or Cloudflare for small jobs | NVIDIA, Kilo, Gemini free, Mistral free, OpenRouter free and stealth, Lucidity, onomeo, unknown combos |
| Tool-heavy coding loop | Paid or subscription model | Cloudflare, AI Horde, any tier with ≤ 200 requests/day |
| Cheap helper (titles, summaries, classification) | Cloudflare 8B, Groq `gpt-oss-20b` low, Gemini Flash-Lite low | Reasoning models with small `max_tokens` |
| Hard problem on a free tier | Groq `gpt-oss-120b` high, `max_tokens` ≥ 8192, within 200K tokens/day | Models whose thinking fills a tiny cap |
| Long-context reading | Gemini Flash or Pro (non-confidential on free tier) | Cloudflare, Groq |
| Second opinion | A different model family from yours | The same model you are |

## Non-OmniRoute gateways

`oz_chat` and `oz_models` work with any OpenAI-compatible gateway (LiteLLM, OpenRouter, a vLLM server). Model ids then follow that gateway's naming; there are no `auto/*` combos unless the gateway defines them. Privacy and quirk rules still follow the upstream provider.
