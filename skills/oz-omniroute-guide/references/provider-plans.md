# Provider plans

The same provider can behave very differently by plan. Three examples, checked 2026-12-19:

- **Google Gemini.** A free Gemini API key (AI Studio, no billing) reaches the Flash models and Gemini 2.5 Pro with small limits, and Google may use its prompts to improve its products. A billed Gemini API project reaches more models, and its prompts are not used that way. A Google AI Pro or Ultra subscription reaches Gemini through Antigravity, with a quota that refreshes every five hours; a Pro plan included with another subscription may show fewer models.
- **OpenRouter.** `:free` models allow 50 requests a day on an account with less than $10 of lifetime credits, and 1,000 a day above that.
- **Cerebras.** The free trial is a $5 credit that ends after 30 days; the Developer plan has much higher per-minute limits and no daily cap.

So the agent needs the plan for each provider behind this OmniRoute server.

## Plans

| Plan | Meaning | Examples |
|---|---|---|
| `free` | A free tier, trial credit or free model, with no billing | Gemini API key without billing, Groq Free, OpenRouter `:free` under $10 credits, Cohere trial key, Mistral Experiment |
| `paid` | A billed API account | Gemini API Tier 1 to 3, Groq Developer, Cerebras Developer, Cohere production key, Gemini Code Assist Standard or Enterprise |
| `bundled` | A consumer or team subscription used through a client login, often included with another product | Google AI Pro or Ultra through Antigravity, Hugging Face PRO |
| `unknown` | Not known yet | Any provider the user has not described |

Rows per plan, with sources: [limits.md](limits.md) and [privacy.md](privacy.md).

## Where the plan comes from

`oz_profile` merges three sources, highest first:

1. **User:** an entry saved with `oz_profile_set` after the user stated or confirmed the plan.
2. **Setting:** the plugin's "Provider plans" setting (`OZ_PROVIDER_PLANS`), for example `google=bundled:Google AI Pro, groq=free`.
3. **Detected:** the provider appears in this key's model list. The plan stays `unknown`.

OmniRoute does not tell an API key which plan a provider connection is on (checked against OmniRoute 3.8.56). Never infer a plan from model names, prices or `:free` suffixes, and never record `paid` unless the user said so.

The profile is a file on the user's machine, one per server. It is never sent to the server. Never put keys or other secrets in any field.

## Asking the user

Ask once, at the start of gateway work, for every provider you plan to use whose plan is unknown. One question, for example:

> Which plan do you have with these providers on this server: Google Gemini, OpenRouter, Groq? For each: free tier, paid API account, or a subscription such as Google AI Pro (give its name if you know it).

Then save each answer with `oz_profile_set` (`provider`, `plan`, and `planName`, `models` or `notes` if the user gave them). If the user does not know, save nothing and treat the provider as free. Ask again only if the user says the plan changed, or a call fails in a way the saved plan does not explain (for example a model the plan should include is missing).

Provider ids are the prefixes in model ids. `gemini`, `antigravity`, `agy` and `gemini-cli` are saved as `google`; `kilocode` as `kilo`; `cloudflare-ai` as `cloudflare`. `github` (GitHub Copilot) is not `github-models`.

## How the plan changes the rules

| If the plan is | Privacy | Limits and models |
|---|---|---|
| `free` or `unknown` | Use the free row in [privacy.md](privacy.md). Free tiers are the most likely to train on prompts. | Use the free row in [limits.md](limits.md). Keep bulk work small. |
| `paid` | Use the paid row. If there is none, treat the provider as unknown. | Paid limits are higher; live values from `omniroute_check_quota` win. Spending costs the user money: say so before a large batch. |
| `bundled` | Use the bundled row. Consumer plans often do not state whether they train; treat those as unknown. | Quota refreshes on the plan's schedule. Check `oz_models` for the models the plan really gives; bundled plans can list fewer. Respect the client's terms: Antigravity logins must not serve shared gateways. |

The bridge's `limits apply` command uses the free rows unless given `--plan paid` or `--plan bundled`.

## Checking a fact

Each row links to a provider page, for example <https://github.com/omnizn-com/oz-omniroute-mcp/blob/main/docs/providers/google.md>. The pages are generated from the same data and published with the repository, so they can be newer than this copy of the skill. Read the page when:

- the row's `checked` date is more than 45 days old, or
- the user's plan has no row, or differs from the row you would use.

Then open the row's Verify link on the provider's own site. If the facts there differ, tell the user, follow the stricter reading, and suggest reporting it at <https://github.com/omnizn-com/oz-omniroute-mcp/issues>.
