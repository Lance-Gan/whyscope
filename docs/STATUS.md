# WhyScope — rolling state

Updated: 2026-11-14 (Asia/Shanghai)
Current task: Phase B2 (T09 → T10 → T11) — BLOCKED at prerequisite verification; implementation not started
Integration branch: feat/approved-ui-integration
Approved UI checkpoint: 924bbe9ad73491897f8e5242b7ba9158b1e7e5ed
Integration PR: https://github.com/Lance-Gan/whyscope/pull/6 — OPEN, targeting main; not automatically merged
Planned batch branch: feat/diagnostic-completion, after baseline resolution
Latest remote main: c396dbd436456d9507591873e03a2592b552d5ab; main CI 43590823242 SUCCESS
Approved remote: https://github.com/Lance-Gan/whyscope.git — PRIVATE
Verified implementation push: d0d1d4319b593e79638de2d6f852b7f5a976f3a9
CI: https://github.com/Lance-Gan/whyscope/actions/runs/43585687454 — SUCCESS
Previous UI PR: https://github.com/Lance-Gan/whyscope/pull/5 — MERGED into feat/refined-investigation-workspace, not main
Authorized boundary: sequential T09–T11 only; no external AI provider, keys, paid services, automatic merge, deployment or T12

## Phase B2 prerequisite audit

- Read AGENTS.md, current status, T09/T10/T11, and directly relevant security, quality, architecture and product specifications. No product implementation or new dependency/tool installation has started.
- `git fetch origin main` via the existing per-command proxy and GitHub's branch API independently agree on main SHA c396dbd436456d9507591873e03a2592b552d5ab. Its CI passed.
- PR #3 merged into main at c396dbd: T05–T08 are integrated. PR #4 merged into feat/interactive-diagnostics at 1f50ea01bf776128be1d2b4ce474b9ba81ee544d. PR #5 merged into feat/refined-investigation-workspace at bc03266a33858d208a3647ff35b77fd6b6c46f2d. Those later merges do not update main retroactively.
- `git merge-base --is-ancestor 924bbe9 origin/main` exited 1. Main's tree lacks the approved SVG brand assets and workspace-design browser tests. The previously verified redesign is preserved on the current branch and remote.
- Exact blocker: the user requires the approved redesign to be integrated into latest main before Phase B2, but main lacks it; automatic merging is explicitly prohibited. The user chose to integrate the UI into main first, then explicitly authorized creating the integration PR. PR #6 now provides that integration for user review; Phase B2 remains blocked until the accepted main contains it.
- Integration audit: the new branch preserves all four approved UI commits without rewriting history; application code, dependencies and tests are identical to approved checkpoint 924bbe9. Only this status record was updated during PR preparation. That checkpoint passed CI 43585883947 (217 core/API and 47 browser tests). Fresh integration checks are available on PR #6; no new manual browser verification is claimed for this documentation-only preparation.
- Live AI integration/verification remains deferred and unauthorized. No model request, API key, billing configuration or production access occurred. No new tests are claimed as run during this prerequisite audit.

## Preserved prior redesign results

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

User reviews and merges PR #6 into main. Then verify the resulting main code and CI before creating feat/diagnostic-completion and executing T09 → T10 → T11 sequentially. Do not automatically merge, skip the baseline gate, activate AI or begin T12.
