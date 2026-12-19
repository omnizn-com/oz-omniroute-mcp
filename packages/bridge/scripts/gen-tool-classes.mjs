// Writes docs/tool-classes.md from the built classify module. Run after `npm run build`.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderToolClassesMarkdown } from "../dist/classify.js";

const out = fileURLToPath(new URL("../../../docs/tool-classes.md", import.meta.url));
writeFileSync(out, renderToolClassesMarkdown());
process.stderr.write(`wrote ${out}\n`);
