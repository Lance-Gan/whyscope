import { z } from "zod";
import {
  DataSourceSchema,
  DiagnosticStepSchema,
  HypothesisSchema,
  StepAnswerSchema,
  StepResultSchema,
  VerificationSchema,
  getActiveStepResults,
  parseDiagnosticCase,
  validateCaseUpdate,
  type AnswerStepResult,
  type DataSource,
  type DiagnosticCase,
  type DiagnosticStep,
  type Hypothesis,
  type Observation,
  type StepResult,
  type Verification,
} from "./model.ts";
import { MAX_DIAGNOSTIC_INPUT_BYTES, redactDiagnosticText } from "./redaction.ts";

const operationFields = {
  observationId: DataSourceSchema.shape.id,
  sourceId: DataSourceSchema.shape.id,
  recordedAt: DataSourceSchema.shape.createdAt,
  resultId: DataSourceSchema.shape.id,
  note: z.string().max(MAX_DIAGNOSTIC_INPUT_BYTES),
};
const answerInputSchema = z.strictObject({
  ...operationFields,
  stepId: DataSourceSchema.shape.id,
  answer: StepAnswerSchema,
  verificationId: DataSourceSchema.shape.id,
});
const undoInputSchema = z.strictObject({ ...operationFields, targetResultId: DataSourceSchema.shape.id });
export type AnswerDiagnosticStepInput = z.infer<typeof answerInputSchema>;
export type UndoDiagnosticStepInput = z.infer<typeof undoInputSchema>;
export interface DiagnosticState {
  observationId: string;
  pathway: "connection" | "http-500" | "javascript-typeerror";
  nextStep: DiagnosticStep | null;
  activeResults: AnswerStepResult[];
  hypotheses: Hypothesis[];
  scopedOutcome: "in-progress" | "unresolved" | "verified";
  scope: string;
  rootCause: "unknown";
}

interface Plan {
  observation: Observation;
  pathway: DiagnosticState["pathway"];
  steps: [DiagnosticStep, DiagnosticStep];
  hypothesis: Hypothesis;
  scope: string;
  simulated: boolean;
}

const connectionCodes = new Set([
  "ERR_CONNECTION_RESET", "ERR_CONNECTION_REFUSED", "ERR_TIMED_OUT",
  "ERR_CONNECTION_TIMED_OUT", "ERR_NAME_NOT_RESOLVED", "ERR_CONNECTION_CLOSED",
  "ERR_INTERNET_DISCONNECTED",
]);

// Deterministic bounded identity, not a security hash. Existing-ID collisions are rejected.
function planKey(observationId: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const character of observationId) hash = BigInt.asUintN(64, (hash ^ BigInt(character.charCodeAt(0))) * 0x100000001b3n);
  return `plan-${observationId.slice(0, 32)}-${hash.toString(16).padStart(16, "0")}`;
}

