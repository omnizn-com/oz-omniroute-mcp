# Model ids and discovery

Checked 2026-12-19 against OmniRoute 3.8.55 docs and a live server. Model names change weekly. Discover them before use. Which model fits which job: [model-choice.md](model-choice.md).

## Discovering models

| Way | Needs | Gives |
|---|---|---|
| `oz_models` | API key | Ids this key may call, with context length and capability flags where the gateway provides them |
| `omniroute_list_models_catalog` (OmniRoute) | `read:models` scope | Capabilities and prices. Paginated: pass the returned `cursor`. Filters: `provider`, `capability`, `query`, `mode`, `limit` |
| `omniroute_radar_catalog` (OmniRoute) | Management key | Radar's list of free offers, including ones not connected |
| `GET /v1/models` filters (OmniRoute) | API key | `?capability=`, `?min_context=`, `?kind=`, `?q=`, `?prefix=auto/` |

Model counts differ per key. A key can be limited to certain models or to combos only. A short list is a key setting, not an error.

## Kinds of model id

- `provider/model`: one provider, for example `groq/openai/gpt-oss-120b` or `kilocode/kilo-auto/free`. Provider quirks apply directly.
- `auto` and `auto/<variant>`: OmniRoute picks a model at request time. See [omniroute-features.md](omniroute-features.md).
- A combo name: a chain of models the admin configured.
- No-thinking variants: some models have a variant with thinking off. Look for them in the catalog.

## Fallbacks and timeouts

- The user sets a default model and a fallback list in the bridge settings (`OZ_DEFAULT_MODEL`, `OZ_FALLBACK_MODELS`). `oz_chat` tries them in order and reports which failed.
- Chat calls can take more than 15 seconds, `auto` combos longer. The bridge allows at least 120 seconds.
- On a timeout, try a specific `provider/model` or a tested combo, not the same `auto` variant again.

## Free routes that worked on the test server

Tested on 2026-12-18 with no Kilo account (secondary; the free set rotates):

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

Every Kilo and NVIDIA route above may train on prompts. Groq, Cloudflare, Gemini and NVIDIA need the admin to add an account key on the server.

## Other gateways

`oz_chat` and `oz_models` work with any OpenAI-compatible gateway, such as LiteLLM, OpenRouter or a vLLM server. Model ids then follow that gateway's naming, and there are no `auto/*` combos unless the gateway defines them. Privacy and quirk rules still follow the upstream provider.
