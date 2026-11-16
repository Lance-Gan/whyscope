import { z } from "zod";
import { initializeDiagnosticPlan } from "./engine.ts";
import { validateDiagnosticImportText } from "./import.ts";
import { getIntakeEntityIds } from "./intake.ts";
import { CASE_SCHEMA_VERSION, CodeContextEvidenceSchema, CodeContextPathSchema, CodeGeneratedLocationSchema, CodeMappingSchema,
  DataSourceSchema, EvidenceSchema, parseDiagnosticCase, type DiagnosticCase, type Evidence } from "./model.ts";
import { classify } from "./recognition.ts";
import { redactDiagnosticText } from "./redaction.ts";

export const MAX_CODE_CONTEXT_BYTES = 65_536;
export const MAX_CODE_CONTEXT_ERRORS = 20;
export const CODE_CONTEXT_ASSOCIATION_WINDOW_MS = 300_000;
const encoder = new TextEncoder();
const timestamp = DataSourceSchema.shape.createdAt;
const repositorySchema = CodeContextEvidenceSchema.options[0].omit({ signal: true });
const releaseSchema = CodeContextEvidenceSchema.options[1].omit({ signal: true });
const errorSchema = z.strictObject({ id: DataSourceSchema.shape.id, occurredAt: timestamp.nullable(), message: z.string().min(1).max(1024),
  stack: z.string().min(1).max(4096), generated: CodeGeneratedLocationSchema, mapping: CodeMappingSchema });
const captureSchema = z.strictObject({ version: z.literal(1), collectedAt: timestamp, repository: repositorySchema,
  release: releaseSchema, errors: z.array(errorSchema).min(1).max(MAX_CODE_CONTEXT_ERRORS) });
export type CodeContextCapture = z.infer<typeof captureSchema>;
export interface CodeContextCaptureContext { caseId: string; ownerId: string; recordedAt: string; retention: "session" | "until-deleted" }
export interface CodeContextPreview { capture: CodeContextCapture; text: string; warnings: string[] }
export interface CodeContextOccurrence {
  errorId: string; evidenceId: string; occurredAt: string | null; message: string; stack: string;
  generated: z.infer<typeof CodeGeneratedLocationSchema>;
  mapping: z.infer<typeof CodeMappingSchema> & { evidenceId: string };
}
export interface CodeContextGroup {
  id: string; label: string; count: number; firstOccurredAt: string | null; lastOccurredAt: string | null;
  evidenceIds: string[]; occurrences: CodeContextOccurrence[];
}
export interface CodeContextView {
  repository: (z.infer<typeof repositorySchema> & { evidenceId: string }) | null;
  release: (z.infer<typeof releaseSchema> & { evidenceId: string }) | null;
  groups: CodeContextGroup[];
  temporalAssociations: { relationId: string; releaseEvidenceId: string; errorEvidenceId: string; deltaMs: number; description: string }[];
  limitations: string[];
}
const invalid = () => new TypeError("Code context is invalid, unsupported, or outside the permitted bounded snapshot.");

