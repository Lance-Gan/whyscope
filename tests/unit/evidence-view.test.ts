import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_CASE_BYTES,
  buildEvidenceView,
  createDemoCase,
  filterEvidenceView,
  getEvidenceSelection,
  parseDiagnosticCase,
  serializeCase,
  type DiagnosticCase,
} from "../../packages/diagnostic-core/src/index.ts";
import { createObservedCaseFixture } from "../fixtures/case.ts";
import { createEvidenceGraphFixture, GRAPH_FIXTURE_RECORDED_AT, GRAPH_FIXTURE_TRACE_ID } from "../fixtures/evidence-graph.ts";

const demoContext = { caseId: "graph-demo-case", ownerId: "graph-demo-reader", retention: "session" as const };

test("simple actual captures stay one sourced node with a reader and unknown-time list, without synthetic graph edges", () => {
  for (const id of ["connection", "javascript"] as const) {
    const value = createDemoCase(id, demoContext);
    const view = buildEvidenceView(value);
    assert.equal(view.graphSupported, false);
    assert.equal(view.nodes.length, 1);
    assert.deepEqual(view.edges, []);
    assert.deepEqual(view.timeline.known, []);
    assert.equal(view.timeline.unknown.length, 1);
    const node = view.nodes[0]!;
    assert.equal(node.key, `observation:${value.observations[0]!.id}`);
    assert.equal(node.occurredAt, null);
    assert.deepEqual(node.sourceIds, value.observations[0]!.sourceIds);
    assert.deepEqual(getEvidenceSelection(view, node.key)?.evidence, value.evidence);
    assert.deepEqual(getEvidenceSelection(view, node.key)?.sources, value.dataSources);
  }
});

test("the actual HTTP demo projects only its three observations and two recorded computed associations", () => {
  const value = createDemoCase("http", demoContext);
  const view = buildEvidenceView(value);
  assert.equal(view.graphSupported, true);
  assert.equal(view.nodes.length, 3);
  assert.equal(view.edges.length, 2);
  assert.equal(view.timeline.known.length, 2);
  assert.equal(view.timeline.unknown.length, 1);
  assert.ok(view.edges.every(edge => edge.kind === "computed" && edge.traceId === null && edge.epistemicState === "simulated"));
  assert.deepEqual(view.nodes.map(node => node.occurredAt), value.observations.map(observation => observation.occurredAt));
  assert.ok(view.nodes.every(node => value.observations.some(observation => node.ref.id === observation.id)));
  const knownOnly = filterEvidenceView(view, { includeUnknown: false });
  assert.equal(knownOnly.nodes.length, 2);
  assert.equal(knownOnly.edges.length, 1);
  assert.equal(knownOnly.edges[0]?.occurredAt, null);
  assert.match(knownOnly.edges[0]!.rationale, /same correlationId/);
});

test("all four relation kinds, provenance and supporting source identities remain exactly canonical", () => {
  const value = createEvidenceGraphFixture(8);
  const view = buildEvidenceView(value);
  assert.deepEqual(new Set(view.edges.map(edge => edge.kind)), new Set(["explicit-trace", "computed", "occurred-near-in-time", "suggested"]));
  for (const edge of view.edges) {
    const relation = value.relations.find(candidate => candidate.id === edge.ref.id)!;
    assert.equal(edge.key, `relation:${relation.id}`);
    assert.equal(edge.from, `${relation.from.kind}:${relation.from.id}`);
    assert.equal(edge.to, `${relation.to.kind}:${relation.to.id}`);
    assert.equal(edge.kind, relation.kind);
    assert.equal(edge.rationale, relation.rationale);
    assert.equal(edge.epistemicState, relation.epistemicState);
    assert.equal(edge.occurredAt, relation.occurredAt);
    assert.equal(edge.traceId, relation.traceId);
    assert.deepEqual(edge.evidenceIds, relation.evidenceIds);
    assert.deepEqual(edge.sourceIds, relation.sourceIds);
    assert.ok(view.nodes.some(node => node.key === edge.from));
    assert.ok(view.nodes.some(node => node.key === edge.to));
    const selected = getEvidenceSelection(view, edge.key)!;
    assert.deepEqual(selected.relation, relation);
    assert.deepEqual(selected.evidence.map(evidence => evidence.id), relation.evidenceIds);
    assert.deepEqual(selected.sources.map(source => source.id), relation.sourceIds);
  }
  assert.equal(view.edges[0]?.traceId, GRAPH_FIXTURE_TRACE_ID);
  assert.ok(view.edges.slice(1).every(edge => edge.traceId === null));
});

