# Phase B2 — diagnostic completion

User-authorized sequential batch: **T09 → T10 → T11**. One final PR to main;
never auto-merge. No external AI API, credential, billing or paid service setup.
No T12 or product expansion. Preserve the approved UI and diagnostic engine.

## Verified starting point

- Main: `3d049a7faf094d6b79d6473b56efc126ed5b2fb9`.
- User merged UI integration PR #6 into main; approved UI checkpoint `924bbe9`
  is an ancestor and application files match. Prior missing-main blocker resolved.
- Main CI [43592242051](https://github.com/Lance-Gan/whyscope/actions/runs/43592242051)
  passed. T05–T08, both UI refinements and their 217 core/API + 47 browser tests
  form the accepted baseline.
- Branch: `feat/diagnostic-completion`, created from the fetched accepted main.

## Checkpoints

| Task | Scope | State | Verification / commit |
| --- | --- | --- | --- |
| T09 | Secure bounded import, reviewable redaction, report export and deletion | Complete; remote verified | `26ff517`; check: 232/232; browser: 65/65; CI 43594409578 SUCCESS |
| T10 | Structured optional advice boundary, evidence validation, deterministic fallback; test-only mocks | Complete; remote verified | `e57f35c`; check: 248/248; browser: 71/71 + final affected 6/6; CI 43595470060 SUCCESS; live AI deferred |
| T11 | Full non-AI P0 regression, security/accessibility/visual/performance review | Engineering verified; human gate pending | `b66fe81` first-use checkpoint pushed; tutorial `4ef98d8` pushed and remote verified: check248/248 and browser91/91; human follow-up pending; draft PR #7; see STATUS.md / P0_ACCEPTANCE.md |

Complete and push a verified checkpoint before starting the next task. Record
passed, failed, blocked and deferred checks separately. Human usability evidence
must be distinguished from automated discoverability checks; never fabricate a
study, observed event, causal relationship or verification outcome.

## Real usability feedback to resolve in T11

On 2026-11-14 the user tried the local preview and reported that the first screen
contains too much information, provides no clear starting point or guidance, and
is confusing to a newcomer. This is a **failed formative discoverability signal**,
not a passed P0 user study. T11 must provide a focused first-use starting point
and progressive disclosure while retaining the evidence workspace and direct
Advanced access, then request a real follow-up. No baseline preference or timed
result was supplied; neither may be invented.

The follow-up on 2026-11-15 was also negative: the starting page still did not
explain what WhyScope was or how to begin; the user requested a tutorial. The
bounded T11 repair adds an explanatory homepage and optional isolated practice.
Human acceptance remains open until the revised experience is actually evaluated.

## Review

One [draft PR #7](https://github.com/Lance-Gan/whyscope/pull/7) targets main.
It remains unmerged and draft until the T11 usability gate is resolved with actual follow-up evidence. No T12 or live AI work began.
