/**
 * Local file access for the chat and work-log tools. Every path is checked here:
 * it must resolve (links followed) inside an allowed folder, must not match the deny list,
 * and stays under the size caps. Nothing in this module talks to the server.
 */
import { closeSync, existsSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from "node:path";
import { envName } from "./brand.js";
import { findKeys } from "./keyscan.js";

/** Most files in one chat call. */
export const MAX_INPUT_FILES = 20;
/** Folder for work logs, under the first allowed folder. */
export const WORK_DIR = ".oz-work";

/** A rule refused the path. The message is safe to show. */
export class FileRuleError extends Error {}

/** Names never read or written, matched against each part of the path inside the allowed folder. */
export const DENIED_NAMES: readonly RegExp[] = [
  /^\.env/i,
  /\.env$/i,
  /\.(pem|key|p12|pfx|jks|keystore)$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)/i,
  /credentials/i,
  /secret/i,
  /^\.(git|ssh|aws|gnupg|npmrc|netrc|pypirc|kube|docker|pgpass|htpasswd)$/i,
  /^kubeconfig/i,
  /\.(kdbx|ovpn|tfvars|tfstate)(\.|$)/i,
  /^node_modules$/i,
];

/**
 * Files that a build, a test run or an agent picks up by name. A model's reply written there
 * could run or steer the agent without anyone reading it, so output to them is refused.
 */
export const AUTO_RUN_NAMES: readonly RegExp[] = [
  /^(package(-lock)?|npm-shrinkwrap|composer|deno)\.jsonc?$/i,
  /^(yarn\.lock|pnpm-(lock|workspace)\.ya?ml)$/i,
  /\.config\.[cm]?[jt]s$/i,
  /^(setup|conftest|sitecustomize|noxfile)\.py$/i,
  /^(setup\.cfg|pyproject\.toml|tox\.ini|pytest\.ini)$/i,
  /^(cargo\.toml|build\.rs|binding\.gyp|pom\.xml)$/i,
  /\.gradle(\.kts)?$/i,
  /^((gnu)?makefile|cmakelists\.txt|rakefile|gemfile|jenkinsfile|justfile|taskfile\.ya?ml)$/i,
  /^(dockerfile|containerfile)/i,
  /^(docker-)?compose(\..+)?\.ya?ml$/i,
  /^(claude(\.local)?|agents|gemini)\.md$/i,
];
/** Scripts may be created, but not replaced: an existing one may already be run by something. */
const SCRIPT_NAME = /\.(sh|bash|zsh|ps1|psm1|bat|cmd)$/i;

/** Windows device names: opening one is not opening a file. */
const DEVICE_NAME = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
/** \\host\share: only looking at one makes Windows sign in to that host. */
const NETWORK_PATH = /^[\\/]{2}/;

const real = (p: string) => realpathSync.native(p);

