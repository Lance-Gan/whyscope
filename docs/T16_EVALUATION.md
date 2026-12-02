# T16 — production optional layered workspace verification

The December 2026 reconstruction has its own geometry, real-capture, accessibility and performance results. The November measurements below describe the earlier renderer. [Current architecture and verification](LAYERED_TOPOLOGY.md)

Updated2026-11-21. The expanded T16/T17 authorization approves delivering an optional view; it supersedes the original adopt/reject-only gate. Default2D and the same diagnostic engine remain. Human task timing/correctness/clarity are **unmeasured**. The checkpoint2 and earlier experiment results below are retained as historical evidence, not reused as fresh final-build measurements.

## Final batch evaluation — verified against the refined workspace

Frozen product `e08dc101ee61c9fcf0292cac4ac955edbb920638`,2026-11-21:
`npx playwright test --config playwright.t16.config.ts` **9/9 PASS (1.1m)**,
one worker, zero retries. Five checks cover real local sampled/unsampled telemetry,
exact source/reference and shared-state parity, keyboard/reduced-motion/mobile,
chunk failure recovery and the four performance materials. Four separate checks
exercise study-recorder instrumentation only; **no human trial is included**.

Both layouts now start at approximately **13.5px** minimum node-title size on a
390px viewport; each needs **0** additional zoom actions to reach12px. Inspector
body text is13px and raw source text12px. Default readable framing is distinct
from explicit fit-all overview, which can make text smaller. Pan, source/list
fallback and readable recovery remain necessary for diagrams exceeding the
viewport. The older checkpoint2 mobile typography advantage no longer applies.

| Material | Graph nodes/links | Mount p95 ms 2D / layered | Selection p95 ms 2D / layered | Guard |
| --- | --- | --- | --- | --- |
| Actual local sampling-on | 6/4 | 67.3 /58.8 | 51.6 /51.6 | PASS |
| Actual sampling-off, same fallback | 0/0 | 45.1 /49.3 | 51.0 /50.1 | PASS; no visualization gain |
| Authored four-layer fixture | 8/5 | 66.1 /58.2 | 51.9 /51.2 | PASS |
| Synthetic stress fixture | 128/127 | 140.2 /136.9 | 95.7 /81.5 | PASS |

The original guard remains layered selectionp95≤max(2Dp95×1.2,2Dp95+50ms).
Three warm-up and20measured paired trials per layout/material use the same
immutable case and alternating order. DOM matching plus two animation frames is
a local engineering proxy, not actual screen-paint measurement, field INP or
human task speed. Full successful samples and environment details are retained
in [final measurements](visual-review/t17-final-t16-measurements.json), without
raw captures. Private traces/screenshots remain in `.cache/checkpoint6-t16-artifacts`.

**Final recommendation:** retain bounded optional2.5D for supplied-layer grouping,
layer filtering/collapse and source-backed path navigation; keep2D default and
all investigative functions available through2D/list. Equivalent tasks preserve
all evidence, proofs, disconnected records and uncertainty. There is no measured
human comprehension/efficiency advantage or uniquely better mobile readability.
The authorized optional integration is justified by its verified additional
organization controls and acceptable engineering cost, not a causal or human
benefit claim. Do not infer missing architecture or expand into full3D.

Overall frozen-source compatibility also passes408core/API tests,154ordinary
browser checks and18existing checks repeated against the production build.
See [final acceptance](EXPERIENCE_ACCEPTANCE.md) for security, screenshots and
explicitly deferred live Google/human measurements.

## Implemented scope and boundaries

