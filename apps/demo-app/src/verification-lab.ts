import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import ts from "typescript";
import { REPAIR_COMMAND, previewRepairCapture, type RepairCapture } from "../../../packages/diagnostic-core/src/index.ts";

const execute = promisify(execFile);
const COMMAND_ARGS = ["--test", "--test-isolation=none", "--test-timeout=6000", "--test-reporter=tap", "tests/regression.test.mjs"];
const unavailable = () => new Error("The controlled verification run did not complete with intact evidence.");
const environment = { PATH: "/usr/bin:/bin", LANG: "C", LC_ALL: "C", FORCE_COLOR: "0", NODE_DISABLE_COLORS: "1" };
type Phase = RepairCapture["before"];

function serviceSource(fixed: boolean): string {
  return `import { createServer } from "node:http";
export function createDemoApi(capability: string) {
  return createServer({ maxHeaderSize: 4096 }, (request, response) => {
    response.setHeader("Content-Type", "application/json");
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Connection", "close");
    if (request.headers.host !== "127.0.0.1:" + request.socket.localPort || request.headers.origin !== undefined
        || request.headers["x-whyscope-local-capability"] !== capability) {
      response.writeHead(403); response.end('{"error":"Permission required"}'); return;
    }
    if (request.method !== "GET" || !["/failure", "/health"].includes(request.url ?? "")) {
      response.writeHead(404); response.end('{}'); return;
    }
    if (request.url === "/health") { response.writeHead(200); response.end('{"ok":true}'); return; }
    const dependencyReady: boolean = ${String(fixed)};
    response.writeHead(dependencyReady ? 200 : 500);
    response.end(JSON.stringify({ ok: dependencyReady }));
  });
}
`;
}

// This is repository-owned test code. No imported case text, command or path is
// interpolated into it. JSON markers carry actual observations alongside TAP.
const REGRESSION_SOURCE = `import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Agent, request } from "node:http";
import { before, after, test } from "node:test";
import { createDemoApi } from "../dist/api.mjs";
const capability = randomBytes(32).toString("hex");
const server = createDemoApi(capability);
let origin;
const emit = value => console.log("WHYSCOPE_VERIFICATION " + JSON.stringify(value));
before(async () => {
  server.requestTimeout = 2000; server.headersTimeout = 2000; server.keepAliveTimeout = 100;
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  origin = "http://127.0.0.1:" + server.address().port;
  const artifactSha256 = createHash("sha256").update(await readFile(new URL("../dist/api.mjs", import.meta.url))).digest("hex");
  emit({ kind: "activated", occurredAt: new Date().toISOString(), artifactSha256 });
});
after(async () => {
  await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
  emit({ kind: "closed", occurredAt: new Date().toISOString() });
});
async function observe(checkId, path, permitted) {
  return new Promise((resolve, reject) => {
    const agent = new Agent({ keepAlive: false, proxyEnv: {} });
    const occurredAt = new Date().toISOString();
    const req = request(origin + path, { method: "GET", agent,
      headers: permitted ? { "x-whyscope-local-capability": capability } : {},
    }, response => {
      let bytes = 0;
      response.on("data", chunk => { bytes += chunk.byteLength; if (bytes > 1024) response.destroy(new Error("Controlled response limit exceeded")); });
      response.on("error", reject);
      response.on("end", () => {
        emit({ kind: "http", checkId, occurredAt, method: "GET", path, statusCode: response.statusCode });
        resolve(response.statusCode);
      });
    });
    const timer = setTimeout(() => req.destroy(new Error("Controlled request timed out")), 2000);
    req.once("close", () => { clearTimeout(timer); agent.destroy(); });
    req.once("error", reject); req.end();
  });
}
test("failure-response: GET /failure returns HTTP 200", async () => {
  assert.equal(await observe("failure-response", "/failure", true), 200);
});
test("health-response: GET /health stays available", async () => {
  assert.equal(await observe("health-response", "/health", true), 200);
});
test("permission-denied: unauthorized request remains blocked", async () => {
  assert.equal(await observe("permission-denied", "/failure", false), 403);
});
`;

