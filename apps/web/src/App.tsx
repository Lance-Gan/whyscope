import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  buildDiagnosticReport, buildEvidenceView, buildRepairView, classify, demoCatalog, getCasePlanObservationId, getDiagnosticState, setCaseMode,
  type DiagnosticCase, type ImportPreview, type BrowserCapture, type TelemetryCapture, type CodeContextCapture, type RepairCapture,
} from "@whyscope/diagnostic-core";
import { createCaseSession, type SessionState } from "./case-session.ts";
import { ImportPanel } from "./ImportPanel.tsx";
import { TelemetryPanel } from "./TelemetryPanel.tsx";
import { CodeContextPanel } from "./CodeContextPanel.tsx";
import { CodeContextSummary } from "./CodeContextSummary.tsx";
import { RepairVerificationPanel } from "./RepairVerificationPanel.tsx";
import { RepairVerificationSummary } from "./RepairVerificationSummary.tsx";
import { AdvicePanel } from "./AdvicePanel.tsx";
import { StartScreen } from "./StartScreen.tsx";
import { Tutorial } from "./Tutorial.tsx";
import { ExtensionImport, readExtensionHandoff } from "./ExtensionImport.tsx";
import { initialEvidencePresentation, type EvidencePresentationState } from "./evidence-state.ts";
import { Investigation } from "./Investigation.tsx";

const EvidenceWorkspace = lazy(() => import("./EvidenceWorkspace.tsx"));

class EvidenceBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function primaryCapture(value: DiagnosticCase | null): string {
  const observation = value?.observations[0];
  return value?.evidence.find(evidence => observation?.evidenceIds.includes(evidence.id))?.content ?? value?.evidence[0]?.content ?? "";
}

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
      <summary><span>{index === 0 ? "Open raw capture" : evidence.telemetry ? `Open ${evidence.telemetry.serviceName} ${evidence.telemetry.signal}` : evidence.repairRun ? `Open verification record ${index}` : evidence.codeContext ? `Open code context record ${index}` : `Open emitted log ${index}`}</span><span className="record-kind">{evidence.kind}</span></summary>
      <div className="source-meta">
        <p><strong>Source</strong> {evidence.sourceIds.map(id => value.dataSources.find(source => source.id === id)?.label ?? id).join(", ")}</p>
        <p><strong>Provenance</strong> {evidence.epistemicState} <strong>Event time</strong> {evidence.occurredAt ?? "Unknown"}</p>
        <p><strong>Collected</strong> {evidence.collectedAt}</p>
      </div>
      <pre tabIndex={0} aria-label={`Raw evidence ${index + 1}`}>{evidence.content}</pre>
    </details>)}
  </section>;
}

export function Triage({ value, showNext = true }: { value: DiagnosticCase; showNext?: boolean }) {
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
    <section className="triage-observation"><h3>Capture summary</h3><p id="fixture-summary">{recognition.explanation}</p>
      <details className="triage-limits"><summary>What this evidence can tell us</summary><span className="provenance-note">{value.epistemicState === "simulated" ? "From a simulated capture" : "Derived from your supplied text"}</span><h4>What remains unknown</h4><ul>{recognition.unknowns.map(unknown => <li key={unknown}>{unknown}</li>)}</ul><p id="fixture-rationale">{nextStep?.rationale ?? recognition.safeActions[0]?.rationale}</p></details>
    </section>
    {showNext && <section className="triage-next"><h3>Your next safe check</h3><p id="fixture-check">{nextStep?.question ?? recognition.safeActions[0]?.text ?? "Read the original error and add its exact message and context."}</p></section>}
  </div>;
}

