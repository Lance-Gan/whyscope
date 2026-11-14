# WhyScope — rolling state

Updated: 2026-11-14 (Asia/Shanghai)
Batch: T05 → T06 → T07 → T08 only; T09 not authorized
Current task: T08 — COMPLETE; authorized T05–T08 batch ready for review
Branch: feat/interactive-diagnostics
Accepted main: 69616f554eb84d9754eff60976e74161cceda23c (merged PR #2)
Verified implementation push: T08 acc8cee49cf7641f9e5d95b9f38ac2e8af00ec9b; CI 43576388974 success
Approved remote: https://github.com/Lance-Gan/whyscope.git — PRIVATE
Review PR: https://github.com/Lance-Gan/whyscope/pull/3 — OPEN, targets main; not merged

## Actual results

- T05: 180 tests + 4 browser checks, actual controlled captures; 0f7a480 verified push/CI. T06: 201 tests + 17 browser checks, desktop/390px review; 39651a8 verified push/CI. Full ledger: FRONTEND_BATCH.md.
- T07: shared Guided/Advanced, scoped checks, undo, source permissions and saved recovery; 5c64c07 verified push/CI. No/Not sure remain unresolved. Confirmed capture checks do not prove root cause or a repair.
- T08: read-only `evidence-view.ts`, lazy `EvidenceWorkspace.tsx` / `EvidenceCanvas.tsx`, React Flow 12.12.1, UTC event-time filtering, synchronized graph/list/timeline/raw reader. No schema/API change. Simple errors have no invented graph; unsupported/model-only relations are not drawn; unknown time never becomes collection time.
- `npm run check`: 217/217 PASS (16 new projection tests); typecheck/lint/build PASS. `npm run test:e2e`: 35/35 PASS (17.3s), including 9 graph checks and all T05–T07 flows. Existing T01–T04 core/API contracts remain covered.
- Actual controlled HTTP capture renders only 3 records/2 computed associations, with no trace ID. Tests compare complete cases after graph gestures, filters, mode switching/reloads and actual saved POST/PUT/GET/DELETE; evidence/permissions/progress are preserved.
- 128 authored Simulated nodes/127 relations: cold load 726ms, warm mount 146ms, selection 101ms, filter 101ms. Local headless end-to-end time including Playwright waits, not a production/FPS guarantee.
- Existing DevTools MCP reviewed built desktop/actual 500px minimum; isolated Playwright verified true 390px, keyboard alternatives, no overflow/page errors and module-failure fallback. Reviewed screenshots are in docs/visual-review. Small-node labels and control placement were corrected; read-only source/time/security review found no blocking issue.
- After the final legend refinement, `npm run typecheck`, `npm run lint`, `npm run build` and `npx playwright test tests/e2e/evidence-graph.spec.ts` PASS (9/9, 14.1s). Build emits a non-blocking React Flow `use client` bundler notice. The deliberately aborted module test logs its expected error; browser server exit 143 is controlled SIGTERM cleanup, not a test failure.
- GitHub account reverified as Lance-Gan (User), HTTPS keyring, approved origin and PRIVATE repository. No new MCP/Skill installation, permission expansion or production access.
- T08 remote SHA independently matches the implementation commit; complete GitHub CI PASS. The final PR includes design decisions, controlled screenshots, tests and limitations. All 67 changed batch files were scanned for credential patterns with no findings; staged paths and diffs were reviewed. Preview stopped cleanly and released its private store lock.

## Limits / next action

- Local trusted-device prototype; best-effort redaction; one plan/case; no saved-case listing or account recovery. Retain durable links and delete before losing anonymous session access. Notes not yet recorded are editing drafts, not persisted audit evidence.
- Graph selection/filter/layout are temporary presentation state; canonical case data remains durable under explicit save. Only Anthropic frontend-design text guidance used; no installed Skill bundles/hooks. T09/import/export/AI/deployment remain outside this batch.
- No unresolved implementation blocker. Next: review PR #3; do not automatically merge or begin T09.
