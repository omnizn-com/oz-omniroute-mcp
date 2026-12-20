---
description: Test the OmniRoute connection, models, chat, skills and gateway tools, with one PASS or FAIL line for each
argument-hint: "[model id]"
allowed-tools: {{selftest}}
---

Call the `{{selftest}}` tool once. If a model id follows this sentence, pass it as `model`: $ARGUMENTS

Copy the whole result to the user word for word, in a code block, starting with the version line. Do not run checks of your own, call other tools, or turn the result into a table or summary. If a check failed, repeat the fix it gives in one sentence. Do not run the failed checks again yourself.
