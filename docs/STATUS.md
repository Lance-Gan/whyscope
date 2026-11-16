# WhyScope — rolling state

Updated: 2026-11-16 (Asia/Shanghai)
Current task: Phase C / T12 — IN PROGRESS, awaiting native Cancel verification; T13–T15 not started
WIP backup branch: wip/professional-diagnostics-t12
Intended completed-task branch: feat/professional-diagnostics
Accepted base: 66b83818e1cece1f5b95d214dfadd6c2b8a6c24f (main)
Approved remote: https://github.com/Lance-Gan/whyscope.git — PRIVATE
Prior B2 PR: https://github.com/Lance-Gan/whyscope/pull/7 — MERGED by user; merge CI43622338656 SUCCESS
Boundary: authorized T12 → T15; STOP after T15; no T16/T17, live AI, auto-merge or production changes

## Current Phase C progress

- Verified PR #7 merged at2026-11-14T17:39:59Z; final B2 commit1d1f245 is an ancestor of latestmain66b8381. Accepted-main CI passed. Clean feature branch created from this base.
- Brief Chrome DevTools usability preflight found no critical functional issue; noncritical T17 candidates recorded in PHASE_C_USABILITY.md. No redesign begun.
- T12 MV3 extension, strict/redacted capture intake and explicitly reviewed workspace handoff implemented. Final `npm run check`: typecheck/lint, 256/256 core/API tests and web/extension builds PASS. Final `npm run test:e2e`: 100/100 PASS (44.3s), zero retries, including all previous 91 cases, three handoff-negative cases and six actual extension integration cases.
- No new dependency; lockfile adds only the extension workspace. Existing MCP lacks extension management, so isolated Playwright Chromium is used; no MCP reconfiguration/install.
- Actual disposable Chromium integration passed real HTTP 500/connection-reset capture, sensitive header/body/cookie/query omission, wrong-tab/origin/replayed handoff refusal, revoked/pending-ticket cleanup, mode continuity, API save/reopen/report/delete and internal/same-origin navigation. Browser-discovered listener-refresh and inaccessible-navigation cleanup defects were fixed and verified. True390px screenshots, keyboard and focus checks passed; Chrome DevTools reviewed the invalid-handoff recovery at1440/actual500px.
- User unlocked Mac on2026-11-16. Native window control still could not select the disposable window. The user's manual Start in a fresh profile produced a real127.0.0.1 host grant and armed capture without preapproval/mocks; switching tabs stopped it with0 events. That profile was closed and removed. A native Allow-button click itself was not observed.
- **Remaining gate:** actual refusal remains unverified; the user's later “no dialog” report is not a Cancel result. A new no-grant profile is open with the real toolbar-selected127.0.0.1:57892 target and enabled Start. User assistance with Cancel was requested; the harness then checks the actual denied notice, restored controls and a realHTTP500 with no collection. T12 is not accepted and T13 cannot start.
- Resume verification: actual `browser.version()` reports Chromium159.0.8154.6; all6 extension integration tests passed again(12.7s), followed by complete `npm run check`(256/256 core/API, typecheck/lint/build) and `npm run test:e2e`(100/100). Product tree remains the prior passingdb66b32. Prior incorrect157 label was removed from PHASE_C_VERIFICATION.md.
- Preserve this as a clearly marked WIP backup, not a verified milestone; no Phase C PR or merge. Current account `Lance-Gan` (User), approved origin and PRIVATE visibility reverified. Exact backup SHA and remote verification are recorded in Git history and the handoff report.
- PHASE_C.md contains the batch ledger and boundaries. T13–T15 have not begun.

## Earlier completed B2 checkpoints

- T05–T08 and approved UI are integrated in accepted main via user-merged PR #6; baseline CI 43592242051 passed.
- T09: `26ff517ea2391e19d6be4ece8ccddcfb60d49091`, pushed/remote verified; secure local import/review, private reports and deletion. 232 core/API +65 browser tests; CI 43594409578 passed.
- T10: `e57f35c2410d43bfba5d53d93fc3747fc8d7e188`, pushed/remote verified; structured advice validation, explicit unavailable state and non-AI fallback. 248 core/API +71 browser tests; CI 43595470060 passed. Mocks are test-only.
- T11: `b66fe81` first-use/state repairs, followed by `4ef98d8f13d0205ca7a727af3d2d632fe61a7938` explanatory homepage and isolated practice tutorial. Both pushed/remote verified. Documentation checkpoint `dc1f9f2578cbd43d0e7e604eacae2bb9272ddd27` also remote verified; its push CI 43618404095 and PR CI 43618409341 passed.

## Earlier B2 acceptance evidence

- `npm run check`: PASS — typecheck/lint, 248/248 core/API tests and production build. Final `npm run test:e2e`: 91/91 PASS (38.2s), zero retries; focused first-use/tutorial 20/20 PASS. Native security/API/demo subset 120/120 and official npm audit 181 dependencies/0 known vulnerabilities were verified earlier in T11; no subsequent dependency changes.
- Chrome DevTools actual desktop/narrow walkthrough and Playwright actual 1440×1000 /390×844 screenshots, keyboard/focus, responsive layout, evidence provenance, Guided/Advanced continuity, imports/reports/deletion and no-AI fallback passed. MCP minimum width is 500px; true 390 evidence uses Playwright. Details and command limits: P0_ACCEPTANCE.md / P0_SECURITY_REVIEW.md.
- Practice uses the existing HTTP fixture and engine in memory only. Actual source opening, Yes/No/Not sure, uncertain/confirmed capture scope, restart/exit and fresh-case isolation are verified. Saved case, mode, graph filter/selection, pending-save protection and unsubmitted notes/input remain intact. No final MCP console warnings/errors.
- Two earlier negative usability responses led to the focused entry and tutorial repairs. The latest actual user response is: **“更清楚，教程也比文字提示容易跟随”** (“Clearer; the tutorial is easier to follow than the text prompt”). This closes the bounded formative discoverability/baseline gate. It is one returning user's qualitative report; no measured 10–20s result, count of avoided actions or broad novice-study claim is made.
- This closeout changes documentation only. Prior source/test results remain applicable; product files and dependencies match the tested checkpoint. `git diff --check` and staged scope/secret review passed for the five documentation files. That commit's exact SHA and final remote/CI status are recorded in PR #7 and Git history.

## Earlier B2 limitations

- No blocking issue remains for the authorized non-AI P0 delivery. Live AI integration/verification stays DEFERRED and untested; no key/provider/billing was configured.
- Redaction is best effort; HAR/general JSON/image/OCR imports unavailable; downloaded reports cannot be recalled; local OS/session isolation limits remain. No public deployment or production access. Existing non-failing ReactFlow build notice remains.
- Local preview: http://127.0.0.1:4183/ (Start → Start the tutorial for an existing case). Automated tests and the limited user feedback do not establish production performance or general usability.

## Next action

Complete native Cancel and the no-capture check in the prepared disposable browser, then close and sync the T12 checkpoint before T13.
