import { getCasePlanObservationId, getDiagnosticState } from "./engine.ts";
import { buildEvidenceView } from "./evidence-view.ts";
import { parseDiagnosticCase, type EntityRef, type RepairVerification } from "./model.ts";
import { redactDiagnosticText } from "./redaction.ts";
import { buildRepairView } from "./repair-verification.ts";

const safeText = (text: string): string => redactDiagnosticText(text).text;
function safeId(id: string): string {
  if (safeText(id) !== id) throw new TypeError("Review sensitive identifiers before exporting a report.");
  return id;
}
const safeIds = (ids: string[]): string[] => ids.map(safeId);
const safeRefs = (refs: EntityRef[]): EntityRef[] => refs.map(ref => ({ kind: ref.kind, id: safeId(ref.id) }));
const localLink = (kind: string, id: string): string => `#${kind}:${safeId(id)}`;

function repairPhase(phase: RepairVerification["before"]) {
  return {
    branch: safeText(phase.branch), commitSha: safeId(phase.commitSha), artifactSha256: safeId(phase.artifactSha256),
    activatedAt: phase.activatedAt, startedAt: phase.startedAt, finishedAt: phase.finishedAt,
    command: safeText(phase.command), exitCode: phase.exitCode,
    buildEvidenceId: safeId(phase.buildEvidenceId), checkEvidenceId: safeId(phase.checkEvidenceId),
    checks: phase.checks.map(check => ({ checkId: safeId(check.checkId), expectedStatus: check.expectedStatus,
      actualStatus: check.actualStatus, occurredAt: check.occurredAt, evidenceId: safeId(check.evidenceId) })),
  };
}

/**
 * A deterministic report projection, not a restorable case or public share link.
 * Raw captures, request headers/bodies, ownership and editing credentials are omitted.
 */
