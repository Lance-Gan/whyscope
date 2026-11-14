# WhyScope — rolling state

Updated: 2026-11-14 (Asia/Shanghai)
Batch: T05 → T06 → T07 → T08 only; T09 not authorized
Current task: T06 — verified locally; checkpoint push pending; T07/T08 not started
Branch: feat/interactive-diagnostics
Accepted main: 69616f554eb84d9754eff60976e74161cceda23c (merged PR #2)
Last verified push: T05 0f7a48089a8d717a7f5dc378b4f4e9b1fecfc294
Approved remote: https://github.com/Lance-Gan/whyscope.git — PRIVATE

## Actual results

- T05 complete: 180 tests + 4 browser tests, real three-scenario captures, verified push, CI 43571514007 success. T01–T04 preserved; 72 old engine outputs compared identical.
- T06 adds React initial triage, real classifier/unknown handling, raw source reader, same-origin local API, explicit device-copy retention, tab reload and save/conflict/delete recovery. No MCP changes; only Anthropic text-based frontend-design evaluated/applied after comparison, no Skill installation/hooks. Design: UI_DESIGN_BRIEF.md.
- `npm run check`: 201/201 tests PASS; typecheck/lint/build PASS, including pending-save navigation guard. `npm audit --audit-level=low`: 0 vulnerabilities.
- `npm run test:e2e`: 17/17 PASS (8.3s): no-login demos, real classification, unknown/empty/revoked, inert markup/redaction, keyboard, 1440/390px, exact tab reload, actual save/read/delete, multi-tab 409 recovery, draft preservation, delayed/failed save and offline session.
- Session save recovery tests use actual FileCaseStore: lost response retries the same candidate; dirty changes require explicit discard to reload. No successful save reported before confirmation.
- Existing DevTools MCP: built desktop/narrow rendering, switches and raw reader reviewed. Actual minimum narrow width 500px; Playwright verified true 390px. Synthetic screenshots and measured contrast in docs/visual-review/.
- Fixed mobile case discoverability, unsubmitted-draft loss, legal empty/revoked-case rendering and stale revision recovery during review.
- Playwright default SIGKILL left a synthetic test lock; isolated reproduction confirmed cause. Now sends SIGTERM (5s grace), each run has its own ignored data path. Latest run .cache/e2e-data-68111 lock absent; no user lock removed.

## Limits / next action

- Local trusted-device prototype, best-effort redaction, one plan/case, no saved-case listing or account recovery. Keep durable links and delete before losing anonymous cookie access. No production access/deployment/merge.
- First useful interaction is tested, not a completed user study. Guided/Advanced and graph are not yet implemented. Pending response cannot survive a closed tab if browser storage itself is unavailable; UI reports memory-only limits.
- Next: commit and verify the T06 push, then implement T07 shared investigation modes.
