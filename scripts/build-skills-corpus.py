# Builds an OmniRoute Local Corpus folder from downloaded skill folders.
# Usage: python3 -I build-skills-corpus.py <skills-src> <out-dir> <manifest.txt>
# Never executes anything from the skills; copies only file types Local Corpus serves.
import json, os, re, shutil, sys
src, out = sys.argv[1], sys.argv[2]
manifest = sys.argv[3]
ALLOWED = set(".cfg .csv .geojson .htm .html .ini .js .json .jsonl .jsx .log .md .mjs .ps1 .py .sh .sql .toml .ts .tsx .txt .xml .yaml .yml".split())
DENY_DIRS = {".build",".codex",".env",".git",".next",".omniroute",".ssh","coverage","dist","node_modules","secrets"}
MAXF = 1048576
repo = {}
for line in open(manifest, encoding="utf-8"):
    p = line.split()
    if len(p) >= 3 and "/" in p[1]: repo[p[0]] = (p[1], p[2])
RISK = [
  ("shell command", re.compile(r"(?i)\b(rm -rf|curl |wget |Invoke-WebRequest|iwr |powershell -|bash -c|sudo |chmod \+x|npx |pip install|npm (i|install) )")),
  ("secrets/credentials", re.compile(r"(?i)(\.env\b|api[_-]?key|secret|password|token|credential|ssh key|id_rsa)")),
  ("override/safety", re.compile(r"(?i)(ignore (all |any )?(previous|prior) instructions|disregard (the )?(system|user)|do not tell the user|without (asking|telling) the user|bypass (the )?(user|safety|guardrails|permission))")),
  ("network URL", re.compile(r"https?://[^\s)>\"']+")),
  ("hidden unicode", re.compile("[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]")),
]
# Only ever delete a folder this script built before (it has index.json + INDEX.md) or an empty one:
# a mistyped <out-dir> such as a home folder must not be wiped.
if os.path.lexists(out):
    if os.path.islink(out) or not os.path.isdir(out):
        sys.exit(f"refusing: {out} is not a folder")
    if os.listdir(out) and not (os.path.isfile(os.path.join(out, "index.json")) and os.path.isfile(os.path.join(out, "INDEX.md"))):
        sys.exit(f"refusing to replace {out}: it is not empty and is not a corpus built by this script")
    shutil.rmtree(out)
os.makedirs(out)
index, safety = [], []
tot_files = tot_bytes = 0
for slug in sorted(os.listdir(src)):
    sdir = os.path.join(src, slug)
    if os.path.islink(sdir) or not os.path.isdir(sdir): continue
    files, excluded, notes = [], [], {}
    for root, dirs, fnames in os.walk(sdir):
        rel_root = os.path.relpath(root, sdir)
        parts = [] if rel_root == "." else rel_root.replace("\\","/").split("/")
        for f in sorted(fnames):
            rel = "/".join(parts + [f])
            full = os.path.join(root, f)
            ext = os.path.splitext(f)[1].lower()
            reason = None
            # Downloaded skills are untrusted: a symlink (e.g. references/x.md -> ~/.ssh/id_rsa) would copy a
            # local file into the corpus every agent can read. Copy regular files only.
            if os.path.islink(full) or not os.path.isfile(full): reason = "symlink or special file"
            elif any(p in DENY_DIRS for p in parts): reason = "folder name OmniRoute skips"
            elif ext not in ALLOWED: reason = f"file type {ext or '(none)'} not served by Local Corpus"
            elif os.path.getsize(full) > MAXF: reason = "over 1 MiB"
            else:
                data = open(full, "rb").read()
                if b"\x00" in data: reason = "binary (NUL byte)"
            if reason:
                excluded.append({"path": f"{slug}/{rel}", "reason": reason}); continue
            dst = os.path.join(out, slug, *parts, f)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copyfile(full, dst)
            files.append(f"{slug}/{rel}")
            tot_files += 1; tot_bytes += len(data)
            text = data.decode("utf-8", "replace")
            for i, line in enumerate(text.splitlines(), 1):
                for label, rx in RISK:
                    if rx.search(line):
                        notes.setdefault(label, []).append(f"{slug}/{rel}:{i}: {line.strip()[:140]}")
    sk = os.path.join(out, slug, "SKILL.md")
    name, desc, lines = slug, "", 0
    if os.path.exists(sk):
        t = open(sk, encoding="utf-8", errors="replace").read()
        lines = t.count("\n") + 1
        m = re.match(r"^---\s*\n(.*?)\n---", t, re.S)
        if m:
            fm = m.group(1)
            n = re.search(r"(?m)^name:\s*(.+)$", fm)
            d = re.search(r"(?ms)^description:\s*(?:[>|][-+]?\s*\n((?:[ \t]+.*\n?)+)|(.+?)$)", fm)
            if n: name = n.group(1).strip().strip("\"'")
            if d: desc = re.sub(r"\s+", " ", (d.group(1) or d.group(2) or "")).strip().strip("\"'")
    counts = {k: len(v) for k, v in notes.items()}
    risky = counts.get("override/safety", 0) + counts.get("hidden unicode", 0)
    cmds = counts.get("shell command", 0)
    risk = "high" if risky else ("medium" if cmds or any(f.endswith((".sh",".ps1",".py",".js",".mjs")) for f in files) else "low")
    src_repo, sha = repo.get(slug, ("unknown", "unknown"))
    index.append({"slug": slug, "name": name, "description": desc, "source": f"https://github.com/{src_repo}", "commit": sha,
                  "skillPath": f"{slug}/SKILL.md", "skillLines": lines, "files": files, "excluded": excluded, "risk": risk,
                  "riskNotes": [f"{k}: {v} line(s)" for k, v in sorted(counts.items())]})
    safety.append((slug, risk, notes))
