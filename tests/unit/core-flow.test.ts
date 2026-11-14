import assert from "node:assert/strict";
import { test } from "node:test";
import {
  answerDiagnosticStep,
  deserializeCase,
  getDiagnosticState,
  initializeDiagnosticPlan,
  serializeCase,
  setCaseMode,
  undoDiagnosticStep,
  type DiagnosticCase,
} from "../../packages/diagnostic-core/src/index.ts";
import { createRecognizedCaseFixture } from "../fixtures/recognized-case.ts";

const observationId = "recognized-observation-1";
const times = ["2026-11-14T00:01:00.000Z", "2026-11-14T00:02:00.000Z", "2026-11-14T00:03:00.000Z", "2026-11-14T00:04:00.000Z", "2026-11-14T00:05:00.000Z"] as const;

function answer(value: DiagnosticCase, yes: "yes" | "no" | "unknown", number: number, recordedAt: string): DiagnosticCase {
  const step = getDiagnosticState(value, observationId).nextStep;
  assert.ok(step);
  return answerDiagnosticStep(value, {
    observationId,
    stepId: step.id,
    answer: yes,
    sourceId: "source-1",
    recordedAt,
    resultId: `flow-result-${number}`,
    verificationId: `flow-verification-${number}`,
    note: "Authored schema specimen: manual answer, no actual system check occurred.",
  });
}

for (const input of ["ERR_CONNECTION_RESET", "HTTP/1.1 500 Internal Server Error"]) {
  for (const simulated of [false, true]) {
    test(`core flow recognizes, checks, switches view and reloads ${input} (simulated=${simulated})`, () => {
      const initial = createRecognizedCaseFixture(input, simulated);
      const evidenceSnapshot = structuredClone(initial.evidence);
      const observationSnapshot = structuredClone(initial.observations);
      let value = initializeDiagnosticPlan(initial, observationId, times[0]);
      value = answer(value, "yes", 1, times[1]);
      assert.notEqual(value.status, "verified");
      const progress = getDiagnosticState(value, observationId);
      value = setCaseMode(deserializeCase(serializeCase(value)), "advanced");
      assert.deepEqual(getDiagnosticState(value, observationId), progress);
      value = answer(value, "yes", 2, times[2]);
      assert.equal(value.status, "verified");
      const state = getDiagnosticState(value, observationId);
      assert.equal(state.scopedOutcome, "verified");
      assert.equal(state.rootCause, "unknown");
      assert.equal(state.hypotheses[0]?.status, "supported");
      assert.ok(value.verifications.at(-1)?.limitations.some((limit) => /cause|repair|fix/i.test(limit)));
      assert.deepEqual(value.evidence, evidenceSnapshot);
      assert.deepEqual(value.observations, observationSnapshot);
      assert.deepEqual(getDiagnosticState(deserializeCase(serializeCase(value)), observationId), state);
      assert.equal(value.epistemicState, simulated ? "simulated" : "derived");
      assert.ok(value.stepResults.every((result) => result.epistemicState === (simulated ? "simulated" : "observed")));
    });
  }
}

test("core flow backtrack retains old verification but cannot reuse it after a changed answer", () => {
  let value = initializeDiagnosticPlan(createRecognizedCaseFixture("HTTP 500"), observationId, times[0]);
  value = answer(value, "yes", 1, times[1]);
  value = answer(value, "yes", 2, times[2]);
  const oldVerification = structuredClone(value.verifications.at(-1));
  value = undoDiagnosticStep(value, {
    observationId,
    targetResultId: "flow-result-1",
    sourceId: "source-1",
    recordedAt: times[3],
    resultId: "flow-undo-3",
    note: "token=example-undo-secret-only",
  });
  assert.notEqual(value.status, "verified");
  assert.equal(getDiagnosticState(value, observationId).activeResults.length, 0);
  assert.ok(value.verifications.some((verification) => verification.id === oldVerification?.id));
  assert.ok(!JSON.stringify(value).includes("example-undo-secret-only"));
  value = answer(deserializeCase(serializeCase(value)), "no", 4, times[4]);
  const state = getDiagnosticState(value, observationId);
  assert.equal(state.scopedOutcome, "unresolved");
  assert.equal(state.rootCause, "unknown");
  assert.equal(state.hypotheses[0]?.status, "refuted");
  assert.equal(value.stepResults.length, 4);
  assert.equal(value.status, "unresolved");
});

test("a structured secret-bearing check note can be redacted, saved and replayed", () => {
  const value = initializeDiagnosticPlan(createRecognizedCaseFixture("HTTP 500"), observationId, times[0]);
  const step = getDiagnosticState(value, observationId).nextStep;
  assert.ok(step);
  const next = answerDiagnosticStep(value, {
    observationId, stepId: step.id, answer: "yes", sourceId: "source-1",
    recordedAt: times[1], resultId: "structured-note-result", verificationId: "structured-note-verification",
    note: '{"password":"example-note-secret-only"}',
  });
  assert.ok(!serializeCase(next).includes("example-note-secret-only"));
  assert.deepEqual(getDiagnosticState(deserializeCase(serializeCase(next)), observationId), getDiagnosticState(next, observationId));
});
