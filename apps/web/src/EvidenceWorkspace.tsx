import { Component, Suspense, lazy, useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import {
  buildEvidenceView, filterEvidenceView, getEvidenceSelection,
  type DiagnosticCase, type Evidence,
} from "@whyscope/diagnostic-core";

const EvidenceCanvas = lazy(() => import("./EvidenceCanvas.tsx"));
// Evaluation-only imports are removed by the production build, even with the flag set.
const t16Enabled = import.meta.env.DEV && import.meta.env.VITE_WHY_SCOPE_T16 === "1";
const LayeredCanvas = t16Enabled ? lazy(() => import("./experiments/t16/LayeredCanvas.tsx")) : null;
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
  return <details className="raw-source" data-evidence-id={evidence.id} open={first}>
    <summary aria-label={`Open source evidence ${evidence.id}`}>Raw capture <span className="record-kind">{evidence.kind}</span></summary>
    <pre tabIndex={0} aria-label={`Raw evidence ${evidence.id}`}>{evidence.content}</pre>
    <details className="raw-metadata"><summary>Capture metadata</summary>
    <dl className="technical-facts"><dt>Evidence kind</dt><dd>{evidence.kind}</dd><dt>Provenance</dt><dd>{evidence.epistemicState}</dd>
      <dt>Event time (UTC)</dt><dd>{evidence.occurredAt ?? "Unknown — not supplied"}</dd>
      <dt>Collected at (UTC)</dt><dd>{evidence.collectedAt}</dd>
      <dt>Source</dt><dd>{evidence.sourceIds.map(id => selected.sources.find(source => source.id === id)?.label ?? id).join(", ") || "No named source"}</dd>
      <dt>Scope</dt><dd>{evidence.scope}</dd><dt>Quality</dt><dd>{evidence.qualityFlags.join(", ") || "No quality flags supplied"}</dd>
    </dl></details>
  </details>;
}

