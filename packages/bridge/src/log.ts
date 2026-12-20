/**
 * Logging. In `serve`, stdout carries the MCP protocol, so every log line goes
 * to stderr. Secrets are redacted before anything is written.
 */
import { BRIDGE_NAME } from "./brand.js";
import { KEY_SHAPES } from "./keypatterns.js";

const secrets = new Set<string>();

/** Register a value (an API key) that must never appear in output. */
export function registerSecret(value: string | undefined): void {
  if (value && value.length >= 4) secrets.add(value);
}

/** Mask a key for display. Shows no characters at all: doctor output gets pasted into bug reports. */
export function maskKey(value: string | undefined): string {
  if (!value) return "(not set)";
  return "**** (set)";
}

/** A secret as it may be echoed back: raw, URL-encoded, or inside a JSON string. */
function secretForms(s: string): string[] {
  const forms = new Set([s]);
  try {
    forms.add(encodeURIComponent(s));
  } catch {
    /* lone surrogate */
  }
  forms.add(JSON.stringify(s).slice(1, -1));
  return [...forms].sort((a, b) => b.length - a.length);
}

/** Replace only the registered secrets (exact, URL-encoded or JSON-escaped). Safe on any output. */
export function redactSecrets(text: string): string {
  let out = text;
  for (const s of secrets) for (const f of secretForms(s)) if (out.includes(f)) out = out.split(f).join(maskKey(s));
  return out;
}

/** Remove registered secrets, bearer tokens and common key shapes from text. */
export function redact(text: string): string {
  let out = redactSecrets(text);
  out = out.replace(/(Bearer\s+)(?!\*{4})[^\s"',]+/gi, "$1****");
  out = out.replace(/\b(sk|oma|omr)-[A-Za-z0-9_-]{8,}/g, (m) => maskKey(m));
  for (const p of KEY_SHAPES) out = out.replace(p.re, "****");
  return out;
}

/** For tests. */
export function clearSecrets(): void {
  secrets.clear();
}

export type LogLevel = "error" | "warn" | "info" | "debug";
const ORDER: Record<LogLevel, number> = { error: 0, warn: 1, info: 2, debug: 3 };

let level: LogLevel = "info";
let sink: (line: string) => void = (line) => process.stderr.write(line + "\n");

export function setLogLevel(l: string | undefined): void {
  if (l && l in ORDER) level = l as LogLevel;
}

/** For tests. */
export function setLogSink(fn: (line: string) => void): void {
  sink = fn;
}

function emit(l: LogLevel, msg: string, extra?: unknown): void {
  if (ORDER[l] > ORDER[level]) return;
  let line = `[${BRIDGE_NAME}] ${l}: ${msg}`;
  if (extra !== undefined) {
    const detail = extra instanceof Error ? extra.message : typeof extra === "string" ? extra : safeJson(extra);
    line += ` ${detail}`;
  }
  sink(redact(line));
}

function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

export const log = {
  error: (m: string, e?: unknown) => emit("error", m, e),
  warn: (m: string, e?: unknown) => emit("warn", m, e),
  info: (m: string, e?: unknown) => emit("info", m, e),
  debug: (m: string, e?: unknown) => emit("debug", m, e),
};
