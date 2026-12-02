import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Background, BaseEdge, Handle, MarkerType, Position, ReactFlow, ReactFlowProvider, ViewportPortal, getViewportForBounds,
  useReactFlow, type Edge, type EdgeProps, type Node, type NodeProps, type Viewport } from "@xyflow/react";
import type { EvidenceView } from "@whyscope/diagnostic-core";
import { TopologySurfaces } from "./TopologySurfaces.tsx";
import { layoutTopology, type TopologyLayout, type TopologyRecord } from "./topology-layout.ts";
import type { Point, Rect, TopologyRoute } from "./topology-routing.ts";
import type { EvidenceLayer } from "./evidence-presentation.ts";
import type { EvidencePresentationState } from "./evidence-state.ts";
import "@xyflow/react/dist/style.css";
import "./LayeredCanvas.css";

type Exploration = EvidencePresentationState["exploration"];
interface Props {
  view: EvidenceView; selectedKey: string | null; onSelect: (key: string) => void; highlightedKeys?: ReadonlySet<string>;
  onLayer: (layer: EvidenceLayer) => void; onOwner: (owner: string) => void;
  exploration: Exploration; onExplore: (mode: Exploration) => void;
}
type RecordNode = Node<{ record: TopologyRecord; west: boolean; east: boolean }, "recordPort">;
type EvidenceEdge = Edge<{ route: TopologyRoute; caption: string }, "routed">;
const edgeKinds = {
  "explicit-trace": { label: "Trace link", color: "#346c61" }, computed: { label: "Computed", color: "#46698b" },
  "occurred-near-in-time": { label: "Time correlation", color: "#686963" }, suggested: { label: "Hypothesis", color: "#855a32" },
} as const;

const RecordPort = memo(function RecordPort({ data }: NodeProps<RecordNode>) {
  const { record, west, east } = data;
  return <div className="topology-record" data-layer={record.layer} data-error={record.error} data-signal={record.signal} data-provenance={record.node.epistemicState}
    title={record.node.label + " · " + record.node.epistemicState + " · " + (record.node.occurredAt ?? "Time unknown")}>
    {(["west", "east"] as const).map(side => <Fragment key={side}>
      {(["source", "target"] as const).map(type => <Handle key={type} id={type + "-" + side} type={type}
        position={side === "west" ? Position.Left : Position.Right} isConnectable={false} />)}
      {(side === "west" ? west : east) && <i className={"topology-port " + side} aria-hidden="true" />}
    </Fragment>)}
    <svg className="topology-signal" viewBox="0 0 16 16" aria-hidden="true"><path d={
      record.signal === "span" ? "M2 4v8m12-8v8M2 8h12" : record.signal === "log" ? "M2 4h12M2 8h8M2 12h10"
      : record.signal === "observation" ? "M1 8h3l2-5 3 10 2-5h4" : "M4 2h6l3 3v9H4zM10 2v4h3"
    } /></svg>
    <span className="topology-record-copy"><strong className="graph-node-label">{record.label}</strong>
      <small>{record.node.occurredAt?.slice(11, 23) ?? "Time unknown"}</small></span>
    <span className="sr-only">{record.node.label} · {record.node.epistemicState}{!record.linked && " · No visible link in this view"}</span>
  </div>;
});
const nodeTypes = { recordPort: RecordPort };

function roundedPath(points: Point[], source: Point, target: Point) {
  const first = points[0]!, last = points.at(-1)!;
  // React Flow measures handles in CSS pixels. Keep subpixel differences
  // local to the attachment so a long visibility track stays orthogonal.
  const leadX = first.x + Math.sign(points[1]!.x - first.x) * 2;
  const tailX = last.x + Math.sign(points.at(-2)!.x - last.x) * 2;
  let path = "M" + source.x + " " + source.y + " H" + leadX + " V" + first.y;
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i-1]!, b = points[i]!, c = points[i+1]!;
    const radius = Math.min(3, Math.hypot(b.x-a.x, b.y-a.y)/2, Math.hypot(c.x-b.x, c.y-b.y)/2);
    path += " L" + (b.x-Math.sign(b.x-a.x)*radius) + " " + (b.y-Math.sign(b.y-a.y)*radius)
      + " Q" + b.x + " " + b.y + " " + (b.x+Math.sign(c.x-b.x)*radius) + " " + (b.y+Math.sign(c.y-b.y)*radius);
  }
  return path + " L" + tailX + " " + last.y + " V" + target.y + " H" + target.x;
}
const RoutedEdge = memo(function RoutedEdge({ id, data, selected, markerEnd, sourceX, sourceY, targetX, targetY }: EdgeProps<EvidenceEdge>) {
  const route = data!.route;
  const path = useMemo(() => roundedPath(route.points, { x: sourceX, y: sourceY }, { x: targetX, y: targetY }),
    [route, sourceX, sourceY, targetX, targetY]);
  return <><BaseEdge id={id} path={path} markerEnd={markerEnd} interactionWidth={18} />
    {selected && route.label && <g className="topology-edge-label" transform={"translate(" + route.label.x + " " + route.label.y + ")"} pointerEvents="none">
      <rect x="-49" y="-10" width="98" height="20" rx="4" /><text dy="4" textAnchor="middle">{data!.caption}</text></g>}
  </>;
});
const edgeTypes = { routed: RoutedEdge };

