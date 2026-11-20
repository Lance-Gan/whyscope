# T16 — layered investigation evaluation

Historical experiment status: **technically verified; human comparison unmeasured/inconclusive**. The subsequent2026-11-21 user authorization explicitly approves optional2.5D implementation and expandedT17; see EXPERIENCE_UPGRADE.md. It supersedes this experiment’s adoption-only gate, not the recorded outcomes. No human result is invented. This historical report does not certify the expandedT16 delivery.

## Accepted baseline and scope

Phase C PR [#8](https://github.com/Lance-Gan/whyscope/pull/8) was merged on2026-11-18; finalT15 head23eb9a1 is contained in acceptedmain854d7125b6450dbd5ba96ae9a21056193cb4e986. The merge [CI44231960411](https://github.com/Lance-Gan/whyscope/actions/runs/44231960411) passed. Work is isolated on `experiment/layered-investigation`.

The user separately authorized T16 and endorsed evaluating service grouping, supported paths/bounded impact, and navigation. The [protocol](T16_EVALUATION_PROTOCOL.md) was registered before implementation and observations. T17 is not started.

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

Read-only final scope/privacy review found no new significant blocker. Human measurement remains the acceptance gate; passing technical checks does not close it.

## Limits and decision

Decision: **pending human comparison and final engineering checks**. No production activation is recommended at this stage.

This is a two-service controlled capture, not a real production architecture or blast-radius study. Grouping plus depth is confounded; even a benefit cannot isolate the value of depth from ordinary flat grouping. P01 is one returning user, with2D-first learning/order effects; n=1 can support only a formative signal. Screen-reader-user testing and broad novice/production performance claims are untested. Any bounded future integration needs separate review/authorization.

Next action: finish the preregistered T16 comparison, score actual participant records and record `reject / inconclusive / promising-formative`; stop before T17.
