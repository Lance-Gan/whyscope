# Layered investigation workspace — implementation contract

Status: **implemented and verified**, 2026-11-21. The user's T16/T17
authorization approves an optional production 2.5D view alongside 2D. This
document defines that view; it does not claim implemented features, human
performance gains or completed verification. The earlier development experiment
and its measured limitations remain historical evidence.

## Evidence boundary

The existing `DiagnosticCase` and `buildEvidenceView` remain authoritative.
The renderer consumes the same validated, filtered nodes and eligible relations
as 2D. It never creates records, joins, trace IDs, timestamps, permissions or
diagnostic conclusions. Positions, shapes, color and depth are presentation.

Current evidence records identify service names and telemetry status, but do
not generally identify architecture roles. HTTP evidence alone does not prove
an API tier. A browser capture identifies where something was captured, not
which system caused it. Names such as “gateway” or “database” are not role
declarations. The existing 128-record graph fixture has simulated source labels,
not a captured four-layer topology.

The agreed minimal schema addition is optional evidence metadata:

```ts
component?: {
  layer: "frontend" | "api" | "services" | "infrastructure";
  kind: "browser" | "endpoint" | "service" | "database" | "queue" | "host" | "unknown";
  name: string; // Nonempty, at most 120 characters; existing redaction boundary applies.
}
```

This descriptor means **a supplied, declared role**. It inherits the evidence
record's source, origin and epistemic state; accepting the field does not verify
the architecture. The source inspector must expose the descriptor and its
provenance. Model-origin or hypothetical metadata must not acquire observed
status through grouping. Imports remain untrusted data, with strict enum,
length, field and redaction validation. Existing cases without the optional
field remain valid.

- Group records only by explicit descriptors. Missing descriptors are
  **Unassigned**. Multiple incompatible component descriptors, or a mixture of
  assigned and unassigned supporting records, are **Mixed**.
- Preserve captured `serviceName` as a secondary service grouping when useful,
  including its unknown-service sentinel. A service grouping does not supply a
  missing architecture layer.
- The actual T13 snapshot currently has no component descriptors. Its two
  recorded service names remain usable, while its architecture roles stay
  unassigned. Its separate HTTP result still has no browser-request-to-trace
  join.
- A new authored example may declare all four layers only with explicit
  fixture/simulated provenance throughout its records and relationships. Show
  that status in the entry point, canvas and inspector. Do not relabel this
  example as a live capture or a measured production incident.
- No OTLP extension is required for the initial implementation. Retaining an
  explicitly emitted controlled-lab role may be considered separately if a
  demonstrated need warrants changing that capture boundary.

## Spatial presentation

Use the installed ReactFlow engine, HTML/CSS and SVG. No WebGL, orbit camera,
full 3D scene, additional graph engine or new dependency is needed.

Frontend, API, Services and Infrastructure appear as distinct shallow oblique
planes when their declared records exist. Unassigned and Mixed stay visible
and explicit. Conventional layer order aids navigation; it does not assert
execution order, dependency, causality or completeness. An empty role can be
identified as “No declared records,” never as healthy or unaffected.

Keep labels upright. Small geometric node forms follow only explicit
`component.kind`; otherwise use a generic record form. Preserve evidence
identity and epistemic labels on the actual nodes. Plane decoration must not
enter graph counts, evidence lookup or selection as fabricated graph records.
Fit bounds include plane titles and depth extents to avoid the clipping observed
in the development experiment.

A layer rail supplies names, record counts and focus/expansion controls.
Collapse is display state, not removal of evidence. Do not replace hidden
relationships with invented aggregate links. Disclose hidden record/link
counts and provide a direct route to the shared list and source inspector.
Selecting a hidden record expands or focuses its group rather than clearing
the selection.

## Shared state and exploration

`App` retains per-case presentation state above `EvidenceWorkspace`, including the selected canonical key, time and source filters,
layer filter, and exploration focus. Both renderers consume that state. Switching
2D/2.5D, Guided/Advanced or list views preserves the case, permissions, selected
source, filter and diagnostic progress. No independent graph model or second
diagnostic engine is introduced.

