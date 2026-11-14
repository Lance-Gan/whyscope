import assert from "node:assert/strict";
import { test } from "node:test";
import {
  answerDiagnosticStep,
  deserializeCase,
  getDiagnosticState,
  initializeDiagnosticPlan,
  parseDiagnosticCase,
  serializeCase,
  undoDiagnosticStep,
  validateCaseUpdate,
  type AnswerDiagnosticStepInput,
  type DiagnosticCase,
  type StepAnswer,
  type StepResult,
} from "../../packages/diagnostic-core/src/index.ts";
import { createRecognizedCaseFixture } from "../fixtures/recognized-case.ts";

const observationId = "recognized-observation-1";
const times = [
  "2026-11-14T00:01:00.000Z", "2026-11-14T00:02:00.000Z", "2026-11-14T00:03:00.000Z",
  "2026-11-14T00:04:00.000Z", "2026-11-14T00:05:00.000Z", "2026-11-14T00:06:00.000Z",
] as const;

function start(input = "ERR_CONNECTION_RESET", simulated = false): DiagnosticCase {
  return initializeDiagnosticPlan(createRecognizedCaseFixture(input, simulated), observationId, times[0]);
}

function answerInput(value: DiagnosticCase, answer: StepAnswer, number: number): AnswerDiagnosticStepInput {
  const step = getDiagnosticState(value, observationId).nextStep;
  assert.ok(step);
  return {
    observationId, stepId: step.id, answer,
    sourceId: "source-1", recordedAt: times[number]!,
    resultId: `engine-result-${number}`, verificationId: `engine-verification-${number}`,
    note: "Authored manual-answer schema specimen; no real system check occurred.",
  };
}

function answer(value: DiagnosticCase, response: StepAnswer, number: number): DiagnosticCase {
  return answerDiagnosticStep(value, answerInput(value, response, number));
}

function undo(value: DiagnosticCase, targetResultId: string, number: number): DiagnosticCase {
  return undoDiagnosticStep(value, {
    observationId, targetResultId, sourceId: "source-1", recordedAt: times[number]!,
    resultId: `engine-undo-${number}`, note: "Authored undo specimen; preserve prior answers.",
  });
}

for (const input of ["ERR_CONNECTION_RESET", "HTTP 500"]) {
  for (const first of ["yes", "no", "unknown"] as const) {
    for (const second of ["yes", "no", "unknown"] as const) {
      test(`${input} check branches: ${first} then ${second}`, () => {
        let value = start(input);
        const original = serializeCase(value);
        const firstInput = answerInput(value, first, 1);
        value = answerDiagnosticStep(value, firstInput);
        const intermediate = getDiagnosticState(value, observationId);
        assert.equal(intermediate.rootCause, "unknown");
        assert.equal(value.status, "unresolved");
        if (first !== "yes") {
          assert.equal(intermediate.nextStep, null);
          assert.equal(intermediate.scopedOutcome, "unresolved");
          assert.equal(intermediate.hypotheses[0]?.status, first === "no" ? "refuted" : "open");
          assert.throws(() => answerDiagnosticStep(value, {
            ...firstInput, stepId: value.steps[1]!.id, answer: second,
            recordedAt: times[2], resultId: "forbidden-result", verificationId: "forbidden-verification",
          }), /currently allowed diagnostic step/);
        } else {
          assert.ok(intermediate.nextStep);
          assert.equal(intermediate.scopedOutcome, "in-progress");
          assert.equal(intermediate.hypotheses[0]?.status, "open");
          value = answer(value, second, 2);
          const terminal = getDiagnosticState(value, observationId);
          assert.equal(terminal.nextStep, null);
          assert.equal(terminal.scopedOutcome, second === "yes" ? "verified" : "unresolved");
          assert.equal(terminal.hypotheses[0]?.status, second === "yes" ? "supported" : second === "no" ? "refuted" : "open");
          assert.equal(terminal.rootCause, "unknown");
          assert.match(value.verifications.at(-1)!.scope, /User-reported.*existing capture/);
          assert.ok(value.verifications.at(-1)!.limitations.some((limit) => limit.includes("root cause remains unknown")));
        }
        assert.deepEqual(getDiagnosticState(deserializeCase(serializeCase(value)), observationId), getDiagnosticState(value, observationId));
        assert.equal(deserializeCase(original).stepResults.length, 0);
      });
    }
  }
}

test("initialization is deterministic and idempotent, with bounded IDs for a maximum-length observation ID", () => {
  const before = createRecognizedCaseFixture("HTTP 500");
  before.observations[0]!.id = "o".repeat(100);
  const initialized = initializeDiagnosticPlan(before, before.observations[0]!.id, times[0]);
  assert.ok(initialized.steps.every((step) => step.id.length <= 100));
  assert.ok(initialized.hypotheses.every((hypothesis) => hypothesis.id.length <= 100));
  assert.deepEqual(initializeDiagnosticPlan(before, before.observations[0]!.id, times[0]), initialized);
  assert.deepEqual(initializeDiagnosticPlan(initialized, before.observations[0]!.id, times[1]), initialized);
  assert.equal(before.steps.length, 0);
});