function boundedJson(input: unknown): void {
  let nodes = 0, bytes = 0;
  const seen = new Set<object>();
  const visit = (value: unknown, depth: number): void => {
    if (++nodes > 5000 || depth > 12) throw invalid();
    if (typeof value === "string") {
      bytes += encoder.encode(value).byteLength;
      if (value.length > 8192 || bytes > MAX_CODE_CONTEXT_BYTES) throw invalid();
      for (const character of value) {
        const code = character.codePointAt(0)!;
        if ((code >= 0xd800 && code <= 0xdfff) || (code < 32 && ![9, 10, 13].includes(code)) || (code >= 127 && code <= 159)) throw invalid();
      }
      return;
    }
    if (value === null || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) return;
    if (typeof value !== "object" || seen.has(value)) throw invalid();
    seen.add(value);
    if (Array.isArray(value)) {
      if (Object.getPrototypeOf(value) !== Array.prototype || value.length > MAX_CODE_CONTEXT_ERRORS || Reflect.ownKeys(value).length !== value.length + 1) throw invalid();
      for (let index = 0; index < value.length; index++) {
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        if (!descriptor || !("value" in descriptor)) throw invalid();
        visit(descriptor.value, depth + 1);
      }
    } else {
      if (![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw invalid();
      const keys = Reflect.ownKeys(value);
      if (keys.length > 24) throw invalid();
      for (const key of keys) {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (typeof key !== "string" || ["__proto__", "constructor", "prototype"].includes(key) || !descriptor?.enumerable || !("value" in descriptor)) throw invalid();
        visit(key, depth + 1); visit(descriptor.value, depth + 1);
      }
    }
    seen.delete(value);
  };
  visit(input, 0);
  if (encoder.encode(JSON.stringify(input)).byteLength > MAX_CODE_CONTEXT_BYTES) throw invalid();
}
function cleanText(value: string, max: number): string {
  if (encoder.encode(value).byteLength > max) throw invalid();
  const cleaned = redactDiagnosticText(value).text;
  if (cleaned.length > max || !cleaned.trim()) throw invalid();
  validateDiagnosticImportText(`Code context: ${cleaned}`);
  return cleaned;
}
function cleanPath(value: string): string {
  CodeContextPathSchema.parse(value);
  let privateSegment = false;
  const path = value.split("/").map(segment => {
    const next = privateSegment ? "[REDACTED]" : redactDiagnosticText(segment).text;
    privateSegment = /^(?:password|passwd|secret|token|api[-_]?key|session|authorization|cookie|email)$/i.test(segment);
    return next;
  }).join("/");
  return CodeContextPathSchema.parse(path);
}
function sanitize(input: unknown): CodeContextCapture {
  boundedJson(input);
  const value = captureSchema.parse(input);
  value.repository.label = cleanText(value.repository.label, 500);
  value.repository.subject = cleanText(value.repository.subject, 500);
  value.release.label = cleanText(value.release.label, 500);
  const originalArtifactFile = value.release.artifactFile;
  value.release.artifactFile = cleanPath(originalArtifactFile);
  const ids = new Set<string>();
  value.errors = value.errors.map(error => {
    if (ids.has(error.id) || redactDiagnosticText(error.id).changed || (error.occurredAt !== null && error.occurredAt > value.collectedAt)) throw invalid();
    ids.add(error.id);
    if (error.generated.file !== originalArtifactFile || !error.stack.includes(`${error.generated.file}:${error.generated.line}:${error.generated.column}`)) throw invalid();
    if (error.mapping.status === "missing" ? value.release.sourceMapSha256 !== null : value.release.sourceMapSha256 === null) throw invalid();
    const file = cleanPath(error.generated.file);
    return { ...error, message: cleanText(error.message, 1024), stack: cleanText(error.stack.replaceAll(error.generated.file, file), 4096),
      generated: { ...error.generated, file }, mapping: { ...error.mapping,
        sourcePath: error.mapping.sourcePath === null ? null : cleanPath(error.mapping.sourcePath),
        excerpt: error.mapping.excerpt === null ? null : cleanText(error.mapping.excerpt, 2048), reason: cleanText(error.mapping.reason, 500) } };
  });
  boundedJson(value);
  return captureSchema.parse(value);
}
const repositoryText = (capture: CodeContextCapture) => `Read-only repository snapshot: ${capture.repository.label}\nCommit: ${capture.repository.commitSha}\nCommit metadata time: ${capture.repository.committedAt}\nSubject: ${capture.repository.subject}\nA commit identifies source context; it does not establish the failure cause.`;
const releaseText = (capture: CodeContextCapture) => `Controlled local artifact activation: ${capture.release.label}\nActivation time: ${capture.release.activatedAt}\nArtifact: ${capture.release.artifactFile}\nArtifact SHA-256: ${capture.release.artifactSha256}\nSource-map SHA-256: ${capture.release.sourceMapSha256 ?? "unknown / no map supplied"}\nThis records local test activation, not a production deployment. Hashes identify supplied bytes; they are not authenticity certificates.`;
const errorText = (error: CodeContextCapture["errors"][number]) => `${error.stack}\nCaptured message: ${error.message}\nActual occurrence: ${error.occurredAt ?? "unknown"}\nGenerated frame: ${error.generated.file}:${error.generated.line}:${error.generated.column}`;
const mappingText = (error: CodeContextCapture["errors"][number]) => error.mapping.status === "mapped"
  ? `Derived source-map lookup for ${error.generated.file}:${error.generated.line}:${error.generated.column}\nOriginal location: ${error.mapping.sourcePath}:${error.mapping.line}:${error.mapping.column}\nSource excerpt:\n${error.mapping.excerpt}\nMapping basis: ${error.mapping.reason}\nMapping associates locations; it does not prove that this source line caused the failure.`
  : `Source context: unknown (${error.mapping.status})\nGenerated frame: ${error.generated.file}:${error.generated.line}:${error.generated.column}\nReason: ${error.mapping.reason}\nNo original source location or source excerpt was invented.`;
const limitations = [
  "Repository access is read-only and explicitly limited to the controlled local snapshot; no remote or production modification is performed.",
  "Source-map results and grouping are derived context, not a root-cause or repair claim. Missing maps remain unknown.",
  "Activation is a controlled local artifact event, not a production deployment. The five-minute temporal window is an explicit comparison rule, not causal evidence.",
  "Grouping compares complete redacted messages and normalized stack frames, ignoring only frame line/column drift. Every occurrence remains retained; redacted signatures are conservatively kept separate.",
  "Artifact and map hashes identify supplied bytes; they do not authenticate a source or authorize repository access.",
];
export function previewCodeContextCapture(input: unknown): CodeContextPreview {
  const capture = sanitize(input);
  const parts = [repositoryText(capture), releaseText(capture), ...capture.errors.flatMap(error => [errorText(error), mappingText(error)])];
  parts.forEach(validateDiagnosticImportText);
  return { capture, text: parts.join("\n\n"), warnings: [...limitations, "Text redaction is best effort. Review source excerpts and stack text before importing."] };
}

export function createCaseFromCodeContext(input: unknown, context: CodeContextCaptureContext): DiagnosticCase {
  const { capture } = previewCodeContextCapture(input);
  const parsed = z.strictObject({ caseId: DataSourceSchema.shape.caseId, ownerId: DataSourceSchema.shape.ownerId, recordedAt: timestamp, retention: DataSourceSchema.shape.retention }).parse(context);
  const ids = getIntakeEntityIds(parsed.caseId);
  const common = { caseId: parsed.caseId, ownerId: parsed.ownerId, origin: "connector" as const, createdAt: parsed.recordedAt, occurredAt: null, epistemicState: "observed" as const, redacted: true };
  const makeSource = (suffix: string, kind: "repository" | "runtime", capability: "read-repository" | "read-runtime", label: string, scope: string) => DataSourceSchema.parse({
    ...common, id: `${ids.sourceId}-${suffix}`, kind, label, consent: "explicit", capabilities: [capability], scope, retention: parsed.retention, revokedAt: null,
  });
  const repository = makeSource("repo", "repository", "read-repository", `Read-only Git: ${capture.repository.label}`.slice(0, 500), "Supplied authorized controlled repository metadata and source-map snapshot; no arbitrary path access, remote access or writes");
  const runtime = makeSource("runtime", "runtime", "read-runtime", "Controlled local JavaScript runtime and artifact activation", "Actual supplied local runtime occurrences and artifact activation only; not production deployment or repair verification");
  const manual = DataSourceSchema.parse({ ...common, id: `${ids.sourceId}-manual`, origin: "manual", kind: "user-report", label: "User inspection of retained code context",
    consent: "local-only", capabilities: ["manual-report"], scope: "Manual answers based on retained evidence; no execution of imported source", retention: parsed.retention, revokedAt: null });
  const evidence: Evidence[] = [];
  const add = (content: string, sourceIds: string[], occurredAt: string | null, codeContext: NonNullable<Evidence["codeContext"]>, derivedFrom: Evidence["derivedFrom"] = []) => {
    const derived = codeContext.signal === "mapping";
    const item = EvidenceSchema.parse({ ...common, id: `${ids.evidenceId}-${evidence.length}`, sourceIds, occurredAt, kind: ["error", "mapping"].includes(codeContext.signal) ? "stack" : "text",
      origin: derived ? "rule" : "connector", epistemicState: derived ? "derived" : "observed", content, scope: derived ? "Deterministic location mapping from supplied artifact/source-map context; not causal proof" : "Supplied controlled local snapshot; observed source data is not independently certified",
      collectedAt: capture.collectedAt, qualityFlags: ["partial", "redacted"], derivedFrom, traceId: null, codeContext });
    evidence.push(item); return item;
  };
  const repositoryEvidence = add(repositoryText(capture), [repository.id], capture.repository.committedAt, { signal: "repository", ...capture.repository });
  const releaseEvidence = add(releaseText(capture), [runtime.id], capture.release.activatedAt, { signal: "release", ...capture.release });
  const observations: DiagnosticCase["observations"] = [];
  const relations: DiagnosticCase["relations"] = [];
  capture.errors.forEach((error, index) => {
    const original = add(errorText(error), [runtime.id], error.occurredAt, { signal: "error", errorId: error.id, message: error.message, stack: error.stack, generated: error.generated });
    const recognition = classify(errorText(error), { source: runtime, caseId: parsed.caseId, ownerId: parsed.ownerId, recordedAt: parsed.recordedAt,
      observationId: `${ids.observationId}-${index}`, evidenceId: original.id });
    observations.push(...recognition.observations.map(observation => ({ ...observation, occurredAt: error.occurredAt })));
    add(mappingText(error), [repository.id, runtime.id], null, { signal: "mapping", errorId: error.id, generated: error.generated, mapping: error.mapping,
      artifactSha256: capture.release.artifactSha256, sourceMapSha256: capture.release.sourceMapSha256 }, [{ kind: "evidence", id: original.id }, { kind: "evidence", id: repositoryEvidence.id }]);
    const delta = error.occurredAt === null ? Number.NaN : Date.parse(error.occurredAt) - Date.parse(capture.release.activatedAt);
    if (Number.isFinite(delta) && delta >= 0 && delta <= CODE_CONTEXT_ASSOCIATION_WINDOW_MS) relations.push({ ...common, id: `${ids.evidenceId}-time-${index}`, sourceIds: [runtime.id],
      origin: "rule", epistemicState: "derived", from: { kind: "evidence", id: releaseEvidence.id }, to: { kind: "evidence", id: original.id }, kind: "occurred-near-in-time",
      evidenceIds: [releaseEvidence.id, original.id], traceId: null, rationale: `The error occurred ${delta} ms after controlled local activation, within the disclosed 5-minute window. Temporal association only; not production deployment or evidence of causation.` });
  });
  const value = parseDiagnosticCase({ schemaVersion: CASE_SCHEMA_VERSION, id: parsed.caseId, ownerId: parsed.ownerId, origin: "connector", createdAt: parsed.recordedAt, updatedAt: parsed.recordedAt,
    epistemicState: "derived", redacted: true, displayMode: "guided", status: "open", environment: "Controlled local Git/artifact/JavaScript snapshot; production state unknown",
    dataSources: [repository, runtime, manual], observations, evidence, relations, hypotheses: [], steps: [], stepResults: [], verifications: [] });
  const primary = observations.find(observation => observation.kind === "javascript" && observation.code === "TypeError");
  return primary ? initializeDiagnosticPlan(value, primary.id, parsed.recordedAt) : value;
}

function signature(occurrence: CodeContextOccurrence): string {
  const normalizedStack = occurrence.stack.split("\n").map(line => /^\s*at\s+/.test(line) ? line.trim().replace(/:\d+:\d+(\)?)$/, ":?:?$1") : line).join("\n");
  const key = JSON.stringify([occurrence.message, normalizedStack, occurrence.generated.file]);
  // Redaction can collapse distinct secrets/messages to the same visible text.
  // Keep those occurrences separate rather than treating withheld text as equal.
  return /\[(?:REDACTED|USER)\]/.test(key) ? JSON.stringify([key, occurrence.errorId]) : key;
}
function fingerprint(value: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const character of value) hash = BigInt.asUintN(64, (hash ^ BigInt(character.codePointAt(0)!)) * 0x100000001b3n);
  return hash.toString(16).padStart(16, "0");
}

