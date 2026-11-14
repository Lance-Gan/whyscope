import { useMemo, useState } from "react";
import { requestLiveAdvice, type DiagnosticCase } from "@whyscope/diagnostic-core";

/** Availability disclosure only. Live providers and test mocks are not connected. */
export function AdvicePanel({ value, disabled }: { value: DiagnosticCase; disabled: boolean }) {
  const [requested, setRequested] = useState(false);
  const response = useMemo(() => requested ? requestLiveAdvice(value) : null, [requested, value]);
  return <details className="advice-panel">
    <summary>AI assistance</summary>
    <p className="field-hint">Optional AI explanations are not connected. Your investigation works with the existing diagnostic rules.</p>
    <button type="button" onClick={() => setRequested(true)} disabled={disabled}>Request AI explanation</button>
    {response && <section aria-label="AI availability and diagnostic fallback">
      <h4>Live AI is unavailable</h4>
      <p role="status">No provider is connected. No capture was sent and no model response was generated.</p>
      <span className="badge">Rule-based guidance · not AI</span>
      <h5>Existing diagnostic explanation</h5><p>{response.explanation}</p>
      {response.nextCheck && <div className="advice-next-check"><h5>Next safe check</h5><p>{response.nextCheck.question}</p><p className="field-hint">{response.nextCheck.userAction}</p></div>}
      <ul>{response.unknowns.map(item => <li key={item}>{item}</li>)}</ul>
      {response.warnings.length > 0 && <ul className="field-hint">{response.warnings.map(item => <li key={item}>{item}</li>)}</ul>}
    </section>}
  </details>;
}
