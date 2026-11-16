# Phase C verification record

Updated: 2026-11-16. Accepted baseline: `66b8381` (user-merged B2 PR #7).
This record separates automated integration checks from actual native UI verification.

## T12 — verified and synchronized

Checkpoint `80078bad4a4fea1a4af5ad93ea31146628c3e300` pushed and remote verified; GitHub CI43816658726 SUCCESS.

Implementation: optional MV3 Quick Capture, strict shared capture validation,
redaction before extension storage, explicit preview and one-use local workspace
handoff, ordinary DiagnosticCase intake through the existing session/API model.
No dependency, MCP, external AI connection or production access was added.

### Checks run

- `npm run check`: 256/256 core/API tests, typecheck, lint and web/extension builds
  passed after both actual-browser repairs and the final preview copy correction.
  Repeated on 2026-11-16 with the same passing results; see the ignored local log
  `/private/tmp/whyscope-t12-resume-check.log`.
- `npm run test:e2e`: 100/100 passed, zero retries (44.3s initially; 47.3s on
  2026-11-16 with the current Chromium runtime). This includes all
  previous 91 browser cases, three handoff-negative cases and six actual extension
  integration cases. The expected server SIGTERM teardown reports npm code 143;
  Playwright exits 0. The latest log is
  `/private/tmp/whyscope-t12-resume-browser.log`; native prompt results are below.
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
- On 2026-11-16, actual `browser.version()` confirmed **159.0.8154.6** from the
  installed `chromium-1255` runtime. The six extension integration cases were
  independently rerun: 6/6 passed in 12.7s. Full checks above also passed on this
  runtime. Product files did not change during the later native UI verification,
  so those suites were not repeated solely for the documentation closeout.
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

### Native permission gate — passed on 2026-11-16

Computer use observed and clicked the actual Chromium permission sheet for
**localhost**, using a disposable profile and the unmodified production panel
document. The controlled loopback page emitted HTTP 500 only after its real
button was pressed. No permission preapproval, API mocks, seeded capture state
or injected request events were used for this native check.

| Native action | Observed result |
| --- | --- |
| Click **Deny** on the site-permission sheet | Production denial message appeared; Start became enabled again and transfer remained disabled. Host grants were empty, capture was off and retained events were zero. |
| Run the real local HTTP 500 after denial | The page displayed observed HTTP 500; grants remained empty, `armed=false` and events remained zero. |
| Start again and click **Allow** on the localhost sheet | Actual host grants became exactly `["http://localhost/*"]` and `armed=true`. |
| Run the real local HTTP 500 after allowing | Exactly one event was retained, with the actual Chrome event timestamp and request ID. |
| Click **Revoke site access** | Grants became empty, target became null, capture stopped and retained events were cleared. |

The native accessibility tree and permission-sheet screenshots were inspected;
safe state summaries are retained only in the ignored local log
`/private/tmp/whyscope-t12-native-direct.log`. A prior grant whose native button
interaction was not observed is not counted as Allow evidence. Temporary
`activeTab` access is not counted as a persistent host grant.

To bind computer use to the correct disposable window, the installed official
Chromium 159 app was copied into `/private/tmp` with only its Info.plist bundle
identifier/name/display name changed. The original and copied main executables
had the identical SHA-256
`cc8feb37062c287a2670c2dcb5d4de081a5fbeeb4a1a152e0ad2399b5bc6416f`.
Both bundles produced the same pre-existing unsealed-resource result from
`codesign --verify`; neither was re-signed and no system security setting was
changed. Nothing was downloaded or installed. The harness exited normally with
SIGTERM/status 0; its temporary profile and app copy were deleted, leaving the
installed original intact.

Earlier headless preapproval and restricted-site tests remain distinct: they
verify granted and missing-access safety, not native prompt clicks. In the
current runtime, the restricted-site request still remained pending; it is not
counted as a returned-false denial. The locked-desktop/window-selection blockers
were resolved for the native check above, closing the remaining T12 acceptance
gate. The T12 checkpoint was subsequently pushed and verified on
`feat/professional-diagnostics`; its SHA and successful CI are recorded above.
The WIP backup is historical.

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

T13 is locally verified and pushed as `efa8a72dc833cd4440cb83e0b17cdfc7b46c6fc6`;
remote SHA matches, CI43819845214 SUCCESS. T14 checkpoint1a92faf is remote-verified with CI43823528494 SUCCESS. T15 is complete at249521a with exact-head CI43828403919 SUCCESS.
Live AI remains out of scope. T16/T17 are not
authorized in this batch; noncritical usability observations are recorded only
in `PHASE_C_USABILITY.md`.


## T13 — controlled Node telemetry

Implementation: two temporary loopback Node services and official SDK/exporters,
W3C propagation over an actual HTTP request, bounded capability-protected OTLP
HTTP/JSON intake, source-preserving normalization, explicit review and ordinary
case persistence. No general production collector or browser-trace join.
See TELEMETRY.md for exact dependencies, protocol limits and lifecycle.

### Acceptance and checks

- Final `npm run check`: typecheck, lint, **280/280 core/API tests** and both
  production builds PASS. Log: `/private/tmp/whyscope-t13-check-final.log`.
- Final `npm run test:e2e`: **103/103 PASS**, 45.8s, two workers, zero retries.
  Includes all 100 previous cases and three new real-telemetry/browser cases.
  Log: `/private/tmp/whyscope-t13-browser-final.log`.
- The 24 added core/API tests comprise nine normalization/model tests, eight
  actual SDK/collector integration tests and seven actual authenticated API
  tests. No mock SDK, collector, trace IDs or timestamps stand in for acceptance.
- Actual sampling on returns HTTP500, three spans across two named services and
  two logs. Actual sampling off returns HTTP500, zero spans and two logs with
  actual unsampled context IDs; there are no inferred graph edges.
- Checks cover redaction, malformed/oversized/invalid UTF-8 input, source/ID/time
  integrity, parent cycles and aliases, Host/Origin/capability/authentication,
  no arbitrary URL or command, bounded concurrency/time/records, no automatic
  persistence, environment exporter refusal, cleanup and independent providers.
- Browser checks cover explicit review before replacement, graph/inspector IDs,
  unchanged evidence through modes, save/reopen/private report/delete, actual
  390px keyboard flow without overflow, malformed/unavailable response recovery.
  Test-only response injection is used only for negative UI recovery tests.
- Chrome DevTools actually exercised the opt-in capture/review, event selection
  and contextual inspector at desktop and narrow widths. A requested390px resize
  resolves to500px in this MCP runtime; true390px checks and screenshots use
  Playwright. Screenshot export to the workspace was denied by this MCP's own
  path configuration; its inline screenshot was reviewed without changing MCP.
- Development MCP showed blocked Vite WebSocket/HMR connections in this runtime;
  production preview on an isolated4185 listener successfully ran actual capture,
  review and reload without a development WebSocket.
- Ignored screenshots: `test-results/t13-desktop-workspace.png`,
  `test-results/t13-mobile-preview.png`, `test-results/t13-mobile-unsampled.png`.
  Existing typography, warm-white system, homepage/tutorial and local case state
  remain intact. Repeated service spans now have distinct service/operation labels.

### Defects discovered and resolved

The first actual sampling-off run failed closed with503: the SDK simple log
processor did not wait for all network exports. A bounded official batch log
processor with explicit flush fixes this; same-process on/off cycles pass.
The first full browser run had101 passes and2 interrupted cases while a final
server source edit triggered Vite reload (trace records show connection loss and
page navigation). After freezing source, the complete103-case zero-retry suite
passed; no assertion was removed. Initial focused UI test also corrected an
incorrect button locator before passing.

### Limits

This is an intentionally failing controlled integration within one Node process,
not evidence about the user's application, a repair, a production deployment or
an unrestricted OTLP receiver. Only bounded JSON scalar logs/allowlisted metadata
are supported; unknown relationships remain explicit in retained evidence.
OpenTelemetry logs/exporters have upstream development/experimental status;
versions are pinned and future upgrades require real integration tests.
No external AI, paid service, production access, MCP or Skill was added.


## T14 — read-only code context and grouping

Implemented an explicit permission and review flow for controlled local Git,
compiled JavaScript stacks and source maps. The production workspace retains
individual occurrences and provenance, offers deterministic grouping and source
excerpts, and labels local-activation time associations as non-causal.
See CODE_CONTEXT.md for the exact adapter, build and trust boundaries.

- `npm run check`: typecheck/lint, **307/307 core/API tests**, web/extension builds
  PASS. Log `/private/tmp/whyscope-t14-check.log`.
- Full `npm run test:e2e`: **106/106 PASS (48.8s)**, two workers, zero retries.
  All previous103 tests plus three new code-context cases. Log
  `/private/tmp/whyscope-t14-browser-final.log`.
- Added27 core/API tests: nine core/schema/grouping cases, five actual read-only
  Git cases, six actual compile/runtime/native-map cases and seven actual API
  authorization/concurrency cases. The integration uses real temporary commits,
  generated errors, artifact hashes and native map lookups, not mocked outcomes.
- Two actual TypeError occurrences map generated7:15 to source5:11 and remain two
  records in one group. A real RangeError maps12:11 to10:9 and remains a distinct
  group. Unknown/missing maps retain generated frames and no source coordinates.
- Stable grouping ignores only stack frame coordinate drift; type/message,
  function/path/status differences stay separate. Full signatures determine
  equality, so a display hash collision cannot merge distinct errors. Redacted
  signatures are conservatively separated.
- Negative tests cover arbitrary repository/path/revision rejection, explicit
  grant and owner boundaries, symlink/private-file/config/replace-ref isolation,
  malformed/mismatched/remote maps, invalid data and time/permission/reference
  manipulation. Repository content/mode/mtime snapshots remain identical after
  reads. No external code, Git hooks, text conversion or imported script runs.
- Actual browser tests verify no read before permission, no case replacement
  before review, exact source excerpts, two groups/three retained errors,
  Guided/Advanced state continuity, save/reopen/report/delete and true390px
  keyboard/unknown-source recovery with no page overflow.
- Chrome DevTools used the isolated production preview to grant, run, inspect
  and accept actual code context, then open grouped source records at desktop
  and requested390/actual500px. Reviewed screenshots from both MCP and true390px
  Playwright: `test-results/t14-desktop-code-context.png` and
  `test-results/t14-mobile-missing-map.png` (ignored local test output).
- Final small accessibility correction separates the group label and occurrence
  count in its accessible name. After that change, typecheck/lint/build and all
  six T13/T14 browser cases passed again (5.8s); production reload retained the
  case, showed the corrected names and had no console warnings/errors.
- The first full browser run passed103 cases and failed the three telemetry
  tests because their shared CSS-class locator matched both new intake panels.
  It was replaced with the exact visible feature name; all106 then passed.
  No behavior assertion was removed. The selected-input reader now follows the
  primary observation's evidence reference, so repository metadata cannot
  replace the error text in that view.

Limits: this integration opens only its explicitly permitted disposable local
repository. It is not general access to user repositories or remote hosting.
Simple local Git metadata and the fixed single-source controlled artifact are
supported; arbitrary repository compatibility, Windows Git and production
release ingestion are not claimed. Native Node source-map support is upstream
Experimental. No dependency/MCP/Skill was installed. Mapping/grouping and nearby
activation never prove root cause or repair. T15 verification remains separate.


## T15 — scoped repair verification and complete Phase C gate

The opt-in lab compiles fixed trusted Node source into a fresh temporary Git
repository, commits a failing baseline, creates a disposable repair branch and
runs the same actual Node regression command before and after. Its three real
HTTP checks cover the failing route, health response and permission denial.
The fixed variant records500→200 and exit1→0. The unchanged negative control
records500→500 and exit1→1; a new commit alone never establishes a repair.
See REPAIR_VERIFICATION.md for command, limits and cleanup details.

### Checks actually run

- `npm run check`: **322/322 core/API tests PASS**, typecheck/lint and web/extension
  builds PASS. `/private/tmp/whyscope-t15-check.log`. T15 adds6 core,4 actual lab
  and5 actual API tests to the previous307. The first attempt stopped at one
  unused-variable lint error; it was fixed before the successful complete run.
- Focused T15 browser gate: **3/3 PASS (7.3s)**. First full Phase C browser gate:
  **109/109 PASS (52.2s)**. Production inspection then found a local comparison
  anchor overwrote the case URL; it now focuses/scrolls without modifying URL or
  mode. Typecheck/lint/build passed again. Final complete browser regression:
  **109/109 PASS (51.2s)**, two workers, zero retries, in
  `/private/tmp/whyscope-phase-c-browser-final.log`.
- Real API lifecycle: authorized capture → owner-scoped save → actual server/store
  restart → report → rejected mutations → retained follow-up → reopened scope →
  deletion. Cross-owner access and a concurrent run across handlers are denied.
  A first API test expectation incorrectly assumed the manual outcome was
  unresolved; it was corrected to compare the existing engine's in-progress
  state. No diagnostic semantics were changed to satisfy that test.
- Real Node child tests verify build and artifact identity, command/output/status,
  HTTP observations, event ordering, server shutdown, deleted temporary repository,
  and isolation from inherited Node/Git/proxy variables. Timeout/oversize/spawn
  failure paths fail unavailable by construction; no claim of a comprehensive OS
  fault-injection suite is made. T15 API503 safe catch was reviewed, not forced.
- Browser flows verify review before replacing a case, no permissionless run,
  retained baseline and history after a failed follow-up, Guided/Advanced identity,
  save-copy owner remapping, reload, report omission of logs, deletion, false
  response refusal and true390px keyboard access without horizontal overflow.
- Chrome DevTools inspected the actual production run/review/intake and timeline
  selection at1440px, then narrow requested390/actual500px. Final actual comparison
  navigation retained `#view=advanced`, focused the repair region and had500px
  document width with500px viewport. Final reload console had no warnings/errors;
  the initial401 session lookup was followed by normal anonymous session creation.
  True390px validation is Playwright, not the MCP's clamped window.
- Production screenshot review retained the established warm-white typography,
  compact controls, meaningful graph/timeline/inspector and progressive disclosure.
  Only controlled local fixture metadata appears in the review images below.
  No personal page, production capture, account or credential was included.

### Integrity fixes and interpretation

The independent review reproduced a false pass when failed TAP text was paired
with successful structured metadata. Both preview and canonical case validation
now cross-check the exact fixed test names/counts, test verdicts, exit code,
activation/close markers, artifact hash, request IDs/statuses and event times.
Direct POST of a contradictory case is rejected, not only later updates.
Command evidence content must match its structured retained output. Raw stdout
and stderr remain excluded from reports.

Repair records are separate from existing manual capture confirmations. They
are append-only, reference the original actual HTTP500, require the same baseline
artifact on follow-ups, retain complete permitted source lineage and recompute
outcomes from actual checks. A failed later run reopens the bounded repair scope;
previous successes remain historical. Model/simulated provenance cannot produce
an actual verified repair. Checks proposed but not run remain clearly not run.

Cleanup copy now reflects retained flags instead of assuming success. Missing or
incomplete cleanup cannot establish verified scope. Build hashes identify bytes;
this validation is consistency checking, not cryptographic runtime attestation.
It cannot certify an arbitrarily forged entire record as authentic. The product
entry point runs only the fixed local experiment and does not accept user code,
repository locations, external service URLs or commands.

### Complete batch decision and limits

T12 native Deny/Allow/capture/revoke, T13 actual Node/OTLP on/off sampling, T14
actual read-only Git/source-map/grouping and T15 real regression gates are passed.
The full109-browser gate includes all earlier P0 paths, extension integration,
privacy/security cases, tutorial, responsive and keyboard checks. T09–T11 and
approved UI remain based on acceptedmain66b8381. No additional usability study or
production performance benchmark is claimed.

No known acceptance blocker remains in the authorized controlled local scope.
External AI remains unavailable/deferred and untested. Arbitrary repositories,
production collectors/deployments and production repair certification are outside
these adapters' verified boundaries. No production system changed. T15 adds no
dependency, Skill or MCP. The final build has a nonblocking529.60kB main-chunk
warning (154.44kB gzip) and the existing ReactFlow directive notice; profiling is
recorded for later refinement, not claimed complete. STOP after T15.

### Review screenshots

Desktop verified scope, from the actual controlled regression:

![Controlled local repair verification](visual-review/phase-c-repair-desktop.png)

390px mobile unresolved scope, from the actual unchanged negative control:

![Controlled unresolved verification on mobile](visual-review/phase-c-repair-mobile.png)


## Synchronized delivery

T15 product checkpoint `249521a09524f6ad0514f6eb1ffceea842f3cabf` was pushed to
the approved private personal remote and verified by `git ls-remote`. Exact-head
[CI43828403919](https://github.com/Lance-Gan/whyscope/actions/runs/43828403919)
completed successfully. [PR #8](https://github.com/Lance-Gan/whyscope/pull/8)
is the single Phase C PR targeting main; it is open and was not merged.
The final closeout commit changes these status documents only.

The user's4183 production preview was restarted against the same private data
directory. All14 pre-existing data files retained identical SHA256 hashes;
health200 and the new verification route's expected GET405 were checked. No
saved case was overwritten or deleted. Temporary4184 review service/context was
closed. No personal browser account or production system was accessed.
