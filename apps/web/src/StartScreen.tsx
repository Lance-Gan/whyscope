import type { ReactNode } from "react";
import { HomeEvidencePreview } from "./HomeEvidencePreview.tsx";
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
  sampleDisabled?: boolean;
  sampleNote?: string;
  input?: ReactNode;
  onBack: () => void;
  disabled: boolean;
}

/** A focused entry into the existing case workflow; no separate case state. */
export function StartScreen({ onTutorial, onDemo, onInput, onAdvanced, onResume, onTour, tourLabel, tourDisabled, tourNote, sampleDisabled, sampleNote, input, onBack, disabled }: Props) {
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
              <p>Trace website errors back to their evidence. Separate what happened from what still needs checking.</p>
            </header>
            <div className="start-actions">
              {onResume ? <button type="button" className="primary" onClick={onResume} disabled={disabled}>Return to current case <span aria-hidden="true">→</span></button>
                : <button type="button" className="primary" onClick={onDemo} disabled={disabled || sampleDisabled} aria-describedby="start-sample-note">Try a sample investigation <span aria-hidden="true">→</span></button>}
              <button type="button" onClick={onInput} disabled={disabled}>Use my own error</button>
            </div>
            <p className="start-reassurance" id="start-sample-note">{sampleNote ?? (onResume ? "Your evidence, answers and permissions stay with this case." : "Explore an authored sample. No upload or sign-in needed.")}</p>
            {onResume && <button type="button" className="start-text-button start-new-sample" onClick={onDemo} disabled={disabled || sampleDisabled} aria-describedby="start-sample-note">Try a sample investigation</button>}
          </div>
          <HomeEvidencePreview />
          <section className="start-learning" aria-label="Learn WhyScope">
            <h2>Learn by investigating</h2>
            <div className="start-learning-options"><div><button type="button" className="start-text-button" onClick={onTutorial} disabled={disabled}>Start the tutorial <span aria-hidden="true">↗</span></button><p>Practice one check in a safe example.</p></div>
              <div><button type="button" className="start-text-button" onClick={onTour} disabled={tourDisabled} aria-describedby="workspace-tour-note">{tourLabel} <span aria-hidden="true">↗</span></button><p id="workspace-tour-note">{tourNote ?? (onResume ? "Explore the controls in your current case." : "Find your way around the sample workspace.")}</p></div></div>
          </section>
        </div>
        <footer className="start-footer">
          <p>No automatic repairs. Causes stay unknown until supported by evidence.</p>
          <nav className="start-shortcuts" aria-label="Other investigation options">
            <button type="button" className="start-text-button" onClick={onAdvanced} disabled={disabled}>Open Advanced directly</button>
          </nav>
        </footer>
      </>}
    </div>
  </main>;
}
