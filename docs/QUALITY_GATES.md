# Quality gates and release conditions

**Never mark a task complete solely because the code compiles or a page renders.** Validate its actual acceptance tests.

## Fast per-task gate
- Execute affected unit/integration tests and typecheck/lint where relevant.
- Run real browser smoke tests for changed UI flows (automated Playwright Test once installed; manual/CLI is auxiliary).
- Show which commands actually ran and whether they passed. When unable, mark BLOCKED with exact cause, not "assumed passed".
- Check `git diff --check`; review changed file scope; no accidental secrets or unapproved dependencies.
- Finish with status update and a bounded next task recommendation.

## Milestone P0 gate (T11)
- No login/upload required for first interactive simulated diagnostic demo.
- 3 reproducible fixtures: Chrome connection error (limited knowledge), JS exception, HTTP 500/API. Real inputs must go through same parsing/diagnostic model as fixtures; demo clearly marked simulated.
- Guided and Advanced preserve one case including check history; deep link and reload retention tested if persistence enabled.
- Every observed/computed graph edge has traceable source; no hallucinated Trace/Root Cause; unknown state is explicit.
- Non-AI baseline works when model service unavailable.
- Safe upload preview, redaction, denial of malicious content, report export and deletion tests pass.
- Accessibility smoke checks: keyboard navigation, alt/list view for graphs, color-independent state, reduced motion.
- P0 user study: test 10–20 sec discoverability, whether next steps reduce aimless actions; compare simple baseline.

## Post P0 gates
- Extension (T12) optional rights, negative host permissions and redaction verified on disposable Chrome profile.
- OTel correlation (T13) uses valid shared trace identifiers; disallow time-only promotion to causality.
- Fix verification (T15) ties test result/build/environment to original issue and maintains unknowns.
- T16/T17 upgrade (explicit user authorization2026-11-21): deliver optional 2.5D with same-task comparison to default2D, canonical/provenance parity, readable responsive interaction and honest limitations. The approved implementation supersedes the older adopt/reject-only gate; missing human results remain unmeasured, never fabricated. See `TASKS/T16.md` and `docs/EXPERIENCE_UPGRADE.md`.
- Expanded T17: guest/history/account ownership and migration security, interactive spotlight persistence/replay and keyboard controls, coherent desktop/mobile visual states, full regression and actual rendering review. Unconfigured live Google is documented as deferred, not passed by local mocks; independent work continues.

Numbers, speed and confidence targets are **proposed evaluation criteria**, not claims of achieved performance.
