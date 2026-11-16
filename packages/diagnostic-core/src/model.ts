import { z } from "zod";

export const CASE_SCHEMA_VERSION = 1 as const;
export const MAX_CASE_BYTES = 1_048_576;
export const MAX_CASE_ENTITIES = 256;

const id = z.string().min(1).max(100).regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/);
const shortText = z.string().min(1).max(500);
const text = z.string().max(8_192);
const ids = z.array(id).max(MAX_CASE_ENTITIES);
const utcTimestamp = z.iso.datetime({ offset: false, precision: 3 });
export const EpistemicStateSchema = z.enum(["observed", "derived", "hypothesis", "simulated"]);
export const OriginSchema = z.enum(["manual", "import", "connector", "rule", "model", "fixture"]);
export const CaseModeSchema = z.enum(["guided", "advanced"]);
export const StepAnswerSchema = z.enum(["yes", "no", "unknown"]);
export const EntityRefSchema = z.strictObject({
  kind: z.enum(["data-source", "observation", "evidence", "relation", "hypothesis", "step", "step-result", "verification"]),
  id,
});
const refs = z.array(EntityRefSchema).max(MAX_CASE_ENTITIES);
const identity = {
  id,
  caseId: id,
  ownerId: id,
  origin: OriginSchema,
  createdAt: utcTimestamp,
  // An absent event time is unknown, never replaced with the collection time.
  occurredAt: utcTimestamp.nullable(),
  epistemicState: EpistemicStateSchema,
  redacted: z.boolean(),
};
const sourcedIdentity = { ...identity, sourceIds: ids };

export const DataSourceSchema = z.strictObject({
  ...identity,
  kind: z.enum(["user-report", "import", "browser", "telemetry", "repository", "runtime", "rule", "model", "fixture"]),
  label: shortText,
  consent: z.enum(["local-only", "explicit"]),
  capabilities: z.array(z.enum(["manual-report", "read-import", "read-browser", "read-telemetry", "read-repository", "read-runtime", "local-computation"])).max(4),
  scope: shortText,
  retention: z.enum(["session", "until-deleted"]),
  revokedAt: utcTimestamp.nullable(),
});

export const ObservationSchema = z.strictObject({
  ...sourcedIdentity,
  kind: z.enum(["browser-connection", "javascript", "http", "unknown"]),
  summary: shortText,
  details: text,
  precision: z.enum(["reported", "recorded", "inferred"]),
  code: z.string().min(1).max(128).nullable(),
  httpStatus: z.number().int().min(100).max(599).nullable(),
  evidenceIds: ids,
});

const telemetrySpanId = z.string().regex(/^[0-9a-f]{16}$/).refine(value => !/^0+$/.test(value));
const telemetryNanoTime = z.string().regex(/^[1-9][0-9]{0,19}$/).refine(value => BigInt(value) <= 18_446_744_073_709_551_615n);
export const TelemetryEvidenceSchema = z.discriminatedUnion("signal", [
  z.strictObject({ signal: z.literal("span"), serviceName: shortText, spanId: telemetrySpanId,
    parentSpanId: telemetrySpanId.nullable(), startTimeUnixNano: telemetryNanoTime.nullable(), endTimeUnixNano: telemetryNanoTime.nullable(),
    status: z.enum(["unset", "ok", "error"]) }),
  z.strictObject({ signal: z.literal("log"), serviceName: shortText, spanId: telemetrySpanId.nullable(),
    timeUnixNano: telemetryNanoTime.nullable(), observedTimeUnixNano: telemetryNanoTime.nullable(),
    severityText: z.string().max(40), severityNumber: z.number().int().min(0).max(24).nullable() }),
]);

export const CodeContextPathSchema = z.string().min(1).max(300).regex(/^[A-Za-z0-9_.@[\] -]+(?:\/[A-Za-z0-9_.@[\] -]+)*$/)
  .refine(value => value.split("/").every(segment => segment !== "." && segment !== ".." && segment.trim() === segment
    && !/^(?:\.env(?:[.-].*)?|\.git|\.aws|\.ssh|\.npmrc|\.netrc|credentials|id_rsa|id_ed25519)$/i.test(segment) && !/\.(?:pem|key|p12|pfx)$/i.test(segment)));
