import { memo, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Background, ControlButton, Controls, Handle, Position, ReactFlow, ViewportPortal, applyNodeChanges, getViewportForBounds,
  useNodesInitialized, useReactFlow, type Edge, type Node, type NodeChange, type NodeProps } from "@xyflow/react";
import type { buildEvidenceView } from "@whyscope/diagnostic-core";
import { describeEvidenceLayers, describeEvidenceNode, type EvidenceLayer, type EvidenceNodePresentation } from "./evidence-presentation.ts";
import "@xyflow/react/dist/style.css";
import "./LayeredCanvas.css";

type View = ReturnType<typeof buildEvidenceView>;
interface Props { view: View; selectedKey: string | null; onSelect: (key: string) => void; highlightedKeys?: ReadonlySet<string> }
interface Plane { key: EvidenceLayer; label: string; count: number; x: number; y: number; width: number; height: number }
type RecordData = { label: string; category: string; state: string; description: EvidenceNodePresentation; disconnected: boolean };
type RecordNode = Node<RecordData, "layeredRecord">;
const relationLabels = { "explicit-trace": "Explicit trace link", computed: "Computed association", "occurred-near-in-time": "Time correlation", suggested: "Suggested relationship" } as const;
const canvasLabels = { "explicit-trace": "Trace link", computed: "Computed", "occurred-near-in-time": "Time correlation", suggested: "Suggested" } as const;
const edgeColors = { "explicit-trace": "var(--verified)", computed: "var(--action)", "occurred-near-in-time": "var(--muted)", suggested: "var(--hypothesis)" } as const;

function ComponentShape({ kind }: { kind: EvidenceNodePresentation["componentKind"] }) {
  return <svg className="layered-component-shape" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
    {kind === "database" ? <><ellipse cx="20" cy="10" rx="13" ry="6" /><path d="M7 10v19c0 8 26 8 26 0V10M7 19c0 8 26 8 26 0" /><ellipse cx="20" cy="10" rx="13" ry="6" /></>
      : kind === "browser" ? <><path d="M4 8h32v25H4z" /><path d="M4 15h32M9 11h1m4 0h1m4 0h1M11 22l-3 3 3 3m18-6 3 3-3 3" /></>
        : kind === "endpoint" ? <><path d="m20 3 15 8v18l-15 8-15-8V11zM5 11l15 9 15-9M20 20v17" /><path d="m12 14 8-5 8 5" /></>
          : kind === "service" ? <><path d="m20 3 15 8v18l-15 8-15-8V11zM5 11l15 9 15-9M20 20v17" /><path d="m11 25 4 2m10 0 4-2" /></>
            : kind === "queue" ? <><path d="m4 11 11-6 21 11-11 6zM4 11v18l21 9 11-6V16M25 22v16" /><path d="m10 21 9 4m-9 2 9 4" /></>
              : kind === "host" ? <><path d="m7 7 24-3 4 4v27l-24 3-4-4zM7 7l4 4 24-3M11 11v27M15 17l15-2M15 24l15-2M15 31l15-2" /></>
                : <><path d="M9 5h17l6 6v24H9zM26 5v7h6M14 19h13M14 25h13M14 30h8" /></>}
  </svg>;
}

const LayeredRecord = memo(function LayeredRecord({ data }: NodeProps<RecordNode>) {
  const { description } = data;
  return <article className="layered-record" data-layer={description.layer} data-record-error={description.error}>
    <Handle type="target" position={Position.Left} isConnectable={false} />
    <div className="layered-record-heading"><ComponentShape kind={description.componentKind} /><div>
      <span className="layered-record-category">{description.componentName ? description.componentKind : data.category}</span>
      <strong className="graph-node-label" title={description.componentName ?? data.label}>{description.componentName ?? data.label}</strong>
    </div></div>
    {description.componentName && <p className="layered-record-caption" title={data.label}>{data.label}</p>}
    {!description.componentName && description.serviceNames.length > 0 && <p className="layered-record-caption">Service: {description.serviceNames.join(", ")}</p>}
    <div className="layered-record-status"><span className={`layered-provenance provenance-${data.state}`}>{data.state}</span>
      {description.error && <span className="layered-error" title={description.errorBasis.join("; ")}>● Error signal</span>}</div>
    {data.disconnected && <span className="layered-unlinked">No visible link in this view</span>}
    <Handle type="source" position={Position.Right} isConnectable={false} />
  </article>;
});
const nodeTypes = { layeredRecord: LayeredRecord };