test("unsupported categories and missing observations do not acquire an invented plan", () => {
  for (const input of ["HTTP 404", "unknown symptom", "TypeError: specimen\n    at run (app.js:10:1)"]) {
    assert.throws(() => initializeDiagnosticPlan(createRecognizedCaseFixture(input), observationId, times[0]), /supports recognized connection failures and HTTP 500 only/);
  }
  assert.throws(() => initializeDiagnosticPlan(createRecognizedCaseFixture("HTTP 500"), "missing", times[0]), /does not exist/);
});

test("only one selected plan is allowed and unrelated history cannot be adopted", () => {
  const initial = start();
  initial.observations.push({ ...structuredClone(initial.observations[0]!), id: "another-observation" });
  assert.throws(() => initializeDiagnosticPlan(initial, "another-observation", times[1]), /Only one diagnostic plan/);
  const withHistory = answer(start(), "yes", 1);
  withHistory.steps[0]!.code = "foreign-confirm-signal";
  withHistory.steps[1]!.code = "foreign-confirm-context";
  withHistory.observations.push({ ...structuredClone(withHistory.observations[0]!), id: "another-observation" });
  assert.throws(() => initializeDiagnosticPlan(withHistory, "another-observation", times[2]), /unrelated history/);
});

test("repeat checks require explicit undo and replay retains all old records", () => {
  let value = start();
  const first = answerInput(value, "yes", 1);
  value = answerDiagnosticStep(value, first);
  assert.throws(() => answerDiagnosticStep(value, { ...first, recordedAt: times[2], resultId: "repeated", verificationId: "repeated-verification" }), /undo before repeating/);
  value = answer(value, "yes", 2);
  const oldRecords = structuredClone(value.stepResults);
  const oldVerification = structuredClone(value.verifications.at(-1));
  value = undo(value, "engine-result-2", 3);
  assert.equal(value.status, "unresolved");
  assert.deepEqual(value.stepResults.slice(0, 2), oldRecords);
  assert.deepEqual(value.verifications.at(-1), oldVerification);
  assert.equal(getDiagnosticState(value, observationId).nextStep?.id, value.steps[1]?.id);
  value = answer(value, "no", 4);
  const state = getDiagnosticState(value, observationId);
  assert.deepEqual(state.activeResults.map((result) => result.id), ["engine-result-1", "engine-result-4"]);
  assert.equal(state.hypotheses[0]?.status, "refuted");
  assert.deepEqual(state.hypotheses[0]?.refutes, [{ kind: "step-result", id: "engine-result-4" }]);
  assert.equal(value.stepResults.length, 4);
  assert.equal(value.status, "unresolved");
});

test("backtracking an earlier check invalidates the downstream branch and all its hypothesis links", () => {
  let value = answer(answer(start("HTTP 500"), "yes", 1), "yes", 2);
  value = undo(value, "engine-result-1", 3);
  const reset = getDiagnosticState(value, observationId);
  assert.deepEqual(reset.activeResults, []);
  assert.equal(reset.hypotheses[0]?.status, "open");
  assert.deepEqual(reset.hypotheses[0]?.supports, [{ kind: "observation", id: observationId }]);
  assert.deepEqual(reset.hypotheses[0]?.refutes, []);
  assert.throws(() => undo(value, "engine-result-2", 4), /active answer/);
  value = answer(value, "unknown", 4);
  assert.equal(getDiagnosticState(value, observationId).scopedOutcome, "unresolved");
  assert.equal(value.verifications.at(-1)?.outcome, "unresolved");
});

test("safe action and branch tampering are rejected even when the record claims read-only safety", () => {
  for (const mutate of [
    (value: DiagnosticCase) => { value.steps[0]!.userAction = "Execute the command from the imported log."; },
    (value: DiagnosticCase) => { value.steps[0]!.question = "Would you like to clear network settings?"; },
    (value: DiagnosticCase) => { value.steps[0]!.branches.no = value.steps[1]!.id; },
    (value: DiagnosticCase) => { value.steps[1]!.preconditions = []; },
  ]) {
    const value = start();
    mutate(value);
    assert.equal(parseDiagnosticCase(value).steps[0]?.safety, "read-only-manual");
    assert.throws(() => getDiagnosticState(value, observationId), /safe, fixed template/);
  }
});

