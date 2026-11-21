# Optional workspace spotlight

Checkpoint 4 of the authorized T16/T17 batch adds an optional guide over the real
workspace. The existing isolated practice tutorial remains available. A tour is
presentation help, not a diagnostic result, repair verification or permission.

## Entry and state

Home and Help expose **Start workspace tour**, or **Replay workspace tour** after
the user completes or skips it. Nothing launches automatically. Entry reuses the
current case, including dirty work and unsubmitted drafts. When there is no case,
the explicit entry describes and creates one authored, simulated investigation;
it does not collect data or require sign-in.

The introduction offers Start and Skip. Active steps offer Back, Next, Skip step,
Exit and keyboard focus for the actual highlighted control. Escape exits. Back
changes the guide's position; it never reverses a user's workspace action.
Completion offers Replay and Done. Skipped steps produce **Workspace tour
reviewed**, not a claim that every action was completed.

Only `{ "version": 1, "status": "completed" | "skipped" }` is retained under
`whyscope.spotlight.v1`. No case content, record IDs, identity, source text,
permissions or answers enter this preference. Storage failures leave the tour
optional and usable in memory. Completion and skipping never trigger automatic
replay after reload.

## Real interaction contract

| Step | Required real interaction / observation |
| --- | --- |
| Open the investigation workspace | Click Advanced; the actual mode becomes Advanced. |
| Bring the evidence into view | Click the real Evidence tab. |
| Follow one recorded event | Select a timeline record; its pressed state and inspector key agree. |
| Open the selected source | Use the source control; focus moves into the real inspector. |
| Read what was actually captured | Inspect the capture and supplied metadata; Next is explanatory. |
| Explore declared layers | Click 2.5D; its actual display state changes. Graph-capable cases only. |
| Return to the 2D view | Click the default graph view; selection and filters remain shared. Graph-capable cases only. |
| Return to one check at a time | Click Guided; the actual mode becomes Guided. |
| Choose the next check, not a guessed cause | Read the existing check; the tour never answers it. |

Action steps enable Next only after a matching real target event and its stated
application-state condition. They do not synthesize clicks. Cases without
relationship support use seven steps and explain the graph limit; no substitute
links or records are created. Unknown event times, Unassigned roles and missing
source evidence keep their existing meaning.

Hidden, disabled, inert or missing controls are not successful targets. The guide
waits briefly for lazy content, then explains that the control is unavailable and
offers Skip or Exit. It does not clear a user's filters, replace their case or
claim completion. Opening history or account controls, a case change, identity
validation, a pending save or incompatible navigation ends the current guide.
Entry is blocked while a browser handoff or fresh input is still unreviewed. A
failed optional tour module has its own recovery boundary and leaves the actual
workspace available.

## Rendering and accessibility

The selected implementation uses existing React/browser primitives and no new
dependency. The recorded [library comparison](ENTERPRISE_UI_RESEARCH.md#onboarding-implementation-comparison)
evaluates Driver.js and React Joyride v3 and explains this bounded choice.

A fixed SVG mask applies approximately 45% black around a measured bright cutout.
It does not recolor the page or clone evidence into decorative nodes. The overlay
allows pointer interaction with real controls; its nonmodal card provides
keyboard access to the target, progress, dismissal and replay. Scroll/resize
updates keep geometry attached to visible controls. Placement favors a card that
does not overlap the target and remains inside the viewport. A very small
viewport or exceptionally large target may require scrolling; the guide must
offer recovery instead of hiding necessary actions. Reduced motion disables
animation and transitions. Tour copy is authored application text, not imported
capture content or executable HTML.

## Checkpoint4 verification record

The focused browser suite is `tests/e2e/spotlight.spec.ts`. It covers action-gated
progress, Back without undo, completion/skipping/replay, dirty answers and drafts,
source/selection/filter continuity, filtered missing targets, the seven-step
non-graph path, unconfirmed saves, browser handoffs, failed module recovery,
normal account/history navigation, and 390 px keyboard/geometry/reduced motion.
Screenshots are produced only from simulated samples.

A passing automated tour does not establish novice usability,
time-to-understanding or a human research result. No such result is claimed.

The initial coordinated browser run passed 8/11 tests (32.8s). Two harness
assumptions were corrected to the existing contracts: native datetime-local
values normalize zero seconds, and no-graph cases retain display controls with
a readable list fallback while the tour omits layered steps. The remaining
failure was a real 390px timeline overlap: ready-state card content changed its
height after the first measurement. Synchronous layout measurement fixed this;
the next focused run passed 11/11 (22.3s).

Subsequent screenshot review found an additional overlap with the larger mobile
raw-capture target. The guide now reserves a reading area once when the target
appears, without repeatedly overriding user scrolling. The strengthened mobile
test checks the actual source target for zero card overlap and click-through.
The revised focused suite passed **11/11 (21.6s)**. `npm run check` passed
**408/408 core/API tests**, typecheck, lint and web/extension builds. These
observed results are retained in `.cache/spotlight-browser-third.txt` and
`.cache/spotlight-full-check-final.txt`.

Reviewed simulated-only artifacts are
`visual-review/t17-spotlight-desktop-1440.png`,
`visual-review/t17-spotlight-mobile-390.png` and
`visual-review/t17-spotlight-source-mobile-390.png`. The coordinated full browser
run then passed **139/140**; the failed logout/history check exposed a stale
case URL after overlapping identity refreshes. At that intermediate stage, the
regression and earlier remote CI failures still required repair; the focused
tour results alone did not establish checkpoint completion. Both repairs and
the later full gate are recorded below.

Final checkpoint4 local gate: `npm run check` **408/408 core/API**, typecheck/lint/build PASS; focused account/canvas/tour **37/37 PASS (35.9s)**; complete browser suite **144/144 PASS (1.4m)**, zero retries. The two identity cleanup regressions passed, including an expired-session direct history open. Four separate development-only study instrument tests passed; their results are not human evidence. Checkpoint4 commit `0bf573f90493ec22705b76fbc7c8796c3e8b4da2` was pushed with its remote SHA verified, and [CI44869497838](https://github.com/Lance-Gan/whyscope/actions/runs/44869497838) succeeded in5m42s, including browser acceptance. These are checkpoint4 results; subsequent visual refinements and final batch verification are tracked separately in STATUS.md.
