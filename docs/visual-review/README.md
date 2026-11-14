# Frontend visual review

Only controlled synthetic examples are pictured here. No personal browser,
customer capture, account, production system or real diagnostic record appears.

## T06 homepage / initial triage

- Desktop 1440 × 1050: actual built page inspected through the existing isolated
  Chrome DevTools MCP. Verified example switching, source reader and visual order.
- Narrow DevTools resize requested 390px but actual viewport was 500px (browser
  minimum); no overflow. This is not presented as a 390px check.
- Real mobile 390 × 844: isolated Playwright screenshot and width measurement;
  no horizontal page overflow. Added a first-screen shortcut to the active
  example after review showed the stacked intake pushed it too far down.
- Main palette contrasts measured in browser: ink/white 15.60:1, secondary/page
  5.61:1, uncertainty/white 6.92:1, Simulated label 5.84:1, action text 7.12:1.
- Keyboard/focus, reduced motion, unknown and failure states have reproducible
  Playwright checks; 17/17 browser checks passed at the T06 checkpoint.
- DevTools inline screenshots were inspected, but its file export rejected the
  project path as outside its configured roots. No MCP permission was broadened.
  The committed image files are equivalent actual built-page screenshots taken
  by isolated Playwright using its permitted workspace path.

Images: [desktop](t06-desktop.png), [mobile entry](t06-mobile-entry.png),
[mobile active case](t06-mobile-case.png).

This review is engineering verification, not a user study or proof that novices
complete an investigation in 20 seconds.

## T07 shared workflows

DevTools inspected Advanced checks and switched the same captured HTTP case to
Guided; source permissions and identity remained readable. Desktop styling keeps
the evidence sheet, while Advanced tabs add direct access to evidence, hypotheses
and audit history. Screenshot review verified readable raw/source metadata and
clear uncertainty. True 390px Guided and keyboard/tab flows had no page overflow.
26/26 combined E2E passed, including loading, saved-link navigation and conflicts.

Images: [Guided desktop](t07-guided-desktop.png),
[Advanced evidence](t07-advanced-desktop.png),
[Guided mobile](t07-guided-mobile.png).

## T08 evidence graph and timeline

The built preview was inspected with the existing isolated DevTools MCP at
1440 × 1100 and its actual minimum width of 500px. Node/event/relationship
selection kept the reader and highlights synchronized. Small graphs use two
columns after review found four columns made labels too small; controls moved
to the lower right to avoid covering the third HTTP event. Full labels and the
source reader retain uncertainty, simulated provenance and the absence of traces.

Isolated Playwright saved the screenshots below at 1440 × 1100 and true
390 × 844. The mobile list and selected-source shortcut remain keyboard accessible;
document and body widths were both exactly 390px with no page errors. The final
35-browser-check gate includes loading/error fallback, existing mode/persistence
regressions and 128-node interaction. Dragging was retested after fixing measured
node state; no React Flow warning or page exception remained in that check.

Images: [selected graph and reader](t08-evidence-desktop.png),
[synchronized timeline](t08-timeline-desktop.png),
[mobile records](t08-evidence-mobile.png), [mobile source reader](t08-source-mobile.png).
Only the existing controlled Simulated HTTP example is shown; IDs are generated
local example IDs. No user diagnostic data was captured or uploaded.

## Warm workspace revision (2026-11-14)

Compared a compact investigation desk with a linear investigation document and
selected the desk. The existing built UI was inspected before edits: at desktop
1440 × 900, workflow entry started at y=885; at the actual 500px DevTools minimum,
the case began at y=981. The revision removes the marketing-sized heading and
outer card, narrows intake, folds mobile input and time filters, and places the
timeline before long relationship explanations. Guided pairs its check with
existing raw captures; Advanced shares the same quiet surfaces and controls.

DevTools reviewed actual desktop and narrow layouts, mode switching, event/source
selection, filter disclosure and the keyboard-focus source shortcut. An intermediate
revision still put the timeline at y=889; further header/selection consolidation
and a two-column desktop event strip now make both real controlled HTTP events
fully visible (bottom y=895), with graph top y=463 and inspector top y=428. These
measurements are for 1440 × 900, not a promise for every screen size.

