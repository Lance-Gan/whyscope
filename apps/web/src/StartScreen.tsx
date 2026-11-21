import type { ReactNode } from "react";
import "./StartScreen.css";

interface Props {
  onTutorial: () => void;
  onDemo: () => void;
  onInput: () => void;
  onAdvanced: () => void;
  onResume?: () => void;
  onTour: () => void;
  tourLabel: string;
  tourDisabled: boolean;
  tourNote?: string;
  input?: ReactNode;
  onBack: () => void;
  disabled: boolean;
}

/** A focused entry into the existing case workflow; no separate case state. */
export function StartScreen({ onTutorial, onDemo, onInput, onAdvanced, onResume, onTour, tourLabel, tourDisabled, tourNote, input, onBack, disabled }: Props) {
  const enteringError = input !== undefined && input !== null && input !== false;
  return <main className={`start-screen${enteringError ? " start-screen-input" : ""}`} aria-labelledby="start-heading">
    <div className="start-content">
      {enteringError && <button type="button" className="start-back" onClick={onBack} disabled={disabled}>Back to start</button>}
      {enteringError ? <>
        <header className="start-introduction">
          <h1 id="start-heading" tabIndex={-1}>Add your error</h1>
          <p>Paste the message you see. Review it before starting your case.</p>
        </header>
        <div className="start-input">{input}</div>
      </> : <>
        <div className="start-welcome">
          <div className="start-purpose">
            <header className="start-introduction">
              <p className="start-eyebrow">Web error investigation</p>
              <h1 id="start-heading" tabIndex={-1}>Understand the error.<br />Know what to check next.</h1>
              <p>WhyScope helps you investigate website errors, follow the captured evidence, and choose your next check.</p>
            </header>
            <div className="start-actions">
              <button type="button" className="primary" onClick={onTutorial} disabled={disabled}>Start the tutorial <span aria-hidden="true">→</span></button>
              <button type="button" onClick={onInput} disabled={disabled}>Use my own error</button>
            </div>
            <p className="start-reassurance">New here? Learn by trying a safe example.<br />No upload or sign-in needed.</p>
            <button type="button" className="start-text-button start-skip" onClick={onDemo} disabled={disabled}>Try a sample investigation</button>
            <div className="start-tour-entry"><button type="button" className="start-text-button" onClick={onTour} disabled={tourDisabled} aria-describedby="workspace-tour-note">{tourLabel}</button><p id="workspace-tour-note" className="field-hint">{tourNote ?? (onResume ? "Explore the controls in your current case. Your work stays with you." : "Uses an authored simulated investigation; no upload or sign-in.")}</p></div>
          </div>
          <section className="start-learning" aria-labelledby="start-learning-heading">
            <div className="start-learning-heading">
              <span className="start-sample-label">Simulated sample</span>
              <h2 id="start-learning-heading">Your first investigation</h2>
              <p>A website returns HTTP 500. Where do you start?</p>
            </div>
            <ol className="start-learning-path">
              <li><span className="start-step-number" aria-hidden="true">01</span><div><h3>Read the capture</h3><p>See the original error and where it came from.</p></div></li>
              <li><span className="start-step-number" aria-hidden="true">02</span><div><h3>Try a guided check</h3><p>Answer one question using the evidence in front of you.</p></div></li>
              <li><span className="start-step-number" aria-hidden="true">03</span><div><h3>Find the next step</h3><p>Separate what you know from a cause that is still unknown.</p></div></li>
            </ol>
          </section>
        </div>
        <footer className="start-footer">
          <p>No automatic repairs. Causes stay unknown until supported by evidence.</p>
          <nav className="start-shortcuts" aria-label="Other investigation options">
            <button type="button" className="start-text-button" onClick={onAdvanced} disabled={disabled}>Open Advanced directly</button>
            {onResume && <button type="button" className="start-text-button" onClick={onResume} disabled={disabled}>Return to current case</button>}
          </nav>
        </footer>
      </>}
    </div>
  </main>;
}
