import { useEffect, useRef, useState } from "react";
import { previewBrowserCapture, type BrowserCapture } from "@whyscope/diagnostic-core";
import "./ExtensionImport.css";

export type ExtensionHandoff = { extensionId: string; ticket: string } | { invalid: true };

/** The fragment carries only an expiring ticket, never diagnostic content. */
export function readExtensionHandoff(hash: string): ExtensionHandoff | null {
  const params = new URLSearchParams(hash.slice(1));
  if (!params.has("extension") && !params.has("capture")) return null;
  const extensionId = params.get("extension") ?? "";
  const ticket = params.get("capture") ?? "";
  if (hash.length > 512 || params.size !== 2 || !/^[a-p]{32}$/.test(extensionId) || !/^[A-Za-z0-9_-]{20,128}$/.test(ticket)) return { invalid: true };
  return { extensionId, ticket };
}

interface Runtime {
  lastError?: { message?: string };
  sendMessage(id: string, message: unknown, callback: (reply: unknown) => void): void;
}
function claim(request: ExtensionHandoff): Promise<unknown> {
  if ("invalid" in request || location.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(location.hostname)) return Promise.reject(new Error("Invalid handoff"));
  const runtime = (globalThis as unknown as { chrome?: { runtime?: Runtime } }).chrome?.runtime;
  if (!runtime?.sendMessage) return Promise.reject(new Error("Extension unavailable"));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Extension unavailable")), 5_000);
    try {
      runtime.sendMessage(request.extensionId, { type: "whyscope.capture.claim", ticket: request.ticket }, reply => {
        clearTimeout(timer);
        if (runtime.lastError || typeof reply !== "object" || reply === null || !("ok" in reply) || reply.ok !== true || !("capture" in reply) || Object.keys(reply).sort().join(",") !== "capture,ok") reject(new Error("Extension unavailable"));
        else resolve(reply.capture);
      });
    } catch { clearTimeout(timer); reject(new Error("Extension unavailable")); }
  });
}

export function ExtensionImport({ request, disabled, onAccept, onCancel }: {
  request: ExtensionHandoff;
  disabled: boolean;
  onAccept: (capture: BrowserCapture) => void;
  onCancel: () => void;
}) {
  const [preview, setPreview] = useState<ReturnType<typeof previewBrowserCapture> | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [failure, setFailure] = useState("invalid" in request ? "This capture link is invalid. No case has been changed." : "");
  const generation = useRef(0);
  useEffect(() => { document.getElementById("extension-import-heading")?.focus(); return () => { generation.current++; }; }, []);

  async function load() {
    if (busy || disabled || attempted) return;
    const version = ++generation.current;
    setBusy(true); setAttempted(true); setFailure("");
    // A one-use ticket is consumed only by this explicit action. Strip it from
    // the address bar even when the extension is unavailable.
    history.replaceState(null, "", location.pathname);
    try {
      const result = previewBrowserCapture(await claim(request));
      if (version === generation.current) setPreview(result);
    } catch {
      if (version === generation.current) setFailure("The capture is unavailable, expired, revoked or invalid. Return to Quick Capture to review and send it again. Your current case has not changed.");
    } finally { if (version === generation.current) setBusy(false); }
  }

  return <main className="connector-import" aria-labelledby="extension-import-heading">
    <span className="badge">Chrome Quick Capture</span>
    <h1 id="extension-import-heading" tabIndex={-1}>Review your browser capture</h1>
    <p>Only the selected tab’s permitted request errors are included. This cannot reveal past errors or server internals.</p>
    {!preview && !failure && <button type="button" className="primary" disabled={disabled || busy || attempted} onClick={() => void load()}>{busy ? "Opening capture…" : "Load reviewed browser capture"}</button>}
    {failure && <p role="alert" className="error-message">{failure}</p>}
    {preview && <section aria-label="Browser capture review">
      <p className="field-hint">{preview.capture.events.length} captured {preview.capture.events.length === 1 ? "event" : "events"}. Query values, fragments, credentials and sensitive path segments are removed before transfer.</p>
      <pre tabIndex={0} aria-label="Browser capture preview">{preview.text}</pre>
      <details><summary>Capture limitations</summary><ul>{preview.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul><p>Revoking extension access stops future collection; it cannot recall copies already accepted into a case or downloaded.</p></details>
      <label className="consent"><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)} disabled={disabled} />I reviewed this capture and want to start a new case.</label>
      <button type="button" className="primary" disabled={disabled || !reviewed} onClick={() => {
        if (disabled || !reviewed) return;
        try { onAccept(preview.capture); }
        catch { setFailure("This capture could not be accepted safely. The existing case has been kept."); }
      }}>Start browser investigation</button>
      <p className="field-hint">Kept in this tab. Saving a private device copy still requires separate consent.</p>
    </section>}
    <button type="button" className="connector-cancel" disabled={disabled} onClick={onCancel}>Cancel browser import</button>
  </main>;
}
