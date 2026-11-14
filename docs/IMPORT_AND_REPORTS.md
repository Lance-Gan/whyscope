# Local imports, reports and deletion

T09 accepts pasted text and user-selected UTF-8 `.txt` / `.log` files, up to
8 KiB. A file must have `text/plain` (optionally UTF-8) or an empty browser MIME
type. Extension, MIME, byte count, decoding and content checks are independent.
Empty, malformed, binary, active HTML, HAR and general structured JSON inputs are
rejected. Screenshots, OCR and model interpretation are unavailable.

The browser reads a file locally. Its original bytes, filename and path do not
enter the case, session storage or API. The editing draft is transient; preparing
the preview replaces it with redacted text. A native modal shows that text,
best-effort warnings and an explicit review checkbox before it replaces the
working case. Cancellation clears the draft and selection. A failed import keeps
the existing case. No instructions from a capture execute; no arbitrary URL is
fetched and no AI/cloud transfer exists.

Only an explicit device save sends the reviewed canonical case to the same-origin
local API. The server independently validates new capture text, size, Unicode,
format, redaction, provenance and replayable history. It does not claim to have
inspected an original file or MIME that it never received. Existing legacy bytes
remain readable and deletable; a format-policy change cannot trap an old case.
The checked-in controlled demo event captures remain supported. These fixed
simulated records are not permission to import arbitrary JSON or HAR.

**Export redacted report** produces `whyscope-report.json` from the current working
case without an API request. The authenticated `GET /api/cases/:id/report` route
exports the saved revision instead. Both use the same deterministic projection:

- Evidence/source IDs, provenance, actual event times or explicit unknowns.
- Supported graph associations; unsupported relationships are listed as withheld.
- Checks, active and historical answers/undo, historical verification and its scope.
- Explicit unknown root cause and no claimed tested repair.
- No raw capture bodies, owner identity, session credential, public case URLs,
  raw HAR or headers. Metadata passes through best-effort redaction again.

Fragment references such as `#evidence:...` identify records inside the report;
they are not hosted links. Reports are summaries, not restorable case backups.
Review every exported file before sharing: redaction cannot guarantee detection
of every private fact or credential.

**Clear this tab** clears the working tab case and returns to the safe simulated
example. **Delete saved case** removes the owned device copy with revision checks
and clears the tab copy. Pending/unconfirmed saves retain their existing recovery
and explicit-discard behavior. Storage failures are reported rather than hidden.
Deleting a case cannot recall reports already downloaded or shared. Losing a
session cookie does not delete device files; see [local retention](LOCAL_API.md).

Verification lives in `tests/unit/import-report.test.ts`, API/store tests and
`tests/e2e/import-report.spec.ts`. Use synthetic specimens only. Actual checkpoint
results and remaining limits are recorded in `STATUS.md` and `PHASE_B2.md`.
