# WhyScope — rolling state

Updated: 2026-11-15 (Asia/Shanghai)
Current task: Phase B2 / T09–T11 — COMPLETE within the authorized non-AI P0 scope
Branch: feat/diagnostic-completion
Accepted base: 3d049a7faf094d6b79d6473b56efc126ed5b2fb9 (main)
Approved remote: https://github.com/Lance-Gan/whyscope.git — PRIVATE
Review PR: https://github.com/Lance-Gan/whyscope/pull/7 → main; not merged
Boundary: STOP after T11; no T12, live AI, auto-merge or external deployment

## Verified checkpoints

- T05–T08 and approved UI are integrated in accepted main via user-merged PR #6; baseline CI 43592242051 passed.
- T09: `26ff517ea2391e19d6be4ece8ccddcfb60d49091`, pushed/remote verified; secure local import/review, private reports and deletion. 232 core/API +65 browser tests; CI 43594409578 passed.
- T10: `e57f35c2410d43bfba5d53d93fc3747fc8d7e188`, pushed/remote verified; structured advice validation, explicit unavailable state and non-AI fallback. 248 core/API +71 browser tests; CI 43595470060 passed. Mocks are test-only.
- T11: `b66fe81` first-use/state repairs, followed by `4ef98d8f13d0205ca7a727af3d2d632fe61a7938` explanatory homepage and isolated practice tutorial. Both pushed/remote verified. Documentation checkpoint `dc1f9f2578cbd43d0e7e604eacae2bb9272ddd27` also remote verified; its push CI 43618404095 and PR CI 43618409341 passed.

## Final acceptance evidence

- `npm run check`: PASS — typecheck/lint, 248/248 core/API tests and production build. Final `npm run test:e2e`: 91/91 PASS (38.2s), zero retries; focused first-use/tutorial 20/20 PASS. Native security/API/demo subset 120/120 and official npm audit 181 dependencies/0 known vulnerabilities were verified earlier in T11; no subsequent dependency changes.
- Chrome DevTools actual desktop/narrow walkthrough and Playwright actual 1440×1000 /390×844 screenshots, keyboard/focus, responsive layout, evidence provenance, Guided/Advanced continuity, imports/reports/deletion and no-AI fallback passed. MCP minimum width is 500px; true 390 evidence uses Playwright. Details and command limits: P0_ACCEPTANCE.md / P0_SECURITY_REVIEW.md.
- Practice uses the existing HTTP fixture and engine in memory only. Actual source opening, Yes/No/Not sure, uncertain/confirmed capture scope, restart/exit and fresh-case isolation are verified. Saved case, mode, graph filter/selection, pending-save protection and unsubmitted notes/input remain intact. No final MCP console warnings/errors.
- Two earlier negative usability responses led to the focused entry and tutorial repairs. The latest actual user response is: **“更清楚，教程也比文字提示容易跟随”** (“Clearer; the tutorial is easier to follow than the text prompt”). This closes the bounded formative discoverability/baseline gate. It is one returning user's qualitative report; no measured 10–20s result, count of avoided actions or broad novice-study claim is made.
- This closeout changes documentation only. Prior source/test results remain applicable; product files and dependencies match the tested checkpoint. `git diff --check` and staged scope/secret review passed for the five documentation files. That commit's exact SHA and final remote/CI status are recorded in PR #7 and Git history.

## Remaining limitations

- No blocking issue remains for the authorized non-AI P0 delivery. Live AI integration/verification stays DEFERRED and untested; no key/provider/billing was configured.
- Redaction is best effort; HAR/general JSON/image/OCR imports unavailable; downloaded reports cannot be recalled; local OS/session isolation limits remain. No public deployment or production access. Existing non-failing ReactFlow build notice remains.
- Local preview: http://127.0.0.1:4183/ (Start → Start the tutorial for an existing case). Automated tests and the limited user feedback do not establish production performance or general usability.

## Next action

User review of PR #7. Do not merge automatically or start another task.
