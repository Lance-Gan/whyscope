import assert from "node:assert/strict";
import { test } from "node:test";
import {
  answerDiagnosticStep,
  createCaseFromText,
  deserializeCase,
  getCasePlanObservationId,
  getDiagnosticState,
  serializeCase,
  undoDiagnosticStep,
  validateCaseUpdate,
  type DiagnosticCase,
  type StepAnswer,
} from "../../packages/diagnostic-core/src/index.ts";

function start(simulated = false): DiagnosticCase {
  return createCaseFromText("TypeError: Cannot read properties of undefined (reading 'name')\n    at showProfile (app.js:12:4)\nOperation: render profile\nEnvironment: authored local test", {
    caseId: "js-case", ownerId: "local-owner", recordedAt: "2026-11-14T00:00:00.000Z",
    occurredAt: null, environment: "Authored local test", sourceLabel: "Authored JavaScript report",
    simulated, retention: "session",
  });
}

function answer(value: DiagnosticCase, response: StepAnswer, number: number, sourceId = value.dataSources[0]!.id): DiagnosticCase {
  const observationId = getCasePlanObservationId(value)!;
  const step = getDiagnosticState(value, observationId).nextStep;
  assert.ok(step);
  return answerDiagnosticStep(value, {
    observationId, stepId: step.id, answer: response, sourceId,
    recordedAt: `2026-11-14T00:0${number}:00.000Z`, resultId: `js-result-${number}`,
    verificationId: `js-verification-${number}`, note: "Authored answer specimen, not a real completed check.",
  });
}

for (const simulated of [false, true]) {
  for (const responses of [["yes", "yes"], ["yes", "no"], ["yes", "unknown"], ["no"], ["unknown"]] as const) {
    test(`TypeError branch ${responses.join("/")}, simulated=${simulated}`, () => {
      let value = start(simulated);
      const observationId = getCasePlanObservationId(value)!;
      assert.match(value.steps[0]!.question, /TypeError.*stack frame/);
      assert.match(value.steps[1]!.question, /operation and environment/);
      assert.ok(value.steps.every((step) => step.safety === "read-only-manual"));
      responses.forEach((response, index) => { value = answer(value, response, index + 1); });
      const state = getDiagnosticState(value, observationId);
      const verified = responses.length === 2 && responses.every((response) => response === "yes");
      assert.equal(state.nextStep, null);
      assert.equal(state.scopedOutcome, verified ? "verified" : "unresolved");
      assert.equal(state.rootCause, "unknown");
      assert.equal(state.hypotheses[0]?.status, responses.some((response) => response === "no") ? "refuted" : verified ? "supported" : "open");
      assert.match(value.verifications.at(-1)!.scope, /TypeError with a stack frame.*operation\/environment/);
      assert.match(value.verifications.at(-1)!.observedOutcome, /operation\/environment/);
      assert.ok(value.verifications.at(-1)!.limitations.some((limit) => limit.includes("root cause remains unknown")));
      assert.ok(value.stepResults.every((result) => result.epistemicState === (simulated ? "simulated" : "observed")));
      assert.ok(value.verifications.every((result) => result.epistemicState === (simulated ? "simulated" : "derived")));
      assert.deepEqual(getDiagnosticState(deserializeCase(serializeCase(value)), observationId), state);
      assert.throws(() => answerDiagnosticStep(value, {
        observationId, stepId: value.steps[1]!.id, answer: "yes", sourceId: value.dataSources[0]!.id,
        recordedAt: "2026-11-14T00:03:00.000Z", resultId: "forbidden-result", verificationId: "forbidden-verification", note: "",
      }), /currently allowed diagnostic step/);
    });
  }
}

for (const simulated of [false, true]) {
  test(`TypeError undo preserves audited answers and invalidates dependent checks, simulated=${simulated}`, () => {
    let value = answer(answer(start(simulated), "yes", 1), "yes", 2);
    const observationId = getCasePlanObservationId(value)!;
    const oldResults = structuredClone(value.stepResults);
    const oldVerifications = structuredClone(value.verifications);
    value = undoDiagnosticStep(value, {
      observationId, sourceId: value.dataSources[0]!.id,
      recordedAt: "2026-11-14T00:03:00.000Z", resultId: "js-undo-3",
      targetResultId: "js-result-1", note: "Authored undo specimen.",
    });
    assert.equal(value.status, "unresolved");
    assert.deepEqual(value.stepResults.slice(0, 2), oldResults);
    assert.deepEqual(value.verifications, oldVerifications);
    assert.deepEqual(getDiagnosticState(value, observationId).activeResults, []);
    assert.equal(getDiagnosticState(value, observationId).nextStep?.id, value.steps[0]?.id);
    value = answer(value, "unknown", 4);
    assert.equal(getDiagnosticState(value, observationId).scopedOutcome, "unresolved");
    assert.deepEqual(getDiagnosticState(deserializeCase(serializeCase(value)), observationId), getDiagnosticState(value, observationId));
  });
}

test("real manual answers on a simulated TypeError plan remain simulated", () => {
  const initial = start(true);
  const manualSource = {
    ...initial.dataSources[0]!, id: "named-manual-source", origin: "manual" as const,
    kind: "user-report" as const, epistemicState: "observed" as const,
    label: "Authored named manual-source schema specimen",
  };
  let value = validateCaseUpdate(initial, { ...initial, dataSources: [...initial.dataSources, manualSource] });
  value = answer(answer(value, "yes", 1, manualSource.id), "yes", 2, manualSource.id);
  assert.equal(value.status, "verified");
  assert.equal(value.epistemicState, "simulated");
  assert.ok(value.stepResults.every((result) => result.origin === "manual" && result.epistemicState === "simulated"));
  assert.ok(value.stepResults.every((result) => result.sourceIds[0] === manualSource.id));
  assert.ok(value.verifications.every((verification) => verification.epistemicState === "simulated"));
  assert.match(value.verifications.at(-1)!.limitations.join(" "), /only to explicitly simulated fixture data/);
});

test("TypeError replay rejects edited checks and fabricated verification claims", () => {
  const value = answer(answer(start(), "yes", 1), "yes", 2);
  const observationId = getCasePlanObservationId(value)!;
  const edited = structuredClone(value);
  edited.steps[1]!.userAction = "Execute the captured code.";
  assert.throws(() => getDiagnosticState(edited, observationId), /safe, fixed template/);
  const fabricated = structuredClone(value);
  fabricated.verifications.at(-1)!.observedOutcome = "The root cause was fixed.";
  assert.throws(() => getDiagnosticState(fabricated, observationId), /does not match/);
});
