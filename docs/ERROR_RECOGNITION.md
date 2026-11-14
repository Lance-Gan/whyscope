# Deterministic recognition (T02)

`classify(input, context)` in `packages/diagnostic-core/src/recognition.ts` is a
pure local function. It returns one derived observation, its redacted text
evidence, an explanation, unknowns and manual read-only actions. A simulated
source produces simulated records. It does not access a browser, call a model,
fetch a URL, retry a request or run text as code.

The context explicitly supplies `caseId`, `ownerId`, `observationId`, `evidenceId`,
`recordedAt` and a `DataSource`. IDs must be distinct and the source must belong
to that case/owner. Revoked and model sources are rejected. Recording/collection
time comes from the caller; event time remains `null`. Callers retain the source
in the case and merge the returned records through `validateCaseUpdate`.
Recognition never creates a Trace ID, verification record or root-cause claim.

## Supported signatures

- Standalone Chrome `ERR_CONNECTION_RESET`, `ERR_CONNECTION_REFUSED`,
  `ERR_TIMED_OUT`, `ERR_CONNECTION_TIMED_OUT`, `ERR_NAME_NOT_RESOLVED`,
  `ERR_CONNECTION_CLOSED`, and `ERR_INTERNET_DISCONNECTED`, optionally with
  `net::` or the standard failed-resource prefix.
- A JavaScript TypeError header followed by a V8-style stack frame.
- An explicit HTTP status line for 400–599, including HTTP/1.0, HTTP/1.1, HTTP/2
  and HTTP/3 forms. An arbitrary number, URL or quoted instruction is insufficient.

Unsupported formats return `unknown`; multiple different supported signals
return an explicit ambiguous `unknown`. Repeated identical signals are deduplicated.
This intentionally small recognizer does not promise universal log parsing.
ERR_CONNECTION_RESET does not identify the resetting side or intermediary.
HTTP 500 does not establish an application-code defect or responsible component.

## Text boundary

`redactDiagnosticText` rejects nontext and input larger than 8,192 UTF-8 bytes.
It normalizes line endings, removes hiding control characters, masks sensitive
header values (including quoted/folded forms), common secret fields, URL userinfo,
query values, fragments, email addresses, home-directory names and known token/key
shapes. Redaction-expanded output is also bounded; truncation is disclosed.

Redaction is best effort, not a guarantee that arbitrary text contains no private
information. The caller receives a warning to review the preview before external
sharing; T02 performs no external transfer. Render returned text as text, never
as HTML. No raw unredacted copy is included in the recognition result.

`tests/unit/recognition.test.ts` contains table-driven recognition and provenance
tests; `tests/unit/redaction.test.ts` covers sensitive data, limits and hostile
text. These are authored test inputs, not observed faults or successful repairs.