export function isInside(root: string, p: string): boolean {
  const rel = relative(root, p);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

export interface RootOptions {
  /** The FILE_ROOTS setting. "off" turns file access off. */
  setting?: string;
  /** Folder used when the setting is empty. */
  defaultRoot?: string;
  home?: string;
}

export interface Roots {
  roots: string[];
  /** Why there is no usable folder. */
  problem?: string;
}

/** The folder the agent works in: Claude Code names it in the environment; else the process folder. */
export function projectFolder(env: NodeJS.ProcessEnv = process.env, cwd = process.cwd()): string {
  const p = env.CLAUDE_PROJECT_DIR?.trim();
  return p && isAbsolute(p) ? p : cwd;
}

/** Resolve the allowed folders. Folders that do not exist are left out. */
export function resolveRoots(o: RootOptions): Roots {
  const how = `Set ${envName("FILE_ROOTS")} (plugin setting "File folders") to the folder to use, then start a new session.`;
  const home = o.home ?? homedir();
  const setting = o.setting?.trim();
  if (setting && /^(off|none)$/i.test(setting)) return { roots: [], problem: `File access is turned off (${envName("FILE_ROOTS")}=${setting}).` };
  const isDir = (p: string) => {
    try {
      return statSync(p).isDirectory();
    } catch {
      return false;
    }
  };
  if (setting) {
    const wanted = setting
      .split(/[,;\n]+/)
      .map((s) => s.trim().replace(/^~(?=$|[\\/])/, () => home))
      .filter(Boolean);
    const roots = [...new Set(wanted.filter((p) => isAbsolute(p) && isDir(p)).map(real))];
    return roots.length ? { roots } : { roots, problem: `No folder in ${envName("FILE_ROOTS")} exists as an absolute path. ${how}` };
  }
  const def = o.defaultRoot ?? projectFolder();
  if (!isDir(def)) return { roots: [], problem: `The working folder does not exist. ${how}` };
  const r = real(def);
  // Apps that start the bridge outside a project use a system folder, a drive root or the home folder.
  const windir = process.env.SystemRoot;
  const tooWide = r === parse(r).root || (existsSync(home) && r === real(home)) || (windir !== undefined && existsSync(windir) && isInside(real(windir), r));
  return tooWide ? { roots: [], problem: `This app did not start the plugin in a project folder, so file access is off. ${how}` } : { roots: [r] };
}

export interface InputFile {
  path: string;
  label?: string;
}

export interface LoadedFile {
  /** Path inside the allowed folder, with forward slashes. Full paths are never sent. */
  name: string;
  label?: string;
  text: string;
  bytes: number;
}

export interface OutputTarget {
  root: string;
  path: string;
  overwrite: boolean;
}

const kb = (n: number) => `${Math.ceil(n / 1024)} KB`;

export class FileAccess {
  constructor(
    private readonly getRoots: () => Roots,
    readonly maxFileBytes: number,
    readonly maxTotalBytes: number,
  ) {}

  roots(): string[] {
    const r = this.getRoots();
    if (!r.roots.length) throw new FileRuleError(r.problem ?? "No folder is allowed for file access.");
    return r.roots;
  }

  private checkNames(root: string, p: string, shown: string): void {
    for (const part of relative(root, p).split(/[\\/]+/)) {
      if (DENIED_NAMES.some((re) => re.test(part))) throw new FileRuleError(`"${shown}" is refused: "${part}" is on the list of names that may hold secrets or tool data.`);
      if (part.includes(":") || DEVICE_NAME.test(part) || /[. ]$/.test(part)) throw new FileRuleError(`"${shown}" is refused: "${part}" is not a plain file name.`);
    }
  }

  private static clean(p: string): string {
    const t = p.trim();
    if (!t || t.includes("\0")) throw new FileRuleError("A file path is empty or not valid.");
    return t;
  }

  private outside(shown: string): FileRuleError {
    return new FileRuleError(`"${shown}" is outside the allowed folders. Allowed: ${this.roots().join(", ")}. The user can change this with ${envName("FILE_ROOTS")}.`);
  }

  /** Refuse a network path before anything touches it, unless it is under an allowed folder. */
  private checkNetwork(shown: string, roots: string[]): void {
    if (NETWORK_PATH.test(shown) && !roots.some((r) => isInside(r, resolve(shown)))) throw this.outside(shown);
  }

  /** Read and check one input file. */
  read(f: InputFile): LoadedFile {
    const shown = FileAccess.clean(f.path);
    const roots = this.roots();
    this.checkNetwork(shown, roots);
    const candidates = isAbsolute(shown) ? [resolve(shown)] : roots.map((r) => resolve(r, shown));
    const abs = candidates.find((p) => existsSync(p));
    if (!abs) {
      if (!candidates.some((p) => roots.some((r) => isInside(r, p)))) throw this.outside(shown);
      throw new FileRuleError(`"${shown}" was not found in the allowed folders.`);
    }
    const target = real(abs);
    const root = roots.find((r) => isInside(r, target));
    if (!root) throw this.outside(shown);
    if (!statSync(target).isFile()) throw new FileRuleError(`"${shown}" is not a regular file.`);
    this.checkNames(root, target, shown);
    // The name as given counts too: a link called .env is refused whatever it points at.
    const named = roots.find((r) => isInside(r, abs));
    if (named) this.checkNames(named, abs, shown);
    const fd = openSync(target, "r");
    let buf: Buffer;
    try {
      const size = fstatSync(fd).size;
      if (size > this.maxFileBytes) throw new FileRuleError(`"${shown}" is ${kb(size)}; the limit is ${kb(this.maxFileBytes)} per file (${envName("FILE_MAX_BYTES")}). Send a smaller part.`);
      buf = Buffer.alloc(size);
      let at = 0;
      while (at < size) {
        const n = readSync(fd, buf, at, size - at, at);
        if (n === 0) break;
        at += n;
      }
      buf = buf.subarray(0, at);
    } finally {
      closeSync(fd);
    }
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
    } catch {
      throw new FileRuleError(`"${shown}" is refused: it is a binary file or not UTF-8 text.`);
    }
    if (text.includes("\0")) throw new FileRuleError(`"${shown}" is refused: it looks like a binary file.`);
    const hits = findKeys(text);
    if (hits.length) {
      const where = hits.slice(0, 5).map((h) => `line ${h.line}: ${h.kind}`).join("; ");
      throw new FileRuleError(`"${shown}" is refused: it holds text that looks like a key or password (${where}${hits.length > 5 ? `; ${hits.length - 5} more` : ""}). Nothing was sent. Remove it, or send a cleaned copy.`);
    }
    return { name: relative(root, target).split(sep).join("/"), ...(f.label ? { label: f.label } : {}), text, bytes: buf.byteLength };
  }

  /** Read every input file, or throw for the first that breaks a rule. */
  readAll(files: InputFile[]): LoadedFile[] {
    if (files.length > MAX_INPUT_FILES) throw new FileRuleError(`${files.length} input files; the limit is ${MAX_INPUT_FILES} per call.`);
    const out: LoadedFile[] = [];
    let total = 0;
    for (const f of files) {
      const l = this.read(f);
      total += l.bytes;
      if (total > this.maxTotalBytes) throw new FileRuleError(`The input files are over ${kb(this.maxTotalBytes)} together (${envName("FILES_MAX_TOTAL")}). Split the work into several calls.`);
      out.push(l);
    }
    return out;
  }

  /** Resolve p through its deepest existing folder, so a link in the path cannot lead outside. */
  private locate(p: string): string {
    const rest: string[] = [];
    let at = p;
    while (!existsSync(at)) {
      const up = dirname(at);
      if (up === at) return p;
      rest.unshift(basename(at));
      at = up;
    }
    return join(real(at), ...rest);
  }

  /** Check an output path. Nothing is created, so a bad path is found before a model is called. */
  checkOutput(path: string, overwrite = false): OutputTarget {
    const shown = FileAccess.clean(path);
    const roots = this.roots();
    this.checkNetwork(shown, roots);
    const abs = resolve(roots[0], shown);
    const st = lstatSync(abs, { throwIfNoEntry: false });
    if (st?.isSymbolicLink()) throw new FileRuleError(`"${shown}" is a link; output must go to a regular file.`);
    const target = this.locate(abs);
    const root = roots.find((r) => isInside(r, target) && r !== target);
    if (!root) throw this.outside(shown);
    this.checkNames(root, target, shown);
    // Dot-folders hold tool and agent settings (.github, .claude, .vscode): a model's reply must not land there.
    const dot = relative(root, target).split(sep).find((s, i) => s.startsWith(".") && !(i === 0 && s === WORK_DIR));
    if (dot) throw new FileRuleError(`"${shown}" is refused: output may not go to "${dot}". Names that start with a dot hold settings; only ${WORK_DIR}/ is allowed.`);
    const name = basename(target);
    if (AUTO_RUN_NAMES.some((re) => re.test(name))) throw new FileRuleError(`"${shown}" is refused: builds, tests or agents load "${name}" by name. Save the reply under another name, read it, then make the change yourself.`);
    if (st && SCRIPT_NAME.test(name)) throw new FileRuleError(`"${shown}" is refused: output may not replace an existing script. Choose another name.`);
    if (st && !st.isFile()) throw new FileRuleError(`"${shown}" exists and is not a regular file.`);
    if (st && !overwrite) throw new FileRuleError(`"${shown}" already exists. Pass overwrite: true to replace it, or choose another name.`);
    return { root, path: target, overwrite };
  }

  /** Write the text. The folder is checked again after it is created. Returns the bytes written. */
  write(t: OutputTarget, text: string): number {
    const dir = dirname(t.path);
    mkdirSync(dir, { recursive: true });
    const at = real(dir);
    if (!isInside(t.root, at)) throw new FileRuleError("the output folder moved outside the allowed folders");
    const file = join(at, basename(t.path));
    if (!t.overwrite) {
      writeFileSync(file, text, { encoding: "utf8", flag: "wx" });
    } else {
      if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) throw new FileRuleError("the output file is a link");
      // Rename over the old file, so a failed write never leaves half a file.
      const tmp = join(at, `${basename(file)}.${randomBytes(4).toString("hex")}.tmp`);
      try {
        writeFileSync(tmp, text, { encoding: "utf8", flag: "wx" });
        renameSync(tmp, file);
      } finally {
        rmSync(tmp, { force: true });
      }
    }
    return Buffer.byteLength(text, "utf8");
  }
}

