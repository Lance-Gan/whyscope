import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CODE_CONTEXT_ASSOCIATION_WINDOW_MS, MAX_CODE_CONTEXT_BYTES, MAX_CODE_CONTEXT_ERRORS,
  answerDiagnosticStep, buildCodeContextView, buildDiagnosticReport, buildEvidenceView, createCaseFromCodeContext,
  createCaseFromText, getCasePlanObservationId, getDiagnosticState, getEvidenceSelection, parseDiagnosticCase,
  previewCodeContextCapture, redactDiagnosticText, setCaseMode, validateDiagnosticImportText,
  type CodeContextCapture, type CodeContextCaptureContext,
} from "../../packages/diagnostic-core/src/index.ts";

// Authored boundary specimens. Actual Git/runtime/source-map checks live in the
// separate controlled integration tests; these do not claim a live execution.
const activated = "2026-11-16T15:00:00.000Z";
const context: CodeContextCaptureContext = { caseId: "code-context-test", ownerId: "test-owner", recordedAt: "2026-11-16T15:00:05.000Z", retention: "session" };
function occurrence(id: string, line = 7, column = 11): CodeContextCapture["errors"][number] {
  return { id, occurredAt: "2026-11-16T15:00:00.500Z", message: "Cannot read properties of undefined (reading 'name')",
    stack: `TypeError: Cannot read properties of undefined (reading 'name')\n    at readUser (dist/failure.cjs:${line}:${column})`,
    generated: { file: "dist/failure.cjs", line, column }, mapping: { status: "mapped", sourcePath: "src/failure.ts", line: 3, column: 15,
      excerpt: "return user.name;", reason: "Native source-map lookup against the matching captured artifact and committed source." } };
}
function capture(): CodeContextCapture {
  const other = occurrence("error-3", 17, 3);
  other.message = "Invalid item count";
  other.stack = "RangeError: Invalid item count\n    at readCount (dist/failure.cjs:17:3)";
  return { version: 1, collectedAt: "2026-11-16T15:00:02.000Z",
    repository: { label: "Authorized disposable repository", commitSha: "1234567890abcdef1234567890abcdef12345678", committedAt: "2026-11-16T14:59:00.000Z", subject: "Add controlled failure specimen" },
    release: { label: "Controlled artifact activation", activatedAt: activated, artifactFile: "dist/failure.cjs", artifactSha256: "a".repeat(64), sourceMapSha256: "b".repeat(64) },
    errors: [occurrence("error-1"), occurrence("error-2", 9, 25), other] };
}
function assertRedacted(value: unknown): void {
  if (typeof value === "string") assert.equal(redactDiagnosticText(value).text, value);
  else if (Array.isArray(value)) value.forEach(assertRedacted);
  else if (typeof value === "object" && value !== null) Object.values(value).forEach(assertRedacted);
}

test("code snapshots retain observed Git/runtime provenance, derived mappings and every actual occurrence", () => {
  const input = capture(); const before = structuredClone(input);
  const value = createCaseFromCodeContext(input, context);
  assert.deepEqual(input, before);
  assert.deepEqual(parseDiagnosticCase(value), value);
  assert.equal(value.origin, "connector"); assert.equal(value.epistemicState, "derived");
  const records = value.evidence.filter(item => item.codeContext);
  assert.equal(records.length, 8);
  assert.equal(records.filter(item => item.codeContext?.signal === "error").length, input.errors.length);
  for (const item of records) {
    assert.equal(item.collectedAt, input.collectedAt);
    assert.equal(item.createdAt, context.recordedAt);
    if (item.codeContext?.signal === "mapping") {
      assert.equal(item.epistemicState, "derived"); assert.equal(item.origin, "rule"); assert.equal(item.occurredAt, null);
      assert.equal(item.derivedFrom.length, 2);
      assert.ok(item.derivedFrom.some(ref => value.evidence.some(source => source.id === ref.id && source.codeContext?.signal === "repository")));
      assert.ok(item.derivedFrom.some(ref => value.evidence.some(source => source.id === ref.id && source.codeContext?.signal === "error")));
    } else { assert.equal(item.epistemicState, "observed"); assert.equal(item.origin, "connector"); }
    assert.equal(item.traceId, null);
    validateDiagnosticImportText(item.content);
  }
  assert.ok(value.dataSources.some(source => source.kind === "repository" && source.consent === "explicit" && source.capabilities.includes("read-repository")));
  assert.ok(value.dataSources.some(source => source.kind === "runtime" && source.consent === "explicit" && source.capabilities.includes("read-runtime")));
  assert.deepEqual(value.verifications, []); assert.equal(value.status, "open");
  assertRedacted(value);
  assert.doesNotThrow(() => buildDiagnosticReport(value));
});

