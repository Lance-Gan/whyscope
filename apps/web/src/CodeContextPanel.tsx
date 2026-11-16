import { useEffect, useId, useRef, useState } from "react";
import { MAX_CODE_CONTEXT_BYTES, previewCodeContextCapture, type CodeContextCapture } from "@whyscope/diagnostic-core";
import { requestLocalCapture } from "./local-capture.ts";
import "./TelemetryPanel.css";

interface Props { disabled: boolean; resetKey: number; onAccept: (capture: CodeContextCapture) => void }

export function CodeContextPanel({ disabled, resetKey, onAccept }: Props) {
  const id = useId();
  const pending = useRef<AbortController | null>(null);
  const [permission, setPermission] = useState(false);
  const [sourceMap, setSourceMap] = useState<"present" | "missing">("present");
  const [preview, setPreview] = useState<ReturnType<typeof previewCodeContextCapture> | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [running, setRunning] = useState(false);
  const [failure, setFailure] = useState("");
  useEffect(() => {
    pending.current?.abort(); pending.current = null;
    setPermission(false); setPreview(null); setReviewed(false); setRunning(false); setFailure("");
    return () => { pending.current?.abort(); pending.current = null; };
  }, [resetKey]);
  useEffect(() => {
    if (disabled) { pending.current?.abort(); pending.current = null; setRunning(false); }
  }, [disabled]);
  async function run() {
    if (disabled || !permission || pending.current) return;
    const controller = new AbortController(); pending.current = controller;
    const timeout = setTimeout(() => controller.abort(), 20_000);
    setRunning(true); setPreview(null); setReviewed(false); setFailure("");
    try {
      const capture = await requestLocalCapture("/api/code-context/demo", { permission: "read-controlled-repository", sourceMap }, MAX_CODE_CONTEXT_BYTES, controller.signal);
      const next = previewCodeContextCapture(capture);
      if (pending.current === controller) setPreview(next);
    } catch {
      if (pending.current === controller) setFailure("Code context is unavailable or was rejected. Check that the local service and Git are available, then retry. Your current case is unchanged.");
    } finally {
      clearTimeout(timeout);
      if (pending.current === controller) { pending.current = null; setRunning(false); }
    }
  }
  function accept() {
    if (!preview || !permission || !reviewed || disabled || running) return;
    try { onAccept(preview.capture); }
    catch { setFailure("The code context could not be added safely. Your current case is unchanged."); }
  }
  return <details className="telemetry-panel code-context-panel">
    <summary>Code &amp; release context</summary>
    <p>Trace controlled JavaScript errors back to their source and Git revision. This demo creates a temporary repository and runs only the shipped example code.</p>
    <p className="field-hint">Repository inspection is read-only. Your repositories and remotes are not opened. A nearby release is a correlation, not a proven cause.</p>
    <label className="consent"><input type="checkbox" checked={permission} disabled={disabled || running} onChange={event => { setPermission(event.target.checked); setPreview(null); setReviewed(false); }} />Allow read-only access to the temporary demo repository.</label>
    <label htmlFor={`${id}-map`}>Source map availability</label>
    <select id={`${id}-map`} value={sourceMap} disabled={disabled || running} onChange={event => { setSourceMap(event.target.value as "present" | "missing"); setPreview(null); setReviewed(false); }}>
      <option value="present">Use the matching build's source map</option>
      <option value="missing">Source map unavailable</option>
    </select>
    <button type="button" disabled={disabled || running || !permission} onClick={() => void run()}>{running ? "Reading local code context…" : "Run code context demo"}</button>
    {running && <p role="status" className="field-hint">Recording controlled failures and reading their revision and source map…</p>}
    {failure && <p role="alert" className="error-message">{failure}</p>}
    {preview && <section className="telemetry-review" aria-label="Code context review">
      <h3>Review code context</h3>
      <pre tabIndex={0} aria-label="Redacted code context preview">{preview.text}</pre>
      <ul>{preview.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
      <p className="field-hint">The source excerpt and commit identify this local experiment. They do not establish a production deployment, root cause or verified repair.</p>
      <label className="consent"><input type="checkbox" checked={reviewed} disabled={disabled} onChange={event => setReviewed(event.target.checked)} />I reviewed this code context and want to start a new case.</label>
      <div className="telemetry-actions"><button type="button" onClick={() => { setPreview(null); setReviewed(false); }}>Discard code preview</button><button type="button" disabled={disabled || running || !permission || !reviewed} onClick={accept}>Investigate reviewed code context</button></div>
    </section>}
  </details>;
}
