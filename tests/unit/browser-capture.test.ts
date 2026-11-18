import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_BROWSER_CAPTURE_BYTES, MAX_BROWSER_CAPTURE_EVENTS, answerDiagnosticStep, buildDiagnosticReport,
  createCaseFromBrowserCapture, getCasePlanObservationId, getDiagnosticState, parseDiagnosticCase,
  previewBrowserCapture, redactDiagnosticText, sanitizeBrowserCapture, sanitizeBrowserCaptureUrl,
  validateDiagnosticImportText, type BrowserCapture, type BrowserCaptureContext,
} from "../../packages/diagnostic-core/src/index.ts";

// Authored specimens test the boundary; they are not presented as live capture results.
const context: BrowserCaptureContext = { caseId: "browser-test-case", ownerId: "test-owner",
  recordedAt: "2026-11-15T00:00:05.000Z", retention: "session" };
const envelope = (): BrowserCapture => ({ version: 1, capturedAt: "2026-11-15T00:00:01.000Z", pageOrigin: "http://127.0.0.1:5174", events: [{
  id: "event-1", kind: "http", occurredAt: "2026-11-15T00:00:00.123Z", url: "http://127.0.0.1:5174/api/failure", method: "GET",
  statusCode: 500, error: null, resourceType: "xmlhttprequest", requestId: "7.1",
}] });

function assertRedacted(value: unknown): void {
  if (typeof value === "string") assert.equal(redactDiagnosticText(value).text, value);
  else if (Array.isArray(value)) value.forEach(assertRedacted);
  else if (value !== null && typeof value === "object") Object.values(value).forEach(assertRedacted);
}

test("browser capture strips every query, fragment and URL credential and redacts credential paths before preview", () => {
  const value = envelope();
  value.events[0]!.url = "http://name:raw-password@127.0.0.1:5174/token/path-secret?unknown=custom-secret#fragment-secret";
  const before = structuredClone(value);
  const result = previewBrowserCapture(value);
  assert.equal(result.capture.events[0]!.url, "http://127.0.0.1:5174/token/%5BREDACTED%5D");
  for (const secret of ["raw-password", "path-secret", "custom-secret", "fragment-secret"]) assert.equal(JSON.stringify(result).includes(secret), false);
  assert.equal(result.capture.events[0]!.requestId, "7.1");
  assert.equal(result.capture.events[0]!.occurredAt, before.events[0]!.occurredAt);
  assert.deepEqual(value, before);
  assert.deepEqual(sanitizeBrowserCapture(result.capture), result.capture);
  result.capture.events[0]!.requestId = "different";
  assert.equal(value.events[0]!.requestId, "7.1");
  assert.ok(result.warnings.some(warning => warning.includes("best effort")));
});

test("escaped path secrets, email addresses and nested encodings are omitted without changing origin or inventing query values", () => {
  for (const path of ["/token/my-secret", "/%74oken/my-secret", "/token%2Fmy-secret", "/token%252Fmy-secret", "/path;token=my-secret", "/person%40example.test", "/ghp_abcdefghijklmnopqrstuvwx"]) {
    const clean = sanitizeBrowserCaptureUrl(`https://example.test${path}?q=my-secret#my-secret`);
    assert.ok(clean.startsWith("https://example.test/"));
    for (const secret of ["my-secret", "person", "abcdefghijklmnopqrstuvwx"]) assert.ok(!clean.includes(secret));
    assert.equal(new URL(clean).search, "");
    assert.equal(new URL(clean).hash, "");
    assert.equal(sanitizeBrowserCaptureUrl(clean), clean);
  }
  assert.equal(sanitizeBrowserCaptureUrl("https://example.test/api/failure"), "https://example.test/api/failure");
});

test("browser capture rejects extra metadata, non-http/internal hosts and cross-origin or cross-port evidence", () => {
  for (const change of [
    { headers: { Authorization: "Bearer untrusted-secret" } }, { body: "untrusted-secret" }, { simulated: true }, { version: 2 },
    { pageOrigin: "chrome://settings" }, { pageOrigin: "https://example.test/" }, { pageOrigin: "http://127.0.0.1:5174?secret=value" },
  ]) assert.throws(() => sanitizeBrowserCapture({ ...envelope(), ...change }), /invalid|scope/);
  for (const url of ["javascript:alert(1)", "file:///private/path", "chrome://extensions", "https://other.test/error", "http://127.0.0.1:5175/error", "http://127.0.0.1:5174/a%0Ab", "http://127.0.0.1:5174/a\\b", "http://127.0.0.1:5174/\ud800", "http://127.0.0.1:5174/%FF"]) {
    const value = envelope(); value.events[0]!.url = url;
    assert.throws(() => previewBrowserCapture(value), error => error instanceof TypeError && !error.message.includes("private"));
  }
  assert.throws(() => sanitizeBrowserCapture({ ...envelope(), events: [{ ...envelope().events[0], responseHeaders: [] }] }));
});

