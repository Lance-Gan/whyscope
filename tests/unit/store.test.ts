import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { FileCaseStore, StoreError, type StoredCase } from "../../apps/api/src/store.ts";
import {
  answerDiagnosticStep, createDemoCase, getCasePlanObservationId, getDiagnosticState, initializeDiagnosticPlan, setCaseMode,
  type DiagnosticCase,
} from "../../packages/diagnostic-core/src/index.ts";
import { createRecognizedCaseFixture } from "../fixtures/recognized-case.ts";

async function localStore(t: TestContext, now?: () => number) {
  const directory = await fs.mkdtemp(join(tmpdir(), "whyscope-store-"));
  const store = await FileCaseStore.open(directory, now ? { now } : {});
  t.after(async () => { await store.close(); await fs.rm(directory, { recursive: true, force: true }); });
  return { directory, store };
}

function owned(ownerId: string): DiagnosticCase {
  const value = createRecognizedCaseFixture("HTTP 500");
  value.ownerId = ownerId;
  for (const source of value.dataSources) source.retention = "until-deleted";
  for (const collection of [value.dataSources, value.observations, value.evidence, value.relations, value.hypotheses, value.steps, value.stepResults, value.verifications]) {
    for (const entity of collection) entity.ownerId = ownerId;
  }
  return value;
}

function verified(value: DiagnosticCase): DiagnosticCase {
  const observationId = "recognized-observation-1";
  let result = initializeDiagnosticPlan(value, observationId, "2026-11-14T00:01:00.000Z");
  for (const index of [1, 2]) {
    const step = getDiagnosticState(result, observationId).nextStep;
    assert.ok(step);
    result = answerDiagnosticStep(result, {
      observationId, stepId: step.id, answer: "yes", sourceId: "source-1",
      recordedAt: `2026-11-14T00:0${index + 1}:00.000Z`, resultId: `saved-result-${index}`,
      verificationId: `saved-verification-${index}`, note: "Authored fixture answer only; no actual check occurred.",
    });
  }
  return result;
}

function errorStatus(status: number) {
  return (error: unknown) => error instanceof StoreError && error.status === status;
}

test("private files, hashed session credential, restart and exact evidence/check-state recovery", async (t) => {
  const { directory, store } = await localStore(t);
  const session = await store.createSession();
  const initial = verified(owned(session.ownerId));
  const saved = await store.create(session.ownerId, initial);
  assert.equal(saved.revision, 1);
  const sessionFiles = await fs.readdir(join(directory, "sessions"));
  assert.equal(sessionFiles.length, 1);
  const sessionFile = join(directory, "sessions", sessionFiles[0]!);
  assert.ok(!sessionFile.includes(session.token));
  assert.ok(!(await fs.readFile(sessionFile, "utf8")).includes(session.token));
  assert.equal((await fs.stat(directory)).mode & 0o777, 0o700);
  assert.equal((await fs.stat(sessionFile)).mode & 0o777, 0o600);
  await store.close();
  const reopened = await FileCaseStore.open(directory);
  try {
    assert.equal((await reopened.authenticate(session.token))?.ownerId, session.ownerId);
    const loaded = await reopened.read(session.ownerId, initial.id);
    assert.deepEqual(loaded, saved);
    assert.deepEqual(getDiagnosticState(loaded.case, "recognized-observation-1"), getDiagnosticState(initial, "recognized-observation-1"));
    const changed = await reopened.update(session.ownerId, initial.id, setCaseMode(loaded.case, "advanced"), loaded.revision);
    assert.equal(changed.revision, 2);
    assert.deepEqual(changed.case.evidence, initial.evidence);
    assert.deepEqual(changed.case.stepResults, initial.stepResults);
  } finally { await reopened.close(); }
});