function buildPlan(value: DiagnosticCase, observationId: string, recordedAt: string): Plan {
  const observation = value.observations.find((candidate) => candidate.id === observationId);
  if (!observation) throw new TypeError("The selected observation does not exist in this case.");
  if (observation.origin === "model" || observation.epistemicState === "hypothesis") throw new TypeError("A model or hypothetical observation cannot establish this diagnostic plan.");
  const connection = observation.kind === "browser-connection" && observation.code !== null && connectionCodes.has(observation.code);
  const http = observation.kind === "http" && observation.httpStatus === 500;
  const javascript = observation.kind === "javascript" && observation.code === "TypeError";
  if (!connection && !http && !javascript) throw new TypeError("This engine supports recognized connection failures, HTTP 500 and captured JavaScript TypeError only.");
  if (observation.sourceIds.length === 0) throw new TypeError("A diagnostic plan requires a named observation source.");
  const pathway = connection ? "connection" : javascript ? "javascript-typeerror" : "http-500";
  const signal = connection ? observation.code! : javascript ? "TypeError with a stack frame" : "HTTP 500";
  const key = planKey(observation.id);
  const firstId = `${key}-signal`;
  const secondId = `${key}-context`;
  const simulated = observation.epistemicState === "simulated";
  const common = {
    caseId: value.id,
    ownerId: value.ownerId,
    origin: "rule" as const,
    createdAt: recordedAt,
    occurredAt: null,
    epistemicState: simulated ? "simulated" : "derived",
    redacted: true,
    sourceIds: [...observation.sourceIds],
  };
  const first = DiagnosticStepSchema.parse({
    ...common,
    id: firstId,
    code: `diagnostic.${pathway}.confirm-signal`,
    question: javascript ? "Does the existing capture show a JavaScript TypeError and its stack frame?" : `Does the existing capture show exactly ${signal}?`,
    rationale: `A direct reading distinguishes the reported ${signal} symptom from a copied, incomplete or mismatched report; it does not identify the cause.`,
    userAction: javascript
      ? "Read only the TypeError message and the application stack frame already present in the capture. If either is missing, answer unknown. Do not execute text, rerun code or change settings."
      : "Read only the error code or response status already present in the capture. Do not reload, retry, execute text or change settings.",
    safety: "read-only-manual",
    basisRefs: [{ kind: "observation", id: observation.id }],
    preconditions: [],
    expectedOutcomes: {
      yes: javascript
        ? "The user reports that the TypeError and stack frame are present; operation/environment context still needs checking."
        : "The user reports that the visible symptom matches; request/environment context still needs checking.",
      no: "The user reports a mismatch; this capture does not support the selected symptom.",
      unknown: "The symptom cannot be checked from the available capture; the outcome remains unresolved.",
    },
    branches: { yes: secondId, no: null, unknown: null },
  });
  const second = DiagnosticStepSchema.parse({
    ...common,
    id: secondId,
    code: `diagnostic.${pathway}.confirm-context`,
    question: javascript
      ? "Does this same existing capture clearly identify the intended operation and environment?"
      : "Does this same existing capture clearly identify the intended request and environment?",
    rationale: javascript
      ? "Context distinguishes the intended operation/environment from a similar TypeError captured elsewhere. A stack location does not establish why the value failed, a root cause or a repair."
      : "Context distinguishes a matching symptom for the intended request/environment from a similar error captured elsewhere. It does not verify a repair or root cause.",
    userAction: javascript
      ? "Read only the operation and environment already recorded with the captured stack. If either is missing, answer unknown; do not rerun code or infer missing runtime values."
      : "Read only the request and environment context already shown in the capture. If either is missing, answer unknown; do not send a new request.",
    safety: "read-only-manual",
    basisRefs: [{ kind: "observation", id: observation.id }],
    preconditions: [{ stepId: firstId, answer: "yes" }],
    expectedOutcomes: {
      yes: "The user reports matching symptom and context; only that narrow observation is verified.",
      no: javascript
        ? "The context differs; the intended operation/environment remains unresolved."
        : "The context differs; the intended request/environment remains unresolved.",
      unknown: javascript
        ? "The context cannot be established; the intended operation/environment remains unresolved."
        : "The context cannot be established; the intended request/environment remains unresolved.",
    },
    branches: { yes: null, no: null, unknown: null },
  });
  const hypothesis = HypothesisSchema.parse({
    ...common,
    id: `${key}-hypothesis`,
    epistemicState: simulated ? "simulated" : "hypothesis",
    statement: `The existing capture shows ${signal} for the intended ${javascript ? "operation" : "request"} and environment. This is not a root-cause claim.`,
    status: "open",
    supports: [{ kind: "observation", id: observation.id }],
    refutes: [],
    predictedChecks: [firstId, secondId],
  });
  return {
    observation, pathway, steps: [first, second], hypothesis, simulated,
    scope: `User-reported confirmation of ${signal} and the intended ${javascript ? "operation" : "request"}/environment in an existing capture`,
  };
}

function progress(plan: Plan, active: AnswerStepResult[]): Pick<DiagnosticState, "nextStep" | "scopedOutcome"> {
  let nextStep: DiagnosticStep | null = plan.steps[0];
  const preceding: AnswerStepResult[] = [];
  for (const answer of active) {
    if (!nextStep || answer.stepId !== nextStep.id) throw new TypeError("Recorded answer violates the actual diagnostic branch.");
    if (!nextStep.preconditions.every((condition) => preceding.some((result) => result.stepId === condition.stepId && result.answer === condition.answer))) throw new TypeError("Recorded answer violates a diagnostic precondition.");
    preceding.push(answer);
    const nextId: string | null = nextStep.branches[answer.answer];
    nextStep = nextId === null ? null : plan.steps.find((step) => step.id === nextId) ?? null;
  }
  const scopedOutcome = nextStep ? "in-progress" : active.length === 2 && active.every((answer) => answer.answer === "yes") ? "verified" : "unresolved";
  return { nextStep, scopedOutcome };
}