async function git(root: string, args: string[]): Promise<string> {
  try {
    const result = await execute("/usr/bin/git", ["--no-pager", "--no-replace-objects",
      "-c", "init.templateDir=", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false",
      "-c", "commit.gpgsign=false", "-c", "protocol.allow=never", ...args], {
      cwd: root, timeout: 3_000, maxBuffer: 16_384, encoding: "utf8",
      env: { ...environment, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_SYSTEM: "/dev/null", GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_COUNT: "0", GIT_TERMINAL_PROMPT: "0", GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "",
        GIT_AUTHOR_NAME: "WhyScope controlled verification", GIT_AUTHOR_EMAIL: "controlled-demo@example.invalid",
        GIT_COMMITTER_NAME: "WhyScope controlled verification", GIT_COMMITTER_EMAIL: "controlled-demo@example.invalid" },
    });
    return result.stdout.trim();
  } catch { throw unavailable(); }
}

async function build(root: string, fixed: boolean): Promise<string> {
  const source = serviceSource(fixed);
  const compiled = ts.transpileModule(source, { fileName: "src/api.ts", reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, sourceMap: false } });
  if (compiled.diagnostics?.some((item) => item.category === ts.DiagnosticCategory.Error)) throw unavailable();
  await writeFile(join(root, "src/api.ts"), source, { mode: 0o600 });
  await writeFile(join(root, "dist/api.mjs"), compiled.outputText, { mode: 0o600 });
  return createHash("sha256").update(compiled.outputText).digest("hex");
}

function cleanOutput(text: string, root: string): string {
  // Replace only this run's known temp root; do not invent or rewrite test results.
  return text.replaceAll(root, "[controlled-repository]");
}

