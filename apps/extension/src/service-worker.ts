import { previewBrowserCapture, sanitizeBrowserCapture, type BrowserCapture } from "../../../packages/diagnostic-core/src/browser-capture.ts";
import { chrome, type RequestEvent, type Sender, type Tab } from "./chrome.ts";
import { CAPTURE_TTL_MS, HANDOFF_KEY, MAX_COLLECTION_BYTES, STATE_KEY, emptyState, hostPattern, httpOrigin, workspaceOrigin, type CaptureState } from "./shared.ts";

// Serializing state transitions also makes a one-use handoff atomic within this worker.
let serial: Promise<unknown> = Promise.resolve();
function queue<T>(operation: () => Promise<T>): Promise<T> {
  const pending = serial.then(operation);
  serial = pending.catch(() => undefined);
  return pending;
}
const object = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
async function save(state: CaptureState): Promise<void> { await chrome.storage.session.set({ [STATE_KEY]: state }); }
async function clear(notice: string): Promise<CaptureState> {
  const state = emptyState(notice);
  await chrome.storage.session.remove(HANDOFF_KEY);
  await save(state);
  return state;
}
async function read(): Promise<CaptureState> {
  const stored = (await chrome.storage.session.get(STATE_KEY))[STATE_KEY];
  if (!object(stored) || !Array.isArray(stored["events"])) return emptyState();
  const state = stored as unknown as CaptureState;
  try {
    if (typeof state.armed !== "boolean" || typeof state.notice !== "string" || state.notice.length > 500 || !Number.isFinite(state.startedAt)
      || typeof state.revision !== "string" || state.revision.length > 100 || state.events.length > 20) throw new TypeError();
    if (state.target) {
      if (!Number.isSafeInteger(state.target.tabId) || state.target.tabId < 0 || httpOrigin(state.target.origin) !== state.target.origin || hostPattern(state.target.origin) !== state.target.pattern) throw new TypeError();
      if (state.events.length) sanitizeBrowserCapture({ version: 1, capturedAt: new Date().toISOString(), pageOrigin: state.target.origin, events: state.events });
      if (!await chrome.permissions.contains({ origins: [state.target.pattern] }) && (state.armed || state.events.length)) return clear("Site access was removed. Capture and pending transfer were cleared.");
    } else if (state.armed || state.events.length) throw new TypeError();
    if (state.armed && Date.now() - state.startedAt > CAPTURE_TTL_MS) {
      state.armed = false; state.revision = crypto.randomUUID(); state.notice = "Capture stopped after five minutes. Review the retained events or start again."; await save(state);
    }
    return state;
  } catch { return clear("The capture state could not be read safely. Start again from the toolbar."); }
}
async function select(tab: Tab): Promise<void> {
  try {
    if (!Number.isSafeInteger(tab.id) || !tab.url) throw new TypeError();
    const origin = httpOrigin(tab.url);
    const state = emptyState("Ready to request access. Nothing is being captured.");
    state.target = { tabId: tab.id!, origin, pattern: hostPattern(origin) };
    await chrome.storage.session.remove(HANDOFF_KEY); await save(state);
  } catch { await clear("This page cannot be captured. Use the toolbar on a regular HTTP or HTTPS page; internal pages are unavailable."); }
}
chrome.action.onClicked.addListener(tab => {
  if (tab.id !== undefined) void chrome.sidePanel.open({ tabId: tab.id }).catch(() => undefined);
  void queue(() => select(tab));
});

