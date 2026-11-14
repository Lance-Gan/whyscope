# T11 — P0 acceptance record

Reviewed 2026-11-15 on `feat/diagnostic-completion`, after verified T09 `26ff517`
and T10 `e57f35c`. **Authorized non-AI P0/T11 acceptance is complete**, combining
passing engineering checks with the user's positive homepage/tutorial follow-up.
The human result is limited to one returning user's qualitative formative report;
no measured 10–20s result, broad novice study or production readiness is claimed.
Tutorial checkpoint `4ef98d8` and documentation `dc1f9f2` are pushed/remote verified;
[PR #7](https://github.com/Lance-Gan/whyscope/pull/7) targets main and is not merged.
Push CI 43618404095 and PR CI 43618409341 on `dc1f9f2` both passed.

## Homepage/tutorial follow-up (2026-11-15)

The second real-user response was also negative: the focused starting menu still
failed to explain what WhyScope was or how to begin; the user requested a tutorial.
The repair adds an explicit product introduction and optional three-stage practice
using the existing HTTP capture and core answer transitions. Practice is memory
only and never replaces the current case, recorded answers or unsubmitted drafts.
The brand link now returns to the actual homepage while retaining the workbench.

- `npm run check`: PASS, typecheck/lint/248 core/API tests/production build.
- Focused first-use/tutorial browser run: 20/20 PASS (10.2s), zero retries.
- Final `npm run test:e2e`: 91/91 PASS (38.2s), zero retries after the final desktop-focus refinement. A preceding full91 run passed in37.8s.
- Eight new tests verify exact source content, Yes/No/Not sure branches, narrow
  capture-confirmation scope, restart/exit, absence of case/external requests,
  saved-case/filter/note/input preservation, fresh sample and reviewed-input
  handoff, true 390 keyboard/focus/visible answer controls and pending-save guards.
- Desktop and mobile review prompted tighter tutorial spacing, capture focus,
  consistent source-first reading order, persistent exit/restart controls and
  viewport-aware heading focus. No core-engine or dependency changes.
- Chrome DevTools final narrow walkthrough: Not sure → unresolved → return to
  the prior Connection reset case, exact session snapshot unchanged, no horizontal
  overflow and no console warnings/errors. MCP minimum width remained 500px.
- Playwright actual 1440×1000 and 390×844 screenshots reviewed; see visual-review.
  Previous entry screenshots remain available for before/after comparison.

Logs: `/private/tmp/whyscope-t11-tutorial-check-final.log`,
`/private/tmp/whyscope-t11-tutorial-focused.log`,
`/private/tmp/whyscope-t11-tutorial-browser-final.log`.
These checks establish engineering behavior. The separate real follow-up below
now provides a positive qualitative comparison with the simple text baseline.
Together they close the bounded T11 gate; no T12, external model or production
access was introduced.

## Earlier executed checks (2026-11-14)

| Command / check | Actual result |
| --- | --- |
| `npm run check` | PASS: typecheck, ESLint, 248/248 unit/API tests, production build |
| `npm run test:e2e` on frozen final UI | PASS twice: 83/83 in 35.1s and 83/83 in 34.5s; Chromium, zero retries |
| `shasum -a 256 -c /private/tmp/whyscope-b2-t11-ui-frozen.sha256` | All five UI source files match the frozen verification snapshot |
| Native security/store/API/demo subset | PASS 120/120; exact command and coverage in P0_SECURITY_REVIEW.md |
| `npm audit --registry=https://registry.npmjs.org --json --fetch-retries=0 --fetch-timeout=15000 --cache=/private/tmp/whyscope-t11-audit-cache` | 181 dependencies, 0 known vulnerabilities; no installs or audit fixes |
| `git diff --check` | PASS before checkpoint review |
| Chrome DevTools actual desktop/narrow inspection | Start, import review, actual source handoff and simple connection checks verified; no new console error/warning on final walkthrough |
| Playwright screenshots | Actual 1440×1000 and 390×844; four final images reviewed, no page horizontal overflow |

Final local logs are `/private/tmp/whyscope-b2-t11-check.log`,
`whyscope-b2-t11-browser-frozen.log` and `whyscope-b2-t11-browser-frozen-repeat.log`.
These are temporary local evidence, not uploaded diagnostic data. Earlier failed
runs found issues below; an interrupted run (exit 130) overlapping edits is not
counted as a passing final gate. Graceful test-server SIGTERM/143 output and the
known ReactFlow `use client` build notice are non-failing. Sandbox loopback/DNS
restrictions were resolved through normal approvals, not bypassed or called PASS.

## P0 gate matrix

| Gate | Evidence | State |
| --- | --- | --- |
| No signup/upload required for first demo | Fresh entry offers a clearly simulated HTTP 500 example; one action opens its existing three records/two sourced associations. No case is created for a fresh visitor until an entry is chosen. | PASS functional; limited formative acceptance below |
| Three reproducible failures | `demo-fixtures.spec.ts` reproduces connection resets, actual JavaScript exceptions and local HTTP 500 failures three times each per suite; native demo checks also pass. | PASS |
| Real input path | Authored plain errors, stack traces and files pass through actual UI review and the same classifier/engine as examples; unknown inputs stay unknown. No production/personal capture was used. | PASS |
| Guided/Advanced and continuity | Answer/undo, provenance, scopes, saved/reloaded cases and deep links preserved. Start/Return additionally retains unsubmitted notes, technical explanation, selected tab, event filters and selected evidence. | PASS |
| Evidence honesty | Supported edges retain source/evidence IDs; model-tainted/unsupported proposals are excluded. Simple errors show real check paths without synthetic service graphs. Unknown event time is not collection time. | PASS |
| No-AI operation | Live requests are explicitly unavailable and perform no model transfer; deterministic explanation/checks remain usable. Mock invocation exists only in tests. | PASS non-AI scope; live AI DEFERRED |
| Import/report/privacy | Bounded local UTF-8 file/text review, malicious/oversized/credential specimens, private export, current/history/verification scope, owner isolation and tab/device deletion exercised. | PASS; redaction remains best effort |
| Accessibility smoke | Keyboard entry, modal focus/cancel, focus handoff, graph/list alternative, tab navigation, named controls, non-color status, text contrast and reduced motion retained in the browser suite. | PASS smoke; not a full assistive-technology/WCAG audit |
| Responsive/visual | Existing warm-white Trace W identity retained; fresh start separates input from the workspace. Desktop and true 390px screenshots reviewed; existing width/overflow cases still pass. | PASS observed layouts |
| Performance/flakiness sanity | Frozen full suite passed twice without retries; 128-node/127-edge authored graph below existing two-second interaction thresholds. | PASS local sanity only |
| Isolated deployment/demo | `npm run build`; isolated loopback preview at 127.0.0.1:4183 with a separate ignored private directory. No public deployment/tunnel. | PASS local test environment; public hosting NOT PERFORMED |
| Real P0 usability and baseline comparison | Two earlier entries received negative feedback. After the homepage/tutorial repair the same user reports clearer purpose and easier following than the text prompt. No quantitative timing/action count was supplied. | PASS — bounded qualitative formative gate; no generalized timing claim |

Chrome DevTools clamps a requested 390px window to 500px; the MCP review is
reported as narrow-window testing. Actual 390px evidence comes from Playwright.
The final manual connection walkthrough recorded Yes then Not sure, retained
`unresolved`, no graph, unknown occurrence time and explicit simulated scope. It
did not claim a root cause or tested repair.

## Defects found and repaired

1. Initial experience: too much information and no clear starting point. Added a
   focused start, own-error route, optional direct Advanced and two-step sample cue.
2. The first source action could precede lazy inspector mounting. It now waits
   for actual source readiness instead of failing on a newcomer's first click.
3. Opening a sample after session initialization failure cleared the useful
   unavailable-service notice. The footer now keeps the offline state explicit.
4. Start/Return initially unmounted the workspace, losing unsaved notes and view
   choices. It now hides/inerts the mounted workspace and keeps those states.
5. Mobile source inspection had an awkward handoff back to a distant guide.
   Source alignment and a nearby Guided action now keep the next check reachable.

All repaired flows have browser regression coverage. Existing test entry helpers
explicitly choose the sample; fresh-entry tests use the real first screen. No
global test override hides onboarding or removes previous provenance assertions.

## Local performance observations

| Authored graph operation | Frozen run 1 | Frozen run 2 |
| --- | --- | --- |
| Cold load | 719 ms | 764 ms |
| Warm mount | 159 ms | 150 ms |
| Selection | 110 ms | 102 ms |
| Filtering | 107 ms | 106 ms |

These are headless end-to-end wall times including Playwright waits, not FPS,
production latency, human comprehension time or proof of the 10–20s goal.

## Real-user formative acceptance and next action

The first two responses were negative: the original page was crowded, and the
focused entry still did not explain the product or how to begin. Those historical
failures remain recorded; they are not retroactively counted as passing results.

After the explanatory homepage and three-stage tutorial, the same actual user
responded on 2026-11-15: **“更清楚，教程也比文字提示容易跟随”** — “Clearer; the tutorial
is easier to follow than the text prompt.” The question asked about product
purpose, next-action clarity, remaining tutorial friction and comparison with:
“First match the status, then confirm request and environment; HTTP 500 alone does
not identify a root cause.” The response supports clearer guidance and a favorable
qualitative comparison. No remaining specific obstacle was reported.

This is sufficient to close this project's bounded formative usability gate along
with the recorded engineering checks. It is not an independently timed 10–20s
study, a count of reduced actions, a fresh novice sample or a population-level
usability conclusion. Those quantitative claims remain unverified and are not
required to represent this limited user acceptance honestly.

**Next action:** user review of PR #7. T09–T11 stops here. No automatic merge,
T12, live AI, billing or external deployment is authorized.