const codePosition = z.number().int().min(1).max(1_000_000);
const artifactHash = z.string().regex(/^[0-9a-f]{64}$/);
export const CodeGeneratedLocationSchema = z.strictObject({ file: CodeContextPathSchema, line: codePosition, column: codePosition });
export const CodeMappingSchema = z.strictObject({
  status: z.enum(["mapped", "missing", "unmapped"]), sourcePath: CodeContextPathSchema.nullable(), line: codePosition.nullable(), column: codePosition.nullable(),
  excerpt: z.string().min(1).max(2048).nullable(), reason: shortText,
}).superRefine((value, context) => {
  const fields = [value.sourcePath, value.line, value.column, value.excerpt];
  if (value.status === "mapped" ? fields.some(field => field === null) : fields.some(field => field !== null)) context.addIssue({ code: "custom", message: "Mapping results must be complete, or explicitly unavailable." });
});
export const CodeContextEvidenceSchema = z.discriminatedUnion("signal", [
  z.strictObject({ signal: z.literal("repository"), label: shortText, commitSha: z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/), committedAt: utcTimestamp, subject: shortText }),
  z.strictObject({ signal: z.literal("release"), label: shortText, activatedAt: utcTimestamp, artifactFile: CodeContextPathSchema,
    artifactSha256: artifactHash, sourceMapSha256: artifactHash.nullable() }),
  z.strictObject({ signal: z.literal("error"), errorId: id, message: z.string().min(1).max(1024), stack: z.string().min(1).max(4096), generated: CodeGeneratedLocationSchema }),
  z.strictObject({ signal: z.literal("mapping"), errorId: id, generated: CodeGeneratedLocationSchema, mapping: CodeMappingSchema,
    artifactSha256: artifactHash, sourceMapSha256: artifactHash.nullable() }),
]);

export const EvidenceSchema = z.strictObject({
  ...sourcedIdentity,
  kind: z.enum(["text", "http", "stack", "trace", "check-result"]),
  content: text,
  scope: shortText,
  collectedAt: utcTimestamp,
  qualityFlags: z.array(z.enum(["user-reported", "partial", "redacted", "synthetic"])).max(4),
  derivedFrom: refs,
  traceId: z.string().min(1).max(128).nullable(),
  telemetry: TelemetryEvidenceSchema.optional(),
  codeContext: CodeContextEvidenceSchema.optional(),
});

export const RelationSchema = z.strictObject({
  ...sourcedIdentity,
  from: EntityRefSchema,
  to: EntityRefSchema,
  kind: z.enum(["explicit-trace", "computed", "occurred-near-in-time", "suggested"]),
  evidenceIds: ids,
  rationale: shortText,
  traceId: z.string().min(1).max(128).nullable(),
});

export const HypothesisSchema = z.strictObject({
  ...sourcedIdentity,
  epistemicState: z.enum(["hypothesis", "simulated"]),
  statement: shortText,
  status: z.enum(["open", "supported", "refuted"]),
  supports: refs,
  refutes: refs,
  predictedChecks: ids,
});

export const DiagnosticStepSchema = z.strictObject({
  ...sourcedIdentity,
  code: id,
  question: shortText,
  rationale: shortText,
  userAction: shortText,
  safety: z.literal("read-only-manual"),
  basisRefs: refs,
  preconditions: z.array(z.strictObject({ stepId: id, answer: StepAnswerSchema })).max(32),
  expectedOutcomes: z.strictObject({ yes: shortText, no: shortText, unknown: shortText }),
  branches: z.strictObject({ yes: id.nullable(), no: id.nullable(), unknown: id.nullable() }),
});

const stepResultIdentity = {
  ...sourcedIdentity,
  sequence: z.number().int().min(1).max(MAX_CASE_ENTITIES),
  stepId: id,
  note: text,
  evidenceIds: ids,
};
export const StepResultSchema = z.discriminatedUnion("action", [
  z.strictObject({ ...stepResultIdentity, action: z.literal("answer"), answer: StepAnswerSchema }),
  z.strictObject({ ...stepResultIdentity, action: z.literal("undo"), targetResultId: id }),
]);

export const VerificationSchema = z.strictObject({
  ...sourcedIdentity,
  outcome: z.enum(["verified", "unresolved"]),
  scope: shortText,
  method: shortText,
  environment: shortText,
  build: shortText.nullable(),
  observedOutcome: shortText,
  limitations: z.array(shortText).min(1).max(32),
  resultIds: ids,
  evidenceIds: ids,
});

export type EpistemicState = z.infer<typeof EpistemicStateSchema>;
export type Origin = z.infer<typeof OriginSchema>;
export type CaseMode = z.infer<typeof CaseModeSchema>;
export type StepAnswer = z.infer<typeof StepAnswerSchema>;
export type EntityRef = z.infer<typeof EntityRefSchema>;
export type DataSource = z.infer<typeof DataSourceSchema>;
export type Observation = z.infer<typeof ObservationSchema>;
export type Evidence = z.infer<typeof EvidenceSchema>;
export type Relation = z.infer<typeof RelationSchema>;
export type Hypothesis = z.infer<typeof HypothesisSchema>;
export type DiagnosticStep = z.infer<typeof DiagnosticStepSchema>;
export type StepResult = z.infer<typeof StepResultSchema>;
export type AnswerStepResult = Extract<StepResult, { action: "answer" }>;
export type Verification = z.infer<typeof VerificationSchema>;