test("captured demo plans and progress survive FileCaseStore reads and restart", async (t) => {
  for (const scenario of ["javascript", "http"] as const) {
    await t.test(scenario, async (scenarioTest) => {
      const { directory, store } = await localStore(scenarioTest);
      const session = await store.createSession();
      const initial = createDemoCase(scenario, {
        caseId: `saved-demo-${scenario}`, ownerId: session.ownerId,
        retention: "until-deleted", recordedAt: "2030-01-01T00:00:00.000Z",
      });
      const observationId = getCasePlanObservationId(initial)!;
      const firstStep = getDiagnosticState(initial, observationId).nextStep!;
      const progressed = answerDiagnosticStep(initial, {
        observationId, stepId: firstStep.id, answer: "yes", sourceId: initial.dataSources[0]!.id,
        recordedAt: "2030-01-01T00:01:00.000Z", resultId: `${scenario}-saved-answer-1`,
        verificationId: `${scenario}-saved-verification-1`,
        note: "Authored storage regression answer; no real user check occurred.",
      });
      const expectedProgress = getDiagnosticState(progressed, observationId);
      assert.equal(expectedProgress.scopedOutcome, "in-progress");
      assert.equal(expectedProgress.activeResults.length, 1);
      assert.equal(expectedProgress.nextStep?.id, initial.steps[1]?.id);
      const saved = await store.create(session.ownerId, progressed);
      const read = await store.read(session.ownerId, initial.id);
      assert.deepEqual(read, saved);
      assert.equal(getCasePlanObservationId(read.case), observationId);
      assert.deepEqual(getDiagnosticState(read.case, observationId), expectedProgress);
      await store.close();
      const reopened = await FileCaseStore.open(directory);
      try {
        assert.equal((await reopened.authenticate(session.token))?.ownerId, session.ownerId);
        const loaded = await reopened.read(session.ownerId, initial.id);
        assert.deepEqual(loaded, saved);
        assert.equal(getCasePlanObservationId(loaded.case), observationId);
        assert.deepEqual(getDiagnosticState(loaded.case, observationId), expectedProgress);
        assert.deepEqual(loaded.case.evidence, initial.evidence);
        assert.deepEqual(loaded.case.relations, initial.relations);
        const completed = answerDiagnosticStep(loaded.case, {
          observationId, stepId: expectedProgress.nextStep!.id, answer: "yes", sourceId: initial.dataSources[0]!.id,
          recordedAt: "2030-01-01T00:02:00.000Z", resultId: `${scenario}-saved-answer-2`,
          verificationId: `${scenario}-saved-verification-2`,
          note: "Authored storage regression answer; no real user check occurred.",
        });
        const updated = await reopened.update(session.ownerId, initial.id, completed, loaded.revision);
        assert.equal(updated.revision, 2);
        assert.equal(updated.case.epistemicState, "simulated");
        assert.equal(getDiagnosticState(updated.case, observationId).scopedOutcome, "verified");
        assert.equal(getDiagnosticState(updated.case, observationId).rootCause, "unknown");
      } finally { await reopened.close(); }
    });
  }
});

test("other owners cannot read, overwrite or delete a case, even with the same public ID", async (t) => {
  const { store } = await localStore(t);
  const first = await store.createSession();
  const second = await store.createSession();
  const value = owned(first.ownerId);
  await store.create(first.ownerId, value);
  await assert.rejects(store.read(second.ownerId, value.id), errorStatus(404));
  await assert.rejects(store.update(second.ownerId, value.id, value, 1), errorStatus(404));
  await assert.rejects(store.delete(second.ownerId, value.id, 1), errorStatus(404));
  await assert.rejects(store.create(second.ownerId, value), errorStatus(403));
  await store.create(second.ownerId, owned(second.ownerId));
  assert.equal((await store.read(first.ownerId, value.id)).case.ownerId, first.ownerId);
  assert.equal((await store.read(second.ownerId, value.id)).case.ownerId, second.ownerId);
});

