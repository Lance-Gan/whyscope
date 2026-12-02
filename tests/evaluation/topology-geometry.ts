import type { EvidenceViewEdge } from "../../packages/diagnostic-core/src/index.ts";

type Endpoints = Pick<EvidenceViewEdge, "key" | "from" | "to">;
type XY = { x: number; y: number };
interface SampleSegment { a: XY; b: XY; edge: Endpoints }

/** Runs inside Chromium. All measurements use the rendered SVG and the same
 * screen coordinate system as the hit targets. Fit controls are outside it. */
export function measureRenderedTopology(graph: Element, edges: Endpoints[]) {
  const viewport = graph.querySelector(".react-flow")!.getBoundingClientRect();
  const nodes = new Map(Array.from(graph.querySelectorAll<HTMLElement>(".react-flow__node"), node => [node.dataset.id!, node]));
  const lookup = new Map(edges.map(edge => [edge.key, edge]));
  const obstacles = Array.from(graph.querySelectorAll<HTMLElement>(".react-flow__node,.topology-landmark,.topology-layer-button"),
    element => ({ key: element.dataset.id, box: element.getBoundingClientRect() }));
  const fullyVisible = [...nodes.values()].filter(node => {
    const b = node.getBoundingClientRect();
    return b.left >= viewport.left && b.right <= viewport.right && b.top >= viewport.top && b.bottom <= viewport.bottom;
  }).length;

  const grid = new Map<string, SampleSegment[]>();
  let crossedPairs = 0, obstacleHits = 0, labelHits = 0, worstPortGap = 0;
  const turn = (a: XY, b: XY, c: XY) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  function crosses(a: XY, b: XY, c: XY, d: XY) {
    return turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
  }
  for (const element of graph.querySelectorAll<SVGElement>(".react-flow__edge")) {
    const edge = lookup.get(element.dataset.id!)!;
    const path = element.querySelector<SVGPathElement>(".react-flow__edge-path")!;
    const matrix = path.getScreenCTM()!, length = path.getTotalLength();
    if (!length) throw new Error("Empty route for " + edge.key);
    const at = (distance: number) => path.getPointAtLength(distance).matrixTransform(matrix);
    for (const [key, distance] of [[edge.from, 0], [edge.to, length]] as const) {
      const dots = Array.from(nodes.get(key)!.querySelectorAll(".topology-port"), dot => dot.getBoundingClientRect());
      if (!dots.length) continue; // The pre-reconstruction renderer has no visible ports.
      const p = at(distance);
      worstPortGap = Math.max(worstPortGap, Math.min(...dots.map(b => Math.hypot(p.x - b.x - b.width / 2, p.y - b.y - b.height / 2))));
    }
    const label = element.querySelector(".react-flow__edge-text,.topology-edge-label")?.getBoundingClientRect();
    if (label) labelHits += obstacles.filter(({ box }) =>
      label.left < box.right && label.right > box.left && label.top < box.bottom && label.bottom > box.top).length;

    const touched = new Set<DOMRect>(), crossed = new Set<string>();
    let previous = at(0);
    for (let distance = 0; distance < length + 3; distance += 3) {
      const p = at(Math.min(distance, length));
      for (const { box, key } of obstacles) {
        if (key !== edge.from && key !== edge.to && p.x > box.left + 1 && p.x < box.right - 1
          && p.y > box.top + 1 && p.y < box.bottom - 1) touched.add(box);
      }
      if (p.x === previous.x && p.y === previous.y) continue;
      const segment = { a: previous, b: p, edge };
      for (let col = Math.floor(Math.min(previous.x, p.x) / 20); col <= Math.floor(Math.max(previous.x, p.x) / 20); col++) {
        for (let row = Math.floor(Math.min(previous.y, p.y) / 20); row <= Math.floor(Math.max(previous.y, p.y) / 20); row++) {
          const cell = col + "," + row;
          const others = grid.get(cell) ?? [];
          for (const other of others) {
            const e = other.edge;
            if (e.from === edge.from || e.from === edge.to || e.to === edge.from || e.to === edge.to || crossed.has(e.key)) continue;
            if (crosses(previous, p, other.a, other.b)) crossed.add(e.key);
          }
          others.push(segment);
          grid.set(cell, others);
        }
      }
      previous = p;
    }
    obstacleHits += touched.size;
    crossedPairs += crossed.size;
  }
  return { fullyVisible, crossedPairs, obstacleHits, labelHits, worstPortGap };
}
