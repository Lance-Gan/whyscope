# Local persistence and API (T04)

Run `npm run api` with the pinned Node/npm versions. The API binds only
`127.0.0.1:3080`; it is a separate local process from the unchanged sample UI.
It uses Node's native TypeScript runtime and built-in HTTP/filesystem modules.
No database, external service, deployment or background browser access is needed.

`WHYSCOPE_API_PORT` may select another local port. `WHYSCOPE_DATA_DIR` may select
a dedicated private directory; the default is the repository's ignored
`.whyscope-data/`. Directories must be mode 0700 and data files mode 0600.
Do not commit, upload or share this directory. Stop with Ctrl+C for a clean close.
Only one server may open a directory. After an abnormal termination, a stale
`.lock` must be removed only after confirming that its server is no longer running;
the application does not automatically break locks or overwrite case files.

## Anonymous ownership and retention

First call `GET /api/session` to resume a session. If unauthorized, create one with
`POST /api/session` and `{}`. The server sets a host-only `whyscope_session` cookie:
HttpOnly, SameSite=Strict, Path=/api, with a maximum lifetime of 30 days. The response
contains only `ownerId` and `expiresAt`. Only a hash of the random token is used on
disk. There is no personal account, password, token-pasting flow or public share URL.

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
| `PUT /api/cases/:id` | Strict `{revision, case}`; revision must match saved state |
| `DELETE /api/cases/:id` | Empty body or `{}`; `If-Match: "<revision>"` required |

Writes require `Content-Type: application/json` and an exact `Origin` matching the
API URL, including its port. Host must also match; cross-origin/fetch-site requests,
query strings, unsupported encodings and invalid UTF-8 are rejected. No CORS is
enabled. Responses use JSON, no-store, nosniff and a restrictive CSP. Errors return
generic codes, not request content, cookies, paths or internal stack traces.

The request limit is the 1 MiB case budget plus 1 KiB for an update envelope.
Schema, owner, redacted flags/text, update invariants and complete diagnostic-engine
replay are checked before saving. Unredacted text is rejected; use the local T02
preview and review it before saving. Known checks need a supported T03 plan; an
environment edit cannot silently invalidate old verification. Optimistic revisions
reject stale writes with 409. Files are published atomically and validated on read;
invalid requests and corrupted storage do not replace an existing case.

## Verification and limits

`npm run check` includes actual loopback HTTP tests and file-store restart tests,
plus the full core suite. Some sandboxes require normal permission approval to
bind a local test port. API startup must also be tested through `npm run api`, since
compiled test output alone does not validate Node's native TypeScript runtime.

This protects sessions within a trusted local OS account; local files are not
encrypted, cookies have no port isolation, and an attacker controlling the same
OS account/local services is outside this prototype's boundary. HTTP is intentional
for loopback only. Do not expose this API through a tunnel or public interface.
Redaction remains best effort; no claim of full P0 UI, browser E2E coverage,
production authentication, root-cause proof or fix verification is made.
