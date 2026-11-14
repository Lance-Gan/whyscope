import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  classify, demoCatalog, getCasePlanObservationId, getDiagnosticState,
  type DiagnosticCase,
} from "@whyscope/diagnostic-core";
import { createCaseSession, type SessionState } from "./case-session.ts";

export function caseTitle(value: DiagnosticCase): string {
  const observation = value.observations[0];
  if (observation?.kind === "browser-connection") return observation.code === "ERR_CONNECTION_RESET" ? "Connection reset" : observation.code ?? "Connection failure";
  if (observation?.kind === "javascript") return "JavaScript TypeError";
  if (observation?.kind === "http") return `API HTTP ${observation.httpStatus}`;
  return "More context needed";
}

export function EvidenceReader({ value }: { value: DiagnosticCase }) {
  return <section id="fixture-evidence" className="evidence-section" aria-label="Case evidence">
    <div className="section-heading"><h3>Captured evidence</h3><span>{value.evidence.length} {value.evidence.length === 1 ? "record" : "records"}</span></div>
    {value.evidence.map((evidence, index) => <details key={`${value.id}-${evidence.id}`} className="evidence-record">
      <summary><span>{index === 0 ? "Open raw capture" : `Open emitted log ${index}`}</span><span className="record-kind">{evidence.kind}</span></summary>
      <div className="source-meta">
        <p><strong>Source</strong> {evidence.sourceIds.map(id => value.dataSources.find(source => source.id === id)?.label ?? id).join(", ")}</p>
        <p><strong>Provenance</strong> {evidence.epistemicState} <strong>Event time</strong> {evidence.occurredAt ?? "Unknown"}</p>
        <p><strong>Collected</strong> {evidence.collectedAt}</p>
      </div>
      <pre tabIndex={0} aria-label={`Raw evidence ${index + 1}`}>{evidence.content}</pre>
    </details>)}
  </section>;
}

export function Triage({ value }: { value: DiagnosticCase }) {
  const recognition = useMemo(() => {
    const observation = value.observations[0];
    const evidence = value.evidence.find(item => observation?.evidenceIds.includes(item.id));
    const source = value.dataSources.find(item => evidence?.sourceIds.includes(item.id) && observation?.sourceIds.includes(item.id));
    if (!observation || !evidence || !source || source.revokedAt !== null || source.origin === "model" || source.kind === "model") return {
      explanation: observation?.details ?? "No diagnostic capture is attached to this case yet.",
      unknowns: [source?.revokedAt ? "The source is revoked. Retained records do not establish the system’s current state." : "The failure category and cause are not established by an available text capture."],
      safeActions: [{ text: "Inspect retained evidence or add a current error capture.", rationale: "No new access or check is inferred from missing or revoked evidence." }],
    };
    return classify(evidence.content, {
      source, caseId: value.id, ownerId: value.ownerId, observationId: observation.id,
      evidenceId: evidence.id, recordedAt: value.createdAt,
    });
  }, [value]);
  const planId = getCasePlanObservationId(value);
  const nextStep = planId ? getDiagnosticState(value, planId).nextStep : null;
  return <div className="triage-sequence">
    <section className="triage-row fact"><span className="sequence-mark" aria-hidden="true">1</span><div><h3>What the capture shows</h3><p id="fixture-summary">{recognition.explanation}</p><span className="provenance-note">{value.epistemicState === "simulated" ? "From a simulated capture" : "Derived from your supplied text"}</span></div></section>
    <section className="triage-row unknown"><span className="sequence-mark" aria-hidden="true">2</span><div><h3>What remains unknown</h3><ul>{recognition.unknowns.map(unknown => <li key={unknown}>{unknown}</li>)}</ul></div></section>
    <section className="triage-row next"><span className="sequence-mark" aria-hidden="true">3</span><div><h3>Your next safe check</h3><p id="fixture-check">{nextStep?.question ?? recognition.safeActions[0]?.text ?? "Read the original error and add its exact message and context."}</p><p className="muted" id="fixture-rationale">{nextStep?.rationale ?? recognition.safeActions[0]?.rationale}</p></div></section>
  </div>;
}

