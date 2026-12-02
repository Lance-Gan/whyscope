import type { EvidenceViewEdge } from "@whyscope/diagnostic-core";

export interface Point { x: number; y: number }
export interface Rect extends Point { width: number; height: number }
type Side = "west" | "east";
export interface TopologyRoute { points: Point[]; sourceSide: Side; targetSide: Side; label: Point | null }

// Rectilinear visibility tracks. Each obstacle contributes its envelope and
// centre, so adjacent unblocked intersections cannot jump through its interior.
const clearance = 6;
const bendCost = 16;
const trackReuseCost = 6;
// Following a short section of an existing track is easier to trace than
// repeatedly crossing it. Both penalties are bounded for dense captures.
const crossingCost = 96;
function tracks(values: number[]) {
  const sorted = [...new Set(values)].sort((a, b) => a - b);
  return { sorted, index: new Map(sorted.map((value, index) => [value, index])) };
}

class MinQueue {
  private heap: { state: number; priority: number }[] = [];
  get size() { return this.heap.length; }
  push(state: number, priority: number) {
    const entry = { state, priority };
    let i = this.heap.length;
    this.heap.push(entry);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.heap[parent]!.priority <= priority) break;
      this.heap[i] = this.heap[parent]!; i = parent;
    }
    this.heap[i] = entry;
  }
  pop() {
    const first = this.heap[0]!, last = this.heap.pop()!;
    if (!this.heap.length) return first;
    let i = 0;
    while (2 * i + 1 < this.heap.length) {
      let child = 2 * i + 1;
      if (child + 1 < this.heap.length && this.heap[child + 1]!.priority < this.heap[child]!.priority) child++;
      if (last.priority <= this.heap[child]!.priority) break;
      this.heap[i] = this.heap[child]!; i = child;
    }
    this.heap[i] = last;
    return first;
  }
}

function simplify(points: Point[]) {
  const result: Point[] = [];
  for (const point of points) {
    const a = result.at(-2), b = result.at(-1);
    if (b && b.x === point.x && b.y === point.y) continue;
    if (a && b && ((a.x === b.x && b.x === point.x) || (a.y === b.y && b.y === point.y))) result.pop();
    result.push(point);
  }
  return result;
}
function labelLocation(points: Point[], obstacles: Rect[]) {
  const segments = points.slice(1).map((b, i) => ({ a: points[i]!, b }))
    .filter(({ a, b }) => a.y === b.y && Math.abs(b.x - a.x) >= 100)
    .sort((p, q) => Math.abs(q.a.x - q.b.x) - Math.abs(p.a.x - p.b.x));
  for (const { a, b } of segments) {
    const x = (a.x + b.x) / 2, y = a.y;
    if (!obstacles.some(r => x + 50 > r.x && x - 50 < r.x + r.width && y + 11 > r.y && y - 11 < r.y + r.height)) return { x, y };
  }
  return null;
}

