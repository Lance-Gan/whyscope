import { useEffect, useId, useRef, useState } from "react";
import { MAX_REPAIR_CAPTURE_BYTES, previewRepairCapture, type RepairCapture } from "@whyscope/diagnostic-core";
import { requestLocalCapture } from "./local-capture.ts";
import "./TelemetryPanel.css";

interface Props { disabled: boolean; resetKey: string | number; append?: boolean; onAccept: (capture: RepairCapture) => void }

/** A local experiment is always opt-in; a preview never changes the active case. */
export function RepairVerificationPanel({ disabled, resetKey, append = false, onAccept }: Props) {
  const id = useId();
  const pending = useRef<AbortController | null>(null);
  const [permission, setPermission] = useState(false);
  const [change, setChange] = useState<"fix" | "none">("fix");
  const [preview, setPreview] = useState<ReturnType<typeof previewRepairCapture> | null>(null);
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
    const timeout = setTimeout(() => controller.abort(), 25_000);
    setRunning(true); setPreview(null); setReviewed(false); setFailure("");
    try {
      const capture = await requestLocalCapture("/api/verification/demo", { permission: "run-controlled-verification", change }, MAX_REPAIR_CAPTURE_BYTES, controller.signal);
      const next = previewRepairCapture(capture);
      if (pending.current === controller) setPreview(next);
    } catch {
      if (pending.current === controller) setFailure("Verification is unavailable or its records were rejected. No pass was recorded and your case is unchanged. Check the local service, Node and Git, then retry.");
    } finally {
      clearTimeout(timeout);
      if (pending.current === controller) { pending.current = null; setRunning(false); }
    }
  }
  function accept() {
    if (!preview || !permission || !reviewed || disabled || running) return;
    try { onAccept(preview.capture); setPreview(null); setReviewed(false); }
    catch { setFailure("This result could not be attached safely. The existing case and history are unchanged."); }
  }
  return <details className="telemetry-panel repair-verification-panel">
    <summary>{append ? "Run another controlled comparison" : "Repair verification lab"}</summary>
    <p>Reproduce an HTTP 500, change the shipped example in a disposable Git branch, and run a real regression test before and after.</p>
    <p className="field-hint">{append ? "Each comparison uses a fresh local copy of the same scenario. A failing follow-up reopens this repair scope while keeping earlier results." : "This starts a separate controlled case. It does not repair or test your application."} No existing repository or production deployment is changed.</p>
    <details className="repair-test-ideas"><summary>{preview ? "Check plan · results recorded below" : "Suggested checks · not run yet"}</summary><ol><li>Request the example API and confirm the captured HTTP 500.</li><li>Expect HTTP 200 from the same request after the candidate change.</li><li>Confirm the health endpoint stays HTTP 200 and an unauthorized request stays HTTP 403.</li></ol><p className="field-hint">These are deterministic test ideas, not AI analysis or passed results. Only an actual run can supply an outcome.</p></details>
    <label className="consent"><input type="checkbox" checked={permission} disabled={disabled || running} onChange={event => { setPermission(event.target.checked); setPreview(null); setReviewed(false); }} />Allow the fixed local test and disposable Git branch.</label>
    <label htmlFor={`${id}-change`}>Candidate change</label>
    <select id={`${id}-change`} value={change} disabled={disabled || running} onChange={event => { setChange(event.target.value as "fix" | "none"); setPreview(null); setReviewed(false); }}>
      <option value="fix">Apply the example fix</option><option value="none">Keep the fault · negative control</option>
    </select>
    <button type="button" disabled={disabled || running || !permission} onClick={() => void run()}>{running ? "Running real regression…" : "Run verification lab"}</button>
    {running && <p role="status" className="field-hint">Creating a temporary branch and running the before/after checks. No outcome is claimed yet.</p>}
    {failure && <p role="alert" className="error-message">{failure}</p>}
    {preview && <section className="telemetry-review" aria-label="Repair verification review">
      <h3>Review the actual run</h3><pre tabIndex={0} aria-label="Redacted verification preview">{preview.text}</pre>
      <ul>{preview.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
      <label className="consent"><input type="checkbox" checked={reviewed} disabled={disabled} onChange={event => setReviewed(event.target.checked)} />{append ? "I reviewed this run and want to append it to this case." : "I reviewed this run and want to start a separate verification case."}</label>
      <div className="telemetry-actions"><button type="button" onClick={() => { setPreview(null); setReviewed(false); }}>Discard run preview</button><button type="button" disabled={disabled || running || !permission || !reviewed} onClick={accept}>{append ? "Append reviewed run" : "Investigate reviewed run"}</button></div>
    </section>}
  </details>;
}
