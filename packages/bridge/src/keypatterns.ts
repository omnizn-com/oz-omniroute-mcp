/**
 * Shapes of real credentials. Each regular expression is global.
 * scripts/export-public.mjs keeps its own copy, because it runs without a build;
 * files.test.ts checks that both find the same samples.
 */
export interface KeyPattern {
  name: string;
  re: RegExp;
}

/** Known key formats: safe to mask in any text. */
export const KEY_SHAPES: readonly KeyPattern[] = [
  { name: "private key", re: /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----|$)/g },
  { name: "API key", re: /\b(?:sk|oma|omr)-[A-Za-z0-9_-]{16,}/g },
  { name: "provider key", re: /\b(?:gsk_|hf_|nvapi-|csk-|xai-)[A-Za-z0-9_-]{20,}/g },
  { name: "Google key", re: /\bAIza[A-Za-z0-9_-]{30,}|\bGOCSPX-[A-Za-z0-9_-]{20,}|\bya29\.[A-Za-z0-9_-]{20,}/g },
  { name: "GitHub token", re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}/g },
  { name: "GitLab token", re: /\bglpat-[A-Za-z0-9_-]{20,}/g },
  { name: "package registry token", re: /\bnpm_[A-Za-z0-9]{30,}|\bpypi-[A-Za-z0-9_-]{40,}/g },
  { name: "Stripe key", re: /\b[sr]k_(?:live|test)_[A-Za-z0-9]{16,}/g },
  { name: "SendGrid key", re: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/g },
  { name: "Slack token", re: /\bxox[a-z]-[A-Za-z0-9-]{10,}/g },
  { name: "AWS access key", re: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g },
  { name: "JSON web token", re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g },
  // At least one digit, so prose such as "bearer authentication/authorization" passes.
  { name: "bearer token", re: /\bBearer[ \t]+(?=[A-Za-z._~+/-]*\d)[A-Za-z0-9._~+/-]{20,}=*/gi },
  { name: "password in a URL", re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@"'<>]+:[^\s/@"'<>${}]{3,}@/gi },
];

/** Secrets known only by the name in front of them. Used where a false hit costs little. */
export const NAMED_SECRETS: readonly KeyPattern[] = [
  // name = "value": the value must hold a letter and a digit, so "your-api-key-here" passes.
  {
    name: "quoted secret",
    re: /\b[\w-]*(?:api[_-]?key|secret|token|passw(?:or)?d)["']?\s*[:=]\s*(["'])(?=[^"'\s]*[A-Za-z])(?=[^"'\s]*\d)[^"'\s${}<>]{12,}\1/gi,
  },
  // A whole line such as PASSWORD=value or "api_key: value" in an env, INI or YAML file. Two digits, so most code passes.
  {
    name: "unquoted secret",
    re: /^[ \t]*(?:export[ \t]+|-[ \t]+)?[\w.-]*(?:api[_-]?key|secret|token|passw(?:or)?d)(?:=|:[ \t]+)(?=\S*[A-Za-z])(?=\S*\d\S*\d)[A-Za-z0-9+/_=.~!@#%^&*-]{12,}[ \t]*\r?$/gim,
  },
];
