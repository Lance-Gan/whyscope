import { z } from "zod";
import { capturedDemos } from "./demo-captures.ts";
import { getCasePlanObservationId } from "./engine.ts";
import { createCaseFromText } from "./intake.ts";
import {
  DataSourceSchema,
  EvidenceSchema,
  ObservationSchema,
  RelationSchema,
  parseDiagnosticCase,
  validateCaseUpdate,
  type DiagnosticCase,
} from "./model.ts";
import { MAX_DIAGNOSTIC_INPUT_BYTES, redactDiagnosticText } from "./redaction.ts";

const diagnosticText = z.string().max(MAX_DIAGNOSTIC_INPUT_BYTES).transform((value) => {
  const redacted = redactDiagnosticText(value);
  if (redacted.warnings.some((warning) => warning.includes("truncated"))) throw new TypeError("A demo capture must fit the complete diagnostic text boundary.");
  return redacted.text;
});
const serverEventSchema = z.strictObject({
  eventId: DataSourceSchema.shape.id,
  correlationId: DataSourceSchema.shape.id,
  timestamp: DataSourceSchema.shape.createdAt,
  source: z.literal("demo-server"),
  kind: z.enum(["request-received", "controlled-error"]),
  provenance: z.literal("simulated"),
  message: diagnosticText,
  error: z.strictObject({
    name: diagnosticText.pipe(z.string().min(1).max(128)),
    message: diagnosticText,
    stack: diagnosticText.optional(),
  }).optional(),
}).superRefine((value, context) => {
  if (new TextEncoder().encode(JSON.stringify(value, null, 2)).byteLength > MAX_DIAGNOSTIC_INPUT_BYTES) {
    context.addIssue({ code: "custom", message: "The complete event must fit the diagnostic evidence boundary." });
  }
});

export const CapturedDemoSchema = z.strictObject({
  scenario: z.enum(["connection", "javascript", "http"]),
  provenance: z.literal("simulated"),
  rawText: diagnosticText,
  recordedAt: DataSourceSchema.shape.createdAt,
  // Browser receipt time does not establish when the failure occurred.
  eventTime: z.null(),
  source: diagnosticText.pipe(DataSourceSchema.shape.label),
  events: z.array(serverEventSchema).max(16).optional(),
}).superRefine((capture, context) => {
  if (!capture.events) return;
  if (capture.scenario !== "http") {
    context.addIssue({ code: "custom", message: "Only the captured HTTP response can supply demo server events." });
    return;
  }
  if (new Set(capture.events.map((event) => event.eventId)).size !== capture.events.length) {
    context.addIssue({ code: "custom", message: "Captured server event identities must be unique." });
  }
  try {
    const start = capture.rawText.indexOf("{");
    const body: unknown = start < 0 ? null : JSON.parse(capture.rawText.slice(start));
    const response = z.object({
      provenance: z.literal("simulated"), scenario: z.literal("http"), events: z.array(serverEventSchema).max(16),
    }).parse(body);
    if (JSON.stringify(response.events) !== JSON.stringify(capture.events)) throw new TypeError("Mismatched emitted events.");
  } catch {
    context.addIssue({ code: "custom", message: "Server events must match the events carried in the captured HTTP response." });
  }
});

export type CapturedDemo = z.infer<typeof CapturedDemoSchema>;
export type DemoId = CapturedDemo["scenario"];

