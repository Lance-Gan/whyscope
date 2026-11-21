import { memo, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { ReactFlow, Background, Controls, applyNodeChanges, getViewportForBounds, useNodesInitialized, useReactFlow, type Node, type Edge, type NodeChange } from "@xyflow/react";
import { type buildEvidenceView } from "@whyscope/diagnostic-core";
import { describeEvidenceNode } from "./evidence-presentation.ts";
import "@xyflow/react/dist/style.css";

type View = ReturnType<typeof buildEvidenceView>;
interface Props { view: View; selectedKey: string | null; onSelect: (key: string) => void; highlightedKeys?: ReadonlySet<string> }
const labels = { "explicit-trace": "Explicit trace link", computed: "Computed association", "occurred-near-in-time": "Time correlation", suggested: "Suggested relationship" } as const;
const canvasLabels = { "explicit-trace": "Trace link", computed: "Computed", "occurred-near-in-time": "Time correlation", suggested: "Suggested" } as const;
const edgeColors = { "explicit-trace": "var(--verified)", computed: "var(--action)", "occurred-near-in-time": "var(--muted)", suggested: "var(--hypothesis)" } as const;

// Fit-all is an explicit overview. Normal entry/selection keeps the actual
// transformed record labels readable without removing any canonical nodes.
const readingZoom = 0.9;
function SelectionViewport({ selectedKey, edges, container, layoutKey }: { selectedKey: string | null; edges: View["edges"]; container: RefObject<HTMLDivElement | null>; layoutKey: string }) {
  const flow = useReactFlow();
  const initialized = useNodesInitialized();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const lastFrame = useRef("");
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const measure = () => {
      const width = element.clientWidth, height = element.clientHeight;
      // Retained hidden tabs report 0px. Remember their last real size, so an
      // unchanged tab return keeps pan/zoom; a resized return gets one reframe.
      if (width && height) setSize(previous => previous.width === width && previous.height === height ? previous : { width, height });
    };
    measure();
    const observer = new ResizeObserver(measure); observer.observe(element);
    return () => observer.disconnect();
  }, [container]);
  const selectedNodes = useCallback(() => {
    const relation = edges.find(edge => edge.key === selectedKey);
    const ids = relation ? [relation.from, relation.to] : selectedKey ? [selectedKey] : [];
    return ids.map(id => flow.getNode(id)).filter(node => node !== undefined);
  }, [edges, flow, selectedKey]);
  const frame = useCallback((selectionOnly = false) => {
    if (!container.current?.clientWidth || !container.current.clientHeight) return;
    const width = container.current.clientWidth, height = container.current.clientHeight;
    const all = flow.getNodes();
    const selected = selectedNodes();
    const candidates = selectionOnly && selected.length ? selected : all;
    if (!candidates.length) return;
    const fitted = getViewportForBounds(flow.getNodesBounds(candidates), width, height, 0.1, 1, 0.04);
    if (fitted.zoom >= readingZoom) { void flow.setViewport(fitted, { duration: 0 }); return; }
    const first = selected[0] ?? all[0]!;
    void flow.setViewport({ x: 24 - first.position.x * readingZoom, y: 28 - first.position.y * readingZoom, zoom: readingZoom }, { duration: 0 });
  }, [container, flow, selectedNodes]);
  useEffect(() => {
    if (!initialized || !size.width || !size.height) return;
    const signature = `${layoutKey}:${size.width}:${size.height}`;
    // Wait for the controlled node definitions/measurements to settle after a
    // breakpoint change. Manual node movement is deliberately not a layout key.
    const pending = requestAnimationFrame(() => {
      if (signature === lastFrame.current || !container.current?.clientWidth || !container.current.clientHeight) return;
      lastFrame.current = signature; frame();
    });
    return () => cancelAnimationFrame(pending);
  }, [container, initialized, layoutKey, size, frame]);
  useEffect(() => {
    if (!initialized || !selectedKey || !container.current?.clientWidth || !container.current.clientHeight) return;
    const selected = selectedNodes();
    if (!selected.length) return;
    const viewport = flow.getViewport(), width = container.current.clientWidth, height = container.current.clientHeight;
    const inside = selected.every(node => {
      const x = node.position.x * viewport.zoom + viewport.x, y = node.position.y * viewport.zoom + viewport.y;
      return x >= 12 && y >= 12 && x + (node.measured?.width ?? 232) * viewport.zoom <= width - 12
        && y + (node.measured?.height ?? 108) * viewport.zoom <= height - 12;
    });
    if (!inside || viewport.zoom < readingZoom) frame(true);
  }, [container, flow, initialized, selectedKey, selectedNodes, frame]);
  return <div className="graph-map-navigation"><button type="button" onClick={() => frame()}>Readable view</button></div>;
}