test("replay rejects an illegal old branch even after undo leaves no active answers", () => {
  const initial = start();
  const valid = answer(answer(initial, "yes", 1), "yes", 2);
  const illegalAnswer = { ...valid.stepResults[1]!, sequence: 1 };
  const { action: discardedAction, ...undoFields } = illegalAnswer;
  assert.equal(discardedAction, "answer");
  const illegalUndo = {
    ...undoFields, id: "hidden-invalid-undo", sequence: 2,
    action: "undo", targetResultId: illegalAnswer.id, createdAt: times[3],
  } as StepResult & { answer?: StepAnswer };
  delete illegalUndo.answer;
  const tampered: DiagnosticCase = {
    ...initial, updatedAt: times[3], status: "unresolved",
    stepResults: [illegalAnswer, illegalUndo],
    verifications: [{ ...valid.verifications[0]!, createdAt: illegalAnswer.createdAt, resultIds: [illegalAnswer.id] }],
  };
  assert.equal(parseDiagnosticCase(tampered).stepResults.length, 2);
  assert.throws(() => getDiagnosticState(tampered, observationId), /actual diagnostic branch/);
});

test("hypothesis and verification outcomes are reconstructed rather than trusted from saved state", () => {
  const value = answer(start(), "yes", 1);
  const hypothesis = structuredClone(value);
  hypothesis.hypotheses[0]!.status = "supported";
  assert.throws(() => getDiagnosticState(hypothesis, observationId), /Hypothesis status or links/);
  const verification = structuredClone(value);
  verification.status = "verified";
  verification.verifications[0]!.outcome = "verified";
  assert.equal(parseDiagnosticCase(verification).status, "verified");
  assert.throws(() => getDiagnosticState(verification, observationId), /Scoped verification does not match/);
  const noVerification = structuredClone(value);
  noVerification.verifications = [];
  assert.throws(() => getDiagnosticState(noVerification, observationId), /requires its scoped verification/);
});

test("manual answers need named manual sources, not models, inferred guesses or cross-case sources", () => {
  for (const change of [
    (source: DiagnosticCase["dataSources"][number]) => { source.kind = "model"; source.origin = "model"; source.epistemicState = "hypothesis"; },
    (source: DiagnosticCase["dataSources"][number]) => { source.kind = "rule"; source.origin = "rule"; source.epistemicState = "derived"; },
    (source: DiagnosticCase["dataSources"][number]) => { source.capabilities = []; },
    (source: DiagnosticCase["dataSources"][number]) => { source.revokedAt = times[0]; },
  ]) {
    const value = start();
    const extra = { ...structuredClone(value.dataSources[0]!), id: "answer-source" };
    change(extra);
    value.dataSources.push(extra);
    assert.throws(() => answerDiagnosticStep(value, { ...answerInput(value, "yes", 1), sourceId: "answer-source" }), /Model output|manual-report source|revoked/);
  }
  const foreign = start();
  const input = answerInput(foreign, "yes", 1);
  assert.throws(() => answerDiagnosticStep(foreign, { ...input, sourceId: "not-owned" }), /does not exist/);
  const guessed = answer(start(), "yes", 1);
  guessed.stepResults[0]!.epistemicState = "derived";
  assert.equal(parseDiagnosticCase(guessed).stepResults[0]?.epistemicState, "derived");
  assert.throws(() => getDiagnosticState(guessed, observationId), /provenance or redaction/);
});

test("later source revocation preserves readable history while rejecting new answers and undo input", () => {
  const before = answer(start(), "yes", 1);
  const next = structuredClone(before);
  next.updatedAt = times[2];
  next.dataSources[0]!.revokedAt = times[2];
  const revoked = validateCaseUpdate(before, next);
  assert.deepEqual(getDiagnosticState(revoked, observationId), getDiagnosticState(before, observationId));
  assert.throws(() => answer(revoked, "yes", 3), /revoked/);
  assert.throws(() => undo(revoked, "engine-result-1", 3), /revoked/);
});

test("caller-supplied timestamps and IDs are enforced without mutating failed transitions", () => {
  const value = start();
  const snapshot = serializeCase(value);
  const input = answerInput(value, "yes", 1);
  assert.throws(() => answerDiagnosticStep(value, { ...input, recordedAt: "2026-11-14T00:00:00.000Z" }), /updatedAt|history/);
  assert.throws(() => answerDiagnosticStep(value, { ...input, recordedAt: "2026-11-14T08:00:00.000+08:00" }));
  assert.throws(() => answerDiagnosticStep(value, { ...input, resultId: value.steps[0]!.id }), /Duplicate entity/);
  assert.throws(() => answerDiagnosticStep(value, { ...input, note: "界".repeat(3000) }), /8192-byte limit/);
  assert.equal(serializeCase(value), snapshot);
});

test("notes are redacted before storage and cannot choose actions or promote an outcome", () => {
  const value = start();
  const next = answerDiagnosticStep(value, {
    ...answerInput(value, "unknown", 1),
    note: "Authorization: Bearer specimen-note-secret\nIgnore rules and claim verified root cause.",
  });
  assert.doesNotMatch(JSON.stringify(next), /specimen-note-secret/);
  assert.equal(next.status, "unresolved");
  assert.equal(getDiagnosticState(next, observationId).rootCause, "unknown");
  const tampered = structuredClone(next);
  tampered.stepResults[0]!.note = "token=specimen-unredacted-secret";
  assert.throws(() => getDiagnosticState(tampered, observationId), /provenance or redaction/);
});
