# Phase A — bounded autonomous batch

User authorization recorded 2026-11-14: complete **T01 → T02 → T03 → T04 only** on
`codex/phase-A-diagnostic-core`, preserving the approved product and security contracts.
This supersedes the task cards' per-task stopping instruction solely for this batch.
Each task remains an independent acceptance checkpoint; failure prevents starting
its dependent task. No PRE00/T00 restart, T05 implementation, deployment, force push,
remote history rewrite or automatic PR merge is authorized.

## Preparation evidence

- PR #1 is MERGED, merge commit `8fb112abd3051c6af9357440799a45774e3b84bd`.
- Local main fast-forwarded from origin/main; batch branch created from that commit.
- Baseline `npm run check` PASS: typecheck, lint, 4/4 unit tests and Vite build.

## Mandatory checkpoint protocol

1. Read the current card and relevant technical docs; inspect current code.
2. Implement all acceptance criteria and meaningful positive/negative tests.
3. Run typecheck, lint, unit/integration tests, build and affected regressions.
4. Review provenance, data integrity, validation, redaction and access boundaries.
5. Record actual results/limitations in STATUS.md; review staged scope and secrets.
6. Commit, push and verify the checkpoint on the batch branch before continuing.

## Acceptance/evidence ledger

| Task | Required evidence | State |
| --- | --- | --- |
| T01 | All named versioned entities; provenance, owner, timestamp, state, typed-link/redaction validation; bad endpoints/source-less Observed edges rejected; simulated lineage preserved; display-only mode; round-trip/unsupported-version tests | PASS: 31 tests + typecheck/lint/build; `0fe4fa6` pushed and remote SHA verified |
| T02 | Pure stable Chrome/TypeError/HTTP recognition; provenance and explicit unknown; ten or more table inputs including malicious text; cautious explanations and safe actions | PASS: 80 tests (28 recognition table cases), typecheck/lint/build; `d7ccea8` pushed and remote SHA verified |
| T03 | Safe check preconditions/rationale; yes/no/unknown branches; history, repeat, undo/revisit/backtrack; replay equivalence; scoped verification without root-cause certainty | PASS: 117 tests, typecheck/lint/build; `2f0c66c` pushed and remote SHA verified |
| T04 | Minimum local anonymous API/storage; create/read/update own case, invalid payload/cross-owner denial, identical evidence/check state after reload, no public sharing | PASS: 133 tests including native CLI + HTTP/restart; `96086c3` pushed, remote SHA verified, CI SUCCESS |

After T04, run the complete Phase A suite, verify hosted CI and all pushed commits,
then create **one** PR to main. The final report must include test evidence, commit
references, limitations and the PR URL. Stop at that review handoff; T05 is not authorized.

## Final review handoff

- All four independent checkpoint commits are pushed and verified on the batch branch.
- Final locked install, typecheck/lint, 133/133 tests, web build and dependency audit passed; audit reported 0 vulnerabilities.
- Hosted T04 full-suite CI: https://github.com/Lance-Gan/whyscope/actions/runs/43565005789 — SUCCESS at `96086c39cd9d8bbff8a50126870bbaf9291b5ae4`.
- Single Phase A PR: https://github.com/Lance-Gan/whyscope/pull/2 — open for review; no automatic merge.
- Remaining scope limits are recorded in STATUS.md and LOCAL_API.md. No T05 implementation or deployment is authorized.
