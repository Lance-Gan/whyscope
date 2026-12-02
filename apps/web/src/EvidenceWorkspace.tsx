import { Component, Suspense, lazy, useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode, type RefObject, type Dispatch, type SetStateAction } from "react";
import {
  buildEvidenceView, filterEvidenceView, getEvidenceSelection,
  type DiagnosticCase, type Evidence,
} from "@whyscope/diagnostic-core";

import { describeEvidenceNode, describeEvidenceLayers, evidenceOwner, exploreEvidence, labelEvidenceOwners, projectEvidence, EVIDENCE_LAYER_LABELS, type EvidenceLayer } from "./evidence-presentation.ts";
import { initialEvidencePresentation, type EvidencePresentationState } from "./evidence-state.ts";
import "./EvidenceWorkspace.css";

const EvidenceCanvas = lazy(() => import("./EvidenceCanvas.tsx"));
// The optional recorder remains development-only; both renderers are available to guests.
const t16Enabled = import.meta.env.DEV && import.meta.env.VITE_WHY_SCOPE_T16 === "1";
const LayeredCanvas = lazy(() => import("./LayeredCanvas.tsx"));
const StudyPanel = t16Enabled ? lazy(() => import("./experiments/t16/StudyPanel.tsx").then(module => ({ default: module.StudyPanel }))) : null;
type View = ReturnType<typeof buildEvidenceView>;
type Selection = NonNullable<ReturnType<typeof getEvidenceSelection>>;
const relationLabels = {
  "explicit-trace": "Explicit trace link",
  computed: "Computed association",
  "occurred-near-in-time": "Time correlation",
  suggested: "Suggested relationship",
} as const;

function visibleSelection(view: View, key: string): boolean {
  return view.nodes.some(node => node.key === key) || view.edges.some(edge => edge.key === key);
}

class CanvasBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override render() { return this.state.failed ? <><p role="status">The graph could not be displayed. All records remain available in the list.</p>{this.props.fallback}</> : this.props.children; }
}

function utcBound(value: string): string | undefined {
  if (!value) return undefined;
  const date = new Date(`${value}Z`);
  if (!Number.isFinite(date.getTime())) throw new Error("Use a valid UTC date and time.");
  return date.toISOString();
}

function RawSource({ evidence, selected, first }: { evidence: Evidence; selected: Selection; first: boolean }) {
  return <details className="raw-source" data-tour="source-capture" data-evidence-id={evidence.id} open={first}>
    <summary aria-label={`Open source evidence ${evidence.id}`}>Raw capture <span className="record-kind">{evidence.kind}</span></summary>
    <pre tabIndex={0} aria-label={`Raw evidence ${evidence.id}`}>{evidence.content}</pre>
    <details className="raw-metadata"><summary>Capture metadata</summary>
    <dl className="technical-facts"><dt>Evidence kind</dt><dd>{evidence.kind}</dd><dt>Provenance</dt><dd>{evidence.epistemicState}</dd>
      <dt>Event time (UTC)</dt><dd>{evidence.occurredAt ?? "Unknown — not supplied"}</dd>
      <dt>Collected at (UTC)</dt><dd>{evidence.collectedAt}</dd>
      <dt>Source</dt><dd>{evidence.sourceIds.map(id => selected.sources.find(source => source.id === id)?.label ?? id).join(", ") || "No named source"}</dd>
      <dt>Scope</dt><dd>{evidence.scope}</dd>{evidence.component && <><dt>Declared layer</dt><dd>{EVIDENCE_LAYER_LABELS[evidence.component.layer]}</dd><dt>Declared component</dt><dd>{evidence.component.name} · {evidence.component.kind}</dd></>}<dt>Quality</dt><dd>{evidence.qualityFlags.join(", ") || "No quality flags supplied"}</dd>
    </dl></details>
  </details>;
}

