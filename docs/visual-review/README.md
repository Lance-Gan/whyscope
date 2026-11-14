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
