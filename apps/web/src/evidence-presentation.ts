import type { buildEvidenceView, ComponentDescriptor } from "@whyscope/diagnostic-core";

type View = ReturnType<typeof buildEvidenceView>;
type ViewNode = View["nodes"][number];
type ViewEdge = View["edges"][number];
export type EvidenceLayer = ComponentDescriptor["layer"] | "unassigned" | "mixed";
export const EVIDENCE_LAYER_LABELS: Record<EvidenceLayer, string> = {
  frontend: "Frontend", api: "API", services: "Services", infrastructure: "Infrastructure", unassigned: "Unassigned", mixed: "Mixed",
};
const layerOrder: EvidenceLayer[] = ["frontend", "api", "services", "infrastructure", "unassigned", "mixed"];

export interface EvidenceNodePresentation {
  layer: EvidenceLayer;
  componentKind: ComponentDescriptor["kind"];
  componentName: string | null;
  serviceNames: string[];
  error: boolean;
  errorBasis: string[];
}

/** Metadata is a supplied declaration with the record's existing provenance. */
export function describeEvidenceNode(view: View, node: ViewNode): EvidenceNodePresentation {
  const evidence = node.evidenceIds.map(id => view.index.evidence.get(id));
  const components = new Map<string, ComponentDescriptor>();
  for (const item of evidence) {
    if (item?.component) components.set(JSON.stringify([item.component.layer, item.component.kind, item.component.name]), item.component);
  }
  const unknown = evidence.length === 0 || evidence.some(item => !item?.component);
  const component = components.size === 1 && !unknown ? [...components.values()][0]! : null;
  const layer = component?.layer ?? (components.size ? "mixed" : "unassigned");
  const serviceNames = [...new Set(evidence.flatMap(item => {
    const name = item?.telemetry?.serviceName;
    return name && name !== "Unknown service (service.name absent)" ? [name] : [];
  }))].sort((a, b) => a.localeCompare(b, "en"));
  const errorBasis = new Set<string>();
  const record = view.index.records.get(node.key);
  if (record?.kind === "observation") {
    if ((record.value.httpStatus ?? 0) >= 400) errorBasis.add(`HTTP ${record.value.httpStatus} response`);
    if (record.value.kind === "javascript") errorBasis.add("JavaScript error observation");
    if (record.value.kind === "browser-connection") errorBasis.add("Browser connection error observation");
  }
  for (const item of evidence) {
    const telemetry = item?.telemetry;
    if (telemetry?.signal === "span" && telemetry.status === "error") errorBasis.add("Exported span status: error");
    if (telemetry?.signal === "log" && ((telemetry.severityNumber ?? 0) >= 17 || ["ERROR", "FATAL", "CRITICAL"].includes(telemetry.severityText.toUpperCase()))) {
      errorBasis.add(`Exported log severity: ${telemetry.severityText || telemetry.severityNumber}`);
    }
    if (item?.codeContext?.signal === "error") errorBasis.add("Recorded code error");
    if (item?.repairRun?.signal === "request" && item.repairRun.statusCode >= 400) errorBasis.add(`HTTP ${item.repairRun.statusCode} response; inspect expected check status`);
  }
  return { layer, componentKind: component?.kind ?? "unknown", componentName: component?.name ?? null, serviceNames,
    error: errorBasis.size > 0, errorBasis: [...errorBasis] };
}

export function describeEvidenceLayers(view: View): { key: EvidenceLayer; label: string; nodeKeys: string[]; errorCount: number }[] {
  const nodes = view.nodes.map(node => ({ node, description: describeEvidenceNode(view, node) }));
  return layerOrder.flatMap(key => {
    const members = nodes.filter(item => item.description.layer === key);
    return members.length ? [{ key, label: EVIDENCE_LAYER_LABELS[key], nodeKeys: members.map(item => item.node.key), errorCount: members.filter(item => item.description.error).length }] : [];
  });
}

/** A source-scoped presentation group. A service name cannot identify an instance. */
export function evidenceOwner(view: View, node: ViewNode, description = describeEvidenceNode(view, node)) {
  const support = node.evidenceIds.map(id => view.index.evidence.get(id));
  const sources = [...new Set(support.flatMap(item => item?.sourceIds ?? []))].sort();
  const declared = description.componentName;
  const captured = description.serviceNames.length === 1 && support.length > 0 &&
    support.every(item => item?.telemetry?.serviceName === description.serviceNames[0]) ? description.serviceNames[0] : null;
  const category = declared ? "component" : captured && description.layer !== "mixed" ? "service" : "collection";
  const name = declared ?? (category === "service" ? captured! : description.layer === "mixed" ? "Mixed declarations" : "Unattributed records");
  // Different sources, origins and kinds cannot silently coalesce. An ambiguous
  // source does not identify a component across records, even with the same name.
  const scope = sources.length === 1 && support.every(item => item?.sourceIds.length === 1) ? sources : [node.key];
  const origins = [...new Set(support.map(item => item?.origin))].sort();
  const key = JSON.stringify([category, description.layer, description.componentKind, name, scope, origins, description.serviceNames]);
  return { key, name, category, layer: description.layer, kind: description.componentKind,
    service: description.serviceNames.join(", "), sourceIds: sources.join(", "), origin: origins.join(", "), recordKey: node.key,
    source: sources.map(id => view.index.sources.get(id)?.label ?? id).join(", ") };
}