const caseShape = z.strictObject({
  schemaVersion: z.literal(CASE_SCHEMA_VERSION),
  id,
  ownerId: id,
  origin: OriginSchema,
  createdAt: utcTimestamp,
  updatedAt: utcTimestamp,
  epistemicState: EpistemicStateSchema,
  redacted: z.boolean(),
  displayMode: CaseModeSchema,
  status: z.enum(["open", "unresolved", "verified"]),
  environment: shortText,
  dataSources: z.array(DataSourceSchema).max(MAX_CASE_ENTITIES),
  observations: z.array(ObservationSchema).max(MAX_CASE_ENTITIES),
  evidence: z.array(EvidenceSchema).max(MAX_CASE_ENTITIES),
  relations: z.array(RelationSchema).max(MAX_CASE_ENTITIES),
  hypotheses: z.array(HypothesisSchema).max(MAX_CASE_ENTITIES),
  steps: z.array(DiagnosticStepSchema).max(MAX_CASE_ENTITIES),
  stepResults: z.array(StepResultSchema).max(MAX_CASE_ENTITIES),
  verifications: z.array(VerificationSchema).max(MAX_CASE_ENTITIES),
});

export type DiagnosticCase = z.infer<typeof caseShape>;
type Entity = DataSource | Observation | Evidence | Relation | Hypothesis | DiagnosticStep | StepResult | Verification;
type IndexedEntity = { kind: EntityRef["kind"]; entity: Entity; links: EntityRef[]; lineage: EntityRef[] };

function references(kind: EntityRef["kind"], values: string[]): EntityRef[] {
  return values.map((value) => ({ kind, id: value }));
}

function indexEntities(value: DiagnosticCase): IndexedEntity[] {
  const indexed: IndexedEntity[] = [];
  const add = (kind: EntityRef["kind"], entity: Entity, lineage: EntityRef[] = [], structure: EntityRef[] = []) => {
    const sources = "sourceIds" in entity ? references("data-source", entity.sourceIds) : [];
    indexed.push({ kind, entity, lineage: [...sources, ...lineage], links: [...sources, ...lineage, ...structure] });
  };
  value.dataSources.forEach((entity) => add("data-source", entity));
  value.observations.forEach((entity) => add("observation", entity, references("evidence", entity.evidenceIds)));
  value.evidence.forEach((entity) => add("evidence", entity, entity.derivedFrom));
  value.relations.forEach((entity) => add("relation", entity, [entity.from, entity.to, ...references("evidence", entity.evidenceIds)]));
  value.hypotheses.forEach((entity) => add("hypothesis", entity, [...entity.supports, ...entity.refutes], references("step", entity.predictedChecks)));
  value.steps.forEach((entity) => add("step", entity, entity.basisRefs, references("step", [
    ...entity.preconditions.map((condition) => condition.stepId),
    ...Object.values(entity.branches).filter((branch): branch is string => branch !== null),
  ])));
  value.stepResults.forEach((entity) => add("step-result", entity, references("evidence", entity.evidenceIds), [
    { kind: "step", id: entity.stepId },
    ...(entity.action === "undo" ? references("step-result", [entity.targetResultId]) : []),
  ]));
  value.verifications.forEach((entity) => add("verification", entity, [
    ...references("step-result", entity.resultIds), ...references("evidence", entity.evidenceIds),
  ]));
  return indexed;
}

function activeAnswers(results: StepResult[], problem: (message: string) => void): AnswerStepResult[] {
  let active: AnswerStepResult[] = [];
  results.forEach((result, index) => {
    if (result.sequence !== index + 1) problem("Step result sequence must be contiguous and ordered from 1.");
    if (result.action === "answer") {
      if (active.some((answer) => answer.stepId === result.stepId)) problem("Revisiting a step requires an undo event before another answer.");
      active.push(result);
    } else {
      const targetIndex = active.findIndex((answer) => answer.id === result.targetResultId && answer.stepId === result.stepId);
      if (targetIndex < 0) problem("Undo must target an earlier active answer for the same step.");
      else active = active.slice(0, targetIndex);
    }
  });
  return active;
}

