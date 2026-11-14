# WhyScope — rolling state

Updated: 2026-11-14 (Asia/Shanghai)
Batch: T05 → T06 → T07 → T08 only; T09 not authorized
Current task: T07 — verified locally; checkpoint push pending; T08 not started
Branch: feat/interactive-diagnostics
Accepted main: 69616f554eb84d9754eff60976e74161cceda23c (merged PR #2)
Last verified push: T06 39651a87827d1b027ef2fc2c5c51236bdf690902; CI 43573044019 success
Approved remote: https://github.com/Lance-Gan/whyscope.git — PRIVATE

## Actual results

- T05: 180 tests + 4 browser checks, actual controlled captures; 0f7a480 verified push/CI. T06: 201 tests + 17 browser checks, desktop/390px review; 39651a8 verified push/CI. Full ledger: FRONTEND_BATCH.md.
- T07 adds optional Guided/direct Advanced on the same CaseSession; one allowed check/rationale, evidence/hypotheses/history panels, simple/technical explanations, explicit undo, read-only source permissions and scoped outcomes. No core/schema/API change or new dependency.
- `npm run check`: 201/201 PASS; typecheck/lint/build PASS. `npm run test:e2e`: 26/26 PASS (10.1s), including 9 investigation tests and all T05/T06 regressions.
- Browser tests compare the entire case allowing only displayMode differences across repeated switches/reloads: identity, input, evidence, permissions, active answers and verification remain identical. Actual POST/PUT/GET/DELETE confirms saved recovery.
- No/Not sure remain unresolved; undo retains history. Missing/revoked sources do not grant new access. Two Yes answers confirm captured symptom/context only; root cause remains unknown and repairs untested. Fixture answers remain Simulated.
- Reviewed saved-link loading, same-mode clean reload, internal link/hash preservation, draft notes surviving copy-save and delayed-save return navigation; all targeted browser regressions PASS.
- Existing DevTools MCP inspected actual desktop and narrow mode switching/permissions. Isolated Playwright verified 390px, keyboard controls and no overflow. Screenshots reviewed and saved under docs/visual-review; no MCP reinstall or permission broadening.

## Limits / next action

- Local trusted-device prototype; best-effort redaction; one plan/case; no saved-case listing or account recovery. Retain durable links and delete before losing anonymous session access. Notes not yet recorded are editing drafts, not persisted audit evidence.
- Graph/timeline remain T08. No user-study claim, production access, deployment or automatic merge. Only Anthropic frontend-design text guidance used; no installed Skill bundles/hooks.
- Next: commit and verify the T07 push, then implement the T08 sourced graph and timeline.
