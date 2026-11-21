import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  answerDiagnosticStep,
  getCasePlanObservationId,
  getDiagnosticState,
  setCaseMode,
  undoDiagnosticStep,
  type DiagnosticCase,
  type DiagnosticState,
  type StepAnswer,
  type StepResult,
} from "@whyscope/diagnostic-core";

export interface InvestigationProps {
  value: DiagnosticCase;
  onChange: (next: DiagnosticCase) => void;
  disabled: boolean;
  evidence: ReactNode;
  variant?: "workspace" | "path";
}

const panels = ["Evidence", "Checks", "Hypotheses", "History"] as const;
type Panel = (typeof panels)[number];
const answerLabels: Record<StepAnswer, string> = { yes: "Yes", no: "No", unknown: "Not sure" };

function readPlan(value: DiagnosticCase): { plan: DiagnosticState | null; error: boolean } {
  try {
    const observationId = getCasePlanObservationId(value);
    return { plan: observationId ? getDiagnosticState(value, observationId) : null, error: false };
  } catch { return { plan: null, error: true }; }
}

/** Presentation and manual recording only: every canonical transition belongs to the core engine. */
export function Investigation({ value, onChange, disabled, evidence, variant = "workspace" }: InvestigationProps) {
  const id = useId();
  const tabButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const [panel, setPanel] = useState<Panel>("Evidence");
  // The parent remounts this component for a new investigation, but keeps it
  // mounted when the same working case becomes its explicitly saved copy.
  const [note, setNote] = useState("");
  const [technical, setTechnical] = useState<Record<string, boolean>>({});
  const [failure, setFailure] = useState<{ caseId: string; message: string } | null>(null);
  const { plan, error: invalidPlan } = readPlan(value);
  const observation = value.observations.find((item) => item.id === plan?.observationId);
  const simulated = observation?.epistemicState === "simulated";
  const answerSource = value.dataSources.find((source) => source.revokedAt === null && source.capabilities.includes("manual-report") && (
    (source.kind === "user-report" && source.origin === "manual" && source.epistemicState === "observed")
    || (simulated && source.epistemicState === "simulated" && ["fixture", "user-report"].includes(source.kind) && ["fixture", "manual"].includes(source.origin))
  ));
  const captureAvailable = Boolean(observation && observation.sourceIds.length > 0 && observation.sourceIds.every((sourceId) => {
    const source = value.dataSources.find((candidate) => candidate.id === sourceId);
    return source && source.revokedAt === null && source.kind !== "model" && source.origin !== "model";
  }));
  const sourceUnavailable = Boolean(plan && (!captureAvailable || !answerSource));
  const canRecord = !disabled && !sourceUnavailable && Boolean(plan && answerSource);
  const activeIds = new Set(plan?.activeResults.map((result) => result.id) ?? []);
  const isTechnical = (key: string) => technical[`${value.id}:${key}`] === true;

  function explanation(key: string, simple: ReactNode, detail: ReactNode) {
    const expanded = isTechnical(key);
    const contentId = `${id}-${key}-explanation`;
    return <div className="investigation-explanation">
      <div id={contentId}>{expanded ? detail : simple}</div>
      <button type="button" className="explanation-toggle" aria-controls={contentId} aria-pressed={expanded} onClick={() => setTechnical(previous => ({ ...previous, [`${value.id}:${key}`]: !expanded }))}>
        {expanded ? "Explain simply" : "Show technical details"}
      </button>
    </div>;
  }

  function changeMode(mode: DiagnosticCase["displayMode"]) {
    if (disabled || value.displayMode === mode) return;
    try { onChange(setCaseMode(value, mode)); setFailure(null); }
    catch { setFailure({ caseId: value.id, message: "The view could not be changed. The case and its history were kept." }); }
  }

  function answer(response: StepAnswer) {
    if (!canRecord || !plan?.nextStep || !answerSource) return;
    try {
      const next = answerDiagnosticStep(value, {
        observationId: plan.observationId, stepId: plan.nextStep.id, answer: response,
        sourceId: answerSource.id, recordedAt: new Date().toISOString(),
        resultId: `answer-${crypto.randomUUID()}`, verificationId: `verification-${crypto.randomUUID()}`,
        note,
      });
      onChange(next);
      setNote("");
      setFailure(null);
    } catch {
      setFailure({ caseId: value.id, message: "This answer could not be recorded. Keep the existing history, check the note length and source access, then try again." });
    }
  }

  function undo(result: StepResult) {
    if (!canRecord || !plan || !answerSource || !activeIds.has(result.id)) return;
    try {
      onChange(undoDiagnosticStep(value, {
        observationId: plan.observationId, targetResultId: result.id, sourceId: answerSource.id,
        recordedAt: new Date().toISOString(), resultId: `undo-${crypto.randomUUID()}`,
        note: "User requested an undo of this answer and its dependent checks. The prior records are retained.",
      }));
      setFailure(null);
    } catch {
      setFailure({ caseId: value.id, message: "This answer could not be undone. The original audit history was kept." });
    }
  }

  function selectPanel(next: Panel) { setPanel(next); }
  function navigateTabs(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === "ArrowRight" ? (index + 1) % panels.length
      : event.key === "ArrowLeft" ? (index + panels.length - 1) % panels.length
        : event.key === "Home" ? 0 : event.key === "End" ? panels.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    selectPanel(panels[next]!);
    tabButtons.current[next]?.focus();
  }

  function recordedAnswers() {
    if (!plan?.activeResults.length) return null;
    return <section className="recorded-answers" aria-label="Recorded answers">
      <h4>Recorded answers</h4>
      <p className="field-hint">Undo keeps the audit record and reopens this check. Later dependent answers become inactive.</p>
      <ol>{plan.activeResults.map(result => <li key={result.id}>
        <div><strong>{value.steps.find(step => step.id === result.stepId)?.question ?? "Recorded check"}</strong><span className="answer-label">{answerLabels[result.answer]}</span></div>
        <button type="button" disabled={!canRecord} onClick={() => undo(result)}>Undo answer {result.sequence}</button>
      </li>)}</ol>
    </section>;
  }

  function decisionPath() {
    if (!plan) return null;
    // Stored arrays need not be dependency-ordered. This is a display projection;
    // never reorder the canonical case or infer a new branch.
    const remaining = value.steps.filter(step => step.code.startsWith("diagnostic."));
    const steps: DiagnosticCase["steps"] = [];
    while (remaining.length > 0) {
      const index = remaining.findIndex(step => step.preconditions.every(condition => !remaining.some(candidate => candidate.id === condition.stepId)));
      if (index < 0) return null;
      steps.push(remaining.splice(index, 1)[0]!);
    }
    if (steps.length === 0) return null;
    return <section className="decision-path" aria-label="Diagnostic decision path">
      <div className="path-heading"><h3>Diagnostic path</h3><span>{plan.activeResults.length} of {steps.length} checks answered</span></div>
      <ol className="decision-steps">{steps.map((step, index) => {
        const result = plan.activeResults.find(answer => answer.stepId === step.id);
        const current = step.id === plan.nextStep?.id;
        const label = step.code.endsWith(".confirm-signal") ? "Match the symptom" : step.code.endsWith(".confirm-context") ? "Confirm the context" : step.question;
        return <li key={step.id} data-step-id={step.id} aria-label={step.question} className={result ? "complete" : current ? "current" : "pending"} aria-current={current ? "step" : undefined}>
          <span className="path-step-number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
          <div><strong title={step.question}>{label}</strong><span>{result ? `Answered: ${answerLabels[result.answer]}` : current ? "Inspect the capture below" : "Not reached"}</span></div>
        </li>;
      })}</ol>
      <p className="field-hint">A path through capture checks. These steps do not represent services or a proven cause.</p>
    </section>;
  }

  function checks() {
    const step = plan?.nextStep;
    return <div className="investigation-checks" data-tour="next-check">
      {!plan && <section className="guided-check no-plan" aria-label="No supported diagnostic check">
        <h3>{invalidPlan ? "This check history needs review" : "More evidence before a check"}</h3>
        <p>{invalidPlan ? "The saved checks could not be replayed safely. Inspect the retained evidence; no new outcome has been inferred." : "This capture does not establish a supported diagnostic pathway. Read the complete visible error and its context; do not guess the missing details."}</p>
        <p className="muted">No checks, answers or verification results have been invented.</p>
      </section>}
      {step && <section className="guided-check" aria-label="Current diagnostic check">
        <header className="check-header"><span className="check-number">Check {plan.activeResults.length + 1} of {value.steps.filter(item => item.code.startsWith("diagnostic.")).length}</span><span className="badge">Read-only inspection</span></header>
        <h3 id={variant === "path" ? "fixture-check" : undefined}>{step.question}</h3>
        <div className="check-rationale">{explanation(step.id,
          <p>{step.preconditions.length === 0 ? "First, compare the reported error with the capture already here. A matching symptom tells us what happened, but not what caused it." : "Now check that the same capture belongs to the operation and environment you meant to investigate. Similar errors can come from different situations."}</p>,
          <><p>{step.rationale}</p><dl className="technical-facts"><dt>Check</dt><dd><code>{step.code}</code></dd><dt>Based on</dt><dd>{step.basisRefs.map(reference => `${reference.kind}: ${reference.id}`).join(", ")}</dd><dt>Preconditions</dt><dd>{step.preconditions.length ? step.preconditions.map(condition => `${condition.stepId} = ${condition.answer}`).join(", ") : "No prior answer required"}</dd></dl></>,
        )}</div>
        <div className="check-action"><h4>What to do</h4><p>{step.userAction}</p></div>
        <label className="check-note" htmlFor={`${id}-note`}>Check note (optional)</label>
        <textarea id={`${id}-note`} value={note} onChange={event => setNote(event.target.value)} rows={3} maxLength={8192} disabled={!canRecord} aria-describedby={`${id}-note-hint`} placeholder="What can you see in the existing capture?" />
        <p id={`${id}-note-hint`} className="field-hint">Notes are redacted when recorded. Keep secrets out; choose Not sure when the capture is incomplete.</p>
        <div className="check-answers" role="group" aria-label="Record your answer">{(["yes", "no", "unknown"] as const).map(response => <button type="button" key={response} onClick={() => answer(response)} disabled={!canRecord}>{answerLabels[response]}</button>)}</div>
        <p className="field-hint">This records your inspection of existing evidence. It does not contact the system or test a repair.</p>
      </section>}
      {plan && !step && <section className={`check-outcome ${plan.scopedOutcome}`} aria-label="Current capture outcome" aria-live="polite">
        <span className="badge">{value.epistemicState === "simulated" ? "Simulated outcome" : "User-reported outcome"}</span>
        <h3>{plan.scopedOutcome === "verified" ? "Capture check confirmed" : "Capture remains unresolved"}</h3>
        {explanation("outcome",
          <p>{plan.scopedOutcome === "verified" ? "Your answers confirm that the reported symptom and its context match this capture. The cause remains unknown; this capture check does not test a repair." : "Your answers do not establish both the symptom and its context. Keep the uncertainty visible, or undo an answer to review the existing capture again."}</p>,
          <><p>{plan.scope}</p><p>Current scoped outcome: <strong>{plan.scopedOutcome}</strong>. This outcome is reconstructed from the active answers; it does not establish a root cause or a successful fix.</p></>,
        )}
      </section>}
      {recordedAnswers()}
    </div>;
  }

  function hypotheses() {
    return <section className="hypothesis-list" aria-label="Diagnostic hypotheses">
      <h3>Hypotheses</h3><p className="field-hint">Possible interpretations stay separate from observed facts. Supported does not mean proven cause.</p>
      {value.hypotheses.length === 0 && <p>No hypothesis is established by this capture. Missing context remains unknown.</p>}
      {value.hypotheses.map(hypothesis => <article key={hypothesis.id}>
        <header className="section-heading"><h4>{hypothesis.status === "supported" ? "Supported by current answers" : hypothesis.status === "refuted" ? "Refuted by current answers" : "Still open"}</h4><span className="badge">{hypothesis.epistemicState}</span></header>
        <p>{hypothesis.statement}</p>
        {explanation(hypothesis.id,
          <p>{hypothesis.status === "supported" ? "The active answers support this narrow reading of the capture. They do not tell us why the failure happened." : hypothesis.status === "refuted" ? "At least one active answer disagrees with this reading. Keep the original evidence while checking the mismatch." : "The available answers have not settled this reading of the capture."}</p>,
          <dl className="technical-facts"><dt>Supporting records</dt><dd>{hypothesis.supports.map(reference => `${reference.kind}: ${reference.id}`).join(", ") || "None"}</dd><dt>Refuting records</dt><dd>{hypothesis.refutes.map(reference => `${reference.kind}: ${reference.id}`).join(", ") || "None"}</dd><dt>Predicted checks</dt><dd>{hypothesis.predictedChecks.join(", ") || "None"}</dd></dl>,
        )}
      </article>)}
    </section>;
  }

  function history() {
    return <section className="audit-history" aria-label="Diagnostic history">
      <h3>History</h3><p className="field-hint">Answers and undo events are kept in order. Historical verification records do not override the current active answers. Times are UTC.</p>
      {value.stepResults.length === 0 && <p>No answers have been recorded.</p>}
      <ol>{value.stepResults.map(result => <li key={result.id} className={`audit-entry ${activeIds.has(result.id) ? "active" : "historical"}`}>
        <header className="section-heading"><h4>{result.action === "answer" ? `Answer ${result.sequence} · ${answerLabels[result.answer]}` : `Undo ${result.sequence}`}</h4><span className="badge">{result.epistemicState}</span></header>
        <p>{value.steps.find(step => step.id === result.stepId)?.question ?? "Recorded diagnostic check"}</p>
        <p className="audit-status">{result.action === "undo" ? "Undo recorded; previous answers remain in the audit." : activeIds.has(result.id) ? "Active answer" : "Historical answer · no longer active"}</p>
        {result.note && <p className="audit-note">{result.note}</p>}
        {explanation(result.id,
          <p>{result.action === "undo" ? "This removed an answer and any checks that depended on it from the current result. It did not erase their records." : "This is a named manual report of what was visible in the capture, not independent instrumentation."}</p>,
          <dl className="technical-facts"><dt>Recorded at</dt><dd>{result.createdAt}</dd><dt>Event time</dt><dd>{result.occurredAt ?? "Unknown"}</dd><dt>Source</dt><dd>{result.sourceIds.map(sourceId => value.dataSources.find(source => source.id === sourceId)?.label ?? sourceId).join(", ")}</dd><dt>Origin</dt><dd>{result.origin}</dd><dt>Record ID</dt><dd>{result.id}</dd>{result.action === "undo" && <><dt>Undo target</dt><dd>{result.targetResultId}</dd></>}</dl>,
        )}
        {activeIds.has(result.id) && <button type="button" onClick={() => undo(result)} disabled={!canRecord}>Undo answer {result.sequence}</button>}
      </li>)}</ol>
      {value.verifications.length > 0 && <div className="verification-history"><h4>Scoped outcome records</h4>{value.verifications.map(verification => <details key={verification.id}>
        <summary>Historical record · {verification.outcome === "verified" ? "capture check confirmed at that point" : "unresolved at that point"}</summary>
        <p>{verification.observedOutcome}</p><p className="field-hint">{verification.createdAt} · {verification.epistemicState}</p><p>{verification.scope}</p><ul>{verification.limitations.map(limit => <li key={limit}>{limit}</li>)}</ul>
      </details>)}</div>}
    </section>;
  }

  return <section className={`investigation ${value.displayMode} ${variant === "path" ? "path-investigation" : ""}`} aria-label="Investigation workspace">
    {variant !== "path" && <header className="investigation-toolbar"><div><h3>{value.displayMode === "guided" ? "Guided Diagnosis" : "Advanced Investigation"}</h3><p className="field-hint">One case. Evidence and progress stay with you.</p></div>
      <div className="investigation-mode-switch" role="group" aria-label="Investigation mode">
        <button type="button" data-tour="mode-guided" aria-pressed={value.displayMode === "guided"} disabled={disabled} onClick={() => changeMode("guided")}>Guided Diagnosis</button>
        <button type="button" data-tour="mode-advanced" aria-pressed={value.displayMode === "advanced"} disabled={disabled} onClick={() => changeMode("advanced")}>Advanced Investigation</button>
      </div>
    </header>}
    <div className="investigation-summary"><span>{plan?.activeResults.length ?? 0} active {plan?.activeResults.length === 1 ? "answer" : "answers"}</span><span>Root cause: unknown</span><span>{value.epistemicState === "simulated" ? "Simulated evidence" : "User-supplied evidence"}</span></div>
    {failure?.caseId === value.id && <p role="alert" className="error-message">{failure.message}</p>}
    {sourceUnavailable && <p role="status" className="source-unavailable">A capture source is revoked or no eligible manual-report source is available. Retained evidence and history remain readable; new answers are disabled.</p>}
    {variant !== "path" && value.displayMode === "advanced" && <div className="investigation-tabs" role="tablist" aria-label="Investigation panels">{panels.map((name, index) => <button type="button" role="tab" key={name} data-tour={name === "Evidence" ? "panel-evidence" : undefined} id={`${id}-tab-${name}`} aria-controls={`${id}-panel-${name}`} aria-selected={panel === name} tabIndex={panel === name ? 0 : -1} ref={button => { tabButtons.current[index] = button; }} onClick={() => selectPanel(name)} onKeyDown={event => navigateTabs(event, index)}>{name}</button>)}</div>}
    {variant === "path" || value.displayMode === "guided" ? <><div className="investigation-body"><div>{decisionPath()}{checks()}</div>{evidence}</div></>
      : <>
        {/* Keep the measured canvas while visiting other Advanced tabs. Guided
            and path views still unmount it, and fresh case props remain live. */}
        <div key="Evidence" className="investigation-panel" role="tabpanel" id={`${id}-panel-Evidence`} aria-labelledby={`${id}-tab-Evidence`} hidden={panel !== "Evidence"} inert={panel !== "Evidence"} tabIndex={panel === "Evidence" ? 0 : -1}>{evidence}</div>
        {panel !== "Evidence" && <div key={panel} className="investigation-panel" role="tabpanel" id={`${id}-panel-${panel}`} aria-labelledby={`${id}-tab-${panel}`} tabIndex={0}>{panel === "Checks" ? checks() : panel === "Hypotheses" ? hypotheses() : history()}</div>}
      </>}
    <details className="permissions-panel"><summary>Sources &amp; permissions</summary><p className="field-hint">These permissions are read-only here. Switching views does not grant access or change retention.</p>
      {value.dataSources.length === 0 && <p>No data source is attached.</p>}
      {value.dataSources.map(source => <section key={source.id} aria-label={`Permissions for ${source.label}`}><h4>{source.label}</h4><dl className="technical-facts"><dt>Provenance</dt><dd>{source.epistemicState}</dd><dt>Consent</dt><dd>{source.consent}</dd><dt>Capabilities</dt><dd>{source.capabilities.join(", ") || "None"}</dd><dt>Retention</dt><dd>{source.retention}</dd><dt>Scope</dt><dd>{source.scope}</dd><dt>Revoked</dt><dd>{source.revokedAt ?? "No"}</dd></dl></section>)}
    </details>
  </section>;
}
