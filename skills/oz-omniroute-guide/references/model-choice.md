# Choosing a model for a job

Check what exists with `oz_models` first. The rows below name model types and examples, not guaranteed ids. Privacy rules in [privacy.md](privacy.md) come before any row here.

## Job table

| Job | Prefer | Avoid |
|---|---|---|
| Confidential or proprietary code | Paid or subscription route; Groq or Cloudflare for small jobs | Any may-train or unknown route (NVIDIA, Kilo, Gemini free, Mistral free, OpenRouter free and stealth, unknown combos) |
| Coding help, code review | A strong general or coding model on a paid route; Groq `gpt-oss-120b` with medium effort | Small free models; Cloudflare; AI Horde |
| Second opinion | A model from a different family than yours | The same model you run on |
| Titles, labels, commit messages, short summaries | Cloudflare `llama-3.1-8b`, Groq `gpt-oss-20b` low effort, Gemini Flash-Lite low effort | Reasoning models with a small `max_tokens` |
| Hard reasoning on a free tier | Groq `gpt-oss-120b` high effort, `max_tokens` 8,192 or more | Models whose thinking fills a small cap |
| Long document reading | Gemini Flash or Pro families (not for confidential text on the free tier) | Cloudflare (24,000-token context on its 70B model), Groq (8,000 TPM) |
| Tool calling | Paid models; Groq `gpt-oss`; Kilo free routes for non-sensitive smoke tests | AI Horde (no tools), Cloudflare (Beta) |
| Strict JSON output | Models and endpoints that support a JSON schema; validate every reply | Small free models without schema support |
| Bulk classification of non-sensitive items | Free routes with headroom, batched | One request per item |

## Model tier and effort per task

Use this when you split a job into parts. The job table above names examples and what to avoid.

| Task type | Model tier | Reasoning effort |
|---|---|---|
| Labels, extraction | Small, fast free model | low |
| Summaries | Mid-size free model; a long-context one if the text needs it | low |
| Code review, second opinion | Strongest available coding model, from a different family than yours for a second opinion | medium |
| Hard reasoning, planning | Strongest available reasoning model | high |

Free models are for content the privacy rules allow on them.

## Context-size traps

- Groq's per-minute token cap is smaller than many prompts. One 10,000-token prompt fails on its own (inferred from the 8,000 TPM limit).
- Cloudflare's 70B model has a 24,000-token context and a 256-token default output.
- Gemini thinking tokens count against `max_tokens`, so a long answer plus thinking needs a large cap.
- A combo can route to a member with a smaller context than the first one. If a long prompt fails, name a long-context model directly.

## Combos and `auto/*`

- A combo someone tested beats a generic `auto/*` variant. On the project's test server, a tested free combo answered while `auto/best-free` timed out.
- `auto/*` variant names differ between OmniRoute versions. List them; do not assume.
- See [omniroute-features.md](omniroute-features.md) for inspection tools.