/** Reject accessor execution and non-JSON input before traversing imported captures. */
function assertCaptureJson(input: unknown): void {
  const seen = new Set<object>();
  let nodes = 0;
  let bytes = 0;
  const visit = (value: unknown, depth: number): void => {
    if (++nodes > 1_000 || depth > 8) throw new TypeError("Demo capture exceeds its JSON boundary.");
    if (typeof value === "string") {
      bytes += new TextEncoder().encode(value).byteLength;
      if (bytes > 200_000) throw new TypeError("Demo capture exceeds its byte limit.");
      return;
    }
    if (value === null || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) return;
    if (typeof value !== "object") throw new TypeError("Demo capture must contain only JSON values.");
    if (seen.has(value)) throw new TypeError("Demo capture contains a cycle.");
    seen.add(value);
    if (Array.isArray(value)) {
      if (value.length > 16 || Reflect.ownKeys(value).length !== value.length + 1) throw new TypeError("Demo event arrays must be bounded plain JSON arrays.");
      for (let index = 0; index < value.length; index++) {
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        if (!descriptor || !("value" in descriptor)) throw new TypeError("Demo capture arrays cannot contain accessors or holes.");
        visit(descriptor.value, depth + 1);
      }
    } else {
      if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) throw new TypeError("Demo capture objects must be plain JSON objects.");
      const keys = Reflect.ownKeys(value);
      if (keys.length > 16) throw new TypeError("Demo capture exceeds its field limit.");
      for (const key of keys) {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (typeof key !== "string" || !descriptor?.enumerable || !("value" in descriptor)) throw new TypeError("Demo capture objects cannot contain accessors or hidden properties.");
        visit(descriptor.value, depth + 1);
      }
    }
    seen.delete(value);
  };
  visit(input, 0);
}

export function parseCapturedDemo(input: unknown): CapturedDemo {
  assertCaptureJson(input);
  return CapturedDemoSchema.parse(input);
}

export const demoCatalog = [
  {
    id: "connection", title: "Connection reset", category: "browser-connection",
    description: "Inspect Chrome's captured connection reset from the controlled local demo. The error code does not identify who reset it.",
  },
  {
    id: "javascript", title: "JavaScript TypeError", category: "javascript",
    description: "Inspect an error and stack emitted by the intentionally faulty browser example. Runtime values and a correct fix remain unverified.",
  },
  {
    id: "http", title: "API HTTP 500", category: "http",
    description: "Inspect a captured HTTP 500 and the application events it actually carries. Correlation is not a causal trace.",
  },
] as const;

export interface DemoCaseContext {
  caseId: string;
  ownerId: string;
  retention: "session" | "until-deleted";
  recordedAt?: string;
}

const demoCaseContextSchema = z.strictObject({
  caseId: DataSourceSchema.shape.caseId,
  ownerId: DataSourceSchema.shape.ownerId,
  retention: DataSourceSchema.shape.retention,
  recordedAt: DataSourceSchema.shape.createdAt.optional(),
});

function loadCapture(id: DemoId): CapturedDemo {
  const scenario = CapturedDemoSchema.shape.scenario.parse(id);
  if (!Array.isArray(capturedDemos)) throw new TypeError("The controlled demo capture catalog must be an array.");
  const captures = capturedDemos.map(parseCapturedDemo);
  if (new Set(captures.map((capture) => capture.scenario)).size !== captures.length) throw new TypeError("The controlled demo catalog contains duplicate scenarios.");
  const capture = captures.find((candidate) => candidate.scenario === scenario);
  if (!capture) throw new TypeError("This controlled demo has no captured evidence yet.");
  return capture;
}