test("stable grouping ignores only frame line/column drift, retains distinct error types, bodies, status codes, functions and paths", () => {
  const value = createCaseFromCodeContext(capture(), context);
  const grouped = buildCodeContextView(value);
  assert.deepEqual(grouped.groups.map(group => group.count).sort(), [1, 2]);
  assert.equal(grouped.groups.flatMap(group => group.evidenceIds).length, 3);
  const reversed = capture(); reversed.errors.reverse();
  assert.deepEqual(buildCodeContextView(createCaseFromCodeContext(reversed, context)).groups.map(group => group.id), grouped.groups.map(group => group.id));
  const drifted = capture();
  drifted.errors[0] = occurrence("different-occurrence-id", 999, 88);
  drifted.errors[1]!.occurredAt = "2026-11-16T15:00:01.000Z";
  assert.deepEqual(buildCodeContextView(createCaseFromCodeContext(drifted, context)).groups.map(group => group.id), grouped.groups.map(group => group.id));
  for (const replacement of [
    { message: "Cannot read properties of undefined (reading 'email')", stack: "TypeError: Cannot read properties of undefined (reading 'email')\n    at readUser (dist/failure.cjs:9:25)" },
    { message: "Cannot read properties of undefined (reading 'name')", stack: "RangeError: Cannot read properties of undefined (reading 'name')\n    at readUser (dist/failure.cjs:9:25)" },
    { message: "Cannot read properties of undefined (reading 'name')", stack: "TypeError: Cannot read properties of undefined (reading 'name')\n    at readOtherUser (dist/failure.cjs:9:25)" },
    { message: "Cannot read properties of undefined (reading 'name')", stack: "TypeError: Cannot read properties of undefined (reading 'name')\n    at readUser (dist/failure.cjs:9:25)\n    at caller (src/other.ts:2:2)" },
  ]) {
    const distinct = capture(); Object.assign(distinct.errors[1]!, replacement);
    assert.deepEqual(buildCodeContextView(createCaseFromCodeContext(distinct, context)).groups.map(group => group.count), [1, 1, 1]);
  }
  const statuses = capture();
  statuses.errors = [500, 503].map((status, index) => ({ ...occurrence(`status-${index}`), message: `Upstream HTTP ${status}`, stack: `TypeError: Upstream HTTP ${status}\n    at readUser (dist/failure.cjs:7:11)` }));
  assert.deepEqual(buildCodeContextView(createCaseFromCodeContext(statuses, context)).groups.map(group => group.count), [1, 1]);
});

test("redaction precedes preview and redacted distinct messages never collapse into a duplicate group", () => {
  const input = capture();
  input.repository.subject = "token=test-private-commit";
  input.errors = ["private-first", "private-second"].map((secret, index) => ({ ...occurrence(`secret-${index}`), message: `token=${secret}`,
    stack: `TypeError: token=${secret}\n    at readUser (dist/failure.cjs:7:11)`, mapping: { ...occurrence("unused").mapping, excerpt: "const password = 'private-source-secret';" } }));
  const preview = previewCodeContextCapture(input);
  for (const secret of ["test-private-commit", "private-first", "private-second", "private-source-secret"]) assert.equal(JSON.stringify(preview).includes(secret), false);
  const value = createCaseFromCodeContext(preview.capture, context);
  assert.deepEqual(buildCodeContextView(value).groups.map(group => group.count), [1, 1]);
  assertRedacted(value);
  assert.deepEqual(previewCodeContextCapture(preview.capture).capture, preview.capture);
});