/** True when the folder is in a git repository (a .git here or in a folder above). */
export function inGitRepo(folder: string): boolean {
  for (let at = folder; ; at = dirname(at)) {
    if (existsSync(join(at, ".git"))) return true;
    if (dirname(at) === at) return false;
  }
}

/** Add the work folder to the root's .gitignore when the root is in a git repository. Returns a note for the user, if any. */
export function ignoreWorkDir(root: string): string | undefined {
  if (!inGitRepo(root)) return undefined;
  const file = join(root, ".gitignore");
  try {
    const st = lstatSync(file, { throwIfNoEntry: false });
    if (st && !st.isFile()) return `Add ${WORK_DIR}/ to .gitignore by hand: .gitignore is not a regular file.`;
    const old = st ? readFileSync(file, "utf8") : "";
    if (old.split(/\r?\n/).some((l) => /^\/?\.oz-work\/?$/.test(l.trim()))) return undefined;
    const eol = old.includes("\r\n") ? "\r\n" : "\n";
    writeFileSync(file, `${old}${old && !old.endsWith("\n") ? eol : ""}${WORK_DIR}/${eol}`, "utf8");
    return `Added ${WORK_DIR}/ to .gitignore.`;
  } catch (e) {
    return `Could not update .gitignore (${(e as Error).message}). Add ${WORK_DIR}/ by hand so logs are not committed.`;
  }
}