- Both renderers now display every canonical record when the case has sourced relationships, including disconnected records. Actual sampling-on:6nodes/4links; authored four-layer example:8nodes/5links. The earlier endpoint-only5node experiment is a different presentation and its numbers are not directly substituted.
- Four layers use strict optional supplied component declarations, with named sources and inherited provenance. Missing roles stay Unassigned; inconsistent/incomplete declarations stay Mixed. Actual T13 telemetry has no role declarations. No layer is inferred from a service name.
- The cross-layer example is explicitly authored/simulated, with authored times/trace context. Browser HTTP and queue records stay disconnected. It is not real runtime telemetry or evidence of a repaired system. Existing three captured examples are preserved.
- 2D/2.5D/list share canonical selection, time/source/layer filtering, inspector and timeline. Guided keeps its simpler source reader; returning to Advanced restores presentation state. Collapse affects canvas only and selected hidden layers expand; source/list/timeline remain available.
- Recorded error paths use explicit trace links and structured error status. Related scope uses bounded explicit/computed associations, excluding time/suggested links by default. Scope/bounds/unknowns are disclosed. Neither geometry nor traversal claims causality, propagation or a complete blast radius.
- Safe report projections retain declared component metadata after redaction, excluding raw captures. View interactions do not change case evidence, permissions or check history. The checkpoint2 visualization work added no dependency/MCP/Skill; the separately justified checkpoint3 authentication dependency is documented in ACCOUNTS_HISTORY.md.

## Historical checkpoint2 equivalent-task and browser evidence

At checkpoint2 (`02556f385badfaeeb8d4b2e0955d654b8e8fccae`), the production focused suite initially passed **7/7 (15.3s)**; the added isolated-layer regression was included in that checkpoint's final **117/117 full browser PASS (1.0m)**. Tasks in both layouts inspected exact records/source bytes, traversed the same link proofs, filtered the same event-time/source/layer subset, preserved selection across modes, followed recorded error ancestry (3records/2links), explored related scope (6records/5links), and retained disconnected unknowns. These were automated correctness/interoperation tasks, not participant comprehension or task-time measurements.

Actual local OTel sampling-on/off integrations passed: sampling-off yielded0spans/2logs and no inferred trace graph. Save/reload/report/delete preserved component declarations, original bytes, provenance and relations. A deliberately aborted layered chunk recovered through the evidence list and2D. Keyboard selection, visible focus, reduced motion, true390px and no page overflow passed.

Chrome DevTools actual1440×1000 and390×844 review completed; checkpoint2 production screenshots were separately captured and visually reviewed:

- `visual-review/t16-production-2d-desktop.png`
- `visual-review/t16-production-layered-desktop.png`
- `visual-review/t16-production-layer-focus.png`
- `visual-review/t16-production-layered-mobile.png`

At checkpoint2, the mobile default layered label measured13.5px versus2D overview8.383px. Layered readable framing used0additionalZoom-in actions;2D needed2 to reach12.07px in the controlled actual-telemetry case. These are historical results from before the checkpoint5 readability changes, not a current comparison. ExplicitOverview traded detail for orientation;pan/layer focus/source list remained necessary for larger diagrams. This did not establish that all layers were simultaneously readable on a narrow screen. The2D overview and dense workspace typography were then recorded for T17 refinement.

## Historical checkpoint2 engineering performance

Same immutable case and timing boundary in both conditions;3warm-up and20measured paired trials per condition, alternating order. Headless Chromium on the local machine;performance.now from programmatic action to matching DOM plus2animationframes. These are warm-mount/selection proxies, not field INP, screen-paint instrumentation or human speed.

| Material | Graph nodes/links | Mount p95 ms 2D / layered | Selection p95 ms 2D / layered | Guard |
| --- | --- | --- | --- | --- |
| Actual local sampling-on | 6/4 | 58.0 /59.8 | 52.9 /51.0 | PASS |
| Actual sampling-off, same list fallback | 0/0 | 40.1 /40.1 | 51.7 /51.6 | PASS; no visualization gain |
| Authored four-layer fixture | 8/5 | 57.4 /57.6 | 51.7 /51.7 | PASS |
| Synthetic stress fixture | 128/127 | 141.4 /135.1 | 116.0 /83.1 | PASS |

Guard: layered selectionp95≤max(2Dp95×1.2,2Dp95+50ms). All successful samples retained; no human participant trial included. Reviewable checkpoint2 measurements with all successful samples and no raw captures are in `visual-review/t16-production-measurements.json`. That checkpoint's final private benchmark artifacts are in `.cache/t16-production-evaluation-optimized`; earlier failed and exploratory runs are separately retained. Results describe that local run, not the final batch build or a guarantee across devices.