test("invalid, secret-bearing and semantically broken updates leave the saved case untouched", async (t) => {
  const { store } = await localStore(t);
  const { ownerId } = await store.createSession();
  const sessionOnly = owned(ownerId);
  sessionOnly.dataSources[0]!.retention = "session";
  await assert.rejects(store.create(ownerId, sessionOnly), errorStatus(422));
  const initial = verified(owned(ownerId));
  const saved = await store.create(ownerId, initial);
  const broken = structuredClone(initial);
  broken.environment = "Changed scope after verification";
  await assert.rejects(store.update(ownerId, initial.id, broken, 1), errorStatus(422));
  const secret = structuredClone(initial);
  secret.evidence[0]!.content = "Authorization: Bearer example-storage-secret-only";
  await assert.rejects(store.update(ownerId, initial.id, secret, 1), errorStatus(422));
  await assert.rejects(store.update(ownerId, initial.id, { ...initial, schemaVersion: 2 }, 1), errorStatus(422));
  await assert.rejects(store.update(ownerId, initial.id, { ...initial, redacted: false }, 1), errorStatus(422));
  assert.deepEqual(await store.read(ownerId, initial.id), saved);
});

test("new captures must satisfy the text boundary independently of canonical redaction flags", async (t) => {
  const { directory, store } = await localStore(t);
  const { ownerId } = await store.createSession();
  const initial = owned(ownerId);
  const invalid = structuredClone(initial);
  invalid.evidence[0]!.content = 'HTTP 500\n{"headers":[{"name":"Cookie","value":"authored-private-marker"}]}';
  assert.equal(invalid.redacted, true);
  assert.equal(invalid.evidence[0]!.redacted, true);
  await assert.rejects(store.create(ownerId, invalid), errorStatus(422));
  assert.deepEqual(await fs.readdir(join(directory, "cases")), []);
  const saved = await store.create(ownerId, initial);
  const appended = structuredClone(initial);
  appended.evidence.push({ ...initial.evidence[0]!, id: "unsafe-import", content: invalid.evidence[0]!.content });
  await assert.rejects(store.update(ownerId, initial.id, appended, 1), errorStatus(422));
  assert.deepEqual(await store.read(ownerId, initial.id), saved);
  const demo = createDemoCase("http", { caseId: "controlled-json-case", ownerId, retention: "until-deleted", recordedAt: "2026-11-14T00:00:00.000Z" });
  const tampered = structuredClone(demo);
  const event = JSON.parse(tampered.evidence[1]!.content) as Record<string, unknown>;
  event["message"] = "Unreviewed JSON content cannot be whitelisted by a simulated flag.";
  tampered.evidence[1]!.content = JSON.stringify(event, null, 2);
  await assert.rejects(store.create(ownerId, tampered), errorStatus(422));
  assert.deepEqual((await store.create(ownerId, demo)).case, demo);
});

test("legacy text remains readable and deletable while unchanged bytes cannot authorize unrelated record changes", async (t) => {
  const { directory, store } = await localStore(t);
  const { ownerId } = await store.createSession();
  const initial = owned(ownerId);
  await store.create(ownerId, initial);
  const filename = createHash("sha256").update(`${ownerId}\0${initial.id}`).digest("hex");
  const path = join(directory, "cases", `${filename}.json`);
  // Represent a pre-import-policy record; the current create path rejects this.
  const legacy = JSON.parse(await fs.readFile(path, "utf8")) as StoredCase;
  legacy.case.evidence[0]!.content = "HTTP 500\n<script>legacyLiteralMarker()</script>";
  await fs.writeFile(path, JSON.stringify(legacy), "utf8");
  assert.deepEqual(await store.read(ownerId, initial.id), legacy);
  const updated = await store.update(ownerId, initial.id, setCaseMode(legacy.case, "advanced"), 1);
  assert.equal(updated.revision, 2);
  assert.deepEqual(updated.case.evidence, legacy.case.evidence);
  const changedMetadata = structuredClone(updated.case);
  changedMetadata.evidence[0]!.scope = "Attempted provenance rewrite with identical capture bytes";
  await assert.rejects(store.update(ownerId, initial.id, changedMetadata, 2), errorStatus(422));
  const changedBytes = structuredClone(updated.case);
  changedBytes.evidence[0]!.content += "\n<iframe>new active content</iframe>";
  await assert.rejects(store.update(ownerId, initial.id, changedBytes, 2), errorStatus(422));
  const copiedBytes = structuredClone(updated.case);
  copiedBytes.evidence.push({ ...updated.case.evidence[0]!, id: "new-legacy-copy" });
  await assert.rejects(store.update(ownerId, initial.id, copiedBytes, 2), errorStatus(422));
  assert.deepEqual(await store.read(ownerId, initial.id), updated);
  await store.delete(ownerId, initial.id, 2);
  await assert.rejects(store.read(ownerId, initial.id), errorStatus(404));
  assert.deepEqual(await fs.readdir(join(directory, "cases")), []);
});

