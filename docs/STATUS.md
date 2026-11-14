# WhyScope — rolling state

Updated: 2026-11-14 (Asia/Shanghai)
Current task: user-authorized visual identity / workspace redesign — COMPLETE; ready for review
Branch: feat/evidence-canvas-redesign
Base: 934f78a635f939b756a2e788c28fd3c431baa3dc (prior UI revision, PR #4 still OPEN)
Approved remote: https://github.com/Lance-Gan/whyscope.git — PRIVATE
Verified implementation push: d0d1d4319b593e79638de2d6f852b7f5a976f3a9
CI: https://github.com/Lance-Gan/whyscope/actions/runs/43585687454 — SUCCESS
Review PR: https://github.com/Lance-Gan/whyscope/pull/5 — OPEN, incremental against feat/refined-investigation-workspace
Boundary: this redesign only; T09 remains unstarted

## Actual results

- Audited actual desktop/mobile rendering and consulted primary design/accessibility sources. Compared a sequential notebook and an evidence canvas; selected the canvas with real decision paths for evidence-poor cases. Decisions, tokens, research links and brand alternatives are in UI_DESIGN_BRIEF.md.
- Fresh sessions now open the richest existing HTTP fixture: 3 observations, 3 captures, 2 supported computed associations. Existing tab/device cases take precedence. Simulated labels, unknown-time separation, source metadata, permissions and scope remain explicit.
- Reorganized case navigation and folded input; connected central canvas, synchronized timeline and contextual inspector; Advanced opens Evidence. Simple cases reuse the existing diagnostic engine for actual steps, Yes/No/Not sure and undo. Notes survive mode changes and explicit save-copy; selecting a new case clears temporary notes.
- Added original Trace W SVG mark, monochrome mark, path-based wordmark and light/dark favicon after comparing three geometric directions. Small-size and background checks passed. No new dependencies, Skills, MCPs, core/schema/API/session changes or production access.
- `npm run check` PASS: typecheck/lint/build and 217/217 core/API tests. Initial sandbox attempt could not bind loopback (EPERM); the same check passed with normal permission escalation. Final typecheck/lint/build PASS after presentation refinements.
- `npm run test:e2e` PASS: 47/47 (20.1s), preserving the preceding 39 scenarios and adding eight meaningful checks for real paths/defaults/state/brand/responsive rendering. Legal reverse-ordered step arrays display by actual prerequisites without canonical mutation; revoked captures remain read-only.
- Actual Chrome DevTools inspected desktop and narrow graph/event/source linkage, filtering, source-jump focus, Not sure/undo and mode transitions. The MCP's actual minimum is 500px; isolated Playwright verified true 390px and seven widths 320–1920 with zero horizontal overflow/page errors. Rendered contrast assertions ≥4.5:1 passed; mobile node title size remains ≥12px after actual scaling through viewport changes.
- At 1440×900 graph/inspector begin y=346.98 (previous graph y=463), two timed event buttons end y=888.72. At 390×844 the case starts y=207.5 (previous 409), canvas y=647.5. Controlled before/after and brand screenshots are in docs/visual-review. Mobile uses scroll and a source-jump action; no all-at-once mobile view or novice timing claim.
- Latest 128-node local test: cold 764ms, warm 147ms, selection 119ms, filter 97ms including waits. The known non-blocking React Flow build notice, deliberately aborted module test error and successful SIGTERM 143 teardown remain documented.
- GitHub CLI confirms personal account Lance-Gan, HTTPS/keyring auth, approved origin and PRIVATE repo. All 32 staged paths and credential patterns were reviewed with no findings. The implementation push was independently matched with remote ls-remote; GitHub CI passed. PR #5 contains reviewable before/after screenshots, design choices and validation limits.
- Local preview remains running at http://127.0.0.1:4173/ for review. No deployment, automatic merge or T09.

## Next action

Review PR #5 on top of PR #4 and PR #3; preserve their unmerged dependency history. No unresolved implementation or synchronization blocker. Do not automatically merge, deploy or begin T09. The next product task requires explicit user authorization.
