# WhyScope — rolling state

Updated: 2026-11-15 (Asia/Shanghai)
Current task: Phase B2 / T11 — ENGINEERING VERIFIED; TUTORIAL HUMAN ACCEPTANCE PENDING
Branch: feat/diagnostic-completion
Accepted base: 3d049a7faf094d6b79d6473b56efc126ed5b2fb9 (main)
Approved remote: https://github.com/Lance-Gan/whyscope.git — PRIVATE
Boundary: T09 → T10 → T11; one review PR, no auto-merge, T12 or live AI
Draft PR: https://github.com/Lance-Gan/whyscope/pull/7 → main (OPEN, not merged)

## Completed checkpoints

- T09: `26ff517ea2391e19d6be4ece8ccddcfb60d49091`, pushed and remote SHA verified. Secure local import/review, private reports and deletion. 232 core/API +65 browser tests; CI 43594409578 SUCCESS.
- T10: `e57f35c2410d43bfba5d53d93fc3747fc8d7e188`, pushed and remote SHA verified. Structured advice validation and deterministic unavailable/fallback; mocks only in tests. 248 core/API +71 browser tests (final affected 6/6 rechecked); CI 43595470060 SUCCESS.
- Accepted UI/T05–T08 remain integrated in main via user-merged PR #6; baseline CI 43592242051 SUCCESS.

## Current T11 homepage/tutorial repair (2026-11-15)

- Explicit product introduction and primary three-stage tutorial; sample/own-error/Advanced remain available. The tutorial uses the existing HTTP fixture and engine in memory only. No changes to the diagnostic engine, API or dependencies.
- Practice answers cannot replace the current case or carry into a fresh case. Browser coverage verifies saved case, mode, evidence selection/time filter, unsubmitted note/input and pending-save protection.
- `npm run check`: PASS — typecheck/lint, 248/248 core/API tests, production build. Focused browser checks: 20/20 PASS. Final full `npm run test:e2e`: 91/91 PASS (38.2s), zero retries. Earlier full91 run also passed before the last desktop-focus refinement.
- Actual desktop and narrow Chrome DevTools walkthrough plus Playwright true390 keyboard/layout checks; four new controlled screenshots reviewed. Tightened mobile spacing/focus and kept exit/restart visible. Original case snapshot unchanged after tutorial; final MCP warning/error list empty.
- Tutorial checkpoint `4ef98d8f13d0205ca7a727af3d2d632fe61a7938` committed and pushed; remote SHA independently matched. Staged paths/diff, credential patterns and PNG metadata reviewed. PR #7 stays OPEN/draft. Push CI43618331489 and PR CI43618337830 are in progress at this checkpoint; see PR checks for their final status.
- No external AI, install, public deployment or next task. Preview remains http://127.0.0.1:4183/; use Start → Start the tutorial for an existing case.

## Earlier T11 results (2026-11-14)

- Addressed real first-use confusion with a focused start, sample/own-error/Advanced entry, actual source-to-check guidance and collapsed initial raw detail. Kept the warm-white identity, graph/timeline/inspector and diagnostic engine.
- Browser QA found and fixed lazy source-readiness, lost offline-service notice and Start/Return draft/view loss. The workbench now stays mounted and inert while hidden. Notes, selected tabs, evidence and filters survive returning.
- `npm run check`: PASS — typecheck, lint, 248/248 core/API tests, production build. Final frozen `npm run test:e2e`: 83/83 twice (35.1s, 34.5s), zero retries, matching UI source hashes. Prior failed/interrupted runs are not counted as final passes.
- Native security/API/demo checks: 120/120 PASS. Official `npm audit`: 181 dependencies, 0 known vulnerabilities, no installs/updates. Exact commands, limits and repaired defects are in P0_ACCEPTANCE.md and P0_SECURITY_REVIEW.md.
- Chrome DevTools checked actual desktop/narrow entry, source opening, Guided handoff and connection Yes/Not sure → unresolved with no fabricated graph. Final console error/warning list empty. MCP minimum width is 500px; actual 390×844 screenshots and keyboard/overflow tests use Playwright.
- Four controlled T11 screenshots reviewed in visual-review. 128-node graph sanity: cold719–764ms, warm150–159ms, selection102–110ms, filter106–107ms including Playwright waits; not human timing/FPS/production claims.
- No new dependency, Skill, MCP, AI key/provider, production access or external deployment. Temporary test listeners are stopped; isolated local preview remains http://127.0.0.1:4183/.

## Pending / deferred

- T11/P0 is NOT marked complete. Both real-user feedback rounds were negative. On 2026-11-15 the user still could not identify the product/purpose/first action and requested a tutorial. A product homepage and isolated practice tutorial are implemented; a new real follow-up has been requested. This required human gate cannot be inferred from passing tests.
- T11 engineering checkpoint `b66fe816c5d4521cbad53dc0f575546b422f5500` pushed and remote SHA verified. Draft PR #7 created and verified OPEN, targeting main from feat/diagnostic-completion; no merge. Subsequent documentation checkpoint `fb96cbf` passed push CI 43597457506 and PR CI 43597461169; both verified SUCCESS.
- Live AI integration/verification remains deferred and untested. Redaction is best effort, HAR/JSON/image/OCR imports unavailable, downloaded reports cannot be recalled, local OS isolation limits remain. No public deployment. Existing non-failing ReactFlow build notice remains.

## Next action

Obtain the real homepage/tutorial-versus-text feedback and resolve any remaining P0 usability issue before completing T11 or marking PR #7 ready.
