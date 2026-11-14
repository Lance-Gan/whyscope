# Interactive diagnostics — bounded T05–T08 batch

Authorized 2026-11-14: complete T05 → T06 → T07 → T08 sequentially, preserving
individual acceptance criteria and all product/evidence/security contracts.
Branch: `feat/interactive-diagnostics`, from accepted main `69616f554eb84d9754eff60976e74161cceda23c`.
PR #2 is MERGED; the 133-test core/API baseline, typecheck, lint and build passed.

## Checkpoint protocol

Each card must pass its actual acceptance tests, regressions and applicable visual
review; update STATUS, inspect scope/secrets, commit, push and verify the remote
before starting its dependent card. Incomplete work is not a milestone.
One final PR to main after T08; no automatic merge, deployment or T09.

## Required evidence

| Task | Acceptance evidence | State |
| --- | --- | --- |
| T05 | Repeated headless Chrome reset / real faulty-app TypeError / actual HTTP500; same intake path; all fixture evidence Simulated; raw evidence accessible; no invented server traces | PASS — 0f7a480; remote SHA verified; CI success, 180 tests + 4 E2E |
| T06 | UI_DESIGN_BRIEF alternatives/chosen system + at-most-one evaluated design skill; English no-login immediate triage; real classifier/unknown handling; desktop/mobile/keyboard E2E and DevTools visual review | PASS — 39651a8; remote SHA verified; CI success, 201 tests + 17 E2E |
| T07 | Guided one-check+rationale and flexible/direct Advanced; same case/evidence/permissions; repeated switches and reload preserve input, results and scoped verification; simple/technical explanations | PASS — 5c64c07; remote SHA verified; CI success, 201 tests + 26 E2E |
| T08 | Evidence-supported 2D graph/timeline, typed source links, reader synchronization, time filtering, pan/zoom, list/keyboard alternative, distinct proposed edges, no invented nodes/telemetry; 100+ node responsiveness | PASS — acc8cee; remote SHA verified; CI 43576388974 success, 217 tests + 35 E2E |

Final review: [PR #3](https://github.com/Lance-Gan/whyscope/pull/3), targeting main.
The complete T01–T08 regression gate passed. Design decisions, controlled desktop
and 390px screenshots, 128-node measurements and limitations are recorded in the
PR and linked task documents. No automatic merge, deployment or T09 was started.

## Design and tool boundaries

- Professional evidence-centered 2D visual language, modest depth and restrained motion.
- Compare visual directions before T06; avoid generic chat layouts, repetitive SaaS cards, fake metrics and decorative graphs.
- Reuse Chrome DevTools MCP. Project-local Playwright supplies reproducible headless checks; prefer maintained React Flow for the graph after assessing actual requirements.
- Evaluate Taste Skill and Anthropic frontend-design specifically; use at most one for a demonstrated benefit, without installing collections, new MCPs or external hooks.
- Preserve local-only API security and source/retention semantics; no weakening cross-origin protections to connect the UI.
- Store only controlled synthetic UI screenshots/concise review evidence for the PR. Real customer diagnostics and personal browser data remain excluded.