Pure presentation helpers derive grouping, geometry, status labels and bounded
graph exploration from the canonical view. They do not mutate the view or
re-evaluate which relations possess supporting evidence. A visual filter uses
only existing node identities and retains an edge only when both endpoints are
visible. The shared list and relationship disclosure can reveal canonically
eligible records and links hidden by presentation filters or collapse, with
clear counts and a way to clear the filter. Time/source filtering and
presentation hiding must be distinguishable.

| Action | Supported meaning | Boundary |
| --- | --- | --- |
| Inspect a record or relation | Select its canonical key and open the shared inspector | Geometry is not evidence. |
| Highlight recorded errors | Use structured recorded status, such as HTTP status, telemetry span status or log severity | Do not infer an error from text matching or absence of data. Show the status basis. |
| Follow a recorded error path | Traverse eligible explicit trace relationships to records with supported error status | Execution association is not proof of failure propagation or root cause. No timing-based joins. |
| Explore potential impact | Inspect a bounded set of related records and their actual relationship kinds | Label the result as related scope; full impact, unaffected systems and propagation remain unknown. |
| Include other associations | Explicitly show computed, time-correlated or suggested links with their existing semantics | These links do not become execution paths or causal proof. |

Path and scope highlighting leave evidence and relations unchanged. Bounds,
excluded relationship kinds and missing links must be visible to the user.
Selected relationship endpoints remain inspectable even when they occupy
different planes. Timeline selection uses the same canonical key and source.

## Responsive and accessible behavior

Do not shrink the default mobile view to unreadable overview labels. Begin at a
readable scale, focus the selected or first relevant group, and provide pan,
zoom and layer navigation. An explicit overview can trade text detail for
orientation; returning to a group restores readable labels. The earlier
experiment's approximately 5–8 px overview text is a limitation to fix, not a
production acceptance result.

Target readable 13–15 px record labels at the initial interaction scale and
at least 44 px mobile controls. Keep keyboard selection, visible focus,
color-independent status, named controls and the evidence-list alternative.
Geometric decoration is hidden from assistive technology; component names,
declared layers and provenance remain available as text in the same inspector
and navigation. Expansion, filtering and focus must work without pointer-only
gestures. Reduced motion disables animated layout transitions. No exclusive
investigation action depends on depth or animation.

## Ownership and verification

Renderer ownership: production `LayeredCanvas.tsx` and its stylesheet,
pure presentation helpers and focused unit tests. Workspace integration,
shared state, 2D highlighting and inspector metadata remain with the workspace
owner. The core owner implements the optional schema, redaction/validation,
and explicitly authored example. Preserve the development study separately
until its replacement or archival is reviewed; it must not become an
unintentional production data collector.

Implementation acceptance requires actual results for:

- Schema/import compatibility, descriptor bounds, untrusted text and provenance;
  missing or conflicting descriptors remain unassigned/mixed.
- Exact canonical record and relation identity across renderers, no invented
  links, sampling-off and disconnected evidence, and bounded exploration that
  respects relation semantics.
- Selection, filters, collapse, layer focus, timeline, inspector, Guided/Advanced,
  save/reopen and export continuity without case or permission mutation.
- Actual desktop/mobile rendering, readable default interaction, plane title
  visibility, keyboard and reduced-motion operation, list recovery and lazy
  loading failure recovery.
- Equivalent diagnostic tasks in 2D and 2.5D, reported with actual correctness,
  action/performance measurements and limitations. Automation is not human task
  time or a human usability study. Missing human data remains unmeasured; the
  implementation authorization does not manufacture evidence of benefit.

Record executed commands, screenshots, outcomes and unresolved limits in the
task evaluation and status documents. Executed results and remaining gates are recorded in T16_EVALUATION.md; this contract alone is not test evidence.
