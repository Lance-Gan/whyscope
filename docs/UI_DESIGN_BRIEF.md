# WhyScope interface direction

## Current revision — warm investigation workspace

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
