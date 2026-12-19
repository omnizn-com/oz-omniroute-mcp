// Shared by the V2 plugin and the installer. Mirrors the bridge's URL derivation (one server
// address gives the API URL, and an edited URL wins) and its setting names (brand.json envPrefix).
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { BRAND } from "../../brand.mjs";

export const isPlaceholder = (t) => /^\s*(\$\{[^}]*\}|\{env:[^}]*\}|\{\{[^}]*\}\})\s*$/.test(t);

/** Empty strings, a lone "-" and unresolved placeholders count as unset. */
export function clean(v) {
  if (v === undefined || v === null) return undefined;
  const t = String(v).trim();
  return t === "" || t === "-" || isPlaceholder(t) ? undefined : t;
}

/** A bridge setting from the environment: envPrefix + suffix, e.g. "BASE_URL". */
export function envSetting(env, suffix) {
  return clean(env[BRAND.envPrefix + suffix]);
}

/** "192.168.1.10" -> http://192.168.1.10:20128 ; "host:1234" -> http://host:1234 ; URLs keep scheme. Trailing slash dropped. */
export function normalizeBase(input) {
  const v = clean(input);
  if (!v) return undefined;
  let s = v.replace(/\/+$/, "");
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    s = "http://" + s;
    if (!/:\d+(\/|$)/.test(s.replace(/^http:\/\//, ""))) s += ":20128";
  }
  return s;
}

function configRoot(env) {
  return process.platform === "win32" ? env.APPDATA || join(homedir(), "AppData", "Roaming") : env.XDG_CONFIG_HOME || join(homedir(), ".config");
}

/** The bridge config file: the CONFIG variable, else <root>/<configDir>/config.json. */
export function defaultConfigPath(env = process.env) {
  return envSetting(env, "CONFIG") ?? join(configRoot(env), BRAND.configDir, "config.json");
}

export function readConfigFile(env = process.env) {
  try {
    const p = defaultConfigPath(env);
    return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : {};
  } catch {
    return {};
  }
}

/** env -> bridge config file -> derived. Never returns key values for logging; callers must not log them. */
export function resolveSettings(env = process.env, file = readConfigFile(env)) {
  const base = normalizeBase(envSetting(env, "BASE_URL")) ?? normalizeBase(file.baseUrl);
  const proxyUrl = envSetting(env, "PROXY_URL") ?? clean(file.proxyUrl) ?? (base ? base + "/v1" : undefined);
  return { base, proxyUrl };
}
