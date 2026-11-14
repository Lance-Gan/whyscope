import { z } from "zod";
import { initializeDiagnosticPlan } from "./engine.ts";
import { validateDiagnosticImportText } from "./import.ts";
import { getIntakeEntityIds } from "./intake.ts";
import { CASE_SCHEMA_VERSION, DataSourceSchema, EvidenceSchema, parseDiagnosticCase, type DiagnosticCase } from "./model.ts";
import { classify } from "./recognition.ts";
import { redactDiagnosticText } from "./redaction.ts";

export const MAX_BROWSER_CAPTURE_EVENTS = 20;
export const MAX_BROWSER_CAPTURE_BYTES = 65_536;
const encoder = new TextEncoder();
const invalid = () => new TypeError("The browser capture is invalid or outside its permitted scope.");
const safeId = z.string().min(1).max(100).regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/);
const timestamp = DataSourceSchema.shape.createdAt;
const eventSchema = z.strictObject({
  id: safeId,
  kind: z.enum(["http", "request-error"]),
  occurredAt: timestamp,
  url: z.string().min(1).max(2048),
  method: z.string().min(1).max(16).regex(/^[A-Z]+$/),
  statusCode: z.number().int().min(400).max(599).nullable(),
  error: z.string().max(100).regex(/^net::ERR_[A-Z0-9_]+$/).nullable(),
  resourceType: z.enum(["main_frame", "sub_frame", "stylesheet", "script", "image", "font", "object", "xmlhttprequest", "ping", "csp_report", "media", "websocket", "webtransport", "webbundle", "other"]),
  requestId: safeId,
});
const captureSchema = z.strictObject({
  version: z.literal(1),
  capturedAt: timestamp,
  pageOrigin: z.string().min(1).max(300),
  events: z.array(eventSchema).min(1).max(MAX_BROWSER_CAPTURE_EVENTS),
});
export type BrowserCaptureEvent = z.infer<typeof eventSchema>;
export type BrowserCapture = z.infer<typeof captureSchema>;
export interface BrowserCapturePreview { capture: BrowserCapture; text: string; warnings: string[] }
export interface BrowserCaptureContext { caseId: string; ownerId: string; recordedAt: string; retention: "session" | "until-deleted" }

// Refuse getters, custom serialization and recursive inputs before schema access or
// JSON serialization. Browser messages are data, not executable object contracts.
function plainRecord(input: unknown, fields: readonly string[]): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)
    || ![Object.prototype, null].includes(Object.getPrototypeOf(input))) throw invalid();
  const keys = Reflect.ownKeys(input);
  if (keys.length !== fields.length || keys.some(key => typeof key !== "string" || !fields.includes(key))) throw invalid();
  const copy: Record<string, unknown> = {};
  for (const key of fields) {
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    if (!descriptor || !("value" in descriptor)) throw invalid();
    copy[key] = descriptor.value;
  }
  return copy;
}

function safeText(input: string): void {
  for (const character of input) {
    const point = character.codePointAt(0)!;
    if (point <= 32 || (point >= 127 && point <= 159) || (point >= 0xd800 && point <= 0xdfff)
      || (point >= 0x200b && point <= 0x200f) || (point >= 0x202a && point <= 0x202e) || (point >= 0x2060 && point <= 0x206f)) throw invalid();
  }
}

function httpUrl(input: unknown): URL {
  if (typeof input !== "string" || !input || input.length > 2048 || input.includes("\\")) throw invalid();
  safeText(input);
  let url: URL;
  try { url = new URL(input); } catch { throw invalid(); }
  if (!["http:", "https:"].includes(url.protocol) || !url.hostname) throw invalid();
  return url;
}

/** Keeps an inspectable request path, never a URL credential/query/fragment. */
export function sanitizeBrowserCaptureUrl(input: unknown): string {
  const url = httpUrl(input);
  const secretLabel = /^(?:password|passwd|pwd|secret|client[-_]?secret|access[-_]?token|refresh[-_]?token|token|api[-_]?key|session[-_]?id|email|authorization|cookie)$/i;
  let previousWasSecret = false;
  const path = url.pathname.split("/").map(segment => {
    let decoded: string;
    try { decoded = decodeURIComponent(segment); } catch { throw invalid(); }
    // Decode escaped controls before any retention. Nested escapes are omitted
    // conservatively rather than allowing encoded credential labels to survive.
    for (const character of decoded) {
      const point = character.codePointAt(0)!;
      if (point < 32 || (point >= 127 && point <= 159) || (point >= 0xd800 && point <= 0xdfff)) throw invalid();
    }
    const redacted = previousWasSecret || /%[0-9a-f]{2}|[/\\;]/i.test(decoded) ? "[REDACTED]" : redactDiagnosticText(decoded).text;
    previousWasSecret = secretLabel.test(decoded);
    return encodeURIComponent(redacted);
  }).join("/");
  return `${url.origin}${path}`;
}

