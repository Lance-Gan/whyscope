# WhyScope — rolling state

Updated: 2026-11-14 (Asia/Shanghai)
Current task: Phase B2 / T10 — VERIFIED; checkpoint push pending
Branch: feat/diagnostic-completion
Accepted base: 3d049a7faf094d6b79d6473b56efc126ed5b2fb9 (main)
Approved remote: https://github.com/Lance-Gan/whyscope.git — PRIVATE
Boundary: T09 → T10 → T11, one final PR to main, no automatic merge or T12

## Completed checkpoints

- T09: `26ff517ea2391e19d6be4ece8ccddcfb60d49091`, pushed and remote SHA verified. Secure local import/review, private report and deletion. `npm run check`: 232/232; browser: 65/65. GitHub CI 43594409578 SUCCESS.
- Accepted UI/T05–T08 are integrated in main by user-merged PR #6; baseline CI 43592242051 SUCCESS. No completed work discarded.

## T10 actual results

- Added provider-independent structured advice request/reply interfaces, current-case SHA snapshot binding, evidence/source/check validation and bounded rate limiting. No canonical evidence mutation. See OPTIONAL_AI.md.
- Production AI request always returns unavailable plus deterministic current explanation/check. Mock provider and invocation harness exist only under tests/fixtures; no provider, SDK, key, AI route or external request is activated.
- `npm run check`: PASS — typecheck, lint, 248/248 core/API tests, build. Includes 16 advice tests for malformed replies, injections, fabricated/conflicting references, revoked/model-tainted lineage, stale content, immutable case state, quotas and timeout fallback.
- Security review found an asynchronous validation race; request/output now become independent copies before awaiting SHA. Regression proves later-installed getters are never executed.
- `npm run test:e2e`: PASS — 71/71 Chromium tests. The six advice flows prove no added network request, current-check fallback, shared Guided/Advanced state, pending-save guards and actual 390px keyboard/overflow behavior.
- Chrome DevTools reviewed actual desktop unavailable/fallback disclosure; no external resource requests and no overflow. Production bundle scan found no mock provider/harness markers or OpenAI/Anthropic endpoints. No new dependencies/tools. `git diff --check` passed.

## Incomplete / deferred

- T10 checkpoint push pending. T11 not started. Live model integration/verification remains deferred, not tested or complete.
- Real first-use feedback reported excessive information and no clear starting point. T11 must fix and re-evaluate; user study is not passed, and no timed/baseline comparison was supplied.
- Redaction is best effort; HAR/JSON/image/OCR imports remain unavailable. No public hosting/deployment. Local OS isolation limits and the known non-failing ReactFlow build notice remain.

## Next action

Commit and verify the T10 checkpoint push, then start T11 P0 hardening and the first-use fix.
