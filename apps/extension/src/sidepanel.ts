import { previewBrowserCapture } from "../../../packages/diagnostic-core/src/browser-capture.ts";
import { chrome } from "./chrome.ts";
import { STATE_KEY, workspaceOrigin, type CaptureState } from "./shared.ts";
import "./sidepanel.css";

const element = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const start = element<HTMLButtonElement>("start"), stop = element<HTMLButtonElement>("stop"), revoke = element<HTMLButtonElement>("revoke");
const clear = element<HTMLButtonElement>("clear"), transfer = element<HTMLButtonElement>("transfer");
const reviewed = element<HTMLInputElement>("reviewed"), workspace = element<HTMLInputElement>("workspace");
const status = element<HTMLParagraphElement>("status"), preview = element<HTMLPreElement>("preview");
let state: CaptureState | null = null;
let busy = false;
function message(text: string, failed = false) { status.textContent = text; status.className = failed ? "error" : ""; }
function controls() {
  start.disabled = busy || !state?.target || state.armed;
  stop.disabled = busy || !state?.armed;
  revoke.disabled = busy || !state?.target;
  clear.disabled = busy;
  reviewed.disabled = busy || !state?.events.length || Boolean(state.armed);
  transfer.disabled = reviewed.disabled || !reviewed.checked;
}
function render(next: CaptureState) {
  if (state?.revision !== next.revision) reviewed.checked = false;
  state = next;
  element("target").textContent = next.target?.origin ?? "No page selected";
  element("count").textContent = `${next.events.length} ${next.events.length === 1 ? "event" : "events"}`;
  try {
    preview.textContent = next.target && next.events.length
      ? previewBrowserCapture({ version: 1, capturedAt: new Date().toISOString(), pageOrigin: next.target.origin, events: next.events }).text
      : "No failures captured yet.";
    message(next.notice);
  } catch { preview.textContent = "This capture could not be previewed safely. Clear it and start again."; state = null; reviewed.checked = false; }
  controls();
}
async function request(payload: Record<string, unknown>) {
  const result = await chrome.runtime.sendMessage(payload) as { ok: boolean; state?: CaptureState; error?: string; message?: string };
  if (!result.ok) throw new Error(result.error ?? "The request was rejected. Nothing was shared.");
  if (result.state) render(result.state);
  if (result.message) message(result.message);
}
async function action(run: () => Promise<void>) {
  if (busy) return;
  busy = true; controls();
  try { await run(); }
  catch (error) { message(error instanceof Error ? error.message : "The request failed safely.", true); }
  finally { busy = false; controls(); }
}
start.addEventListener("click", () => {
  const target = state?.target;
  const revision = state?.revision;
  if (!target || !revision || busy) return;
  // Call the native permission API directly in the click, before any asynchronous work.
  const granted = chrome.permissions.request({ origins: [target.pattern] });
  void action(async () => {
    if (!await granted) { message("Site permission was denied. Nothing was captured or shared.", true); return; }
    await request({ type: "capture.start", tabId: target.tabId, origin: target.origin, revision });
  });
});
stop.addEventListener("click", () => { void action(() => request({ type: "capture.stop" })); });
clear.addEventListener("click", () => { void action(() => request({ type: "capture.clear" })); });
revoke.addEventListener("click", () => {
  const target = state?.target;
  if (!target) return;
  void action(async () => {
    await chrome.permissions.remove({ origins: [target.pattern] });
    await request({ type: "capture.revoke" });
  });
});
reviewed.addEventListener("change", controls);
transfer.addEventListener("click", () => {
  const revision = state?.revision;
  if (!reviewed.checked || !revision) return;
  void action(async () => {
    const origin = workspaceOrigin(workspace.value);
    await request({ type: "capture.transfer", revision, reviewed: true, workspace: `${origin}/` });
    reviewed.checked = false;
  });
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "session" && STATE_KEY in changes) void request({ type: "capture.status" }).catch(() => message("The capture state is unavailable. Close and reopen Quick Capture.", true));
});
void action(() => request({ type: "capture.status" }));
