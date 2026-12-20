/**
 * Finds key-like strings in text. Used before a local file is sent to a model (refuse) and
 * before a work log is written (strip). Findings name the kind and the line, never the value.
 */
import { KEY_SHAPES, NAMED_SECRETS } from "./keypatterns.js";
import { redactSecrets } from "./log.js";

const KEY_PATTERNS = [...KEY_SHAPES, ...NAMED_SECRETS];

export interface KeyHit {
  kind: string;
  line: number;
}

/** Every key-like string in text, by kind and line number. */
export function findKeys(text: string): KeyHit[] {
  const hits: KeyHit[] = [];
  const lineAt = (i: number) => text.slice(0, i).split("\n").length;
  for (const p of KEY_PATTERNS) for (const m of text.matchAll(p.re)) hits.push({ kind: p.name, line: lineAt(m.index) });
  if (!hits.length && redactSecrets(text) !== text) {
    const line = text.split("\n").findIndex((l) => redactSecrets(l) !== l) + 1;
    hits.push({ kind: "one of this plugin's own keys", line: line || 1 });
  }
  return hits.sort((a, b) => a.line - b.line);
}

export const REMOVED = "[removed: looked like a key]";

/** Replace key-like strings. Returns the text and how many were replaced. */
export function stripKeys(text: string): { text: string; removed: number } {
  let removed = 0;
  let out = text;
  for (const p of KEY_PATTERNS) {
    out = out.replace(p.re, () => {
      removed++;
      return REMOVED;
    });
  }
  const own = redactSecrets(out);
  if (own !== out) {
    removed++;
    out = own;
  }
  return { text: out, removed };
}