function NeighborLinks({ view, selectedKey, select }: { view: View; selectedKey: string; select: (key: string) => void }) {
  const nodes = useMemo(() => new Map(view.nodes.map(node => [node.key, node])), [view.nodes]);
  const edges = view.edges.filter(edge => edge.from === selectedKey || edge.to === selectedKey);
  return <details className="record-neighbors"><summary>Incoming and outgoing links <span>{edges.length}</span></summary>
    {edges.length ? (["from", "to"] as const).map(end => {
      const links = edges.filter(edge => edge[end] === selectedKey);
      return links.length > 0 && <div key={end}><h5>{end === "from" ? "From this record" : "Into this record"}</h5><ul>{links.map(edge => {
        const target = nodes.get(end === "from" ? edge.to : edge.from)!;
        return <li key={edge.key}><button type="button" onClick={() => select(target.key)}>{target.label}</button>
          <button type="button" onClick={() => select(edge.key)} aria-label={"Inspect " + relationLabels[edge.kind] + " with " + target.label}>{relationLabels[edge.kind]} · {edge.epistemicState}</button></li>;
      })}</ul></div>;
    }) : <p>No supported link reaches this record within the current filters.</p>}
    <p>Direction follows the recorded relationship. Effects outside the capture are unknown.</p>
  </details>;
}

function EvidenceDetail({ selected, headingRef, compact, onStartCheck, neighbors }: { selected: Selection | null; headingRef: RefObject<HTMLHeadingElement | null>; compact: boolean; onStartCheck?: () => void; neighbors: ReactNode }) {
  return <section className="evidence-detail" aria-label="Evidence detail" data-selection-key={selected?.key ?? ""}>
    <h3 ref={headingRef} tabIndex={-1}>Evidence inspector</h3>
    {onStartCheck && <button className="source-next-check" type="button" onClick={onStartCheck}>Check this capture in Guided</button>}
    {!selected ? <p className="selection-placeholder">Select an event, record or relationship to inspect its evidence and source.</p> : <>
      <header className="section-heading"><h4>{selected.label}</h4><span className={`badge ${selected.epistemicState}`}>{selected.epistemicState}</span></header>
      <p>{selected.description}</p>
      <p className="inspector-event-time"><span>Event time · UTC</span><strong>{selected.occurredAt ?? "Unknown — not supplied"}</strong></p>
      {neighbors}
      <h4>Supporting raw evidence</h4>
      {selected.evidence.length === 0 ? <p>No supporting raw evidence is attached to this record.</p> : selected.evidence.map((evidence, index) => <RawSource key={`${selected.key}:${evidence.id}`} evidence={evidence} selected={selected} first={!compact && index === 0} />)}
      <details className="inspector-metadata"><summary>Record details</summary>
      <dl className="technical-facts"><dt>Record</dt><dd>{selected.ref.kind}: {selected.ref.id}</dd><dt>Event time (UTC)</dt><dd>{selected.occurredAt ?? "Unknown — not supplied"}</dd>
        {selected.relation && <><dt>Relationship type</dt><dd>{relationLabels[selected.relation.kind]}</dd><dt>Rationale</dt><dd>{selected.relation.rationale}</dd><dt>Trace ID</dt><dd>{selected.relation.traceId ?? "None supplied; no trace inferred"}</dd></>}
      </dl></details>
      {selected.relation && <p className="field-hint">This relationship records the stated association. Its direction and position do not establish causality.</p>}
      <div className="evidence-source-list"><h4>Named sources</h4>{selected.sources.length === 0 ? <p>No named source is available.</p> : selected.sources.map(source => <details key={source.id}>
        <summary>{source.label}</summary><dl className="technical-facts"><dt>Source ID</dt><dd>{source.id}</dd><dt>Provenance</dt><dd>{source.epistemicState}</dd><dt>Origin</dt><dd>{source.origin}</dd><dt>Scope</dt><dd>{source.scope}</dd><dt>Consent</dt><dd>{source.consent}</dd><dt>Capabilities</dt><dd>{source.capabilities.join(", ") || "None"}</dd><dt>Revoked</dt><dd>{source.revokedAt ?? "No"}</dd></dl>
      </details>)}</div>
    </>}
  </section>;
}