test("strict finite envelopes reject contradictory outcomes, invalid timestamps, unsafe identifiers, duplicates and over-sized inputs", () => {
  for (const change of [
    { statusCode: 200 }, { statusCode: null }, { statusCode: 500.2 }, { error: "net::ERR_CONNECTION_RESET" },
    { kind: "request-error", error: null, statusCode: null }, { kind: "request-error", error: "run shell command", statusCode: null },
    { occurredAt: "unknown" }, { occurredAt: "2026-11-15T01:00:00.000Z" }, { requestId: "secret value" },
    { requestId: "ghp_abcdefghijklmnopqrstuvwx" }, { method: "GET\nCookie:x" }, { resourceType: "made-up" }, { url: "x".repeat(2049) },
  ]) assert.throws(() => sanitizeBrowserCapture({ ...envelope(), events: [{ ...envelope().events[0], ...change }] }));
  const value = envelope();
  assert.throws(() => sanitizeBrowserCapture({ ...value, events: [value.events[0], value.events[0]] }));
  assert.throws(() => sanitizeBrowserCapture({ ...value, events: [] }));
  assert.throws(() => sanitizeBrowserCapture({ ...value, events: Array(MAX_BROWSER_CAPTURE_EVENTS + 1).fill(value.events[0]) }));
  assert.throws(() => sanitizeBrowserCapture({ ...value, pageOrigin: "x".repeat(MAX_BROWSER_CAPTURE_BYTES) }));
  assert.throws(() => sanitizeBrowserCapture({ ...value, capturedAt: "2026-11-15T00:00:00.000Z" }));
  assert.throws(() => sanitizeBrowserCapture({ ...value, events: [{ ...value.events[0], url: `${value.pageOrigin}/${"界".repeat(500)}` }] }));
  const full = { ...value, events: Array.from({ length: MAX_BROWSER_CAPTURE_EVENTS }, (_, index) => ({ ...value.events[0]!, id: `event-${index}` })) };
  assert.equal(sanitizeBrowserCapture(full).events.length, MAX_BROWSER_CAPTURE_EVENTS);
  assert.throws(() => sanitizeBrowserCapture({ ...full, events: full.events.map(event => ({ ...event, url: `${value.pageOrigin}/${"界".repeat(1900)}` })) }));
});

test("accessors, custom prototypes and sparse event arrays cannot execute during intake", () => {
  let called = false;
  const getter = { ...envelope() };
  Object.defineProperty(getter, "pageOrigin", { get() { called = true; return "http://127.0.0.1:5174"; }, enumerable: true });
  assert.throws(() => sanitizeBrowserCapture(getter));
  assert.equal(called, false);
  const eventGetter = { ...envelope().events[0] };
  Object.defineProperty(eventGetter, "url", { get() { called = true; return "http://127.0.0.1:5174/"; }, enumerable: true });
  assert.throws(() => sanitizeBrowserCapture({ ...envelope(), events: [eventGetter] }));
  assert.equal(called, false);
  assert.throws(() => sanitizeBrowserCapture(Object.assign(Object.create({ inherited: "x" }), envelope())));
  assert.throws(() => sanitizeBrowserCapture({ ...envelope(), events: new Array(1) }));
  const array = [envelope().events[0]];
  Object.defineProperty(array, "0", { get() { called = true; return null; } });
  assert.throws(() => sanitizeBrowserCapture({ ...envelope(), events: array }));
  assert.equal(called, false);
});