test("standalone evidence and actual evidence endpoints remain nodes without redirecting or inventing relationships", () => {
  const value = createEvidenceGraphFixture(2);
  value.relations[0]!.from = { kind: "evidence", id: value.evidence[0]!.id };
  value.evidence.push({ ...structuredClone(value.evidence[0]!), id: "standalone-evidence", kind: "text", traceId: null });
  const view = buildEvidenceView(value);
  assert.equal(view.nodes.length, 4);
  assert.equal(view.edges.length, 1);
  assert.equal(view.edges[0]?.from, `evidence:${value.evidence[0]!.id}`);
  assert.ok(view.nodes.some(node => node.key === "evidence:standalone-evidence"));
  assert.ok(!view.nodes.some(node => node.key === `evidence:${value.evidence[1]!.id}`));
  assert.deepEqual(getEvidenceSelection(view, `evidence:${value.evidence[1]!.id}`)?.evidence, [value.evidence[1]]);
});

test("UTC event filters are inclusive, keep unknown times separate and never substitute capture/recording times", () => {
  const value = createEvidenceGraphFixture();
  const view = buildEvidenceView(value);
  const bounds = { from: "2026-11-14T01:00:00.000Z", to: "2026-11-14T01:00:04.000Z" };
  const selected = filterEvidenceView(view, { ...bounds, includeUnknown: false });
  assert.deepEqual(selected.nodes.map(node => node.ref.id), [0, 1, 2, 4].map(index => `graph-observation-${String(index).padStart(3, "0")}`));
  assert.equal(selected.edges.length, 2);
  assert.equal(selected.timeline.unknown.length, 0);
  assert.equal(selected.totalNodes, 128);
  assert.equal(selected.totalEdges, 127);
  const unknownIncluded = filterEvidenceView(view, bounds);
  assert.equal(unknownIncluded.timeline.known.length, 4);
  assert.equal(unknownIncluded.timeline.unknown.length, 32);
  assert.ok(unknownIncluded.timeline.unknown.every(node => node.occurredAt === null));
  const recordingTime = filterEvidenceView(view, { from: GRAPH_FIXTURE_RECORDED_AT, to: GRAPH_FIXTURE_RECORDED_AT, includeUnknown: false });
  assert.deepEqual(recordingTime.nodes, []);
  assert.equal(recordingTime.graphSupported, false);
  assert.ok(value.evidence.every(evidence => evidence.collectedAt === GRAPH_FIXTURE_RECORDED_AT));
});

test("an observation never inherits a known timestamp from its supporting evidence", () => {
  const value = createEvidenceGraphFixture(1);
  value.observations[0]!.occurredAt = null;
  const view = buildEvidenceView(value);
  assert.equal(value.evidence[0]?.occurredAt, "2026-11-14T01:00:00.000Z");
  assert.equal(view.nodes[0]?.occurredAt, null);
  assert.deepEqual(view.timeline.known, []);
  assert.equal(getEvidenceSelection(view, view.nodes[0]!.key)?.evidence[0]?.occurredAt, value.evidence[0]?.occurredAt);
});

test("timeline ordering is deterministic for equal timestamps and does not reorder canonical evidence", () => {
  const value = createEvidenceGraphFixture(4);
  value.observations[1]!.occurredAt = value.observations[0]!.occurredAt;
  value.observations.reverse();
  const original = serializeCase(value);
  const view = buildEvidenceView(value);
  assert.deepEqual(view.timeline.known.map(node => node.ref.id), ["graph-observation-000", "graph-observation-001", "graph-observation-002"]);
  assert.equal(view.timeline.unknown[0]?.ref.id, "graph-observation-003");
  assert.equal(serializeCase(value), original);
});

