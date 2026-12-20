# Installed skills

OmniRoute 3.8.55 cannot return an installed skill's text over MCP: its `skill_*` tools fail with "Handler not found". So the bridge reads skills from the server's **Local Corpus** folder. `scripts/build-skills-corpus.py` in this repository builds such a folder.

**Server side (admin, once):** set a Local Corpus root in OmniRoute (**Settings**, **Context Sources**) to a folder holding one folder per skill plus, at the root, `index.json` (and `INDEX.md` as a fallback). Give the key the agents use for MCP (the API key or a separate MCP key) the `read:local-corpus` scope.

```json
[{ "slug": "cloudflare", "name": "cloudflare", "description": "…", "source": "https://github.com/…", "commit": "…",
   "skillPath": "cloudflare/SKILL.md", "skillLines": 120, "files": ["cloudflare/SKILL.md", "cloudflare/references/x.md"],
   "excluded": [{ "path": "cloudflare/scripts/a.cjs", "reason": "file type not served" }], "risk": "medium", "riskNotes": ["…"] }]
```

`files` and `excluded` may be relative to the corpus root or to the skill folder. Without `index.json`, the bridge parses `INDEX.md` (`##` headings or table rows that link to a `SKILL.md`).

**What agents get** (read class; listed in every profile except `none`, when the catalog has at least one skill):

| | |
|---|---|
| `oz_skill_list {filter?}` | slug, name, description, risk, number of linked files. Filter: case-insensitive text in name, slug or description. |
| `oz_skill_read {skill, file?, startLine?, endLine?}` | the whole SKILL.md (or a listed linked file), paged through `local_corpus_read` (400 lines per call) up to 2,000 lines / 200 KB per answer, with the exact call to continue. `skill` matches slug or name case-insensitively; a miss suggests the closest slugs. Only files listed in the index for that skill can be read (no `..`, no absolute paths). The answer starts with source, commit, risk and a note that this is third-party text whose scripts must not run without the user's OK. |
| `oz_skill__<slug>` (only with `OZ_SKILL_TOOLS=per-skill`) | one tool per skill, described by the skill's real description (≤300 characters); returns the same as `oz_skill_read`. |
| MCP prompts | one per skill, named by slug; `prompts/get` returns the SKILL.md. Not in Claude Desktop, which only runs prompts that the extension declares in advance: ask for a skill in words there. |
| MCP resources | `oz-skill://<slug>/<path>` for every listed file, plus the template `oz-skill://{slug}/{+path}`. |

**Catalog vs per-skill:** `catalog` costs two tool definitions whatever the number of skills; the agent has to call `oz_skill_list` to see what exists (the server instructions tell it to). `per-skill` puts every skill's name and description in the tool list, so the agent sees them without a call, at roughly 100 to 150 tokens per skill on every request; with dozens of skills it crowds the tool list (some clients cap tools at ~100). Use `per-skill` for a handful of skills and agents that ignore server instructions.

**Order of sources:** on OmniRoute 3.8.56 or later, `skill_<name>` returns the SKILL.md text (needs `execute:skills`); the bridge tries it once per skill for a whole-SKILL.md read, remembers the result, and falls back to the corpus when it fails or the text was cut at 32,000 characters. Linked files and line ranges always come from the corpus. The catalog is cached for 5 minutes and re-read when the server's tool list changes. Deny globs apply: `OZ_TOOL_DENY=local_corpus_read` stops the bridge reading the corpus.

Without a corpus or working `skill_*` tools, the skill tools, prompts and resources are not listed; calling a skill tool anyway explains what the server admin has to set up.
