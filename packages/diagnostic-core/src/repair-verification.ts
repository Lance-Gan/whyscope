import { z } from "zod";
import { initializeDiagnosticPlan } from "./engine.ts";
import { validateDiagnosticImportText } from "./import.ts";
import { getIntakeEntityIds } from "./intake.ts";
import { CASE_SCHEMA_VERSION, DataSourceSchema, EvidenceSchema, REPAIR_SCOPE, RepairHttpEventSchema, RepairPhaseFactsSchema, RepairVerificationSchema,
  parseDiagnosticCase, repairCheckEvidenceText, repairExpectedStatus, repairOutcome, validateCaseUpdate, validateRepairExecution, type DiagnosticCase, type Evidence, type RepairVerification } from "./model.ts";
import { classify } from "./recognition.ts";
import { redactDiagnosticText } from "./redaction.ts";

export const MAX_REPAIR_CAPTURE_BYTES = 65_536;
const phaseSchema = RepairPhaseFactsSchema.extend({ stdout: z.string().max(8192), stderr: z.string().max(8192), events: z.array(RepairHttpEventSchema).length(3) });
const captureSchema = z.strictObject({ version: z.literal(1), runId: DataSourceSchema.shape.id, collectedAt: DataSourceSchema.shape.createdAt,
  environment: z.literal("controlled-local-node"), nodeVersion: RepairVerificationSchema.shape.nodeVersion, change: z.enum(["fix", "none"]),
  before: phaseSchema, after: phaseSchema, cleanup: RepairVerificationSchema.shape.cleanup.omit({ evidenceId: true }) });