function layoutEvidence(view: View, compact: boolean) {
  const groups = describeEvidenceLayers(view);
  const planes: Plane[] = [];
  const positions = new Map<string, { x: number; y: number }>();
  const nodeWidth = compact ? 232 : 224;
  let nextY = 0;
  const groupsPerRow = compact ? 1 : 2;
  for (let index = 0; index < groups.length; index += groupsPerRow) {
    let nextX = compact ? 0 : (index / 2 % 2) * 24;
    let bottom = nextY;
    groups.slice(index, index + groupsPerRow).forEach((group, offset) => {
      const columns = compact ? 1 : Math.min(2, group.nodeKeys.length);
      const width = columns * (nodeWidth + 24) + 24;
      const height = Math.ceil(group.nodeKeys.length / columns) * 202 + 64;
      const x = nextX;
      const y = nextY + (compact ? 0 : offset * 24);
      group.nodeKeys.forEach((key, memberIndex) => positions.set(key, {
        x: x + 24 + memberIndex % columns * (nodeWidth + 24), y: y + 64 + Math.floor(memberIndex / columns) * 202,
      }));
      planes.push({ key: group.key, label: group.label, count: group.nodeKeys.length, x, y, width, height });
      nextX += width + 44;
      bottom = Math.max(bottom, y + height);
    });
    nextY = bottom + 44;
  }
  return { positions, planes, nodeWidth };
}

function ViewportNavigation({ planes, selectedKey, view, container }: { planes: Plane[]; selectedKey: string | null; view: View; container: RefObject<HTMLDivElement | null> }) {
  const flow = useReactFlow();
  const initialized = useNodesInitialized();
  const lastLayout = useRef("");
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const measure = () => {
      const width = element.clientWidth, height = element.clientHeight;
      if (width && height) setSize(previous => previous.width === width && previous.height === height ? previous : { width, height });
    };
    measure();
    const observer = new ResizeObserver(measure); observer.observe(element);
    return () => observer.disconnect();
  }, [container]);
  const latestSelected = useRef(selectedKey);
  latestSelected.current = selectedKey;
  const bounds = useMemo(() => {
    if (!planes.length) return null;
    const x = Math.min(...planes.map(plane => plane.x)), y = Math.min(...planes.map(plane => plane.y));
    return { x, y, width: Math.max(...planes.map(plane => plane.x + plane.width + 28)) - x,
      height: Math.max(...planes.map(plane => plane.y + plane.height + 18)) - y };
  }, [planes]);
  const layoutSignature = planes.map(plane => `${plane.key}:${plane.x}:${plane.y}:${plane.width}:${plane.height}`).join("|");
  const frame = useCallback((overview = false) => {
    if (!bounds || !container.current) return;
    const width = container.current.clientWidth, height = container.current.clientHeight;
    if (width === 0 || height === 0) return;
    const fitted = getViewportForBounds(bounds, width, height, 0.1, 1, 0.04);
    if (overview || fitted.zoom >= 0.85) { void flow.setViewport(fitted, { duration: 0 }); return; }
    const edge = view.edges.find(item => item.key === latestSelected.current);
    const node = view.nodes.find(item => item.key === (edge?.from ?? latestSelected.current));
    const plane = node ? planes.find(item => item.key === describeEvidenceNode(view, node).layer) : planes[0];
    const focusedNode = node ? flow.getNode(node.key) : undefined;
    if (focusedNode) void flow.setViewport({ x: 28 - focusedNode.position.x * 0.9, y: 72 - focusedNode.position.y * 0.9, zoom: 0.9 }, { duration: 0 });
    else if (plane) void flow.setViewport({ x: 22 - plane.x * 0.9, y: 28 - plane.y * 0.9, zoom: 0.9 }, { duration: 0 });
  }, [bounds, container, flow, planes, view]);
  useEffect(() => {
    if (!initialized || !size.width || !size.height) return;
    const signature = `${layoutSignature}:${size.width}:${size.height}`;
    const pending = requestAnimationFrame(() => {
      if (lastLayout.current === signature || !container.current?.clientWidth || !container.current.clientHeight) return;
      lastLayout.current = signature; frame();
    });
    return () => cancelAnimationFrame(pending);
  }, [initialized, layoutSignature, frame, container, size]);
  useEffect(() => {
    if (!initialized || !selectedKey || !container.current) return;
    const edge = view.edges.find(item => item.key === selectedKey);
    const selectedNodes = (edge ? [edge.from, edge.to] : [selectedKey]).map(key => flow.getNode(key)).filter(item => item !== undefined);
    const viewport = flow.getViewport(), width = container.current.clientWidth, height = container.current.clientHeight;
    // Hidden Advanced tabs retain their last readable viewport.
    if (width === 0 || height === 0) return;
    const first = selectedNodes[0];
    if (!first) return;
    const inside = selectedNodes.every(node => {
      const left = node.position.x * viewport.zoom + viewport.x, top = node.position.y * viewport.zoom + viewport.y;
      return left >= 12 && top >= 12 && left + (node.measured?.width ?? 224) * viewport.zoom <= width - 12
        && top + (node.measured?.height ?? 178) * viewport.zoom <= height - 12;
    });
    if (!inside) {
      const zoom = Math.max(0.85, Math.min(1, viewport.zoom));
      void flow.setViewport({ x: 28 - first.position.x * zoom, y: 72 - first.position.y * zoom, zoom }, { duration: 0 });
    }
  }, [container, flow, initialized, selectedKey, view]);
  return <>
    <div className="layered-map-navigation"><button type="button" onClick={() => frame()}>Readable view</button><button type="button" onClick={() => frame(true)}>Overview</button></div>
    <Controls position="bottom-right" showInteractive={false} showFitView={false}>
      <ControlButton onClick={() => frame()} title="Fit view" aria-label="Fit view"><svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M2 7V2h5v2H4v3H2zm11-5h5v5h-2V4h-3V2zM2 13h2v3h3v2H2v-5zm14 0h2v5h-5v-2h3v-3z" /></svg></ControlButton>
    </Controls>
  </>;
}

