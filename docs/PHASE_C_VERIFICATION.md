# Phase C verification record

Updated: 2026-11-16. Accepted baseline: `66b8381` (user-merged B2 PR #7).
This record distinguishes passing checks from incomplete task acceptance.

## T12 — blocked on native permission review

Implementation: optional MV3 Quick Capture, strict shared capture validation,
redaction before extension storage, explicit preview and one-use local workspace
handoff, ordinary DiagnosticCase intake through the existing session/API model.
No dependency, MCP, external AI connection or production access was added.

### Checks run

- `npm run check`: 256/256 core/API tests, typecheck, lint and web/extension builds
  passed after both actual-browser repairs and the final preview copy correction.
- `npm run test:e2e`: 100/100 passed in 44.3s, zero retries. This includes all
  previous 91 browser cases, three handoff-negative cases and six actual extension
  integration cases. The expected server SIGTERM teardown reports npm code 143;
  Playwright exits 0. Passing automated checks do not close the native prompt gate.
- `npx playwright test tests/e2e/extension-import.spec.ts --workers=1`:
  3/3 passed. Invalid mixed case/view handoffs and an unavailable extension cannot
  replace or save a case, and cancellation preserves the existing case.
- `npx playwright test tests/e2e/extension.spec.ts --workers=1`: 6/6 passed
  (10.6s), with bundled Chromium and temporary persistent profiles. The original
  version label was not reliably captured and is not used as version evidence.
  Chrome CDP `Extensions.triggerAction` opens the real toolbar/side-panel target;
  tests interact with the same production side-panel document in an extension tab
  because Playwright does not expose the native auxiliary target as a Page.
  No permission mocks, seeded events/storage or extra request observers remain.
- Actual integration covers HTTP 500 and connection reset, two explicit reviews,
  wrong-tab/wrong-origin/replayed ticket refusal, Guided/Advanced continuity,
  API save 201, new-tab load 200, redacted report download, delete 204 and later
  load 404. Revocation clears grants, events and an unclaimed ticket. Internal
  navigation clears state; same-origin reload retains it. Controlled test headers,
  cookie, body, query and fragment values never enter retained capture, and a
  different tab/origin cannot contribute events. No case write precedes consent.
- Earlier runs exposed listeners not receiving events after an optional grant
  and navigation to an internal page retaining stale capture state. Both were
  repaired in production code and passed the genuine browser tests above.
- Actual 390px extension/workspace screenshots were inspected at
  `.cache/t12-qa/extension-panel-390.png` and
  `.cache/t12-qa/workspace-capture-review-390.png` (ignored local artifacts).
  No horizontal overflow or clipped controls; heading focus, Enter to request
  capture and Space for review consent passed. Existing warm-white tokens and
  brand are retained. This checks the extension document, not native browser UI.
- Chrome DevTools inspected the production invalid-handoff page at 1440px and
  requested 390px / actual 500px. No horizontal overflow; heading focus, error
  message, Tab to Cancel, Enter to return home and restored homepage focus worked.
  A fresh isolated session produced the expected GET `/api/session` 401 followed
  by POST 201; no case-content request was sent. This is not a successful-capture
  or true 390px rendering claim.

### Native permission gate — not complete

2026-11-16 resume: user confirmed Mac unlocked and native app inventory succeeded.
`browser.version()` now reports Chromium **159.0.8154.6** (`chromium-1255`);
the six genuine headless extension integration cases were rerun and all passed
(12.7s) without product changes. A subsequent complete `npm run check` and
`npm run test:e2e` also passed: typecheck/lint/build, 256 core/API tests and all100
browser tests on the current runtime. Native UI acceptance remains separate.
The native app connector timed out when addressed by path and selected a different
window when addressed by name; it could not locate the disposable test window.
In the first fresh disposable profile, the user's manual Start resulted in an
actual new `http://127.0.0.1/*` grant and `armed=true`, with no preapproval or mock.
Switching tabs then stopped capture and retained zero events. This verifies the
actual granted branch; a specific native Allow-button click was not observed.
That profile was closed normally and its temporary directory removed.

The user reported no permission dialog on a later attempt; this was not counted
as refusal. A fresh profile now has no host grants, and the temporary harness
waits for the real action listener before triggering the real toolbar. It confirms
the selected `http://127.0.0.1:57892` target and an enabled Start in the unmodified
production panel. User assistance with native Cancel was requested. After an
actual refusal notice, the harness will issue a real HTTP500 from the controlled
tab and inspect absence of permission/capture plus recovered controls. This gate
is still pending; no dependent task has started.

Browser-managed per-host preapproval followed by the production UI's actual
`chrome.permissions.request()` validates the granted branch. Native restricted
site settings plus an unresolved request validate missing-access safety. Neither
is evidence that the native permission prompt's Allow or Cancel button was used.
In particular, pending permission is not a returned `false` denial.

On 2026-11-15 the native computer-use inventory reported: “The Mac is locked and automatic
unlock could not unlock it.” User unlock was requested, and a final inventory
confirmed the same blocker after automated verification. That lock was resolved
on resume; the native window-control limitation above remains. Actual prompt refusal,
its visible denial message, restored controls and continued absence of capture
remain required before T12 acceptance. T13–T15 must not start while this gate is
unresolved. No fake permission responses count as actual integration.

Current product changes are preserved only as an explicitly labeled WIP backup on
`wip/professional-diagnostics-t12`, not a completed T12 milestone. After unlocking,
finish the fresh disposable profile's Cancel check, visible results, controls and
no collection on refusal. Then complete the T12 checkpoint on
`feat/professional-diagnostics` before continuing to T13.

## Security boundaries reviewed

- No installation-time host grant, history, cookies, debugger or broad tabs API.
  Optional host patterns support discovery; actual requests are per host, with
  stricter selected-tab and origin/port checks in the worker.
- Only future failure metadata is retained, with bounded count/bytes/time and
  session-only extension storage. Query/fragment/credentials are removed and
  path redaction remains best effort; preview is mandatory.
- No headers, request/response bodies or cookies are captured. Extension CSP
  disables network connections; no direct API upload or CORS exception exists.
- Handoff is short-lived, single-use and bound to a new tab and exact loopback
  destination. Diagnostic content is never put in the URL. The workspace checks
  the envelope and requires a second review before creating a local case.
- Browser request IDs are not distributed trace IDs. No causal graph edges,
  server internals, historical events, repair outcomes or timestamps are invented.
- Revocation clears extension data and pending transfer, but cannot recall a
  separately accepted or downloaded copy; workspace deletion remains separate.

## Deferred tasks

T13, T14 and T15 are not started. Live AI remains out of scope. T16/T17 are not
authorized in this batch; noncritical usability observations are recorded only
in `PHASE_C_USABILITY.md`.
