import { useRef, useState } from "react";
import { buildEvidenceView, createArchitectureDemoCase, getEvidenceSelection } from "@whyscope/diagnostic-core";
import { describeEvidenceLayers, describeEvidenceNode } from "./evidence-presentation.ts";
import "./HomeEvidencePreview.css";

// A read-only projection of the same authored fixture used by the workspace.
// No session, persistence, live clock, external access or diagnostic transition.
const previewCase = createArchitectureDemoCase({ caseId: "home-architecture-preview", ownerId: "preview-local", retention: "session" });
const view = buildEvidenceView(previewCase);
const records = describeEvidenceLayers(view).flatMap(layer => {
  const node = view.nodes.find(item => item.key === layer.nodeKeys[0]);
  return node ? [{ node, layer, description: describeEvidenceNode(view, node) }] : [];
});

export function HomeEvidencePreview() {
  const [selectedKey, setSelectedKey] = useState(records[0]!.node.key);
  const reader = useRef<HTMLElement>(null);
  function selectRecord(key: string) {
    setSelectedKey(key);
    if (matchMedia("(max-width: 800px)").matches) requestAnimationFrame(() => {
      // Only an explicit activation reveals the source below the compact list.
      // Keep keyboard focus on its native control and honor reduced motion.
      reader.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
  }
  const selected = getEvidenceSelection(view, selectedKey)!;
  const record = records.find(item => item.node.key === selectedKey)!;
  const links = view.edges.filter(edge => edge.from === selectedKey || edge.to === selectedKey);
  return <section className="home-preview" aria-label="Sample evidence preview">
    <header className="home-preview-heading">
      <div><span className="home-preview-label">Simulated sample</span><span className="home-preview-count">{view.nodes.length} records · {view.edges.length} authored links</span></div>
      <h2>HTTP 500, in context</h2>
      <p>Select a record to see its source. Every connection needs evidence.</p>
    </header>
    <div className="home-preview-body">
      <div className="home-preview-records" role="group" aria-label="Preview records by declared layer">
        {records.map(item => <button type="button" key={item.node.key} aria-label={`Preview ${item.description.componentName ?? item.node.label}`}
          aria-pressed={selectedKey === item.node.key} aria-controls="home-preview-source" onClick={() => selectRecord(item.node.key)}>
          <span className="home-preview-layer">{item.layer.label}</span>
          <strong>{item.description.componentName ?? item.node.label}</strong>
          <span className="home-preview-record-kind">{item.node.category}</span>
        </button>)}
      </div>
      <section ref={reader} id="home-preview-source" className="home-preview-source" aria-label="Selected sample source" data-selection-key={selectedKey}>
        <div className="home-preview-selection" aria-live="polite" aria-atomic="true"><span>Selected evidence</span><h3>{record.description.componentName ?? selected.label}</h3><p>{selected.label}</p></div>
        <dl className="home-preview-meta"><dt>Source</dt><dd>{selected.sources.map(source => source.label).join(", ")}</dd>
          <dt>Authored event time</dt><dd>{selected.occurredAt ? <time dateTime={selected.occurredAt}>{selected.occurredAt.slice(11, 23)} UTC</time> : "Unknown"}</dd></dl>
        <pre tabIndex={0} aria-label="Sample source text">{selected.evidence.map(evidence => evidence.content).join("\n\n")}</pre>
        <p className="home-preview-link-note">{links.length === 0 ? "No authored trace link connects this record. Missing relationships remain unknown." : `${links.length} authored trace ${links.length === 1 ? "link references" : "links reference"} this record. Association does not establish a cause.`}</p>
      </section>
    </div>
    <footer className="home-preview-footer"><span>Previewing {records.length} of {view.nodes.length} records</span><p>Authored data and times. No live collection or verified cause.</p></footer>
  </section>;
}