async function captureEvent(event: RequestEvent): Promise<void> {
  const state = await read();
  if (!state.armed || !state.target || event.tabId !== state.target.tabId) return;
  try {
    if (httpOrigin(event.url) !== state.target.origin || (event.initiator && event.initiator !== "null" && httpOrigin(event.initiator) !== state.target.origin)) return;
    const tab = await chrome.tabs.get(event.tabId);
    if (!tab.url || httpOrigin(tab.url) !== state.target.origin) { await clear("The selected tab left the permitted origin. Capture and pending transfer were cleared."); return; }
    if (!event.error && (!event.statusCode || event.statusCode < 400)) return;
    if (event.timeStamp < state.startedAt || Date.now() - state.startedAt > CAPTURE_TTL_MS) return;
    const next = sanitizeBrowserCapture({ version: 1, pageOrigin: state.target.origin, capturedAt: new Date().toISOString(), events: [{
      id: `event-${crypto.randomUUID()}`, kind: event.error ? "request-error" : "http",
      occurredAt: new Date(event.timeStamp).toISOString(), url: event.url, method: event.method,
      statusCode: event.error ? null : event.statusCode, error: event.error ?? null,
      resourceType: event.type, requestId: event.requestId,
    }] });
    const events = [...state.events, next.events[0]!];
    if (events.length > 20 || new TextEncoder().encode(JSON.stringify(events)).byteLength > MAX_COLLECTION_BYTES) {
      state.armed = false; state.notice = "Capture limit reached. Review the retained events; no more events were stored.";
    } else {
      state.events = events; state.notice = "Capturing failures from the selected tab and exact origin only. Stop to review.";
    }
    state.revision = crypto.randomUUID(); await save(state);
  } catch {
    // Malformed/browser-inaccessible events are discarded. Never persist or log their raw payload.
  }
}
const onRequestCompleted = (event: RequestEvent) => { void queue(() => captureEvent(event)); };
const onRequestError = (event: RequestEvent) => { void queue(() => captureEvent(event)); };
function registerCaptureListeners(urls: string[]) {
  chrome.webRequest.onCompleted.removeListener(onRequestCompleted);
  chrome.webRequest.onErrorOccurred.removeListener(onRequestError);
  const filter = { urls };
  chrome.webRequest.onCompleted.addListener(onRequestCompleted, filter);
  chrome.webRequest.onErrorOccurred.addListener(onRequestError, filter);
}
// Synchronous registration lets granted hosts wake a suspended worker. No data is
// retained unless the selected-tab, exact-origin and explicit-start checks pass.
registerCaptureListeners(["http://*/*", "https://*/*"]);
chrome.permissions.onRemoved.addListener(() => { void queue(() => clear("Site access was revoked. Capture and pending transfer were cleared.")); });
chrome.tabs.onRemoved.addListener(tabId => { void queue(async () => { const state = await read(); if (state.target?.tabId === tabId) await clear("The captured tab was closed. Capture and pending transfer were cleared."); }); });
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (!change.url && !change.status) return;
  void queue(async () => {
    const state = await read();
    if (state.target?.tabId !== tabId) return;
    try {
      // On leaving a permitted site Chrome may withhold both the new URL and
      // activeTab access. Navigation status still arrives; unreadable means stop.
      const tab = await chrome.tabs.get(tabId);
      if (tab.url && httpOrigin(tab.url) === state.target.origin
        && (!change.url || httpOrigin(change.url) === state.target.origin)) return;
    } catch { /* Closed, internal and inaccessible pages never retain collection access. */ }
    await clear("The selected tab left the permitted origin. Capture and pending transfer were cleared.");
  });
});
chrome.tabs.onActivated.addListener(({ tabId }) => {
  void queue(async () => {
    const state = await read();
    if (state.armed && state.target?.tabId !== tabId) { state.armed = false; state.revision = crypto.randomUUID(); state.notice = "Capture stopped when you changed tabs. Review the retained events."; await save(state); }
  });
});

