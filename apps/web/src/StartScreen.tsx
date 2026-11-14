import type { ReactNode } from "react";
import "./StartScreen.css";

interface Props {
  onDemo: () => void;
  onInput: () => void;
  onAdvanced: () => void;
  onResume?: () => void;
  input?: ReactNode;
  onBack: () => void;
  disabled: boolean;
}

/** A focused entry into the existing case workflow; no separate case state. */
export function StartScreen({ onDemo, onInput, onAdvanced, onResume, input, onBack, disabled }: Props) {
  const enteringError = input !== undefined && input !== null && input !== false;
  return <main className={`start-screen${enteringError ? " start-screen-input" : ""}`} aria-labelledby="start-heading">
    <div className="start-content">
      {enteringError && <button type="button" className="start-back" onClick={onBack} disabled={disabled}>Back to start</button>}
      <header className="start-introduction">
        <h1 id="start-heading" tabIndex={-1}>{enteringError ? "Add your error" : "Start an investigation"}</h1>
        <p>{enteringError ? "Paste the message you see. Review it before starting your case." : "Turn an error into a clear next check."}</p>
      </header>
      {enteringError ? <div className="start-input">{input}</div> : <>
        <section className="start-sample" aria-labelledby="start-sample-heading">
          <div className="start-sample-copy">
            <span className="start-sample-label">Simulated sample</span>
            <h2 id="start-sample-heading">Investigate an HTTP 500</h2>
            <p>Read a captured error, then work through the next safe check.</p>
          </div>
          <div className="start-sample-action">
            <button type="button" className="primary" onClick={onDemo} disabled={disabled}>Try a sample investigation</button>
            <p>No upload or sign-in needed.</p>
          </div>
        </section>
        <div className="start-own-error">
          <button type="button" onClick={onInput} disabled={disabled}>Use my own error</button>
          <p>Paste a message or choose a small text log.</p>
        </div>
        <nav className="start-shortcuts" aria-label="Other investigation options">
          <button type="button" onClick={onAdvanced} disabled={disabled}>Open Advanced directly</button>
          {onResume && <button type="button" onClick={onResume} disabled={disabled}>Return to current case</button>}
        </nav>
      </>}
    </div>
  </main>;
}
