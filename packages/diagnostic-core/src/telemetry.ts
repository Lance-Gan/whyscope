import { z } from "zod";
import { sanitizeBrowserCaptureUrl } from "./browser-capture.ts";
import { initializeDiagnosticPlan } from "./engine.ts";
import { validateDiagnosticImportText } from "./import.ts";
import { getIntakeEntityIds } from "./intake.ts";
import { CASE_SCHEMA_VERSION, DataSourceSchema, EvidenceSchema, parseDiagnosticCase, type DataSource, type DiagnosticCase, type Evidence } from "./model.ts";
import { classify } from "./recognition.ts";
import { redactDiagnosticText } from "./redaction.ts";

export const MAX_TELEMETRY_BYTES = 65_536;
export const MAX_TELEMETRY_SPANS = 40;
export const MAX_TELEMETRY_LOGS = 60;
const encoder = new TextEncoder();
const invalid = () => new TypeError("Telemetry is malformed, unsupported, or exceeds the bounded capture scope.");
const timestamp = DataSourceSchema.shape.createdAt;
const traceId = z.string().regex(/^[0-9a-f]{32}$/).refine(value => !/^0+$/.test(value));
const spanId = z.string().regex(/^[0-9a-f]{16}$/).refine(value => !/^0+$/.test(value));
const nanoTime = z.string().regex(/^[1-9][0-9]{0,19}$/).refine(value => BigInt(value) <= 18_446_744_073_709_551_615n);
const attributeNames = new Set(["http.request.method", "http.route", "http.response.status_code", "error.type", "exception.type", "exception.message", "rpc.system", "rpc.service", "rpc.method"]);
const scalar = z.union([z.string().max(1024), z.number().finite(), z.boolean()]);
const attributesSchema = z.record(z.string(), scalar).superRefine((value, context) => {
  if (Object.keys(value).some(key => !attributeNames.has(key))) context.addIssue({ code: "custom", message: "Only retained telemetry attributes are permitted." });
});
const serviceName = z.string().min(1).max(160);
const spanSchema = z.strictObject({
  traceId, spanId, parentSpanId: spanId.nullable(), serviceName, name: z.string().min(1).max(300),
  startTime: timestamp.nullable(), endTime: timestamp.nullable(), startTimeUnixNano: nanoTime.nullable(), endTimeUnixNano: nanoTime.nullable(),
  status: z.enum(["unset", "ok", "error"]), attributes: attributesSchema,
});
const logSchema = z.strictObject({
  serviceName, body: z.string().max(4096), severityText: z.string().max(40), severityNumber: z.number().int().min(0).max(24).nullable(),
  time: timestamp.nullable(), timeUnixNano: nanoTime.nullable(), observedTime: timestamp.nullable(), observedTimeUnixNano: nanoTime.nullable(),
  traceId: traceId.nullable(), spanId: spanId.nullable(), attributes: attributesSchema,
});
const captureSchema = z.strictObject({
  version: z.literal(1), collectedAt: timestamp,
  spans: z.array(spanSchema).max(MAX_TELEMETRY_SPANS), logs: z.array(logSchema).max(MAX_TELEMETRY_LOGS),
  request: z.strictObject({ method: z.literal("GET"), path: z.literal("/failure"), statusCode: z.number().int().min(100).max(599), occurredAt: timestamp }),
  sampling: z.enum(["on", "off"]),
});
export type TelemetrySpan = z.infer<typeof spanSchema>;
export type TelemetryLog = z.infer<typeof logSchema>;
export type TelemetryCapture = z.infer<typeof captureSchema>;
export interface TelemetryCaptureContext { caseId: string; ownerId: string; recordedAt: string; retention: "session" | "until-deleted" }
export interface TelemetryPreview { capture: TelemetryCapture; text: string; warnings: string[] }