function ownPanel(sender: Sender): boolean {
  try { const url = new URL(sender.url ?? ""); return sender.id === chrome.runtime.id && url.protocol === "chrome-extension:" && url.hostname === chrome.runtime.id && url.pathname === "/sidepanel.html"; } catch { return false; }
}
interface Handoff { ticket: string; targetTabId: number; origin: string; expiresAt: number; capture: BrowserCapture; permissionPattern: string }
async function internal(message: unknown): Promise<unknown> {
  if (!object(message) || typeof message["type"] !== "string") return { ok: false };
  const state = await read();
  switch (message["type"]) {
    case "capture.status": return { ok: true, state };
    case "capture.start": {
      if (!state.target || message["tabId"] !== state.target.tabId || message["origin"] !== state.target.origin || message["revision"] !== state.revision) return { ok: false, error: "The selected page changed. Reopen Quick Capture from its toolbar and review the site scope." };
      const tab = await chrome.tabs.get(state.target.tabId);
      if (!tab.url || httpOrigin(tab.url) !== state.target.origin || !await chrome.permissions.contains({ origins: [state.target.pattern] })) return { ok: false, error: "Site permission is missing or the selected page changed. Nothing was captured." };
      // A listener registered before an optional grant may retain an empty host
      // filter in Chrome. Refresh it after the real grant, scoped to this site.
      registerCaptureListeners([state.target.pattern]);
      await chrome.storage.session.remove(HANDOFF_KEY);
      state.events = []; state.armed = true; state.startedAt = Date.now(); state.revision = crypto.randomUUID(); state.notice = "Capturing failures now. Reproduce the problem in the selected tab, then stop to review.";
      await save(state); return { ok: true, state };
    }
    case "capture.stop": state.armed = false; state.revision = crypto.randomUUID(); state.notice = "Capture stopped. Review what will be shared."; await save(state); return { ok: true, state };
    case "capture.clear": return { ok: true, state: await clear("Capture and pending transfer cleared. Open the toolbar to select a tab again.") };
    case "capture.revoke": return { ok: true, state: await clear("Capture stopped and cleared. Site access removal was requested.") };
    case "capture.transfer": {
      if (!state.target || state.armed || state.events.length === 0 || message["reviewed"] !== true || message["revision"] !== state.revision) return { ok: false, error: "Stop capture and review the current preview before sharing." };
      const origin = workspaceOrigin(message["workspace"]);
      const capture = previewBrowserCapture({ version: 1, pageOrigin: state.target.origin, capturedAt: new Date().toISOString(), events: state.events }).capture;
      const ticket = crypto.randomUUID();
      // Create inert tab first; publish the tab-bound ticket before navigating to the workspace.
      const tab = await chrome.tabs.create({ url: "about:blank", active: true });
      if (tab.id === undefined) throw new TypeError("No transfer tab");
      const handoff: Handoff = { ticket, targetTabId: tab.id, origin, expiresAt: Date.now() + CAPTURE_TTL_MS, capture, permissionPattern: state.target.pattern };
      await chrome.storage.session.set({ [HANDOFF_KEY]: handoff });
      await chrome.tabs.update(tab.id, { url: `${origin}/#extension=${chrome.runtime.id}&capture=${ticket}` });
      return { ok: true, state, message: "Opened the local workspace for a second review. No case was uploaded or saved." };
    }
    default: return { ok: false };
  }
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!ownPanel(sender)) { respond({ ok: false }); return; }
  void queue(() => internal(message)).then(respond, () => respond({ ok: false, error: "The request could not be completed safely. The capture was not sent." })); return true;
});
chrome.runtime.onMessageExternal.addListener((message, sender, respond) => {
  void queue(async () => {
    if (!object(message) || Object.keys(message).sort().join(",") !== "ticket,type" || message["type"] !== "whyscope.capture.claim" || typeof message["ticket"] !== "string") return { ok: false };
    const stored = (await chrome.storage.session.get(HANDOFF_KEY))[HANDOFF_KEY];
    if (!object(stored)) return { ok: false };
    const handoff = stored as unknown as Handoff;
    if (Date.now() >= handoff.expiresAt) { await chrome.storage.session.remove(HANDOFF_KEY); return { ok: false }; }
    if (message["ticket"] !== handoff.ticket || sender.tab?.id !== handoff.targetTabId) return { ok: false };
    let origin: string;
    try { origin = workspaceOrigin(`${new URL(sender.url ?? "").origin}/`); } catch { return { ok: false }; }
    if (origin !== handoff.origin || !await chrome.permissions.contains({ origins: [handoff.permissionPattern] })) return { ok: false };
    const capture = previewBrowserCapture(handoff.capture).capture;
    await chrome.storage.session.remove(HANDOFF_KEY);
    return { ok: true, capture };
  }).then(respond, () => respond({ ok: false })); return true;
});