function LayeredCanvas({ view, selectedKey, onSelect, highlightedKeys }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(() => matchMedia("(max-width: 760px)").matches);
  useEffect(() => {
    const query = matchMedia("(max-width: 760px)"), update = () => setCompact(query.matches);
    query.addEventListener("change", update); return () => query.removeEventListener("change", update);
  }, []);
  const layout = useMemo(() => layoutEvidence(view, compact), [view, compact]);
  const endpoints = useMemo(() => new Set(view.edges.flatMap(edge => [edge.from, edge.to])), [view.edges]);
  // Metadata, geometry and node contents do not change when selection moves.
  // Stable data references let the memoized record renderer skip untouched SVGs.
  const baseNodes = useMemo<RecordNode[]>(() => view.nodes.map(node => ({
    id: node.key, type: "layeredRecord", position: layout.positions.get(node.key)!, selected: false,
    data: { label: node.label, category: node.category, state: node.epistemicState, description: describeEvidenceNode(view, node), disconnected: !endpoints.has(node.key) },
    ariaLabel: `${node.label}. ${node.epistemicState}. Select to inspect evidence.`,
    style: { width: layout.nodeWidth }, draggable: false, connectable: false, deletable: false,
  })), [view, layout, endpoints]);
  const definitions = useMemo(() => baseNodes.map(node => {
    const selected = selectedKey === node.id;
    const className = highlightedKeys?.has(node.id) ? "evidence-highlighted" : undefined;
    return selected || className ? { ...node, selected, className } : node;
  }), [baseNodes, selectedKey, highlightedKeys]);
  const [nodes, setNodes] = useState<RecordNode[]>(definitions);
  useEffect(() => {
    setNodes(previous => {
      const existing = new Map(previous.map(node => [node.id, node]));
      const next = definitions.map(node => {
        const retained = existing.get(node.id);
        if (retained && retained.data === node.data && retained.position === node.position && retained.style === node.style
          && retained.selected === node.selected && retained.className === node.className) return retained;
        return retained ? { ...node, measured: retained.measured } : node;
      });
      return next.length === previous.length && next.every((node, index) => node === previous[index]) ? previous : next;
    });
  }, [definitions]);
  const baseEdges = useMemo<Edge[]>(() => view.edges.map(edge => ({
    id: edge.key, source: edge.from, target: edge.to, label: canvasLabels[edge.kind], selected: false,
    className: `relation-${edge.kind}`,
    ariaLabel: `${relationLabels[edge.kind]}. ${edge.epistemicState}. Select to inspect source evidence.`,
    style: { stroke: edgeColors[edge.kind], strokeWidth: 1.8,
      strokeDasharray: edge.kind === "suggested" ? "8 5" : edge.kind === "occurred-near-in-time" ? "2 5" : undefined },
    labelStyle: { fill: "var(--ink)", fontSize: 12 }, labelBgStyle: { fill: "var(--paper)", fillOpacity: 0.96 },
    focusable: true, deletable: false, reconnectable: false,
  })), [view.edges]);
  const edges = useMemo(() => baseEdges.map(edge => {
    const selected = selectedKey === edge.id;
    const highlighted = highlightedKeys?.has(edge.id);
    return selected || highlighted ? { ...edge, selected, className: `${edge.className}${highlighted ? " evidence-highlighted" : ""}`,
      style: { ...edge.style, strokeWidth: 3 } } : edge;
  }), [baseEdges, selectedKey, highlightedKeys]);
  const changeNodes = useCallback((changes: NodeChange<RecordNode>[]) => {
    setNodes(previous => applyNodeChanges(changes.filter(change => change.type !== "position"), previous));
    for (const change of changes) if (change.type === "select" && change.selected) onSelect(change.id);
  }, [onSelect]);
  return <div className="layered-canvas-shell">
    <p className="layered-canvas-explanation">Declared layers · recorded associations. Depth does not prove cause. Pan or choose a layer to explore.</p>
    <div ref={container} className="evidence-graph layered-evidence-graph" role="group" aria-label="Layered evidence graph" data-graph-nodes={nodes.length} data-graph-edges={edges.length} data-layout="layered">
      <ReactFlow<RecordNode> nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={changeNodes}
        onNodeClick={(_event, node) => onSelect(node.id)} onEdgeClick={(_event, edge) => onSelect(edge.id)}
        onEdgesChange={changes => { for (const change of changes) if (change.type === "select" && change.selected) onSelect(change.id); }}
        nodesDraggable={false} nodesConnectable={false} edgesReconnectable={false} deleteKeyCode={null} multiSelectionKeyCode={null}
        nodesFocusable edgesFocusable elementsSelectable minZoom={0.1} maxZoom={2} zoomOnDoubleClick={false} onlyRenderVisibleElements={false}
        ariaLabelConfig={{
          "controls.zoomIn.ariaLabel": "Zoom in", "controls.zoomOut.ariaLabel": "Zoom out",
          "node.a11yDescription.default": "Press Enter or Space to inspect this evidence. Layer positions are display only; use the layer filter or evidence list to navigate.",
          "node.a11yDescription.keyboardDisabled": "Press Enter or Space to inspect this evidence. Use the evidence list for an alternative view.",
          "edge.a11yDescription.default": "Press Enter or Space to inspect this relationship and its supporting evidence. Associations do not prove causality.",
        }}>
        <ViewportPortal><div className="layered-planes" aria-hidden="true">{layout.planes.map(plane => <div key={plane.key} className="layered-plane" data-layer={plane.key}
          style={{ left: plane.x, top: plane.y, width: plane.width, height: plane.height }}>
          <svg width={plane.width + 28} height={plane.height + 18} focusable="false">
            <path className="layered-plane-side" d={`M0 ${plane.height}h${plane.width}l24-16V0l-24 18v${plane.height}H0z`} />
            <path className="layered-plane-face" d={`M0 18 24 0H${plane.width + 24}l-24 18v${plane.height - 18}H0z`} />
          </svg>
          <div className="layered-plane-heading"><strong>{plane.label}</strong><span>{plane.count} {plane.count === 1 ? "record" : "records"} · {plane.key === "unassigned" ? "role not supplied" : plane.key === "mixed" ? "conflicting or incomplete declarations" : "declared role"}</span></div>
        </div>)}</div></ViewportPortal>
        <Background color="var(--line)" gap={28} /><ViewportNavigation planes={layout.planes} selectedKey={selectedKey} view={view} container={container} />
      </ReactFlow>
    </div>
  </div>;
}

export default memo(LayeredCanvas);
