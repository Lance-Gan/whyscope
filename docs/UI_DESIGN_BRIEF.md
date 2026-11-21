# WhyScope interface direction

## Authorized T16/T17 direction — Investigation desk (2026-11-21)

The new user-approved batch prioritizes visual quality and genuine investigation interaction. The previous practice tutorial and positive formative feedback remain valid historical work; they do not establish success for the new experience. Research and alternatives are documented in [ENTERPRISE_UI_RESEARCH.md](ENTERPRISE_UI_RESEARCH.md).

**Selected structure:** explain WhyScope briefly beside an operable, explicitly simulated case preview. Home/History/Help provide quiet global navigation; Google account access is optional and secondary. The case header compresses context and next action above a central canvas, shared timeline and contextual source inspector. Retain the sequential Guided path for simple errors and direct Advanced access. The alternative atlas-first homepage was rejected because it repeats the earlier novice overload; use its focused spatial treatment only inside an investigation.

**Visual direction:** refine the original geometric Trace W identity, with a deliberate heading scale and a warm-white workspace rather than repeated cards. Starting tokens for implementation: page `#F7F6F3`, canvas `#FBFAF8`, panel `#FFFEFC`, text `#242932`, secondary `#626B74`, accent `#416A8A`, subtle separators `#E7E4DE`, and stronger control stroke `#89949E`. Preserve clear error `#A34540`, warning `#80621E`, hypothesis/simulated `#725B86`, and verified `#2F6C5B` semantics; color never carries truth by itself. Contrast and actual rendered text must be verified before final acceptance.

Use local system typography, approximately34px primary headings,20px section headings,14px body/controls and12px legible metadata. Monospace is for real identifiers, times and source text. A4px spacing base, restrained6–8px control corners, deliberate alignment and limited elevation keep the interface cohesive. Mobile controls aim for44px targets. Viewport-scaled graph labels require actual measurement, not just CSS font-size checks.

**Functional design constraints:** optional2.5D uses supplied component declarations and shared state; missing roles stay Unassigned/Mixed. Readable layer focus replaces the tiny mobile fit-all view. History distinguishes explicitly saved local cases from unsaved tab work. The spotlight uses an actual45% overlay/cutout over existing controls, not a background recolor or substitute screenshot. Action steps advance only after real interactions; progress is distinct from diagnostic verification. Prefer existing React/browser primitives over a new tour package after the documented library comparison.

Current before screenshots: [desktop home](visual-review/experience-before-home-desktop.png), [mobile home](visual-review/experience-before-home-mobile.png), [workspace](visual-review/experience-before-workspace-desktop.png). Observed weaknesses: passive homepage preview, canvas starting around y497 after an oversized orientation banner, no browsable history, and unreadable narrow graph overview. These are targets for the authorized implementation, not claims of completed fixes. Final tokens, screenshots and interaction outcomes will be recorded after checkpoint5/6.

## Checkpoint5 implementation — one investigation desk

The selected direction remains **Investigation desk**: purpose and a real sample
interaction precede the full workspace. Atlas-first would expose the rich graph
sooner, but repeats the reported first-use overload. Inside an investigation,
the canvas, source inspector and chronology form one continuous surface. No
capability, provenance, uncertainty text or permission has been removed to make
the composition quieter.

The visual audit used the actual checked-in before screenshots above and the
T16 production desktop/mobile images. It identified three concrete weaknesses:
repeated header rows displaced the canvas; 10–11px metadata was difficult to
read; and mobile time filtering squeezed the three display controls into narrow,
multiline blocks. The implementation groups quiet Advanced state metadata beside
the tabs on wide screens, tightens their vertical spacing, and gives the mobile
display switch its own full-width row. Time/layer disclosures follow separately.
Smaller screens keep a stacked reading order and explicit selected-source access.
The 330px desktop inspector keeps a stronger 20px selected-record heading and
13px description, with 12px source text, timestamps and metadata.

| Token | Implemented value | Purpose |
| --- | --- | --- |
| Page | `#F7F6F3` | Quiet navigation foundation |
| Canvas | `#FBFAF8` | Warm work surface |
| Paper | `#FFFEFC` | Inspector and controls |
| Ink / secondary | `#242932` / `#626B74` | Primary reading / legible metadata |
| Action / selection | `#416A8A` / `#EDF3F8` | Interaction and selected evidence |
| Decorative rule / control stroke | `#E7E4DE` / `#89949E` | Grouping / stronger control boundary |
| Error / warning | `#A34540` / `#80621E` | Explicit semantic states |
| Hypothesis and simulated / verified | `#725B86` / `#2F6C5B` | Labeled evidence states, never color-only truth |