/** Validate the entire raw JSON tree, including fields the OTLP reader discards. */
function boundedJson(input: unknown): void {
  let nodes = 0;
  let bytes = 0;
  const active = new Set<object>();
  const visit = (value: unknown, depth: number): void => {
    if (++nodes > 8000 || depth > 14) throw invalid();
    if (typeof value === "string") {
      bytes += encoder.encode(value).byteLength;
      if (value.length > 8192 || bytes > MAX_TELEMETRY_BYTES) throw invalid();
      for (const character of value) {
        const code = character.codePointAt(0)!;
        if ((code >= 0xd800 && code <= 0xdfff) || (code < 32 && ![9, 10, 13].includes(code)) || (code >= 127 && code <= 159)) throw invalid();
      }
      return;
    }
    if (value === null || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) return;
    if (typeof value !== "object" || active.has(value)) throw invalid();
    active.add(value);
    if (Array.isArray(value)) {
      if (Object.getPrototypeOf(value) !== Array.prototype || value.length > 128 || Reflect.ownKeys(value).length !== value.length + 1) throw invalid();
      for (let index = 0; index < value.length; index++) {
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        if (!descriptor || !("value" in descriptor)) throw invalid();
        visit(descriptor.value, depth + 1);
      }
    } else {
      if (![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw invalid();
      const keys = Reflect.ownKeys(value);
      if (keys.length > 64) throw invalid();
      for (const key of keys) {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (typeof key !== "string" || ["__proto__", "constructor", "prototype"].includes(key) || !descriptor?.enumerable || !("value" in descriptor)) throw invalid();
        visit(key, depth + 1); visit(descriptor.value, depth + 1);
      }
    }
    active.delete(value);
  };
  visit(input, 0);
  if (encoder.encode(JSON.stringify(input)).byteLength > MAX_TELEMETRY_BYTES) throw invalid();
}

function cleanText(value: string, max: number): string {
  if (encoder.encode(value).byteLength > max) throw invalid();
  const cleaned = redactDiagnosticText(value).text;
  // The durable capture API remains text-only; active markup is never imported.
  if (cleaned.trim()) validateDiagnosticImportText(`Telemetry text: ${cleaned}`);
  if (cleaned.length > max) throw invalid();
  return cleaned;
}
function nanos(input: unknown): string | null {
  if (input === undefined || input === null || input === "0" || input === 0) return null;
  const value = typeof input === "number" && Number.isSafeInteger(input) ? String(input) : input;
  const result = nanoTime.safeParse(value);
  if (!result.success) throw invalid();
  return result.data;
}
function iso(value: string | null): string | null { return value === null ? null : new Date(Number(BigInt(value) / 1_000_000n)).toISOString(); }
function identifier(input: unknown, width: 16 | 32, optional = false): string | null {
  if (optional && (input === undefined || input === null || input === "")) return null;
  if (typeof input !== "string") throw invalid();
  const result = (width === 32 ? traceId : spanId).safeParse(input.toLowerCase());
  if (!result.success) throw invalid();
  return result.data;
}

// OTLP JSON requires unknown message fields to be ignored for forward
// compatibility. z.object strips them; our normalized capture is strict instead.
const rawAttribute = z.object({ key: z.string().max(160), value: z.unknown() });
const rawAttributes = z.array(rawAttribute).max(64).default([]);
const rawResource = z.object({ attributes: rawAttributes }).default({ attributes: [] });
const rawSpan = z.object({
  traceId: z.unknown(), spanId: z.unknown(), parentSpanId: z.unknown().optional(),
  name: z.string().min(1).max(300), startTimeUnixNano: z.unknown().optional(), endTimeUnixNano: z.unknown().optional(),
  status: z.object({ code: z.number().int().min(0).max(2).default(0) }).default({ code: 0 }), attributes: rawAttributes,
});
const rawLog = z.object({
  timeUnixNano: z.unknown().optional(), observedTimeUnixNano: z.unknown().optional(),
  severityNumber: z.number().int().min(0).max(24).optional(), severityText: z.string().max(40).default(""),
  body: z.unknown().optional(), traceId: z.unknown().optional(), spanId: z.unknown().optional(), attributes: rawAttributes,
});
const tracesRequest = z.object({ resourceSpans: z.array(z.object({ resource: rawResource,
  scopeSpans: z.array(z.object({ spans: z.array(rawSpan).max(MAX_TELEMETRY_SPANS).default([]) })).max(40).default([]),
})).max(40).default([]) });
const logsRequest = z.object({ resourceLogs: z.array(z.object({ resource: rawResource,
  scopeLogs: z.array(z.object({ logRecords: z.array(rawLog).max(MAX_TELEMETRY_LOGS).default([]) })).max(60).default([]),
})).max(60).default([]) });

function anyScalar(input: unknown): string | number | boolean {
  const value = z.object({ stringValue: z.string().max(4096).optional(), boolValue: z.boolean().optional(),
    intValue: z.union([z.string().regex(/^-?(0|[1-9][0-9]{0,18})$/), z.number().safe()]).optional(), doubleValue: z.number().finite().optional(),
  }).parse(input);
  const fields = Object.entries(value);
  // Complex AnyValue bodies are deliberately unsupported in this small intake;
  // do not silently serialize HAR/header containers into logs.
  if (fields.length !== 1) throw invalid();
  return fields[0]![1]!;
}
function retainedAttributes(input: { key: string; value?: unknown }[]): TelemetrySpan["attributes"] {
  const result: TelemetrySpan["attributes"] = {};
  const keys = new Set<string>();
  for (const attribute of input) {
    if (keys.has(attribute.key)) throw invalid();
    keys.add(attribute.key);
    if (!attributeNames.has(attribute.key)) continue;
    const value = anyScalar(attribute.value);
    if (attribute.key === "http.route") {
      if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) throw invalid();
      result[attribute.key] = sanitizeBrowserCaptureUrl(`http://telemetry.invalid${value}`).slice("http://telemetry.invalid".length);
    } else result[attribute.key] = typeof value === "string" ? cleanText(value, 1024) : value;
  }
  return result;
}
function resourceName(attributes: { key: string; value?: unknown }[]): string {
  const names = attributes.filter(attribute => attribute.key === "service.name");
  if (names.length > 1) throw invalid();
  if (!names.length) return "Unknown service (service.name absent)";
  const name = anyScalar(names[0]!.value);
  if (typeof name !== "string" || !name.trim()) throw invalid();
  return cleanText(name, 160);
}
function sanitizeSpan(value: TelemetrySpan): TelemetrySpan {
  if (value.startTime !== iso(value.startTimeUnixNano) || value.endTime !== iso(value.endTimeUnixNano)
    || value.parentSpanId === value.spanId || (value.startTimeUnixNano !== null && value.endTimeUnixNano !== null && BigInt(value.endTimeUnixNano) < BigInt(value.startTimeUnixNano))) throw invalid();
  return { ...value, name: cleanText(value.name, 300), serviceName: cleanText(value.serviceName, 160), attributes: cleanAttributes(value.attributes) };
}
function sanitizeLog(value: TelemetryLog): TelemetryLog {
  if (value.time !== iso(value.timeUnixNano) || value.observedTime !== iso(value.observedTimeUnixNano) || (value.spanId !== null && value.traceId === null)) throw invalid();
  return { ...value, body: cleanText(value.body, 4096), serviceName: cleanText(value.serviceName, 160), severityText: cleanText(value.severityText, 40), attributes: cleanAttributes(value.attributes) };
}
function cleanAttributes(attributes: TelemetrySpan["attributes"]): TelemetrySpan["attributes"] {
  return retainedAttributes(Object.entries(attributes).map(([key, value]) => ({ key, value: typeof value === "string" ? { stringValue: value } : typeof value === "boolean" ? { boolValue: value } : { doubleValue: value } })));
}

export function normalizeOtlpExport(signal: "traces" | "logs", input: unknown): { spans: TelemetrySpan[]; logs: TelemetryLog[] } {
  boundedJson(input);
  const spans: TelemetrySpan[] = [];
  const logs: TelemetryLog[] = [];
  if (signal === "traces") {
    for (const resource of tracesRequest.parse(input).resourceSpans) for (const scope of resource.scopeSpans) for (const span of scope.spans) {
      const startTimeUnixNano = nanos(span.startTimeUnixNano), endTimeUnixNano = nanos(span.endTimeUnixNano);
      spans.push(sanitizeSpan(spanSchema.parse({ traceId: identifier(span.traceId, 32), spanId: identifier(span.spanId, 16), parentSpanId: identifier(span.parentSpanId, 16, true),
        serviceName: resourceName(resource.resource.attributes), name: span.name, startTimeUnixNano, endTimeUnixNano, startTime: iso(startTimeUnixNano), endTime: iso(endTimeUnixNano),
        status: (["unset", "ok", "error"] as const)[span.status.code], attributes: retainedAttributes(span.attributes) })));
    }
  } else if (signal === "logs") {
    for (const resource of logsRequest.parse(input).resourceLogs) for (const scope of resource.scopeLogs) for (const log of scope.logRecords) {
      const timeUnixNano = nanos(log.timeUnixNano), observedTimeUnixNano = nanos(log.observedTimeUnixNano);
      logs.push(sanitizeLog(logSchema.parse({ serviceName: resourceName(resource.resource.attributes), body: log.body === undefined ? "" : String(anyScalar(log.body)),
        severityText: log.severityText, severityNumber: log.severityNumber ?? null, timeUnixNano, observedTimeUnixNano, time: iso(timeUnixNano), observedTime: iso(observedTimeUnixNano),
        traceId: identifier(log.traceId, 32, true), spanId: identifier(log.spanId, 16, true), attributes: retainedAttributes(log.attributes) })));
    }
  } else throw invalid();
  if (spans.length > MAX_TELEMETRY_SPANS || logs.length > MAX_TELEMETRY_LOGS) throw invalid();
  validateSpanContexts(spans);
  boundedJson({ spans, logs });
  return { spans, logs };
}

function validateSpanContexts(spans: TelemetrySpan[]): void {
  const bySpan = new Map<string, TelemetrySpan>();
  for (const span of spans) {
    const key = `${span.traceId}:${span.spanId}`;
    if (bySpan.has(key)) throw invalid();
    bySpan.set(key, span);
  }
  for (const span of spans) {
    const seen = new Set<string>([span.spanId]);
    let parent = span.parentSpanId;
    while (parent !== null) {
      if (seen.has(parent)) throw invalid();
      seen.add(parent); parent = bySpan.get(`${span.traceId}:${parent}`)?.parentSpanId ?? null;
    }
  }
}
function sanitizeCapture(input: unknown): TelemetryCapture {
  boundedJson(input);
  const value = captureSchema.parse(input);
  value.spans = value.spans.map(sanitizeSpan); value.logs = value.logs.map(sanitizeLog);
  if (value.request.occurredAt > value.collectedAt || (value.sampling === "off" && value.spans.length)) throw invalid();
  validateSpanContexts(value.spans);
  boundedJson(value);
  return value;
}
function spanText(span: TelemetrySpan, retained: ReadonlySet<string>): string {
  const parentLink = span.parentSpanId === null ? "unknown (no parent ID was exported)"
    : retained.has(`${span.traceId}:${span.parentSpanId}`) ? "retained parent matched by actual trace and parent span IDs; execution association only"
      : "unknown (the parent ID has no matching span in this retained snapshot)";
  return [`Span: ${span.name}`, `Service: ${span.serviceName}`, `Trace ID: ${span.traceId}`, `Span ID: ${span.spanId}`, `Parent span ID: ${span.parentSpanId ?? "unknown / absent"}`,
    `Retained parent link: ${parentLink}`, `Start: ${span.startTime ?? "unknown"}`, `End: ${span.endTime ?? "unknown"}`, `Exported span status: ${span.status}`, ...Object.entries(span.attributes).map(([key, value]) => `${key}: ${String(value)}`)].join("\n");
}
function logText(log: TelemetryLog, retained: ReadonlySet<string>): string {
  const spanLink = log.traceId === null || log.spanId === null ? "unknown (trace or span context was not exported)"
    : retained.has(`${log.traceId}:${log.spanId}`) ? "retained span matched by actual trace and span IDs; execution context only"
      : "unknown (no matching span is retained; it may be missing or sampled out)";
  return [`Log: ${log.body || "(body absent)"}`, `Service: ${log.serviceName}`, `Severity: ${log.severityText || "unknown"}`, `Event time: ${log.time ?? "unknown"}`,
    `Observed time: ${log.observedTime ?? "unknown"}`, `Trace ID: ${log.traceId ?? "unknown / absent"}`, `Span ID: ${log.spanId ?? "unknown / absent"}`, `Retained span link: ${spanLink}`, ...Object.entries(log.attributes).map(([key, value]) => `${key}: ${String(value)}`)].join("\n");
}
const requestText = (value: TelemetryCapture) => `HTTP ${value.request.statusCode}\nGET /failure\nControlled loopback request result at ${value.request.occurredAt}\nThis request result has no documented browser-request-to-trace association.`;
export function previewTelemetryCapture(input: unknown): TelemetryPreview {
  const capture = sanitizeCapture(input);
  const retained = new Set(capture.spans.map(span => `${span.traceId}:${span.spanId}`));
  const parts = [requestText(capture), ...capture.spans.map(span => spanText(span, retained)), ...capture.logs.map(log => logText(log, retained))];
  parts.forEach(validateDiagnosticImportText);
  return { capture, text: parts.join("\n\n"), warnings: [
    "Telemetry is a supplied snapshot from the controlled local Node services; it does not grant ongoing access or production access.",
    "Only allowlisted metadata is retained. Attributes, baggage, headers and non-scalar bodies outside this scope are omitted or rejected. Text redaction is best effort; review before import.",
    "Parent IDs and log span context describe execution associations, never proof of failure causation. Missing or sampled-out spans remain unknown; timing never supplies a missing link.",
    ...(capture.sampling === "off" ? ["Tracing was disabled for this run. Logs may contain genuine unsampled context IDs, but absent spans are not invented."] : []),
  ] };
}

export function createCaseFromTelemetry(input: unknown, context: TelemetryCaptureContext): DiagnosticCase {
  const { capture } = previewTelemetryCapture(input);
  const parsed = z.strictObject({ caseId: DataSourceSchema.shape.caseId, ownerId: DataSourceSchema.shape.ownerId, recordedAt: timestamp, retention: DataSourceSchema.shape.retention }).parse(context);
  const ids = getIntakeEntityIds(parsed.caseId);
  const common = { caseId: parsed.caseId, ownerId: parsed.ownerId, origin: "connector" as const, createdAt: parsed.recordedAt, occurredAt: null, epistemicState: "observed" as const, redacted: true };
  const sources: DataSource[] = [];
  const serviceSources = new Map<string, DataSource>();
  const sourceFor = (name: string): DataSource => {
    const existing = serviceSources.get(name); if (existing) return existing;
    const source = DataSourceSchema.parse({ ...common, id: `${ids.sourceId}-${sources.length}`, kind: "telemetry", label: `Local OTLP snapshot: ${name}`,
      consent: "explicit", capabilities: ["read-telemetry"], scope: "Supplied controlled local service telemetry; no ongoing access, production access, request headers or bodies", retention: parsed.retention, revokedAt: null });
    sources.push(source); serviceSources.set(name, source); return source;
  };
  const requestSource = sourceFor("controlled loopback request observer");
  const manual = DataSourceSchema.parse({ ...common, id: `${ids.sourceId}-manual`, origin: "manual", kind: "user-report", label: "User inspection of the retained telemetry",
    consent: "local-only", capabilities: ["manual-report"], scope: "Manual answers about retained evidence; no automatic repair verification", retention: parsed.retention, revokedAt: null });
  const recognition = classify(requestText(capture), { source: requestSource, caseId: parsed.caseId, ownerId: parsed.ownerId, recordedAt: parsed.recordedAt, observationId: ids.observationId, evidenceId: ids.evidenceId });
  const evidence: Evidence[] = recognition.evidence.map(item => EvidenceSchema.parse({ ...item, origin: "connector", epistemicState: "observed", occurredAt: capture.request.occurredAt,
    collectedAt: capture.collectedAt, qualityFlags: ["partial", "redacted"], scope: "Actual controlled loopback HTTP result; no documented trace association" }));
  const spanEvidence = new Map<string, Evidence>();
  const retained = new Set(capture.spans.map(span => `${span.traceId}:${span.spanId}`));
  const addEvidence = (source: DataSource, content: string, occurredAt: string | null, trace: string | null, telemetry: Evidence["telemetry"]): Evidence => {
    const item = EvidenceSchema.parse({ ...common, id: `${ids.evidenceId}-telemetry-${evidence.length}`, sourceIds: [source.id], kind: trace === null ? "text" : "trace", content,
      scope: "Supplied OTLP record; IDs identify execution context, not a failure cause", occurredAt, collectedAt: capture.collectedAt, qualityFlags: ["partial", "redacted"], derivedFrom: [], traceId: trace, telemetry });
    evidence.push(item); return item;
  };
  for (const span of capture.spans) {
    const item = addEvidence(sourceFor(span.serviceName), spanText(span, retained), span.startTime, span.traceId, { signal: "span", serviceName: span.serviceName, spanId: span.spanId,
      parentSpanId: span.parentSpanId, startTimeUnixNano: span.startTimeUnixNano, endTimeUnixNano: span.endTimeUnixNano, status: span.status });
    spanEvidence.set(`${span.traceId}:${span.spanId}`, item);
  }
  const relations: DiagnosticCase["relations"] = [];
  const associate = (from: Evidence, to: Evidence, rationale: string): void => {
    relations.push({ ...common, id: `${ids.evidenceId}-relation-${relations.length}`, sourceIds: [...new Set([...from.sourceIds, ...to.sourceIds])],
      from: { kind: "evidence", id: from.id }, to: { kind: "evidence", id: to.id }, kind: "explicit-trace", evidenceIds: [from.id, to.id], traceId: from.traceId, rationale });
  };
  for (const span of capture.spans) {
    const parent = span.parentSpanId === null ? undefined : spanEvidence.get(`${span.traceId}:${span.parentSpanId}`);
    if (parent) associate(parent, spanEvidence.get(`${span.traceId}:${span.spanId}`)!, "Exported parentSpanId matches the retained parent in the same trace. Execution-parent association only; not evidence of failure causation.");
  }
  for (const log of capture.logs) {
    const item = addEvidence(sourceFor(log.serviceName), logText(log, retained), log.time, log.traceId, { signal: "log", serviceName: log.serviceName, spanId: log.spanId,
      timeUnixNano: log.timeUnixNano, observedTimeUnixNano: log.observedTimeUnixNano, severityText: log.severityText, severityNumber: log.severityNumber });
    const span = log.traceId && log.spanId ? spanEvidence.get(`${log.traceId}:${log.spanId}`) : undefined;
    if (span) associate(span, item, "The log's exported traceId and spanId match this retained span. Execution-context association only; not evidence of failure causation.");
  }
  const value = parseDiagnosticCase({ schemaVersion: CASE_SCHEMA_VERSION, id: parsed.caseId, ownerId: parsed.ownerId, origin: "connector", createdAt: parsed.recordedAt, updatedAt: parsed.recordedAt,
    epistemicState: "derived", redacted: true, displayMode: "guided", status: "open", environment: `Controlled local Node telemetry; trace sampling ${capture.sampling}; production environment unknown`,
    dataSources: [...sources, manual], observations: recognition.observations.map(item => ({ ...item, occurredAt: capture.request.occurredAt })), evidence, relations,
    hypotheses: [], steps: [], stepResults: [], verifications: [] });
  const primary = value.observations[0];
  return primary?.kind === "http" && primary.httpStatus === 500 ? initializeDiagnosticPlan(value, primary.id, parsed.recordedAt) : value;
}