async function runPhase(root: string, artifactSha256: string): Promise<{ phase: Phase; serversClosed: boolean }> {
  const commitSha = await git(root, ["rev-parse", "--verify", "HEAD"]);
  const branch = await git(root, ["branch", "--show-current"]);
  if ((branch !== "controlled/baseline" && branch !== "controlled/repair-verification")
      || `node ${COMMAND_ARGS.join(" ")}` !== REPAIR_COMMAND) throw unavailable();
  const startedAt = new Date().toISOString();
  let stdout: string; let stderr: string; let exitCode = 0;
  try {
    const result = await execute(process.execPath, COMMAND_ARGS, {
      cwd: root, env: environment, timeout: 8_000, killSignal: "SIGKILL", maxBuffer: 32_768, encoding: "utf8",
    });
    stdout = result.stdout; stderr = result.stderr;
  } catch (error) {
    const failure = error as { code?: unknown; killed?: unknown; signal?: unknown; stdout?: unknown; stderr?: unknown };
    // Exit 1 is an observed failed assertion. Timeout, signal, spawn and output
    // failures are incomplete infrastructure runs, never a fabricated test result.
    if (failure.code !== 1 || failure.killed || failure.signal || typeof failure.stdout !== "string" || typeof failure.stderr !== "string") throw unavailable();
    stdout = failure.stdout; stderr = failure.stderr; exitCode = 1;
  }
  const finishedAt = new Date().toISOString();
  const records: Record<string, unknown>[] = [];
  for (const line of stdout.split("\n")) {
    const marker = /^(?:# )?WHYSCOPE_VERIFICATION (.+)$/.exec(line);
    if (marker) {
      const value = JSON.parse(marker[1]!) as Record<string, unknown>;
      if (!value || typeof value !== "object" || Array.isArray(value) || records.length >= 5) throw unavailable();
      records.push(value);
    }
  }
  const activated = records.filter((record) => record.kind === "activated");
  const closed = records.filter((record) => record.kind === "closed");
  const events = records.filter((record) => record.kind === "http").map((record) => ({
    checkId: record.checkId, occurredAt: record.occurredAt, method: record.method, path: record.path, statusCode: record.statusCode,
  }));
  if (activated.length !== 1 || closed.length !== 1 || events.length !== 3
      || activated[0]!.artifactSha256 !== artifactSha256 || typeof activated[0]!.occurredAt !== "string"
      || typeof closed[0]!.occurredAt !== "string" || !/^# tests 3$/m.test(stdout)
      || !/^# cancelled 0$/m.test(stdout) || !/^# skipped 0$/m.test(stdout) || !/^# todo 0$/m.test(stdout)
      || (exitCode === 0 && (!/^# pass 3$/m.test(stdout) || !/^# fail 0$/m.test(stdout)))
      || (exitCode === 1 && (!/^# pass 2$/m.test(stdout) || !/^# fail 1$/m.test(stdout)))) throw unavailable();
  return {
    phase: { commitSha, artifactSha256, branch, activatedAt: activated[0]!.occurredAt,
      startedAt, finishedAt, command: REPAIR_COMMAND, exitCode,
      stdout: cleanOutput(stdout, root), stderr: cleanOutput(stderr, root), events: events as Phase["events"] },
    serversClosed: true,
  };
}

/** All writes/execution occur in a disposable repository containing only fixed trusted source. */
export async function runVerificationDemo(options: {
  permission: "run-controlled-verification"; change: "fix" | "none";
}): Promise<RepairCapture> {
  if (!options || Object.getPrototypeOf(options) !== Object.prototype
      || Object.keys(options).sort().join(",") !== "change,permission"
      || options.permission !== "run-controlled-verification" || !["fix", "none"].includes(options.change)) {
    throw new TypeError("Explicit permission and a controlled verification change are required.");
  }
  const root = await realpath(await mkdtemp(join(tmpdir(), `whyscope-verification-${process.pid}-`)));
  let before: Awaited<ReturnType<typeof runPhase>>;
  let after: Awaited<ReturnType<typeof runPhase>>;
  try {
    await mkdir(join(root, "src")); await mkdir(join(root, "dist")); await mkdir(join(root, "tests"));
    await writeFile(join(root, "tests/regression.test.mjs"), REGRESSION_SOURCE, { mode: 0o600 });
    const baselineHash = await build(root, false);
    await git(root, ["init", "--quiet", "--initial-branch=controlled/baseline"]);
    await git(root, ["add", "--", "src", "dist", "tests"]);
    await git(root, ["commit", "--quiet", "--no-verify", "-m", "Record controlled failing API baseline"]);
    before = await runPhase(root, baselineHash);
    if (before.phase.exitCode !== 1 || before.phase.events[0]?.statusCode !== 500) throw unavailable();
    await git(root, ["checkout", "--quiet", "-b", "controlled/repair-verification"]);
    const candidateHash = await build(root, options.change === "fix");
    await git(root, ["add", "--", "src", "dist"]);
    await git(root, ["commit", "--quiet", "--no-verify", "--allow-empty", "-m",
      options.change === "fix" ? "Repair controlled dependency readiness" : "Record unchanged negative control"]);
    after = await runPhase(root, candidateHash);
  } finally { await rm(root, { recursive: true, force: true }); }
  let removed = false;
  try { await lstat(root); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") removed = true; else throw unavailable(); }
  if (!removed) throw unavailable();
  const completedAt = new Date().toISOString();
  return previewRepairCapture({
    version: 1, runId: randomUUID(), collectedAt: new Date().toISOString(), environment: "controlled-local-node",
    nodeVersion: process.version, change: options.change, before: before.phase, after: after.phase,
    cleanup: { repositoryRemoved: removed, serversClosed: before.serversClosed && after.serversClosed, completedAt },
  }).capture;
}