test("concurrent stale writes cannot silently replace each other, and deletion checks revisions", async (t) => {
  const { store } = await localStore(t);
  const { ownerId } = await store.createSession();
  const initial = owned(ownerId);
  await store.create(ownerId, initial);
  const attempts = await Promise.allSettled([
    store.update(ownerId, initial.id, setCaseMode(initial, "advanced"), 1),
    store.update(ownerId, initial.id, initial, 1),
  ]);
  assert.equal(attempts.filter((result) => result.status === "fulfilled").length, 1);
  const failure = attempts.find((result) => result.status === "rejected");
  assert.ok(failure?.status === "rejected" && errorStatus(409)(failure.reason));
  assert.equal((await store.read(ownerId, initial.id)).revision, 2);
  await assert.rejects(store.delete(ownerId, initial.id, 1), errorStatus(409));
  await store.delete(ownerId, initial.id, 2);
  await assert.rejects(store.read(ownerId, initial.id), errorStatus(404));
});

test("session revocation and expiry invalidate access without persisting plaintext credentials", async (t) => {
  let time = Date.parse("2026-11-14T00:00:00.000Z");
  const { store } = await localStore(t, () => time);
  const revoked = await store.createSession();
  await store.revokeSession(revoked.token);
  assert.equal(await store.authenticate(revoked.token), null);
  const expired = await store.createSession();
  time += 30 * 24 * 60 * 60 * 1000;
  assert.equal(await store.authenticate(expired.token), null);
  assert.equal(await store.authenticate("invalid-session"), null);
});

test("corrupt files and duplicate creates are rejected without overwriting existing bytes", async (t) => {
  const { directory, store } = await localStore(t);
  const { ownerId } = await store.createSession();
  const initial = owned(ownerId);
  await store.create(ownerId, initial);
  await assert.rejects(store.create(ownerId, initial), errorStatus(409));
  const filename = createHash("sha256").update(`${ownerId}\0${initial.id}`).digest("hex");
  const path = join(directory, "cases", `${filename}.json`);
  await fs.writeFile(path, "{corrupt specimen", "utf8");
  await assert.rejects(store.read(ownerId, initial.id), errorStatus(500));
  await assert.rejects(store.update(ownerId, initial.id, initial, 1), errorStatus(500));
  assert.equal(await fs.readFile(path, "utf8"), "{corrupt specimen");
});

test("a second writer and path traversal are denied; storage directories cannot be symlinks", async (t) => {
  const { directory, store } = await localStore(t);
  await assert.rejects(FileCaseStore.open(directory), errorStatus(409));
  const { ownerId } = await store.createSession();
  await assert.rejects(store.read(ownerId, "../outside"), errorStatus(422));
  const link = join(directory, "alias");
  await fs.symlink(join(directory, "cases"), link);
  await assert.rejects(FileCaseStore.open(link), errorStatus(500));
});
