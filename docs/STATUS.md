# WhyScope — rolling state

Updated: 2026-11-14 (Asia/Shanghai)
Current task: user-authorized UI/UX revision — COMPLETE; ready for review
Branch: feat/refined-investigation-workspace
Revision base: ffac11a0be64f55d7fb9c0a0f41b4a3dc0848f97 (completed T05–T08 frontend)
Base review: https://github.com/Lance-Gan/whyscope/pull/3 — OPEN when checked; not auto-merged
Verified implementation push: 1840a1c2ebde61a908ee375926fb2275e03b500e; CI 43581787206 SUCCESS
Revision PR: https://github.com/Lance-Gan/whyscope/pull/4 — OPEN, incremental against feat/interactive-diagnostics
Approved remote: https://github.com/Lance-Gan/whyscope.git — PRIVATE
Boundary: UI/UX revision only; T09 remains unstarted

## Actual results

- Audited the existing built desktop and narrow UI before editing. Compared a compact investigation desk with a linear document; selected the desk. Final decisions are in UI_DESIGN_BRIEF.md; prior T05–T08 checkpoints remain in FRONTEND_BATCH.md.
- Refined App, EvidenceWorkspace, EvidenceCanvas and the shared stylesheet: warm off-white surfaces, compact input/navigation, concise triage, adjacent source inspector, earlier synchronized timeline and consistent Guided/Advanced controls. Complex cases expose existing evidence directly after triage; simple cases retain a lightweight capture/check flow.
- Mobile input and time filtering use explicit disclosures. Draft input, keyboard focus, selected raw evidence, permission/provenance metadata and canonical case continuity remain intact. Graph gestures do not write evidence. No core, schema, API, case-session, dependency, MCP or Skill changes.
- `npm run check`: typecheck/lint/build PASS; 217/217 core/API tests PASS. Final `npm run typecheck`, `npm run lint`, `npm run build` and `npm run test:e2e` PASS: 39/39 browser tests (18.1s), preserving the original 35 and adding four revision checks.
- Real DevTools inspected desktop/narrow mode switching, graph/list/source selection, filter disclosure and source-jump focus. Isolated Playwright checked true 390px, keyboard draft/focus continuity, zero page overflow/errors in screenshot capture, and sampled semantic text contrast ≥4.5:1.
- At 1440×900, the HTTP graph starts at y=463 and inspector at y=428; both actual controlled event buttons end at y=895 before scrolling. At true 390×844, the initial case starts at y=409, document width 390px. Before/after evidence is in docs/visual-review; all images are controlled Simulated examples.
- 128 authored Simulated nodes/127 relations: cold 759ms, warm 170ms, selection 147ms, filter 91ms in the final local headless run, including test waits. Not FPS, production latency or a novice timing study.
- Build retains the known non-blocking React Flow `use client` notice. The deliberately aborted module test logs its expected error; test-server SIGTERM exit 143 accompanies a passing suite. Read-only visual and state/provenance reviews found no blocking issue.
- The local preview at http://127.0.0.1:4173/ remains running for user review. No public deployment, production access, automatic merge or T09 work.
- GitHub owner Lance-Gan (User), PRIVATE visibility and approved origin reverified. The implementation commit was pushed and its remote SHA independently matched. Complete GitHub CI passed; the incremental PR includes controlled before/after screenshots, design tradeoffs, validation and limits. Staged credential-pattern/private-path review found no matches.

## Limits / next action

- Trusted-device local prototype; best-effort redaction, no saved-case listing or account recovery. Retained files require explicit deletion. Layout/filter/selection and unsubmitted check notes are temporary presentation/editing state; canonical progress follows existing explicit save rules.
- No unresolved implementation blocker. Next: review PR #4 on top of PR #3; do not automatically merge or begin T09.