export function buildDiagnosticReport(input: unknown) {
  const value = parseDiagnosticCase(input);
  const observationId = getCasePlanObservationId(value);
  const state = observationId ? getDiagnosticState(value, observationId) : null;
  if (!state && (value.stepResults.length || value.verifications.length || value.status === "verified")) {
    throw new TypeError("A report requires replayable check and verification history.");
  }
  const activeIds = new Set(state?.activeResults.map(result => result.id) ?? []);
  const evidenceView = buildEvidenceView(value);
  const supportedRelationIds = new Set(evidenceView.edges.map(edge => edge.ref.id));
  const repairView = buildRepairView(value);
  const repairHistory = repairView.history.map(record => ({
    id: safeId(record.id), sequence: record.sequence, runId: safeId(record.runId), historical: true as const,
    originalEvidenceId: safeId(record.originalEvidenceId), recordedAt: record.createdAt, provenance: record.epistemicState,
    environment: safeText(record.environment), nodeVersion: safeText(record.nodeVersion), change: record.change,
    outcome: record.outcome, scope: safeText(record.scope), before: repairPhase(record.before), after: repairPhase(record.after),
    cleanup: { repositoryRemoved: record.cleanup.repositoryRemoved, serversClosed: record.cleanup.serversClosed,
      completedAt: record.cleanup.completedAt, evidenceId: safeId(record.cleanup.evidenceId) },
    limitations: record.limitations.map(safeText), sourceIds: safeIds(record.sourceIds),
  }));
  return {
    format: "whyscope-diagnostic-report" as const,
    version: 1 as const,
    case: { id: safeId(value.id), createdAt: value.createdAt, updatedAt: value.updatedAt, provenance: value.epistemicState, environment: safeText(value.environment), displayMode: value.displayMode },
    scope: {
      outcome: state?.scopedOutcome ?? "unresolved",
      description: state?.scope ?? "No supported diagnostic plan is established by this capture.",
      rootCause: "unknown" as const,
      repairTested: repairHistory.length > 0,
      unknowns: ["Root cause is not established by this report.", repairHistory.length > 0
        ? "Only the recorded disposable local checks were run; no external incident or production repair was verified."
        : "No repair or current system behavior was independently tested."],
    },
    repair: {
      outcome: repairView.outcome, scope: safeText(repairView.scope), latest: repairHistory.at(-1) ?? null, history: repairHistory,
      testIdeas: repairView.testIdeas.map(idea => ({ id: safeId(idea.id), label: safeText(idea.label), status: idea.status })),
      limitations: repairView.limitations.map(safeText),
    },
    observations: value.observations.map(observation => ({
      id: safeId(observation.id), link: localLink("observation", observation.id), kind: observation.kind,
      summary: safeText(observation.summary), details: safeText(observation.details), provenance: observation.epistemicState,
      precision: observation.precision, eventTime: observation.occurredAt, sourceIds: safeIds(observation.sourceIds), evidenceIds: safeIds(observation.evidenceIds),
    })),
    evidence: value.evidence.map(evidence => ({
      id: safeId(evidence.id), link: localLink("evidence", evidence.id), kind: evidence.kind, provenance: evidence.epistemicState,
      eventTime: evidence.occurredAt, collectedAt: evidence.collectedAt, sourceIds: safeIds(evidence.sourceIds),
      scope: safeText(evidence.scope), qualityFlags: evidence.qualityFlags, derivedFrom: safeRefs(evidence.derivedFrom), rawContent: "omitted" as const,
      ...(evidence.component ? { component: { layer: evidence.component.layer, kind: evidence.component.kind, name: safeText(evidence.component.name) } } : {}),
    })),
    sources: value.dataSources.map(source => ({
      id: safeId(source.id), link: localLink("source", source.id), label: safeText(source.label), kind: source.kind, origin: source.origin,
      provenance: source.epistemicState, scope: safeText(source.scope), consent: source.consent, retention: source.retention, revokedAt: source.revokedAt,
    })),
    relationships: value.relations.filter(relation => supportedRelationIds.has(relation.id)).map(relation => ({
      id: safeId(relation.id), kind: relation.kind, from: safeRefs([relation.from])[0]!, to: safeRefs([relation.to])[0]!,
      provenance: relation.epistemicState, sourceIds: safeIds(relation.sourceIds), evidenceIds: safeIds(relation.evidenceIds),
      rationale: safeText(relation.rationale), causality: "not established" as const,
    })),
    withheldRelationships: evidenceView.excludedRelationIds.map(id => ({
      id: safeId(id), reason: "Insufficient eligible capture support; excluded from the investigation graph and report relationships." as const,
    })),
    hypotheses: value.hypotheses.map(hypothesis => ({
      id: safeId(hypothesis.id), statement: safeText(hypothesis.statement), status: hypothesis.status, provenance: hypothesis.epistemicState,
      supports: safeRefs(hypothesis.supports), refutes: safeRefs(hypothesis.refutes), sourceIds: safeIds(hypothesis.sourceIds),
    })),
    checks: value.steps.map(step => ({
      id: safeId(step.id), question: safeText(step.question), rationale: safeText(step.rationale), userAction: safeText(step.userAction),
      safety: step.safety, basisRefs: safeRefs(step.basisRefs), sourceIds: safeIds(step.sourceIds), provenance: step.epistemicState,
    })),
    history: value.stepResults.map(result => ({
      id: safeId(result.id), stepId: safeId(result.stepId), sequence: result.sequence, action: result.action,
      ...(result.action === "answer" ? { answer: result.answer } : { targetResultId: safeId(result.targetResultId) }),
      active: activeIds.has(result.id), recordedAt: result.createdAt, eventTime: result.occurredAt,
      provenance: result.epistemicState, note: safeText(result.note), sourceIds: safeIds(result.sourceIds), evidenceIds: safeIds(result.evidenceIds),
    })),
    verificationHistory: value.verifications.map(verification => ({
      id: safeId(verification.id), historical: true as const, outcome: verification.outcome, scope: safeText(verification.scope),
      method: safeText(verification.method), environment: safeText(verification.environment), build: verification.build === null ? null : safeText(verification.build),
      observedOutcome: safeText(verification.observedOutcome), limitations: verification.limitations.map(safeText),
      recordedAt: verification.createdAt, provenance: verification.epistemicState,
      resultIds: safeIds(verification.resultIds), evidenceIds: safeIds(verification.evidenceIds),
    })),
    privacy: {
      rawCapturesIncluded: false as const, publicSharingEnabled: false as const,
      warnings: ["Automatic redaction is best effort. Review the report before sharing.", "Raw captures and request headers/bodies are omitted; this is not a full case backup.", "Fragment links identify records within this report; they are not public case URLs.", "Deleting a case cannot recall report files you already downloaded or shared."],
    },
  };
}

export type DiagnosticReport = ReturnType<typeof buildDiagnosticReport>;