/** A read-only projection from typed canonical metadata, never JSON guessed from content. */
export function buildCodeContextView(input: DiagnosticCase): CodeContextView {
  const value = parseDiagnosticCase(input);
  let repository: CodeContextView["repository"] = null, release: CodeContextView["release"] = null;
  const mappings = new Map<string, CodeContextOccurrence["mapping"]>();
  for (const evidence of value.evidence) {
    const metadata = evidence.codeContext;
    if (metadata?.signal === "repository") repository = { evidenceId: evidence.id, label: metadata.label, commitSha: metadata.commitSha, committedAt: metadata.committedAt, subject: metadata.subject };
    if (metadata?.signal === "release") release = { evidenceId: evidence.id, label: metadata.label, activatedAt: metadata.activatedAt, artifactFile: metadata.artifactFile, artifactSha256: metadata.artifactSha256, sourceMapSha256: metadata.sourceMapSha256 };
    if (metadata?.signal === "mapping") mappings.set(metadata.errorId, { evidenceId: evidence.id, ...metadata.mapping });
  }
  // Full signatures decide equality. Fingerprints are display identities only;
  // even a hash collision cannot merge different signatures.
  const groups = new Map<string, CodeContextOccurrence[]>();
  for (const evidence of value.evidence) {
    const metadata = evidence.codeContext;
    if (metadata?.signal !== "error") continue;
    const mapping = mappings.get(metadata.errorId);
    if (!mapping) throw invalid();
    const occurrence: CodeContextOccurrence = { errorId: metadata.errorId, evidenceId: evidence.id, occurredAt: evidence.occurredAt,
      message: metadata.message, stack: metadata.stack, generated: { ...metadata.generated }, mapping };
    const key = signature(occurrence);
    const group = groups.get(key) ?? []; group.push(occurrence); groups.set(key, group);
  }
  const signatures = [...groups.keys()].sort();
  const collisionBuckets = new Map<string, string[]>();
  for (const key of signatures) { const hash = fingerprint(key); const bucket = collisionBuckets.get(hash) ?? []; bucket.push(key); collisionBuckets.set(hash, bucket); }
  const projected = signatures.map(key => {
    const occurrences = groups.get(key)!.sort((a, b) => (a.occurredAt ?? "~").localeCompare(b.occurredAt ?? "~") || a.errorId.localeCompare(b.errorId));
    const hash = fingerprint(key), bucket = collisionBuckets.get(hash)!;
    const times = occurrences.flatMap(occurrence => occurrence.occurredAt === null ? [] : [occurrence.occurredAt]).sort();
    return { id: `group-${hash}${bucket.length > 1 ? `-${bucket.indexOf(key) + 1}` : ""}`, label: occurrences[0]!.stack.split("\n")[0]!.slice(0, 160), count: occurrences.length,
      firstOccurredAt: times[0] ?? null, lastOccurredAt: times.at(-1) ?? null, evidenceIds: occurrences.map(occurrence => occurrence.evidenceId), occurrences };
  });
  return { repository, release, groups: projected,
    temporalAssociations: value.relations.flatMap(relation => {
      if (relation.kind !== "occurred-near-in-time" || relation.from.kind !== "evidence" || relation.to.kind !== "evidence") return [];
      const from = value.evidence.find(evidence => evidence.id === relation.from.id), to = value.evidence.find(evidence => evidence.id === relation.to.id);
      if (from?.codeContext?.signal !== "release" || to?.codeContext?.signal !== "error" || from.occurredAt === null || to.occurredAt === null) return [];
      return [{ relationId: relation.id, releaseEvidenceId: from.id, errorEvidenceId: to.id, deltaMs: Date.parse(to.occurredAt) - Date.parse(from.occurredAt), description: relation.rationale }];
    }), limitations: [...limitations] };
}
