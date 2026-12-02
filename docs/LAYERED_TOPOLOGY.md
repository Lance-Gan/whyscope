# Layered evidence topology

## Baseline and design decisions

On `93c92ab`, the simulated HTTP 500 case has eight independently selectable records, five eligible associations and five declared logical components. An API span and an API log describe two events at the same declared component. The browser observation and queue declaration have no retained trace join. The case schema supplies no instance identifier. The actual local telemetry lab supplies service names and source IDs, but no architectural tier.

At 1440 px, the old renderer showed five of the eight records fully inside its initial canvas. One routed line crossed an unrelated record and the five edge labels overlapped record bounds seven times. At 390 px, one complete record was visible, two routes crossed unrelated records, and there were two label overlaps. Counts use SVG path samples every three world units and screen-space record/label bounds. [Original desktop](visual-review/topology/before-desktop.png) · [Original mobile](visual-review/topology/before-mobile.png)

| Official reference | Decision for WhyScope |
| --- | --- |
| [Cloudcraft blocks](https://docs.datadoghq.com/cloudcraft/components-common/block/) and [areas](https://docs.datadoghq.com/cloudcraft/components-common/area/) | Use a shared drawing plane for component solids and grouping surfaces. Keep names horizontal and put the selectable evidence beside its component. |
| [IBM Instana infrastructure map, figure 5-6](https://www.redbooks.ibm.com/redbooks/pdfs/sg248596.pdf#page=176) and [graph explorer](https://www.ibm.com/docs/en/instana-observability?topic=infrastructure-graph-explorer) | Give grouping and individual evidence different geometric forms. Preserve selection on drill-down. Only a supplied identity could justify an instance-level representation. |
| [Apache SkyWalking Horizon service map](https://skywalking.apache.org/docs/skywalking-horizon-ui/latest/operate/service-map/) and [Dynatrace Smartscape](https://docs.dynatrace.com/docs/analyze-explore-automate/smartscape/smartscape-views/smartscape-on-grail-view) | Traverse eligible relationships and drill into their supporting records. Bound exploration to the captured case and current filters. Keep isolated components visible. |
| [React Flow subflows](https://reactflow.dev/learn/layouting/sub-flows), [handles](https://reactflow.dev/learn/customization/handles), [custom edges](https://reactflow.dev/learn/customization/custom-edges), [edge labels](https://reactflow.dev/learn/customization/edge-labels), [contextual zoom](https://reactflow.dev/examples/interaction/contextual-zoom) and [performance](https://reactflow.dev/learn/advanced-use/performance) | Use one viewport transform, measured attachment points, custom paths and stable geometry. Keep canonical records as focusable React Flow nodes. Presentation groups can occupy the same world coordinates without entering the evidence or report model. |
| [ELK.js](https://github.com/kieler/elkjs) and [ELK Layered](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html) | Separate grouping, ordering, port placement and routing. Reserve ports and gutters, consider neighbor order to reduce crossings, and treat label bounds as occupied space. The case already supplies the display tiers, so a bounded local layout can be tested against these constraints without adding a general-purpose layout runtime. |

## Reading the map

- A geometric component represents a declaration scoped to its case, supporting source and origin. Same-name groups use the distinguishing words from their supplied roles and sources. The four simulated Dispatch groups are individually selectable by service or queue and browser or server source. Identical source labels fall back to actual identifiers. The full source label remains available. A captured service name has its own group even when its tier is unknown. The schema supplies no runtime instance ID. Ambiguous declarations remain in mixed or unattributed groups. Repeated spans, logs and HTTP observations keep their independent canonical keys, event times, supporting records and source references.
- Role tiers establish rank. Neighbor order places groups within a tier. The projection supplies consistent depth, with horizontal names and fixed west/east record ports. The rectilinear search reserves space around records, component labels and tier headings and prices bends, track reuse and crossings. Each route retains the original edge ID, direction, kind, rationale and proof. Selected labels use a clear straight segment or the fixed status area.
- Choose a layer or component to narrow both projections, the list and the timeline. The breadcrumbs restore the wider scope. At overview scale, component counts and a screen-sized component chooser take precedence. Reading scale reveals record types. Close zoom adds recorded UTC times. The inspector lists incoming and outgoing evidence separately and opens the referenced record or the relationship rationale.
- **Recorded error path** follows eligible explicit trace associations. Each opens its supporting trace evidence, with causality still unproven. **Related scope** follows eligible captured associations in the current filters. Untested suggestions retain their own dashed style. Unlinked components remain selectable and wider impact remains unknown. With insufficient links the existing list, timeline and decision path stay available.

## Before and after

Measurements used the same case snapshot at each width on the accepted baseline and the production build. A visible record fits inside the actual React Flow clip. Intersection counts exclude a link’s own endpoints. Label hits count overlaps with records or group captions. Crossing pairs count distinct, nonincident paths with a proper crossing sampled every three world units. Shared stretches and tangent contacts are excluded from that estimate. Exact orthogonal segments are checked separately against every occupied rectangle.

| Material and viewport | Records fully visible | Route–obstacle hits | Label–obstacle hits | Crossing pairs |
| --- | ---: | ---: | ---: | ---: |
| Simulated example, 1440 × 1000 | 5 → 8 of 8 | 1 → 0 | 7 → 0 | 0 → 0 |
| Simulated example, 390 × 844 | 1 → 3 of 8 | 2 → 0 | 2 → 0 | 0 → 0 |
| Simulated 48-record, 90-link case, 1440 × 1000 | 6 → 17 of 48 | 180 → 0 | 43 → 0 | 598 → 449 |
| Same dense case, 390 × 844 | 2 → 7 of 48 | 915 → 0 | 70 → 0 | 1,447 → 564 |

All 90 dense relationships remain available. The maximum measured offset between an endpoint and its visible port center was approximately 0.48 CSS px. At this density some paths cross or share a corridor. Component drill-down, path focus and the relationship list let the reader isolate the association and inspect its source. A fit-all overview can shrink map text. The fixed-size chooser and **Read** control provide access at reading scale. No participant study was conducted for this revision.

| Desktop | Mobile |
| --- | --- |
| [Original](visual-review/topology/before-desktop.png) · [Reconstructed](visual-review/topology/after-desktop.png) | [Original](visual-review/topology/before-mobile.png) · [Reconstructed](visual-review/topology/after-mobile.png) |

[Workspace and inspector](visual-review/topology/after-workspace.png) · [Recorded path with its tier and component names](visual-review/topology/recorded-path.png) · [Dense overview](visual-review/topology/dense-overview.png)

## Verification

The benchmark covers an authored cross-layer case, two real loopback OpenTelemetry captures with sampling on and off, and a synthetic 128-record case. The separate 48/90 stress case introduces same-name components, missing roles, repeated events, reverse links, parallel links and hypotheses. The review images all use simulated data.

The frozen build passed `npm run check` with type checking, lint, 411 unit and integration tests, and the production builds. `npm run test:e2e` passed all 158 browser tests. The dense regression attaches its measured JSON for both screen sizes to the Playwright result. To inspect the attachments, run `npx --no-install playwright test tests/e2e/topology.spec.ts --reporter=html`. Run `npx --no-install playwright test --config playwright.t16.config.ts` separately so the local telemetry lab is available. The dedicated suite checks exact source proofs, Guided/Advanced continuity, the unsampled fallback, failed chunk recovery, keyboard navigation, reduced motion and performance. Four of its nine checks exercise the study recorder with automated input.

All nine dedicated checks passed. The benchmark alternated layouts, warmed each three times, then measured twenty openings from the list and twenty selections per layout. Times are local Chromium p95 in milliseconds. Reopening the same immutable projection can reuse its routes.

| Material | Rendered records / links | Open from list, 2D / 2.5D | Select, 2D / 2.5D |
| --- | ---: | ---: | ---: |
| Actual local trace with sampling on | 6 / 4 | 57.2 / 57.3 | 51.9 / 50.6 |
| Actual local capture with sampling off, list fallback | 0 / 0 | 39.6 / 40.8 | 50.8 / 50.7 |
| Simulated four-layer example | 8 / 5 | 57.6 / 57.5 | 50.2 / 50.2 |
| Synthetic stress case | 128 / 127 | 155.5 / 105.1 | 66.7 / 66.4 |

All four materials passed the existing selection-time guard. At 390 px, the initial record titles measured 13.44 CSS px. The inspector and raw source measured 13 and 12 px. Record hit targets and map navigation controls measured at least 44 px at the initial reading scale. Reduced motion produced zero running map animations. Screen-reader participant results remain unmeasured.

Two regression checks cover timing at the product boundary. A delayed guest identity confirmation preserves a sample opened in the meantime. Real loopback events can share a millisecond, so the time-filter test checks an empty interval beyond the last event, preserves inclusive timestamp ties, and verifies a strict subset using the actual worker source.
