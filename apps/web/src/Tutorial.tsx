import { useEffect, useId, useRef, useState } from "react";
import {
  answerDiagnosticStep, createDemoCase, getCasePlanObservationId, getDiagnosticState,
  type StepAnswer,
} from "@whyscope/diagnostic-core";
import "./Tutorial.css";

interface Props {
  onExit: () => void;
  onInput: () => void;
  onExplore?: () => void;
  onResume?: () => void;
}

const answerLabels: Record<StepAnswer, string> = { yes: "Yes", no: "No", unknown: "Not sure" };
const stages = ["Inspect", "Check", "Next step"] as const;

function practiceCase() {
  return createDemoCase("http", {
    caseId: `tutorial-${crypto.randomUUID()}`, ownerId: "tutorial-local",
    retention: "session", recordedAt: new Date().toISOString(),
  });
}

/** An ephemeral practice case. Only explicit answers invoke the existing engine. */
export function Tutorial({ onExit, onInput, onExplore, onResume }: Props) {
  const [value, setValue] = useState(practiceCase);
  const [stage, setStage] = useState<0 | 1 | 2>(0);
  const [captureOpened, setCaptureOpened] = useState(false);
  const [failure, setFailure] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const rawCapture = useRef<HTMLPreElement>(null);
  const captureId = useId();
  const observationId = getCasePlanObservationId(value)!;
  const plan = getDiagnosticState(value, observationId);
  const observation = value.observations.find(item => item.id === observationId)!;
  const evidence = value.evidence.find(item => observation.evidenceIds.includes(item.id))!;
  const sources = value.dataSources.filter(source => evidence.sourceIds.includes(source.id));
  const answerSource = value.dataSources.find(source => source.revokedAt === null
    && source.capabilities.includes("manual-report") && source.epistemicState === "simulated"
    && ["fixture", "user-report"].includes(source.kind) && ["fixture", "manual"].includes(source.origin));

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    if (stage === 0 || !matchMedia("(max-width: 700px)").matches) window.scrollTo({ top: 0 });
    else heading.current?.scrollIntoView({ block: "start" });
  }, [stage, value.id]);

  function restart() {
    setValue(practiceCase()); setStage(0); setCaptureOpened(false); setFailure("");
  }

  function answer(response: StepAnswer) {
    if (!plan.nextStep || !answerSource) return;
    try {
      const next = answerDiagnosticStep(value, {
        observationId, stepId: plan.nextStep.id, answer: response, sourceId: answerSource.id,
        recordedAt: new Date().toISOString(), resultId: `answer-${crypto.randomUUID()}`,
        verificationId: `verification-${crypto.randomUUID()}`, note: "Tutorial practice: manual inspection of the simulated capture.",
      });
      setValue(next); setStage(2); setFailure("");
    } catch {
      setFailure("This practice answer could not be recorded. Your existing case is unchanged. You can restart the tutorial.");
    }
  }

  function capture() {
    return <section className="tutorial-capture" aria-label="Tutorial source evidence">
      <div className="tutorial-capture-heading"><h2>Original capture</h2><span className="badge simulated">Simulated</span></div>
      <pre ref={rawCapture} tabIndex={0} aria-label="Tutorial raw capture">{evidence.content}</pre>
      <details className="tutorial-provenance"><summary>Where this evidence came from</summary>
        <dl><dt>Source</dt><dd>{sources.map(source => source.label).join(", ")}</dd>
          <dt>Collected</dt><dd>{evidence.collectedAt}</dd><dt>Event time</dt><dd>{evidence.occurredAt ?? "Unknown"}</dd>
          <dt>Evidence ID</dt><dd>{evidence.id}</dd><dt>Provenance</dt><dd>{evidence.epistemicState}</dd></dl>
      </details>
    </section>;
  }

  return <main className="tutorial" aria-labelledby="tutorial-heading">
    <div className="tutorial-container">
      <nav className="tutorial-navigation" aria-label="Tutorial navigation">
        <button type="button" onClick={onExit}>Back to home</button>
        <button type="button" onClick={restart}>Restart tutorial</button>
      </nav>
      <div className="tutorial-eyebrow"><span>Learn WhyScope</span><span className="badge simulated">Simulated practice</span></div>
      <ol className="tutorial-progress" aria-label="Tutorial progress">{stages.map((label, index) => <li key={label} aria-current={stage === index ? "step" : undefined}><span aria-hidden="true">{index + 1}</span>{label}</li>)}</ol>
      <header className="tutorial-introduction">
        <p className="tutorial-step-count">Step {stage + 1} of 3</p>
        <h1 id="tutorial-heading" ref={heading} tabIndex={-1}>{stage === 0 ? "Start with what actually happened." : stage === 1 ? "Answer one question from the evidence." : "Know what to check next."}</h1>
        <p>{stage === 0 ? "A web request failed. Before guessing a cause, open the captured response and look for its status code." : stage === 1 ? "Compare the question with the capture. Choose Not sure when it does not give you enough information." : "Your answer determines the next check. It does not prove why the request failed."}</p>
      </header>
      {failure && <p role="alert" className="error-message">{failure}</p>}
      {stage === 0 && <>
        <section className="tutorial-scenario" aria-label="Practice scenario"><div><span className="tutorial-scenario-label">The example</span><h2>An API returned HTTP 500</h2><p>HTTP 500 means the server returned an error. The capture is the starting point, not an explanation of the cause.</p></div>
          <button type="button" className="primary" aria-expanded={captureOpened} aria-controls={captureId} onClick={() => {
            setCaptureOpened(true);
            requestAnimationFrame(() => { rawCapture.current?.focus({ preventScroll: true }); rawCapture.current?.scrollIntoView({ block: "center" }); });
          }}>Open the sample capture</button>
        </section>
        <div id={captureId} hidden={!captureOpened}>{captureOpened && capture()}</div>
        <div className="tutorial-actions"><button type="button" className="primary" disabled={!captureOpened} onClick={() => setStage(plan.nextStep ? 1 : 2)}>Continue to the check</button><p>{captureOpened ? "Find the status in the original capture, then continue." : "Open the capture to begin."}</p></div>
      </>}
      {stage === 1 && plan.nextStep && <div className="tutorial-check-layout">
        {capture()}
        <section className="tutorial-question" aria-label="Tutorial diagnostic check">
          <span className="tutorial-scenario-label">Read-only check · {plan.activeResults.length + 1} of {value.steps.length}</span>
          <h2>{plan.nextStep.question}</h2><p>{plan.nextStep.userAction}</p>
          <div className="tutorial-answers" role="group" aria-label="Record your practice answer">{(["yes", "no", "unknown"] as const).map(response => <button key={response} type="button" disabled={!answerSource} onClick={() => answer(response)}>{answerLabels[response]}</button>)}</div>
          <p className="tutorial-hint">This records your reading of the sample. It does not run a test against a website.</p>
          <button type="button" className="tutorial-text-action" onClick={() => setStage(0)}>Back to the capture</button>
        </section>
      </div>}
      {stage === 2 && <>
        <section className="tutorial-result" aria-label="Practice result">
          <span className="tutorial-scenario-label">From your practice answers</span>
          <ul className="tutorial-answer-records">{plan.activeResults.map(result => <li key={result.id}><span>{value.steps.find(step => step.id === result.stepId)?.question}</span><strong>{answerLabels[result.answer]}</strong></li>)}</ul>
          <h2>{plan.nextStep ? "Next: confirm the context" : plan.scopedOutcome === "verified" ? "The capture check is confirmed" : "The capture remains unresolved"}</h2>
          <p>{plan.nextStep ? plan.nextStep.question : plan.scopedOutcome === "verified" ? "Your answers match the symptom and context to this sample. The root cause is still unknown, and no repair has been tested." : "Your answers do not establish the symptom and context together. Keep that uncertainty visible; inspect the source again before drawing a conclusion."}</p>
          {plan.nextStep && <button type="button" className="primary" onClick={() => setStage(1)}>Try the next check</button>}
          <p className="tutorial-limit">Root cause: unknown. A matching error is a clue, not proof of its cause.</p>
        </section>
        <section className="tutorial-handoff" aria-label="After the tutorial"><h2>Bring this approach to your investigation.</h2><p>Inspect the source, answer a narrow question, then follow the next check. Guided takes you one question at a time; Advanced connects the same evidence in a canvas and timeline.</p>
          <div className="tutorial-handoff-actions">{onResume && <button type="button" className="primary" onClick={onResume}>Return to current case</button>}<button type="button" className={onResume ? undefined : "primary"} onClick={onInput}>Use my own error</button>{onExplore && <button type="button" onClick={onExplore}>Explore a fresh sample</button>}</div>
          <p className="tutorial-hint">Practice answers are discarded when you leave. A fresh sample starts with no answers.</p>
        </section>
      </>}
      <p className="tutorial-privacy">Practice only · Nothing is uploaded or saved. Your existing case stays unchanged.</p>
    </div>
  </main>;
}
