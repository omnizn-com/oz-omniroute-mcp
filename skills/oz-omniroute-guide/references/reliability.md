# Reliability: retries, fallback, reasoning replies, JSON

Sources: LiteLLM reliability and routing docs (https://docs.litellm.ai/docs/router/learn/reliability), OpenRouter limits (https://openrouter.ai/docs/api-reference/limits) and OpenRouter's structured-output guide (https://openrouter.ai/blog/tutorials/structured-output-llm/), all read 2026-12-19. The rules are general; the bridge behaviour is this plugin's.

## One retry layer

- `oz_chat` already falls back through the user's configured models. When a reply ends with `finish_reason: length`, it retries once with more tokens and `reasoning_effort: low`.
- Do not wrap your own retry loop around `oz_chat`. Stacked retries multiply calls and burn free quota.
- Do not retry a call that is still running.

## OmniRoute may swap the model

- When the requested model's provider fails, OmniRoute can answer with another model. `oz_chat` then starts its reply with "Requested ... failed on the server; OmniRoute served ... instead." Tell the user which model answered.
- The prompt has then already gone to the other provider. Judge privacy for both: [privacy.md](privacy.md).
- "Provider returned error" means the provider refused the call. The connection is fine: use another model, not `oz_status`.

## Rate limits (HTTP 429)

1. If the response has `Retry-After` (or `retry-after`, `X-RateLimit-Reset`), wait that long. Cap the wait at one minute, then tell the user.
2. Without a header, back off exponentially with jitter: start near half a second, double each time, cap at about eight seconds. Stop after three tries.
3. Do not retry most other 4xx errors. Retry only 408, 409 and 429. Fix 400, 401, 403 and 404 instead.
4. On a daily cap, stop. Do not switch to a may-train provider to continue.
5. OpenRouter can return 402 on free models when the account balance is negative. Retrying will not help.

## Fallback design

- Order fallbacks from preferred to last resort. Every fallback must meet the same privacy level as the first choice.
- A context-length error should go straight to a longer-context model, not to a retry.
- Prefer a tested user combo over `auto/*`. Combos can hide may-train members.
- After a fallback, say which model answered.

## Reasoning models and empty replies

- Reasoning tokens share the `max_tokens` budget. Set it high enough: see [providers.md](providers.md).
- Check `finish_reason` first:
  - `stop`: normal.
  - `length`: budget ran out. Raise `max_tokens` or lower `reasoning_effort`.
  - `content_filter` or `SAFETY`: a safety block. Rephrase or use another provider.
- If `content` is empty or null, read `reasoning_content` or `reasoning`. Do not report an empty answer as the model's answer.

## Tool calls and JSON

- Validate every structured reply against the schema you need, even with strict schema mode. JSON mode guarantees valid JSON, not the right shape.
- Check `finish_reason` before parsing. A `length` reply is cut and will not parse.
- Test tool support per endpoint with one small call before a batch. Free and small models often break tool schemas.
- For Gemini-family targets, drop `$schema` and `additionalProperties`, and give parameter-less tools one optional property.
- On a parse failure, retry once with the error message in the prompt. Then fall back or do the work yourself.