export function App() {
  const controller = useRef<ReturnType<typeof createCaseSession> | null>(null);
  if (!controller.current) controller.current = createCaseSession();
  const session = controller.current;
  const [state, setState] = useState<SessionState>(() => {
    if (!session.getState().case) session.createDemo("connection");
    return session.getState();
  });
  const [draft, setDraft] = useState(() => state.case?.epistemicState !== "simulated" ? state.case?.evidence[0]?.content ?? "" : "");
  const draftEdited = useRef(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [consent, setConsent] = useState(false);
  const [reloadConsent, setReloadConsent] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const id = new URLSearchParams(location.hash.slice(1)).get("case");
    void session.initialize(id ? { caseId: id } : {}).then(next => {
      setState(next);
      if (!draftEdited.current) setDraft(next.case?.epistemicState !== "simulated" ? next.case?.evidence[0]?.content ?? "" : "");
    });
  }, [session]);
  function replace(next: SessionState) {
    setState(next); setError(""); setConsent(false);
    history.replaceState(null, "", location.pathname);
  }
  function triage(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim()) { setError("Add an error message, or choose one of the examples below."); return; }
    try {
      const next = session.intake(draft);
      replace(next); setDraft(next.case?.evidence[0]?.content ?? "");
      heading.current?.focus();
    } catch { setError("This input could not be read. Try a shorter text capture without attachments."); }
  }
  async function persist(remove = false) {
    setBusy(true); setError("");
    try {
      const next = await (remove ? session.remove() : session.save());
      setState(next);
      history.replaceState(null, "", next.persistence === "device" && next.case ? `#case=${encodeURIComponent(next.case.id)}` : location.pathname);
      if (remove) { setConsent(false); setState(session.createDemo("connection")); }
    } catch (cause) { setState(session.getState()); setError(cause instanceof Error ? cause.message : "The local save failed. Your case is still available in this tab."); }
    finally { setBusy(false); }
  }
  async function reloadSaved() {
    setBusy(true); setError("");
    try { setState(await session.reloadSaved({ discardChanges: reloadConsent })); setReloadConsent(false); }
    catch (cause) { setState(session.getState()); setError(cause instanceof Error ? cause.message : "The saved copy could not be loaded. Your work is still here."); }
    finally { setBusy(false); }
  }
  const editingBlocked = busy || Boolean(state.pendingSaveId);
  const value = state.case;
  return <>
    <a className="skip-link" href="#active-case">Skip to active case</a>
    <header className="site-header"><a className="brand" href="#" aria-label="WhyScope home"><span className="brand-symbol" aria-hidden="true"><i /><i /></span>WhyScope</a><a href="#how-it-works">How this works</a><span className="local-indicator">Local workspace</span></header>
    <main className="workbench">
      <aside className="intake-rail" aria-label="Start an investigation">
        <h1>Turn an error into your next check.</h1>
        <p className="intro">See what the evidence says, what it doesn’t, and where to look next.</p>
        <a className="mobile-case-link" href="#active-case">Explore a simulated case</a>
        <form onSubmit={triage}>
          <label htmlFor="error-input">Your error or log</label>
          <textarea id="error-input" rows={5} value={draft} onChange={event => { draftEdited.current = true; setDraft(event.target.value); }} placeholder="Paste an error, status line or stack trace…" aria-describedby="input-hint" disabled={editingBlocked} />
          <p id="input-hint" className="field-hint">Text stays local. Common secrets are redacted; always review the capture.</p>
          <button className="primary" type="submit" disabled={editingBlocked}>Investigate this error</button>
        </form>
        <nav id="demo-picker" className="example-picker" aria-label="Choose a simulated example"><h2>Or open a captured example</h2>
          {demoCatalog.map(example => <button type="button" key={example.id} aria-label={example.title} aria-pressed={value?.epistemicState === "simulated" && caseTitle(value) === example.title} onClick={() => { replace(session.createDemo(example.id)); setDraft(""); if (matchMedia("(max-width: 720px)").matches) heading.current?.scrollIntoView({ block: "start" }); }} disabled={editingBlocked}>
            <span>{example.title}</span><small>{example.id === "connection" ? "ERR_CONNECTION_RESET" : example.id === "javascript" ? "TypeError + stack" : "Response + application events"}</small>
          </button>)}
          <p className="field-hint">Simulated faults, captured from a controlled app. No sign-up needed.</p>
        </nav>
        <details id="how-it-works" className="how-it-works"><summary>How WhyScope reads an error</summary><p>Recognition uses the text you provide. The cause stays unknown until evidence supports it. No system is contacted to run a check.</p><p>Examples contain real output from intentionally triggered failures. They remain labeled Simulated.</p></details>
      </aside>
      <div className="case-column">
        {error && <div role="alert" className="error-message">{error}</div>}
        {value && <article id="active-case" className="case-sheet" aria-labelledby="fixture-heading">
          <header className="case-header"><div className="case-context"><span className={`badge ${value.epistemicState === "simulated" ? "simulated" : "derived"}`}>{value.epistemicState === "simulated" ? "Simulated" : "User-supplied"}</span><span>Initial triage</span></div><h2 id="fixture-heading" ref={heading} tabIndex={-1}>{caseTitle(value)}</h2><p id="fixture-source" className="case-subtitle">{value.epistemicState === "simulated" ? "Simulated example. Explore its capture and limits." : "Classification from supplied text. No independent system access."}</p></header>
          <Triage value={value} />
          <EvidenceReader value={value} />
          <footer className="case-footer"><div><strong>{state.pendingSaveId ? "Save not confirmed" : state.persistence === "device" ? (state.dirty ? "Unsaved changes" : "Saved on this device") : "Available in this tab"}</strong><p className="field-hint">{state.persistence === "device" ? "Private local copy. Save changes before leaving. Delete it here before clearing your browser session." : state.storage === "memory" ? "Browser storage is unavailable. Reloading will lose this case." : "Kept in this browser tab, including reloads. Save a device copy for a durable case link."}</p></div>
            {state.persistence === "tab" && <label className="consent"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} disabled={busy} />Keep a private copy on this device until I delete it.</label>}
            <div className="save-actions"><button type="button" onClick={() => void persist()} disabled={busy || (state.persistence === "tab" && !consent && !state.pendingSaveId)}>{busy ? "Working…" : state.pendingSaveId ? "Retry save" : state.persistence === "device" ? "Save changes" : "Save a copy on this device"}</button>{(state.persistence === "device" || state.pendingSaveId) && <button className="danger" type="button" disabled={busy} onClick={() => void persist(true)}>{state.pendingSaveId ? "Discard pending save" : "Delete saved case"}</button>}</div>
            {(state.persistence === "device" || state.pendingSaveId) && <div className="reload-actions">{state.dirty && <label className="consent"><input type="checkbox" checked={reloadConsent} onChange={event => setReloadConsent(event.target.checked)} disabled={busy} />Discard my unsaved case changes when reloading.</label>}<button type="button" disabled={busy || (state.dirty && !reloadConsent)} onClick={() => void reloadSaved()}>Reload saved copy</button></div>}
            <p role="status" className="save-status">{busy ? "Updating your local case…" : state.notice ?? "No account or cloud upload."}</p>
          </footer>
        </article>}
      </div>
    </main>
    <footer className="site-footer"><span>Evidence first. Unknowns stay visible.</span><span>No hidden access. No automatic repairs.</span></footer>
  </>;
}
