import assert from "node:assert/strict";
import { test } from "node:test";
import {
  classify,
  createDemoCase,
  demoCatalog,
  deserializeCase,
  getCasePlanObservationId,
  getDemoRawEvidence,
  getDiagnosticState,
  parseCapturedDemo,
  serializeCase,
  setCaseMode,
  validateCaseUpdate,
  type DemoId,
} from "../../packages/diagnostic-core/src/index.ts";
import { capturedDemos } from "../../packages/diagnostic-core/src/demo-captures.ts";

function captureFor(id: DemoId) {
  assert.ok(Array.isArray(capturedDemos));
  const capture = capturedDemos.map(parseCapturedDemo).find((entry) => entry.scenario === id);
  assert.ok(capture, `Missing actual headless capture for ${id}`);
  return capture;
}

const context = { caseId: "catalog-case", ownerId: "local-owner", retention: "session" as const };

test("the catalog contains exactly three actual, explicitly simulated supported captures", () => {
  assert.deepEqual(demoCatalog.map((demo) => demo.id), ["connection", "javascript", "http"]);
  assert.ok(Array.isArray(capturedDemos));
  assert.equal(capturedDemos.length, 3);
  assert.deepEqual(capturedDemos.map(parseCapturedDemo).map((capture) => capture.scenario).sort(), ["connection", "http", "javascript"]);
});

for (const demo of demoCatalog) {
  test(`${demo.id} demo uses the shared classifier and preserves evidence/source labels`, () => {
    const capture = captureFor(demo.id);
    const value = createDemoCase(demo.id, context);
    const source = value.dataSources[0]!;
    const observation = value.observations[0]!;
    const evidence = value.evidence[0]!;
    const recognition = classify(capture.rawText, {
      source, caseId: value.id, ownerId: value.ownerId, recordedAt: capture.recordedAt,
      observationId: observation.id, evidenceId: evidence.id,
    });
    assert.deepEqual(observation, recognition.observations[0]);
    assert.deepEqual(evidence, recognition.evidence[0]);
    assert.equal(observation.kind, demo.category);
    assert.equal(getCasePlanObservationId(value), observation.id);
    assert.equal(value.steps.length, 2);
    assert.equal(getDiagnosticState(value, observation.id).scopedOutcome, "in-progress");
    assert.equal(value.stepResults.length, 0);
    assert.equal(value.verifications.length, 0);
    assert.equal(value.epistemicState, "simulated");
    assert.equal(source.kind, "fixture");
    assert.equal(source.origin, "fixture");
    assert.match(source.label, /SIMULATED controlled app \+ browser capture/);
    assert.equal(source.consent, "local-only");
    assert.equal(source.retention, "session");
    for (const entity of [...value.dataSources, ...value.observations, ...value.evidence, ...value.relations, ...value.steps, ...value.hypotheses]) {
      assert.equal(entity.epistemicState, "simulated");
      assert.equal(entity.ownerId, context.ownerId);
      assert.equal(entity.caseId, context.caseId);
      if ("sourceIds" in entity) assert.deepEqual(entity.sourceIds, [source.id]);
    }
    assert.equal(evidence.occurredAt, null);
    assert.equal(observation.occurredAt, null);
    assert.equal(evidence.collectedAt, capture.recordedAt);
    assert.equal(getDemoRawEvidence(value), evidence.content);
    assert.equal(getDemoRawEvidence(value), capture.rawText);
    assert.deepEqual(createDemoCase(demo.id, context), value);
  });

  test(`${demo.id} demo round-trips and switches modes through existing case validation`, () => {
    const value = createDemoCase(demo.id, context);
    const restored = deserializeCase(serializeCase(value));
    assert.deepEqual(restored, value);
    assert.deepEqual(validateCaseUpdate(value, restored), value);
    const advanced = validateCaseUpdate(value, setCaseMode(restored, "advanced"));
    assert.equal(advanced.displayMode, "advanced");
    assert.deepEqual(advanced.observations, value.observations);
    assert.deepEqual(advanced.evidence, value.evidence);
    assert.deepEqual(advanced.relations, value.relations);
    assert.deepEqual(getDiagnosticState(advanced, getCasePlanObservationId(advanced)!), getDiagnosticState(value, getCasePlanObservationId(value)!));
    const relabeled = structuredClone(value);
    relabeled.epistemicState = "derived";
    assert.throws(() => validateCaseUpdate(value, relabeled), /simulated/i);
  });
}

test("re-import time never replaces the captured receipt time or unknown failure time", () => {
  const capture = captureFor("http");
  const recordedAt = "2030-01-01T00:00:00.000Z";
  const value = createDemoCase("http", { ...context, recordedAt, retention: "until-deleted" });
  assert.equal(value.createdAt, recordedAt);
  assert.equal(value.updatedAt, recordedAt);
  assert.equal(value.dataSources[0]?.createdAt, recordedAt);
  assert.equal(value.dataSources[0]?.retention, "until-deleted");
  assert.ok(value.evidence.every((evidence) => evidence.collectedAt === capture.recordedAt));
  assert.ok(value.evidence.every((evidence) => evidence.createdAt === recordedAt));
  assert.equal(value.observations[0]?.occurredAt, null);
  assert.equal(value.evidence[0]?.occurredAt, null);
});