/** Strict, detached redaction boundary for the worker and workspace importer. */
export function sanitizeBrowserCapture(input: unknown): BrowserCapture {
  const record = plainRecord(input, ["version", "capturedAt", "pageOrigin", "events"]);
  const events = record["events"];
  if (!Array.isArray(events) || Object.getPrototypeOf(events) !== Array.prototype
    || events.length < 1 || events.length > MAX_BROWSER_CAPTURE_EVENTS) throw invalid();
  if (Reflect.ownKeys(events).length !== events.length + 1) throw invalid();
  const copies: Record<string, unknown>[] = [];
  for (let index = 0; index < events.length; index++) {
    const descriptor = Object.getOwnPropertyDescriptor(events, String(index));
    if (!descriptor || !("value" in descriptor)) throw invalid();
    copies.push(plainRecord(descriptor.value, ["id", "kind", "occurredAt", "url", "method", "statusCode", "error", "resourceType", "requestId"]));
  }
  record["events"] = copies;
  const parsed = captureSchema.safeParse(record);
  if (!parsed.success || encoder.encode(JSON.stringify(parsed.data)).byteLength > MAX_BROWSER_CAPTURE_BYTES) throw invalid();
  const value = parsed.data;
  const origin = httpUrl(value.pageOrigin);
  if (origin.origin !== value.pageOrigin || redactDiagnosticText(value.pageOrigin).changed) throw invalid();
  const ids = new Set<string>();
  value.events = value.events.map(event => {
    if (ids.has(event.id) || event.occurredAt > value.capturedAt || httpUrl(event.url).origin !== value.pageOrigin
      || redactDiagnosticText(event.id).changed || redactDiagnosticText(event.requestId).changed) throw invalid();
    ids.add(event.id);
    if (event.kind === "http" ? event.statusCode === null || event.error !== null : event.statusCode !== null || event.error === null) throw invalid();
    return { ...event, url: sanitizeBrowserCaptureUrl(event.url) };
  });
  if (!captureSchema.safeParse(value).success || encoder.encode(JSON.stringify(value)).byteLength > MAX_BROWSER_CAPTURE_BYTES) throw invalid();
  return value;
}

function eventText(event: BrowserCaptureEvent): string {
  const text = [event.kind === "http" ? `HTTP ${event.statusCode}` : event.error!,
    `${event.method} ${event.url}`, `Browser event time: ${event.occurredAt}`,
    `Chrome request ID: ${event.requestId}`, `Resource type: ${event.resourceType}`,
    "Chrome webRequest capture supplied by the extension; no headers or response body captured."].join("\n");
  validateDiagnosticImportText(text);
  return text;
}

export function previewBrowserCapture(input: unknown): BrowserCapturePreview {
  const capture = sanitizeBrowserCapture(input);
  return {
    capture,
    text: capture.events.map(eventText).join("\n\n"),
    warnings: [
      "URL credentials, query values and fragments are omitted. Path redaction is best effort; review before transfer.",
      "Only errors recorded after capture started for the permitted tab and origin are available. No history, headers, bodies or server internals were read.",
      "Browser request IDs are not trace IDs. Timing or a shared origin does not prove causation.",
    ],
  };
}

/** Pure intake. A named capture source is not a claim of independently verified truth. */
export function createCaseFromBrowserCapture(input: unknown, context: BrowserCaptureContext): DiagnosticCase {
  const capture = sanitizeBrowserCapture(input);
  const parsed = z.strictObject({ caseId: DataSourceSchema.shape.caseId, ownerId: DataSourceSchema.shape.ownerId,
    recordedAt: timestamp, retention: DataSourceSchema.shape.retention }).parse(context);
  const ids = getIntakeEntityIds(parsed.caseId);
  const common = { caseId: parsed.caseId, ownerId: parsed.ownerId, createdAt: parsed.recordedAt, occurredAt: null,
    epistemicState: "observed" as const, redacted: true, retention: parsed.retention, revokedAt: null };
  const source = DataSourceSchema.parse({ ...common, id: ids.sourceId, origin: "connector", kind: "browser",
    label: "Chrome extension webRequest capture (supplied, not independently verified)", consent: "explicit", capabilities: ["read-browser"],
    scope: `Exported snapshot from selected tab at ${capture.pageOrigin}; no ongoing access, history or server internals` });
  const manual = DataSourceSchema.parse({ ...common, id: `${ids.sourceId}-manual`, origin: "manual", kind: "user-report",
    label: "User inspection of the browser capture", consent: "local-only", capabilities: ["manual-report"],
    scope: "Manual answers about the retained capture; no automatic test or repair" });
  const observations: DiagnosticCase["observations"] = [];
  const evidence: DiagnosticCase["evidence"] = [];
  capture.events.forEach((event, index) => {
    const recognition = classify(eventText(event), { source, caseId: parsed.caseId, ownerId: parsed.ownerId,
      recordedAt: parsed.recordedAt, observationId: `${ids.observationId}-${index}`, evidenceId: `${ids.evidenceId}-${index}` });
    observations.push(...recognition.observations.map(item => ({ ...item, occurredAt: event.occurredAt })));
    evidence.push(...recognition.evidence.map(item => EvidenceSchema.parse({ ...item, origin: "connector", epistemicState: "observed",
      occurredAt: event.occurredAt, collectedAt: capture.capturedAt,
      scope: "Supplied Chrome webRequest event metadata; original query, credentials, headers and body omitted", qualityFlags: ["partial", "redacted"] })));
  });
  const value = parseDiagnosticCase({ schemaVersion: CASE_SCHEMA_VERSION, id: parsed.caseId, ownerId: parsed.ownerId,
    origin: "connector", createdAt: parsed.recordedAt, updatedAt: parsed.recordedAt, epistemicState: "derived", redacted: true,
    displayMode: "guided", status: "open", environment: `Browser capture at ${capture.pageOrigin}; server environment unknown`,
    dataSources: [source, manual], observations, evidence, relations: [], hypotheses: [], steps: [], stepResults: [], verifications: [] });
  const primary = observations[0]!;
  return primary.kind === "browser-connection" || (primary.kind === "http" && primary.httpStatus === 500)
    ? initializeDiagnosticPlan(value, primary.id, parsed.recordedAt) : value;
}