## Historical checkpoint2 commands, failures and outcome

- `npm run check`: **PASS**,340/340core/API tests, typecheck/lint and web/extension builds. Final accessible-name/selected-example corrections rechecked with typecheck/lint/build.
- Focused production suite initially6/7: exact label matching exposed select accessible names that included option text; explicit names fixed and7/7rerun passed.
- Dedicated evaluation initially7/8, including all4performance guards and3explicitly automated study-instrument tests. Mobile drag started on the new toolbar; the test now locates a verified blank pane point. Focused mobile rerun **1/1PASS(4.0s)** with actual mouse drag and transform assertion; product unchanged. A later frozen-source full run is separately recorded below.
- A subsequent synthetic128 guard failed: layered selectionp95=133.3ms versus2D67.8ms, limit117.8ms. Fixed repeated description/SVG/node/edge reconstruction on unchanged records: stable base data and unchanged object identity are reused, while all128canonical nodes remain present. No threshold was relaxed. Final full dedicated run **8/8PASS(1.1m)**, including all4performance guards, source parity, keyboard/mobile and recorder instrumentation. Failed raw data remains in `.cache/t16-production-evaluation-preoptimization`.
- Full ordinary suite initially115/116: the added exploration row pushed the default sample timeline below the first viewport. Moved the closed disclosure into the existing toolbar; focused layout+layer suite18/18PASS. Review also corrected isolated-layer rendering, hidden-link wording and hop-depth wording, with a new regression. Final frozen-source full browser regression: **117/117 PASS (1.0m)**, zero retries.
- Build retains existing nonblocking ReactFlow directive and main-chunk warnings. Production optional chunk10.32kB/gzip3.97kB plusCSS4.53kB/gzip1.38kB; main535.81kB/gzip156.61kB. No recorder is shipped in production; no study is presented as real analysis.

**Checkpoint2 recommendation:** ship optional declared-layer exploration alongside default2D/list, with explicit unknowns and readable focus. The verified capabilities were functional layer organization/filtering and immediately readable layered mobile labels at that checkpoint. The latter is not evidence of a continuing advantage over the subsequently improved2D view. Broader comprehension/efficiency advantage remained unmeasured. Density, navigation and onboarding were carried into T17; no full3D or independent investigation engine was warranted.

---

# T16 — layered investigation evaluation

Historical experiment status: **technically verified; human comparison unmeasured/inconclusive**. The subsequent2026-11-21 user authorization explicitly approves optional2.5D implementation and expandedT17; see EXPERIENCE_UPGRADE.md. It supersedes this experiment’s adoption-only gate, not the recorded outcomes. No human result is invented. This historical report does not certify the expandedT16 delivery.

## Accepted baseline and scope