type Owner = ReturnType<typeof evidenceOwner>;
export type LabeledOwner = Owner & { label: string; qualifier: string };

/** Keep the distinguishing words from source labels. The full supplied label
 * stays on the component and in the inspector. */
function sourceFragments(owners: Owner[]) {
  const sources = [...new Set(owners.map(owner => owner.source))];
  const words = sources.map(source => source.trim().split(/\s+/));
  let start = 0, end = 0;
  if (words.length > 1) {
    while (words.every(w => w.length > start + 1 && w[start] === words[0]![start])) start++;
    while (words.every(w => w.length > start + end + 1 && w.at(-end - 1) === words[0]!.at(-end - 1))) end++;
  }
  return new Map(sources.map((source, i) => [source, words[i]!.slice(start, words[i]!.length - end).join(" ")]));
}

/** Give each same-name group a readable address using only the supplied
 * fields that distinguish it from its peers. A canonical key resolves ties. */
export function labelEvidenceOwners(input: Iterable<Owner>) {
  const result = new Map<string, LabeledOwner>();
  const byName = new Map<string, LabeledOwner[]>();
  for (const owner of input) {
    if (result.has(owner.key)) continue;
    const labeled = { ...owner, label: owner.name, qualifier: "" };
    result.set(owner.key, labeled);
    const matches = byName.get(owner.name) ?? [];
    matches.push(labeled);
    byName.set(owner.name, matches);
  }
  for (const group of byName.values()) {
    if (group.length < 2) continue;
    const sources = sourceFragments(group);
    const fields: ((owner: Owner) => string)[] = [
      o => o.kind === "unknown" ? o.category : o.kind, o => EVIDENCE_LAYER_LABELS[o.layer],
      o => o.service || "Service unassigned", o => sources.get(o.source) || "Source unassigned",
      o => o.sourceIds || "No source ID", o => o.origin || "Origin unknown", o => o.recordKey,
    ];
    for (const owner of group) {
      let peers = group;
      const parts: string[] = [];
      for (const field of fields) {
        const value = field(owner);
        const matches = peers.filter(peer => field(peer) === value);
        if (matches.length < peers.length) parts.push(value);
        peers = matches;
        if (peers.length === 1) break;
      }
      owner.qualifier = parts.join(" · ");
      owner.label = owner.name + " · " + owner.qualifier;
    }
  }
  return result;
}

export interface EvidenceProjectionOptions {
  layers?: readonly EvidenceLayer[];
  sourceIds?: readonly string[];
  focusKeys?: ReadonlySet<string>;
  ownerKey?: string;
}

/** A subset of canonical references, never a new graph or changed eligibility. */
export function projectEvidence(view: View, options: EvidenceProjectionOptions = {}): View {
  const layers = options.layers ? new Set(options.layers) : null;
  const sources = options.sourceIds ? new Set(options.sourceIds) : null;
  const nodes = view.nodes.filter(node => (!layers || layers.has(describeEvidenceNode(view, node).layer))
    && (!sources || node.sourceIds.some(sourceId => sources.has(sourceId)))
    && (!options.ownerKey || evidenceOwner(view, node).key === options.ownerKey)
    && (!options.focusKeys || options.focusKeys.has(node.key)));
  const visible = new Set(nodes.map(node => node.key));
  const edges = view.edges.filter(edge => visible.has(edge.from) && visible.has(edge.to)
    && (!sources || edge.sourceIds.some(sourceId => sources.has(sourceId))));
  return { ...view, nodes, edges, graphSupported: edges.length > 0,
    timeline: { known: view.timeline.known.filter(node => visible.has(node.key)), unknown: view.timeline.unknown.filter(node => visible.has(node.key)) } };
}

export interface EvidenceExplorationOptions {
  selectedKey: string | null;
  mode: "path" | "related";
  maxDepth?: number;
  maxNodes?: number;
  relationKinds?: readonly ViewEdge["kind"][];
}
export interface EvidenceExploration {
  nodeKeys: Set<string>;
  edgeKeys: Set<string>;
  highlightedKeys: Set<string>;
  limitations: string[];
  truncated: boolean;
}

