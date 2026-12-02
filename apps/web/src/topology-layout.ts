import type { EvidenceView, EvidenceViewNode } from "@whyscope/diagnostic-core";
import { describeEvidenceNode, evidenceOwner, EVIDENCE_LAYER_LABELS, type EvidenceLayer } from "./evidence-presentation.ts";
import { routeEvidence, type Point, type Rect } from "./topology-routing.ts";

type Owner = ReturnType<typeof evidenceOwner>;
type Detail = ReturnType<typeof describeEvidenceNode>;
export interface TopologyRecord extends Rect {
  node: EvidenceViewNode;
  ownerKey: string;
  layer: EvidenceLayer;
  label: string;
  signal: "span" | "log" | "observation" | "evidence";
  error: boolean;
  linked: boolean;
}
export interface Landmark extends Rect { owner: Owner; keys: string[]; qualifier?: string }
export interface Terrace extends Rect { layer: EvidenceLayer; count: number; caption: Rect }

function recordSignal(view: EvidenceView, node: EvidenceViewNode, detail: Detail) {
  const record = view.index.records.get(node.key);
  if (record?.kind === "observation") {
    const code = record.value.httpStatus;
    return { signal: "observation" as const, label: code === null ? node.label : "HTTP " + code };
  }
  const evidence = record?.kind === "evidence" ? record.value : undefined;
  const telemetry = evidence?.telemetry;
  if (telemetry) {
    const label = telemetry.signal === "log" ? "Log" : "Span";
    return { signal: telemetry.signal, label: detail.error ? "Error " + label.toLowerCase() : label };
  }
  return { signal: "evidence" as const, label: node.label.charAt(0).toUpperCase() + node.label.slice(1) };
}

interface Family { owner: Owner; members: TopologyRecord[]; neighbors: Set<string> }

/** Two neighbor-order sweeps inside the supplied tiers. Ordering carries no evidence. */
function orderedFamilies(view: EvidenceView, records: TopologyRecord[], families: Map<string, Family>) {
  const byRecord = new Map(records.map(record => [record.node.key, record.ownerKey]));
  for (const edge of view.edges) {
    const from = byRecord.get(edge.from)!, to = byRecord.get(edge.to)!;
    if (from !== to) { families.get(from)?.neighbors.add(to); families.get(to)?.neighbors.add(from); }
  }
  const ranks = (Object.keys(EVIDENCE_LAYER_LABELS) as EvidenceLayer[]).map(layer =>
    [...families.values()].filter(family => family.owner.layer === layer));
  for (const sweep of [ranks, [...ranks].reverse()]) {
    const placed = new Map<string, number>();
    for (const rank of sweep) {
      const weighted = rank.map(family => {
        const slots = [...family.neighbors].flatMap(key => placed.has(key) ? [placed.get(key)!] : []);
        return { family, order: slots.length ? slots.reduce((sum, index) => sum + index, 0) / slots.length : Infinity };
      });
      weighted.sort((a, b) => a.order - b.order);
      rank.splice(0, rank.length, ...weighted.map(entry => entry.family));
      rank.forEach((family, index) => placed.set(family.owner.key, index));
    }
  }
  return ranks.filter(rank => rank.length);
}

/** Positive depth goes towards the back of the drawing; height is vertical. */
export function project(x: number, depth: number, height = 0): Point {
  return { x: x + depth * 0.68, y: -depth * 0.64 - height };
}

