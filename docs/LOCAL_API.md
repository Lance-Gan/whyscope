# Local persistence and same-origin API

For the triage UI, run `npm run dev` and open `http://127.0.0.1:5173`, or run
`npm run build` then `npm run preview` at `http://127.0.0.1:4173`. Both Vite modes
mount the existing API directly at `/api` on the UI's loopback HTTP listener.
The original request and raw headers reach the same API validation; there is no
proxy, header rewrite, cross-origin allowance or additional API process.

`npm run api` remains available for API-only work at `127.0.0.1:3080`, using
Node's native TypeScript runtime and built-in HTTP/filesystem modules. It is not
needed when using the UI. No database, external service, deployment or background
browser access is needed. Use the pinned Node/npm versions for either entry point.

`WHYSCOPE_API_PORT` selects the standalone API port. `WHYSCOPE_DATA_DIR` may select
a dedicated private directory; the default is the repository's ignored
`.whyscope-data/`. Directories must be mode 0700 and data files mode 0600.
Do not commit, upload or share this directory. Stop with Ctrl+C for a clean close.
Only one server may open a directory: development, preview and the standalone
API must not simultaneously use the same data directory. The UI opens storage on
its first API request; a Vite port-binding failure does not create a storage lock.
Vite's close hooks and signal handling close the store. After an abnormal
termination such as SIGKILL, a stale
`.lock` must be removed only after confirming that its server is no longer running;
the application does not automatically break locks or overwrite case files.

The Vite integration rejects non-loopback, HTTPS, proxy and CORS overrides. Its
private directory must be outside the web root; Vite's file exclusions also deny
the private directory through `/@fs/`, including raw/import requests. Private
JSON and session files are never UI assets. These restrictions do not authorize
public hosting of either the development server or preview.

## Working in the triage UI

Opening an example or submitting text creates a case in the browser. The shared
intake redacts text and uses the same classifier as the controlled fixtures;
examples remain Simulated. The page shows initial triage and raw/source evidence,
not a completed diagnosis or tested repair. Guided/Advanced workflows share this
same case and persistence boundary. Advanced graph/timeline interactions only
change the presentation; they do not write evidence or permissions.

The redacted working case uses tab session storage, with an explicit memory-only
notice when storage is unavailable. Reloading can restore that tab case. Input
that has not been submitted for triage is only an editing draft and is not part
of this saved state. Session establishment does not send diagnostic content.

Selecting **Keep a private copy on this device until I delete it** and then
**Save a copy on this device** creates a new owned case ID. The original tab case
declares `session` retention; the explicitly authorized durable copy declares
`until-deleted`. Its hash link identifies that saved copy and is useful only with
the owning anonymous session. Keep the link if opening another case; no saved-case
listing UI is implemented.

**Save changes** uses the saved revision to prevent overwriting another tab's
updates. Clean saved copies are refreshed on initialization; unsaved case changes
are retained. **Reload saved copy** provides an explicit refresh, requiring
permission to discard unsaved case changes when present. Failed saves keep the
working case and display a failure or unconfirmed-save state rather than claiming
success. **Delete saved case** deletes the local durable copy; merely opening a
different case or closing a tab does not delete it.

## Anonymous ownership and retention

The UI first calls `GET /api/session` to resume a session. If unauthorized, it
creates one with
`POST /api/session` and `{}`. The server sets a host-only `whyscope_session` cookie:
HttpOnly, SameSite=Strict, Path=/api, with a maximum lifetime of 30 days. The response
contains only `ownerId` and `expiresAt`. Only a hash of the random token is used on
disk. There is no personal account, password, token-pasting flow or public share
URL. The browser handles the HttpOnly credential; application JavaScript does not
read it.

Every case operation derives the owner from that session; a submitted owner ID
cannot grant access. A different owner receives 404 for another owner's case,
even if they know its ID. Cases and sessions survive a clean process restart;
the same cookie restores access until expiry or revocation.

Durable saving requires every DataSource to explicitly declare
`retention: "until-deleted"`. Sources declaring `session` are rejected rather than
silently kept for longer. This is local persistence, not consent to cloud transfer.
Use case DELETE to erase a saved case. Session DELETE revokes access and clears the
cookie; it does **not** delete `until-deleted` cases. Clearing/losing the cookie or
expiry also loses API access without automatically deleting those files. There is
no account recovery in this prototype; delete cases before ending a session if
they should not remain in the private data directory.

## Endpoints and request boundary

| Request | Body / result |
| --- | --- |
| `GET /api/health` | Unauthenticated local health only |
| `POST /api/session` | Strict `{}`; creates anonymous owner/cookie |
| `GET /api/session` | Current authenticated owner/expiry |
| `DELETE /api/session` | Empty body or `{}`; revoke cookie session |
| `POST /api/cases` | Version 1 DiagnosticCase; returns `{revision: 1, case}` |
| `GET /api/cases/:id` | Owned `{revision, case}` and quoted revision ETag |
| `GET /api/cases/:id/report` | Owner-only redacted JSON report of the saved revision; fixed attachment name |
| `PUT /api/cases/:id` | Strict `{revision, case}`; revision must match saved state |
| `DELETE /api/cases/:id` | Empty body or `{}`; `If-Match: "<revision>"` required |

Writes require `Content-Type: application/json` and an exact `Origin` matching the
API URL, including its port. Host must also match; cross-origin/fetch-site requests,
query strings, unsupported encodings and invalid UTF-8 are rejected. No CORS is
enabled. Responses use JSON, no-store, nosniff and a restrictive CSP. Errors return
generic codes, not request content, cookies, paths or internal stack traces.

The request limit is the 1 MiB case budget plus 1 KiB for an update envelope.
Schema, owner, redacted flags/text, update invariants and complete diagnostic-engine
replay are checked before saving. Unredacted text is rejected; use the local T09
[import preview](IMPORT_AND_REPORTS.md) and review it before saving. New capture
text must also pass the supported format boundary. Check history needs a supported replayable
plan for a connection error, HTTP 500 or captured JavaScript TypeError; an
environment edit cannot silently invalidate old verification. Optimistic revisions
reject stale writes with 409. Files are published atomically and validated on read;
invalid requests and corrupted storage do not replace an existing case.

## Verification and limits

`npm run check` includes loopback HTTP tests, file-store restart tests, shared
dev/preview API boundaries and native command shutdown checks, plus the core suite.
`npm run test:e2e` exercises browser flows separately. Some sandboxes require
normal permission approval to bind local test ports. The standalone API is also
tested through `npm run api`, since compiled test output alone does not validate
Node's native TypeScript runtime. Consult `docs/STATUS.md` for the actual task acceptance results.

This protects sessions within a trusted local OS account; local files are not
encrypted, cookies have no port isolation, and an attacker controlling the same
OS account/local services is outside this prototype's boundary. HTTP is intentional
for loopback only. Do not expose this API through a tunnel or public interface.
Redaction remains best effort. There is no account recovery, public deployment,
full P0 acceptance, production authentication, root-cause proof or fix verification.