function validateInvariants(value: DiagnosticCase, context: z.RefinementCtx): void {
  const problem = (message: string, path: (string | number)[] = []) => context.addIssue({ code: "custom", message, path });
  if (value.updatedAt < value.createdAt) problem("Case updatedAt precedes createdAt.");
  const indexed = indexEntities(value);
  const byId = new Map<string, IndexedEntity>();
  for (const entry of indexed) {
    const entity = entry.entity;
    if (entity.id === value.id || byId.has(entity.id)) problem(`Duplicate entity identity: ${entity.id}.`);
    byId.set(entity.id, entry);
    if (entity.ownerId !== value.ownerId || entity.caseId !== value.id) problem(`Entity ${entity.id} must belong to this case and owner.`);
    if (entity.origin === "fixture" && entity.epistemicState !== "simulated") problem(`Fixture ${entity.id} must remain simulated.`);
    if (entity.origin === "model" && entity.epistemicState !== "hypothesis") problem(`Model output ${entity.id} must remain a hypothesis.`);
    if (entity.epistemicState === "observed" && "sourceIds" in entity && entity.sourceIds.length === 0) problem(`Observed entity ${entity.id} requires a named source.`);
    if ("sourceIds" in entity && new Set(entity.sourceIds).size !== entity.sourceIds.length) problem(`Duplicate source reference on ${entity.id}.`);
  }
  for (const entry of indexed) {
    for (const link of entry.links) {
      const target = byId.get(link.id);
      if (!target || target.kind !== link.kind) problem(`Invalid ${link.kind} reference ${link.id} on ${entry.entity.id}.`);
      if (link.id === entry.entity.id) problem(`Self reference on ${entry.entity.id}.`);
    }
  }
  for (const source of value.dataSources) {
    if (source.kind === "fixture" && source.epistemicState !== "simulated") problem(`Fixture source ${source.id} must remain simulated.`);
    if (source.kind === "model" && source.epistemicState !== "hypothesis") problem(`Model source ${source.id} must remain a hypothesis.`);
    if (source.revokedAt !== null && source.revokedAt < source.createdAt) problem(`Source ${source.id} was revoked before creation.`);
  }

  // Fixed-point propagation handles indirect provenance and cycles without recursive traversal.
  const simulated = new Set(indexed.filter(({ entity }) => entity.epistemicState === "simulated" || entity.origin === "fixture").map(({ entity }) => entity.id));
  const model = new Set(indexed.filter(({ entity, kind }) => entity.origin === "model" || (kind === "data-source" && (entity as DataSource).kind === "model")).map(({ entity }) => entity.id));
  const inferred = new Set(indexed.filter(({ entity, kind }) =>
    (kind === "relation" && (entity as Relation).kind !== "explicit-trace") ||
    (["evidence", "observation", "hypothesis"].includes(kind) && ["derived", "hypothesis"].includes(entity.epistemicState)),
  ).map(({ entity }) => entity.id));
  let changed = true;
  while (changed) {
    changed = false;
    for (const { entity, links, lineage } of indexed) {
      for (const [taint, dependencies] of [[simulated, links], [model, links], [inferred, lineage]] as const) {
        if (!taint.has(entity.id) && dependencies.some((link) => taint.has(link.id))) {
          taint.add(entity.id);
          changed = true;
        }
      }
    }
  }
  for (const { entity, kind } of indexed) {
    if (simulated.has(entity.id) && entity.epistemicState !== "simulated") problem(`Simulated provenance on ${entity.id} cannot be relabeled.`);
    if (model.has(entity.id) && entity.epistemicState === "observed") problem(`Model provenance on ${entity.id} cannot become observed.`);
    if (["observation", "evidence", "relation"].includes(kind) && inferred.has(entity.id) && entity.epistemicState === "observed") problem(`Inferred provenance on ${entity.id} cannot become observed.`);
  }
  if ((simulated.size > 0 || value.origin === "fixture") && value.epistemicState !== "simulated") problem("A case containing simulated provenance must remain simulated.");
  if ((model.size > 0 || value.origin === "model") && value.epistemicState === "observed") problem("A case containing model provenance cannot be observed.");

  for (const evidence of value.evidence) {
    if (evidence.kind !== "trace" && evidence.traceId !== null) problem(`Only trace evidence may carry a traceId: ${evidence.id}.`);
    if (evidence.kind === "trace" && evidence.traceId === null) problem(`Trace evidence ${evidence.id} requires an explicit traceId.`);
    if (evidence.redacted && !evidence.qualityFlags.includes("redacted")) problem(`Redacted evidence ${evidence.id} requires its quality flag.`);
    if (evidence.telemetry) {
      const metadata = evidence.telemetry;
      if (!evidence.sourceIds.some(sourceId => value.dataSources.some(source => source.id === sourceId && source.kind === "telemetry" && source.capabilities.includes("read-telemetry")))) problem(`Telemetry evidence ${evidence.id} requires a named telemetry source.`);
      if (evidence.traceId !== null && (!/^[0-9a-f]{32}$/.test(evidence.traceId) || /^0+$/.test(evidence.traceId))) problem(`Telemetry evidence ${evidence.id} has an invalid trace ID.`);
      if ((metadata.signal === "span" || metadata.spanId !== null) && evidence.traceId === null) problem(`Telemetry span context on ${evidence.id} requires a trace ID.`);
      const nanos = metadata.signal === "span" ? metadata.startTimeUnixNano : metadata.timeUnixNano;
      const eventTime = nanos === null ? null : new Date(Number(BigInt(nanos) / 1_000_000n)).toISOString();
      if (evidence.occurredAt !== eventTime) problem(`Telemetry occurrence time on ${evidence.id} must match the exported timestamp, or remain unknown.`);
      if (metadata.signal === "span" && (metadata.parentSpanId === metadata.spanId || (metadata.startTimeUnixNano !== null && metadata.endTimeUnixNano !== null && BigInt(metadata.endTimeUnixNano) < BigInt(metadata.startTimeUnixNano)))) problem(`Invalid telemetry span interval or self parent on ${evidence.id}.`);
    }
    if (evidence.telemetry && evidence.codeContext) problem(`Evidence ${evidence.id} cannot be both telemetry and code context.`);
  }
  const codeRecords = value.evidence.filter(evidence => evidence.codeContext);
  if (codeRecords.length) {
    const repositories = codeRecords.filter(evidence => evidence.codeContext?.signal === "repository");
    const releases = codeRecords.filter(evidence => evidence.codeContext?.signal === "release");
    if (repositories.length !== 1 || releases.length !== 1) problem("Code context requires one unambiguous repository and local artifact activation snapshot.");
    const repository = repositories[0];
    const release = releases[0];
    const releaseMetadata = release?.codeContext?.signal === "release" ? release.codeContext : null;
    const errors = new Map<string, Evidence>();
    const mappings = new Set<string>();
    for (const evidence of codeRecords) {
      const metadata = evidence.codeContext!;
      const hasSource = (kind: "repository" | "runtime", capability: "read-repository" | "read-runtime") => evidence.sourceIds.some(sourceId => value.dataSources.some(source => source.id === sourceId && source.kind === kind && source.consent === "explicit" && source.capabilities.includes(capability)));
      if (metadata.signal === "repository" || metadata.signal === "mapping") {
        if (!hasSource("repository", "read-repository")) problem(`Code evidence ${evidence.id} requires explicitly permitted repository provenance.`);
      }
      if (metadata.signal !== "repository" && !hasSource("runtime", "read-runtime")) problem(`Code evidence ${evidence.id} requires explicitly permitted runtime provenance.`);
      if (metadata.signal === "mapping") {
        if (evidence.epistemicState !== "derived" || evidence.origin !== "rule" || evidence.occurredAt !== null) problem(`Code mapping ${evidence.id} must remain a derived result with no invented event time.`);
      } else if (evidence.epistemicState !== "observed" || evidence.origin !== "connector") problem(`Code context ${evidence.id} must retain its observed connector source.`);
      if (metadata.signal === "repository" && evidence.occurredAt !== metadata.committedAt) problem(`Repository time on ${evidence.id} must match the recorded commit metadata.`);
      if (metadata.signal === "release" && evidence.occurredAt !== metadata.activatedAt) problem(`Activation time on ${evidence.id} must match the local artifact record.`);
      if (metadata.signal === "error") {
        if (errors.has(metadata.errorId)) problem(`Duplicate code error occurrence ${metadata.errorId}.`);
        errors.set(metadata.errorId, evidence);
        if (metadata.generated.file !== releaseMetadata?.artifactFile || evidence.kind !== "stack") problem(`Runtime error ${evidence.id} must identify the captured artifact and stack.`);
      }
    }
    for (const evidence of codeRecords) {
      const metadata = evidence.codeContext;
      if (metadata?.signal !== "mapping") continue;
      const original = errors.get(metadata.errorId);
      if (mappings.has(metadata.errorId)) problem(`Duplicate source mapping for ${metadata.errorId}.`);
      mappings.add(metadata.errorId);
      if (!original || original.codeContext?.signal !== "error" || JSON.stringify(original.codeContext.generated) !== JSON.stringify(metadata.generated)
        || !evidence.derivedFrom.some(ref => ref.kind === "evidence" && ref.id === original.id)
        || !evidence.derivedFrom.some(ref => ref.kind === "evidence" && ref.id === repository?.id)) problem(`Mapping ${evidence.id} must cite its exact runtime occurrence and repository evidence.`);
      if (metadata.artifactSha256 !== releaseMetadata?.artifactSha256 || metadata.sourceMapSha256 !== releaseMetadata?.sourceMapSha256
        || (metadata.mapping.status === "missing" ? metadata.sourceMapSha256 !== null : metadata.sourceMapSha256 === null)) problem(`Mapping ${evidence.id} must preserve the captured artifact/map identities.`);
    }
    if (errors.size !== mappings.size) problem("Every code error occurrence needs an explicit mapped or unknown source-context result.");
  }
  const telemetrySpans = new Map<string, Evidence>();
  for (const evidence of value.evidence) {
    if (evidence.telemetry?.signal !== "span") continue;
    const key = `${evidence.traceId}:${evidence.telemetry.spanId}`;
    if (telemetrySpans.has(key)) problem(`Duplicate telemetry span context on ${evidence.id}.`);
    telemetrySpans.set(key, evidence);
  }
  for (const evidence of telemetrySpans.values()) {
    if (evidence.telemetry?.signal !== "span") continue;
    const seen = new Set([evidence.telemetry.spanId]);
    let parent = evidence.telemetry.parentSpanId;
    while (parent !== null) {
      if (seen.has(parent)) { problem(`Telemetry parent cycle on ${evidence.id}.`); break; }
      seen.add(parent);
      const metadata: Evidence["telemetry"] = telemetrySpans.get(`${evidence.traceId}:${parent}`)?.telemetry;
      parent = metadata?.signal === "span" ? metadata.parentSpanId : null;
    }
  }
  for (const relation of value.relations) {
    if (!["observation", "evidence"].includes(relation.from.kind) || !["observation", "evidence"].includes(relation.to.kind)) problem(`Relation ${relation.id} endpoints must be observations or evidence.`);
    if (relation.from.id === relation.to.id) problem(`Relation ${relation.id} requires distinct endpoints.`);
    if (relation.epistemicState === "observed" && relation.evidenceIds.length === 0) problem(`Observed relation ${relation.id} requires supporting evidence.`);
    if (relation.kind === "occurred-near-in-time") {
      const from = value.evidence.find(evidence => relation.from.kind === "evidence" && evidence.id === relation.from.id);
      const to = value.evidence.find(evidence => relation.to.kind === "evidence" && evidence.id === relation.to.id);
      const codeAlias = [relation.from, relation.to].some(endpoint => endpoint.kind === "observation" && value.observations.some(observation => observation.id === endpoint.id
        && observation.evidenceIds.some(id => value.evidence.some(evidence => evidence.id === id && evidence.codeContext))));
      if (from?.codeContext || to?.codeContext || codeAlias) {
        const delta = from?.occurredAt && to?.occurredAt ? Date.parse(to.occurredAt) - Date.parse(from.occurredAt) : Number.NaN;
        if (from?.codeContext?.signal !== "release" || to?.codeContext?.signal !== "error" || !Number.isFinite(delta) || delta < 0 || delta > 300_000
          || !relation.evidenceIds.includes(from.id) || !relation.evidenceIds.includes(to.id)) problem(`Code time association ${relation.id} requires actual activation/error times within the disclosed window.`);
      }
    }
    if (relation.kind === "explicit-trace") {
      const traceEvidence = value.evidence.filter((evidence) => relation.evidenceIds.includes(evidence.id) && evidence.kind === "trace" && evidence.traceId === relation.traceId);
      if (relation.traceId === null || traceEvidence.length === 0) problem(`Explicit trace relation ${relation.id} requires matching trace evidence.`);
      for (const endpoint of [relation.from, relation.to]) {
        const target = byId.get(endpoint.id)?.entity;
        const endpointTraceIds = target && "evidenceIds" in target ? target.evidenceIds : [endpoint.id];
        if (!traceEvidence.some((evidence) => endpointTraceIds.includes(evidence.id))) problem(`Trace evidence must support each endpoint of ${relation.id}.`);
      }
      const from = value.evidence.find(evidence => relation.from.kind === "evidence" && evidence.id === relation.from.id);
      const to = value.evidence.find(evidence => relation.to.kind === "evidence" && evidence.id === relation.to.id);
      if (traceEvidence.some(evidence => evidence.telemetry)) {
        const parent = from?.telemetry;
        const child = to?.telemetry;
        if (parent?.signal !== "span" || !child || from?.traceId !== to?.traceId
          || (child.signal === "span" ? child.parentSpanId !== parent.spanId : child.spanId !== parent.spanId)) problem(`Telemetry relation ${relation.id} requires an actual matching parent or log span context.`);
      }
    } else {
      if (relation.traceId !== null) problem(`Non-trace relation ${relation.id} cannot claim a traceId.`);
      const expectedState = relation.kind === "suggested" ? "hypothesis" : "derived";
      if (![expectedState, "simulated"].includes(relation.epistemicState)) problem(`Relation ${relation.kind} must remain ${expectedState} or simulated, never causal proof.`);
    }
  }
  for (const step of value.steps) {
    if (step.preconditions.some((condition) => condition.stepId === step.id)) problem(`Step ${step.id} cannot be its own precondition.`);
  }
  const active = activeAnswers(value.stepResults, problem);
  const activeIds = new Set(active.map((answer) => answer.id));
  for (const verification of value.verifications) {
    const results = verification.resultIds.map((resultId) => value.stepResults.find((result) => result.id === resultId));
    if (results.some((result) => result?.action !== "answer")) problem(`Verification ${verification.id} must reference answer events.`);
    if (verification.outcome === "verified" && (results.length === 0 || results.some((result) => result?.action === "answer" && result.answer === "unknown"))) problem(`Verified outcome ${verification.id} requires a non-unknown check result.`);
    if (verification.outcome === "verified") {
      if (verification.epistemicState === "hypothesis" || model.has(verification.id)) problem(`Model or hypothetical verification ${verification.id} cannot establish a verified outcome.`);
      if (results.some((result) => !result || !["observed", "simulated"].includes(result.epistemicState))) problem(`Verified outcome ${verification.id} requires observed or explicitly simulated answers, not inferred or hypothetical answers.`);
    }
  }
  if (value.status === "verified") {
    const latest = value.verifications.at(-1);
    if (!latest || latest.outcome !== "verified" || latest.resultIds.length === 0 || !latest.resultIds.every((resultId) => activeIds.has(resultId))) problem("Verified case status requires the latest scoped verification supported by active results; undo invalidates it.");
  }
  if (new TextEncoder().encode(JSON.stringify(value)).byteLength > MAX_CASE_BYTES) problem("Case exceeds the serialized byte limit.");
}

