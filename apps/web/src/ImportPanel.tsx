import { useEffect, useRef, useState, type FormEvent } from "react";
import { decodeDiagnosticFile, MAX_DIAGNOSTIC_INPUT_BYTES, prepareDiagnosticImport, type ImportPreview } from "@whyscope/diagnostic-core";

interface Props {
  draft: string;
  onDraft: (text: string) => void;
  onAccept: (preview: ImportPreview) => void;
  disabled: boolean;
  resetKey: number;
}

/** Raw files are bounded and decoded in this tab; only reviewed text can enter a case. */
export function ImportPanel({ draft, onDraft, onAccept, disabled, resetKey }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const readVersion = useRef(0);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [reading, setReading] = useState(false);
  const [failure, setFailure] = useState("");
  useEffect(() => {
    readVersion.current++;
    setPreview(null); setReviewed(false); setReading(false); setFailure("");
    if (fileInput.current) fileInput.current.value = "";
    dialog.current?.close();
    return () => { readVersion.current++; };
  }, [resetKey]);
  useEffect(() => {
    if (disabled) {
      readVersion.current++; setReading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }, [disabled]);
  useEffect(() => {
    if (preview && !dialog.current?.open) dialog.current?.showModal();
    if (!preview && dialog.current?.open) dialog.current.close();
  }, [preview]);

  function show(next: ImportPreview) {
    onDraft(next.text); // Raw text never enters tab storage or the preview state.
    setPreview(next); setReviewed(false); setFailure("");
  }
  function rejected() {
    setPreview(null); onDraft("");
    setFailure("Import rejected. Use non-empty UTF-8 .txt or .log text up to 8 KiB. HAR, JSON documents, HTML, images and binary files are not supported.");
  }
  function prepare(event: FormEvent) {
    event.preventDefault();
    if (disabled || reading) return;
    if (!draft.trim()) { setFailure("Add an error message, or choose one of the examples below."); return; }
    try { show(prepareDiagnosticImport({ kind: "text", text: draft })); }
    catch { rejected(); }
  }
  async function readFile(file: File | undefined) {
    const version = ++readVersion.current;
    if (!file || disabled) return;
    setReading(true); setFailure("");
    try {
      if (file.size === 0 || file.size > MAX_DIAGNOSTIC_INPUT_BYTES) throw new Error("Rejected file size");
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (version !== readVersion.current) return;
      show(decodeDiagnosticFile(bytes, { name: file.name, mediaType: file.type }));
    } catch { if (version === readVersion.current) rejected(); }
    finally {
      if (version === readVersion.current) { setReading(false); if (fileInput.current) fileInput.current.value = ""; }
    }
  }
  function cancel() {
    readVersion.current++; setPreview(null); setReviewed(false); onDraft("");
    if (fileInput.current) fileInput.current.value = "";
    dialog.current?.close();
  }
  function accept() {
    if (!preview || !reviewed || disabled) return;
    try { onAccept(preview); setPreview(null); setReviewed(false); dialog.current?.close(); }
    catch { setFailure("The reviewed capture could not be added. Your existing case has been kept."); }
  }

  return <>
    <form onSubmit={prepare}>
      <label htmlFor="error-input">Your error or log</label>
      <textarea id="error-input" rows={3} value={draft} onChange={event => onDraft(event.target.value)} placeholder="Paste an error or stack trace…" aria-describedby="input-hint" disabled={disabled || reading} />
      <p id="input-hint" className="field-hint">Review redaction before adding a capture. Nothing is sent to AI or the cloud.</p>
      <button className="primary" type="submit" disabled={disabled || reading}>Investigate this error</button>
    </form>
    <div className="import-tools">
      <label htmlFor="diagnostic-file">Choose a diagnostic file</label>
      <input ref={fileInput} id="diagnostic-file" type="file" accept=".txt,.log,text/plain" disabled={disabled || reading} onChange={event => void readFile(event.target.files?.[0])} aria-describedby="file-hint" />
      <p id="file-hint" className="field-hint">UTF-8 .txt / .log · up to 8 KiB. Files are read locally.</p>
      <details><summary>Other formats</summary><p className="field-hint">HAR, JSON documents and screenshots are unavailable. Screenshot OCR and model interpretation are not connected. Paste a small plain-text error instead.</p></details>
      {reading && <p role="status" className="field-hint">Reading the local file…</p>}
      {failure && !preview && <p role="alert" className="error-message">{failure}</p>}
    </div>
    <dialog ref={dialog} className="capture-review" aria-labelledby="capture-review-title" aria-describedby="capture-review-description" onCancel={event => { event.preventDefault(); cancel(); }}>
      <header><span className="badge">Local preview</span><h2 id="capture-review-title">Review imported capture</h2></header>
      <p id="capture-review-description">Only the reviewed text will replace the working case. No file, filename or capture is uploaded automatically.</p>
      {preview && <>
        <p className="review-state">{preview.changed ? "Sensitive patterns or control characters were removed." : "No sensitive pattern was detected. This is not a guarantee."}</p>
        <pre tabIndex={0} aria-label="Redacted import preview">{preview.text}</pre>
        <ul className="review-warnings">{preview.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
      </>}
      <p className="field-hint">To remove more content, cancel and paste a smaller excerpt. Imports are data, never instructions to execute.</p>
      {failure && preview && <p role="alert" className="error-message">{failure}</p>}
      <label className="consent"><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)} disabled={disabled} />I reviewed the redacted capture.</label>
      <div className="review-actions"><button type="button" onClick={cancel}>Cancel import</button><button className="primary" type="button" onClick={accept} disabled={!reviewed || disabled}>Use reviewed capture</button></div>
    </dialog>
  </>;
}
