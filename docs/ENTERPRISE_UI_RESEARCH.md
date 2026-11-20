# Enterprise workspace research — T16/T17

Research date: **2026-11-21 (Asia/Shanghai)**. This is the design input for the
authorized experience-upgrade batch, not a usability study or a completed-product
acceptance report. Read with [the existing design brief](UI_DESIGN_BRIEF.md),
[the upgrade scope](EXPERIENCE_UPGRADE.md) and [the historical T16 evaluation](T16_EVALUATION.md).

## Method and limits

Reviewed the seven requested products through their official UI documentation,
component examples, screenshot captions/descriptions and product-authored design
accounts. Sources below were accessed on the research date. No account was opened,
customer environment accessed, external telemetry connected or package installed.
The npm registry was queried read-only to verify the two onboarding packages.

Chrome DevTools navigation to the public Linear image host, Datadog documentation
and Atlassian pattern page was blocked by the configured allowlist/blocklist.
The ordinary web research tool could read the official pages. Some image CDN
fetches failed, and IBM's English documentation returned 403; the official IBM
Redbook supplied an alternative UI reference. Consequently this audit does **not**
claim hands-on product interaction, pixel-level comparison of every screenshot,
or measured user benefits. The browser policy was not changed. WhyScope's own
desktop/mobile rendering remains an implementation verification requirement.

Bounded image follow-up: IBM Redbook screenshot requests for zero-based PDF pages
175/176 (printed pages 160/161) returned text-only `ImageDisplayed` placeholders,
not viewable image content, through both available web interfaces. Direct official
Linear PNG access returned “not accessible via this tool”; the Cloudcraft PNG
returned a fetch error; official-domain image searches returned no results.
Therefore **direct external screenshot pixel review remains blocked**, rather
than passed. No image-specific visual observations are inferred from captions.

## Seven product references