test("HTTP event evidence preserves actual emitted identifiers, timestamps and messages without claiming traces", () => {
  const capture = captureFor("http");
  assert.ok(capture.events && capture.events.length >= 2);
  const value = createDemoCase("http", context);
  assert.equal(value.observations.length, capture.events.length + 1);
  assert.equal(value.evidence.length, capture.events.length + 1);
  capture.events.forEach((event, index) => {
    const evidence = value.evidence[index + 1]!;
    const observation = value.observations[index + 1]!;
    assert.deepEqual(JSON.parse(evidence.content), event);
    assert.equal(evidence.occurredAt, event.timestamp);
    assert.equal(observation.occurredAt, event.timestamp);
    assert.equal(observation.details, event.message);
    assert.equal(evidence.collectedAt, capture.recordedAt);
    assert.deepEqual(evidence.derivedFrom, [{ kind: "evidence", id: value.evidence[0]!.id }]);
    assert.deepEqual(observation.evidenceIds, [evidence.id]);
    assert.equal(evidence.kind, "text");
    assert.equal(evidence.traceId, null);
    assert.match(evidence.content, new RegExp(event.eventId));
    assert.match(evidence.content, new RegExp(event.correlationId));
  });
  assert.ok(value.evidence.every((evidence) => evidence.traceId === null));
  assert.ok(value.relations.length >= 2);
  for (const relation of value.relations) {
    assert.equal(relation.kind, "computed");
    assert.equal(relation.traceId, null);
    assert.equal(relation.occurredAt, null);
    assert.equal(relation.epistemicState, "simulated");
    assert.match(relation.rationale, /not causal proof/);
    assert.ok(relation.evidenceIds.every((id) => value.evidence.some((evidence) => evidence.id === id)));
    const from = value.observations.find((observation) => observation.id === relation.from.id)!;
    const to = value.observations.find((observation) => observation.id === relation.to.id)!;
    assert.ok(from && to);
    assert.ok(from.evidenceIds.some((id) => relation.evidenceIds.includes(id)));
    assert.ok(to.evidenceIds.some((id) => relation.evidenceIds.includes(id)));
    if (from.id === value.observations[0]!.id) {
      const event = JSON.parse(value.evidence.find((evidence) => evidence.id === to.evidenceIds[0])!.content);
      assert.equal(event.kind, "controlled-error");
      assert.match(relation.rationale, /response contains/);
    } else {
      const fromEvent = JSON.parse(value.evidence.find((evidence) => evidence.id === from.evidenceIds[0])!.content);
      const toEvent = JSON.parse(value.evidence.find((evidence) => evidence.id === to.evidenceIds[0])!.content);
      assert.equal(fromEvent.correlationId, toEvent.correlationId);
      assert.match(relation.rationale, /same correlationId/);
    }
  }
});

test("browser-only examples do not acquire server events, timelines or invented graph links", () => {
  for (const id of ["connection", "javascript"] as const) {
    const value = createDemoCase(id, context);
    assert.equal(value.observations.length, 1);
    assert.equal(value.evidence.length, 1);
    assert.deepEqual(value.relations, []);
    assert.equal(value.evidence[0]?.traceId, null);
  }
});

test("the capture boundary rejects provenance changes, fabricated event times and mismatched server output", () => {
  const capture = captureFor("http");
  assert.throws(() => parseCapturedDemo({ ...capture, provenance: "observed" }));
  assert.throws(() => parseCapturedDemo({ ...capture, eventTime: capture.recordedAt }));
  assert.throws(() => parseCapturedDemo({ ...capture, recordedAt: "2026-11-14T08:00:00.000+08:00" }));
  assert.throws(() => parseCapturedDemo({ ...capture, rawText: "x".repeat(8193) }));
  assert.throws(() => parseCapturedDemo({ ...capture, rawText: "界".repeat(3000) }), /8192-byte/);
  const events = structuredClone(capture.events!);
  events[0]!.message = "Authored tampering test; never an emitted event.";
  assert.throws(() => parseCapturedDemo({ ...capture, events }), /match the events carried/);
  assert.throws(() => parseCapturedDemo({ ...captureFor("javascript"), events: capture.events }), /Only the captured HTTP/);
  assert.throws(() => parseCapturedDemo({ ...capture, events: [capture.events![0], capture.events![0]] }), /unique/);
});

test("capture parsing redacts free text and rejects hostile objects before accessor execution", () => {
  const capture = captureFor("javascript");
  const redacted = parseCapturedDemo({
    ...capture, rawText: `${capture.rawText}\nAuthorization: Bearer specimen-capture-secret`,
    source: "Authored test contact specimen-user@example.invalid",
  });
  assert.doesNotMatch(JSON.stringify(redacted), /specimen-capture-secret|specimen-user/);
  assert.match(redacted.rawText, /\[REDACTED\]/);
  let invoked = false;
  const accessor = { get rawText() { invoked = true; return "HTTP 500"; } };
  assert.throws(() => parseCapturedDemo(accessor), /accessors/);
  assert.equal(invoked, false);
  const cycle: Record<string, unknown> = { ...capture };
  cycle.extra = cycle;
  assert.throws(() => parseCapturedDemo(cycle), /cycle/);
});

test("unknown catalog choices and invalid caller timestamps are rejected", () => {
  assert.throws(() => createDemoCase("invented" as DemoId, context));
  assert.throws(() => createDemoCase("http", { ...context, recordedAt: "unknown" }));
  assert.throws(() => createDemoCase("http", { ...context, caseId: "contains spaces" }));
});
