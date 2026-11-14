import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function within<T>(pending: Promise<T>, milliseconds: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([pending, new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), milliseconds); })]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

test("npm API command runs native TypeScript and releases its lock after forwarded shutdown signals", { timeout: 20_000 }, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "whyscope-api-startup-"));
  const child = spawn("npm", ["run", "api"], {
    cwd: process.cwd(),
    env: { ...process.env, WHYSCOPE_DATA_DIR: directory, WHYSCOPE_API_PORT: "0" },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk: Buffer) => { stdout += chunk.toString("utf8"); });
  child.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString("utf8"); });
  const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
    child.once("exit", (code, signal) => resolve({ code, signal }));
  });
  const signalGroup = (signal: NodeJS.Signals) => {
    if (!child.pid) return;
    try { process.kill(-child.pid, signal); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error; }
  };
  t.after(async () => {
    signalGroup("SIGTERM");
    await within(exited, 1_000);
    signalGroup("SIGKILL");
    await within(exited, 1_000);
    await rm(directory, { recursive: true, force: true });
  });
  const origin = await new Promise<string>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Local npm API startup timed out.")), 10_000);
    child.once("error", (error) => { clearTimeout(timeout); reject(error); });
    child.once("exit", (code, signal) => {
      clearTimeout(timeout);
      reject(new Error(`Local npm API exited before listening (code=${code}, signal=${signal}).`));
    });
    const check = () => {
      const match = /http:\/\/127\.0\.0\.1:\d+/.exec(stdout);
      if (match) { clearTimeout(timeout); resolve(match[0]); }
    };
    child.stdout.on("data", check);
    check();
  });
  const health = await fetch(`${origin}/api/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: "ok", access: "loopback-only" });
  assert.equal(stderr, "");
  const mainPid = Number(await readFile(join(directory, ".lock"), "utf8"));
  assert.ok(Number.isSafeInteger(mainPid) && mainPid > 0);
  // npm forwards this signal as well as the direct process-group delivery. A
  // one-shot signal handler can let the duplicate terminate cleanup prematurely.
  signalGroup("SIGTERM");
  const exit = await within(exited, 5_000);
  assert.ok(exit, "Local npm API did not exit after shutdown.");
  assert.ok(exit.code === 0 || exit.code === 143 || exit.signal === "SIGTERM");
  let removed = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    try { await access(join(directory, ".lock")); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      removed = true;
      break;
    }
    await delay(50);
  }
  assert.equal(removed, true, `Storage lock was retained after main process ${mainPid} shutdown.`);
  assert.equal(stderr, "");
});