export const DiagnosticCaseSchema = caseShape.superRefine(validateInvariants);

/** Reject non-JSON values, hostile accessors/cycles and excessive input before schema traversal. */
function assertBoundedJson(input: unknown): void {
  const seen = new Set<object>();
  let nodes = 0;
  let stringBytes = 0;
  const visit = (value: unknown, depth: number): void => {
    if (++nodes > 20_000 || depth > 16) throw new TypeError("Case exceeds JSON node or depth limit.");
    if (typeof value === "string") {
      stringBytes += new TextEncoder().encode(value).byteLength;
      if (stringBytes > MAX_CASE_BYTES) throw new TypeError("Case exceeds the serialized byte limit.");
      return;
    }
    if (value === null || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) return;
    if (typeof value !== "object") throw new TypeError("Case input must contain only JSON values.");
    if (seen.has(value)) throw new TypeError("Case input contains a cycle.");
    seen.add(value);
    if (Array.isArray(value)) {
      if (value.length > MAX_CASE_ENTITIES) throw new TypeError("Case array exceeds the entity limit.");
      for (let index = 0; index < value.length; index++) {
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        if (!descriptor || !("value" in descriptor)) throw new TypeError("Case arrays must contain JSON values without accessors or holes.");
        visit(descriptor.value, depth + 1);
      }
      if (Reflect.ownKeys(value).length !== value.length + 1) throw new TypeError("Case arrays cannot contain extra properties.");
    } else {
      if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) throw new TypeError("Case objects must be plain JSON objects.");
      const keys = Reflect.ownKeys(value);
      if (keys.length > 64) throw new TypeError("Case object exceeds the field limit.");
      for (const key of keys) {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (typeof key !== "string" || !descriptor?.enumerable || !("value" in descriptor)) throw new TypeError("Case objects cannot contain accessors, symbols or hidden properties.");
        visit(descriptor.value, depth + 1);
      }
    }
    seen.delete(value);
  };
  visit(input, 0);
}

