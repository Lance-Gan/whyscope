import { execFile } from "node:child_process";
import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { redactDiagnosticText } from "../../../packages/diagnostic-core/src/index.ts";

const execute = promisify(execFile);
const SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const MAX_FILE_BYTES = 32_768;
const denied = () => new Error("Repository context is not authorized or is outside the supported read-only scope.");

// Do not inherit Git/SSH/config/pager/proxy variables from the API process.
const gitEnvironment = {
  PATH: "/usr/bin:/bin", LANG: "C", LC_ALL: "C",
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_SYSTEM: "/dev/null", GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_COUNT: "0", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
  GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_ATTR_NOSYSTEM: "1",
  GIT_PROTOCOL_FROM_USER: "0", GIT_ALLOW_PROTOCOL: "", GIT_PAGER: "cat",
};

function codePath(value: string): void {
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,179}$/.test(value) || !/\.(?:[cm]?js|jsx|tsx?|map)$/.test(value)) throw denied();
  for (const part of value.split("/")) {
    if (!part || part.startsWith(".") || /(?:^|[._-])(?:env|secret|secrets|credential|credentials|token|password|private|key)(?:[._-]|$)/i.test(part)) throw denied();
  }
}

async function boundedFile(path: string): Promise<string> {
  const info = await lstat(path);
  if (!info.isFile() || info.isSymbolicLink() || info.size > MAX_FILE_BYTES) throw denied();
  const body = await readFile(path);
  if (body.length > MAX_FILE_BYTES) throw denied();
  return new TextDecoder("utf-8", { fatal: true }).decode(body);
}

async function inspectMetadata(root: string): Promise<void> {
  const directory = join(root, ".git");
  const metadata = await lstat(directory);
  if (!metadata.isDirectory() || metadata.isSymbolicLink() || await realpath(directory) !== directory) throw denied();
  // This bounded adapter supports simple local repositories only. Reject configs
  // that can redirect object access or load other config files before invoking Git.
  const config = await boundedFile(join(directory, "config"));
  let core = false;
  for (const raw of config.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith(";")) continue;
    if (/^\[core\]$/i.test(line)) { core = true; continue; }
    if (!core || !/^(?:repositoryformatversion\s*=\s*0|(?:filemode|logallrefupdates|ignorecase|precomposeunicode)\s*=\s*(?:true|false)|bare\s*=\s*false)$/i.test(line)) throw denied();
  }
  let count = 0;
  async function inspect(path: string, depth: number): Promise<void> {
    if (++count > 2_000 || depth > 12) throw denied();
    const info = await lstat(path);
    if (info.isSymbolicLink() || (!info.isFile() && !info.isDirectory())) throw denied();
    const name = relative(directory, path).replaceAll("\\", "/");
    if (name === "commondir" || name === "shallow" || /(?:^|\/)alternates$|\.promisor$/.test(name)) throw denied();
    if (info.isDirectory()) for (const entry of await readdir(path)) await inspect(join(path, entry), depth + 1);
  }
  await inspect(directory, 0);
}

/** Internal-only capability adapter. The HTTP API never accepts repository paths. */
export async function openReadOnlyRepository(options: {
  repositoryRoot: string;
  approvedRepositoryRoot: string;
  permission: "read-controlled-repository";
}) {
  if (!options || options.permission !== "read-controlled-repository"
      || !isAbsolute(options.repositoryRoot) || !isAbsolute(options.approvedRepositoryRoot)) throw denied();
  let root: string;
  try {
    root = await realpath(options.repositoryRoot);
    if (root !== options.repositoryRoot || root !== options.approvedRepositoryRoot
        || resolve(options.repositoryRoot) !== root || (await lstat(root)).isSymbolicLink()) throw denied();
    await inspectMetadata(root);
  } catch { throw denied(); }

  async function git(args: string[], maxBuffer = MAX_FILE_BYTES): Promise<string> {
    try {
      // Recheck the approved metadata on each read. No checkout, hooks, diff,
      // textconv, object replacement, lazy fetch, credential helper or shell.
      if (await realpath(root) !== root) throw denied();
      await inspectMetadata(root);
      const result = await execute("/usr/bin/git", [
        "--no-pager", "--no-replace-objects", "--literal-pathspecs", `--git-dir=${join(root, ".git")}`,
        "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-c", "core.pager=cat",
        "-c", "core.attributesFile=/dev/null", "-c", "diff.external=", "-c", "protocol.allow=never", ...args,
      ], { env: gitEnvironment, cwd: root, timeout: 2_000, maxBuffer, encoding: "utf8", windowsHide: true });
      return result.stdout;
    } catch { throw denied(); }
  }

  async function requireCommit(commitSha: string): Promise<void> {
    if (!SHA.test(commitSha) || (await git(["cat-file", "-t", commitSha], 64)).trim() !== "commit") throw denied();
  }

  return {
    async readCommit(commitSha: string): Promise<{ commitSha: string; committedAt: string; subject: string }> {
      await requireCommit(commitSha);
      const content = await git(["cat-file", "commit", commitSha]);
      const split = content.indexOf("\n\n");
      const header = content.slice(0, split).split("\n");
      const committed = header.find((line) => line.startsWith("committer "))?.match(/ ([0-9]{1,12}) [+-][0-9]{4}$/);
      const subject = content.slice(split + 2).split("\n")[0];
      if (split < 0 || !committed || !subject || subject.length > 160
          || [...subject].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) throw denied();
      const committedAt = new Date(Number(committed[1]) * 1_000).toISOString();
      return { commitSha, committedAt, subject: redactDiagnosticText(subject).text };
    },
    async readTextFile(commitSha: string, sourcePath: string): Promise<string> {
      await requireCommit(commitSha);
      codePath(sourcePath);
      const parts = sourcePath.split("/");
      for (let index = 1; index <= parts.length; index++) {
        const prefix = parts.slice(0, index).join("/");
        const entry = await git(["ls-tree", "-z", commitSha, "--", prefix], 1_024);
        const match = /^(040000 tree|100644 blob|100755 blob) ([0-9a-f]{40}|[0-9a-f]{64})\t([^\0]+)\0$/.exec(entry);
        if (!match || match[3] !== prefix || (index < parts.length && match[1] !== "040000 tree")
            || (index === parts.length && match[1] === "040000 tree")) throw denied();
        try {
          if ((await lstat(join(root, prefix))).isSymbolicLink()) throw denied();
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw denied();
        }
        if (index === parts.length) {
          const size = Number((await git(["cat-file", "-s", match[2]!], 64)).trim());
          if (!Number.isSafeInteger(size) || size < 0 || size > MAX_FILE_BYTES) throw denied();
          const body = await git(["cat-file", "blob", match[2]!]);
          if (Buffer.byteLength(body) !== size || body.includes("\u0000") || body.includes("\ufffd")) throw denied();
          return body;
        }
      }
      throw denied();
    },
  };
}
