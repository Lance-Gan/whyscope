import type {
  AnswerStepResult,
  DiagnosticCase,
  StepResult,
  Verification,
} from "../../packages/diagnostic-core/src/index.ts";

// Authored schema specimens only. These times, trace IDs and source labels do not
// describe a real browser session, person, service, event or successful check.
export const FIXTURE_TIME = "2026-11-14T00:00:00.000Z";

function identity(id: string) {
  return {
    id,
    caseId: "case-1",
    ownerId: "owner-1",
    origin: "fixture" as const,
    createdAt: FIXTURE_TIME,
    occurredAt: null,
    epistemicState: "simulated" as const,
    redacted: true,
  };
}

function sourced(id: string) {
  return { ...identity(id), sourceIds: ["source-1"] };
}

export function createCaseFixture(): DiagnosticCase {
  return {
    schemaVersion: 1,
    id: "case-1",
    ownerId: "owner-1",
    origin: "fixture",
    createdAt: FIXTURE_TIME,
    updatedAt: FIXTURE_TIME,
    epistemicState: "simulated",
    redacted: true,
    displayMode: "guided",
    status: "open",
    environment: "Authored test specimen; no live system",
    dataSources: [{
      ...identity("source-1"),
      kind: "fixture",
      label: "Synthetic browser report",
      consent: "local-only",
      capabilities: ["manual-report"],
      scope: "Unit-test fixture only",
      retention: "session",
      revokedAt: null,
    }],
    observations: [{
      ...sourced("observation-1"),
      kind: "http",
      summary: "Synthetic request returned HTTP 503",
      details: "The specimen does not establish a server root cause.",
      precision: "reported",
      code: null,
      httpStatus: 503,
      evidenceIds: ["evidence-1"],
    }, {
      ...sourced("observation-2"),
      kind: "http",
      summary: "Synthetic response belongs to the same fixture trace",
      details: "Authored trace membership, not an observed network exchange.",
      precision: "reported",
      code: null,
      httpStatus: 503,
      evidenceIds: ["evidence-2"],
    }],
    evidence: [1, 2].map((number) => ({
      ...sourced(`evidence-${number}`),
      kind: "trace",
      content: `Synthetic trace member ${number}; no real request was sent.`,
      scope: "Unit-test fixture only",
      collectedAt: FIXTURE_TIME,
      qualityFlags: ["synthetic", "redacted"],
      derivedFrom: [],
      traceId: "synthetic-trace-1",
    })),
    relations: [{
      ...sourced("relation-1"),
      from: { kind: "observation", id: "observation-1" },
      to: { kind: "observation", id: "observation-2" },
      kind: "explicit-trace",
      evidenceIds: ["evidence-1", "evidence-2"],
      rationale: "Both synthetic trace members carry the same authored ID; no causal claim.",
      traceId: "synthetic-trace-1",
    }],
    hypotheses: [{
      ...sourced("hypothesis-1"),
      statement: "Service unavailability is one possible explanation; not a confirmed cause.",
      status: "open",
      supports: [{ kind: "observation", id: "observation-1" }],
      refutes: [],
      predictedChecks: ["step-1"],
    }],
    steps: [{
      ...sourced("step-1"),
      code: "inspect-visible-status",
      question: "Does the already visible response show HTTP 503?",
      rationale: "This checks the reported status only, not why the server returned it.",
      userAction: "Read the already visible status; do not send another request.",
      safety: "read-only-manual",
      basisRefs: [{ kind: "observation", id: "observation-1" }],
      preconditions: [],
      expectedOutcomes: {
        yes: "The visible response supports the reported status.",
        no: "The visible response differs from the report.",
        unknown: "The response cannot currently be inspected.",
      },
      branches: { yes: "step-2", no: null, unknown: null },
    }, {
      ...sourced("step-2"),
      code: "inspect-existing-response-context",
      question: "Is the environment shown for this existing response?",
      rationale: "The environment limits where the status observation applies.",
      userAction: "Read only the environment shown beside the existing response.",
      safety: "read-only-manual",
      basisRefs: [{ kind: "observation", id: "observation-1" }],
      preconditions: [{ stepId: "step-1", answer: "yes" }],
      expectedOutcomes: {
        yes: "The observation can be scoped to the displayed environment.",
        no: "The observation remains without environment context.",
        unknown: "Environment context remains unknown.",
      },
      branches: { yes: null, no: null, unknown: null },
    }],
    stepResults: [],
    verifications: [],
  };
}

/** Exercises observed-label validation with authored JSON, never real evidence. */
export function createObservedCaseFixture(): DiagnosticCase {
  const value = createCaseFixture();
  value.origin = "manual";
  value.epistemicState = "derived";
  for (const source of value.dataSources) {
    source.origin = "manual";
    source.kind = "user-report";
    source.epistemicState = "observed";
    source.label = "Authored user-report schema specimen";
  }
  for (const entity of [...value.observations, ...value.evidence, ...value.relations]) {
    entity.origin = "manual";
    entity.epistemicState = "observed";
  }
  for (const evidence of value.evidence) evidence.qualityFlags = ["user-reported", "redacted"];
  for (const hypothesis of value.hypotheses) {
    hypothesis.origin = "rule";
    hypothesis.epistemicState = "hypothesis";
  }
  for (const step of value.steps) {
    step.origin = "rule";
    step.epistemicState = "derived";
  }
  return value;
}

export function createAnswerResultFixture(sequence = 1, stepId = "step-1"): AnswerStepResult {
  return {
    ...sourced(`result-${sequence}`),
    sequence,
    action: "answer",
    stepId,
    answer: "yes",
    note: "Synthetic answer, not a real completed check.",
    evidenceIds: ["evidence-1"],
  };
}

export function createUndoResultFixture(sequence = 2, targetResultId = "result-1", stepId = "step-1"): StepResult {
  return {
    ...sourced(`result-${sequence}`),
    sequence,
    action: "undo",
    stepId,
    targetResultId,
    note: "Synthetic audit undo; old records remain available.",
    evidenceIds: [],
  };
}

export function createVerificationFixture(): Verification {
  return {
    ...sourced("verification-1"),
    outcome: "verified",
    scope: "Only the synthetic visible HTTP status in the fixture",
    method: "Synthetic manual inspection",
    environment: "Authored test specimen; no live system",
    build: null,
    observedOutcome: "The synthetic answer matches the authored status.",
    limitations: ["This does not establish a root cause or any real-system outcome."],
    resultIds: ["result-1"],
    evidenceIds: ["evidence-1"],
  };
}
