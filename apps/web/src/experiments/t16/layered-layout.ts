import type { buildEvidenceView } from "@whyscope/diagnostic-core";

type View = ReturnType<typeof buildEvidenceView>;
type Position = { x: number; y: number };
export interface ServicePlane extends Position {
  key: string;
  label: string;
  assignment: "captured" | "unknown" | "mixed";
  nodeKeys: string[];
  width: number;
  height: number;
}

function sourceGroup(view: View, node: View["nodes"][number]): Pick<ServicePlane, "key" | "label" | "assignment"> {
  const names = new Set<string>();
  let unknown = node.evidenceIds.length === 0;
  for (const id of node.evidenceIds) {
    const name = view.index.evidence.get(id)?.telemetry?.serviceName;
    // The OTLP boundary uses this literal when service.name was absent. It is
    // not a service whose identity can be recovered from labels or trace IDs.
    if (!name?.trim() || name === "Unknown service (service.name absent)") unknown = true;
    else names.add(name);
  }
  if (names.size === 0) return { key: "unknown", label: "Unknown service", assignment: "unknown" };
  if (names.size !== 1 || unknown) return { key: "mixed", label: "Mixed / partly unknown services", assignment: "mixed" };
  const name = [...names][0]!;
  return { key: `captured:${name}`, label: name, assignment: "captured" };
}

/** Positions and decorative bounds only. Never constructs or modifies graph records. */
export function layoutCapturedServices(view: View, compact = false): { positions: ReadonlyMap<string, Position>; planes: ServicePlane[] } {
  const endpoints = new Set(view.edges.flatMap(edge => [edge.from, edge.to]));
  const groups = new Map<string, Pick<ServicePlane, "key" | "label" | "assignment" | "nodeKeys">>();
  for (const node of view.nodes) {
    if (!endpoints.has(node.key)) continue;
    const group = sourceGroup(view, node);
    const retained = groups.get(group.key);
    if (retained) retained.nodeKeys.push(node.key);
    else groups.set(group.key, { ...group, nodeKeys: [node.key] });
  }
  // Alphabetical display order is unrelated to architectural tier, time or
  // causality. Unknown/mixed are explicit bins, not guessed service ownership.
  const ordered = [...groups.values()].sort((a, b) => a.label.localeCompare(b.label, "en") || a.key.localeCompare(b.key, "en"));
  const nodeWidth = compact ? 150 : 232;
  const columnPitch = compact ? 192 : 300;
  const rowPitch = compact ? 245 : 160;
  const positions = new Map<string, Position>();
  const planes: ServicePlane[] = [];
  let nextY = 0;
  for (let index = 0; index < ordered.length; index += 2) {
    let nextX = 0;
    let rowBottom = nextY;
    for (const [offset, group] of ordered.slice(index, index + 2).entries()) {
      const columns = group.nodeKeys.length > 6 ? 4 : group.nodeKeys.length > 3 || (!compact && group.nodeKeys.length === 3) ? 2 : 1;
      const width = (columns - 1) * columnPitch + nodeWidth + 56;
      const height = Math.ceil(group.nodeKeys.length / columns) * rowPitch + 48;
      const x = nextX;
      const y = nextY + offset * 24;
      group.nodeKeys.forEach((key, nodeIndex) => positions.set(key, {
        x: x + 28 + (nodeIndex % columns) * columnPitch,
        y: y + 52 + Math.floor(nodeIndex / columns) * rowPitch,
      }));
      planes.push({ ...group, x, y, width, height });
      nextX += width + 56;
      rowBottom = Math.max(rowBottom, y + height);
    }
    nextY = rowBottom + 64;
  }
  return { positions, planes };
}