export function layoutTopology(view: EvidenceView, compact: boolean) {
  const families = new Map<string, Family>();
  const connected = new Set(view.edges.flatMap(edge => [edge.from, edge.to]));
  const records: TopologyRecord[] = view.nodes.map(node => {
    const detail = describeEvidenceNode(view, node);
    const owner = evidenceOwner(view, node, detail);
    const record = { node, ownerKey: owner.key, layer: owner.layer, ...recordSignal(view, node, detail),
      error: detail.error, linked: connected.has(node.key), x: 0, y: 0, width: compact ? 136 : 134, height: compact ? 46 : 30 };
    if (!families.has(owner.key)) families.set(owner.key, { owner, members: [], neighbors: new Set() });
    families.get(owner.key)!.members.push(record);
    return record;
  });
  const terraces: Terrace[] = [], landmarks: Landmark[] = [];
  const obstacles: Rect[] = [...records];
  const ranks = orderedFamilies(view, records, families);
  const names = new Map<string, Family[]>();
  for (const family of families.values()) {
    const matches = names.get(family.owner.name) ?? [];
    matches.push(family); names.set(family.owner.name, matches);
  }
  let nextY = 0;
  for (const [rankIndex, rank] of ranks.entries()) {
    const layer = rank[0]!.owner.layer;
    const x = compact ? 0 : Math.max(0, Math.min(rankIndex, 2) * 82 - Math.max(0, rankIndex - 2) * 68);
    const y = nextY;
    const left = x + (compact ? 28 : 120);
    const top = y + (compact ? 50 : 12);
    let cursor = left, rowY = top, rowHeight = 0, right = left;
    for (const { owner, members } of rank) {
      members.sort((a, b) => (a.node.occurredAt ?? "~").localeCompare(b.node.occurredAt ?? "~") || a.node.key.localeCompare(b.node.key));
      const columns = compact ? 1 : Math.min(3, Math.ceil(members.length / 6));
      const rows = Math.ceil(members.length / columns);
      const pitch = compact ? 50 : 35;
      const markWidth = compact ? 112 : 120;
      const portWidth = members[0]!.width;
      const width = markWidth + 19 + columns * (portWidth + 26) - 26;
      const matches = names.get(owner.name)!;
      const sameKind = matches.filter(family => family.owner.kind === owner.kind);
      const qualifier = matches.length === 1 ? undefined : sameKind.length === 1 ? owner.kind
        : sameKind.some(f => f.owner.key !== owner.key && f.owner.source === owner.source)
          ? members[0]!.node.sourceIds.join(", ") + " · " + members[0]!.node.epistemicState : owner.source;
      const markHeight = qualifier ? 96 : 76;
      const height = Math.max(markHeight + 1, rows * pitch - (pitch - members[0]!.height));
      if (cursor > left && (compact || cursor + width - left > 735)) {
        cursor = left; rowY += rowHeight + 30; rowHeight = 0;
      }
      const landmark = { owner, keys: members.map(record => record.node.key), qualifier,
        x: cursor, y: rowY + Math.floor((height - markHeight) / 2), width: markWidth, height: markHeight };
      landmarks.push(landmark); obstacles.push(landmark);
      const firstY = rowY + Math.floor((height - rows * pitch + pitch - members[0]!.height) / 2);
      const totals = new Map<string, number>(), seen = new Map<string, number>();
      for (const record of members) totals.set(record.label, (totals.get(record.label) ?? 0) + 1);
      for (const [index, record] of members.entries()) {
        record.x = cursor + markWidth + 19 + Math.floor(index / rows) * (portWidth + 26);
        record.y = firstY + index % rows * pitch;
        const number = (seen.get(record.label) ?? 0) + 1;
        seen.set(record.label, number);
        if (totals.get(record.label)! > 1) record.label += " · " + number;
      }
      right = Math.max(right, cursor + width);
      cursor += width + 40; rowHeight = Math.max(rowHeight, height);
    }
    const height = rowY + rowHeight + 12 - y;
    const caption = { x: x + (compact ? 31 : 22), y: y + 1, width: compact ? 150 : 94, height: compact ? 46 : 36 };
    terraces.push({ layer, count: rank.reduce((sum, family) => sum + family.members.length, 0), caption,
      x, y, width: right + 28 - x, height });
    obstacles.push(caption);
    nextY = y + height + 26;
  }
  const byKey = new Map(records.map(record => [record.node.key, record]));
  const routes = routeEvidence(view.edges, byKey, obstacles);
  const bounds = { x: -10, y: -6, width: Math.max(1, ...terraces.map(plane => plane.x + plane.width)) + 30,
    height: Math.max(1, ...terraces.map(plane => plane.y + plane.height)) + 24 };
  return { records, byKey, landmarks, terraces, routes, bounds };
}

export type TopologyLayout = ReturnType<typeof layoutTopology>;