/** Create only evidence-backed event nodes; emitted correlation IDs never become trace IDs. */
function appendCapturedEvents(value: DiagnosticCase, capture: CapturedDemo): DiagnosticCase {
  const events = capture.events ?? [];
  if (events.length === 0) return value;
  const primaryObservation = value.observations[0]!;
  const primaryEvidence = value.evidence[0]!;
  const common = {
    caseId: value.id, ownerId: value.ownerId, createdAt: value.createdAt,
    origin: "rule" as const, epistemicState: "simulated" as const,
    redacted: true, sourceIds: [...primaryEvidence.sourceIds],
  };
  const eventEvidence = events.map((event, index) => EvidenceSchema.parse({
    ...common, id: `${primaryEvidence.id}-event-${index + 1}`, occurredAt: event.timestamp,
    kind: "text", content: JSON.stringify(event, null, 2),
    scope: "Emitted controlled demo application event carried in the captured HTTP response; not a trace or span",
    collectedAt: capture.recordedAt, qualityFlags: ["redacted", "synthetic"],
    derivedFrom: [{ kind: "evidence", id: primaryEvidence.id }], traceId: null,
  }));
  const eventObservations = events.map((event, index) => ObservationSchema.parse({
    ...common, id: `${primaryObservation.id}-event-${index + 1}`, occurredAt: event.timestamp,
    kind: "unknown", summary: `Controlled demo event: ${event.kind}`,
    details: event.message, precision: "recorded", code: null, httpStatus: null,
    evidenceIds: [eventEvidence[index]!.id],
  }));
  const relations = [];
  for (let index = 0; index < events.length; index++) {
    if (events[index]!.kind === "controlled-error") {
      relations.push(RelationSchema.parse({
        ...common, id: `${primaryObservation.id}-contains-${index + 1}`, occurredAt: null,
        from: { kind: "observation", id: primaryObservation.id },
        to: { kind: "observation", id: eventObservations[index]!.id }, kind: "computed",
        evidenceIds: [primaryEvidence.id, eventEvidence[index]!.id],
        rationale: "The captured HTTP response contains this emitted controlled-error event. This is a content association, not causal proof or a distributed trace.",
        traceId: null,
      }));
    }
    for (let preceding = 0; preceding < index; preceding++) {
      if (events[preceding]!.correlationId !== events[index]!.correlationId) continue;
      relations.push(RelationSchema.parse({
        ...common, id: `${primaryObservation.id}-correlation-${preceding + 1}-${index + 1}`, occurredAt: null,
        from: { kind: "observation", id: eventObservations[preceding]!.id },
        to: { kind: "observation", id: eventObservations[index]!.id }, kind: "computed",
        evidenceIds: [eventEvidence[preceding]!.id, eventEvidence[index]!.id],
        rationale: "These emitted application events contain the same correlationId. Shared correlation associates the records; it is not causal proof or a trace ID.",
        traceId: null,
      }));
    }
  }
  return validateCaseUpdate(value, {
    ...value,
    evidence: [...value.evidence, ...eventEvidence],
    observations: [...value.observations, ...eventObservations],
    relations: [...value.relations, ...relations],
  });
}

export function createDemoCase(id: DemoId, context: DemoCaseContext): DiagnosticCase {
  const parsed = demoCaseContextSchema.parse(context);
  const capture = loadCapture(id);
  const imported = createCaseFromText(capture.rawText, {
    caseId: parsed.caseId, ownerId: parsed.ownerId,
    recordedAt: parsed.recordedAt ?? capture.recordedAt, occurredAt: capture.eventTime,
    environment: "Controlled local demonstration application and isolated browser; SIMULATED",
    sourceLabel: `SIMULATED controlled app + browser capture: ${capture.source}`,
    retention: parsed.retention, simulated: true,
  });
  const value = parseDiagnosticCase({
    ...imported,
    evidence: imported.evidence.map((evidence) => ({ ...evidence, collectedAt: capture.recordedAt })),
  });
  const expectedCategory = demoCatalog.find((entry) => entry.id === id)!.category;
  if (value.observations[0]?.kind !== expectedCategory || getCasePlanObservationId(value) === null) {
    throw new TypeError("The captured demo does not establish its supported diagnostic signature.");
  }
  return appendCapturedEvents(value, capture);
}

/** Read the case's stored evidence, not a separately authored display transcript. */
export function getDemoRawEvidence(value: DiagnosticCase): string {
  const parsed = parseDiagnosticCase(value);
  const observationId = getCasePlanObservationId(parsed);
  const observation = parsed.observations.find((candidate) => candidate.id === observationId);
  const evidence = parsed.evidence.find((candidate) => candidate.id === observation?.evidenceIds[0]);
  if (!evidence) throw new TypeError("The case has no selected diagnostic capture to inspect.");
  return evidence.content;
}