/** The untrusted-input boundary. No defaults, coercion, clock reads or implicit migrations. */
export function parseDiagnosticCase(input: unknown): DiagnosticCase {
  assertBoundedJson(input);
  if (typeof input === "object" && input !== null && "schemaVersion" in input && input.schemaVersion !== CASE_SCHEMA_VERSION) throw new TypeError(`Unsupported case schema version: ${String(input.schemaVersion)}.`);
  return DiagnosticCaseSchema.parse(input);
}

export function serializeCase(value: DiagnosticCase): string {
  return JSON.stringify(parseDiagnosticCase(value));
}

export function deserializeCase(serialized: string): DiagnosticCase {
  if (typeof serialized !== "string" || new TextEncoder().encode(serialized).byteLength > MAX_CASE_BYTES) throw new TypeError("Case exceeds the serialized byte limit or is not text.");
  return parseDiagnosticCase(JSON.parse(serialized) as unknown);
}

/** Changes presentation only; timestamps, evidence, permissions and history are untouched. */
export function setCaseMode(value: DiagnosticCase, mode: CaseMode): DiagnosticCase {
  return parseDiagnosticCase({ ...parseDiagnosticCase(value), displayMode: CaseModeSchema.parse(mode) });
}

/** Replay only the audit history. Step selection/execution belongs to the later engine task. */
export function getActiveStepResults(value: DiagnosticCase): AnswerStepResult[] {
  const parsed = parseDiagnosticCase(value);
  return activeAnswers(parsed.stepResults, (message) => { throw new TypeError(message); });
}

