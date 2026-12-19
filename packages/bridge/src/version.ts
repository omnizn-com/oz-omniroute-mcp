import { readFileSync } from "node:fs";

// Set by scripts/bundle.mjs so the single-file bundle knows its version without package.json.
declare const __BRIDGE_VERSION__: string | undefined;

/** Package version, read from package.json next to dist/ or src/. */
function readVersion(): string {
  if (typeof __BRIDGE_VERSION__ === "string") return __BRIDGE_VERSION__;
  try {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version?: string };
    return pkg.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}

export const VERSION = readVersion();
