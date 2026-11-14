# P0 security and privacy review

Reviewed 2026-11-14 for T11 on `feat/diagnostic-completion`, starting from verified
T10 commit `e57f35c2410d43bfba5d53d93fc3747fc8d7e188`. Runtime: Node v26.8.1,
npm 11.19.0. This records checks actually executed against the local application;
it is not a public-deployment assessment or a live-model evaluation.

## Executed checks

The following native TypeScript run passed **120/120 tests**. Tests used authored
specimens, temporary private directories and disposable `127.0.0.1` listeners.
Normal permission approval was used for loopback binding; no production service
or personal diagnostic capture was accessed.

```sh
node --test tests/unit/api-startup.test.ts tests/unit/api.test.ts tests/unit/store.test.ts tests/unit/local-api.test.ts tests/unit/case-session.test.ts tests/unit/demo-app.test.ts tests/unit/demo-catalog.test.ts tests/unit/schema-boundaries.test.ts tests/unit/redaction.test.ts tests/unit/import-report.test.ts tests/unit/advice.test.ts tests/unit/advice-security.test.ts tests/unit/evidence-view.test.ts
```

| Boundary | Actual verification | Result |
| --- | --- | --- |
| Local hosting | API, demo, Vite dev and preview bind loopback; non-loopback overrides fail before private storage opens. Host/Origin/Fetch-Site, duplicate headers, queries, traversal and unsupported methods are rejected. No CORS or proxy header rewrite. | PASS |
| Private storage | 0700 directories, 0600 files, hashed session credentials, HttpOnly/SameSite cookies, owner-scoped CRUD, CAS revisions, atomic writes, symlink/second-writer rejection and shutdown lock cleanup. Vite `/@fs/` cannot return private case files. | PASS |
| Untrusted import | UTF-8 byte limits, MIME/extension checks, binary/invalid Unicode rejection, HAR/escaped-header containers, complete JSON and multiline active HTML rejection. Exact checked-in controlled-event compatibility does not trust a client `simulated` label. | PASS |
| Redaction | Synthetic Authorization/Cookie/token/private-key specimens, URL credentials/query values/fragments, personal path/email patterns, folded/control-split headers and repeated validation. Rejection errors do not echo submitted data. | PASS; best effort, not a guarantee for arbitrary secrets |
| Report and deletion | Owner-authorized fixed-name JSON download, no-store/nosniff, no raw capture/owner credential export, preserved evidence references and narrow verification scope. Revoked/foreign sessions fail; deletion removes saved bytes and subsequent report/read access. | PASS |
| State continuity | Shared case and history survive mode switching, restart, deep-link restore and save/reload. Lost-save-response recovery reuses its candidate; pending saves block replacement; stale CAS cannot discard another revision. Old captures remain removable. | PASS |
| Evidence honesty | Controlled events retain emitted IDs/timestamps. Connection/JavaScript examples do not acquire invented links; model-derived and source-free relations cannot become observed graph support. Unknown times/root cause remain explicit. | PASS |
| Controlled live demo | Actual local HTTP exception returns its emitted events, repeated TCP resets really fail without HTTP responses, supplied test credential headers are absent from responses/logs, and arbitrary destinations/write methods are denied. Browser JavaScript walkthrough is covered separately by browser QA. | PASS for executed native checks |
| Optional advice | Live path stays unavailable; malformed inputs safely retain deterministic fallback. Wrong-kind/cross-case/revoked/model-tainted references, conflicting claims, oversized/executable objects, stale snapshots, concurrent/failed requests and timeouts fail closed. Canonical cases are unchanged. | PASS; test adapters only |
| Async validation | Regression installs getters after reply preflight but before SHA completion. Detached request/reply copies prevent getter execution and caller mutation from changing validated claims. | PASS |

## Dependency and repository review

The first audit attempt inside the restricted environment failed with
`getaddrinfo ENOTFOUND registry.npmjs.org`; npm also could not write its normal
user-cache log directory. This was an environment failure, not a clean audit.
After normal permission approval, this read-only official-registry command passed:

```sh
npm audit --registry=https://registry.npmjs.org --json --fetch-retries=0 --fetch-timeout=15000 --cache=/private/tmp/whyscope-t11-audit-cache
```

The registry reported **0 vulnerabilities** across **181 dependencies**, including
development dependencies. No `audit fix`, install, dependency update or lockfile
change was performed. This is the registry's known-advisory result on the review
date, not proof that dependencies contain no vulnerabilities.

Read-only GitHub verification returned `nameWithOwner: Lance-Gan/whyscope`,
`visibility: PRIVATE`, `isPrivate: true`:

```sh
gh repo view Lance-Gan/whyscope --json nameWithOwner,url,visibility,isPrivate
```

Source/manifests and tracked paths were inspected with `rg`, `git ls-files` and
`git diff`. Findings:

- Production has no model SDK, AI endpoint, credential lookup, billing setup or
  provider invocation. `provider.suggest` is invoked only in the test fixture;
  production environment reads select local ports and the private data directory.
- Application requests use existing same-origin case/session APIs or the local
  controlled demo. No arbitrary diagnostic URL fetcher was added. CI has
  `contents: read` and check/browser jobs, with no deployment job.
- `.gitignore` excludes credentials, environment files, private keys, personal
  browser profiles, storage state, real captures/HAR/network logs, temporary data,
  `.DS_Store`, `.Rhistory` and `__MACOSX`. No matching prohibited artifact appeared
  in the tracked-path scan.
- Credential-shaped string scanning of tracked text identified only explicit
  synthetic redaction/identifier specimens in `tests/unit/import-report.test.ts`.
  No real credential was found by this bounded scan; it is not an exhaustive
  secret-detection guarantee.
- The 33 tracked PNGs were all under `docs/visual-review`; a read-only PNG chunk
  inspection found no text/EXIF metadata chunks. The two T09 preview screenshots,
  selected-canvas screenshot and pre-redesign desktop screenshot were visually
  sampled: they show simulated demo or authored `example.test` input and redacted
  authorization values. This was a sample of pixel content, not forensic review
  of every historical screenshot.
- `git diff --check` passed. This review did not change code or dependencies.

## Limits and outstanding P0 acceptance

No new blocking security defect was reproduced in the reviewed local boundaries.
The earlier import-format, async file-selection and async advice-validation defects
have regression coverage; the executed tests passed.

This does **not** complete T11 on its own. The initial real-user first-use feedback
reported too much information and an unclear starting point. A revised flow still
requires real-user re-evaluation and the required baseline comparison; automated
browser tests cannot establish discoverability or troubleshooting benefit.
Full browser/accessibility/performance checks and the final integration gate are
recorded by the T11 owner separately.

Live AI integration, external model requests, provider privacy/retention,
server-side keys and production quotas remain **deferred and untested**. There is
no public running deployment: GitHub is private source synchronization, not
hosting. The isolated loopback demo was tested, and no public exposure was created.
Same-OS-user file access, redaction false negatives, and already-downloaded/shared
report copies remain explicit limits; deleting a case cannot recall those copies.
T12, extensions, OTel and 2.5D are outside this review.
