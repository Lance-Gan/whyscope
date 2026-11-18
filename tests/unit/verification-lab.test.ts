import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { test } from "node:test";
import { runVerificationDemo } from "../../apps/demo-app/src/verification-lab.ts";
import { previewRepairCapture } from "../../packages/diagnostic-core/src/index.ts";

test("real temporary branch repair changes failing HTTP500 into HTTP200 with actual node regression output", async () => {
  const began = Date.now();
  const capture = await runVerificationDemo({ permission: "run-controlled-verification", change: "fix" });
  const ended = Date.now();
  assert.deepEqual(previewRepairCapture(capture).capture, capture);
  assert.equal(capture.environment, "controlled-local-node");
  assert.equal(capture.nodeVersion, process.version);
  assert.equal(capture.before.branch, "controlled/baseline");
  assert.equal(capture.after.branch, "controlled/repair-verification");
  assert.match(capture.before.commitSha, /^[0-9a-f]{40}$/);
  assert.match(capture.after.commitSha, /^[0-9a-f]{40}$/);
  assert.notEqual(capture.before.commitSha, capture.after.commitSha);
  assert.notEqual(capture.before.artifactSha256, capture.after.artifactSha256);
  assert.equal(capture.before.exitCode, 1);
  assert.equal(capture.after.exitCode, 0);
  assert.equal(capture.before.command, capture.after.command);
  assert.equal(capture.after.command, "node --test --test-isolation=none --test-timeout=6000 --test-reporter=tap tests/regression.test.mjs");
  assert.match(capture.before.stdout, /^not ok 1 - failure-response/m);
  assert.match(capture.before.stdout, /^# fail 1$/m);
  assert.match(capture.after.stdout, /^ok 1 - failure-response/m);
  assert.match(capture.after.stdout, /^# pass 3$/m);
  assert.match(capture.after.stdout, /^# fail 0$/m);
  for (const [phase, failureStatus] of [[capture.before, 500], [capture.after, 200]] as const) {
    assert.deepEqual(phase.events.map((event) => [event.checkId, event.path, event.statusCode]), [
      ["failure-response", "/failure", failureStatus], ["health-response", "/health", 200], ["permission-denied", "/failure", 403],
    ]);
    assert.ok(Date.parse(phase.startedAt) >= began);
    assert.ok(Date.parse(phase.activatedAt) >= Date.parse(phase.startedAt));
    assert.ok(Date.parse(phase.finishedAt) >= Date.parse(phase.activatedAt));
    assert.ok(Date.parse(phase.finishedAt) <= ended);
    assert.ok(phase.events.every((event) => Date.parse(event.occurredAt) >= Date.parse(phase.activatedAt) && Date.parse(event.occurredAt) <= Date.parse(phase.finishedAt)));
  }
  assert.ok(Date.parse(capture.after.startedAt) >= Date.parse(capture.before.finishedAt));
  assert.ok(capture.cleanup.repositoryRemoved && capture.cleanup.serversClosed);
  assert.ok(Date.parse(capture.cleanup.completedAt) >= Date.parse(capture.after.finishedAt));
  assert.ok(Date.parse(capture.collectedAt) >= Date.parse(capture.cleanup.completedAt));
  assert.doesNotMatch(JSON.stringify(capture), /\/private\/|\/Users\/|whyscope-verification-[0-9]|example\.invalid|x-whyscope-local-capability/);
});

test("unchanged negative control retains actual failure and the same artifact despite a new checkpoint", async () => {
  const capture = await runVerificationDemo({ permission: "run-controlled-verification", change: "none" });
  assert.equal(capture.change, "none");
  assert.equal(capture.before.exitCode, 1);
  assert.equal(capture.after.exitCode, 1);
  assert.equal(capture.before.artifactSha256, capture.after.artifactSha256);
  assert.notEqual(capture.before.commitSha, capture.after.commitSha);
  assert.equal(capture.after.events.find((event) => event.checkId === "failure-response")?.statusCode, 500);
  assert.match(capture.after.stdout, /^not ok 1 - failure-response/m);
  assert.match(capture.after.stdout, /^# fail 1$/m);
  assert.ok(capture.cleanup.repositoryRemoved && capture.cleanup.serversClosed);
});

test("verification lab rejects absent permission, unsupported change and arbitrary command/path options before execution", async () => {
  for (const options of [
    { permission: "denied", change: "fix" },
    { permission: "run-controlled-verification", change: "other" },
    { permission: "run-controlled-verification", change: "fix", command: "untrusted-command" },
    { permission: "run-controlled-verification", change: "fix", repositoryRoot: "/private" },
    { permission: "run-controlled-verification", change: "fix", url: "https://untrusted.invalid" },
  ]) await assert.rejects(runVerificationDemo(options as unknown as Parameters<typeof runVerificationDemo>[0]), /Explicit permission/);
});

test("actual regression child ignores inherited Node/Git/proxy configuration and removes its disposable repository", async () => {
  const prefix = `whyscope-verification-${process.pid}-`;
  const before = new Set((await readdir(tmpdir())).filter((name) => name.startsWith(prefix)));
  const keys = ["NODE_OPTIONS", "NODE_PATH", "GIT_DIR", "GIT_CONFIG_GLOBAL", "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NODE_USE_ENV_PROXY"];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    process.env.NODE_OPTIONS = "--require=/controlled-nonexistent-module";
    process.env.NODE_PATH = "/controlled-nonexistent-modules";
    process.env.GIT_DIR = "/controlled-nonexistent-repository";
    process.env.GIT_CONFIG_GLOBAL = "/controlled-nonexistent-config";
    process.env.HTTP_PROXY = "http://127.0.0.1:1";
    process.env.HTTPS_PROXY = "http://127.0.0.1:1";
    process.env.ALL_PROXY = "http://127.0.0.1:1";
    process.env.NODE_USE_ENV_PROXY = "1";
    const capture = await runVerificationDemo({ permission: "run-controlled-verification", change: "fix" });
    assert.equal(capture.after.exitCode, 0);
    assert.ok(capture.cleanup.repositoryRemoved && capture.cleanup.serversClosed);
    assert.doesNotMatch(JSON.stringify(capture), /controlled-nonexistent|127\.0\.0\.1:1/);
    assert.equal(process.env.NODE_OPTIONS, "--require=/controlled-nonexistent-module");
  } finally {
    for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; }
  }
  assert.ok((await readdir(tmpdir())).filter((name) => name.startsWith(prefix)).every((name) => before.has(name)));
});
