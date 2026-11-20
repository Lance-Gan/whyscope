import assert from "node:assert/strict";
import { test } from "node:test";
import { buildEvidenceView, createArchitectureDemoCase, filterEvidenceView, getEvidenceSelection, serializeCase } from "../../packages/diagnostic-core/src/index.ts";
import { describeEvidenceLayers, describeEvidenceNode, exploreEvidence, projectEvidence } from "../../apps/web/src/evidence-presentation.ts";
import { createEvidenceGraphFixture } from "../fixtures/evidence-graph.ts";

const specimen = () => createArchitectureDemoCase({ caseId: "presentation-example", ownerId: "presentation-reader", retention: "session" });
function keyFor(view: ReturnType<typeof buildEvidenceView>, suffix: string): string {
  return view.nodes.find(node => node.ref.id.endsWith(suffix))!.key;
}

test("declared layers and geometric kinds come only from canonical descriptors, including disconnected records", () => {
  const value = specimen();
  const view = buildEvidenceView(value);
  assert.equal(view.nodes.length, 8);
  assert.deepEqual(describeEvidenceLayers(view).map(group => [group.key, group.nodeKeys.length]), [["frontend", 1], ["api", 2], ["services", 2], ["infrastructure", 3]]);
  const queue = view.nodes.find(node => node.ref.id.endsWith("-queue"))!;
  const description = describeEvidenceNode(view, queue);
  assert.equal(description.componentKind, "queue");
  assert.equal(description.componentName, "Notification queue");
  assert.equal(description.error, false, "a declared component without events is not diagnosed as healthy or failing");
  assert.deepEqual(description.errorBasis, []);
  assert.ok(!view.edges.some(edge => edge.from === queue.key || edge.to === queue.key));
  for (const node of view.nodes) assert.equal(getEvidenceSelection(view, node.key)?.epistemicState, "simulated");
});

test("missing, partial and conflicting declarations remain unassigned or mixed, never guessed from labels", () => {
  const value = specimen();
  for (const evidence of value.evidence) delete evidence.component;
  const view = buildEvidenceView(value);
  assert.deepEqual(describeEvidenceLayers(view).map(group => group.key), ["unassigned"]);
  assert.ok(view.nodes.some(node => describeEvidenceNode(view, node).serviceNames.includes("Orders database")));
  assert.ok(view.nodes.every(node => describeEvidenceNode(view, node).componentKind === "unknown"));
  const assigned = specimen();
  assigned.observations[0]!.evidenceIds.push(assigned.evidence[1]!.id);
  const mixed = buildEvidenceView(assigned);
  assert.equal(describeEvidenceNode(mixed, mixed.nodes[0]!).layer, "mixed");
  delete assigned.evidence[1]!.component;
  const partlyUnknown = buildEvidenceView(assigned);
  assert.equal(describeEvidenceNode(partlyUnknown, partlyUnknown.nodes[0]!).layer, "mixed");
  const synthetic = buildEvidenceView(createEvidenceGraphFixture(8));
  assert.ok(synthetic.nodes.every(node => describeEvidenceNode(synthetic, node).layer === "unassigned"));
});

test("presentation filtering preserves canonical object identity, source eligibility and event-time order", () => {
  const value = specimen();
  const before = serializeCase(value);
  const view = buildEvidenceView(value);
  const api = projectEvidence(view, { layers: ["api"] });
  assert.equal(api.nodes.length, 2);
  assert.equal(api.edges.length, 1);
  assert.equal(api.index, view.index);
  assert.equal(api.totalNodes, view.totalNodes);
  assert.ok(api.nodes.every(node => view.nodes.includes(node)));
  assert.ok(api.edges.every(edge => view.edges.includes(edge)));
  assert.deepEqual(api.timeline.known, view.timeline.known.filter(node => api.nodes.includes(node)));
  const frontend = projectEvidence(view, { layers: ["frontend"] });
  assert.equal(frontend.nodes.length, 1);
  assert.equal(frontend.graphSupported, false);
  assert.deepEqual(frontend.edges, []);
  assert.deepEqual(projectEvidence(view, { layers: [] }).nodes, []);
  assert.deepEqual(projectEvidence(view, { sourceIds: ["missing-source"] }).edges, []);
  const focusKeys = new Set([api.nodes[0]!.key]);
  assert.deepEqual(projectEvidence(view, { focusKeys }).nodes, [api.nodes[0]]);
  const known = filterEvidenceView(view, { includeUnknown: false });
  const knownLayers = projectEvidence(known, { layers: ["infrastructure"] });
  assert.equal(knownLayers.nodes.length, 2, "unknown-time queue does not leak through layer projection");
  assert.equal(serializeCase(value), before);
});

