import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { openReadOnlyRepository } from "../../apps/api/src/repository-context.ts";

const execute = promisify(execFile);
async function git(root: string, args: string[]): Promise<string> {
  return (await execute("/usr/bin/git", ["-c", "init.templateDir=", "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", ...args], {
    cwd: root, timeout: 3_000, maxBuffer: 65_536, encoding: "utf8",
    env: { PATH: "/usr/bin:/bin", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null",
      GIT_AUTHOR_NAME: "Controlled test", GIT_COMMITTER_NAME: "Controlled test", GIT_AUTHOR_EMAIL: "test@example.invalid", GIT_COMMITTER_EMAIL: "test@example.invalid" },
  })).stdout.trim();
}

async function fixture() {
  const root = await realpath(await mkdtemp(join(tmpdir(), "whyscope-repository-test-")));
  await mkdir(join(root, "src"));
  await writeFile(join(root, "src/failure.ts"), "export const controlled = 1;\n");
  await writeFile(join(root, "src/secret.ts"), "synthetic-private-content\n");
  await writeFile(join(root, "src/large.ts"), "x".repeat(32_769));
  await symlink("../outside.ts", join(root, "src/link.ts"));
  await git(root, ["init", "--quiet"]);
  await git(root, ["add", "--", "src"]);
  await git(root, ["commit", "--quiet", "-m", "Controlled original source"]);
  const commit = await git(root, ["rev-parse", "HEAD"]);
  const options = { repositoryRoot: root, approvedRepositoryRoot: root, permission: "read-controlled-repository" as const };
  return { root, commit, options, cleanup: () => rm(root, { recursive: true, force: true }) };
}

async function snapshot(root: string): Promise<Record<string, string>> {
  const found: Record<string, string> = {};
  async function walk(path: string): Promise<void> {
    const info = await lstat(path);
    if (info.isDirectory()) { for (const child of await readdir(path)) await walk(join(path, child)); return; }
    if (info.isSymbolicLink()) { found[relative(root, path)] = "symlink"; return; }
    found[relative(root, path)] = `${info.mode}:${info.mtimeMs}:${createHash("sha256").update(await readFile(path)).digest("hex")}`;
  }
  await walk(root);
  return found;
}

test("authorized reads return actual commit/source without author email, root path or repository mutations", async () => {
  const repo = await fixture();
  try {
    const before = await snapshot(repo.root);
    const reader = await openReadOnlyRepository(repo.options);
    const metadata = await reader.readCommit(repo.commit);
    assert.equal(metadata.commitSha, repo.commit);
    assert.equal(metadata.subject, "Controlled original source");
    assert.match(metadata.committedAt, /^\d{4}-\d\d-\d\dT.*Z$/);
    assert.doesNotMatch(JSON.stringify(metadata), /test@example|whyscope-repository-test|committer|author/);
    assert.equal(await reader.readTextFile(repo.commit, "src/failure.ts"), "export const controlled = 1;\n");
    assert.deepEqual(await snapshot(repo.root), before);
  } finally { await repo.cleanup(); }
});

test("repository access requires the exact approved canonical root and explicit grant", async () => {
  const repo = await fixture();
  const alias = `${repo.root}-alias`;
  try {
    await assert.rejects(openReadOnlyRepository({ ...repo.options, permission: "denied" as "read-controlled-repository" }), /not authorized/);
    await assert.rejects(openReadOnlyRepository({ ...repo.options, approvedRepositoryRoot: `${repo.root}/other` }), /not authorized/);
    await assert.rejects(openReadOnlyRepository({ ...repo.options, repositoryRoot: `${repo.root}/../${repo.root.split("/").at(-1)}` }), /not authorized/);
    await symlink(repo.root, alias);
    await assert.rejects(openReadOnlyRepository({ ...repo.options, repositoryRoot: alias, approvedRepositoryRoot: alias }), /not authorized/);
  } finally { await rm(alias, { force: true }); await repo.cleanup(); }
});