function rebuildHypothesis(plan: Plan, active: AnswerStepResult[]): Hypothesis {
  return HypothesisSchema.parse({
    ...plan.hypothesis,
    status: active.some((answer) => answer.answer === "no") ? "refuted" : progress(plan, active).scopedOutcome === "verified" ? "supported" : "open",
    supports: [...plan.hypothesis.supports, ...active.filter((answer) => answer.answer === "yes").map((answer) => ({ kind: "step-result", id: answer.id }))],
    refutes: active.filter((answer) => answer.answer === "no").map((answer) => ({ kind: "step-result", id: answer.id })),
  });
}

function scopedVerification(value: DiagnosticCase, plan: Plan, active: AnswerStepResult[], id: string, recordedAt: string): Verification {
  const verified = progress(plan, active).scopedOutcome === "verified";
  const context = plan.pathway === "javascript-typeerror" ? "operation/environment" : "request/environment";
  return VerificationSchema.parse({
    id, caseId: value.id, ownerId: value.ownerId,
    origin: "rule", createdAt: recordedAt, occurredAt: null,
    epistemicState: plan.simulated ? "simulated" : "derived", redacted: true,
    sourceIds: [...new Set(active.flatMap((answer) => answer.sourceIds))],
    outcome: verified ? "verified" : "unresolved",
    scope: plan.scope,
    method: "User-reported manual inspection of an existing capture; no background collection",
    environment: value.environment,
    build: null,
    observedOutcome: verified
      ? `The user reported that both the symptom and ${context} context match the existing capture.`
      : `The manual answers do not yet establish both the selected symptom and its ${context} context.`,
    limitations: [
      "The root cause remains unknown; supported hypotheses are not proven causes.",
      "No repair or fix was tested, and no new request or system change was performed.",
      "These are named user reports, not independent instrumentation or access to hidden systems.",
      ...(plan.simulated ? ["This outcome applies only to explicitly simulated fixture data."] : []),
    ],
    resultIds: active.map((answer) => answer.id),
    evidenceIds: [],
  });
}

function sameRecord(actual: unknown, expected: unknown, message: string): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new TypeError(message);
}

function assertObservationAvailable(value: DiagnosticCase, plan: Plan): void {
  for (const sourceId of plan.observation.sourceIds) {
    const source = value.dataSources.find((candidate) => candidate.id === sourceId);
    if (!source || source.revokedAt !== null) throw new TypeError("The observation source is missing or revoked.");
    if (source.kind === "model" || source.origin === "model") throw new TypeError("Model output cannot supply a diagnostic capture.");
  }
}

function manualSource(value: DiagnosticCase, plan: Plan, sourceId: string, recordedAt: string, historical = false): DataSource {
  const source = value.dataSources.find((candidate) => candidate.id === sourceId);
  if (!source) throw new TypeError("Manual answer source does not exist in this case.");
  if (source.revokedAt !== null && (!historical || source.revokedAt <= recordedAt)) throw new TypeError("A revoked source cannot supply a new manual answer.");
  if (source.createdAt > recordedAt) throw new TypeError("Manual answer cannot precede its source record.");
  if (source.origin === "model" || source.kind === "model") throw new TypeError("Model output cannot supply a manual answer.");
  const observedManual = source.kind === "user-report" && source.origin === "manual" && source.epistemicState === "observed";
  const simulatedManual = plan.simulated && source.epistemicState === "simulated" && ["fixture", "user-report"].includes(source.kind) && ["fixture", "manual"].includes(source.origin);
  if ((!observedManual && !simulatedManual) || !source.capabilities.includes("manual-report")) throw new TypeError("Answers require a named observed manual-report source, or a simulated source for a simulated plan.");
  return source;
}

function resultIdentity(value: DiagnosticCase, plan: Plan, source: DataSource, recordedAt: string) {
  return {
    caseId: value.id, ownerId: value.ownerId, origin: source.origin,
    createdAt: recordedAt, occurredAt: null,
    epistemicState: plan.simulated ? "simulated" : "observed", redacted: true,
    sourceIds: [source.id], evidenceIds: [],
  };
}