function Canvas({ view, selectedKey, onSelect, highlightedKeys }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(() => matchMedia("(max-width: 760px)").matches);
  useEffect(() => {
    const query = matchMedia("(max-width: 760px)");
    const update = () => setCompact(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  // A canvas position is display-only state. Dragging never parses or updates a case.
  const graphNodes = view.nodes;
  const endpoints = useMemo(() => new Set(view.edges.flatMap(edge => [edge.from, edge.to])), [view.edges]);
  const displayLabels = useMemo(() => new Map(graphNodes.map(node => {
    const declared = describeEvidenceNode(view, node).componentName;
    const signal = node.evidenceIds.length === 1 ? view.index.evidence.get(node.evidenceIds[0]!)?.telemetry?.signal : null;
    // Compact names come only from explicit declarations. Keep the full record
    // label in the accessible name, title and canonical source inspector.
    const label = declared && signal ? `${declared} · ${signal}` : declared && node.category === "text" ? declared : node.label.replace(/^Controlled demo event: /, "");
    return [node.key, label] as const;
  })), [view, graphNodes]);
  const definitions = useMemo<Node[]>(() => graphNodes.map((node, index) => ({
    id: node.key,
    position: graphNodes.length === 3
      ? [{ x: 0, y: 0 }, { x: compact ? 172 : 300, y: 0 }, { x: compact ? 86 : 150, y: compact ? 200 : 215 }][index]!
      : { x: (index % (graphNodes.length <= 6 ? 2 : 4)) * (compact ? 172 : 300), y: Math.floor(index / (graphNodes.length <= 6 ? 2 : 4)) * 215 },
    selected: node.key === selectedKey, className: highlightedKeys?.has(node.key) ? "evidence-highlighted" : "",
    data: { compact, label: <><span className="graph-node-kind"><span className="graph-record-index">{String(index + 1).padStart(2, "0")}</span>{node.label.startsWith("Controlled demo event: ") ? "Captured event" : node.category}</span><strong className="graph-node-label" title={node.label}>{displayLabels.get(node.key)}</strong>{!endpoints.has(node.key) && <span className="graph-unlinked">No visible link in this view</span>}<span className="graph-node-state">{node.epistemicState}<span aria-hidden="true">↗</span></span></> },
    ariaLabel: `${node.label}. ${node.epistemicState}. Select to inspect evidence.`,
    style: { width: compact ? 150 : 232, minHeight: 108, borderColor: node.key === selectedKey ? "var(--action)" : "var(--stroke)", background: node.key === selectedKey ? "var(--selection)" : "var(--paper)" },
    draggable: true, connectable: false, deletable: false,
  })), [graphNodes, selectedKey, compact, highlightedKeys, endpoints, displayLabels]);
  const [nodes, setNodes] = useState<Node[]>(definitions);
  useEffect(() => {
    setNodes(previous => {
      const existing = new Map(previous.map(node => [node.id, node]));
      return definitions.map(node => {
        const retained = existing.get(node.id);
        return retained && retained.data.compact === node.data.compact ? { ...retained, ...node, position: retained.position, measured: retained.measured } : node;
      });
    });
  }, [definitions]);
  const edges = useMemo<Edge[]>(() => view.edges.map(edge => ({
    id: edge.key, source: edge.from, target: edge.to, label: canvasLabels[edge.kind],
    selected: edge.key === selectedKey, className: `relation-${edge.kind}${highlightedKeys?.has(edge.key) ? " evidence-highlighted" : ""}`,
    ariaLabel: `${labels[edge.kind]}. ${edge.epistemicState}. Select to inspect source evidence.`,
    style: { stroke: edgeColors[edge.kind], strokeWidth: edge.key === selectedKey ? 3 : 1.7, strokeDasharray: edge.kind === "suggested" ? "8 5" : edge.kind === "occurred-near-in-time" ? "2 5" : undefined },
    labelStyle: { fill: "var(--ink)", fontSize: 12 }, labelBgStyle: { fill: "var(--canvas)", fillOpacity: 0.95 },
    focusable: true, deletable: false, reconnectable: false,
  })), [view.edges, selectedKey, highlightedKeys]);
  const changeNodes = useCallback((changes: NodeChange[]) => {
    setNodes(previous => applyNodeChanges(changes, previous));
    for (const change of changes) if (change.type === "select" && change.selected) onSelect(change.id);
    // Keep library-provided dimensions as well as positions, so dragging does
    // not replace initialized, measured nodes with unmeasured definitions.
  }, [onSelect]);
  return <div ref={container} className="evidence-graph" role="group" aria-label="Evidence graph" data-graph-nodes={nodes.length} data-graph-edges={edges.length}>
    <ReactFlow nodes={nodes} edges={edges} onNodesChange={changeNodes}
      onEdgesChange={changes => { for (const change of changes) if (change.type === "select" && change.selected) onSelect(change.id); }}
      onNodeClick={(_event, node) => onSelect(node.id)} onEdgeClick={(_event, edge) => onSelect(edge.id)}
      nodesConnectable={false} edgesReconnectable={false} deleteKeyCode={null} multiSelectionKeyCode={null}
      nodesFocusable edgesFocusable elementsSelectable nodesDraggable defaultViewport={{ x: 24, y: 28, zoom: readingZoom }} minZoom={0.1} maxZoom={2}
      zoomOnDoubleClick={false} onlyRenderVisibleElements={false}
      ariaLabelConfig={{
        "controls.zoomIn.ariaLabel": "Zoom in", "controls.zoomOut.ariaLabel": "Zoom out", "controls.fitView.ariaLabel": "Fit view",
        "node.a11yDescription.default": "Press Enter or Space to inspect this evidence. Arrow keys move its display position only. Evidence cannot be deleted here.",
        "node.a11yDescription.keyboardDisabled": "Press Enter or Space to inspect this evidence. Use the record list for an alternative view.",
        "edge.a11yDescription.default": "Press Enter or Space to inspect the relationship and its supporting evidence. Relationships cannot be edited or deleted here.",
      }}>
      <SelectionViewport selectedKey={selectedKey} edges={view.edges} container={container} layoutKey={`${compact}:${graphNodes.map(node => node.key).join("|")}`} />
      <Background color="var(--line)" gap={24} /><Controls position="bottom-right" showInteractive={false} />
    </ReactFlow>
  </div>;
}

export default memo(Canvas);
