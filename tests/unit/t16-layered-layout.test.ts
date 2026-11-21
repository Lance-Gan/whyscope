import assert from "node:assert/strict";
import { test } from "node:test";
import { buildEvidenceView, filterEvidenceView, serializeCase, type DiagnosticCase } from "../../packages/diagnostic-core/src/index.ts";
import { layoutCapturedServices } from "../../apps/web/src/experiments/t16/layered-layout.ts";
import { createEvidenceGraphFixture } from "../fixtures/evidence-graph.ts";

// These remain explicitly simulated metadata specimens, not actual captures.
function namedService(value: DiagnosticCase, index: number, serviceName: string): void {
  const evidence = value.evidence[index]!;
  const source = value.dataSources.find(item => evidence.sourceIds.includes(item.id))!;
  source.kind = "telemetry";
  source.capabilities = ["read-telemetry"];
  evidence.kind = "text";
  evidence.traceId = null;
  evidence.telemetry = { signal: "log", serviceName, spanId: null,
    timeUnixNano: evidence.occurredAt ? String(BigInt(Date.parse(evidence.occurredAt)) * 1_000_000n) : null,
    observedTimeUnixNano: null, severityText: "", severityNumber: null };
  for (const relation of value.relations) {
    if (relation.kind === "explicit-trace") { relation.kind = "computed"; relation.traceId = null; }
  }
}

test("T16 groups only captured metadata and leaves labelled browser/server tiers unknown", () => {
  const value = createEvidenceGraphFixture(8);
  value.observations[0]!.summary = "Browser gateway database worker";
  namedService(value, 1, "z-worker");
  namedService(value, 2, "a-gateway");
  namedService(value, 3, "Unknown service (service.name absent)");
  value.observations[4]!.evidenceIds = [value.evidence[1]!.id, value.evidence[2]!.id];
  value.observations[5]!.evidenceIds = [value.evidence[1]!.id, value.evidence[0]!.id];
  const view = buildEvidenceView(value);
  const layout = layoutCapturedServices(view);
  assert.deepEqual(layout.planes.map(plane => plane.label), ["a-gateway", "Mixed / partly unknown services", "Unknown service", "z-worker"]);
  const planeFor = (index: number) => layout.planes.find(plane => plane.nodeKeys.includes(view.nodes[index]!.key));
  assert.equal(planeFor(0)?.assignment, "unknown");
  assert.equal(planeFor(1)?.label, "z-worker");
  assert.equal(planeFor(2)?.label, "a-gateway");
  assert.equal(planeFor(3)?.assignment, "unknown");
  assert.equal(planeFor(4)?.assignment, "mixed");
  assert.equal(planeFor(5)?.assignment, "mixed");
});

test("T16 preserves endpoint identity, filtered eligibility, provenance and the canonical snapshot", () => {
  const value = createEvidenceGraphFixture(16);
  namedService(value, 0, "worker");
  value.relations[0]!.from = { kind: "evidence", id: value.evidence[0]!.id };
  value.evidence.push({ ...structuredClone(value.evidence[2]!), id: "unlinked-evidence" });
  const original = serializeCase(value);
  const view = buildEvidenceView(value);
  const edgeSnapshot = structuredClone(view.edges);
  for (const filtered of [view, filterEvidenceView(view, { includeUnknown: false }), filterEvidenceView(view, { relationKinds: ["computed"] })]) {
    const endpoints = new Set(filtered.edges.flatMap(edge => [edge.from, edge.to]));
    for (const compact of [false, true]) {
      const result = layoutCapturedServices(filtered, compact);
      assert.deepEqual(new Set(result.positions.keys()), endpoints);
      assert.deepEqual(new Set(result.planes.flatMap(plane => plane.nodeKeys)), endpoints);
      assert.ok(!result.positions.has("evidence:unlinked-evidence"));
      assert.equal(result.planes.reduce((sum, plane) => sum + plane.nodeKeys.length, 0), endpoints.size);
      assert.ok([...result.positions.values()].every(position => Number.isFinite(position.x) && Number.isFinite(position.y)));
    }
  }
  assert.deepEqual(view.edges, edgeSnapshot);
  assert.equal(serializeCase(value), original);
});

test("T16 creates no service planes or inferred graph for records without eligible edges", () => {
  const value = createEvidenceGraphFixture(2);
  namedService(value, 0, "gateway");
  namedService(value, 1, "worker");
  value.relations = [];
  const view = buildEvidenceView(value);
  const result = layoutCapturedServices(view);
  assert.equal(view.nodes.length, 2);
  assert.equal(result.positions.size, 0);
  assert.deepEqual(result.planes, []);
});

test("T16 assigns each synthetic stress record once without inventing service ownership", () => {
  const view = buildEvidenceView(createEvidenceGraphFixture(128));
  for (const compact of [false, true]) {
    const layout = layoutCapturedServices(view, compact);
    assert.equal(layout.planes.length, 1);
    assert.equal(layout.planes[0]?.assignment, "unknown");
    assert.equal(layout.positions.size, 128);
    assert.equal(new Set([...layout.positions.values()].map(point => `${point.x}:${point.y}`)).size, 128);
    assert.deepEqual(layoutCapturedServices(view, compact), layout);
  }
});