function EvidenceDetail({ selected, headingRef, compact, onStartCheck }: { selected: Selection | null; headingRef: RefObject<HTMLHeadingElement | null>; compact: boolean; onStartCheck?: () => void }) {
  return <section className="evidence-detail" aria-label="Evidence detail" data-selection-key={selected?.key ?? ""}>
    <h3 ref={headingRef} tabIndex={-1}>Evidence inspector</h3>
    {onStartCheck && <button className="source-next-check" type="button" onClick={onStartCheck}>Check this capture in Guided</button>}
    {!selected ? <p className="selection-placeholder">Select an event, record or relationship to inspect its evidence and source.</p> : <>
      <header className="section-heading"><h4>{selected.label}</h4><span className={`badge ${selected.epistemicState}`}>{selected.epistemicState}</span></header>
      <p>{selected.description}</p>
      <p className="inspector-event-time"><span>Event time · UTC</span><strong>{selected.occurredAt ?? "Unknown — not supplied"}</strong></p>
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

function Workspace({ value, compact, onReady, onStartCheck }: { value: DiagnosticCase; compact: boolean; onReady?: () => void; onStartCheck?: () => void }) {
  useEffect(() => { onReady?.(); }, [onReady]);
  const id = useId();
  const readerHeading = useRef<HTMLHeadingElement>(null);
  const studyEpoch = /* @__PURE__ */ useRef(0);
  const view = useMemo(() => buildEvidenceView(value), [value]);
  const [display, setDisplay] = useState<"graph" | "list" | "layered">("graph");
  const [selectionKey, setSelectionKey] = useState<string | null>(() => view.nodes[0]?.key ?? null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [includeUnknown, setIncludeUnknown] = useState(true);
  const [filter, setFilter] = useState<{ from?: string; to?: string; includeUnknown: boolean }>({ includeUnknown: true });
  const [filterError, setFilterError] = useState("");
  const filtered = useMemo(() => filterEvidenceView(view, filter), [view, filter]);
  const selected = useMemo(() => selectionKey && visibleSelection(filtered, selectionKey) ? getEvidenceSelection(filtered, selectionKey) : null, [filtered, selectionKey]);
  const select = useCallback((key: string) => setSelectionKey(key), []);
  const activeKey = selected?.key ?? null;
  const list = <RecordList view={filtered} selection={activeKey} select={select} />;
  const prepareStudy = (next: "graph" | "layered") => {
    studyEpoch.current += 1;
    setFrom(""); setTo(""); setIncludeUnknown(true); setFilter({ includeUnknown: true }); setFilterError("");
    setSelectionKey(view.nodes[0]?.key ?? null); setDisplay(next);
  };

  function applyFilter(event: FormEvent) {
    event.preventDefault();
    try {
      const next = { from: utcBound(from), to: utcBound(to), includeUnknown };
      if (next.from && next.to && next.from > next.to) throw new Error("The start must be before or equal to the end.");
      const nextView = filterEvidenceView(view, next);
      if (selectionKey && !visibleSelection(nextView, selectionKey)) setSelectionKey(null);
      setFilter(next); setFilterError("");
    } catch (error) { setFilterError(error instanceof Error ? error.message : "This event-time filter could not be applied."); }
  }

  return <section className="evidence-workspace" aria-label="Evidence workspace">
    <header className="evidence-toolbar"><div><h3>Investigation canvas</h3><p className="field-hint">Select a record to trace it to its source.</p></div>
      <div className="evidence-view-switch" role="group" aria-label="Evidence display">
        <button type="button" aria-pressed={display === "graph"} onClick={() => setDisplay("graph")}>Graph and timeline</button>
        {t16Enabled && <button type="button" aria-pressed={display === "layered"} onClick={() => setDisplay("layered")}>Layered evaluation</button>}
        <button type="button" aria-pressed={display === "list"} onClick={() => setDisplay("list")}>Evidence list</button>
      </div>
    </header>
    {StudyPanel && <Suspense fallback={null}><StudyPanel value={value} selectedKey={activeKey} display={display} filter={filter} onPrepare={prepareStudy} /></Suspense>}
    <div className="evidence-tools"><details className="time-controls"><summary>Filter by event time</summary><form className="evidence-time-filter" onSubmit={applyFilter} aria-label="Filter by event time">
      <label htmlFor={`${id}-from`}>From (UTC)<input id={`${id}-from`} type="datetime-local" step="0.001" value={from} onChange={event => setFrom(event.target.value)} /></label>
      <label htmlFor={`${id}-to`}>To (UTC)<input id={`${id}-to`} type="datetime-local" step="0.001" value={to} onChange={event => setTo(event.target.value)} /></label>
      <label className="consent"><input type="checkbox" checked={includeUnknown} onChange={event => setIncludeUnknown(event.target.checked)} />Include unknown event times</label>
      <div className="filter-actions"><button type="submit">Apply time filter</button><button type="button" onClick={() => { setFrom(""); setTo(""); setIncludeUnknown(true); setFilter({ includeUnknown: true }); setFilterError(""); }}>Clear time filter</button></div>
      <p className="field-hint">All filter values are UTC. Unknown event times stay separate; collection times are never substituted.</p>
      {filterError && <p role="alert" className="filter-error">{filterError}</p>}
    </form></details>
    <p role="status" className="evidence-counts" data-visible-nodes={filtered.nodes.length} data-visible-edges={filtered.edges.length}>{filtered.nodes.length} records · {filtered.edges.length} sourced relationships · {filtered.timeline.unknown.length} with unknown event time</p>
    {(filter.from || filter.to || !filter.includeUnknown) && <span className="filter-active">Time filter active</span>}</div>

    {view.excludedRelationIds.length > 0 && <p className="field-hint">{view.excludedRelationIds.length} {view.excludedRelationIds.length === 1 ? "relationship lacks" : "relationships lack"} supporting evidence and {view.excludedRelationIds.length === 1 ? "is" : "are"} not drawn.</p>}
    <div className="evidence-layout"><div className="evidence-overview">
      {display === "list" ? list : filtered.graphSupported ? <>
        <CanvasBoundary key={t16Enabled ? `${display}:${studyEpoch.current}` : undefined} fallback={list}><Suspense fallback={<><p role="status">Loading the evidence graph. The record list is available now.</p>{list}</>}>{display === "layered" && LayeredCanvas ? <LayeredCanvas view={filtered} selectedKey={activeKey} onSelect={select} /> : <EvidenceCanvas view={filtered} selectedKey={activeKey} onSelect={select} />}</Suspense></CanvasBoundary>
        <div className="graph-legend" aria-label="Relationship legend">{[...new Set(filtered.edges.map(edge => edge.kind))].map(kind => <span key={kind} className={`legend-${kind}`}>{relationLabels[kind]}</span>)}<span>Associations, not proven causes</span></div>
      </> : <><p className="graph-empty">{view.graphSupported ? "No sourced relationships remain in this filter. Inspect the matching records below." : "This capture has no sourced relationships to draw. Inspect its evidence without inventing a graph."}</p>{list}</>}
    {selected && <div className="selected-source-shortcut"><p role="status" className="field-hint">Selected: {selected.label}</p><button type="button" onClick={() => { readerHeading.current?.focus({ preventScroll: true }); readerHeading.current?.scrollIntoView({ block: "start" }); }}>Open selected source</button></div>}
      <section className="incident-timeline" aria-label="Incident timeline"><h4>Incident timeline</h4><p className="field-hint">Recorded event times in UTC. Proximity or ordering does not establish cause.</p>
        <ol className="timeline-known">{filtered.timeline.known.map(node => <li key={node.key} className="timeline-event">
          <button type="button" aria-label={`Select event: ${node.label}`} aria-pressed={activeKey === node.key} data-record-key={node.key} onClick={() => select(node.key)}><time dateTime={node.occurredAt!}>{node.occurredAt}</time><strong>{node.label}</strong><span>{node.epistemicState}</span></button>
        </li>)}</ol>
        {filtered.timeline.known.length === 0 && <p>No recorded event time matches this view.</p>}
        {filtered.timeline.unknown.length > 0 && <div className="timeline-unknown"><h5>Event time unknown</h5><p className="field-hint">These records have no supplied event time. Their position here does not place them before or after the timed events.</p><ul>{filtered.timeline.unknown.map(node => <li key={node.key}>
          <button type="button" aria-label={`Select event: ${node.label}`} aria-pressed={activeKey === node.key} data-record-key={node.key} onClick={() => select(node.key)}><strong>{node.label}</strong><span>{node.epistemicState} · Time unknown</span></button>
        </li>)}</ul></div>}
      </section>
      <details className="relationship-disclosure"><summary>Relationships &amp; sources <span>{filtered.edges.length}</span></summary><section className="evidence-relations" aria-label="Evidence relationships">
        {filtered.edges.length === 0 ? <p>No sourced relationship is available in this view.</p> : <ul>{filtered.edges.map(edge => <li key={edge.key}>
          <button type="button" aria-label={`Inspect relationship: ${relationLabels[edge.kind]} ${edge.ref.id}`} aria-pressed={activeKey === edge.key} data-relation-key={edge.key} data-kind={edge.kind} onClick={() => select(edge.key)}>
            <span className={`relation-kind relation-${edge.kind}`}>{relationLabels[edge.kind]}</span><span>{edge.rationale}</span><small>{edge.epistemicState} · {edge.evidenceIds.length} supporting {edge.evidenceIds.length === 1 ? "record" : "records"}</small>
          </button>
        </li>)}</ul>}
      </section></details>
    </div><EvidenceDetail selected={selected} headingRef={readerHeading} compact={compact} onStartCheck={onStartCheck} /></div>
  </section>;
}

export default function EvidenceWorkspace({ value, compact = false, onReady, onStartCheck }: { value: DiagnosticCase; compact?: boolean; onReady?: () => void; onStartCheck?: () => void }) {
  return <Workspace key={value.id} value={value} compact={compact} onReady={onReady} onStartCheck={onStartCheck} />;
}