test("missing and unmapped source contexts remain unknown without invented paths, excerpts or timestamps", () => {
  for (const status of ["missing", "unmapped"] as const) {
    const input = capture();
    if (status === "missing") input.release.sourceMapSha256 = null;
    input.errors.forEach(error => { error.mapping = { status, sourcePath: null, line: null, column: null, excerpt: null, reason: "No valid source location is available for the captured frame." }; });
    input.errors[0]!.occurredAt = null;
    const value = createCaseFromCodeContext(input, context), view = buildCodeContextView(value);
    assert.ok(view.groups.flatMap(group => group.occurrences).every(error => error.mapping.status === status && error.mapping.sourcePath === null && error.mapping.excerpt === null));
    assert.ok(value.evidence.filter(item => item.codeContext?.signal === "mapping").every(item => item.content.includes(`Source context: unknown (${status})`) && item.occurredAt === null));
    const first = value.evidence.find(item => item.codeContext?.signal === "error" && item.codeContext.errorId === "error-1")!;
    assert.equal(first.occurredAt, null);
    assert.ok(buildEvidenceView(value).timeline.unknown.some(node => node.evidenceIds.includes(first.id)));
  }
});

test("local activation associations require real bounded timestamps and never become a causal or repair result", () => {
  const input = capture();
  const value = createCaseFromCodeContext(input, context);
  const view = buildCodeContextView(value);
  assert.equal(view.temporalAssociations.length, 3);
  assert.ok(view.temporalAssociations.every(item => item.deltaMs === 500));
  assert.ok(value.relations.every(item => item.kind === "occurred-near-in-time" && item.epistemicState === "derived" && item.rationale.includes("not production deployment or evidence of causation")));
  for (const eventTime of [null, "2026-11-16T14:59:59.000Z", new Date(Date.parse(activated) + CODE_CONTEXT_ASSOCIATION_WINDOW_MS + 1).toISOString()]) {
    const unknown = capture(); unknown.collectedAt = "2026-11-16T15:10:00.000Z";
    unknown.errors.forEach(error => { error.occurredAt = eventTime; });
    const result = createCaseFromCodeContext(unknown, context);
    assert.deepEqual(result.relations, []);
    assert.deepEqual(buildCodeContextView(result).temporalAssociations, []);
    assert.deepEqual(result.verifications, []);
  }
});

test("strict capture boundaries reject traversal, credential files, inconsistent mappings, extra privileges and artifact mismatches", () => {
  for (const path of ["../outside.ts", "/Users/private/file.ts", "C:\\Users\\secret.ts", "src/../../file.ts", "file:///tmp/file.ts", "https://example.invalid/code.ts", "src/%2e%2e/private.ts", ".env", ".env.local", ".git/config", ".aws/credentials", "keys/private.pem"]) {
    const input = capture(); input.errors[0]!.mapping.sourcePath = path;
    assert.throws(() => previewCodeContextCapture(input), path);
  }
  assert.throws(() => previewCodeContextCapture({ ...capture(), allowProduction: true }));
  const badFrame = capture(); badFrame.errors[0]!.generated.column = 999;
  assert.throws(() => previewCodeContextCapture(badFrame));
  const artifact = capture(); artifact.errors[0]!.generated.file = "dist/other.cjs";
  assert.throws(() => previewCodeContextCapture(artifact));
  const missing = capture(); missing.errors[0]!.mapping.status = "missing";
  assert.throws(() => previewCodeContextCapture(missing));
  const noHash = capture(); noHash.release.sourceMapSha256 = null;
  assert.throws(() => previewCodeContextCapture(noHash));
  const duplicate = capture(); duplicate.errors[1]!.id = duplicate.errors[0]!.id;
  assert.throws(() => previewCodeContextCapture(duplicate));
  const zeroColumn = capture(); zeroColumn.errors[0]!.mapping.column = 0;
  assert.throws(() => previewCodeContextCapture(zeroColumn));
  const html = capture(); html.errors[0]!.mapping.excerpt = "<script>steal()</script>";
  assert.throws(() => previewCodeContextCapture(html));
});

