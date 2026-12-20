/** Names of bridge tools that have their own module. Kept apart so classify.ts can import them without a cycle. */
import { BRAND } from "./brand.js";

export const WORKLOG_TOOL_NAME = `${BRAND.toolPrefix}worklog`;
export const SELFTEST_TOOL_NAME = `${BRAND.toolPrefix}selftest`;
/** MCP prompt that asks the agent to run the self-test. */
export const SELFTEST_PROMPT_NAME = BRAND.selftestPrompt.name;