test("read adapter refuses revisions, traversal, private files, symlinks and oversized blobs", async () => {
  const repo = await fixture();
  try {
    const reader = await openReadOnlyRepository(repo.options);
    for (const revision of ["HEAD", "--help", repo.commit.slice(0, 8), `${repo.commit}:src/failure.ts`, repo.commit.toUpperCase()]) {
      await assert.rejects(reader.readTextFile(revision, "src/failure.ts"), /not authorized/);
    }
    for (const path of ["../src/failure.ts", "/src/failure.ts", "src\\failure.ts", "src/../src/failure.ts", "src/.env.ts", "src/secret.ts", ".git/config", "src/link.ts", "src/large.ts", "src/%2e%2e/failure.ts"]) {
      await assert.rejects(reader.readTextFile(repo.commit, path), /not authorized/);
    }
    assert.equal(await reader.readTextFile(repo.commit, "src/failure.ts"), "export const controlled = 1;\n");
  } finally { await repo.cleanup(); }
});

test("replace refs, environment config, hooks and text conversion cannot alter read-only results or execute", async () => {
  const repo = await fixture();
  const keys = ["GIT_CONFIG_GLOBAL", "GIT_CONFIG_COUNT", "GIT_CONFIG_KEY_0", "GIT_CONFIG_VALUE_0", "GIT_EXTERNAL_DIFF", "GIT_DIR", "GIT_WORK_TREE", "GIT_PAGER"];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    await writeFile(join(repo.root, "src/failure.ts"), "export const controlled = 2;\n");
    await git(repo.root, ["add", "--", "src/failure.ts"]);
    await git(repo.root, ["commit", "--quiet", "-m", "Controlled replacement source"]);
    const replacement = await git(repo.root, ["rev-parse", "HEAD"]);
    await git(repo.root, ["replace", repo.commit, replacement]);
    const marker = join(repo.root, "must-not-execute");
    await mkdir(join(repo.root, ".git/hooks"), { recursive: true });
    await writeFile(join(repo.root, ".git/hooks/post-checkout"), `#!/bin/sh\nprintf bad > '${marker}'\n`, { mode: 0o700 });
    const maliciousConfig = join(repo.root, "external-config");
    await writeFile(maliciousConfig, `[core]\n pager = touch '${marker}'\n[diff "danger"]\n textconv = touch '${marker}'\n[include]\n path = /does-not-exist-controlled-test\n`);
    process.env.GIT_CONFIG_GLOBAL = maliciousConfig;
    process.env.GIT_CONFIG_COUNT = "1";
    process.env.GIT_CONFIG_KEY_0 = "core.fsmonitor";
    process.env.GIT_CONFIG_VALUE_0 = `touch '${marker}'`;
    process.env.GIT_EXTERNAL_DIFF = `touch '${marker}'`;
    process.env.GIT_DIR = "/does-not-exist-controlled-test";
    process.env.GIT_WORK_TREE = "/does-not-exist-controlled-test";
    process.env.GIT_PAGER = `touch '${marker}'`;
    const before = await snapshot(repo.root);
    const reader = await openReadOnlyRepository(repo.options);
    assert.equal((await reader.readCommit(repo.commit)).subject, "Controlled original source");
    assert.equal(await reader.readTextFile(repo.commit, "src/failure.ts"), "export const controlled = 1;\n");
    await assert.rejects(lstat(marker), { code: "ENOENT" });
    assert.deepEqual(await snapshot(repo.root), before);
  } finally {
    for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; }
    await repo.cleanup();
  }
});

test("unsupported repository config and escaped metadata are denied before Git can load them", async () => {
  const repo = await fixture();
  try {
    const configPath = join(repo.root, ".git/config");
    const original = await readFile(configPath, "utf8");
    for (const unsafe of ["[include]\n path=/does-not-exist-controlled-test\n", '[remote "origin"]\n url=https://untrusted.invalid/repository\n', "[core]\n fsmonitor=untrusted-command\n"]) {
      await writeFile(configPath, original + unsafe);
      await assert.rejects(openReadOnlyRepository(repo.options), /not authorized/);
    }
    await writeFile(configPath, original);
    await symlink("/does-not-exist-controlled-test", join(repo.root, ".git/objects/escaped"));
    await assert.rejects(openReadOnlyRepository(repo.options), /not authorized/);
    await rm(join(repo.root, ".git/objects/escaped"));
    await writeFile(join(repo.root, ".git/objects/info/alternates"), "/does-not-exist-controlled-test\n");
    await assert.rejects(openReadOnlyRepository(repo.options), /not authorized/);
  } finally { await repo.cleanup(); }
});