function planFromCase(value: DiagnosticCase, observationId: string): Plan {
  const firstId = `${planKey(observationId)}-signal`;
  const first = value.steps.find((step) => step.id === firstId);
  if (!first) throw new TypeError("The diagnostic plan has not been initialized.");
  const plan = buildPlan(value, observationId, first.createdAt);
  const expectedIds = new Set(plan.steps.map((step) => step.id));
  if (value.steps.some((step) => step.code.startsWith("diagnostic.") && !expectedIds.has(step.id))) throw new TypeError("Only one diagnostic plan per case is supported.");
  for (const expected of plan.steps) {
    sameRecord(value.steps.find((step) => step.id === expected.id), expected, "Stored diagnostic step differs from its safe, fixed template.");
  }
  return plan;
}

/** Reconstruct every prefix, so an illegal branch cannot be hidden by a later undo. */
function replay(value: DiagnosticCase, plan: Plan): DiagnosticState {
  let active: AnswerStepResult[] = [];
  let verificationIndex = 0;
  let recordedAt = plan.steps[0].createdAt;
  for (const result of value.stepResults) {
    if (result.createdAt < recordedAt) throw new TypeError("Diagnostic history timestamps must not move backwards.");
    recordedAt = result.createdAt;
    if (result.sourceIds.length !== 1) throw new TypeError("A manual event requires exactly one named answer source.");
    const source = manualSource(value, plan, result.sourceIds[0]!, result.createdAt, true);
    const identity = resultIdentity(value, plan, source, result.createdAt);
    const note = redactDiagnosticText(result.note).text;
    const common = { ...identity, id: result.id, sequence: result.sequence, stepId: result.stepId, note };
    if (result.action === "answer") {
      const nextStep = progress(plan, active).nextStep;
      if (nextStep?.id !== result.stepId) throw new TypeError("Recorded answer violates the actual diagnostic branch or repeats an active check.");
      sameRecord(result, StepResultSchema.parse({ ...common, action: "answer", answer: result.answer }), "Recorded answer provenance or redaction differs from an allowed manual event.");
      active.push(result);
      progress(plan, active);
      const verification = value.verifications[verificationIndex++];
      if (!verification) throw new TypeError("Each recorded answer requires its scoped verification record.");
      sameRecord(verification, scopedVerification(value, plan, active, verification.id, result.createdAt), "Scoped verification does not match the recorded manual answers.");
    } else {
      const targetIndex = active.findIndex((answer) => answer.id === result.targetResultId && answer.stepId === result.stepId);
      if (targetIndex < 0) throw new TypeError("Undo must target an active answer in this diagnostic plan.");
      sameRecord(result, StepResultSchema.parse({ ...common, action: "undo", targetResultId: result.targetResultId }), "Recorded undo provenance or redaction differs from an allowed manual event.");
      active = active.slice(0, targetIndex);
    }
  }
  if (verificationIndex !== value.verifications.length) throw new TypeError("Unrelated or fabricated verification history is not part of this diagnostic plan.");
  if (value.updatedAt < recordedAt) throw new TypeError("Case update time precedes its diagnostic history.");
  sameRecord(active, getActiveStepResults(value), "Canonical active results disagree with diagnostic replay.");
  const hypothesis = rebuildHypothesis(plan, active);
  sameRecord(value.hypotheses.find((candidate) => candidate.id === hypothesis.id), hypothesis, "Hypothesis status or links do not match active diagnostic results.");
  const current = progress(plan, active);
  const status = current.scopedOutcome === "verified" ? "verified" : value.stepResults.length === 0 ? "open" : "unresolved";
  if (value.status !== status) throw new TypeError("Case status does not match the scoped diagnostic outcome.");
  return {
    observationId: plan.observation.id, pathway: plan.pathway,
    ...current, activeResults: active, hypotheses: [hypothesis], scope: plan.scope, rootCause: "unknown",
  };
}

/** One selected plan per case; an identical initialization is idempotent. */
export function initializeDiagnosticPlan(value: DiagnosticCase, observationId: string, recordedAt: string): DiagnosticCase {
  const before = parseDiagnosticCase(value);
  DataSourceSchema.shape.id.parse(observationId);
  DataSourceSchema.shape.createdAt.parse(recordedAt);
  const plan = buildPlan(before, observationId, recordedAt);
  if (before.steps.some((step) => step.id === plan.steps[0].id)) {
    getDiagnosticState(before, observationId);
    return before;
  }
  if (before.steps.some((step) => step.code.startsWith("diagnostic.")) || before.stepResults.length > 0 || before.verifications.length > 0) throw new TypeError("Only one diagnostic plan per case is supported; unrelated history cannot be adopted.");
  assertObservationAvailable(before, plan);
  const after = validateCaseUpdate(before, {
    ...before, updatedAt: recordedAt, status: "open",
    steps: [...before.steps, ...plan.steps], hypotheses: [...before.hypotheses, plan.hypothesis],
  });
  getDiagnosticState(after, observationId);
  return after;
}