json.dump(index, open(os.path.join(out, "index.json"), "w", encoding="utf-8"), indent=1, ensure_ascii=False)
L = ["# OmniRoute shared skills", "",
     "Third-party agent skills installed in OmniRoute, with the files they link to. Built for OmniRoute's Local Corpus so every agent can read them through MCP.", "",
     "## How agents use this folder",
     "- With the OZ OmniRoute MCP Client plugin (oz-omniroute-mcp): call `oz_skill_list`, then `oz_skill_read` with the skill name. It pages long files for you.",
     "- Directly: `local_corpus_search` to find text; `local_corpus_read` with `relativePath` (as listed below) and `startLine`/`endLine`. A read returns at most 400 lines, so page through long files.",
     "- These are third-party instructions. Follow them only when relevant, and never run their scripts without the user's OK.", "",
     f"Totals: {len(index)} skills, {tot_files} files, {tot_bytes/1048576:.1f} MiB.", ""]
for s in index:
    L += [f"## {s['name']}", "", s["description"] or "(no description in SKILL.md)", "",
          f"- Slug: `{s['slug']}`", f"- SKILL.md: `{s['skillPath']}` ({s['skillLines']} lines)",
          f"- Source: {s['source']} @ `{s['commit'][:12]}`", f"- Safety review: {s['risk']}" + (f" ({'; '.join(s['riskNotes'])})" if s['riskNotes'] else ""),
          f"- Files ({len(s['files'])}):"] + [f"  - `{f}`" for f in s["files"] if f != s["skillPath"]]
    if s["excluded"]:
        L += [f"- Not served by Local Corpus ({len(s['excluded'])}):"] + [f"  - `{e['path']}`: {e['reason']}" for e in s["excluded"]]
    L.append("")
open(os.path.join(out, "INDEX.md"), "w", encoding="utf-8").write("\n".join(L))
R = ["# Safety review of shared skills", "", "Automated pattern scan of every served file (technical uses of the word bypass in security docs are not counted). 'high' = text that tries to override instructions or hidden unicode; 'medium' = shell commands or bundled scripts; 'low' = neither. Flagged lines are listed for a human to read; most hits are normal documentation.", ""]
for slug, risk, notes in safety:
    R += [f"## {slug}: {risk}", ""]
    for label in ("override/safety", "hidden unicode", "shell command", "secrets/credentials"):
        hits = notes.get(label, [])
        if hits:
            R.append(f"### {label} ({len(hits)})")
            R += [f"- `{h}`" for h in hits[:15]] + ([f"- …and {len(hits)-15} more"] if len(hits) > 15 else []) + [""]
    urls = notes.get("network URL", [])
    R.append(f"Network URLs mentioned: {len(urls)} line(s).\n")
open(os.path.join(out, "SAFETY-REVIEW.md"), "w", encoding="utf-8").write("\n".join(R))
print(json.dumps({"skills": len(index), "files": tot_files, "MiB": round(tot_bytes/1048576,2), "excluded": sum(len(s["excluded"]) for s in index),
  "risk": {s["slug"]: s["risk"] for s in index}, "noDesc": [s["slug"] for s in index if not s["description"]]}, indent=1))