| Product and material actually reviewed | Relevant interface principle | WhyScope adaptation and boundary |
| --- | --- | --- |
| **Linear:** [March 2026 design account](https://linear.app/now/behind-the-latest-design-refresh), its annotated sidebar/header comparisons, [display options](https://linear.app/docs/display-options) and [custom views](https://linear.app/docs/custom-views). Read the UI descriptions and control documentation; external image fetches were limited as noted above. | Navigation recedes so current work dominates. Location, view selection and actions occupy predictable places; grouping and field visibility are explicit preferences. | Quiet workspace/history rail, compact case header and one location for Guided / Advanced and display controls. Retain warm neutral surfaces and strong text. Do not import an issue-tracker information model or an oversized marketing hero. |
| **Cloudcraft:** [official UI overview](https://docs.datadoghq.com/cloudcraft/), [diagram widget controls](https://docs.datadoghq.com/dashboards/widgets/cloudcraft_diagram/), [Datadog Cloudcraft documentation](https://docs.datadoghq.com/datadog_cloudcraft/) and [live/snapshot distinction](https://docs.datadoghq.com/cloudcraft/getting-started/live-vs-snapshot-diagrams/). Reviewed official diagram screenshot records/descriptions and documented projection, grouping, search and zoom controls. | A large canvas benefits from find, fit, projection and group controls. Snapshot versus live state must be visible; spatial grouping has meaning beyond decoration. | Offer 2D / 2.5D beside the same canvas, readable layer focus and an adjacent inspector. Identify captured snapshots truthfully. Do not copy cloud-vendor artwork, imply live monitoring or adopt separate investigation state for each projection. |
| **Apache SkyWalking Horizon:** current [Service Map & Topology](https://skywalking.apache.org/docs/skywalking-horizon-ui/next/operate/service-map/) and [Infrastructure Map](https://skywalking.apache.org/docs/skywalking-horizon-ui/next/operate/infra-3d-map/) UI-operation documentation; [official UI introduction](https://skywalking.apache.org/blog/2026-06-21-skywalking-horizon-ui-introduction/). These include a moving `next` documentation version, not a pinned release contract. | Selection retains surrounding context; focused service/depth controls bound complexity. Cross-layer counterparts and available tabs depend on backend data. Missing client/server measurements stay explicit. | Selecting a node should reveal its actual source and supported links without replacing the case. Reveal layer and path controls only when applicable. No inferred tiers, invented counterparts, or automatic cause claims. Full 3D is outside scope. |
| **IBM Instana:** [official infrastructure-map documentation](https://www.ibm.com/docs/de/instana-observability?topic=capabilities-infrastructure-map) and IBM's February 2026 [Power11 Redbook, printed pages 160–161, Figures 5-6 to 5-9](https://www.redbooks.ibm.com/redbooks/pdfs/sg248596.pdf#page=176). Read map hierarchy, screenshot captions and application-perspective descriptions; English documentation was inaccessible. | Named zones contain host pillars and software-component blocks: spatial depth represents real containment. Filtered application perspectives reduce the visible scope. | Use plane membership only where captured metadata supports it. Display unclassified or unavailable roles honestly. Missing measurements must not look healthy. Do not turn every error into a populated infrastructure map. |
| **Dynatrace Smartscape:** [current app documentation and UI gallery descriptions](https://docs.dynatrace.com/docs/analyze-explore-automate/smartscape) and [in-context topology documentation](https://docs.dynatrace.com/docs/analyze-explore-automate/smartscape/smartscape-modals/smartscape-view-topology). Reviewed entity views, contextual drilldown and supported relationships; no tenant or live demo session used. | A selected entity can expose related topology inside the current workflow. Focus and context are more useful than showing every entity with equal prominence. | Keep graph, timeline and source inspector visibly connected. Highlight only evidence-backed adjacency/path and identify the active scope. Product language about root-cause or impact analysis is not evidence that WhyScope can prove either. |
| **IcePanel:** [diagramming UI guide](https://docs.icepanel.io/core-features/diagramming), including current Diagram / Belong To navigation and object-detail documentation; [flow model](https://developer.icepanel.io/core-concepts/flows). Read the UI instructions and linked screenshot/GIF descriptions. | Diagram navigation differs from model hierarchy. Reused objects retain identity across views; a contextual panel reveals connections. A focused flow directs attention through a large diagram. | Separate case/history navigation from layer navigation. Reuse the same evidence identity and selection in every projection. Authored architectural flows are not observed traces: WhyScope must never turn a tutorial sequence or selected path into a causal relationship. |
| **Atlassian Spotlight:** current [component examples](https://atlassian.design/components/spotlight/examples), their single/multi-step code, and the older [Spotlight pattern](https://atlassian.design/patterns/spotlight). The examples were read, not clicked in a live browser. | Current Spotlight favors a focused opt-in hint and deliberately avoids a blanket, scroll lock and focus trap; the earlier Onboarding component is deprecated. Short contextual copy, dismissal and explicit progress remain useful. | The user's requested 45% dark overlay is an explicit adaptation, not the current Atlassian default. Keep the real target operable, preserve its colors, provide Back / Next / Skip / Exit / Replay, and advance action steps only after actual application state changes. |

## Synthesis and two coherent directions

These are design inferences from the references, not measured outcomes.

The parallel local Chrome/Playwright audit at 1440px and 390px found a largely
passive two-column homepage and an orientation banner plus summary that pushed
the workspace canvas to approximately y=497px. History was absent; metadata was
12px and raw text 11px. Warm foundations and the original mark remain useful.
The controlled before images are [desktop home](visual-review/experience-before-home-desktop.png),
[mobile home](visual-review/experience-before-home-mobile.png) and
[desktop workspace](visual-review/experience-before-workspace-desktop.png).

| Direction | Entry, workspace and continuity | Tradeoff |
| --- | --- | --- |
| **A — Investigation desk, selected** | A concise homepage explains the product beside a genuinely interactive sample, using the existing case/engine and explicit simulated provenance. A quiet rail contains Home, History and Help; New investigation remains easy to find. A compact case toolbar leads directly to canvas, contextual inspector and synchronized timeline. Account access is secondary. Spotlight teaches those actual regions. | Gives novices purpose and a safe first action while supporting return visits. Requires careful narrow-screen sequencing and progressive disclosure to avoid the earlier overload. |
| **B — Atlas-first workspace** | Home opens directly into the latest case or a rich sample map, with a compact purpose strip. A collapsible history rail, layer explorer and selected-source drawer surround the canvas. The tour guides real graph interactions in place. | Maximizes immediate spatial interaction and returning-user efficiency, but exposes unfamiliar controls before explaining the product and risks repeating the user's initial confusion. Retain direct Advanced entry and this focused canvas treatment inside the workspace. |

Select **A**, retaining the focused Guided check path for evidence-poor cases. This extends the
approved canvas identity and the user's positively received practice tutorial.
The first screen should answer “What is this?”, “What can I do here?” and “Where
do I start?” through one short purpose statement and a genuine sample action.
Do not replace a functioning workspace with a static diagram, decorative metrics,
signup gate or several equally loud entry cards.

The selected structure is:

1. **Home:** clear purpose and a central interactive sample preview, one primary
   investigation action, own-error intake, optional guided practice and recent
   investigations. Sample node/source selection must use real shared case state,
   with simulated fixture provenance visible. Google sign-in stays optional.
2. **Workspace rail:** compact, labeled navigation and history search/filter;
   local persistence and account ownership are described accurately. Reopen,
   export and deletion remain discoverable without occupying the graph toolbar.
3. **Case header:** recognizable heading, concise uncertainty/provenance summary,
   current next action, Guided / Advanced, and a compact secondary-action menu.
4. **Investigation:** graph or real decision path, contextual inspector and shared
   timeline. Display, layer focus and filtering are presentation controls over
   the same DiagnosticCase. On narrow screens, present one readable region at a
   time with explicit selection-to-inspector navigation and a usable list.
5. **Onboarding:** a resumable, optional explanation of these same controls, with
   stored completion/skip preference. It cannot manufacture diagnostic success,
   replace an active case silently, or reopen automatically after completion.

## Visual and interaction direction

Refine the existing original Trace W mark and typographic identity; do not copy
reference-product logos or introduce stock network/robot/magnifier branding.
Warmth belongs to the foundation, not brown text or yellow panels. Proposed
starting tokens are page `#F7F6F3`, canvas `#FBFAF8`, panel `#FFFEFC`, ink `#242932`,
quiet text `#626B74`, accent `#416A8A` and decorative rule `#E7E4DE`. Keep stronger
control strokes and the established semantic error/warning/hypothesis/verified
colors where their measured contrast passes. These proposals are not a contrast
certification; record final tokens and actual rendering in UI_DESIGN_BRIEF.

Use deliberate typography: approximately 30–34px case/home headings, 18–22px
section headings, 14px body/control text and legible 12px metadata. Use monospace
for actual identifiers, source text and times. Consolidate related information
with spacing and tonal grouping; reserve borders for meaningful boundaries.
Restrained 6–8px control rounding and one subtle workspace elevation should
replace repeated rounded cards. Keep hover/focus/selection distinct. Motion
should be short and honor reduced-motion settings; no continuous camera motion.

WCAG requires normal text contrast of at least 4.5:1 and, with defined exceptions,
pointer targets of at least 24 CSS pixels. WhyScope should retain its stronger
44px mobile-target aim and visible keyboard focus. The raw diagram's scaled label
size must be measured after transforms, not inferred from its CSS font declaration.
[Contrast guidance](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
and [target-size guidance](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html).

### Layered-view constraints carried into implementation

The historical T16 full-plane mobile fit rendered labels at **5.843px**, compared
with **8.383px** in 2D; neither is a readable overview pass. Layer focus, readable
initial zoom, expansion/collapse and list access are functional requirements,
not optional polish. Preserve the historical unmeasured human comparison.

Frontend, API, service and infrastructure labels require supporting captured
role/type metadata. A service name alone does not establish an architectural
tier. Unknown membership stays unknown; empty layers do not acquire invented
nodes. Physical depth expresses grouping, never importance, timing or causality.
Show selected evidence and supported connections clearly, preserve existing
filters/source references, and keep every investigation function available in
2D or the accessible list. Tutorial arrows must be visually distinct from
evidence relationships and must not enter the case model.

## Onboarding implementation comparison

Verified with `npm view <package> version dependencies peerDependencies license
--json` on the research date. Both registry results match their official source
manifests. No package was installed; these are current snapshots, not indefinite
version guarantees. The existing web app uses React / React DOM 19.3.1.

| Option | Verified version and fit | Cost / caution |
| --- | --- | --- |
| **Driver.js** | Registry **1.14.0**, MIT, no declared runtime or peer dependencies. [Configuration](https://driverjs.com/docs/configuration) supports overlay opacity, interactive targets, target-event conditions, focus options and missing-target handling. [Official source manifest](https://github.com/nilbuild/driver.js/blob/master/packages/driver/package.json). | Framework-independent integration still needs React lifecycle/state wiring and truthful action completion. Popover HTML options require trusted authored text only. The [changelog](https://driverjs.com/docs/changelog) has an unreleased hidden/inert-target Tab fix; do not assume that fix is in 1.14.0. |
| **React Joyride v3** | Registry **3.2.0**, MIT; React / React DOM peer range 16.8–19. The [manifest](https://github.com/gilbarbara/react-joyride/blob/main/package.json) declares ten runtime dependencies, including Floating UI and shared hooks. [v3 documentation](https://react-joyride.com/docs/new-in-v3) includes controlled tours, async hooks and SVG spotlight geometry. | v3 is a real published version; v2 snippets are not interchangeable. [Migration guidance](https://react-joyride.com/docs/migration) changes exports/events and defaults. Its [default tooltip focus trap](https://react-joyride.com/docs/accessibility) needs careful adaptation for keyboard interaction with real targets; pointer click-through alone is insufficient. |
| **Existing React, bounded custom tour — selected** | Reuse the existing practice/state flow, React DOM, a small explicit step definition and SVG cutout/arrow presentation. No new dependency or generalized tour platform. | Own target measurement, scroll/resize positioning, focus restoration, escaping, reduced motion and missing-target behavior. These need actual browser tests; avoiding a package does not remove that work. |

The selected custom approach is justified by the bounded set of stable product
targets and the existing diagnostic-specific practice/state logic. A third-party
tour would not remove the most important work: detecting genuine engine actions,
preserving the active case and permissions, and handling mobile graph targets.
Keep the implementation local rather than creating a reusable onboarding
framework. Driver.js is the single fallback candidate if a measured positioning
problem cannot be resolved economically; any adoption still requires an explicit
dependency rationale and verification. Do not install both libraries.

Use an approximately `rgba(0,0,0,.45)` overlay with a bright cutout and optionally
a restrained curved SVG arrow. Never alter underlying semantic colors or inject
untrusted capture text into HTML. A real target must remain keyboard- and
pointer-operable; popup placement must not cover it. Missing targets should pause
or offer a safe skip, not fabricate completion. Escape/Exit must restore sensible
focus. Progress and completion persist separately from diagnostic outcome.

## Checkpoint handoff

Research is complete within the access limits above. Implementation must verify
desktop/mobile layouts, actual 2D/2.5D/source/timeline state continuity, readably
scaled labels, overlays and hit targets, keyboard/reduced-motion behavior,
guest/history ownership, real-action tour advancement and replay/skip persistence.
Compare controlled before/after screenshots. Record actual tests and blockers;
neither automated interactions nor this literature review establish human
clarity, task-time improvement or completed live Google authentication.
