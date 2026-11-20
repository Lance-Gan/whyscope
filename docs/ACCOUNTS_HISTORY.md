# Accounts and investigation history — implementation plan

Status: **implemented and locally verified; live Google unverified**. Reviewed 2026-11-21 for the user-authorized expanded T16/T17 batch. This document fixes the intended boundary before backend implementation. It does not authorize deployment, billing, additional identity providers, or automatic retention of captures.

## Existing boundary to preserve

`apps/api/src/server.ts` accepts only the strict-port `127.0.0.1` listener. It checks exact Host/Origin, fetch-site metadata, JSON mutation bodies, request size and duplicate headers. `FileCaseStore` uses private directories/files, hashed opaque session credentials, owner-scoped case paths, revision checks and validated/redacted canonical cases. The guest cookie is HttpOnly, SameSite=Strict and scoped to `/api`, with a 30-day lifetime.

`apps/web/src/case-session.ts` keeps the active working copy in sessionStorage. Durable saving requires the existing explicit retention choice and creates an owned saved copy. Foreign-owner responses, stale revisions, invalid captures and ambiguous pending saves are rejected. Authentication changes must not weaken these checks.

Guest history means **saved investigations on this device's local server**, available without registration. It is not cloud synchronization. Unsaved working copies keep their current tab/session behavior. Saved files persist across server restarts; guest access can be lost when the cookie expires or browser cookies are cleared. Case IDs are not recovery credentials. Explain this limitation and offer export or explicit account copying while access is available; do not silently delete inaccessible files or promise recovery.

## History contract

Keep existing case read, save, report and revision-checked deletion endpoints. Add an authenticated owner-scoped history listing/search, with no owner supplied by the caller:

| Endpoint | Planned request / response |
| --- | --- |
| `POST /api/history/search` | Strict JSON `{ query, status, epistemicState, sourceKind, cursor, limit }`; bounded metadata results and next cursor. POST preserves the current prohibition on query-string API paths. |
| `GET /api/cases/:id` | Existing canonical case and revision; reopen only after ownership validation. |
| `GET /api/cases/:id/report` | Existing redacted report export; no raw captures or ownership identifiers. |
| `DELETE /api/cases/:id` | Existing `If-Match` revision check; a conflict preserves the saved case. |

History metadata: case ID, revision, redacted title, case creation/update times, actual save time when recorded, status, provenance, source kinds and evidence count. Label save time as save time, never as event time. Search metadata, not raw capture contents. Validate query length, filter enums, cursor shape and page size; suggested limits are 200 query characters and 50 results per page. Do not silently truncate the searchable history. Metadata must not expose another owner's existence, raw evidence, tokens or filesystem paths.

Initially derive listings from validated private store records; add a persistent index only if measured scale requires it. Preserve existing saved cases. Listing, pagination and deletion must work for guests as well as accounts. UI reopening must guard dirty or pending work, load the authoritative revision, and retain the same diagnostic/provenance rules. Errors and empty results remain distinct.

## Optional Google identity and sessions