The 2.5D renderer now uses the same simulated purple and exploration blue as the
2D workspace. Pale plane tints remain grouping aids, not health judgments. Its
offset shadow is reduced to 3px and its infrastructure shapes use a quiet neutral
instead of brown. Primary case headings are 34px on desktop and 26px on mobile;
workspace headings are 17–20px, body/control text 13–14px and quiet metadata at
least 12px before graph transforms. Graph record labels remain **15px**; readable
framing is handled by the canvas rather than shrinking typography. Overview may
trade legibility for extent and must retain an explicit readable recovery action.
Mobile action targets retain the 44px minimum; focused controls remain outlined.

The original **Trace W** is refined rather than replaced: the continuous angular
trace and separate evidence square remain recognizable, with balanced terminal
geometry, a 3.5px mark stroke and a slightly stronger custom vector wordmark.
The same path appears in the standalone mark, monochrome mark and favicon; the
favicon keeps an explicit dark-background variant. The endpoint gap is part of
the identity, not a claim of an observed diagnostic link. No stock icon, font
download, image generation or new dependency is introduced.

Computed sRGB token contrast against the warm page is 13.51:1 for ink, 5.02:1 for
secondary text, 5.32:1 for action text, and at least 5.28:1 for the semantic text
colors. These calculations cover opaque token pairs, not every possible overlay.
Final actual desktop/tablet/mobile screenshots were reviewed at 1440/768/390px;
all document widths match the viewport. Mobile examples are progressively
revealed through a keyboard-operable control. The Advanced canvas now begins
677.7px from the page top instead of 929px; no diagnostic data was removed.

The homepage's four selectable layer representatives come from the existing
canonical eight-record/five-link authored fixture. They show the exact source,
provenance and authored time without creating a case or writing history. The
primary sample opens the same full fixture; unreviewed input blocks replacement
and existing work requires explicit confirmation. Practice and workspace tours
remain separate optional learning paths.

Both default 2D and layered readable framing retain legible labels. Final 2D
transformed titles measure approximately 13.5px at all three widths; compact
names use explicit component/signal declarations while full canonical labels
remain in accessible names, titles and the inspector. Hidden-tab resize recovery,
manual pan/drag, selection/source continuity, keyboard and reduced motion are
covered by real browser checks. Full regression:408 core/API and154 browser
checks passed. See STATUS for failures repaired before acceptance and limits.

Final simulated-only screenshots are `visual-review/t17-final-{home,workspace-2d,
workspace-layered,guided,account}-{1440,768,390}.png`; measured bounds are in
[layout measurements](visual-review/t17-final-layout-measurements.json).
These are engineering/visual checks, not measured human comprehension outcomes.

## Homepage and practice tutorial — second T11 feedback (2026-11-15)

The same user still could not tell what the product was or what to do from the
focused start. They requested a homepage and tutorial. This is a second negative
formative result, not a passed discoverability or baseline-comparison gate.

| Direction | Tradeoff | Decision |
| --- | --- | --- |
| Welcome copy and three equal entry cards | Familiar, but presents another menu before explaining the investigation | Rejected: repeats parallel choices. |
| Product introduction, primary tutorial and a readable learning path | Explains purpose before asking for action; an optional practice adds a deliberate learning step | Selected; sample, own-error and direct Advanced remain available. |

The homepage explicitly identifies WhyScope as a web-error investigation tool,
explains how captured evidence informs the next check, and leads with **Start the
tutorial**. The three learning stages are Inspect → Check → Next step. The existing
Trace W brand, warm-white tokens, crisp dark text, restrained blue and semantic
colors remain; no new assets, dependencies or external services are required.

The optional tutorial uses the checked-in HTTP fixture and the existing diagnostic
engine. It progressively reveals the actual capture, asks the user to record an
answer, then shows the resulting next check or unresolved/confirmed capture scope.
It never supplies an answer, invents a root cause, or claims a tested repair.
Practice uses component-local memory only; it does not save, export or replace the
active case. Restart/exit discard practice. The hidden/inert original workspace
stays mounted so a returning user retains notes, mode, selections and permissions.
Fresh sample handoff is explicitly a new investigation with no practice answers.

