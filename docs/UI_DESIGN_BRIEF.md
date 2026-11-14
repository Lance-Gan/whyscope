# WhyScope interface direction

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