test("source and relation filters operate on canonical identities and never leave dangling graph edges", () => {
  const view = buildEvidenceView(createEvidenceGraphFixture());
  const oneSource = filterEvidenceView(view, { sourceIds: ["graph-source-browser"] });
  assert.equal(oneSource.nodes.length, 64);
  assert.deepEqual(oneSource.edges, []);
  const suggestions = filterEvidenceView(view, { relationKinds: ["suggested"] });
  assert.ok(suggestions.edges.length > 0);
  assert.ok(suggestions.edges.every(edge => edge.kind === "suggested" && edge.epistemicState === "simulated"));
  assert.equal(suggestions.nodes.length, 128);
  assert.ok(suggestions.edges.every(edge => suggestions.nodes.some(node => node.key === edge.from) && suggestions.nodes.some(node => node.key === edge.to)));
  assert.deepEqual(filterEvidenceView(view, { sourceIds: [] }).nodes, []);
  assert.deepEqual(filterEvidenceView(view, { relationKinds: [] }).edges, []);
  assert.equal(filterEvidenceView(view, { relationKinds: [] }).graphSupported, false);
});

test("time filter rejects malformed, non-UTC and reversed ranges instead of coercing them", () => {
  const view = buildEvidenceView(createEvidenceGraphFixture(2));
  assert.throws(() => filterEvidenceView(view, { from: "not a date" }));
  assert.throws(() => filterEvidenceView(view, { from: "2026-11-14T09:00:00.000+08:00" }));
  assert.throws(() => filterEvidenceView(view, { from: "2026-11-15T00:00:00.000Z", to: "2026-11-14T00:00:00.000Z" }), /starts after/);
  assert.throws(() => filterEvidenceView(view, { relationKinds: ["caused-by"] } as never));
});

test("selection retains raw support outside a time filter and cannot mutate the projection or original case", () => {
  const value = createEvidenceGraphFixture(5);
  const original = serializeCase(value);
  const view = buildEvidenceView(value);
  const filtered = filterEvidenceView(view, { from: "2026-11-14T01:00:04.000Z", includeUnknown: false });
  const selected = getEvidenceSelection(filtered, "relation:graph-relation-001")!;
  assert.equal(selected.evidence.length, 2);
  assert.equal(selected.evidence[0]?.content, value.evidence[0]?.content);
  selected.evidence[0]!.content = "Mutated only by a test consumer";
  selected.sources[0]!.label = "Mutated consumer source";
  assert.equal(getEvidenceSelection(view, selected.key)?.evidence[0]?.content, value.evidence[0]?.content);
  assert.equal(getEvidenceSelection(view, selected.key)?.sources[0]?.label, value.dataSources[0]?.label);
  assert.equal(serializeCase(value), original);
  assert.equal(view.nodes.length, 5);
  assert.equal(view.edges.length, 4);
  assert.equal(getEvidenceSelection(view, "observation:missing"), null);
});

function modelProposal(): DiagnosticCase {
  const value = createObservedCaseFixture();
  value.dataSources.push({ ...value.dataSources[0]!, id: "model-source", kind: "model", origin: "model", epistemicState: "hypothesis", label: "Authored model-output schema specimen" });
  value.relations = [{
    ...value.relations[0]!, id: "model-proposal", kind: "suggested", origin: "model", epistemicState: "hypothesis",
    sourceIds: ["model-source"], evidenceIds: [], traceId: null,
    rationale: "Authored model proposal without evidence; not an observed relationship.",
  }];
  return parseDiagnosticCase(value);
}

test("schema-valid unsupported model proposals and source-free relations cannot create a graph", () => {
  const value = modelProposal();
  value.relations.push({ ...value.relations[0]!, id: "source-free-relation", origin: "rule", epistemicState: "derived", kind: "computed", sourceIds: [], evidenceIds: value.evidence.map(evidence => evidence.id) });
  const original = serializeCase(value);
  const view = buildEvidenceView(value);
  assert.equal(view.graphSupported, false);
  assert.deepEqual(view.edges, []);
  assert.deepEqual(view.excludedRelationIds, ["model-proposal", "source-free-relation"]);
  assert.equal(getEvidenceSelection(view, "relation:model-proposal")?.relation?.epistemicState, "hypothesis");
  assert.deepEqual(getEvidenceSelection(view, "relation:model-proposal")?.evidence, []);
  assert.equal(serializeCase(value), original);
});