/** Append-only canonical facts prevent updates from laundering source labels or replay history. */
export function validateCaseUpdate(previous: DiagnosticCase, next: unknown): DiagnosticCase {
  const before = parseDiagnosticCase(previous);
  const after = parseDiagnosticCase(next);
  for (const field of ["id", "ownerId", "schemaVersion", "createdAt", "origin"] as const) {
    if (before[field] !== after[field]) throw new TypeError(`Case ${field} is immutable.`);
  }
  if (after.updatedAt < before.updatedAt) throw new TypeError("Case updatedAt cannot move backwards.");
  if (before.epistemicState === "simulated" && after.epistemicState !== "simulated") throw new TypeError("Simulated case provenance is immutable.");
  if (before.redacted && !after.redacted) throw new TypeError("Case redaction cannot be removed.");
  for (const source of before.dataSources) {
    const nextSource = after.dataSources.find((candidate) => candidate.id === source.id);
    if (!nextSource || JSON.stringify({ ...source, revokedAt: null }) !== JSON.stringify({ ...nextSource, revokedAt: null })) throw new TypeError(`Existing dataSources record ${source.id} provenance is immutable.`);
    if (source.revokedAt !== null && nextSource.revokedAt !== source.revokedAt) throw new TypeError(`Revocation of source ${source.id} is irreversible.`);
  }
  const previousIds = new Set(indexEntities(before).map(({ entity }) => entity.id));
  const afterIndex = indexEntities(after);
  const revokedLineage = new Set(after.dataSources.filter((source) => source.revokedAt !== null).map((source) => source.id));
  let changed = true;
  while (changed) {
    changed = false;
    for (const { entity, lineage } of afterIndex) {
      if (!revokedLineage.has(entity.id) && lineage.some((link) => revokedLineage.has(link.id))) {
        revokedLineage.add(entity.id);
        changed = true;
      }
    }
  }
  for (const { entity, kind } of afterIndex) {
    if (kind !== "data-source" && !previousIds.has(entity.id) && revokedLineage.has(entity.id)) throw new TypeError(`Cannot add new facts using revoked source provenance: ${entity.id}.`);
  }
  for (const collection of ["observations", "evidence", "relations", "steps", "stepResults", "verifications"] as const) {
    const nextEntities = new Map(after[collection].map((entity) => [entity.id, entity]));
    for (const entity of before[collection]) {
      if (JSON.stringify(entity) !== JSON.stringify(nextEntities.get(entity.id))) throw new TypeError(`Existing ${collection} record ${entity.id} is immutable; append a new record.`);
    }
    if (collection === "stepResults" || collection === "verifications") {
      if (!before[collection].every((entity, index) => after[collection][index]?.id === entity.id)) throw new TypeError(`${collection} history is append-only.`);
    }
  }
  for (const hypothesis of before.hypotheses) {
    const nextHypothesis = after.hypotheses.find((candidate) => candidate.id === hypothesis.id);
    if (!nextHypothesis) throw new TypeError("Existing hypothesis history cannot be deleted.");
    for (const field of ["id", "caseId", "ownerId", "origin", "createdAt", "occurredAt", "epistemicState", "redacted", "sourceIds", "statement"] as const) {
      if (JSON.stringify(hypothesis[field]) !== JSON.stringify(nextHypothesis[field])) throw new TypeError(`Hypothesis ${field} provenance is immutable.`);
    }
  }
  return after;
}
