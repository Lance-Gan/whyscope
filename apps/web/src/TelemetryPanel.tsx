import { useEffect, useId, useRef, useState } from "react";
import { MAX_TELEMETRY_BYTES, previewTelemetryCapture, type TelemetryCapture } from "@whyscope/diagnostic-core";
import "./TelemetryPanel.css";

interface Props {
  disabled: boolean;
  resetKey: number;
  onAccept: (capture: TelemetryCapture) => void;
}

/** An explicit local experiment; previewing does not replace or save a case. */
export function TelemetryPanel({ disabled, resetKey, onAccept }: Props) {
  const id = useId();
  const pending = useRef<AbortController | null>(null);
  const [sampling, setSampling] = useState<"on" | "off">("on");
  const [running, setRunning] = useState(false);
  const [preview, setPreview] = useState<ReturnType<typeof previewTelemetryCapture> | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [failure, setFailure] = useState("");
  useEffect(() => {
    pending.current?.abort(); pending.current = null;
    setPreview(null); setReviewed(false); setRunning(false); setFailure("");
    return () => { pending.current?.abort(); pending.current = null; };
  }, [resetKey]);
  useEffect(() => {
    if (disabled) { pending.current?.abort(); pending.current = null; setRunning(false); }
  }, [disabled]);

  async function run() {
    if (disabled || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setRunning(true); setPreview(null); setReviewed(false); setFailure("");
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch("/api/telemetry/demo", {
        method: "POST", credentials: "same-origin", mode: "same-origin", redirect: "error", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sampling }), signal: controller.signal,
      });
      if (!response.ok || !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")) throw new Error("Unavailable");
      // Bound reads before parsing an untrusted response, including chunked bodies.
      const reader = response.body?.getReader();
      if (!reader) throw new Error("Missing response");
      const chunks: Uint8Array[] = []; let size = 0;
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          size += chunk.value.byteLength;
          if (size > MAX_TELEMETRY_BYTES) throw new Error("Oversized response");
          chunks.push(chunk.value);
        }
      } finally { await reader.cancel(); reader.releaseLock(); }
      const bytes = new Uint8Array(size); let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      const next = previewTelemetryCapture(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown);
      if (pending.current === controller) setPreview(next);
    } catch {
      if (pending.current === controller) setFailure("Local telemetry is unavailable or was rejected. The local service may be busy or disabled by its exporter settings. Your current case is unchanged; retry when ready.");
    } finally {
      clearTimeout(timeout);
      if (pending.current === controller) { pending.current = null; setRunning(false); }
    }
  }
  function accept() {
    if (!preview || !reviewed || disabled || running) return;
    try { onAccept(preview.capture); }
    catch { setFailure("The reviewed telemetry could not be added. Your current case is unchanged."); }
  }
  return <details className="telemetry-panel">
    <summary>Local Node telemetry</summary>
    <p>Run one deliberately failing request through two temporary local Node services. Inspect actual OpenTelemetry traces and logs before starting a new case.</p>
    <p className="field-hint">Local experiment only. No production service, browser request or external collector is connected. Discard preview removes these unsaved records. A running local experiment finishes and cleans up even if you leave this view.</p>
    <label htmlFor={`${id}-sampling`}>Trace recording</label>
    <select id={`${id}-sampling`} value={sampling} disabled={disabled || running} onChange={event => { setSampling(event.target.value as "on" | "off"); setPreview(null); setReviewed(false); }}>
      <option value="on">Record traces and logs</option>
      <option value="off">Logs only — trace sampling off</option>
    </select>
    <button type="button" disabled={disabled || running} onClick={() => void run()}>{running ? "Collecting local telemetry…" : "Run local telemetry capture"}</button>
    {running && <p role="status" className="field-hint">Running the controlled request and collecting its exported records…</p>}
    {failure && <p role="alert" className="error-message">{failure}</p>}
    {preview && <section className="telemetry-review" aria-label="Telemetry review">
      <h3>Review local telemetry</h3>
      <p>{preview.capture.spans.length} spans · {preview.capture.logs.length} logs · HTTP {preview.capture.request.statusCode}</p>
      <pre tabIndex={0} aria-label="Redacted telemetry preview">{preview.text}</pre>
      <ul>{preview.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
      <p className="field-hint">Redaction is best effort. These are recorded events from an intentional local failure, not evidence of your application's root cause or a repair.</p>
      <label className="consent"><input type="checkbox" checked={reviewed} disabled={disabled} onChange={event => setReviewed(event.target.checked)} />I reviewed these local records and want to start a new case.</label>
      <div className="telemetry-actions"><button type="button" onClick={() => { setPreview(null); setReviewed(false); }}>Discard preview</button><button type="button" disabled={!reviewed || disabled || running} onClick={accept}>Investigate reviewed telemetry</button></div>
    </section>}
  </details>;
}