test("real supplied browser evidence keeps its source and event time; classification stays derived and manual answers remain separate", () => {
  const capture = envelope();
  const value = createCaseFromBrowserCapture(capture, context);
  assert.deepEqual(parseDiagnosticCase(value), value);
  const source = value.dataSources.find(item => item.kind === "browser")!;
  const manual = value.dataSources.find(item => item.kind === "user-report")!;
  assert.equal(source.origin, "connector");
  assert.equal(source.epistemicState, "observed");
  assert.equal(source.consent, "explicit");
  assert.deepEqual(source.capabilities, ["read-browser"]);
  assert.ok(source.scope.includes("snapshot"));
  assert.equal(manual.origin, "manual");
  assert.deepEqual(manual.capabilities, ["manual-report"]);
  assert.equal(value.epistemicState, "derived");
  assert.equal(value.evidence[0]!.epistemicState, "observed");
  assert.equal(value.evidence[0]!.occurredAt, capture.events[0]!.occurredAt);
  assert.equal(value.evidence[0]!.collectedAt, capture.capturedAt);
  assert.equal(value.evidence[0]!.createdAt, context.recordedAt);
  assert.deepEqual(value.evidence[0]!.sourceIds, [source.id]);
  assert.equal(value.observations[0]!.epistemicState, "derived");
  assert.equal(value.observations[0]!.precision, "inferred");
  assert.equal(value.observations[0]!.httpStatus, 500);
  assert.equal(value.status, "open");
  assert.deepEqual(value.relations, []);
  assert.deepEqual(value.verifications, []);
  assertRedacted(value);
  value.evidence.forEach(item => validateDiagnosticImportText(item.content));
  const observationId = getCasePlanObservationId(value)!;
  const plan = getDiagnosticState(value, observationId);
  assert.equal(plan.pathway, "http-500");
  const answered = answerDiagnosticStep(value, { observationId, stepId: plan.nextStep!.id, answer: "unknown", sourceId: manual.id,
    recordedAt: "2026-11-15T00:00:06.000Z", resultId: "manual-answer", verificationId: "manual-verification", note: "Capture context remains incomplete." });
  assert.equal(getDiagnosticState(answered, observationId).scopedOutcome, "unresolved");
  assert.equal(getDiagnosticState(answered, observationId).rootCause, "unknown");
  assert.equal(answered.stepResults[0]!.origin, "manual");
  assert.throws(() => answerDiagnosticStep(value, { observationId, stepId: plan.nextStep!.id, answer: "yes", sourceId: source.id,
    recordedAt: "2026-11-15T00:00:06.000Z", resultId: "bad-answer", verificationId: "bad-verification", note: "" }));
  assert.doesNotThrow(() => buildDiagnosticReport(answered));
});

test("navigation errors use the existing connection path; unknown browser codes stay inspectable without a fabricated plan", () => {
  for (const code of ["net::ERR_CONNECTION_RESET", "net::ERR_UNKNOWN_FUTURE_CODE"]) {
    const capture = envelope(); capture.events[0] = { ...capture.events[0]!, kind: "request-error", statusCode: null, error: code, resourceType: "main_frame" };
    const value = createCaseFromBrowserCapture(capture, context);
    assert.equal(value.evidence[0]!.content.split("\n")[0], code);
    assert.equal(value.evidence[0]!.traceId, null);
    const planId = getCasePlanObservationId(value);
    if (code === "net::ERR_CONNECTION_RESET") assert.equal(getDiagnosticState(value, planId!).pathway, "connection");
    else { assert.equal(planId, null); assert.equal(value.observations[0]!.kind, "unknown"); }
  }
  const capture = envelope(); capture.events[0]!.statusCode = 404;
  assert.equal(getCasePlanObservationId(createCaseFromBrowserCapture(capture, context)), null);
});

test("multiple same-origin or same-request events do not fabricate traces, order, times or causal edges", () => {
  const capture = envelope();
  capture.events.push({ ...capture.events[0]!, id: "event-2", statusCode: 503, occurredAt: "2026-11-15T00:00:00.456Z" });
  const value = createCaseFromBrowserCapture(capture, context);
  assert.equal(value.observations.length, 2);
  assert.equal(value.evidence.length, 2);
  assert.deepEqual(value.evidence.map(item => item.occurredAt), capture.events.map(item => item.occurredAt));
  assert.ok(value.evidence.every(item => item.traceId === null));
  assert.deepEqual(value.relations, []);
  assert.equal(value.steps.length, 2);
  assert.equal(getCasePlanObservationId(value), value.observations[0]!.id);
  assert.deepEqual(value, createCaseFromBrowserCapture(capture, context));
});
