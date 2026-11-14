# WhyScope — rolling state

Updated: 2026-11-14 (Asia/Shanghai)
Current batch: Phase A — COMPLETE, T01/T02/T03/T04 verified and pushed; awaiting review
Branch: codex/phase-A-diagnostic-core / origin/codex/phase-A-diagnostic-core
Approved remote: https://github.com/Lance-Gan/whyscope.git — PRIVATE
Verified pushed checkpoints: T01 0fe4fa6; T02 d7ccea8; T03 2f0c66c; T04 96086c3 (remote SHAs matched)
Verified implementation HEAD: 96086c39cd9d8bbff8a50126870bbaf9291b5ae4
PR: https://github.com/Lance-Gan/whyscope/pull/2 — OPEN; not merged
T05 not started or authorized; PRE00/T00 preserved

## T04 changes

- Minimum Node loopback API + atomic private JSON files, with persisted anonymous sessions and per-request owner isolation. No database, external dependency or production operation added.
- Create/read/update/delete owned cases; revision conflicts reject stale writes. Session cookies are HttpOnly/SameSite=Strict; only token hashes are used on disk; session revocation/expiry enforced.
- Schema, redaction, provenance/update invariants and complete T03 replay validated before save and on read. Unsafe text, false verification, environment/history corruption and cross-owner access rejected without overwriting good data.
- Exact loopback Host/Origin, fetch-site, JSON MIME/UTF-8/size limits and generic no-store responses; no CORS, URL fetching or public sharing. Files 0600/directories 0700; one writer per directory.
- Durable saving requires explicit source retention until-deleted; session-only sources rejected. Case deletion and session revocation remain separate; documented in docs/LOCAL_API.md.
- Native Node TypeScript startup and shutdown supported; default private data directory ignored by Git. Sample web UI unchanged; T01 schema unchanged.

## Observed final local verification

- npm ci PASS from the updated lockfile; npm run check PASS: strict typecheck, lint, 133/133 tests, Vite build. npm audit: 0 vulnerabilities.
- Tests include all prior core/recognition/replay cases, real loopback HTTP owner CRUD/denial, cookie/session/revision checks, invalid JSON/MIME/UTF-8/oversize/Host/Origin, retention, corruption preservation and identical verified evidence/check state after server/store restart.
- Actual npm run api regression: native TS startup, HTTP health 200, empty stderr, signal shutdown and lock removal PASS; temporary servers/data cleaned up. Independent store/API review 15/15 PASS.
- Initial HTTP tests hit sandbox listen EPERM; normal approved execution passed without weakening loopback restrictions. Found/fixed unsupported TS parameter properties and duplicate forwarded shutdown signals retaining the lock; native CLI regression now covers both.
- Found/fixed session-retention mismatch by requiring explicit until-deleted before durable save. No unresolved acceptance failure remains.
- T01 CI 43562047853, T02 CI 43562663956, T03 CI 43563543406 all SUCCESS at exact checkpoints. T04 full-suite CI 43565005789 SUCCESS at 96086c3.
- git diff --check/staged check and 15-file scope/credential scan PASS; T04 push/remote SHA verified. Existing optional fsevents script warning remains; installation/build/startup pass without enabling broad scripts.

## Limitations

- One diagnostic plan per case, for connection errors or HTTP500; verified means matching user-reported symptom/context, not a root cause or tested fix. No P0 UI or browser E2E claim; E2E placeholder remains zero tests.
- Trusted local OS account only: files are not encrypted and cookies lack port isolation. Losing/expiring/revoking a session loses API access but does not delete until-deleted cases; delete before ending access if desired. No account recovery or public deployment.
- Text redaction remains best effort. All tests use authored fixtures, not actual fault observations. PRE00/MCP historical limitations unchanged.
- Git direct github.com:443 timed out; verified existing system proxy 127.0.0.1:7890 is used per command with HTTP/1.1. Global Git/network settings unchanged.

## Next action

- Review PR #2. No implementation blocker remains; T05 and merging require further authorization.

This documentation follow-up records the verified implementation SHA above; its own branch HEAD is available through git/PR history without a self-referential hash.