export function App() {
  const controller = useRef<ReturnType<typeof createCaseSession> | null>(null);
  if (!controller.current) controller.current = createCaseSession();
  const session = controller.current;
  const initialLocation = useRef(new URLSearchParams(location.hash.slice(1)));
  const handoffIntent = initialLocation.current.has("extension") || initialLocation.current.has("capture");
  const initialView = initialLocation.current.get("view");
  const requestedView = !handoffIntent && (initialView === "guided" || initialView === "advanced") ? initialView : null;
  const [extensionHandoff, setExtensionHandoff] = useState(() => readExtensionHandoff(location.hash));
  const [startOpen, setStartOpen] = useState(() => Boolean(extensionHandoff) || (!session.getState().case && !requestedView && !initialLocation.current.has("case")));
  const [startInput, setStartInput] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [orientation, setOrientation] = useState<"source" | "check" | null>(null);
  const [evidenceReady, setEvidenceReady] = useState(false);
  const evidenceDidMount = useCallback(() => setEvidenceReady(true), []);
  const [investigating, setInvestigating] = useState(Boolean(requestedView));
  const latestView = useRef(investigating);
  function showInvestigation(next: boolean) { latestView.current = next; setInvestigating(next); }
  const [helpOpen, setHelpOpen] = useState(false);
  const [investigationKey, setInvestigationKey] = useState(0);
  const [inputOpen, setInputOpen] = useState(false);
  const viewTouched = useRef(false);
  const [state, setState] = useState<SessionState>(() => {
    if (!startOpen && !session.getState().case) session.createDemo("http");
    const current = session.getState();
    if (requestedView && !initialLocation.current.has("case") && current.case && current.case.displayMode !== requestedView && !current.pendingSaveId) return session.update(setCaseMode(current.case, requestedView));
    return current;
  });
  const [evidenceState, setEvidenceState] = useState<{ caseId: string | null; presentation: EvidencePresentationState }>(() => ({ caseId: null, presentation: initialEvidencePresentation() }));
  const presentationCaseId = state.case?.id ?? null;
  const presentation = useMemo(() => evidenceState.caseId === presentationCaseId ? evidenceState.presentation : initialEvidencePresentation(), [evidenceState, presentationCaseId]);
  const updatePresentation = useCallback((next: EvidencePresentationState | ((current: EvidencePresentationState) => EvidencePresentationState)) => setEvidenceState(current => {
    const previous = current.caseId === presentationCaseId ? current.presentation : initialEvidencePresentation();
    return { caseId: presentationCaseId, presentation: typeof next === "function" ? next(previous) : next };
  }), [presentationCaseId]);
  const [draft, setDraft] = useState(() => state.case?.epistemicState !== "simulated" ? state.case?.evidence[0]?.content ?? "" : "");
  const draftEdited = useRef(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [consent, setConsent] = useState(false);
  const [reloadConsent, setReloadConsent] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Internal actions use replaceState; a newly opened case/view fragment is a
    // navigation and must restore through the same validated initialization path.
    const navigate = () => location.reload();
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  useEffect(() => {
    const id = handoffIntent ? null : initialLocation.current.get("case");
    void session.initialize(id ? { caseId: id } : {}).then(next => {
      if (!viewTouched.current && requestedView && next.case && next.case.displayMode !== requestedView && !next.pendingSaveId && !next.busy) next = session.update(setCaseMode(next.case, requestedView));
      setState(next);
      if (!draftEdited.current) setDraft(next.case?.epistemicState !== "simulated" ? primaryCapture(next.case) : "");
    });
  }, [session, requestedView, handoffIntent]);
  function writeLocation(next: SessionState, showInvestigation: boolean) {
    const params = new URLSearchParams();
    if (next.persistence === "device" && next.case) params.set("case", next.case.id);
    if (showInvestigation && next.case) params.set("view", next.case.displayMode);
    history.replaceState(null, "", location.pathname + (params.size ? `#${params}` : ""));
  }
  function openMode(mode: "guided" | "advanced") {
    if (editingBlocked) return;
    const current = session.getState().case;
    if (!current) return;
    viewTouched.current = true;
    const next = current.displayMode === mode ? session.getState() : session.update(setCaseMode(current, mode));
    setState(next); setStartOpen(false); setOrientation(null); showInvestigation(true); setError(""); writeLocation(next, true);
  }
  function updateInvestigation(value: DiagnosticCase) {
    viewTouched.current = true;
    const next = session.update(value);
    setState(next); setError(""); writeLocation(next, latestView.current);
  }
  function replace(next: SessionState) {
    setInvestigationKey(key => key + 1);
    setStartOpen(false); setStartInput(false); setOrientation(null); setEvidenceReady(false); setExtensionHandoff(null);
    showInvestigation(false); viewTouched.current = true;
    setState(next); setError(""); setConsent(false);
    history.replaceState(null, "", location.pathname);
  }
  function startSample() {
    if (editingBlocked) return;
    setTutorialOpen(false);
    replace(session.createDemo("http")); setDraft(""); setInputOpen(false); setOrientation("source");
    requestAnimationFrame(() => heading.current?.focus());
  }
  function startAdvanced() {
    if (editingBlocked) return;
    if (!session.getState().case) setState(session.createDemo("http"));
    openMode("advanced");
    requestAnimationFrame(() => heading.current?.focus());
  }
  function openStart() {
    if (editingBlocked) return;
    if (extensionHandoff) {
      setExtensionHandoff(null);
      // Discard the whole untrusted handoff route, including any injected case/view.
      writeLocation(state, latestView.current);
    }
    setTutorialOpen(false); setStartOpen(true); setStartInput(false);
    requestAnimationFrame(() => document.getElementById("start-heading")?.focus());
  }
  function startOwnError() {
    if (editingBlocked) return;
    setTutorialOpen(false); setStartOpen(true); setStartInput(true);
    requestAnimationFrame(() => document.getElementById("error-input")?.focus());
  }
  function resumeCase() {
    if (editingBlocked) return;
    setTutorialOpen(false); setStartOpen(false); setStartInput(false);
    requestAnimationFrame(() => heading.current?.focus());
  }
  function inspectSource() {
    const source = document.querySelector<HTMLDetailsElement>(".evidence-detail .raw-source");
    if (!source) { setError("The source view is still opening. Please try again in a moment."); return; }
    source.open = true;
    const title = document.querySelector<HTMLElement>(".evidence-detail h3");
    title?.focus({ preventScroll: true }); title?.scrollIntoView({ block: matchMedia("(max-width: 760px)").matches ? "start" : "center" });
    setOrientation("check");
  }
  function acceptImport(preview: ImportPreview) {
    const next = session.intake(preview.text, { sourceLabel: preview.sourceLabel });
    replace(next); setDraft(primaryCapture(next.case));
    if (matchMedia("(max-width: 760px)").matches) setInputOpen(false);
    requestAnimationFrame(() => heading.current?.focus());
  }
  function acceptBrowserCapture(capture: BrowserCapture) {
    if (editingBlocked) return;
    replace(session.intakeBrowser(capture)); setDraft(""); setInputOpen(false);
    requestAnimationFrame(() => heading.current?.focus());
  }
  function acceptTelemetry(capture: TelemetryCapture) {
    if (editingBlocked) return;
    replace(session.intakeTelemetry(capture)); setDraft(""); setInputOpen(false);
    requestAnimationFrame(() => heading.current?.focus());
  }
  function acceptCodeContext(capture: CodeContextCapture) {
    if (editingBlocked) return;
    replace(session.intakeCodeContext(capture)); setDraft(""); setInputOpen(false);
    requestAnimationFrame(() => heading.current?.focus());
  }
  function acceptRepair(capture: RepairCapture) {
    if (editingBlocked) return;
    replace(session.intakeRepair(capture)); setDraft(""); setInputOpen(false);
    requestAnimationFrame(() => heading.current?.focus());
  }
  function appendRepair(capture: RepairCapture) {
    if (editingBlocked) return;
    const next = session.appendRepair(capture);
    setState(next); writeLocation(next, latestView.current);
  }
  function exportReport() {
    if (!state.case || editingBlocked) return;
    try {
      const report = buildDiagnosticReport(state.case);
      const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url; link.download = "whyscope-report.json"; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1_000);
      setError("");
    } catch { setError("This report could not be exported safely. The case has been kept; inspect its evidence and source permissions."); }
  }
  function clearTab() {
    if (editingBlocked || state.persistence !== "tab") return;
    const cleared = session.clear(); setDraft(""); draftEdited.current = true;
    replace(session.createDemo("http")); setInputOpen(false);
    if (cleared.notice) setError(cleared.notice);
    requestAnimationFrame(() => heading.current?.focus());
  }
  async function persist(remove = false) {
    if (restoringCase) return;
    setBusy(true); setError("");
    try {
      const next = await (remove ? session.remove() : session.save());
      setState(next);
      writeLocation(next, latestView.current);
      if (remove) { setConsent(false); setDraft(""); draftEdited.current = true; replace(session.createDemo("http")); if (next.notice) setError(next.notice); }
    } catch (cause) { setState(session.getState()); setError(cause instanceof Error ? cause.message : "The local save failed. Your case is still available in this tab."); }
    finally { setBusy(false); }
  }
  async function reloadSaved() {
    if (restoringCase) return;
    setBusy(true); setError("");
    try { const next = await session.reloadSaved({ discardChanges: reloadConsent }); setState(next); writeLocation(next, latestView.current); setReloadConsent(false); }
    catch (cause) { setState(session.getState()); setError(cause instanceof Error ? cause.message : "The saved copy could not be loaded. Your work is still here."); }
    finally { setBusy(false); }
  }
  const restoringCase = !handoffIntent && initialLocation.current.has("case") && !state.initialized;
  const persistenceBlocked = busy || restoringCase;
  const editingBlocked = persistenceBlocked || Boolean(state.pendingSaveId);
  const value = state.case;
  const architectureSample = value?.epistemicState === "simulated" && value.origin === "fixture" && value.dataSources.some(source => source.origin === "fixture" && source.label === "AUTHORED SIMULATED architecture fixture");
  const browserCaptured = value?.dataSources.some(source => source.kind === "browser" && source.origin === "connector");
  const repairCaptured = Boolean(value?.repairVerifications?.length);
  const repairOutcome = useMemo(() => value && repairCaptured ? buildRepairView(value).outcome : null, [value, repairCaptured]);
  const codeCaptured = value?.evidence.some(evidence => evidence.codeContext !== undefined);
  const telemetryCaptured = value?.dataSources.some(source => source.kind === "telemetry");
  const connectorInputs = <><TelemetryPanel disabled={editingBlocked || !state.initialized} resetKey={investigationKey} onAccept={acceptTelemetry} /><CodeContextPanel disabled={editingBlocked || !state.initialized} resetKey={investigationKey} onAccept={acceptCodeContext} /><RepairVerificationPanel disabled={editingBlocked || !state.initialized} resetKey={investigationKey} onAccept={acceptRepair} /></>;
  const entryHeadingId = extensionHandoff ? "extension-import-heading" : tutorialOpen ? "tutorial-heading" : "start-heading";
  const hasGraph = useMemo(() => value ? buildEvidenceView(value).graphSupported : false, [value]);
  const evidenceWorkspace = value && <EvidenceBoundary key={value.id} fallback={<><p role="alert" className="error-message">The interactive evidence view could not load. Your source captures remain available below.</p>{investigating && <EvidenceReader value={value} />}</>}><Suspense fallback={<p role="status" className="restore-status">Opening the evidence workspace…</p>}><EvidenceWorkspace presentation={presentation} onPresentationChange={updatePresentation} value={value} compact={!investigating} onReady={evidenceDidMount} onStartCheck={orientation === "check" && !investigating && !editingBlocked ? () => openMode("guided") : undefined} /></Suspense></EvidenceBoundary>;
  return <>
    <a className="skip-link" href={startOpen ? `#${entryHeadingId}` : "#active-case"} onClick={event => { event.preventDefault(); const target = startOpen ? document.getElementById(entryHeadingId) : heading.current; target?.focus(); target?.scrollIntoView(); }}>{extensionHandoff ? "Skip to browser capture review" : tutorialOpen ? "Skip to tutorial" : startOpen ? "Skip to start" : "Skip to active case"}</a>
    <header className="site-header"><a className="brand" href="#" aria-label="WhyScope home" onClick={event => { event.preventDefault(); openStart(); }}><img className="brand-wordmark" src="/brand/whyscope-wordmark.svg" alt="WhyScope" width="154" height="30.25" /></a><span className="workspace-breadcrumb">Investigations <span aria-hidden="true">/</span> {extensionHandoff ? "Browser capture" : tutorialOpen ? "Tutorial" : startOpen ? "Get started" : "Current case"}</span>{(!startOpen || tutorialOpen) && <button className="start-link" type="button" disabled={editingBlocked} onClick={openStart}>Start</button>}<a href="#how-it-works" aria-expanded={helpOpen} onClick={event => { event.preventDefault(); setHelpOpen(!helpOpen); }}>How this works</a><span className="local-indicator">Local workspace</span></header>
    {helpOpen && <section className="help-panel" aria-label="How this works"><h2>Start with what you can inspect.</h2><p>WhyScope reads your supplied capture and keeps its source visible. A suggested check is a question for you, not an automatic action on your system. Confirming a captured symptom does not prove its cause or a repair.</p><p>Guided and Advanced share the same evidence and permissions. Examples stay Simulated throughout.</p><button type="button" onClick={() => setHelpOpen(false)}>Close explanation</button></section>}
    {extensionHandoff && <ExtensionImport request={extensionHandoff} disabled={editingBlocked} onAccept={acceptBrowserCapture} onCancel={openStart} />}
    {tutorialOpen && <Tutorial onExit={openStart} onInput={startOwnError} onExplore={!value ? startSample : undefined} onResume={value ? resumeCase : undefined} />}
    {startOpen && !tutorialOpen && !extensionHandoff && <StartScreen disabled={editingBlocked} onDemo={startSample} onTutorial={() => { if (!editingBlocked) { setHelpOpen(false); setTutorialOpen(true); } }} onInput={startOwnError} onAdvanced={startAdvanced} onBack={openStart} onResume={value ? resumeCase : undefined}
      input={startInput ? <><ImportPanel draft={draft} onDraft={text => { draftEdited.current = true; setDraft(text); }} onAccept={acceptImport} disabled={editingBlocked} resetKey={investigationKey} />{connectorInputs}</> : undefined} />}
    <main hidden={startOpen} inert={startOpen} className={`workbench ${investigating ? "is-investigating" : ""}`}>
      <aside className="intake-rail" aria-label="Start an investigation">
        <h2>Investigation workspace</h2>
        <p className="intro">Follow the evidence.</p>
        {investigating && <div className="investigation-context"><button type="button" onClick={() => { showInvestigation(false); viewTouched.current = true; writeLocation(state, false); }}>Back to initial triage</button><details><summary>Selected input</summary><pre tabIndex={0} aria-label="Selected input">{primaryCapture(value) || "No capture attached."}</pre></details></div>}
        <div className="input-dock">
        <button className="mobile-input-toggle" type="button" aria-label={inputOpen ? "Close input" : "Add an error"} aria-expanded={inputOpen} aria-controls="intake-content" onClick={() => setInputOpen(!inputOpen)}>{inputOpen ? "Close input" : "Add an error"}</button>
        <div id="intake-content" className="intake-content" hidden={!inputOpen}>
        {!startOpen && <><ImportPanel draft={draft} onDraft={text => { draftEdited.current = true; setDraft(text); }} onAccept={acceptImport} disabled={editingBlocked} resetKey={investigationKey} />{connectorInputs}</>}
        </div></div>
        <nav id="demo-picker" className="example-picker" aria-label="Choose a simulated example"><h2>Example investigations</h2>
          {demoCatalog.map(example => <button type="button" key={example.id} aria-label={example.title} aria-pressed={!architectureSample && value?.epistemicState === "simulated" && caseTitle(value) === example.title} onClick={() => { replace(session.createDemo(example.id)); setDraft(""); if (matchMedia("(max-width: 760px)").matches) heading.current?.scrollIntoView({ block: "start" }); }} disabled={editingBlocked}>
            <span className={`example-dot ${example.id}`} aria-hidden="true" /><span>{example.title}</span><small>{example.id === "connection" ? "One captured error" : example.id === "javascript" ? "Error + stack" : "Response + two events"}</small>
          </button>)}
          <button type="button" aria-label="Cross-layer sample" aria-pressed={architectureSample} disabled={editingBlocked} onClick={() => { replace(session.createArchitectureDemo()); setDraft(""); }}><span className="example-dot http" aria-hidden="true" /><span>Cross-layer sample</span><small>Authored · 4 declared layers</small></button>
          <p className="field-hint example-disclaimer">Simulated examples. Cross-layer data is authored; the other examples use a controlled app.</p>
        </nav>
        <details id="how-it-works" className="how-it-works"><summary>How WhyScope reads an error</summary><p>Recognition uses the text you provide. The cause stays unknown until evidence supports it. Reading supplied text does not contact a system. Opt-in local labs record their separate execution scope.</p><p>Connection, JavaScript and HTTP examples contain real output from intentionally triggered failures. The cross-layer sample is authored. All remain labeled Simulated.</p></details>
      </aside>
      <div className="case-column">
        {error && <div role="alert" className="error-message">{error}</div>}
        {value && <article id="active-case" className="case-sheet" aria-labelledby="fixture-heading">
          <header className="case-header"><div><div className="case-context"><span className={`badge ${value.epistemicState === "simulated" ? "simulated" : "derived"}`}>{value.epistemicState === "simulated" ? "Simulated" : repairCaptured ? "Repair verification" : codeCaptured ? "Code context" : telemetryCaptured ? "Local telemetry" : browserCaptured ? "Browser capture" : "User-supplied"}</span><span>{investigating ? "Investigation" : "Initial triage"}</span></div><h1 id="fixture-heading" ref={heading} tabIndex={-1}>{caseTitle(value)}</h1><p id="fixture-source" className="case-subtitle">{architectureSample ? "Authored simulated architecture · No live collection or verified cause." : value.epistemicState === "simulated" ? "Controlled capture · Explore the evidence and its limits." : repairCaptured ? "Controlled API regression · Actual before/after checks; production behavior unknown." : codeCaptured ? "Controlled JavaScript execution · Read-only revision and source context." : telemetryCaptured ? "Instrumented local experiment · Actual emitted records, intentional failure." : browserCaptured ? "Scoped extension capture. No past history or server internals." : "Classification from supplied text. No independent system access."}</p></div><p className="case-evidence-count">{value.evidence.length} {value.evidence.length === 1 ? "record" : "records"}<span>Root cause unknown</span></p></header>
          {repairOutcome && <p className="field-hint">Local repair scope: <strong>{repairOutcome}</strong>. The original capture below stays unchanged. <a href="#repair-verification" onClick={event => { event.preventDefault(); const section = document.getElementById("repair-verification"); section?.focus(); section?.scrollIntoView({ block: "start" }); }}>View the actual before/after comparison</a>.</p>}
          {restoringCase && <p role="status" className="restore-status">Opening the saved case…</p>}
          {orientation && !investigating && <section className="entry-guide" aria-label="Getting started with this case"><div><span className="badge">{orientation === "source" ? "Step 1 of 2" : "Step 2 of 2"}</span><h2>{orientation === "source" ? "Start with the captured error" : "Check what the capture tells you"}</h2><p>{orientation === "source" ? "Select a record in the canvas, then open its source. Every claim should lead back to evidence." : "Guided will ask one question at a time. Your answers describe this capture, not a proven root cause."}</p></div><div><button type="button" disabled={editingBlocked || (orientation === "source" && !evidenceReady)} aria-busy={orientation === "source" && !evidenceReady} onClick={orientation === "source" ? inspectSource : () => openMode("guided")}>{orientation === "source" ? "Show source evidence" : "Start the guided check"}</button><button type="button" className="guide-dismiss" onClick={() => setOrientation(null)}>Hide guide</button></div></section>}
          {!investigating && <>
            <Triage value={value} showNext={hasGraph || !getCasePlanObservationId(value)} />
            <section className="mode-entry" aria-label="Choose your investigation workflow"><div><button type="button" disabled={editingBlocked} onClick={() => openMode("guided")}>Continue in Guided</button><button type="button" disabled={editingBlocked} onClick={() => openMode("advanced")}>Open Advanced</button></div></section>
          </>}
          {(investigating || !hasGraph) && <Investigation key={investigationKey} variant={investigating ? "workspace" : "path"} value={value} onChange={updateInvestigation} disabled={editingBlocked} evidence={investigating && value.displayMode === "advanced" ? evidenceWorkspace : <EvidenceReader value={value} />} />}
          {!investigating && hasGraph && <><div className="triage-evidence-workspace">{evidenceWorkspace}</div><details className="original-capture"><summary>All original captures</summary><EvidenceReader value={value} /></details></>}

          <CodeContextSummary value={value} />
          <RepairVerificationSummary value={value} disabled={editingBlocked || !state.initialized} onAccept={appendRepair} />
          <AdvicePanel key={`advice-${investigationKey}`} value={value} disabled={editingBlocked} />
          <section className="case-data-actions" aria-label="Report and privacy"><div><h3>Report &amp; privacy</h3><p className="field-hint">Export a redacted JSON summary with evidence references. Raw captures are excluded; review before sharing. Downloaded copies remain on your device after case deletion.</p></div><div><button type="button" onClick={exportReport} disabled={editingBlocked}>Export redacted report</button>{state.persistence === "tab" && <button type="button" className="danger" onClick={clearTab} disabled={editingBlocked}>Clear this tab</button>}</div></section>
          <footer className="case-footer"><div><strong>{state.pendingSaveId ? "Save not confirmed" : state.persistence === "device" ? (state.dirty ? "Unsaved changes" : "Saved on this device") : "Available in this tab"}</strong><p className="field-hint">{state.persistence === "device" ? "Private local copy. Save changes before leaving. Delete it here before clearing your browser session." : state.storage === "memory" ? "Browser storage is unavailable. Reloading will lose this case." : "Kept in this browser tab, including reloads. Save a device copy for a durable case link."}</p></div>
            {state.persistence === "tab" && <label className="consent"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} disabled={persistenceBlocked} />Keep a private copy on this device until I delete it.</label>}
            <div className="save-actions"><button type="button" onClick={() => void persist()} disabled={persistenceBlocked || (state.persistence === "tab" && !consent && !state.pendingSaveId)}>{busy ? "Working…" : state.pendingSaveId ? "Retry save" : state.persistence === "device" ? "Save changes" : "Save a copy on this device"}</button>{(state.persistence === "device" || state.pendingSaveId) && <button className="danger" type="button" disabled={persistenceBlocked} onClick={() => void persist(true)}>{state.pendingSaveId ? "Discard pending save" : "Delete saved case"}</button>}</div>
            {(state.persistence === "device" || state.pendingSaveId) && <div className="reload-actions">{state.dirty && <label className="consent"><input type="checkbox" checked={reloadConsent} onChange={event => setReloadConsent(event.target.checked)} disabled={persistenceBlocked} />Discard my unsaved case changes when reloading.</label>}<button type="button" disabled={persistenceBlocked || (state.dirty && !reloadConsent)} onClick={() => void reloadSaved()}>Reload saved copy</button></div>}
            <p role="status" className="save-status">{busy ? "Updating your local case…" : state.notice ?? (state.initialized && state.connection === "offline" ? "The local save service is unavailable. You can continue investigating in this tab." : "No account or cloud upload.")}</p>
          </footer>
        </article>}
      </div>
    </main>
    <footer className="site-footer"><span>Evidence first. Unknowns stay visible.</span><span>No hidden access. No automatic repairs.</span></footer>
  </>;
}