function RecordList({ view, selection, select }: { view: View; selection: string | null; select: (key: string) => void }) {
  return <section className="evidence-list" aria-label="Evidence list"><h4>Evidence records</h4>
    {view.nodes.length === 0 ? <p>No records match this event-time filter.</p> : <ul>{view.nodes.map(node => <li key={node.key} className="evidence-list-item">
      <button type="button" aria-label={`Select evidence: ${node.label}`} aria-pressed={selection === node.key} data-record-key={node.key} onClick={() => select(node.key)}>
        <strong>{node.label}</strong><span>{node.category} · {node.epistemicState}</span><small>{node.occurredAt ?? "Event time unknown"}</small>
      </button>
    </li>)}</ul>}
  </section>;
}

interface WorkspaceProps {
  value: DiagnosticCase; compact?: boolean; onReady?: () => void; onStartCheck?: () => void;
  presentation?: EvidencePresentationState;
  onPresentationChange?: Dispatch<SetStateAction<EvidencePresentationState>>;
}
function Workspace({ value, compact = false, onReady, onStartCheck, presentation, onPresentationChange }: WorkspaceProps) {
  useEffect(() => { onReady?.(); }, [onReady]);
  const id = useId();
  const readerHeading = useRef<HTMLHeadingElement>(null);
  const studyEpoch = /* @__PURE__ */ useRef(0);
  const view = useMemo(() => buildEvidenceView(value), [value]);
  const [localPresentation, setLocalPresentation] = useState(initialEvidencePresentation);
  const state = presentation ?? localPresentation;
  const update = onPresentationChange ?? setLocalPresentation;
  const { display, from, to, includeUnknown, timeFilter: filter, filterError } = state;
  const selectionKey = state.selectionKey === undefined ? view.nodes[0]?.key ?? null : state.selectionKey;
  const patch = (change: Partial<EvidencePresentationState>) => update(current => ({ ...current, ...change }));
  const layerView = useMemo(() => projectEvidence(filterEvidenceView(view, { ...filter, ...(state.source === "all" ? {} : { sourceIds: [state.source] }) }),
    { ...(state.layer === "all" ? {} : { layers: [state.layer] }) }), [view, filter, state.source, state.layer]);
  const owners = useMemo(() => labelEvidenceOwners(layerView.nodes.map(node => evidenceOwner(layerView, node))), [layerView]);
  const filtered = useMemo(() => state.ownerKey ? projectEvidence(layerView, { ownerKey: state.ownerKey }) : layerView, [layerView, state.ownerKey]);
  const focusLayer = useCallback((layer: EvidenceLayer | "all") => {
    update(current => ({ ...current, layer, ownerKey: undefined, collapsedLayers: current.collapsedLayers.filter(hidden => hidden !== layer) }));
  }, [update]);
  const focusOwner = useCallback((key: string) => {
    const owner = owners.get(key);
    update(current => ({ ...current, ownerKey: owner?.key, layer: owner?.layer ?? current.layer,
      collapsedLayers: current.collapsedLayers.filter(hidden => hidden !== owner?.layer) }));
  }, [owners, update]);
  const selected = useMemo(() => selectionKey && visibleSelection(filtered, selectionKey) ? getEvidenceSelection(filtered, selectionKey) : null, [filtered, selectionKey]);
  const select = useCallback((key: string) => {
    const edge = filtered.edges.find(record => record.key === key);
    const keys = new Set(edge ? [edge.from, edge.to] : [key]);
    const selectedLayers = new Set(filtered.nodes.filter(record => keys.has(record.key)).map(record => describeEvidenceNode(filtered, record).layer));
    update(current => {
      const hidden = current.collapsedLayers.some(layer => selectedLayers.has(layer));
      if (current.selectionKey === key && !hidden) return current;
      return { ...current, selectionKey: key, collapsedLayers: hidden ? current.collapsedLayers.filter(layer => !selectedLayers.has(layer)) : current.collapsedLayers };
    });
  }, [filtered, update]);
  const activeKey = selected?.key ?? null;
  const layers = useMemo(() => describeEvidenceLayers(filtered), [filtered]);
  const allLayers = useMemo(() => describeEvidenceLayers(view), [view]);
  const exploration = useMemo(() => state.exploration === "none" ? null : exploreEvidence(filtered, { selectedKey: activeKey, mode: state.exploration }), [filtered, activeKey, state.exploration]);
  const focusedKeys = state.focusExploration ? exploration?.nodeKeys : undefined;
  const canvasView = useMemo(() => projectEvidence(filtered, {
    layers: layers.filter(layer => !state.collapsedLayers.includes(layer.key)).map(layer => layer.key),
    focusKeys: focusedKeys,
  }), [filtered, layers, state.collapsedLayers, focusedKeys]);
  const list = <RecordList view={filtered} selection={activeKey} select={select} />;
  const hiddenNodes = filtered.nodes.length - canvasView.nodes.length;
  const hiddenEdges = filtered.edges.length - canvasView.edges.length;
  const prepareStudy = (next: "graph" | "layered") => {
    studyEpoch.current += 1;
    update(() => ({ ...initialEvidencePresentation(), selectionKey: view.nodes[0]?.key ?? null, display: next }));
  };

  function applyFilter(event: FormEvent) {
    event.preventDefault();
    try {
      const next = { from: utcBound(from), to: utcBound(to), includeUnknown };
      if (next.from && next.to && next.from > next.to) throw new Error("The start must be before or equal to the end.");
      const nextView = filterEvidenceView(view, next);
      patch({ timeFilter: next, filterError: "", ...(selectionKey && !visibleSelection(nextView, selectionKey) ? { selectionKey: null } : {}) });
    } catch (error) { patch({ filterError: error instanceof Error ? error.message : "This event-time filter could not be applied." }); }
  }

  return <section className="evidence-workspace" aria-label="Evidence workspace">
    <header className="evidence-toolbar"><div><h3>Investigation canvas</h3><p className="field-hint">Select a record to trace it to its source.</p></div>
      <div className="evidence-view-switch" role="group" aria-label="Evidence display">
        <button type="button" data-tour="view-graph" aria-pressed={display === "graph"} onClick={() => patch({ display: "graph" })}>Graph and timeline</button>
        <button type="button" data-tour="view-layered" aria-pressed={display === "layered"} onClick={() => patch({ display: "layered" })}>2.5D layers</button>
        <button type="button" aria-pressed={display === "list"} onClick={() => patch({ display: "list" })}>Evidence list</button>
      </div>
    </header>
    {StudyPanel && <Suspense fallback={null}><StudyPanel value={value} selectedKey={activeKey} display={display} filter={filter} onPrepare={prepareStudy} /></Suspense>}
    <div className="evidence-tools"><details className="time-controls"><summary>Filter by event time</summary><form className="evidence-time-filter" onSubmit={applyFilter} aria-label="Filter by event time">
      <label htmlFor={`${id}-from`}>From (UTC)<input id={`${id}-from`} type="datetime-local" step="0.001" value={from} onChange={event => patch({ from: event.target.value })} /></label>
      <label htmlFor={`${id}-to`}>To (UTC)<input id={`${id}-to`} type="datetime-local" step="0.001" value={to} onChange={event => patch({ to: event.target.value })} /></label>
      <label className="consent"><input type="checkbox" checked={includeUnknown} onChange={event => patch({ includeUnknown: event.target.checked })} />Include unknown event times</label>
      <div className="filter-actions"><button type="submit">Apply time filter</button><button type="button" onClick={() => patch({ from: "", to: "", includeUnknown: true, timeFilter: { includeUnknown: true }, filterError: "" })}>Clear time filter</button></div>
      <p className="field-hint">All filter values are UTC. Unknown event times stay separate; collection times are never substituted.</p>
      {filterError && <p role="alert" className="filter-error">{filterError}</p>}
    </form></details>
    <details className="evidence-exploration"><summary>Explore layers and connections <span>{state.layer !== "all" || state.source !== "all" || state.exploration !== "none" ? "Active" : "Optional"}</span></summary>
      <div className="exploration-filters"><label>Layer filter<select aria-label="Layer filter" value={state.layer} onChange={event => focusLayer(event.target.value as EvidencePresentationState["layer"])}><option value="all">All declared layers</option>{allLayers.map(layer => <option key={layer.key} value={layer.key}>{layer.label} · {layer.nodeKeys.length}</option>)}</select></label>
        <label>Component group<select aria-label="Component group" value={state.ownerKey ?? ""} onChange={event => focusOwner(event.target.value)}><option value="">All groups</option>{[...owners.values()].map(owner => <option key={owner.key} value={owner.key} title={owner.source}>{owner.label}</option>)}</select></label>
        <label>Source filter<select aria-label="Source filter" value={state.source} onChange={event => patch({ source: event.target.value, ownerKey: undefined })}><option value="all">All sources</option>{value.dataSources.map(source => <option key={source.id} value={source.id}>{source.label}</option>)}</select></label>
      </div>
      <div className="exploration-actions"><button type="button" disabled={!activeKey} aria-pressed={state.exploration === "path"} onClick={() => patch({ exploration: "path" })}>Follow recorded error path</button><button type="button" disabled={!activeKey} aria-pressed={state.exploration === "related"} onClick={() => patch({ exploration: "related" })}>Explore related scope</button>{state.exploration !== "none" && <button type="button" onClick={() => patch({ exploration: "none", focusExploration: false })}>Clear exploration</button>}</div>
      {exploration && <div className="exploration-result" role="status"><strong>{exploration.nodeKeys.size} highlighted records · {exploration.edgeKeys.size} recorded links</strong><p>{exploration.limitations[0]}</p><details><summary>Scope and limits</summary>{exploration.limitations.slice(1).map(item => <p key={item}>{item}</p>)}</details><label className="consent"><input type="checkbox" checked={state.focusExploration} onChange={event => patch({ focusExploration: event.target.checked })} />Show only highlighted records in canvas</label></div>}
      {layers.length > 0 && <div className="layer-visibility" role="group" aria-label="Canvas layer visibility">{layers.map(layer => <button key={layer.key} type="button" aria-label={`${state.collapsedLayers.includes(layer.key) ? "Expand" : "Collapse"} ${layer.label} layer`} aria-expanded={!state.collapsedLayers.includes(layer.key)} onClick={() => patch({ collapsedLayers: state.collapsedLayers.includes(layer.key) ? state.collapsedLayers.filter(key => key !== layer.key) : [...state.collapsedLayers, layer.key] })}>{layer.label} <span>{layer.nodeKeys.length}</span></button>)}{state.collapsedLayers.length > 0 && <button type="button" onClick={() => patch({ collapsedLayers: [] })}>Expand all layers</button>}</div>}
      <p className="field-hint">Layers are supplied declarations, not inferred architecture. Collapsing changes the canvas only; all matching records remain in the timeline and list.</p>
    </details>
    <p role="status" className="evidence-counts" data-visible-nodes={filtered.nodes.length} data-visible-edges={filtered.edges.length}>{filtered.nodes.length} records · {filtered.edges.length} sourced relationships · {filtered.timeline.unknown.length} with unknown event time</p>
    {(filter.from || filter.to || !filter.includeUnknown) && <span className="filter-active">Time filter active</span>}</div>

    {(state.layer !== "all" || state.ownerKey) && <nav className="topology-breadcrumb" aria-label="Architecture focus">
      <button type="button" onClick={() => focusLayer("all")}>All layers</button>
      {state.layer !== "all" && <><span aria-hidden="true">/</span><button type="button" onClick={() => focusLayer(state.layer)}>{EVIDENCE_LAYER_LABELS[state.layer]}</button></>}
      {state.ownerKey && <><span aria-hidden="true">/</span><strong>{owners.get(state.ownerKey)?.label ?? "Filtered group"}</strong></>}
    </nav>}
    {(hiddenNodes > 0 || hiddenEdges > 0) && <p className="field-hint" role="status">{hiddenNodes} records and {hiddenEdges} links hidden from the canvas. No replacement links are inferred.</p>}

    {view.excludedRelationIds.length > 0 && <p className="field-hint">{view.excludedRelationIds.length} {view.excludedRelationIds.length === 1 ? "relationship lacks" : "relationships lack"} supporting evidence and {view.excludedRelationIds.length === 1 ? "is" : "are"} not drawn.</p>}
    <div className="evidence-layout"><div className="evidence-overview">
      {display === "list" ? list : view.graphSupported && filtered.nodes.length > 0 ? <>
        {canvasView.nodes.length === 0 ? <p className="graph-empty">All matching layers are collapsed or outside this exploration. Expand a layer or clear exploration to return to the canvas.</p> : <CanvasBoundary key={`${display}:${studyEpoch.current}`} fallback={list}><Suspense fallback={<><p role="status">Loading the evidence graph. The record list is available now.</p>{list}</>}>{display === "layered" ? <LayeredCanvas view={canvasView} selectedKey={activeKey} onSelect={select} highlightedKeys={exploration?.highlightedKeys}
          onLayer={focusLayer} onOwner={focusOwner} exploration={state.exploration} onExplore={mode => patch({ exploration: mode, focusExploration: false })} /> : <EvidenceCanvas view={canvasView} selectedKey={activeKey} onSelect={select} highlightedKeys={exploration?.highlightedKeys} />}</Suspense></CanvasBoundary>}
        <div className="graph-legend" aria-label="Relationship legend">{[...new Set(filtered.edges.map(edge => edge.kind))].map(kind => <span key={kind} className={`legend-${kind}`}>{relationLabels[kind]}</span>)}<span>Associations, not proven causes</span></div>
      </> : <><p className="graph-empty">{view.graphSupported ? "No sourced relationships remain in this filter. Inspect the matching records below." : "This capture has no sourced relationships to draw. Inspect its evidence without inventing a graph."}</p>{list}</>}
    {selected && <div className="selected-source-shortcut"><p role="status" className="field-hint">Selected: {selected.label}</p><button type="button" data-tour="source-open" onClick={() => { readerHeading.current?.focus({ preventScroll: true }); readerHeading.current?.scrollIntoView({ block: "start" }); }}>Open selected source</button></div>}
      <section className="incident-timeline" aria-label="Incident timeline"><h4>Incident timeline</h4><p className="field-hint">Recorded event times in UTC. Proximity or ordering does not establish cause.</p>
        <ol className="timeline-known">{filtered.timeline.known.map(node => <li key={node.key} className="timeline-event">
          <button type="button" data-tour="timeline-event" aria-label={`Select event: ${node.label}`} aria-pressed={activeKey === node.key} data-record-key={node.key} onClick={() => select(node.key)}><time dateTime={node.occurredAt!}>{node.occurredAt}</time><strong>{node.label}</strong><span>{node.epistemicState}</span></button>
        </li>)}</ol>
        {filtered.timeline.known.length === 0 && <p>No recorded event time matches this view.</p>}
        {filtered.timeline.unknown.length > 0 && <div className="timeline-unknown"><h5>Event time unknown</h5><p className="field-hint">These records have no supplied event time. Their position here does not place them before or after the timed events.</p><ul>{filtered.timeline.unknown.map(node => <li key={node.key}>
          <button type="button" data-tour="timeline-event" aria-label={`Select event: ${node.label}`} aria-pressed={activeKey === node.key} data-record-key={node.key} onClick={() => select(node.key)}><strong>{node.label}</strong><span>{node.epistemicState} · Time unknown</span></button>
        </li>)}</ul></div>}
      </section>
      <details className="relationship-disclosure"><summary>Relationships &amp; sources <span>{filtered.edges.length}</span></summary><section className="evidence-relations" aria-label="Evidence relationships">
        {filtered.edges.length === 0 ? <p>No sourced relationship is available in this view.</p> : <ul>{filtered.edges.map(edge => <li key={edge.key}>
          <button type="button" aria-label={`Inspect relationship: ${relationLabels[edge.kind]} ${edge.ref.id}`} aria-pressed={activeKey === edge.key} data-relation-key={edge.key} data-kind={edge.kind} onClick={() => select(edge.key)}>
            <span className={`relation-kind relation-${edge.kind}`}>{relationLabels[edge.kind]}</span><span>{edge.rationale}</span><small>{edge.epistemicState} · {edge.evidenceIds.length} supporting {edge.evidenceIds.length === 1 ? "record" : "records"}</small>
          </button>
        </li>)}</ul>}
      </section></details>
    </div><EvidenceDetail selected={selected} headingRef={readerHeading} compact={compact} onStartCheck={onStartCheck}
      neighbors={selected && !selected.relation ? <NeighborLinks view={filtered} selectedKey={selected.key} select={select} /> : null} /></div>
  </section>;
}

export default function EvidenceWorkspace(props: WorkspaceProps) {
  return <Workspace key={props.value.id} {...props} />;
}