Isolated Playwright verified and captured true 390 × 844: the initial case begins
at y=409, document width equals 390px, and the screenshot session has zero page
errors. The original 35 E2E checks remain, with four additional checks covering
first-screen interaction, real source selection/case immutability, mobile draft
and focus continuity, and actual rendered text contrast ≥4.5:1. A strengthened
test requires a whole first timeline event in the viewport before any scrolling.
The final gate is 217 core/API tests and 39 browser checks (18.1s), all passed.

Final 128-node/127-edge headless measurements: cold 759ms, warm 170ms, selection
147ms, filtering 91ms, including Playwright waits. These are local engineering
measurements, not FPS, production latency or a 10–20-second novice user study.
The 10–20-second interaction target is supported by an immediate real case and
one-click complex evidence access; no user timing study was performed.

Before: [desktop](revision-before-desktop.png), [390px mobile](revision-before-mobile.png).

After: [simple case](revision-desktop-simple.png),
[complex initial triage](revision-desktop-investigation.png),
[Guided](revision-desktop-guided.png), [Advanced](revision-desktop-advanced.png),
[mobile entry](revision-mobile-entry.png), [mobile evidence](revision-mobile-evidence.png),
[mobile inspector](revision-mobile-inspector.png).

All images use the existing controlled Simulated examples. The local preview
remains available for user review at `http://127.0.0.1:4173/`; no public deployment,
personal browser profile, account or production capture is involved.

## Evidence canvas / original identity redesign — 2026-11-14

This is a separate, user-authorized structural revision on top of the first warm
workspace revision. The previous images and review records above are preserved.
All new screenshots use only existing controlled **Simulated** fixtures; there
are no personal accounts, production captures or invented graph data.

| View | Before | After |
| --- | --- | --- |
| HTTP desktop, 1440×900 | [Before](canvas-before-desktop.png) | [Canvas + inspector + timeline](canvas-after-desktop.png) |
| HTTP mobile, true 390×844 | [Before](canvas-before-mobile.png) | [Entry](canvas-after-mobile.png) |
| Source selection | — | [Desktop selected event](canvas-after-desktop-selected.png), [mobile canvas](canvas-after-mobile-canvas.png), [mobile inspector](canvas-after-mobile-inspector.png) |
| Simple / Guided / Advanced | — | [Simple decision path](canvas-after-simple.png), [Guided](canvas-after-guided.png), [Advanced](canvas-after-advanced.png), [mobile path](canvas-after-mobile-path.png) |
| Original identity | Previous CSS document symbol | [Three concepts and small-size review](canvas-brand-review.png), [SVG concepts](brand-directions.svg), [decision](brand-exploration.md) |

Actual review and refinements:

- Chrome DevTools inspected desktop and narrow rendering, selected a captured
  timeline event and confirmed the same graph node/raw source; expanded time
  filtering; used the mobile source jump and confirmed focus on the inspector;
  answered Not sure, undid the answer and opened Advanced without manufacturing
  relationships. The inspected page reported no console warnings/errors.
- The MCP browser enforces an actual 500px minimum even when 390px is requested.
  Therefore true 390px screenshots, filter expansion, keyboard navigation and
  responsive measurements use isolated Playwright Chromium. No MCP permissions
  were broadened and no personal browser profile was used.
- First review showed the timeline slightly below the desktop viewport and
  mobile graph text too small. The final layout removes a duplicate overview
  row, integrates mode controls with the case header, reduces navigation height
  and gives mobile nodes their own width/spacing. These are presentation changes.
- At 1440×900 the graph and inspector start at y=346.98 (previous graph y=463);
  graph height is 360px and the two timed event buttons end at y=888.72. At
  390×844 the case starts at y=207.5 (previous y=409) and canvas at y=647.5.
  Mobile requires scrolling between the canvas, timeline and inspector, with a
  labeled source-jump action; it is not claimed to show all three at once.
- Actual widths 320, 390, 768, 1024, 1280, 1440 and 1920 all matched document width;
  screenshot capture reported zero page errors. At 390px the expanded UTC filter
  also stays within the viewport. A responsive test measures node font size
  multiplied by the actual render scale and requires ≥12px through
  390→1440→390, while checking unchanged canonical case data.
