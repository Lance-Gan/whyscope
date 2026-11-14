import { z } from "zod";
import { initializeDiagnosticPlan } from "./engine.ts";
import {
  CASE_SCHEMA_VERSION,
  DataSourceSchema,
  parseDiagnosticCase,
  type DiagnosticCase,
} from "./model.ts";
import { classify } from "./recognition.ts";
import { redactDiagnosticText } from "./redaction.ts";

const redactedLabel = z.preprocess((value) => redactDiagnosticText(value).text, DataSourceSchema.shape.label);
const intakeContextSchema = z.strictObject({
  caseId: DataSourceSchema.shape.caseId,
  ownerId: DataSourceSchema.shape.ownerId,
  recordedAt: DataSourceSchema.shape.createdAt,
  occurredAt: DataSourceSchema.shape.occurredAt,
  environment: redactedLabel,
  sourceLabel: redactedLabel,
  simulated: z.boolean(),
  retention: DataSourceSchema.shape.retention,
});

export interface IntakeContext {
  caseId: string;
  ownerId: string;
  recordedAt: string;
  /** Explicit event time supplied with the capture, or null when unknown. */
  occurredAt: string | null;
  environment: string;
  sourceLabel: string;
  simulated: boolean;
  retention: "session" | "until-deleted";
}

/** Stable, bounded identities; no random values, clock access or cross-case references. */
export function getIntakeEntityIds(caseId: string): { sourceId: string; observationId: string; evidenceId: string } {
  DataSourceSchema.shape.caseId.parse(caseId);
  let hash = 0xcbf29ce484222325n;
  for (const character of caseId) hash = BigInt.asUintN(64, (hash ^ BigInt(character.charCodeAt(0))) * 0x100000001b3n);
  const key = `intake-${caseId.slice(0, 32)}-${hash.toString(16).padStart(16, "0")}`;
  const ids = { sourceId: `${key}-source`, observationId: `${key}-observation`, evidenceId: `${key}-evidence` };
  if (Object.values(ids).includes(caseId)) throw new TypeError("Intake entity identities must differ from the case identity.");
  return ids;
}

/**
 * One local text boundary for fixture examples and real manual reports.
 * Classification remains derived (or simulated), never direct instrumentation.
 * Supported connection/HTTP 500/TypeError signatures receive a read-only plan;
 * unsupported or ambiguous input remains an inspectable case without invented checks.
 */
export function createCaseFromText(input: unknown, context: IntakeContext): DiagnosticCase {
  const parsed = intakeContextSchema.parse(context);
  const ids = getIntakeEntityIds(parsed.caseId);
  const source = DataSourceSchema.parse({
    id: ids.sourceId,
    caseId: parsed.caseId,
    ownerId: parsed.ownerId,
    origin: parsed.simulated ? "fixture" : "manual",
    createdAt: parsed.recordedAt,
    occurredAt: null,
    epistemicState: parsed.simulated ? "simulated" : "observed",
    redacted: true,
    kind: parsed.simulated ? "fixture" : "user-report",
    label: parsed.sourceLabel,
    consent: "local-only",
    capabilities: ["manual-report"],
    scope: parsed.simulated ? "Controlled demonstration capture; simulated evidence only" : "User-supplied diagnostic text; no independent collection or hidden access",
    retention: parsed.retention,
    revokedAt: null,
  });
  const recognition = classify(input, {
    source,
    caseId: parsed.caseId,
    ownerId: parsed.ownerId,
    observationId: ids.observationId,
    evidenceId: ids.evidenceId,
    recordedAt: parsed.recordedAt,
  });
  const value = parseDiagnosticCase({
    schemaVersion: CASE_SCHEMA_VERSION,
    id: parsed.caseId,
    ownerId: parsed.ownerId,
    origin: parsed.simulated ? "fixture" : "rule",
    createdAt: parsed.recordedAt,
    updatedAt: parsed.recordedAt,
    epistemicState: parsed.simulated ? "simulated" : "derived",
    redacted: true,
    displayMode: "guided",
    status: "open",
    environment: parsed.environment,
    dataSources: [source],
    observations: recognition.observations.map((observation) => ({ ...observation, occurredAt: parsed.occurredAt })),
    evidence: recognition.evidence.map((evidence) => ({ ...evidence, occurredAt: parsed.occurredAt })),
    relations: [],
    hypotheses: [],
    steps: [],
    stepResults: [],
    verifications: [],
  });
  const observation = value.observations[0]!;
  const supported = observation.kind === "browser-connection"
    || (observation.kind === "javascript" && observation.code === "TypeError")
    || (observation.kind === "http" && observation.httpStatus === 500);
  return supported ? initializeDiagnosticPlan(value, observation.id, parsed.recordedAt) : value;
}
