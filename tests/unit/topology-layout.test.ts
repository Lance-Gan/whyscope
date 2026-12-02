import assert from "node:assert/strict";
import test from "node:test";
import { buildEvidenceView, createArchitectureDemoCase, type EvidenceView } from "../../packages/diagnostic-core/src/index.ts";
import { evidenceOwner, labelEvidenceOwners, projectEvidence } from "../../apps/web/src/evidence-presentation.ts";
import { layoutTopology } from "../../apps/web/src/topology-layout.ts";
import { routeEvidence, type Point, type Rect } from "../../apps/web/src/topology-routing.ts";
import { createTopologyFixture } from "../fixtures/topology.ts";

function architecture() {
  return buildEvidenceView(createArchitectureDemoCase({ caseId: "topology-case", ownerId: "topology-owner", retention: "session" }));
}
function crosses(a: Point, b: Point, box: Rect) {
  if (a.y === b.y) return a.y > box.y && a.y < box.y + box.height && Math.max(a.x,b.x) > box.x && Math.min(a.x,b.x) < box.x + box.width;
  assert.equal(a.x, b.x);
  return a.x > box.x && a.x < box.x + box.width && Math.max(a.y,b.y) > box.y && Math.min(a.y,b.y) < box.y + box.height;
}
function verifyGeometry(view: EvidenceView, compact: boolean) {
  const layout = layoutTopology(view, compact);
  assert.deepEqual(new Set(layout.records.map(r => r.node.key)), new Set(view.nodes.map(n => n.key)));
  assert.deepEqual(new Set(layout.routes.keys()), new Set(view.edges.map(e => e.key)));
  const obstacles = [...layout.records, ...layout.landmarks, ...layout.terraces.map(t => t.caption)];
  for (const edge of view.edges) {
    const route = layout.routes.get(edge.key)!;
    for (const [key, side, point] of [[edge.from,route.sourceSide,route.points[0]!],[edge.to,route.targetSide,route.points.at(-1)!]] as const) {
      const box = layout.byKey.get(key)!;
      assert.deepEqual(point,{x:side === "west" ? box.x : box.x + box.width, y:box.y + box.height/2});
    }
    for (let i=1; i<route.points.length; i++) {
      for (const box of obstacles) assert.ok(!crosses(route.points[i-1]!,route.points[i]!,box), edge.key + " intersects an occupied box");
    }
    if (route.label) for (const b of obstacles) {
      const {x,y}: Point = route.label;
      assert.ok(x+49 <= b.x || x-49 >= b.x+b.width || y+10 <= b.y || y-10 >= b.y+b.height);
    }
  }
  return layout;
}

test("five declared logical components retain eight independent records and exact proofs", () => {
  const view = architecture(), baseline = JSON.stringify([view.nodes,view.edges]);
  const layout = verifyGeometry(view,false);
  assert.equal(layout.landmarks.length,5);
  const api = layout.landmarks.find(m => m.owner.name === "Requests API")!;
  assert.deepEqual(api.keys.map(k => layout.byKey.get(k)!.signal),["span","log"]);
  assert.deepEqual(projectEvidence(view,{ ownerKey: api.owner.key }).nodes.map(n => n.key).sort(), [...api.keys].sort());
  assert.equal(layout.records.filter(r => !r.linked).length,2);
  verifyGeometry(view,true);
  assert.equal(JSON.stringify([view.nodes,view.edges]), baseline);
});

test("source-scoped hierarchy preserves same names, repeated observations and unknown ownership in a dense case", () => {
  const view = buildEvidenceView(createTopologyFixture());
  assert.equal(view.excludedRelationIds.length,0);
  const layout = verifyGeometry(view,false);
  assert.equal(view.nodes.length,48); assert.equal(view.edges.length,90);
  assert.equal(layout.landmarks.filter(m => m.owner.name === "Public gateway").length,2);
  const dispatch = layout.landmarks.filter(m => m.owner.name === "Dispatch").map(m => m.owner.label);
  assert.deepEqual(dispatch.sort(), ["Dispatch · queue · browser", "Dispatch · queue · server",
    "Dispatch · service · browser", "Dispatch · service · server"]);
  assert.equal(layout.records.filter(r => r.layer === "unassigned").length,2);
  for (const mark of layout.landmarks) {
    const rows = mark.keys.map(key => layout.byKey.get(key)!);
    assert.equal(new Set(rows.map(r => r.label)).size,rows.length);
    assert.ok(rows.every(r => evidenceOwner(view,r.node).key === mark.owner.key));
  }
  verifyGeometry(view,true);
  assert.deepEqual(layoutTopology(view,false).routes,layout.routes);
  const material = createTopologyFixture();
  const repeatedNames = buildEvidenceView({ ...material, dataSources: material.dataSources.map(s => ({ ...s, label: "Shared source label" })) });
  const groups = labelEvidenceOwners(repeatedNames.nodes.map(node => evidenceOwner(repeatedNames, node)));
  assert.equal(new Set([...groups.values()].map(owner => owner.label)).size, groups.size);
  assert.ok([...groups.values()].filter(owner => owner.name === "Public gateway").every(owner => owner.label.includes(owner.sourceIds)));
});

test("self links use separate attach points and go around their own record", () => {
  const edge = architecture().edges[0]!;
  const box = { x:20, y:30, width:110, height:30 };
  const route = routeEvidence([{ ...edge, to:edge.from }],new Map([[edge.from,box]]),[box]).get(edge.key)!;
  assert.notEqual(route.sourceSide,route.targetSide);
  assert.ok(route.points.length >= 5);
  for (let i=1; i<route.points.length; i++) assert.ok(!crosses(route.points[i-1]!,route.points[i]!,box));
});