Homepage and tutorial use native controls, visible focus, stage-heading focus and
small-screen reading order. User-facing learning completion is distinct from
verified diagnosis and from product acceptance. The later positive user reply
(“更清楚，教程也比文字提示容易跟随”) closes the bounded formative P0 gate; it is not
a measured timing result or a broad novice study. Actual
browser/automation results and screenshots are recorded in P0_ACCEPTANCE.md and
visual-review after verification.

## Previous first-use revision — T11 formative feedback

The real user reported on 2026-11-14 that the first screen had too much information,
no clear starting point and no guidance. This is an observed usability failure,
not evidence that an elapsed-time target was achieved. The approved canvas, brand,
diagnostic engine and shared case remain the workspace after entry.

Two bounded alternatives were considered:

| Entry | Benefit | Decision |
| --- | --- | --- |
| Tour overlay on the existing workspace | Exposes the canvas immediately | Still exposes all unfamiliar controls underneath and adds a modal to navigate. |
| **Focused starting point** | One clear sample action, own-error intake and quiet Advanced shortcut | Selected. Adds one deliberate click before the rich demo; no signup/upload, and returning cases/deep links bypass it. |

Fresh sessions now begin with **Start an investigation**, a brief purpose statement,
a clearly simulated HTTP 500 sample and **Use my own error**. The latter opens the
same redaction-review input in a focused surface; it creates no case before review.
The sample creates the existing richest reproducible fixture, with its three
records and two supported associations. Advanced remains directly accessible.

A dismissible two-step cue in the sample opens the actual selected source and
then the existing Guided check. Source inspection waits until the lazy inspector
is mounted. Initial-triage raw capture detail starts collapsed; Advanced retains
its open source view. On mobile, source inspection aligns the inspector at the top
and offers the Guided handoff beside it. Graph, timeline, provenance and alternative
list remain meaningful interactions rather than onboarding artwork.

**Start → Return to current case** hides/inerts the mounted workbench instead of
recreating it. This preserves unsubmitted check notes, panel/technical selection,
filters, selected evidence and canvas state. Only the intake component changes
mounts between the two entry surfaces, preventing duplicate input IDs and cancelling
stale file reads; its text draft stays in the existing parent state.

Visual tokens, custom Trace W branding and system typography below are retained.
The entry uses a 34px desktop / 29px narrow heading, one restrained sample surface,
compact controls and ≥44px mobile action targets. No new font, icon library,
dependency, Skill or MCP was added. AI availability and report controls remain
secondary, collapsed or below the investigation.

Actual automated and browser results belong in P0_ACCEPTANCE.md / STATUS.md. A
follow-up was requested from the real user with a simple HTTP-500 text baseline;
that follow-up was negative (recorded above), leading to the tutorial revision.
The later positive qualitative comparison is recorded in P0_ACCEPTANCE.md. No
timing or human comparison result is inferred from browser automation.

## Established workspace — evidence canvas and trace identity

User-authorized structural redesign, 2026-11-14. This section supersedes the
previous visual revisions below. Preserve the completed T05–T08 engine, data
provenance, permissions, saved cases and diagnostic state. T09 was outside this
earlier redesign authorization; the later Phase B2 work is recorded above.

### Audit, research and alternatives

The preceding desktop had a persistent input form, three equally weighted text
columns, repetitive rules and a graph beginning at y=463. At 390px the case began
at y=409. The application worked, but its hierarchy communicated administration
before investigation. The default one-record connection fixture also concealed
the existing graph's value. Before images are retained as `canvas-before-*`.

Research consulted on 2026-11-14:

- [Linear's March 2026 design account](https://linear.app/now/behind-the-latest-design-refresh):
  reduce competing navigation weight and repeated separators; keep controls in
  predictable places. Applied as a quieter rail and continuous investigation
  surface, not a copy of Linear's styling or product model.
- [Nielsen Norman Group, Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/):
  expose frequent primary actions first and let secondary detail unfold. This is
  a foundational 2006 principle, not represented as new research.
- W3C WCAG 2.2 [text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
  and [target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html):
  normal text ≥4.5:1; minimum targets 24px subject to the standard's exceptions.
  Our mobile controls aim for 44px and retain visible keyboard focus.

| Concept | Strength | Tradeoff / decision |
| --- | --- | --- |
| Investigation notebook | A sequential reading path with evidence in a margin; especially clear for a single symptom | Graph and timeline remain downstream of prose. Retain the step-path idea for simple cases, rather than use it for every investigation. |
| **Evidence canvas — selected** | A compact case header and triage lead directly to the graph, synchronized events and adjacent source inspector | Requires a meaningful narrow-screen reading order and alternative list; evidence-poor cases must switch to actual checks, never decorative graphs. |

### Information hierarchy

1. A compact navigation rail offers examples and **Add an error**; the input
   starts closed on every width but keeps its draft when toggled.
2. The actual case title is the primary h1. Capture summary and a short next-safe-
   check prompt precede workflow selection. Unknown cause stays visible in the
   header; full uncertainty and rationale are expandable.
3. Fresh sessions open the existing HTTP fixture: three captured observations,
   three evidence records, two supported computed associations. Existing tab and
   device cases take precedence. Simulated provenance stays explicit.
4. Supported graphs use the existing immutable evidence projection. The canvas
   is central; a shared selection connects nodes, relations, event timeline,
   record list and contextual inspector. Layout positions are presentation only.
5. Cases without sourced relationships show a diagnostic decision path built
   from existing engine steps. Current/answered/not-reached are actual replayed
   states. Yes/No/Not sure and undo call the same core transitions as Guided.
   No service topology, timestamps, cause or successful repair is inferred.
6. Advanced opens Evidence by default. Guided focuses on the current check and
   original capture. Both preserve case data and unsubmitted notes across mode
   changes; an explicitly selected new case clears those temporary notes.
7. Time filters, full relationship rationales, original captures and source
   metadata remain available through labeled disclosures. Canonical save/delete
   consent and conflict handling remain unchanged.

### Visual system

| Token | Value / role |
| --- | --- |
| Page / canvas / panel | `#F6F6F3` / `#FBFBF9` / `#FFFFFF` |
| Ink / secondary text | `#232A32` / `#626B74` |
| Accent / selected surface | `#3F6489` / `#EDF3F8` |
| Decorative rule / control stroke | `#E6E8E7` / `#89949E` |
| Error / warning | `#A34540` / `#80621E` |
| Hypothesis / scoped confirmation | `#725B86` / `#2F6C5B` |

Use local system sans-serif: a 32px case title, 16–24px section/current-check
headings, 13–14px body and quieter 11–12px metadata. Monospace belongs to raw
captures and timestamps. Use a 4px spacing base, 6px controls, restrained surface
rounding and one faint workspace shadow; avoid a repeated card grid. Focus,
selected state and outcomes use text/shape as well as color. Motion is brief and
respects reduced motion. No external font fetches or new dependencies.

### Original brand

Three original geometric directions were drawn: Trace W, Parallel W and Trace
junction. **Trace W** is selected: a continuous W path and separated square
endpoint remain recognizable at 16px. Parallel W becomes crowded at small sizes;
Trace junction resembles a generic network symbol. The custom SVG wordmark uses
paths, requiring no external font. Mark, monochrome mark and light/dark favicon
are in `apps/web/public/brand`. This is brand artwork, not an evidence diagram.
See [brand exploration](visual-review/brand-exploration.md) and the actual
[rendering contact sheet](visual-review/canvas-brand-review.png).

### Validation gate

Review real Chrome DevTools desktop/narrow rendering and interactions, then true
390px Playwright rendering because the MCP browser enforces a 500px minimum.
Compare controlled before/after images, verify keyboard navigation and contrast,
retain existing tests and add meaningful default-fixture/decision-path/state/brand
checks. Record final measured results in STATUS and visual-review. No elapsed
novice success claim is made without a user study. No new Skill/MCP is needed.

Final validation: 217 core/API tests and 47 browser tests pass, including all
previous 39 browser scenarios. Actual 1440×900 graph/inspector y=346.98; timed
buttons end at y=888.72. True 390px case y=207.5, canvas y=647.5; compact nodes
retain ≥12px rendered title size. Seven widths from 320–1920px have no page
horizontal overflow. Desktop/narrow DevTools interactions, true-mobile filters,
SVG variants, keyboard/state/permissions and before/after images are recorded in
[visual review](visual-review/README.md). The preview remains local, not deployed.

## Historical first revision — warm investigation workspace

User-authorized UI/UX revision, 2026-11-14. This section supersedes the original
T06 visual system below; the earlier evaluation remains as an audit record.
Scope is presentation and information architecture of the completed T05–T08
frontend. Preserve the diagnostic engine, source/permission model, persistence,
state continuity and truthful uncertainty. No T09 or new dependency/Skill/MCP.

### Audit and alternatives

The actual built desktop (1440 × 900) spent 163px on the intake headline; the case
header occupied another 156px and workflow entry started at y=885. At the DevTools
browser's actual minimum width of 500px, the case started at y=981. Thus the first
screen showed intake and explanation before the investigation. Large rounded
panels, indigo fills and cold blue-gray surfaces reinforced a generic SaaS shape.
In Advanced, stacked headers and always-expanded filters separated graph, timeline
and inspector; long relationship cards preceded the event sequence.

| Direction | Benefit | Tradeoff |
| --- | --- | --- |
| **Compact investigation desk — selected** | Thin navigation, narrow input dock, central records/graph above timeline, adjacent inspector; real interaction in the first viewport | Requires deliberate mobile order, folding secondary controls and preserving a list/keyboard path |
| Investigation document | Linear reading, simple mobile reflow, evidence sections beneath a short intake bar | The graph and its linked inspector can still become a lower-page destination |

The first screen starts with an actual case. A compact three-part triage keeps
observed signal, unknowns and next safe check before optional workflow selection.
The complex HTTP example exposes its existing graph directly after triage, in one
example selection; no separate mode or tab is required to see the relationship.
The default simple connection case stays a lightweight source/check flow with no
invented graph. Guided/Advanced continue to share the same case and engine.

### Visual and interaction system

- Warm near-white page `#F7F6F3`, canvas `#FBFAF8`, panel `#FFFEFC`; thin decorative
  dividers `#E7E4DE`, ink `#292824`, restrained slate accent `#526780`. Warmth comes
  from small neutral differences, not yellow/beige fills. Interactive boundaries
  and focus use darker strokes than decorative dividers.
- Local system sans-serif, 14px body, compact 12–13px metadata, approximately 22px
  case title. Monospace is reserved for the original capture and timestamps. No
  external fonts, gradients, hero illustration or decorative animation.
- 4px spacing base, 12–20px region spacing, 4–6px control radii, almost no shadow.
  Desktop controls are compact; touch targets remain at least 44px. Selected
  records share a quiet slate tint and a visible edge across graph/list/timeline.
- Error, warning, hypothesis and scoped confirmation retain distinct semantic
  colors **and words**. Normal-size text must meet 4.5:1; focus and selected state
  must remain perceivable independently of subtle surface colors.
- Mobile input folds behind **Add an error**, preserving an unsubmitted draft.
  Input submission returns focus to the actual case. Example choices stay visible.
  Time filtering is an explicit disclosure with an active-filter indicator.
- The inspector starts on the first actual record, with raw evidence before
  secondary technical metadata. Record identifiers and collection details remain
  accessible in disclosures. The timeline precedes long relationship explanations;
  the source shortcut and record list preserve keyboard/narrow-screen access.
- Selection, input disclosure and filters never fabricate an event or change the
  canonical case. All captured timestamps, provenance, unknown-time separation,
  source permissions and scoped outcomes retain their original semantics.

### Revision verification

Use actual DevTools desktop/narrow screenshots and isolated Playwright at true
390px (the DevTools minimum is 500px). Preserve existing 35 browser regression
checks and add focused first-viewport, keyboard/disclosure, source continuity and
contrast checks. Review the built interface, refine spacing and hierarchy, then
record observed results/screenshots in STATUS and visual-review. A short path to
interaction is engineering evidence, not a claim of a timed novice user study.

Final observed gate: 217 core/API tests, all original 35 browser checks plus four
revision checks (39 total), typecheck, lint and build passed. Screenshot review
removed another 102px of repeated desktop header/selection chrome; both captured
HTTP event buttons now end at y=895 in the 1440 × 900 first viewport, next to the
graph and inspector. At true 390px, the case starts at y=409 and the page width
remains 390px; input expands with the keyboard and preserves its draft. Rendered
normal-size action, uncertainty, error, badge and confirmation text meets 4.5:1.
Controlled before/after images and the exact review scope are in
[visual-review](visual-review/README.md). No new Skill was used for this revision.

## Historical T06 / T08 design record

Prepared before T06 implementation, 2026-11-14. Audience: developers and people
learning to investigate a Web error. The first action is reading a captured
symptom, opening its source, and choosing a safe check; no registration.

## Alternatives and decision

| Direction | Shape | Tradeoff |
| --- | --- | --- |
| Dark operations console | Dense full-width logs and compact controls | Familiar to specialists, but gives explanation and unknowns too little room |
| Editorial case report | Long document with evidence notes in a narrow margin | Good reading, slower switching and poor future graph interaction |
| Evidence workbench — selected | Input rail beside one active case, connected fact/unknown/check rows, source reader below | Immediate interaction and provenance together; scales into both modes |

Desktop alignment is left throughout. Mobile puts intake above the case; controls
wrap and raw text scrolls within its reader. There is no marketing-card grid.

```text
WhyScope                                        How this works
Error intake / examples    Active case: signal + provenance
                           What the capture shows
                           What remains unknown
                           Next safe check
                           Raw evidence / source / retention
```

The distinctive element is the active evidence sheet: a narrow indigo side rail
connects the actual triage sequence, with a separate uncertainty row. Numbers
label only actual steps. The source reader is a technical surface inside the
sheet. Later graph/timeline controls inherit this selected-source treatment.

## System

- Palette: page mist #eef2f6, paper #ffffff, ink #172438, secondary slate #526176,
  action indigo #374bc2, uncertainty ochre #795218. Simulated labels are violet;
  scoped confirmation is teal. Every meaning has words, not color alone.
- Type: local Avenir Next, then Segoe UI/sans-serif; humanist explanations and
  controls. Menlo/Consolas only for raw diagnostics. Sizes 13/15/17/24/36/48px,
  body line-height 1.55, prose under 72 characters. No external font requests.
- Spacing: 4px base; 8/12 controls, 20/28 sheet sections, 40/56 main gutters.
  Radii 6px controls, 14px outer sheet; one modest shadow separates active work.
- Components: labeled textarea, example list with actual failure codes, primary
  action, inline status/error, evidence disclosure, quiet source metadata and
  explicit local persistence. No all-caps ornament or unnecessary icons.
- Feedback: selected example and immediate classifier result; saving has busy,
  success and failure states. Conflicts never imply saved. Unknown/empty states
  explain which information helps without inventing a diagnosis.
- Motion: at most 140ms color/opacity feedback after actions. No automatic loops;
  reduced-motion disables transitions.
- Accessibility: semantic headings/landmarks, native controls, focus rings,
  keyboard disclosures, 44px main targets, 390px mobile and zoom reflow.
  T08 graph will have a full list alternative.

## Skill evaluation and deliberate revision

Read the official [Anthropic frontend-design SKILL.md](https://github.com/anthropics/skills/blob/2c5958ecac7cee2b583967a2c4981d0f4a75c579/skills/frontend-design/SKILL.md).
Use only this text-based skill for the plan/critique loop; no installation,
collection, external hook or executable helper. Its concrete contribution is a
checkpoint to compare directions and review screenshots before accepting the UI.
During that critique, a proposed row of three feature cards was removed: actual
fact/unknown/check content now occupies the visual focus.

[Taste Skill](https://github.com/Leonxlnx/taste-skill/blob/main/skills/taste-skill/SKILL.md)
was evaluated, not applied. Inspected version 2.5.1 includes a Stop hook and
prescribed hero moments/movement. These add no measured value to this local
evidence application and conflict with the batch's no-external-hook constraint.
No Taste scripts or bundles were installed.

## Implementation budget and verification

Adopt React once for shared state/components and the preferred React Flow graph,
avoiding a second UI framework in T08. Official metadata verified React/react-dom
19.3.1 (MIT), types 19.3.0; React Flow 12.12.1 supports React >=17. Keep Vite,
native API and diagnostic engine. No UI kit, router or animation/state dependency.
Add React Flow only at T08 after checking actual graph needs.

Playwright already exists from T05. Test real classifier/unknown paths, no-login
interaction, keyboard and 390/1440px rendering. Existing DevTools MCP reviews
built preview at desktop/narrow widths plus screenshots. T07 adds switch/reload
invariance; T08 sourced selection/filtering and 100+ nodes. Preserve only
synthetic screenshots in docs/visual-review, never real user evidence.

## T08 graph decision

React Flow 12.12.1 was reverified from the official xyflow package metadata (MIT,
React >=17 compatible with our React 19). It supplies pan/zoom/drag and keyboard
focus; canonical evidence is never edited by canvas gestures. No ELK, new state
manager or accessibility library was needed. The graph loads only when opening
Advanced evidence; the first triage keeps its existing bundle path.

Use the same indigo selected-record treatment across canvas, chronological list
and raw reader. Relations keep their stored types and source references. Suggested
links are labeled/dashed, not styled as observed facts. Event-time filters retain
an explicit unknown-time choice; collection time never substitutes for occurrence.
See [official keyboard behavior](https://reactflow.dev/learn/advanced-use/accessibility)
and [performance guidance](https://reactflow.dev/learn/advanced-use/performance).