export function getDiagnosticState(value: DiagnosticCase, observationId: string): DiagnosticState {
  const parsed = parseDiagnosticCase(value);
  DataSourceSchema.shape.id.parse(observationId);
  return replay(parsed, planFromCase(parsed, observationId));
}

/** Find the selected plan without treating an arbitrary observation as an initialized plan. */
export function getCasePlanObservationId(value: DiagnosticCase): string | null {
  const parsed = parseDiagnosticCase(value);
  const step = parsed.steps.find((candidate) => candidate.code.startsWith("diagnostic."));
  if (!step) return null;
  const observationId = step.basisRefs.find((reference) => reference.kind === "observation")?.id;
  if (!observationId) throw new TypeError("The diagnostic plan requires an observation reference.");
  getDiagnosticState(parsed, observationId);
  return observationId;
}

export function hasDiagnosticPlan(value: DiagnosticCase): boolean {
  return getCasePlanObservationId(value) !== null;
}

function finishTransition(before: DiagnosticCase, plan: Plan, result: StepResult, active: AnswerStepResult[], recordedAt: string, verification?: Verification): DiagnosticCase {
  const after = validateCaseUpdate(before, {
    ...before,
    updatedAt: recordedAt,
    status: progress(plan, active).scopedOutcome === "verified" ? "verified" : "unresolved",
    stepResults: [...before.stepResults, result],
    hypotheses: before.hypotheses.map((hypothesis) => hypothesis.id === plan.hypothesis.id ? rebuildHypothesis(plan, active) : hypothesis),
    verifications: verification ? [...before.verifications, verification] : before.verifications,
  });
  getDiagnosticState(after, plan.observation.id);
  return after;
}

export function answerDiagnosticStep(value: DiagnosticCase, input: AnswerDiagnosticStepInput): DiagnosticCase {
  const before = parseDiagnosticCase(value);
  const parsed = answerInputSchema.parse(input);
  const state = getDiagnosticState(before, parsed.observationId);
  const plan = planFromCase(before, parsed.observationId);
  assertObservationAvailable(before, plan);
  if (state.nextStep?.id !== parsed.stepId) throw new TypeError("Only the currently allowed diagnostic step can be answered; undo before repeating a check.");
  const source = manualSource(before, plan, parsed.sourceId, parsed.recordedAt);
  const result = StepResultSchema.parse({
    ...resultIdentity(before, plan, source, parsed.recordedAt),
    id: parsed.resultId, sequence: before.stepResults.length + 1,
    stepId: parsed.stepId, action: "answer", answer: parsed.answer,
    note: redactDiagnosticText(parsed.note).text,
  });
  if (result.action !== "answer") throw new TypeError("Expected an answer event.");
  const active = [...state.activeResults, result];
  return finishTransition(before, plan, result, active, parsed.recordedAt, scopedVerification(before, plan, active, parsed.verificationId, parsed.recordedAt));
}

export function undoDiagnosticStep(value: DiagnosticCase, input: UndoDiagnosticStepInput): DiagnosticCase {
  const before = parseDiagnosticCase(value);
  const parsed = undoInputSchema.parse(input);
  const state = getDiagnosticState(before, parsed.observationId);
  const plan = planFromCase(before, parsed.observationId);
  const targetIndex = state.activeResults.findIndex((answer) => answer.id === parsed.targetResultId);
  const target = state.activeResults[targetIndex];
  if (!target) throw new TypeError("Undo must target an active answer in this diagnostic plan.");
  const source = manualSource(before, plan, parsed.sourceId, parsed.recordedAt);
  const result = StepResultSchema.parse({
    ...resultIdentity(before, plan, source, parsed.recordedAt),
    id: parsed.resultId, sequence: before.stepResults.length + 1,
    stepId: target.stepId, action: "undo", targetResultId: target.id,
    note: redactDiagnosticText(parsed.note).text,
  });
  return finishTransition(before, plan, result, state.activeResults.slice(0, targetIndex), parsed.recordedAt);
}
