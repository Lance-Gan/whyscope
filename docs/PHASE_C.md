# Phase C — professional diagnostic integrations

Authorized batch: T12 → T13 → T14 → T15. Stop after T15. One review PR to main;
never automatically merge. No external AI, paid services or production changes.

## Accepted baseline

- PR #7 verified MERGED on 2026-11-14T17:39:59Z by repository state.
- Latest fetched main: `66b83818e1cece1f5b95d214dfadd6c2b8a6c24f`.
- Final B2 `1d1f245` is an ancestor; main's product tree matches that checkpoint.
- Merge CI43622338656 SUCCESS; prior push/PR CI43621640285/43621644858 SUCCESS.
- T09–T11 passed 248 core/API and91 browser tests; limited positive real-user
  tutorial/baseline acceptance recorded in P0_ACCEPTANCE.md.
- Branch `feat/professional-diagnostics` created from that exact origin/main.
  Historical WIP checkpointsdb66b32/018acec preserved T12 while native permission
  review was blocked. The native Deny/Allow/capture/revoke gate passed on2026-11-16;
  work is restored to the batch feature branch. See PHASE_C_VERIFICATION.md.

## Task ledger

| Task | State | Evidence |
| --- | --- | --- |
| T12 | Verified | 256 core/API, 100 browser tests and actual native Deny/Allow/capture/revoke passed; checkpoint `80078ba` pushed/remote verified; CI43816658726 SUCCESS. |
| T13 | Verified and pushed | 280 core/API +103 browser PASS; checkpoint `efa8a72` remote verified; CI43819845214 SUCCESS. |
| T14 | Verified and pushed | 307 core/API +106 browser PASS; final focused6 PASS. Checkpoint `1a92faf` remote verified; CI43823528494 SUCCESS. |
| T15 | Verified and pushed | 322 core/API +109 browser PASS; real regression/reopen and privacy checks passed. Checkpoint `249521a` remote verified; CI43828403919 SUCCESS. |

## T12 integration boundaries

Permission is granted for a specific site by an explicit user gesture. Runtime
capture is additionally limited to the selected tab and exact origin (including
port), because Chrome host permission patterns do not enforce ports. Only future
request failures/statuses are collected; no headers, bodies, cookies, prior
history, debugger attachment or server-internal access is implied.

Redact before transient extension storage and display a review before handoff.
Use a short-lived one-use ticket bound to the newly opened loopback workspace tab;
never put captures or credentials in a URL. The workspace validates and reviews
again before constructing a normal DiagnosticCase. Saving uses the existing
same-origin, owner-scoped API with explicit consent; no extension CORS exception
or credential transfer is introduced.

Existing Chrome DevTools MCP has no extension management tools. Reconfiguration
is not warranted while existing Playwright persistent isolated Chromium profiles
can load and test MV3. No second MCP/Skill is installed. Report any native
permission-testing limitation honestly; mocked chrome APIs do not count as real
integration acceptance.

## Delivery

One review PR: https://github.com/Lance-Gan/whyscope/pull/8 (OPEN, targets main).
All four task checkpoints are pushed and remote verified. The final T15 product
commit is `249521a09524f6ad0514f6eb1ffceea842f3cabf`; its exact-head CI passed.
No merge, external AI, production modification, T16 or T17 execution occurred.
Next action is the user's PR review, not another implementation task.
