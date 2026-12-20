#!/usr/bin/env node
/**
 * The bridge CLI. In `serve`, stdout carries MCP: nothing else may print there.
 */
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { loadConfig } from "./config.js";
import { formatReport, formatReportJson, runDoctor } from "./doctor.js";
import { applyLimits, formatLimitsTable, loadLimits } from "./limits.js";
import { log, redact, setLogLevel } from "./log.js";
import { formatSelftest, runSelftest } from "./selftest.js";
import { Bridge, serve } from "./server.js";
import { runSetup } from "./setup.js";
import { VERSION } from "./version.js";
import { BRAND, BRIDGE_NAME, CHAT_TOOL_NAME, CONFIG_DIR, DISPLAY_NAME, MADE_BY, envName } from "./brand.js";
import { NEEDS_MANAGE_KEY } from "./classify.js";

const B = BRIDGE_NAME;
const E = (suffix: string) => envName(suffix).padEnd(36);

export const HELP = `${B} ${VERSION}: ${DISPLAY_NAME}, ${MADE_BY}.
MCP bridge and CLI for an OmniRoute server: its LLM proxy (OpenAI-compatible /v1) and its MCP gateway.
${BRAND.compatibility} ${BRAND.disclaimer}

Usage:
  ${B} serve [--config <file>]          stdio MCP server (what agents run)
  ${B} doctor [--json] [--config <file>] check URLs, keys, transport, tools
  ${B} selftest [--model <id>] [--json] [--config <file>] one PASS or FAIL line per feature; sends one short prompt
  ${B} setup [options]                  ask for server + keys, test, save config
  ${B} limits show [--provider <p>] [--file <limits.json>] [--json]
  ${B} limits apply --connection <id> --provider <p> [--model <m>] [--plan free|paid|bundled] [--file <f>] [--base-url <url>] [--yes]
  ${B} version | help

setup options:
  --non-interactive   no prompts; needs --base-url or ${envName("BASE_URL")}
  --base-url, --proxy-url, --mcp-url, --sse-url, --mcp-mode auto|stream|sse
  --profile read|standard|admin|full, --default-model <id>, --fallback-models <a,b>
  --keys-stdin        read ${envName("API_KEY")}=… / ${envName("MCP_KEY")}=… / ${envName("MANAGE_KEY")}=… lines from stdin
  --no-doctor, --dry-run, --print-env [--reveal-keys]
Keys are never accepted as arguments: use the prompts, environment variables or --keys-stdin.

Keys:
  API key (${envName("API_KEY")}): chat, model lists, and MCP unless a separate MCP key is set.
  Give it the mcp:connect scope and read scopes. Do not use a manage key.
  Separate MCP key (${envName("MCP_KEY")}): optional; blank reuses the API key.
  Management key (${envName("MANAGE_KEY")}): optional; only for ${[...NEEDS_MANAGE_KEY].join(", ")} and the details in omniroute_get_health
  and "limits apply". Never used for write tools.
  Key guide: ${BRAND.docsUrl}/API-KEYS.md

Environment (overrides the config file; empty values count as unset):
  ${E("BASE_URL")}server IP, IP:port or URL (a bare host gets http:// and port 20128)
  ${E("PROXY_URL")}default <base>/v1
  ${E("MCP_URL")}default <base>/api/mcp/stream
  ${E("SSE_URL")}default <base>/api/mcp/sse
  ${E("MCP_MODE")}auto (default) | stream | sse
  ${E("API_KEY")}API key: chat and models, and MCP unless a separate MCP key is set
  ${E("MCP_KEY")}optional separate MCP key (mcp:connect and read scopes)
  ${E("MANAGE_KEY")}optional management key (manage-only read tools, limits apply)
  ${E("TOOL_PROFILE")}read (default) | standard | admin | full | none
  ${E("TOOL_ALLOW")}globs to add, e.g. "omniroute_web_search,notion_*"
  ${E("TOOL_DENY")}globs to hide (always wins)
  ${E("TIMEOUT_MS")}per tool call and per chat model, default 120000
  ${E("CHAT_BUDGET_MS")}whole ${CHAT_TOOL_NAME} call incl. fallbacks, default 110000
  ${E("MAX_RESPONSE_BYTES")}largest MCP response / SSE message read, default 8388608
  ${E("MAX_RESULT_BYTES")}most tool-result text forwarded, default 262144
  ${E("DEFAULT_MODEL")}model for ${CHAT_TOOL_NAME}
  ${E("FALLBACK_MODELS")}comma list tried in order on timeout/5xx/429
  ${E("STRIP_ADDITIONAL_PROPERTIES")}1 to drop additionalProperties from tool schemas
  ${E("PROVIDER_PLANS")}your plan per provider, e.g. "google=paid, groq=free"
  ${E("FILE_ROOTS")}folders ${CHAT_TOOL_NAME} may read and write (comma or semicolon list), or off; default: the project folder
  ${E("FILE_MAX_BYTES")}largest input file, default 262144
  ${E("FILES_MAX_TOTAL")}all input files of one call, default 1048576
  ${E("SKILL_TOOLS")}catalog (default) | per-skill | off
  ${E("SHOW_UPSTREAM_SKILL_TOOLS")}auto (default) | show | hide
  ${E("SKILL_PROMPTS")}on (default) | off
  ${E("LOG_LEVEL")}error | warn | info (default) | debug   (stderr only)
  ${E("CONFIG")}config file path
Config file: %APPDATA%\\${CONFIG_DIR}\\config.json (Windows), $XDG_CONFIG_HOME or ~/.config/${CONFIG_DIR}/config.json.

Help: ${BRAND.helpUrl}
Issues: ${BRAND.repository}/issues
`;

