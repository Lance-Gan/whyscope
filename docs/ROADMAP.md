# Roadmap and dependencies

Each Txx is **one bounded Codex deliverable**, not a request to implement everything in this phase. Read only the selected task plus referenced docs.

Exception authorized 2026-11-14: execute T01–T04 sequentially as the bounded Phase A batch described in `PHASE_A.md`, with a verified and pushed checkpoint after each card. That batch is complete and integrated. The separately authorized T05–T08 batch on `feat/interactive-diagnostics` is verified and submitted as [PR #3](https://github.com/Lance-Gan/whyscope/pull/3), awaiting review; see `FRONTEND_BATCH.md`. It does not authorize T09.

| Phase | Tasks | Stage gate |
|---|---|---|
| Core | T00 repo, T01 schema, T02 classifier, T03 decision steps, T04 case storage | Deterministic tests prove case integrity |
| Product P0 | T05 demo fixtures, T06 homepage/triage, T07 modes, T08 graph/timeline, T09 import/export, T10 AI guardrails, T11 QA | Two real user flows + one no-login demo, evidence provenance and privacy verified |
| Integration P1 | T12 Chrome extension, T13 Node/OTel connector, T14 Git/release and error groups, T15 fix verification | Same case links browser/API evidence; scoped verification works |
| Research P2 | T16 2.5D evaluation | **Only** proceed to implementation after evidence shows benefit |

Work sequentially within each phase unless file ownership, shared schema and integration tests are stable. For risky tasks use Codex `/plan` to align on approach; then run one Txx, not entire roadmap.

**Before next task:** selected task meets acceptance tests, `docs/STATUS.md` records evidence, code is in a recoverable Git state; unresolved blocker documented. At P0 (T11) a human reviews the product before moving to P1.
