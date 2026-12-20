# Own a task through the gateway

One agent owns the task. Models on the gateway do the work. The owner plans, reviews, asks for corrections and answers for the result.

## Contents
- When to use it
- Steps
- Corrections
- Files
- Work log
- Per platform

## When to use it

- Use it for a task that needs several rounds: research with a written result, a long document, a review from several angles, a large batch with checks.
- Do not use it for one question to one model. Call `oz_chat` directly.
- It saves most when the thinking and writing are the costly part. The owner still spends its own tokens on planning and review.

## Steps

1. Restate the task as requirements that can be checked. Ask the user about anything essential that is missing.
2. Start the work log.
3. Split the task into parts that stand alone. Keep the parts that need local tools, the user's decision or careful judgement.
4. Pick a model and the lowest sufficient `reasoning_effort` per part: [model-choice.md](model-choice.md). Name the model in every call.
5. Check where each part will go before you send it: [privacy.md](privacy.md). File contents count as part of the prompt.
6. Send the parts with `oz_chat`. Run independent parts in parallel only within the limits: [limits.md](limits.md).
7. Review each result against the requirements and correct it.
8. Check the whole result against every requirement. Say which ones are not met.
9. Record the result in the work log: append a `## Result` section with the full final result, or with the path of the file that holds it. A note that the work is done does not count. Read the log back to check.
10. Return a short summary: the result or its file paths, models used, open points, and the path of the work log.

## Corrections

- Every `oz_chat` answer has a `conversation_id`. Pass it with a new `prompt` that says exactly what to change. Do not paste the earlier text again.
- The whole history is sent on every turn, so it counts against token limits. Start a new conversation for a new part.
- Changing `model` inside a conversation sends the history, with any files in it, to the new provider. Check the privacy rules again first.
- After two failed corrections, use another model or do the part yourself.
- Conversations live in the plugin's memory. They end with the session or after they sit idle, so write results and decisions to the work log.
- Pass `end: true` when a conversation is finished.

## Files

- `input_files` sends local text files without passing them through your context. `output_file` saves the reply and returns a short preview.
- You have not read a file you send this way. Know what it holds before you send it to a provider that may train on prompts.
- The plugin reads and writes only inside the project folder, or the folders the user set in `OZ_FILE_ROOTS`. It refuses names that often hold secrets, files with key-like text, binary files and large files. That check finds known key shapes only; it does not find customer or personal data.
- When a file is refused, tell the user. Do not copy its text into the prompt to get around the rule.
- Read what you need from an output file before you rely on it. A preview is not a review.

## Work log

One Markdown file per task, so research and decisions are not lost when a session or subagent ends: `<project>/.oz-work/YYYY-MM-DD-<task-slug>.md`. Use `oz_worklog` (`append`, `read`, `list`). It adds `.oz-work/` to the project's `.gitignore` in a git repository. Without the tool, write the file yourself and add `.oz-work/` to `.gitignore` before the first write.

Log as you go, not only at the end:

- The task and its requirements.
- Model and effort used for each step.
- Key decisions and why.
- Sources, with links.
- **The result itself**, or the paths of the files that hold it, under `## Result`. Never leave this out: the log has to be useful when the chat is gone.
- Open points.

Before you report the task as done, every line must be true:

- [ ] Every requirement checked
- [ ] Model and effort logged for each step
- [ ] Result recorded in the log

Never write keys, secrets, credentials, customer data or personal data. Summarise prompts instead of copying them. The tool removes key-like text, but it cannot recognise customer or personal data.

The files stay until the user deletes them. List them at the end of the task.

## Per platform

- **Claude Code:** the plugin ships a subagent, `gateway-task-owner`. Subagents can use the plugin's tools, so any other subagent can follow these steps too. A subagent cannot ask the user, so settle the privacy questions before you start it and tell it what the user agreed to.
- **Other agents with subagents:** give a subagent these steps if it can call the `oz-omniroute` tools.
- **Agents without subagents:** follow the same steps in the main session.