const KEY_ARG = /^--?(proxy-?key|mcp-?key|manage-?key|api-?key|key|token|secret)(=|$)/i;

export async function main(argv: string[]): Promise<number> {
  const bad = argv.find((a) => KEY_ARG.test(a));
  if (bad) {
    process.stderr.write(`Refusing "${bad.split("=")[0]}": keys are never taken as arguments (they would be visible in the process list). Use env variables, the setup prompts or --keys-stdin.\n`);
    return 2;
  }
  const [cmd, ...rest] = argv;
  switch (cmd) {
    case "serve": {
      const { values } = parseArgs({ args: rest, options: { config: { type: "string" } }, strict: true });
      const loaded = loadConfig({ configPath: values.config });
      await serve(loaded);
      return -1; // keep running
    }
    case "doctor": {
      const { values } = parseArgs({ args: rest, options: { config: { type: "string" }, json: { type: "boolean" } }, strict: true });
      const loaded = loadConfig({ configPath: values.config });
      setLogLevel(loaded.config.logLevel ?? "warn");
      const report = await runDoctor(loaded);
      process.stdout.write((values.json ? formatReportJson(report) : formatReport(report)) + "\n");
      return report.ok ? 0 : 1;
    }
    case "selftest": {
      const { values } = parseArgs({ args: rest, options: { config: { type: "string" }, json: { type: "boolean" }, model: { type: "string" } }, strict: true });
      const loaded = loadConfig({ configPath: values.config });
      setLogLevel(loaded.config.logLevel ?? "error");
      const bridge = new Bridge(loaded);
      try {
        const report = await runSelftest(bridge, { model: values.model });
        process.stdout.write((values.json ? redact(JSON.stringify(report, null, 2)) : formatSelftest(report)) + "\n");
        return report.ok ? 0 : 1;
      } finally {
        await bridge.upstream?.close().catch(() => undefined);
        await bridge.manageUpstream?.close().catch(() => undefined);
      }
    }
    case "setup": {
      const { values } = parseArgs({
        args: rest,
        strict: true,
        options: {
          config: { type: "string" },
          "non-interactive": { type: "boolean" },
          "base-url": { type: "string" },
          "proxy-url": { type: "string" },
          "mcp-url": { type: "string" },
          "sse-url": { type: "string" },
          "mcp-mode": { type: "string" },
          profile: { type: "string" },
          "default-model": { type: "string" },
          "fallback-models": { type: "string" },
          "keys-stdin": { type: "boolean" },
          "no-doctor": { type: "boolean" },
          "dry-run": { type: "boolean" },
          "print-env": { type: "boolean" },
          "reveal-keys": { type: "boolean" },
        },
      });
      return runSetup({
        configPath: values.config,
        nonInteractive: values["non-interactive"],
        baseUrl: values["base-url"],
        proxyUrl: values["proxy-url"],
        mcpUrl: values["mcp-url"],
        sseUrl: values["sse-url"],
        mcpMode: values["mcp-mode"],
        profile: values.profile,
        defaultModel: values["default-model"],
        fallbackModels: values["fallback-models"],
        keysStdin: values["keys-stdin"],
        noDoctor: values["no-doctor"],
        dryRun: values["dry-run"],
        printEnv: values["print-env"],
        revealKeys: values["reveal-keys"],
      });
    }
    case "limits": {
      const [sub, ...lrest] = rest;
      const { values } = parseArgs({
        args: lrest,
        strict: true,
        options: {
          file: { type: "string" },
          provider: { type: "string" },
          model: { type: "string" },
          plan: { type: "string" },
          connection: { type: "string" },
          "base-url": { type: "string" },
          yes: { type: "boolean" },
          json: { type: "boolean" },
        },
      });
      if (sub === "show") {
        const { entries, error, path } = loadLimits(values.file);
        if (error) {
          process.stdout.write(error + "\n");
          return entries.length ? 0 : 1;
        }
        const list = values.provider ? entries.filter((e) => e.provider.toLowerCase() === values.provider!.toLowerCase()) : entries;
        process.stdout.write(values.json ? JSON.stringify(list, null, 2) + "\n" : `Limits from ${path}\n\n${formatLimitsTable(list)}\n`);
        return 0;
      }
      if (sub === "apply") {
        if (!values.connection || !values.provider) {
          process.stderr.write("limits apply needs --connection <id> and --provider <name>.\n");
          return 2;
        }
        return applyLimits({ connection: values.connection, provider: values.provider, model: values.model, plan: values.plan, file: values.file, yes: values.yes, baseUrl: values["base-url"] });
      }
      process.stderr.write(`Usage: ${BRIDGE_NAME} limits show|apply …\n`);
      return 2;
    }
    case "version":
    case "--version":
    case "-v":
      process.stdout.write(`${BRIDGE_NAME} ${VERSION} ${MADE_BY}\n`);
      return 0;
    case undefined:
    case "help":
    case "--help":
    case "-h":
      process.stdout.write(HELP);
      return 0;
    default:
      process.stderr.write(`Unknown command "${cmd}".\n\n${HELP}`);
      return 2;
  }
}

const invokedDirectly = (() => {
  try {
    const arg = process.argv[1];
    return Boolean(arg) && realpathSync(arg) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (invokedDirectly) {
  main(process.argv.slice(2)).then(
    (code) => {
      if (code >= 0) process.exitCode = code;
    },
    (err: Error) => {
      log.error(err.message);
      process.exitCode = 1;
    },
  );
}