// Both projections belong to one immutable, already-filtered evidence view.
// Switching to the list or 2D can release the renderer without rerouting on
// return. A replaced case or filter does not retain its data through this cache.
const desktopLayouts = new WeakMap<EvidenceView, TopologyLayout>();
const compactLayouts = new WeakMap<EvidenceView, TopologyLayout>();
function layoutForViewport(view: EvidenceView, compact: boolean) {
  const cache = compact ? compactLayouts : desktopLayouts;
  const existing = cache.get(view);
  if (existing) return existing;
  const layout = layoutTopology(view, compact);
  cache.set(view, layout);
  return layout;
}

function MapContents({ view, selectedKey, onSelect, highlightedKeys, onOwner, onLayer, exploration, onExplore }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = container.current!;
    const measure = () => {
      const width = element.clientWidth, height = element.clientHeight;
      if (width && height) setSize(current => current.width === width && current.height === height ? current : { width, height });
    };
    measure(); const observer = new ResizeObserver(measure); observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const compact = size.width ? size.width < 530 : matchMedia("(max-width: 760px)").matches;
  const layout = layoutForViewport(view, compact);
  const baseEdges = useMemo<EvidenceEdge[]>(() => view.edges.map(edge => {
    const route = layout.routes.get(edge.key)!, presentation = edgeKinds[edge.kind];
    return { id: edge.key, type: "routed", source: edge.from, target: edge.to, sourceHandle: "source-" + route.sourceSide,
      targetHandle: "target-" + route.targetSide, data: { route, caption: presentation.label },
      markerEnd: { type: MarkerType.ArrowClosed, color: presentation.color, width: 9, height: 9 },
      className: "relation-" + edge.kind, ariaLabel: presentation.label + ". " + edge.epistemicState + ". Inspect relationship evidence.",
      focusable: true, deletable: false, reconnectable: false };
  }), [view.edges, layout]);
  const baseNodes = useMemo<RecordNode[]>(() => {
    const sides = new Set<string>();
    for (const edge of baseEdges) { sides.add(edge.source + "/" + edge.data!.route.sourceSide); sides.add(edge.target + "/" + edge.data!.route.targetSide); }
    return layout.records.map(record => ({
      id: record.node.key, type: "recordPort", position: { x: record.x, y: record.y },
      width: record.width, height: record.height, style: { width: record.width, height: record.height },
      data: { record, west: sides.has(record.node.key + "/west"), east: sides.has(record.node.key + "/east") },
      ariaLabel: record.node.label + ". " + record.node.epistemicState + ". Select to inspect evidence.",
      draggable: false, connectable: false, deletable: false,
    }));
  }, [layout, baseEdges]);
  const nodes = useMemo(() => baseNodes.map(node => node.id === selectedKey || highlightedKeys?.has(node.id)
    ? { ...node, selected: node.id === selectedKey, className: highlightedKeys?.has(node.id) ? "evidence-highlighted" : undefined } : node),
    [baseNodes, selectedKey, highlightedKeys]);
  const edges = useMemo(() => baseEdges.map(edge => edge.id === selectedKey || highlightedKeys?.has(edge.id)
    ? { ...edge, selected: edge.id === selectedKey, className: edge.className + (highlightedKeys?.has(edge.id) ? " evidence-highlighted" : "") } : edge),
    [baseEdges, selectedKey, highlightedKeys]);
  const flow = useReactFlow(), initialized = flow.viewportInitialized;
  const selectedEdge = view.edges.find(edge => edge.key === selectedKey);
  const selected = layout.byKey.get(selectedEdge?.from ?? selectedKey ?? "");
  const lastSelected = useRef(selected);
  lastSelected.current = selected;
  const [zoomLevel, setZoomLevel] = useState("records"), [overviewRequested, setOverviewRequested] = useState(false);
  const level = overviewRequested ? "overview" : zoomLevel;
  const onMove = useCallback((event: unknown, viewport: Viewport) => {
    if (event) setOverviewRequested(false);
    setZoomLevel(viewport.zoom < 0.72 ? "overview" : viewport.zoom >= 1.2 ? "detail" : "records");
  }, []);
  const highlightedOwners = useMemo(() => highlightedKeys ? new Set(layout.records.filter(r => highlightedKeys.has(r.node.key)).map(r => r.ownerKey)) : null, [highlightedKeys, layout.records]);
  const drillOwner = useCallback((key: string) => { setOverviewRequested(false); onOwner(key); }, [onOwner]);
  const drillLayer = useCallback((key: EvidenceLayer) => { setOverviewRequested(false); onLayer(key); }, [onLayer]);
  const frameLinks = useCallback((keys: ReadonlySet<string>) => {
    if (!size.width || !size.height) return;
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    function includePoint(x: number, y: number) {
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    function includeBox(box: Rect) {
      includePoint(box.x, box.y);
      includePoint(box.x + box.width, box.y + box.height);
    }
    const owners = new Set<string>(), layers = new Set<EvidenceLayer>();
    for (const record of layout.records) {
      if (!keys.has(record.node.key)) continue;
      includeBox(record); owners.add(record.ownerKey); layers.add(record.layer);
    }
    for (const mark of layout.landmarks) if (owners.has(mark.owner.key)) includeBox(mark);
    for (const terrace of layout.terraces) if (layers.has(terrace.layer)) includeBox(terrace.caption);
    for (const [key, route] of layout.routes) {
      if (keys.has(key)) for (const p of route.points) includePoint(p.x, p.y);
    }
    if (!Number.isFinite(left)) return;
    const bounds = { x: left - 12, y: top - 12, width: right - left + 24, height: bottom - top + 24 };
    setOverviewRequested(false);
    void flow.setViewport(getViewportForBounds(bounds, size.width, size.height, 0.035, 1.35, 0.08));
  }, [flow, size, layout]);
  const frame = useCallback((overview = false) => {
    if (!size.width || !size.height || !container.current?.clientWidth) return;
    const fitted = getViewportForBounds(layout.bounds, size.width, size.height, 0.035, 1.12, 0.04);
    if (overview || fitted.zoom >= 0.88) { void flow.setViewport(fitted); return; }
    const record = lastSelected.current ?? layout.records[0];
    if (!record) return;
    const mark = layout.landmarks.find(item => item.owner.key === record.ownerKey)!;
    const zoom = 0.96;
    const left = Math.max(Math.min(mark.x, record.x) - 24, record.x + record.width - (size.width-20)/zoom);
    const top = Math.min(Math.max(0, record.y - 85), Math.max(0, layout.bounds.height - size.height/zoom));
    void flow.setViewport({ x: 6-left*zoom, y: 10-top*zoom, zoom });
  }, [flow, size, layout]);
  useEffect(() => {
    if (!initialized) return;
    const pending = requestAnimationFrame(() => frame());
    return () => cancelAnimationFrame(pending);
  }, [initialized, frame]);
  useEffect(() => {
    if (!initialized || !selected || !container.current?.clientWidth || !size.width) return;
    const v = flow.getViewport();
    const targets = selectedEdge ? [selected, layout.byKey.get(selectedEdge.to)!] : [selected];
    const outside = targets.some(record => {
      const left = record.x*v.zoom+v.x, top = record.y*v.zoom+v.y;
      return left < 4 || top < 4 || left + record.width*v.zoom > size.width-4 || top + record.height*v.zoom > size.height-4;
    });
    if (outside && selectedEdge) frameLinks(new Set([selectedEdge.key, selectedEdge.from, selectedEdge.to]));
    else if (outside) frame();
  }, [selected, selectedEdge, initialized, flow, frame, frameLinks, size, layout]);
  const simulated = useMemo(() => view.nodes.every(n => n.epistemicState === "simulated") && view.edges.every(e => e.epistemicState === "simulated"), [view]);
  const summary = selectedEdge ? edgeKinds[selectedEdge.kind].label + " · " + selectedEdge.epistemicState
    : exploration === "path" ? "Recorded trace links only. Cause remains unproven."
    : exploration === "related" ? "Connected evidence within the filters. Wider impact is unknown."
    : selected && !selected.linked ? selected.label + " · No visible link in this view" : "Select a record or link to inspect its source.";
  return <div className="layered-canvas-shell">
    <div className="evidence-graph layered-evidence-graph" role="group" aria-label="Layered evidence graph" data-graph-nodes={nodes.length}
      data-graph-edges={edges.length} data-layout="layered" data-detail={level} data-exploring={Boolean(highlightedKeys)}>
      <header className="topology-tools"><div className="topology-title"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="m2 7 8-4 8 4-8 4zM2 10l8 4 8-4M2 13l8 4 8-4" /></svg>
        <strong>Architecture map</strong>{simulated && <small>Simulated</small>}</div>
        <label className="topology-lens"><span className="sr-only">Highlight relationships</span><select value={exploration} onChange={e => onExplore(e.target.value as Exploration)}>
          <option value="none">All associations</option><option value="path" disabled={!selected}>Recorded error path</option><option value="related" disabled={!selected}>Related scope</option>
        </select></label>
      </header>
      <div className="topology-flow" ref={container}>
        <ReactFlow<RecordNode, EvidenceEdge> nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onMove={onMove}
          onNodesChange={changes => { for (const change of changes) if (change.type === "select" && change.selected) onSelect(change.id); }}
          onEdgesChange={changes => { for (const change of changes) if (change.type === "select" && change.selected) onSelect(change.id); }}
          onNodeClick={(_event,node) => onSelect(node.id)} onEdgeClick={(_event,edge) => onSelect(edge.id)}
          nodesDraggable={false} nodesConnectable={false} edgesReconnectable={false} multiSelectionKeyCode={null} deleteKeyCode={null}
          minZoom={0.035} maxZoom={2.5} zoomOnDoubleClick={false} nodesFocusable edgesFocusable elevateEdgesOnSelect={false}
          ariaLabelConfig={{ "node.a11yDescription.default": "Press Enter or Space to inspect the record.",
            "node.a11yDescription.keyboardDisabled": "Press Enter or Space to inspect the record.",
            "edge.a11yDescription.default": "Press Enter or Space to inspect the supporting relationship evidence." }}>
          <Background gap={24} size={1} color="#e1dfd8" />
          <ViewportPortal><TopologySurfaces layout={layout} selectedOwner={selected?.ownerKey} highlightedOwners={highlightedOwners} onLayer={drillLayer} onOwner={drillOwner} /></ViewportPortal>
        </ReactFlow>
      </div>
      <footer className="topology-footer">{level === "overview" && !selectedEdge && exploration === "none"
        ? <label className="topology-group-jump"><span className="sr-only">Explore a component</span>
          <select value="" onChange={event => { if (event.target.value) drillOwner(event.target.value); }}>
            <option value="">Explore a component…</option>
            {layout.landmarks.map(mark => <option key={mark.owner.key} value={mark.owner.key}>
              {mark.owner.name}{mark.qualifier && " · " + mark.qualifier} ({mark.keys.length})
            </option>)}
          </select></label>
        : <span className="topology-status" role="status">{summary}</span>}
        <div className="topology-zoom" role="group" aria-label="Map navigation">
          {highlightedKeys && highlightedKeys.size > 0 && <button type="button" onClick={() => frameLinks(highlightedKeys)}>Fit focus</button>}
          <button type="button" aria-pressed={level === "overview"} onClick={() => { setOverviewRequested(true); frame(true); }}>Overview</button>
          <button type="button" aria-label="Readable view" title="Readable view" onClick={() => { setOverviewRequested(false); frame(); }}>Read</button>
          <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => { setOverviewRequested(false); void flow.zoomOut(); }}>−</button>
          <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => { setOverviewRequested(false); void flow.zoomIn(); }}>+</button>
        </div>
      </footer>
    </div>
  </div>;
}

export default memo(function LayeredCanvas(props: Props) {
  return <ReactFlowProvider><MapContents {...props} /></ReactFlowProvider>;
});