test("bounded untrusted JSON cannot execute accessors or hide invalid text and oversized source context", () => {
  assert.throws(() => previewCodeContextCapture({ ...capture(), discarded: "x".repeat(MAX_CODE_CONTEXT_BYTES + 1) }));
  assert.throws(() => previewCodeContextCapture({ ...capture(), errors: Array.from({ length: MAX_CODE_CONTEXT_ERRORS + 1 }, (_, index) => occurrence(`error-${index}`)) }));
  const invalidText = capture(); invalidText.errors[0]!.message = "\ud800";
  assert.throws(() => previewCodeContextCapture(invalidText));
  const getter = capture(); let invoked = false;
  Object.defineProperty(getter.errors[0]!.mapping, "excerpt", { enumerable: true, get() { invoked = true; return "unsafe"; } });
  assert.throws(() => previewCodeContextCapture(getter)); assert.equal(invoked, false);
  assert.throws(() => previewCodeContextCapture({ ...capture(), errors: new Array(2) }));
  const cyclic: { value?: unknown } = {}; cyclic.value = cyclic;
  assert.throws(() => previewCodeContextCapture(cyclic));
});

test("durable schema rejects unauthorized source claims, observed mappings, mismatched references and temporal aliases", () => {
  const value = createCaseFromCodeContext(capture(), context);
  const unauthorized = structuredClone(value);
  unauthorized.dataSources = unauthorized.dataSources.map(source => source.kind === "repository" ? { ...source, consent: "local-only" } : source);
  assert.throws(() => parseDiagnosticCase(unauthorized));
  const observed = structuredClone(value); observed.evidence.find(item => item.codeContext?.signal === "mapping")!.epistemicState = "observed";
  assert.throws(() => parseDiagnosticCase(observed));
  const badMapping = structuredClone(value); badMapping.evidence.find(item => item.codeContext?.signal === "mapping")!.derivedFrom = [];
  assert.throws(() => parseDiagnosticCase(badMapping));
  const badHash = structuredClone(value); const hash = badHash.evidence.find(item => item.codeContext?.signal === "mapping")!.codeContext;
  if (hash?.signal === "mapping") hash.artifactSha256 = "c".repeat(64);
  assert.throws(() => parseDiagnosticCase(badHash));
  const alias = structuredClone(value); alias.relations[0]!.to = { kind: "observation", id: alias.observations[0]!.id };
  assert.throws(() => parseDiagnosticCase(alias));
  const noErrorTime = structuredClone(value); noErrorTime.evidence.find(item => item.codeContext?.signal === "error")!.occurredAt = null;
  assert.throws(() => parseDiagnosticCase(noErrorTime));
});

test("existing TypeError checks, shared mode state, reports and legacy cases remain compatible", () => {
  const value = createCaseFromCodeContext(capture(), context);
  const observationId = getCasePlanObservationId(value)!;
  assert.ok(observationId);
  const plan = getDiagnosticState(value, observationId);
  assert.equal(plan.pathway, "javascript-typeerror");
  const manual = value.dataSources.find(source => source.kind === "user-report")!;
  const answered = answerDiagnosticStep(value, { observationId, stepId: plan.nextStep!.id, answer: "unknown", note: "Source mapping is context, not proof of cause.", sourceId: manual.id,
    recordedAt: "2026-11-16T15:00:06.000Z", resultId: "code-answer", verificationId: "code-check" });
  assert.equal(getDiagnosticState(answered, observationId).scopedOutcome, "unresolved");
  assert.deepEqual(setCaseMode(answered, "advanced").evidence, answered.evidence);
  assert.doesNotThrow(() => buildDiagnosticReport(answered));
  const graph = buildEvidenceView(value);
  for (const node of graph.nodes.filter(item => item.ref.kind === "evidence")) {
    const selection = getEvidenceSelection(graph, node.key)!;
    assert.equal(selection.label, node.label);
    assert.equal(selection.description, node.description);
  }
  const legacy = createCaseFromText("ERR_CONNECTION_RESET", { ...context, occurredAt: null, environment: "Test", sourceLabel: "User input", simulated: false });
  const view = buildCodeContextView(legacy);
  assert.equal(view.repository, null); assert.equal(view.release, null); assert.deepEqual(view.groups, []);
});