/** Bounded navigation over retained links. It does not diagnose propagation. */
export function exploreEvidence(view: View, options: EvidenceExplorationOptions): EvidenceExploration {
  const maxDepth = Number.isFinite(options.maxDepth) ? Math.max(1, Math.min(8, Math.floor(options.maxDepth!))) : 4;
  const maxNodes = Number.isFinite(options.maxNodes) ? Math.max(2, Math.min(128, Math.floor(options.maxNodes!))) : 48;
  const nodeKeys = new Set<string>();
  const edgeKeys = new Set<string>();
  const nodes = new Map(view.nodes.map(node => [node.key, node]));
  const selectedEdge = view.edges.find(edge => edge.key === options.selectedKey);
  const seeds = selectedEdge ? [selectedEdge.from, selectedEdge.to] : options.selectedKey && nodes.has(options.selectedKey) ? [options.selectedKey] : [];
  const kinds = new Set<ViewEdge["kind"]>(options.mode === "path" ? ["explicit-trace"] : options.relationKinds ?? ["explicit-trace", "computed"]);
  const edges = view.edges.filter(edge => kinds.has(edge.kind) && nodes.has(edge.from) && nodes.has(edge.to));
  const limitations = [options.mode === "path"
    ? "Recorded trace paths describe execution associations, not proven failure causes or propagation."
    : "Related scope is a set of retained associations, not a verified blast radius or a complete affected system.",
  `Exploration follows up to ${maxDepth} links from the selection, across at most ${maxNodes} records within the current filters. Missing records and links remain unknown.`];
  if (options.mode === "path") limitations.push("Computed, time-correlated and suggested relationships are excluded from recorded trace paths.");
  else if (!kinds.has("occurred-near-in-time") && !kinds.has("suggested")) limitations.push("Time correlations and suggested relationships are excluded by default.");
  const examined = new Set(seeds);
  let truncated = false;
  for (const seed of seeds) nodeKeys.add(seed);
  if (seeds.length === 0) limitations.push("Select a visible record or relationship to begin.");

  if (options.mode === "related") {
    const queue = seeds.map(key => ({ key, depth: 0 }));
    for (let index = 0; index < queue.length; index++) {
      const current = queue[index]!;
      for (const edge of edges) {
        const next = edge.from === current.key ? edge.to : edge.to === current.key ? edge.from : null;
        if (!next) continue;
        if (current.depth >= maxDepth) { if (!examined.has(next)) truncated = true; continue; }
        if (!examined.has(next)) {
          if (examined.size >= maxNodes) { truncated = true; continue; }
          examined.add(next); queue.push({ key: next, depth: current.depth + 1 });
        }
        nodeKeys.add(next); edgeKeys.add(edge.key);
      }
    }
  } else {
    for (const seed of seeds) {
      const seedIsError = describeEvidenceNode(view, nodes.get(seed)!).error;
      for (const direction of ["forward", "reverse"] as const) {
        const queue = [{ key: seed, depth: 0 }];
        const visited = new Set([seed]);
        const predecessor = new Map<string, { key: string; edge: string }>();
        for (let index = 0; index < queue.length; index++) {
          const current = queue[index]!;
          const isError = describeEvidenceNode(view, nodes.get(current.key)!).error;
          if (isError || (seedIsError && direction === "reverse")) {
            let key = current.key;
            nodeKeys.add(key);
            while (predecessor.has(key)) {
              const previous = predecessor.get(key)!;
              edgeKeys.add(previous.edge); nodeKeys.add(previous.key); key = previous.key;
            }
          }
          for (const edge of edges) {
            const next = direction === "forward" ? edge.from === current.key ? edge.to : null : edge.to === current.key ? edge.from : null;
            if (!next || visited.has(next)) continue;
            if (current.depth >= maxDepth || (!examined.has(next) && examined.size >= maxNodes)) { truncated = true; continue; }
            examined.add(next); visited.add(next); predecessor.set(next, { key: current.key, edge: edge.key });
            queue.push({ key: next, depth: current.depth + 1 });
          }
        }
      }
    }
    if (seeds.length && edgeKeys.size === 0) limitations.push("No linked error path was established in this bounded view. A selected error alone does not supply a missing relationship.");
  }
  if (truncated) limitations.push("The exploration reached its bound; additional related records may exist outside this result.");
  return { nodeKeys, edgeKeys, highlightedKeys: new Set([...nodeKeys, ...edgeKeys]), limitations, truncated };
}
