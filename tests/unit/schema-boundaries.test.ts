import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_CASE_BYTES,
  deserializeCase,
  parseDiagnosticCase,
  serializeCase,
} from "../../packages/diagnostic-core/src/index.ts";
import { createCaseFixture, createObservedCaseFixture } from "../fixtures/case.ts";

test("untrusted object accessors are rejected without evaluating their payload", () => {
  let evaluations = 0;
  const input = createCaseFixture();
  Object.defineProperty(input, "environment", {
    enumerable: true,
    get() { evaluations++; throw new Error("Untrusted code must not execute"); },
  });
  assert.throws(() => parseDiagnosticCase(input), /accessors/);
  assert.equal(evaluations, 0);
});

test("JSON boundary rejects prototype keys, cycles and sparse arrays", () => {
  const text = serializeCase(createCaseFixture());
  assert.throws(() => deserializeCase(text.replace('"schemaVersion":1', '"__proto__":{"polluted":true},"schemaVersion":1')));
  assert.equal(Object.prototype.hasOwnProperty.call(Object.prototype, "polluted"), false);
  const cyclic: Record<string, unknown> = { schemaVersion: 1 };
  cyclic["self"] = cyclic;
  assert.throws(() => parseDiagnosticCase(cyclic), /cycle/);
  const sparse = createCaseFixture();
  delete sparse.observations[0];
  assert.throws(() => parseDiagnosticCase(sparse), /holes/);
});

test("payload limit counts UTF-8 bytes and rejects before JSON parsing", () => {
  // This payload is short enough in UTF-16 code units, but too large on disk.
  const oversized = "界".repeat(Math.floor(MAX_CASE_BYTES / 3) + 1);
  assert.ok(oversized.length < MAX_CASE_BYTES);
  assert.throws(() => deserializeCase(oversized), /byte limit/);
  const deep: Record<string, unknown> = {};
  let cursor = deep;
  for (let i = 0; i < 17; i++) {
    const child: Record<string, unknown> = {};
    cursor["child"] = child;
    cursor = child;
  }
  assert.throws(() => parseDiagnosticCase(deep), /depth limit/);
});

test("out-of-order multi-hop model provenance cannot be laundered through a rule", () => {
  const value = createObservedCaseFixture();
  const template = value.evidence[0];
  const source = value.dataSources[0];
  assert.ok(template && source);
  value.observations = [];
  value.relations = [];
  value.hypotheses = [];
  value.steps = [];
  value.dataSources.push({ ...source, id: "model-source", origin: "model", kind: "model", epistemicState: "hypothesis" });
  value.evidence = [
    { ...template, id: "claimed-fact", kind: "text", traceId: null, derivedFrom: [{ kind: "evidence", id: "rule-output" }] },
    { ...template, id: "rule-output", kind: "text", traceId: null, origin: "rule", epistemicState: "derived", derivedFrom: [{ kind: "evidence", id: "model-output" }] },
    { ...template, id: "model-output", kind: "text", traceId: null, origin: "model", epistemicState: "hypothesis", sourceIds: ["model-source"] },
  ];
  assert.throws(() => parseDiagnosticCase(value), /provenance.*claimed-fact.*observed/);
  const claim = value.evidence[0];
  assert.ok(claim);
  claim.epistemicState = "derived";
  assert.doesNotThrow(() => parseDiagnosticCase(value));
});

test("parsing preserves unknown event time and does not mutate caller-owned objects", () => {
  const input = createCaseFixture();
  const before = structuredClone(input);
  const parsed = deserializeCase(serializeCase(input));
  assert.deepEqual(input, before);
  assert.deepEqual(parsed, before);
  assert.ok(parsed.observations.every((observation) => observation.occurredAt === null));
  parsed.evidence.length = 0;
  assert.deepEqual(input, before);
});
