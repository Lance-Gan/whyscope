import { memo, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { ReactFlow, Background, Controls, ControlButton, ViewportPortal, applyNodeChanges, useNodesInitialized, useReactFlow, type Node, type Edge, type NodeChange } from "@xyflow/react";
import type { buildEvidenceView } from "@whyscope/diagnostic-core";
import { layoutCapturedServices, type ServicePlane } from "./layered-layout.ts";
import "@xyflow/react/dist/style.css";
import "./LayeredCanvas.css";

type View = ReturnType<typeof buildEvidenceView>;
interface Props { view: View; selectedKey: string | null; onSelect: (key: string) => void }
const labels = { "explicit-trace": "Explicit trace link", computed: "Computed association", "occurred-near-in-time": "Time correlation", suggested: "Suggested relationship" } as const;
const canvasLabels = { "explicit-trace": "Trace link", computed: "Computed", "occurred-near-in-time": "Time correlation", suggested: "Suggested" } as const;
const edgeColors = { "explicit-trace": "var(--verified)", computed: "var(--action)", "occurred-near-in-time": "var(--muted)", suggested: "var(--hypothesis)" } as const;

function PlaneViewport({ planes }: { planes: ServicePlane[] }) {
  const flow = useReactFlow();
  const initialized = useNodesInitialized();
  const bounds = useMemo(() => {
    if (planes.length === 0) return null;
    const x = Math.min(...planes.map(plane => plane.x));
    const y = Math.min(...planes.map(plane => plane.y));
    return { x, y,
      width: Math.max(...planes.map(plane => plane.x + plane.width + 24)) - x,
      height: Math.max(...planes.map(plane => plane.y + plane.height + 18)) - y };
  }, [planes]);
  const fit = useCallback(() => {
    // Decorative bounds participate only in the camera framing. They are not
    // fake graph nodes and never enter counts, selection or evidence lookup.
    if (bounds) void flow.fitBounds(bounds, { padding: 0.06, duration: 0 });
  }, [bounds, flow]);
  useEffect(() => { if (initialized) fit(); }, [initialized, fit]);
  return <Controls position="bottom-right" showInteractive={false} showFitView={false}>
    <ControlButton onClick={fit} title="Fit view" aria-label="Fit view">
      <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M2 7V2h5v2H4v3H2zm11-5h5v5h-2V4h-3V2zM2 13h2v3h3v2H2v-5zm14 0h2v5h-5v-2h3v-3z" /></svg>
    </ControlButton>
  </Controls>;
}

function SelectionViewport({ selectedKey, edges, container }: { selectedKey: string | null; edges: View["edges"]; container: RefObject<HTMLDivElement | null> }) {
  const flow = useReactFlow();
  const initialized = useNodesInitialized();
  useEffect(() => {
    if (!initialized || !selectedKey || !container.current) return;
    const relation = edges.find(edge => edge.key === selectedKey);
    const ids = relation ? [relation.from, relation.to] : [selectedKey];
    const selectedNodes = ids.map(id => flow.getNode(id)).filter(node => node !== undefined);
    if (selectedNodes.length === 0) return;
    const viewport = flow.getViewport();
    const width = container.current.clientWidth;
    const height = container.current.clientHeight;
    const inside = selectedNodes.every(node => {
      const x = (node.position.x + (node.measured?.width ?? 220) / 2) * viewport.zoom + viewport.x;
      const y = (node.position.y + (node.measured?.height ?? 90) / 2) * viewport.zoom + viewport.y;
      return x >= 30 && x <= width - 30 && y >= 30 && y <= height - 30;
    });
    if (!inside) void flow.fitView({ nodes: selectedNodes, padding: 0.5, minZoom: 0.1, maxZoom: 1, duration: 0 });
  }, [flow, initialized, selectedKey, edges, container]);
  return null;
}

/** Development-only T16 presentation. Canonical graph/state stays in the parent. */
function LayeredCanvas({ view, selectedKey, onSelect }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(() => matchMedia("(max-width: 760px)").matches);
  useEffect(() => {
    const query = matchMedia("(max-width: 760px)");
    const update = () => setCompact(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const layout = useMemo(() => layoutCapturedServices(view, compact), [view, compact]);
  const graphNodes = useMemo(() => view.nodes.filter(node => layout.positions.has(node.key)), [view, layout]);
  const definitions = useMemo<Node[]>(() => graphNodes.map((node, index) => ({
    id: node.key, position: layout.positions.get(node.key)!, selected: node.key === selectedKey,
    data: { label: <><span className="graph-node-kind"><span className="graph-record-index">{String(index + 1).padStart(2, "0")}</span>{node.label.startsWith("Controlled demo event: ") ? "Captured event" : node.category}</span><strong className="graph-node-label">{node.label.replace(/^Controlled demo event: /, "")}</strong><span className="graph-node-state">{node.epistemicState}<span aria-hidden="true">↗</span></span></> },
    ariaLabel: `${node.label}. ${node.epistemicState}. Select to inspect evidence.`,
    style: { width: compact ? 150 : 232, minHeight: 108, borderColor: node.key === selectedKey ? "var(--action)" : "var(--stroke)", background: node.key === selectedKey ? "var(--selection)" : "var(--paper)" },
    draggable: false, connectable: false, deletable: false,
  })), [graphNodes, layout, selectedKey, compact]);
  const [nodes, setNodes] = useState<Node[]>(definitions);
  useEffect(() => {
    setNodes(previous => {
      const existing = new Map(previous.map(node => [node.id, node]));
      return definitions.map(node => ({ ...node, measured: existing.get(node.id)?.measured }));
    });
  }, [definitions]);
  const edges = useMemo<Edge[]>(() => view.edges.map(edge => ({
    id: edge.key, source: edge.from, target: edge.to, label: canvasLabels[edge.kind],
    selected: edge.key === selectedKey, className: `relation-${edge.kind}`,
    ariaLabel: `${labels[edge.kind]}. ${edge.epistemicState}. Select to inspect source evidence.`,
    style: { stroke: edgeColors[edge.kind], strokeWidth: edge.key === selectedKey ? 3 : 1.7, strokeDasharray: edge.kind === "suggested" ? "8 5" : edge.kind === "occurred-near-in-time" ? "2 5" : undefined },
    labelStyle: { fill: "var(--ink)", fontSize: 12 }, labelBgStyle: { fill: "var(--canvas)", fillOpacity: 0.95 },
    focusable: true, deletable: false, reconnectable: false,
  })), [view.edges, selectedKey]);
  const changeNodes = useCallback((changes: NodeChange[]) => {
    setNodes(previous => applyNodeChanges(changes.filter(change => change.type !== "position"), previous));
    for (const change of changes) if (change.type === "select" && change.selected) onSelect(change.id);
  }, [onSelect]);

  return <>
    <p className="t16-layer-note">Planes group recorded service names alphabetically. Depth is decorative; it does not establish architecture, time or cause.</p>
    <div ref={container} className="evidence-graph t16-layered-graph" role="group" aria-label="Layered evidence graph" data-graph-nodes={nodes.length} data-graph-edges={edges.length} data-layout="layered">
      <ReactFlow nodes={nodes} edges={edges} onNodesChange={changeNodes}
        onEdgesChange={changes => { for (const change of changes) if (change.type === "select" && change.selected) onSelect(change.id); }}
        onNodeClick={(_event, node) => onSelect(node.id)} onEdgeClick={(_event, edge) => onSelect(edge.id)}
        nodesConnectable={false} edgesReconnectable={false} deleteKeyCode={null} multiSelectionKeyCode={null}
        nodesFocusable edgesFocusable elementsSelectable nodesDraggable={false} minZoom={0.1} maxZoom={2}
        zoomOnDoubleClick={false} onlyRenderVisibleElements={false}
        ariaLabelConfig={{
          "controls.zoomIn.ariaLabel": "Zoom in", "controls.zoomOut.ariaLabel": "Zoom out", "controls.fitView.ariaLabel": "Fit view",
          "node.a11yDescription.default": "Press Enter or Space to inspect this evidence. Service group positions are fixed. Evidence cannot be deleted here.",
          "node.a11yDescription.keyboardDisabled": "Press Enter or Space to inspect this evidence. Use the record list for an alternative view.",
          "edge.a11yDescription.default": "Press Enter or Space to inspect the relationship and its supporting evidence. Relationships cannot be edited or deleted here.",
        }}>
        <SelectionViewport selectedKey={selectedKey} edges={view.edges} container={container} />
        <ViewportPortal><div className="t16-service-planes" aria-hidden="true">
          {layout.planes.map(plane => <div key={plane.key} className="t16-service-plane" data-service-assignment={plane.assignment}
            style={{ left: plane.x, top: plane.y, width: plane.width, height: plane.height }}>
            <svg width={plane.width + 24} height={plane.height + 18} focusable="false">
              <path className="t16-plane-depth" d={`M 0 ${plane.height} L ${plane.width} ${plane.height} L ${plane.width + 20} ${plane.height - 14} L ${plane.width + 20} 0 L ${plane.width} 14 L ${plane.width} ${plane.height + 14} L 0 ${plane.height + 14} Z`} />
              <path className="t16-plane-face" d={`M 0 14 L 20 0 L ${plane.width + 20} 0 L ${plane.width} 14 L ${plane.width} ${plane.height} L 0 ${plane.height} Z`} />
            </svg>
            <span className="t16-plane-title">{plane.label}</span>
          </div>)}
        </div></ViewportPortal>
        <Background color="var(--line)" gap={24} /><PlaneViewport planes={layout.planes} />
      </ReactFlow>
    </div>
  </>;
}

export default memo(LayeredCanvas);
