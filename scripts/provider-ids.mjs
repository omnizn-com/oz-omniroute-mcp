// Provider ids for the provider pages (docs/providers/<id>.md) and the plan profile.
// ALIASES must match PROVIDER_ALIASES in packages/bridge/src/profile.ts; a test compares them.
// Route ids in limits.json and privacy.json stay OmniRoute's own ids (gemini, kilocode,
// cloudflare-ai), because `limits apply` matches them against OmniRoute connections.

export const ALIASES = {
  gemini: "google",
  "gemini-api": "google",
  "gemini-cli": "google",
  "ai-studio": "google",
  aistudio: "google",
  "google-ai-studio": "google",
  antigravity: "google",
  agy: "google",
  kilocode: "kilo",
  "kilo-gateway": "kilo",
  kc: "kilo",
  "cloudflare-ai": "cloudflare",
  "workers-ai": "cloudflare",
  cf: "cloudflare",
  "gh-models": "github-models",
  "nvidia-nim": "nvidia",
  nim: "nvidia",
  hf: "huggingface",
  "hugging-face": "huggingface",
  "together-ai": "together",
  togetherai: "together",
  "z-ai": "zai",
  "z.ai": "zai",
  zhipu: "zai",
  dashscope: "alibaba",
  qwen: "alibaba",
  "alibaba-cloud": "alibaba",
  modelstudio: "alibaba",
  "mistral-ai": "mistral",
  "sambanova-cloud": "sambanova",
  "cohere-ai": "cohere",
};

/** Names shown on the provider pages. Ids not listed here are shown as is. */
export const DISPLAY_NAMES = {
  google: "Google Gemini",
  openrouter: "OpenRouter",
  groq: "Groq",
  nvidia: "NVIDIA API catalog (build.nvidia.com)",
  kilo: "Kilo",
  cloudflare: "Cloudflare Workers AI",
  cerebras: "Cerebras",
  mistral: "Mistral AI",
  "github-models": "GitHub Models",
  sambanova: "SambaNova Cloud",
  chutes: "Chutes",
  cohere: "Cohere",
  zai: "Z.AI (GLM)",
  aihorde: "AI Horde",
  huggingface: "Hugging Face Inference Providers",
  together: "Together AI",
  alibaba: "Alibaba Cloud Model Studio (Qwen)",
  deepseek: "DeepSeek",
};

/** Profile id of a route id: lower case, aliases resolved. */
export const profileId = (route) => {
  const t = String(route).trim().toLowerCase().replace(/\s+/g, "-");
  return ALIASES[t] ?? t;
};
