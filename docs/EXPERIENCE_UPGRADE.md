# T16/T17 — authorized investigation experience upgrade

Approved by the user on2026-11-21 (Asia/Shanghai) in the supplied “T16/T17 Autonomous Product Upgrade” request. This is a bounded multi-task authorization, superseding earlier stop-after-T16/adopt-reject-only instructions. It does not authorize production changes, public deployment, billing, external AI or automatic merge.

Accepted base: main `854d7125b6450dbd5ba96ae9a21056193cb4e986`, containing user-merged Phase C PR #8 and verified T15. Re-fetched and ancestry/merge status verified for this batch. Working branch: `feat/investigation-experience`. Approved destination remains private personal `Lance-Gan/whyscope`.

## Durable checkpoints

| Checkpoint | Deliverable / gate | Current state |
| --- | --- | --- |
| 1 Research and audit | Seven official product references, two coherent directions, actual current UI audit, explicit constraints, updated T16/T17 cards | VERIFIED and pushed as `958847bf4373627379f3863472f3e53b90f3c81b`; external pixel/interactive review unavailable, explicitly recorded |
| 2 T16 | Optional production 2.5D with declared layers/unknowns, shared engine/state, meaningful exploration and equivalent-task validation | VERIFIED and pushed `02556f385badfaeeb8d4b2e0955d654b8e8fccae`:340 core/API,117 browser,8 dedicated checks pass |
| 3 Accounts/history | Guest persistent saved history, search/filter/open/delete/export; secure optional Google-only account boundary and explicit migration | VERIFIED locally:397 core/API and129 browser checks; secure local integration, live Google explicitly deferred; pushed2b79f3bdf42b08b1b7abad6fc93d42c08f435d18, exact remote SHA verified |
| 4 Spotlight | Interactive accessible optional tour, exact overlay/targets, persistence/replay and real interactions | VERIFIED/PUSHED `0bf573f`:408 core/API,144 browser,4 study instrument checks; CI44869497838 SUCCESS |
| 5 Visual refinement | Consistent selected system across home, workspace, identity, history/accounts, modes/views, states and responsive interactions | VERIFIED locally and pushed `e08dc101ee61c9fcf0292cac4ac955edbb920638`:408 core/API,154 browser, actual1440/768/390; CI44872019871 SUCCESS(8m35s) |
| 6 Final acceptance | Full functional/integration/security/browser/a11y/performance regression, visual iteration, one final review PR | VERIFIED locally:408 core/API,154 ordinary browser,9 dedicated evaluation and18 production checks; final acceptance checkpoint; PR#9 targets main, no merge |

After each checkpoint, run affected checks, inspect actual desktop/mobile states, fix observed issues, update STATUS and commit/push a verified checkpoint. Do not present a checkpoint as completion of the entire batch. Continue without routine approval. Use files/Git as state across context limits.

## Decisions and invariants

- 2D remains default. Optional 2.5D is approved for delivery, not justified by fabricated participant measurements. The previous T16 protocol and technical results remain historical evidence; no P01 response has been received. New task comparisons measure correctness and actual interaction/performance, explicitly distinguishing automation from humans.
- No role inference from service names: current canonical telemetry lacks architecture roles. A small validated optional declaration is needed for explicit layer metadata; unknown/mixed stays visible. Clearly authored fixtures may declare four layers, labeled simulated throughout. Missing real tiers/relationships remain absent.
- Local-first does not mean cloud synchronization. Existing private local store, HttpOnly anonymous sessions, exact loopback Host/Origin, redaction, revision CAS and owner checks remain foundations. Retention stays explicit; full guest diagnostics never requires an account.
- Google GIS requires an owned Web client ID and configured authorized origins. No client configuration is currently present in tracked source. Implement the safe optional boundary and local verification tests; live Google remains deferred until real configuration/authorization exists. Never configure billing, unrelated APIs, access/refresh-token scopes or a fake production login.
- The latest user authorization allows those precise deferred external steps without stopping other work. Report live integration as unverified, not failed/passed by a mock.
- No new MCP/Skill/framework. Any dependency needs a measured specific reason; evaluate at most one tour library. Security-sensitive Google credential verification may justify the official server library instead of handwritten JWT code.
- One final PR to main, no automatic merge or deployment. Stop after expanded T17.

## Current audit evidence

Prior code baseline:322 core/API and109 browser tests. Preserved T16 development prototype:326 core/API tests,8 dedicated evaluation/instrument tests and109 ordinary regression tests pass; research participant results are unmeasured. Actual390px experimental overview labels5.843px versus2D8.383px require a focused readable mobile presentation, not a claim that fit-all is accessible. Existing homepage has purpose text and a useful practice tutorial, but a static learning panel rather than immediate connected evidence interaction; existing history cannot be browsed and has no account boundary.

Do not apply old “human study pending” or “T17 not authorized” text as a new blocker. Historical records remain historical; these cards and the current user request govern the batch.