test("a model proposal with actual named capture support remains suggested and hypothetical", () => {
  const value = modelProposal();
  value.relations[0]!.evidenceIds = value.evidence.map(evidence => evidence.id);
  const view = buildEvidenceView(value);
  assert.equal(view.edges.length, 1);
  assert.equal(view.edges[0]?.kind, "suggested");
  assert.equal(view.edges[0]?.epistemicState, "hypothesis");
  assert.deepEqual(view.edges[0]?.sourceIds, ["model-source"]);
  assert.equal(view.edges[0]?.traceId, null);
  assert.deepEqual(getEvidenceSelection(view, view.edges[0]!.key)?.evidence.map(evidence => evidence.epistemicState), ["observed", "observed"]);
  assert.deepEqual(getEvidenceSelection(view, view.edges[0]!.key)?.sources.map(source => source.id), ["model-source", "source-1"]);
});

test("model-authored evidence does not qualify as actual capture support for a graph", () => {
  const value = modelProposal();
  value.evidence[0] = { ...value.evidence[0]!, kind: "text", traceId: null, origin: "model", epistemicState: "hypothesis", sourceIds: ["model-source"] };
  value.observations[0]!.epistemicState = "hypothesis";
  value.relations[0]!.evidenceIds = [value.evidence[0]!.id];
  const view = buildEvidenceView(value);
  assert.equal(view.graphSupported, false);
  assert.deepEqual(view.edges, []);
  assert.deepEqual(view.excludedRelationIds, ["model-proposal"]);
  assert.equal(getEvidenceSelection(view, "relation:model-proposal")?.evidence[0]?.origin, "model");
});

test("model output cannot acquire graph support by being relabeled as a rule-derived record", () => {
  const value = modelProposal();
  const modelEvidence = {
    ...value.evidence[0]!, id: "model-evidence", kind: "text" as const, traceId: null,
    origin: "model" as const, epistemicState: "hypothesis" as const, sourceIds: ["model-source"],
  };
  value.evidence[0] = {
    ...value.evidence[0]!, kind: "text", traceId: null, origin: "rule", epistemicState: "derived",
    derivedFrom: [{ kind: "evidence", id: modelEvidence.id }],
  };
  value.evidence.push(modelEvidence);
  value.observations[0]!.epistemicState = "derived";
  value.relations[0]!.evidenceIds = [value.evidence[0]!.id];
  assert.doesNotThrow(() => parseDiagnosticCase(value));
  const view = buildEvidenceView(value);
  assert.equal(view.graphSupported, false);
  assert.deepEqual(view.edges, []);
  assert.deepEqual(view.excludedRelationIds, ["model-proposal"]);
  assert.equal(getEvidenceSelection(view, "relation:model-proposal")?.evidence[0]?.epistemicState, "derived");
});

test("invalid source references, cross-owner records and unmatched explicit traces fail before projection", () => {
  const missing = createEvidenceGraphFixture(2);
  missing.observations[0]!.sourceIds = ["missing-source"];
  assert.throws(() => buildEvidenceView(missing), /Invalid data-source reference/);
  const foreign = createEvidenceGraphFixture(2);
  foreign.evidence[0]!.ownerId = "another-owner";
  assert.throws(() => buildEvidenceView(foreign), /must belong/);
  const trace = createEvidenceGraphFixture(2);
  trace.evidence[0]!.traceId = "different-authored-trace";
  assert.throws(() => buildEvidenceView(trace), /support each endpoint/);
});

test("the 128-node authored fixture remains bounded, deterministic and fully simulated", () => {
  const value = createEvidenceGraphFixture();
  const original = serializeCase(value);
  const view = buildEvidenceView(value);
  assert.ok(new TextEncoder().encode(original).byteLength < MAX_CASE_BYTES);
  assert.equal(view.nodes.length, 128);
  assert.equal(view.edges.length, 127);
  assert.equal(view.timeline.known.length, 96);
  assert.equal(view.timeline.unknown.length, 32);
  assert.deepEqual(view.excludedRelationIds, []);
  assert.ok(view.nodes.every(node => node.epistemicState === "simulated"));
  assert.ok(view.edges.every(edge => edge.epistemicState === "simulated"));
  assert.deepEqual(buildEvidenceView(createEvidenceGraphFixture()), view);
  assert.equal(serializeCase(value), original);
  assert.throws(() => createEvidenceGraphFixture(129), RangeError);
});