Use only Google Identity Services (GIS) authentication. Load its official script only after an explicit sign-in action and when configured. Use the official button and popup callback; no One Tap or automatic sign-in is needed. Send its transient ID token directly to the same-origin API and discard it. Never put it in URLs, logs, reports, localStorage or sessionStorage. The public client ID is configuration, not a secret; this ID-token flow needs no client secret, access token or refresh token. Only ordinary identity scopes are needed. [Official GIS setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid), [authentication versus authorization](https://developers.google.com/identity/gsi/web/guides/integrate).

Keep `GET/POST /api/session` success payload exactly `{ ownerId, expiresAt }` for current clients. Add separate status and challenge routes:

| Endpoint | Implemented behavior |
| --- | --- |
| `GET /api/auth` | Current guest/account mode, limited account display label, and Google configuration availability; expose a client ID only when configured. |
| `POST /api/auth/google/challenge` | Same-origin JSON request; create a cryptographically random, short-lived, single-use nonce bound to the current opaque session. Suggested expiry: two minutes. |
| `POST /api/auth/google` | Strict `{ credential, nonce }`; validate the bound challenge and verified token, consume the nonce atomically, resolve a local account owner and rotate the account session. |
| `POST /api/auth/logout` | Revoke the current account session and expire its cookie. Retained guest access remains separate. |

Verify Google's signature and key rotation, configured audience, Google issuer and unexpired token. Require the verified nonce to match the session-bound challenge; reject replay and concurrent reuse. Identify accounts by verified Google `sub`, never by email or a client-supplied owner ID. Store only the minimum local account mapping/display information. [Google token verification](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token), [nonce and callback reference](https://developers.google.com/identity/gsi/web/reference/js-reference).

Retain exact Origin/Host/fetch-site and JSON checks on the callback POST. The callback needs the application's own session-bound challenge; GIS's separate HTML/direct-POST flow requires matching `g_csrf_token` cookie/body values and is **not** the planned flow. Do not add a broad cross-origin or form-post exception. Initial proposed limits: 16 KiB authentication body, 10 challenges and 5 credential submissions per minute per session, plus a bounded global verification rate and timeout. Use uniform rejection messages without token contents. Authentication unavailable, malformed claims and key-fetch failure must fail closed.

Prefer a separate HttpOnly account cookie while retaining the existing guest cookie. Account tokens and guest tokens must be typed and non-interchangeable. A valid account session determines the active owner; logout or expiry can restore only the independently valid guest identity, never access to the former account. Rotate tokens after sign-in, revoke the replaced account token, and clear expired account cookies. Cookie flags retain the current loopback constraints; any future non-loopback service would require a separately authorized HTTPS design with Secure cookies.

The client must detect owner changes before displaying cached account material. Block sign-in/out during unresolved saves; offer an explicit save/discard choice for dirty work. After logout, clear account working-copy caches and UI state. Notify other tabs without putting credentials in the message; revalidate on focus and before mutations, and clear mismatched account caches. Preserve full guest access when Google is disabled or unavailable.

## Explicit guest-to-account copying

`POST /api/history/migrate` is an explicit **copy** operation, requiring both the current valid guest credential and the verified account session. Accept only selected case IDs and expected revisions, with `permission: "copy-guest-history"`; no caller-supplied source/target owner. Bound each request, initially to 20 cases.

Generate new case IDs and use the existing `copyForSave` identity-remapping semantics: update case/owner identity fields throughout the copied case while preserving evidence bytes, source permissions, provenance, timestamps and diagnostic progress. Revalidate the complete result. Record a durable source/revision-to-copy mapping so retries return the same copies rather than duplicates. Never rewrite originals, automatically delete them, or describe a copied record as a new capture. Explain that guest originals remain accessible under guest access. A partial failure must identify completed copies and allow safe retry without reporting the whole migration complete.

## Dependency decision and deferred live setup

Google recommends a vetted client/JWT library for verification. Prefer **one server-only `google-auth-library` dependency**, justified by signature/claim verification and signing-key rotation instead of custom JWT security code. Pinned official `google-auth-library@11.3.4` installed in the API workspace only with lifecycle scripts disabled;21packages added by npm. Installation audit reported0vulnerabilities. Subsequent production audit also reported0known vulnerabilities; the tree includes a nonblocking transitive `node-domexception` deprecation notice.

Registry metadata actually checked with:

```sh
npm view google-auth-library version engines dependencies dist.unpackedSize --json --fetch-timeout=10000 --fetch-retries=0
```

Observed latest version: **11.3.4**, declared Node engine **`>=22`**, package unpacked size **785,192 bytes**, six direct dependencies. This engine range includes repository Node **26.8.1**; actual local runtime and official signed-token tests pass on Node26.8.1; live Google compatibility remains deferred. The unpacked size is this package alone, not its full dependency tree or browser cost. Pin the evaluated version and audit its lockfile before accepting it. [Official registry metadata](https://registry.npmjs.org/google-auth-library/latest).

No Google configuration variable or authentication dependency was found in the tracked API/client configuration; no secret files were opened. Live Google verification remains deferred. To enable it later:

1. In an owned Google project, configure the OAuth app's branding/audience and a **Web application** client, using only the default `openid`, `email`, `profile` identity scopes. Do not enable paid APIs, Firebase Authentication, Cloud Identity Platform, hosting, trials or billing. Standalone GIS setup does not list billing activation; do not generalize this into a price guarantee for other Google products.
2. Register the actual local application's JavaScript origin in that client. Google's local setup examples use `http://localhost` and `http://localhost:<port>`. WhyScope currently uses strict `http://127.0.0.1:<port>`; confirm the owned client's accepted origin and perform a real test before claiming compatibility. Do not broaden the API Host allowlist or change origins merely to bypass a failed login.
3. Supply the server setting `WHYSCOPE_GOOGLE_CLIENT_ID`; serve only its public value through `/api/auth`. Do not commit downloaded credentials or add a client secret to browser variables. Missing configuration keeps Google sign-in unavailable while guest features work.
4. Review the exact GIS script/frame/connect allowances and popup/referrer requirements for the sign-in UI using the setup guide. Do not relax API JSON security headers. Run real sign-in, cancellation, sign-out, expiry and return-login tests using the owned configuration. Record browser/version and observed outcomes.
5. Mark external verification complete only after those real tests. Local mocks and generated signed test tokens do not establish live Google integration.

## Required local acceptance before integration

- Existing guest ownership, persistence, revision conflicts, redaction and report tests remain passing; no signup is required for history search/filter/reopen/export/delete.
- History isolation covers foreign IDs/cursors, malformed filters, bounded responses, restart, deleted records, corrupt storage and legacy saved cases.
- Authentication tests cover tampered/unsigned tokens, wrong audience/issuer, expiry, missing/wrong/replayed nonce, rate limits, configuration absence, key rotation/fetch failure, session rotation and revocation.
- Migration tests cover both-credential requirements, unrelated guests/accounts, stale revisions, retry/idempotency, partial failure and unchanged original bytes/provenance.
- Browser tests cover dirty/pending work, guest persistence across restart, identity changes in multiple tabs, logout cache clearing, cancellation and disabled Google UI.
- Test doubles are injected by test constructors only, never exposed by a runtime environment flag or login endpoint. No live Google request is required for the local test suite.

## Pre-implementation race review

The existing local API has one guest identity, but account switching introduces a new two-request race: authenticating first and then deleting by only case ID/revision could target a different owner after another tab switches cookies. Add an expected-principal request precondition, checked against the identity authenticated for that same request; it must never let a caller select an owner. Cover reads/reports as well as mutations and history migration. Preserve existing guest tests while requiring the account client's ownership precondition.

Account-associated tab caches must be withheld until their principal is revalidated; an identity mismatch must clear inaccessible content, drafts and selections instead of retaining a readable old-owner case under a notice. Broadcast/focus revalidation complements, but does not replace, the server request precondition.

The current Vite middleware constructs `createApiHandler` per request. Account challenges, rate limits and verifier state must instead share one runtime per mounted API/store. Consume nonce challenges atomically; do not hold the file store's global mutation queue during external signature-key fetches. Keep legacy `{ownerId, expiresAt}` and `{case, revision}` responses compatible, with account metadata on its own endpoint.

## Implemented local verification so far

Store focused suite28/28PASS, including private account/guest namespaces, rotation/revoke, owner-bound signed pagination,55records across restart, legacy save-time nulls, sidecar integrity, explicit idempotent copy and recovery/conflict controls. API/auth/legacy focused suite37/37PASS, including actual generated RSA-signed tokens verified by the official library, malformed claims, key changes/failure, no-config/no-network behavior, bounded rates/nonces and logout during verification/publication. These tests do not establish live Google authentication.

Initial new browser run5/9 passed: configured test identities exposed a mismatch between client/server public clientID syntax; aligned the client validator. The next run9/9PASS(15.9s), using constructor-only injected identities and real local cookie/ownership/nonce routes. It also exposed a React sibling-key warning; distinct history/account keys fixed. Client cache restoration is undergoing additional owner/race negative tests before the final acceptance gate. No credential, token or account secret was supplied or persisted in diagnostic data.

The final client race suite now passes33/33 focused checks (15account-session,14legacy session,4client validators), including delayed old-owner409 bodies, revoked-session GET/PUT/DELETE401 and old401 after a new owner. `npm run check` passes typecheck, lint,397/397 core/API tests and both builds. Protected401 clears invalid identity; obsolete errors cannot mutate new-owner content. Full browser regression remains pending at this record.

Actual Chrome DevTools desktop1440/mobile390 inspection found and fixed a header cascade overflow; the mobile viewport and document now both measure390px. The first keyboard check exposed native modal Tab escape and focus loss on unmount; explicit Tab wrap and layout-effect close/focus restoration fixed both. The revised10-test history suite passed16.9s, zero retries, with console/page-error audit; screenshot artifacts show only authored simulated cases. Additional expired-session browser negatives are being added before the final checkpoint gate.

Final checkpoint gate: `npm run test:e2e` **129/129PASS (1.2m)**, two workers, zero retries. Includes12 history/account cases, actual expired-cookie export/delete401, previous117 feature checks, console audit and desktop/mobile screenshots. No stale download/delete, saved records remain intact, old-account content does not return after reload. `npm run check` **397/397PASS**, typecheck/lint and web/extension build PASS. The main client bundle is562.84kB minified/164.04kB gzip at the final checkpoint build; existing size/ReactFlow notices remain nonblocking. No live Google claim; the exact setup steps above remain deferred.