- Body/secondary/action/semantic text contrast is sampled from rendered styles
  against actual background colors; the existing ≥4.5:1 assertions pass. Mobile
  primary controls remain 44px high; visible keyboard focus and reduced motion
  are retained. This is focused accessibility verification, not a full audit.
- 217 core/API tests pass. Final browser suite: **47/47**, retaining the preceding
  39 and adding eight path/default/state/brand/responsive checks. Typecheck,
  lint and build pass. Valid reversed step arrays are ordered by actual
  prerequisites for display without modifying their stored order. Revoked
  captures cannot be answered from the new initial path.
- Latest 128-node/127-relation headless test: cold 764ms, warm 147ms, selection
  119ms, filter 97ms, including test waits. These are local end-to-end observations,
  not production latency, frame rate or a timed novice usability study.
- SVG XML/no-script/no-external-resource validation passed. The original mark
  was visually checked at 16/20/24/32px, monochrome and three near-white surfaces;
  light and dark favicons and the path-based wordmark all loaded correctly.

Known non-blocking output: the existing React Flow `use client` bundler notice,
expected module-abort message in the lazy fallback test, and test-server SIGTERM
143 after passing teardown. The first unprivileged API test attempt received
loopback `EPERM`; the same full check passed using the normal permission mechanism.

## T09 import review (2026-11-14)

- `t09-import-desktop.png`: 1440×1000.
- `t09-import-mobile.png`: actual Playwright viewport 390×844.
- Controlled HTTP 500 text and a synthetic Authorization specimen only; token
  redacted before screenshot, no real capture or personal account. Native review
  dialog, clear consent, keyboard cancellation/confirmation and bounded overflow
  verified. Chrome DevTools also reviewed the desktop and narrow modal; its
  minimum window width was 500px, so it is not claimed as a 390px device test.
- T09 preserves the accepted investigation layout. Separate real user feedback
  about first-use information density is recorded for T11 in PHASE_B2.md.

## T11 focused entry and source handoff (2026-11-14)

Compared with the previous `canvas-after-desktop.png` first viewport, a fresh
visitor now chooses a simulated investigation or their own error before entering
the same evidence workspace. Existing cases and direct mode links retain access.

- `t11-start-desktop.png`: fresh entry, 1440×1000.
- `t11-start-mobile.png`: fresh entry, actual 390×844.
- `t11-guided-entry-desktop.png`: selected HTTP sample and source-first cue, 1440×1000.
- `t11-first-source-mobile.png`: actual source opened with the nearby Guided action, 390×844.

All four final screenshots were inspected. They contain only the checked-in
simulated case and controlled local application. No real user capture is shown.
No page horizontal overflow was observed. Chrome DevTools separately verified
desktop and its minimum-500px narrow window; source opening focuses the inspector
and simple connection checks remain unresolved when an answer is unknown.
The final 83-test suite passed twice on identical UI source hashes.

Visual inspection and automated click timing are not a completed human study.
The user's initial confusion and the subsequent follow-up results remain explicit
in P0_ACCEPTANCE.md.

## T11 homepage and practice tutorial (2026-11-15)

The user found the preceding focused entry insufficiently explanatory. Compare
`t11-start-desktop.png` / `t11-start-mobile.png` with the new homepage below.

- `t11-home-tutorial-desktop.png`: explicit product purpose and primary tutorial, 1440×1000.
- `t11-home-tutorial-mobile.png`: primary tutorial/own-error actions in the first viewport, 390×844.
- `t11-tutorial-check-desktop.png`: actual HTTP source beside the core diagnostic question, 1440×1000.
- `t11-tutorial-check-mobile.png`: source-first question/answers and persistent exit controls, 390×844.

All four new screenshots were reviewed. Source text is the checked-in simulated
capture, with no real logs or personal browser data. No page horizontal overflow.
The tutorial is optional, memory-only and separate from the current working case;
its answers do not become evidence in a later sample or user-supplied case.
Chrome DevTools independently exercised the actual desktop and minimum500px
narrow layout. True390 rendering and keyboard checks use Playwright.

The two earlier human feedback rounds remain recorded as negative. Separately,
the final user response reports clearer guidance and an easier-to-follow tutorial
than the text prompt; this closes the bounded formative gate. Screenshots and
automation alone do not establish human acceptance or measured timing.