Phase C PR [#8](https://github.com/Lance-Gan/whyscope/pull/8) was merged on2026-11-18; finalT15 head23eb9a1 is contained in acceptedmain854d7125b6450dbd5ba96ae9a21056193cb4e986. The merge [CI44231960411](https://github.com/Lance-Gan/whyscope/actions/runs/44231960411) passed. The earlier experiment was isolated on `experiment/layered-investigation`; the authorized batch uses `feat/investigation-experience`.

The user separately authorized T16 and endorsed evaluating service grouping, supported paths/bounded impact, and navigation. The [protocol](T16_EVALUATION_PROTOCOL.md) was registered before implementation and observations. T17 had not started at this earlier experimental stage.

## Prototype and production boundary

The opt-in development flag is `VITE_WHY_SCOPE_T16=1`; `import.meta.env.DEV` is also required. The existing evidence workspace lazy-loads the renderer and local participant panel. Production does not load either experimental module, even when built with the flag set. Default 2D and the evidence list retain all diagnostic functions.

The renderer reuses `buildEvidenceView`, canonical node/edge IDs, relationship kinds, supporting records, shared selection, timeline, inspector and filters. Only eligible edge endpoints are drawn, exactly as in 2D. Shallow planes group explicitly captured `telemetry.serviceName`; absent/mixed attribution is explicit. Alphabetical placement/depth is not an architectural tier, time, causality or failure propagation. Node positions are fixed in the experiment to retain grouping; pan, zoom, keyboard selection, source inspection and 2D/list fallback remain available. Guided retains its established source reader; returning to Advanced preserves the case and permissions.

No new dependencies, MCPs, Skills, AI provider, production collection or deployment. This is not a separate investigation engine.

## Material and human measurement

Use one actual reviewed sampling-on capture from the controlled T13 local services:3spans,2logs,5drawn endpoints,4sourced relationships (plus the separate HTTP observation outside the graph). Both layouts use that same immutable case. The local panel freezes its SHA256 and structured evidence/reference manifest before the first trial, rejects later snapshot changes, and resets presentation before each task. The actual sampling-off control has0spans/2logs and no invented links. The128-node authored fixture is synthetic performance material only.

P01 has agreed to participate. Actual familiarity, input method, task times, answers, correctness, clarity and preference are **pending**. The prior T11 tutorial feedback is not T16 evidence.

The participant starts/submits each task explicitly; `performance.now()` measures elapsed time. A120-second timeout is incomplete, and interruptions, assistance, cross-condition use and reload recovery remain visible. No chat latency, automated run duration or agent interaction counts as human performance. Instrumentation deviation: the panel records assisted yes/no, not the protocol field help_count; report the count as unmeasured and exclude assisted trials rather than inventing an exact count. Answers/metadata stay in separate tab-local storage and are redacted before persistence/export. Only the participant's explicit Copy action exports them; no analytics endpoint exists. The diagnostic case, reports and permissions never include study records.

Dedicated instrumentation tests use obvious placeholder answers and disposable contexts. Their accelerated clocks and automated submissions are **not human trials**, regardless of the panel's assigned P01 slot.

## Observed engineering checks

- `npm run test:unit`:326/326 PASS with normal permission elevation for controlled loopback listeners. An earlier sandboxed attempt failed `listen EPERM`; those environment-denied integrations are not reported as product failures or passes.
- `npm run typecheck`, `npm run lint`, `npm run build`:PASS. Existing ReactFlow directive and main-chunk size notices remain nonblocking.
- `npx playwright test --config playwright.t16.config.ts`: **8/8 PASS (53.1s)**, one worker, zero retries. Five actual integration/accessibility/performance checks plus three explicitly automated recorder checks. `npm run test:e2e`: **109/109 PASS (54.3s)**, two workers, zero retries; ordinary default UI and all Phase C integrations preserved. The dev-server SIGTERM exit143 during runner cleanup does not change the successful suite exit0.
- Chrome DevTools inspected an actual reviewed capture at1440×1000. Initial plane-header clipping prompted a bounded framing/layout fix. Final desktop review passed at1440×1000, with rendered node labels12.439px and full plane headers. A screenshot/read request temporarily encountered automatic approval-service HTTP403 (review infrastructure failure, not an unsafe-action ruling); retry of the same approved checks succeeded. MCP screenshot-to-file also rejected the local path under its own configured workspace roots; inline screenshot viewing succeeded earlier. Do not infer saved screenshots from the rejected writes.
- Initial actual390px comparison measured2D overview labels8.38px and layered7.58px before framing refinement. Final full-plane fit measures8.383px versus5.843px: layered overview readability is worse on narrow screens. Two versus four automated Zoom in actions reach12.072px/12.115px; these are automated control counts, not human efficiency. Keyboard/focus, pan, reduced motion, source inspector and list fallback pass. MCP emulation independently verified actual390px/scrollWidth390 and four zoom clicks reaching12.115px. Inspector12px/raw11px follow the existing design. No mobile adoption benefit is claimed.
- First dedicated run was exploratory:3PASS/2FAIL. One failure exposed overview text size; the synthetic benchmark could not find its starting list. HMR was initially suspected, but the failure reproduced with frozen source; that attribution was not established. The confirmed harness defect was a fragment-only navigation after writing sessionStorage: the current sampling-off case remained in memory. Explicit reload plus canonical128-node/127-edge readiness fixed it. The recorder tests also needed click+next-state assertion for a checkbox that intentionally unmounts after confirmation. The final frozen-source run passed; failed runs are not performance evidence.

### Controlled mobile overview comparison

These screenshots contain only the deliberate local experiment's graph labels, not personal logs or production captures. The viewport is390px. They show the remaining small-text limitation before zoom; do not describe either as a mobile readability pass.

| Existing 2D overview | Layered experiment overview |
| --- | --- |
| ![2D overview at390px](visual-review/t16-2d-mobile-overview.png) | ![Layered overview at390px](visual-review/t16-layered-mobile-overview.png) |

## Controlled browser performance

Chromium 159.0.8154.6, Node 26.8.1, Darwin 25.6.0 / Apple M4, 1440×1000, device scale1, headless, no throttling, one worker. Each condition has3warm-up and20measured trials; paired order alternates. All samples from the successful frozen-source run are retained in the local artifact. Bounds are identical: browser `performance.now()` around a display-button dispatch until matching graph/fallback DOM plus two animation frames, and a timeline selection until inspector/timeline/selected node update plus two frames. Warm layout mount is not cold page load; two RAFs are a render-opportunity proxy and create frame quantization, not actual paint instrumentation, field INP or human task time.

| Material | Render median/p95: 2D | Render median/p95: layered | Selection median/p95: 2D | Selection median/p95: layered |
| --- | ---: | ---: | ---: | ---: |
| Actual sampling on,5nodes/4edges | 58.0 /59.1ms | 58.1 /58.7ms | 49.9 /50.3ms | 49.9 /50.7ms |
| Actual sampling off, list fallback | 41.5 /42.1ms | 41.8 /42.4ms | 49.9 /50.7ms | 50.0 /50.6ms |
| Authored synthetic128nodes/127edges | 84.7 /116.8ms | 69.5 /70.3ms | 49.8 /66.3ms | 49.8 /50.3ms |

All three selection-p95 guards pass. Sampling-off is the same fallback, not a visualization gain. The synthetic case has no actual service topology; faster local mounting is not evidence of better human understanding. Raw samples and controlled screenshots are retained privately in `.cache/t16-final-evaluation`; no real user capture or raw log body is added to Git.

## Bundle and security checks

Before/after production builds were run separately, including the experimental flag on the latter. Each contains the same five JS/CSS assets by role; no LayeredCanvas/StudyPanel chunk, study UI text, plane CSS or study-storage marker is present. Main JS is529606bytes in both; EvidenceCanvas187996bytes in both; EvidenceWorkspace13469→13492bytes (+23bytes of inert gates/JSX). Main/page CSS is unchanged. Gzip is compressor-dependent; Vite reports main154.44kB for both. No runtime 2.5D implementation or participant recorder is delivered in production.

The participant panel is local instrumentation, not tamper-proof research software. Storage is untrusted and bounded/validated; text is redacted and rendered as React text. Local users can alter browser storage; human provenance and scoring still require explicit review. Redaction remains best effort. No raw captured log bodies belong in the study export or Git diff.

Read-only final scope/privacy review found no new significant blocker. Under the earlier experiment's authorization, human measurement remained the adoption gate; passing technical checks did not close it. The subsequent explicit implementation authorization superseded that gate without supplying any missing human result.

## Limits and decision

Historical decision: **pending human comparison and final engineering checks**. No production activation was recommended at that stage. This records the earlier decision, not the later approved optional-view delivery decision.

This was a two-service controlled capture, not a real production architecture or blast-radius study. Grouping plus depth was confounded; even a benefit could not isolate the value of depth from ordinary flat grouping. P01 was one returning user, with2D-first learning/order effects; n=1 could support only a formative signal. Screen-reader-user testing and broad novice/production performance claims remain untested. At that stage, any bounded future integration needed separate review/authorization; the subsequent batch request supplied implementation authorization, not human research evidence.

Historical next action was to finish the preregistered T16 comparison, score actual participant records and record `reject / inconclusive / promising-formative`, then stop before T17. That stopping rule was superseded by the expanded batch authorization; actual participant outcomes remain unmeasured. Current delivery status and next action are in STATUS.md.
