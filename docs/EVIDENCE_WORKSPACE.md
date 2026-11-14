# Sourced evidence workspace (T08)

Choose the HTTP example to inspect its evidence alongside initial triage, or open
Advanced → Evidence for the existing case's 2D graph, incident timeline, record
list and raw source reader. Simple errors retain a lightweight capture/check flow.
All four evidence views share one selected
record. Selecting a timeline event highlights its graph node when that node has a
sourced relationship; selecting a relationship opens its rationale and support.
The first actual record is selected for reading without changing the case. Its
first raw capture opens immediately; secondary record/source metadata stays
available in disclosures. The list and source shortcut provide keyboard and
narrow-screen alternatives. Desktop uses the adjacent inspector directly.

## Evidence contract

`buildEvidenceView` validates the canonical case and creates a read-only projection.
Nodes refer to actual observations or evidence; edges refer to existing relations.
An observation uses its own event timestamp, not its supporting capture's collection
time. Evidence represented by an observation is not duplicated unless it is itself
a relation endpoint. A simple error with no sourced relationship stays a record
list, without a decorative graph or invented services, traces or causal chain.

The graph excludes relationships without capture-backed support, including
model-only support and model-derived support disguised as rule output. It reports
the number not drawn and leaves the canonical proposals intact. A suggested
relationship with actual supporting evidence remains a labeled, dashed hypothesis.
Explicit trace membership, computed association and time correlation retain their
stored types; dotted time correlation and spatial layout do not imply causality.
No arrowheads, automatic edge creation, reconnection or evidence editing is enabled.

The reader shows the exact reference, provenance, event time, source metadata,
consent/capabilities/revocation and supporting raw evidence. Missing traces and
timestamps stay explicitly unknown. Sources include both directly named sources
and the actual sources of supporting raw records. All content is rendered as text;
source text never becomes executable markup or an instruction.

## Time, display and failure behavior

Expand **Filter by event time** for inclusive **UTC event-time** From/To bounds.
An active-filter label remains visible when the controls are collapsed. Unknown-time records have a
separate group and explicit inclusion control; collection time never fills gaps.
An edge remains only when both endpoints remain. Support can still be opened in
the reader even if its timestamp is outside the visible interval; it is not added
back to the filtered timeline. Invalid intervals leave the previous filter intact.

Selection, filters and dragged positions are local display state and may reset
when leaving the panel, changing cases or reloading. They do not change case
identity, diagnostic progress, permissions, evidence or saved revisions. Pan,
zoom and drag use pinned React Flow 12.12.1. Complex initial triage and Advanced
reuse one workspace component. The workspace and canvas load lazily when needed;
loading states preserve the case, and module failures retain a readable record or
raw capture fallback. No new schema, persistence route or external service is used.

## Observed verification

- Sixteen projection tests cover source/owner/reference validation, timestamps,
  types, immutable projection, model-support exclusion and a bounded 128-node
  authored **Simulated** fixture. It has 127 authored relations, 96 timed and 32
  unknown-time records; it is not presented as collected production telemetry.
- Nine graph browser checks cover the actual controlled HTTP capture (3 nodes,
  2 computed associations, no trace IDs), reader/list/timeline synchronization,
  suggested styling, filters, real pan/zoom/drag, 390px keyboard navigation,
  lazy-load success/failure and 128-node responsiveness.
- At the T08 checkpoint, 217 core/API tests and 35 browser checks passed.
  The 128-node run measured 726ms cold load, 146ms warm mount, 101ms selection and
  101ms filtering. These include Playwright waits on one local headless run, not
  frame-rate benchmarks, a user study or production latency guarantees.
- Build passes with a non-blocking Rolldown notice about React Flow's `use client`
  directive in this client-only Vite application. The graph's separate JS chunk
  is about 61kB gzip at that checkpoint.

The subsequent UI revision preserves these checks and adds four focused tests:
first-screen investigation, complex source continuity, mobile input/keyboard
state and rendered text contrast. The actual latest totals and screenshot
measurements are recorded in STATUS and visual-review. Simple initial triage and
Guided still avoid eager graph loading; a complex triage preview loads it on demand.

Actual checkpoint/CI state is in [STATUS](STATUS.md), and controlled screenshots
and visual review are in [visual-review](visual-review/README.md).