export type RepairCapture = z.infer<typeof captureSchema>;
export interface RepairContext { caseId: string; ownerId: string; recordedAt: string; retention: "session" | "until-deleted" }
export interface RepairView {
  outcome: "not-run" | "verified" | "unresolved" | "reopened"; scope: string; latest: RepairVerification | null; history: RepairVerification[];
  testIdeas: { id: string; label: string; status: "not-run" }[]; limitations: string[];
}
const limitations = [
  "Only the fixed HTTP checks in a disposable local Node demo were exercised; this does not verify an external incident or production repair.",
  "A passing run is evidence for its recorded build and environment only. It does not establish general root cause or guarantee future behavior.",
  "Command output is untrusted source data, never an instruction to execute. Artifact hashes identify supplied bytes, not independently certified authorship.",
  "A later failed run reopens the local repair conclusion without erasing earlier runs or changing manual diagnostic answers.",
];
const encoder = new TextEncoder();
const invalid = () => new TypeError("Repair capture is invalid or outside the controlled verification scope.");
function checkJson(input: unknown): void {
  let nodes = 0, bytes = 0;
  const seen = new Set<object>();
  const visit = (value: unknown, depth: number): void => {
    if (++nodes > 4000 || depth > 12) throw invalid();
    if (typeof value === "string") {
      bytes += encoder.encode(value).byteLength;
      if (bytes > MAX_REPAIR_CAPTURE_BYTES || encoder.encode(value).byteLength > 8192) throw invalid();
      for (const character of value) { const code = character.codePointAt(0)!; if ((code >= 0xd800 && code <= 0xdfff) || (code < 32 && ![9, 10, 13].includes(code)) || (code >= 127 && code <= 159)) throw invalid(); }
      return;
    }
    if (value === null || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) return;
    if (typeof value !== "object" || seen.has(value)) throw invalid();
    seen.add(value);
    if (Array.isArray(value)) {
      if (Object.getPrototypeOf(value) !== Array.prototype || value.length > 20 || Reflect.ownKeys(value).length !== value.length + 1) throw invalid();
      for (let index = 0; index < value.length; index++) { const descriptor = Object.getOwnPropertyDescriptor(value, String(index)); if (!descriptor || !("value" in descriptor)) throw invalid(); visit(descriptor.value, depth + 1); }
    } else {
      if (![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw invalid();
      const keys = Reflect.ownKeys(value); if (keys.length > 32) throw invalid();
      for (const key of keys) { const descriptor = Object.getOwnPropertyDescriptor(value, key); if (typeof key !== "string" || ["__proto__", "constructor", "prototype"].includes(key) || !descriptor?.enumerable || !("value" in descriptor)) throw invalid(); visit(key, depth + 1); visit(descriptor.value, depth + 1); }
    }
    seen.delete(value);
  };
  visit(input, 0); if (encoder.encode(JSON.stringify(input)).byteLength > MAX_REPAIR_CAPTURE_BYTES) throw invalid();
}
function phaseText(name: "before" | "after", phase: RepairCapture["before"]): string {
  return [`${name === "before" ? "Before" : "After"} controlled regression`, `Command: ${phase.command}`, `Exit code: ${phase.exitCode}`, `Build: ${phase.commitSha}`, `Artifact SHA-256: ${phase.artifactSha256}`,
    `Started: ${phase.startedAt}`, `Finished: ${phase.finishedAt}`, ...phase.events.map(event => `${event.checkId}: ${event.method} ${event.path} → HTTP ${event.statusCode} at ${event.occurredAt}`),
    `Standard output:\n${phase.stdout || "(no output)"}`, `Standard error:\n${phase.stderr || "(no output)"}`].join("\n");
}
export function previewRepairCapture(input: unknown): { capture: RepairCapture; text: string; warnings: string[] } {
  checkJson(input);
  const value = captureSchema.parse(input);
  if (redactDiagnosticText(value.runId).changed || redactDiagnosticText(value.nodeVersion).changed) throw invalid();
  for (const name of ["before", "after"] as const) {
    const phase = value[name];
    if (phase.branch !== (name === "before" ? "controlled/baseline" : "controlled/repair-verification") || phase.startedAt > phase.activatedAt || phase.startedAt > phase.finishedAt || phase.activatedAt > phase.finishedAt
      || new Set(phase.events.map(event => event.checkId)).size !== 3) throw invalid();
    for (const event of phase.events) if (event.path !== (event.checkId === "health-response" ? "/health" : "/failure") || event.occurredAt < phase.startedAt || event.occurredAt < phase.activatedAt || event.occurredAt > phase.finishedAt) throw invalid();
    phase.stdout = redactDiagnosticText(phase.stdout).text; phase.stderr = redactDiagnosticText(phase.stderr).text;
    validateRepairExecution(phase);
    validateDiagnosticImportText(phaseText(name, phase));
  }
  if (value.before.exitCode === 0 || !value.before.events.some(event => event.checkId === "failure-response" && event.statusCode === 500)
    || value.after.startedAt < value.before.finishedAt || value.cleanup.completedAt < value.after.finishedAt || value.collectedAt < value.cleanup.completedAt) throw invalid();
  checkJson(value);
  return { capture: value, text: [REPAIR_SCOPE, phaseText("before", value.before), phaseText("after", value.after), `Cleanup: repository removed=${value.cleanup.repositoryRemoved}; servers closed=${value.cleanup.serversClosed} at ${value.cleanup.completedAt}`].join("\n\n"), warnings: [...limitations, "Review the redacted command logs before retaining this local verification."] };
}

const contextSchema = z.strictObject({ caseId: DataSourceSchema.shape.caseId, ownerId: DataSourceSchema.shape.ownerId, recordedAt: DataSourceSchema.shape.createdAt, retention: DataSourceSchema.shape.retention });
function runFacts(capture: RepairCapture, context: RepairContext, sequence: number, original?: Evidence) {
  if (context.recordedAt < capture.collectedAt) throw invalid();
  const ids = getIntakeEntityIds(context.caseId);
  const common = { caseId: context.caseId, ownerId: context.ownerId, origin: "connector" as const, createdAt: context.recordedAt, occurredAt: null, epistemicState: "observed" as const, redacted: true };
  const source = (kind: "runtime" | "repository", capability: "read-runtime" | "read-repository") => DataSourceSchema.parse({ ...common, id: `${ids.sourceId}-repair-${sequence}-${kind === "runtime" ? "run" : "git"}`,
    kind, label: kind === "runtime" ? "Actual disposable local regression runner" : "Read-only build identities from the disposable verification repository", consent: "explicit", capabilities: [capability],
    scope: kind === "runtime" ? "Retained actual loopback requests, command results and cleanup from the explicitly authorized fixed demo; no external or production access" : "Read-only metadata for disposable baseline and candidate commits/artifacts; no arbitrary repository access or remote writes", retention: context.retention, revokedAt: null });
  const runtime = source("runtime", "read-runtime"), repository = source("repository", "read-repository");
  const evidence: Evidence[] = [];
  const add = (content: string, occurredAt: string, repairRun: NonNullable<Evidence["repairRun"]>) => {
    validateDiagnosticImportText(content);
    const item = EvidenceSchema.parse({ ...common, id: `${ids.evidenceId}-repair-${sequence}-${evidence.length}`, sourceIds: repairRun.signal === "build" ? [runtime.id, repository.id] : [runtime.id],
      kind: repairRun.signal === "request" ? "http" : repairRun.signal === "check" ? "check-result" : "text", occurredAt, collectedAt: capture.collectedAt, content, scope: REPAIR_SCOPE,
      qualityFlags: ["partial", "redacted"], derivedFrom: [], traceId: null, repairRun });
    evidence.push(item); return item;
  };
  const projectPhase = (name: "before" | "after"): RepairVerification["before"] => {
    const phase = capture[name];
    const build = add(`${name} controlled artifact activation\nBranch: ${phase.branch}\nCommit: ${phase.commitSha}\nArtifact SHA-256: ${phase.artifactSha256}\nActivation: ${phase.activatedAt}\nEnvironment: ${capture.environment}\nNode: ${capture.nodeVersion}\nThis is a local disposable artifact, not production deployment.`, phase.activatedAt,
      { signal: "build", runId: capture.runId, phase: name, branch: phase.branch, commitSha: phase.commitSha, artifactSha256: phase.artifactSha256, activatedAt: phase.activatedAt, environment: capture.environment, nodeVersion: capture.nodeVersion });
    const checks = phase.events.map(event => {
      const request = add(`HTTP ${event.statusCode}\n${event.method} ${event.path}\nFixed check: ${event.checkId}\nActual request time: ${event.occurredAt}\nSource: controlled disposable loopback API; no headers, credentials or response body retained.`, event.occurredAt,
        { signal: "request", runId: capture.runId, phase: name, checkId: event.checkId, method: event.method, path: event.path, statusCode: event.statusCode });
      return { checkId: event.checkId, expectedStatus: repairExpectedStatus(event.checkId), actualStatus: event.statusCode, occurredAt: event.occurredAt, evidenceId: request.id };
    });
    const checkMetadata = { signal: "check" as const, runId: capture.runId, phase: name, command: phase.command, exitCode: phase.exitCode, startedAt: phase.startedAt, finishedAt: phase.finishedAt, stdout: phase.stdout, stderr: phase.stderr };
    const check = add(repairCheckEvidenceText(checkMetadata), phase.finishedAt, checkMetadata);
    return { branch: phase.branch, commitSha: phase.commitSha, artifactSha256: phase.artifactSha256, activatedAt: phase.activatedAt, startedAt: phase.startedAt,
      finishedAt: phase.finishedAt, command: phase.command, exitCode: phase.exitCode, buildEvidenceId: build.id, checkEvidenceId: check.id, checks };
  };
  const before = projectPhase("before"), after = projectPhase("after");
  const cleanupEvidence = add(`Actual disposable verification cleanup\nRepository removed: ${capture.cleanup.repositoryRemoved}\nServers closed: ${capture.cleanup.serversClosed}\nCompleted: ${capture.cleanup.completedAt}\nNo production system was modified.`, capture.cleanup.completedAt, { signal: "cleanup", runId: capture.runId, ...capture.cleanup });
  const baselineEvidence = evidence.find(item => item.id === before.checks.find(check => check.checkId === "failure-response")!.evidenceId)!;
  const originalEvidence = original ?? baselineEvidence;
  const cleanup = { ...capture.cleanup, evidenceId: cleanupEvidence.id };
  const record = RepairVerificationSchema.parse({ ...common, id: `${ids.evidenceId}-repair-record-${sequence}`, origin: "rule", epistemicState: "derived", occurredAt: null,
    sequence, runId: capture.runId, originalEvidenceId: originalEvidence.id, environment: capture.environment, nodeVersion: capture.nodeVersion, change: capture.change,
    outcome: repairOutcome({ before, after, cleanup, change: capture.change }), scope: REPAIR_SCOPE, before, after, cleanup, limitations: [...limitations],
    sourceIds: [...new Set([...evidence.flatMap(item => item.sourceIds), ...originalEvidence.sourceIds])] });
  const relations: DiagnosticCase["relations"] = before.checks.map((check, index) => {
    const following = after.checks.find(item => item.checkId === check.checkId)!;
    return { ...common, id: `${ids.evidenceId}-repair-compare-${sequence}-${index}`, origin: "rule", epistemicState: "derived", sourceIds: [runtime.id],
      from: { kind: "evidence", id: check.evidenceId }, to: { kind: "evidence", id: following.evidenceId }, kind: "computed", evidenceIds: [check.evidenceId, following.evidenceId], traceId: null,
      rationale: `Before/after comparison of the same fixed ${check.checkId} in this disposable run. Observed statuses ${check.actualStatus} → ${following.actualStatus}; not proof of external repair or general causation.` };
  });
  return { sources: [runtime, repository], runtime, evidence, relations, record, baselineEvidence };
}

export function createCaseFromRepairCapture(input: unknown, context: RepairContext): DiagnosticCase {
  const { capture } = previewRepairCapture(input), parsed = contextSchema.parse(context);
  const ids = getIntakeEntityIds(parsed.caseId), facts = runFacts(capture, parsed, 1);
  const manual = DataSourceSchema.parse({ id: `${ids.sourceId}-manual`, caseId: parsed.caseId, ownerId: parsed.ownerId, origin: "manual", createdAt: parsed.recordedAt, occurredAt: null,
    epistemicState: "observed", redacted: true, kind: "user-report", label: "User inspection of the original controlled HTTP capture", consent: "local-only", capabilities: ["manual-report"],
    scope: "Manual triage answers remain separate from actual local repair checks", retention: parsed.retention, revokedAt: null });
  const recognition = classify(facts.baselineEvidence.content, { source: facts.runtime, caseId: parsed.caseId, ownerId: parsed.ownerId, recordedAt: parsed.recordedAt,
    observationId: ids.observationId, evidenceId: facts.baselineEvidence.id });
  const value = parseDiagnosticCase({ schemaVersion: CASE_SCHEMA_VERSION, id: parsed.caseId, ownerId: parsed.ownerId, origin: "connector", createdAt: parsed.recordedAt, updatedAt: parsed.recordedAt,
    epistemicState: "derived", redacted: true, displayMode: "guided", status: "open", environment: "Disposable local Node HTTP regression; no external service or production state verified",
    dataSources: [...facts.sources, manual], observations: recognition.observations.map(item => ({ ...item, occurredAt: facts.baselineEvidence.occurredAt })), evidence: facts.evidence, relations: facts.relations,
    hypotheses: [], steps: [], stepResults: [], verifications: [], repairVerifications: [facts.record] });
  return initializeDiagnosticPlan(value, value.observations[0]!.id, parsed.recordedAt);
}
export function appendRepairCapture(value: DiagnosticCase, input: unknown, context: { recordedAt: string }): DiagnosticCase {
  const before = parseDiagnosticCase(value), { capture } = previewRepairCapture(input);
  const parsed = z.strictObject({ recordedAt: DataSourceSchema.shape.createdAt }).parse(context), history = before.repairVerifications ?? [];
  if (!history.length || history.length >= 20 || parsed.recordedAt < before.updatedAt || history.some(record => record.runId === capture.runId)) throw invalid();
  const original = before.evidence.find(item => item.id === history[0]!.originalEvidenceId)!;
  const retention = before.dataSources.some(source => source.retention === "until-deleted") ? "until-deleted" : "session";
  const facts = runFacts(capture, { caseId: before.id, ownerId: before.ownerId, recordedAt: parsed.recordedAt, retention }, history.length + 1, original);
  return validateCaseUpdate(before, { ...before, updatedAt: parsed.recordedAt, dataSources: [...before.dataSources, ...facts.sources], evidence: [...before.evidence, ...facts.evidence],
    relations: [...before.relations, ...facts.relations], repairVerifications: [...history, facts.record] });
}
export function buildRepairView(input: DiagnosticCase): RepairView {
  const value = parseDiagnosticCase(input), history = value.repairVerifications ?? [], latest = history.at(-1) ?? null;
  return { outcome: latest === null ? "not-run" : latest.outcome === "verified" ? "verified" : history.slice(0, -1).some(record => record.outcome === "verified") ? "reopened" : "unresolved",
    scope: REPAIR_SCOPE, latest, history, testIdeas: [{ id: "repeat-recorded-checks", label: "Repeat the recorded checks against the same candidate build.", status: "not-run" },
      { id: "test-adjacent-inputs", label: "Test additional boundary inputs under separately authorized local checks.", status: "not-run" }], limitations: [...limitations] };
}