test("recorded error path follows only retained trace ancestors and excludes the disconnected browser and queue", () => {
  const view = buildEvidenceView(specimen());
  const selected = keyFor(view, "-service-log");
  const result = exploreEvidence(view, { selectedKey: selected, mode: "path" });
  assert.deepEqual(result.nodeKeys, new Set([selected, keyFor(view, "-service-span"), keyFor(view, "-api-span")]));
  assert.equal(result.edgeKeys.size, 2);
  for (const key of result.edgeKeys) assert.equal(view.edges.find(edge => edge.key === key)?.kind, "explicit-trace");
  assert.ok(!result.nodeKeys.has(view.nodes[0]!.key));
  assert.ok(!result.nodeKeys.has(keyFor(view, "-queue")));
  assert.ok(result.limitations.some(text => text.includes("not proven failure causes")));
  const disconnected = exploreEvidence(view, { selectedKey: view.nodes[0]!.key, mode: "path" });
  assert.equal(disconnected.nodeKeys.size, 1);
  assert.equal(disconnected.edgeKeys.size, 0);
  assert.ok(disconnected.limitations.some(text => text.includes("missing relationship")));
});

test("related scope is bounded canonical reachability, with no claim of complete impact", () => {
  const view = buildEvidenceView(specimen());
  const result = exploreEvidence(view, { selectedKey: keyFor(view, "-service-log"), mode: "related" });
  assert.equal(result.nodeKeys.size, 6);
  assert.equal(result.edgeKeys.size, 5);
  assert.equal(result.truncated, false);
  assert.ok(result.limitations.some(text => text.includes("not a verified blast radius")));
  assert.ok(result.limitations.some(text => text.includes("up to 4 links from the selection")), "the depth limit does not misstate the five total links across branches");
  const bounded = exploreEvidence(view, { selectedKey: keyFor(view, "-api-span"), mode: "related", maxDepth: 1, maxNodes: 2 });
  assert.equal(bounded.nodeKeys.size, 2);
  assert.equal(bounded.truncated, true);
  for (const key of bounded.edgeKeys) {
    const edge = view.edges.find(item => item.key === key)!;
    assert.ok(bounded.nodeKeys.has(edge.from) && bounded.nodeKeys.has(edge.to));
  }
  const empty = exploreEvidence(view, { selectedKey: "missing", mode: "related" });
  assert.equal(empty.highlightedKeys.size, 0);
});

test("computed, temporal and suggested links cannot become recorded execution paths", () => {
  const value = specimen();
  value.relations.forEach((relation, index) => {
    relation.kind = (["computed", "occurred-near-in-time", "suggested"] as const)[index % 3]!;
    relation.traceId = null;
  });
  const view = buildEvidenceView(value);
  const selectedKey = keyFor(view, "-service-log");
  const path = exploreEvidence(view, { selectedKey, mode: "path", relationKinds: ["computed", "suggested", "occurred-near-in-time"] });
  assert.equal(path.edgeKeys.size, 0);
  assert.equal(path.nodeKeys.size, 1);
  const related = exploreEvidence(view, { selectedKey, mode: "related" });
  assert.ok([...related.edgeKeys].every(key => view.edges.find(edge => edge.key === key)?.kind === "computed"));
  const explicitOptIn = exploreEvidence(view, { selectedKey, mode: "related", relationKinds: ["computed", "suggested", "occurred-near-in-time"] });
  assert.equal(explicitOptIn.nodeKeys.size, 6);
  assert.equal(explicitOptIn.edgeKeys.size, 5);
  assert.ok(explicitOptIn.limitations.some(text => text.includes("retained associations")));
});
