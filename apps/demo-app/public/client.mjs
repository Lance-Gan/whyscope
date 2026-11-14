/**
 * @typedef {{scenario: 'connection'|'javascript'|'http', provenance: 'simulated',
 * rawText: string, recordedAt: string, eventTime: null, source: string,
 * events?: object[]}} DemoCapture
 */

/** @type {DemoCapture[]} Public, in-memory controlled-example captures only. */
const captures = [];
window.__WHY_SCOPE_DEMO_CAPTURES__ = captures;
const output = document.querySelector("#captured-output");
const status = document.querySelector("#status");
let pendingJavaScriptError = false;

function saveCapture(scenario, rawText, source, receivedAt, events) {
  const capture = {
    scenario, provenance: "simulated", rawText,
    // The page knows when it received this output, not the precise failure time.
    recordedAt: receivedAt, eventTime: null, source,
    ...(events ? { events } : {}),
  };
  captures.push(capture);
  output.textContent = rawText;
  status.textContent = `SIMULATED ${scenario} capture ${captures.length} is ready. Open captured evidence to inspect the received output.`;
}

function errorText(error) {
  return error instanceof Error ? (error.stack || `${error.name}: ${error.message}`) : String(error);
}

window.addEventListener("error", (event) => {
  if (!pendingJavaScriptError || !(event.error instanceof TypeError)) return;
  pendingJavaScriptError = false;
  const receivedAt = new Date().toISOString();
  saveCapture("javascript", [
    "SIMULATED — controlled browser runtime",
    `Browser error event received at: ${receivedAt}`,
    `Source: ${event.filename}:${event.lineno}:${event.colno}`,
    errorText(event.error),
  ].join("\n"), "browser-error-event", receivedAt);
  // Deliberately do not preventDefault: headless browsers must observe pageerror.
});

function triggerControlledTypeError() {
  const example = {};
  return example.missing.message;
}

document.querySelector("#run-javascript").addEventListener("click", () => {
  pendingJavaScriptError = true;
  triggerControlledTypeError();
});

document.querySelector("#run-connection").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  status.textContent = "Running the controlled connection reset…";
  try {
    const response = await fetch("/api/reset", { cache: "no-store", credentials: "omit" });
    status.textContent = `The reset did not reproduce: an HTTP ${response.status} response arrived. No reset capture was recorded.`;
  } catch (error) {
    const receivedAt = new Date().toISOString();
    saveCapture("connection", [
      "SIMULATED — controlled local TCP reset request",
      `Fetch rejection received at: ${receivedAt}`,
      "GET /api/reset failed before an HTTP response was received.",
      errorText(error),
      "Page JavaScript cannot read Chrome's exact network error code. A browser network capture is required to establish that code.",
    ].join("\n"), "browser-fetch-rejection", receivedAt);
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#run-http").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  status.textContent = "Running the controlled HTTP failure…";
  try {
    const response = await fetch("/api/failure", { cache: "no-store", credentials: "omit" });
    const body = await response.json();
    const receivedAt = new Date().toISOString();
    saveCapture("http", [
      "SIMULATED — controlled local API response",
      `Response body received at: ${receivedAt}`,
      "GET /api/failure",
      `HTTP ${response.status} ${response.statusText}`,
      JSON.stringify(body, null, 2),
    ].join("\n"), "browser-http-response", receivedAt, body.events);
  } catch (error) {
    status.textContent = `The HTTP example could not be captured: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    button.disabled = false;
  }
});