export function routeEvidence(edges: EvidenceViewEdge[], boxes: ReadonlyMap<string, Rect>, obstacles: Rect[]) {
  const routes = new Map<string, TopologyRoute>();
  if (!edges.length) return routes;
  const axes = (start: number, size: number) => [start - 14, start - clearance, start + size / 2, start + size + clearance, start + size + 14];
  const xs = tracks(obstacles.flatMap(r => axes(r.x, r.width)));
  const ys = tracks(obstacles.flatMap(r => axes(r.y, r.height)));
  const width = xs.sorted.length, cells = width * ys.sorted.length;
  const blocked = new Uint8Array(cells);
  for (const rect of obstacles) {
    const firstX = xs.index.get(rect.x - clearance)! + 1, endX = xs.index.get(rect.x + rect.width + clearance)!;
    const endY = ys.index.get(rect.y + rect.height + clearance)!;
    for (let row = ys.index.get(rect.y - clearance)! + 1; row < endY; row++) blocked.fill(1, row * width + firstX, row * width + endX);
  }
  const usage = new Uint16Array(cells * 2), visit = new Uint32Array(cells * 2);
  const previous = new Int32Array(cells * 2), cost = new Float64Array(cells * 2);
  const point = (cell: number): Point => ({ x: xs.sorted[cell % width]!, y: ys.sorted[Math.floor(cell / width)]! });
  function port(rect: Rect, side: Side) {
    const x = side === "west" ? rect.x : rect.x + rect.width, y = rect.y + rect.height / 2;
    const column = xs.index.get(x + (side === "west" ? -clearance : clearance))!;
    return { side, x, y, cell: ys.index.get(y)! * width + column };
  }
  // Search separately for every canonical edge, retaining its direction and ID.
  // A bend costs more than a short straight segment. Busy tracks and crossings
  // have a cost so parallel edges can take a different free gutter.
  for (const [index, edge] of edges.entries()) {
    const from = boxes.get(edge.from)!, to = boxes.get(edge.to)!;
    const starts = [port(from, "east"), port(from, "west")];
    const ends = [port(to, "west"), port(to, "east")];
    if (edge.from === edge.to) { starts.pop(); ends.pop(); }
    const goals = ends.map(end => point(end.cell));
    const heuristic = (cell: number) => {
      const x = xs.sorted[cell % width]!, y = ys.sorted[Math.floor(cell / width)]!;
      let distance = Infinity;
      for (const goal of goals) distance = Math.min(distance, Math.abs(x - goal.x) + Math.abs(y - goal.y));
      return distance;
    };
    const queue = new MinQueue(), generation = index + 1;
    for (const start of starts) {
      if (blocked[start.cell]) continue;
      const state = start.cell * 2;
      visit[state] = generation; cost[state] = 0; previous[state] = -1; queue.push(state, heuristic(start.cell));
    }
    let finish = -1;
    while (queue.size) {
      const { state, priority } = queue.pop();
      const cell = Math.floor(state / 2);
      if (priority > cost[state]! + heuristic(cell)) continue;
      if (ends.some(end => end.cell === cell)) { finish = state; break; }
      const column = cell % width, row = Math.floor(cell / width);
      const step = (next: number, axis: number, length: number) => {
        if (blocked[next]) return;
        const nextState = next * 2 + axis;
        const turns = (state & 1) !== axis;
        const along = Math.min(6, usage[nextState]!);
        const across = Math.min(12, usage[next * 2 + (1 - axis)]!);
        const nextCost = cost[state]! + length + (turns ? bendCost : 0) + along * trackReuseCost + across * crossingCost;
        if (visit[nextState] === generation && nextCost >= cost[nextState]!) return;
        visit[nextState] = generation; cost[nextState] = nextCost; previous[nextState] = state;
        queue.push(nextState, nextCost + heuristic(next));
      };
      if (column > 0) step(cell - 1, 0, xs.sorted[column]! - xs.sorted[column - 1]!);
      if (column + 1 < width) step(cell + 1, 0, xs.sorted[column + 1]! - xs.sorted[column]!);
      if (row > 0) step(cell - width, 1, ys.sorted[row]! - ys.sorted[row - 1]!);
      if (row + 1 < ys.sorted.length) step(cell + width, 1, ys.sorted[row + 1]! - ys.sorted[row]!);
    }
    if (finish < 0) throw new Error("A clear evidence route could not be drawn.");
    const end = ends.find(candidate => candidate.cell === Math.floor(finish / 2))!;
    const waypoints: Point[] = [];
    let first = finish;
    for (let state = finish; state !== -1; state = previous[state]!) {
      usage[state] = usage[state]! + 1; first = state; waypoints.push(point(Math.floor(state / 2)));
    }
    const start = starts.find(candidate => candidate.cell === Math.floor(first / 2))!;
    const points = simplify([{ x: start.x, y: start.y }, ...waypoints.reverse(), { x: end.x, y: end.y }]);
    routes.set(edge.key, { points, sourceSide: start.side, targetSide: end.side, label: labelLocation(points, obstacles) });
  }
  return routes;
}
