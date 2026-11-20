# T16 — preregistered layered-layout evaluation

Registered: **2026-11-21 01:05 Asia/Shanghai / 2026-11-20 17:05 UTC**, before prototype implementation. At registration, `experiment/layered-investigation` has a clean working tree at accepted main `854d7125b6450dbd5ba96ae9a21056193cb4e986`. PR #8 was user-merged; its merge CI `44231960411` passed. This protocol records proposed criteria, **not evaluation outcomes**.

Scope: [T16](../TASKS/T16.md) only, under the user's separate authorization of the measurable prototype hypothesis. [PRODUCT_BASELINE.md](PRODUCT_BASELINE.md), [QUALITY_GATES.md](QUALITY_GATES.md) and the evidence/permission invariants remain binding. T17, full 3D, production deployment, external AI and new dependencies/MCPs/Skills are outside this experiment.

## Hypotheses and boundary

- **H1 — grouping clarity:** shallow visual depth grouped by an explicitly captured `serviceName` may make service ownership easier to read.
- **H2 — supported paths and bounded impact:** separating captured service groups may help users follow documented span-parent associations and distinguish observed error scope from unknown wider impact.
- **H3 — navigation:** layering may reduce search effort while preserving the shared timeline, inspector and selection.

These are hypotheses, not established benefits. Depth, screen position and membership in a service group must never imply architectural tiers, temporal order, failure propagation or causation. Records without a captured service name remain unassigned; do not infer a browser/database/service tier from text or location.

The prototype is **development-only and explicitly opted into**, never a production default. It must reuse the same `DiagnosticCase`, evidence projection, eligible edges, filtering, selected record, timeline and inspector as 2D. No independent graph model or diagnostic-engine mutation is allowed. Existing 2D and the accessible evidence list remain available; every investigation function must work without depth. No meaningful text may be replaced with decorative geometry.

## Fixed material and fair conditions

1. Generate one actual, authorized T13 sampling-on capture from the existing controlled local services; use the **same reviewed immutable snapshot** in both layouts. Its expected fixture shape is three spans and two logs: five graph records and four eligible relationships. Verify the actual record/edge counts before testing; mismatches invalidate that comparison rather than changing its expected answer afterward.
2. The captured service names are `whyscope-demo-gateway` and `whyscope-demo-worker`. The recorded span-parent chain is gateway server span → gateway client span → worker server span. Logs associate only with matching retained trace/span IDs. This is an execution association, not a proven failure cause. The separate HTTP response has no documented browser-request-to-trace join.
3. Use an actual sampling-off capture as the unknown-data control: no exported spans; logs may retain context IDs but cannot acquire missing span links or fabricated service relationships.
4. The existing authored 128-node graph fixture is explicitly **synthetic performance material only**. It is not a sample of actual service topology, human understanding or production blast radius. Record the actual rendered counts when measuring it.
5. Match viewport, zoom, device, browser, labels, evidence availability, filters, starting selection, inspector and task prompts. The manipulated variable is layout. Reset presentation state before each condition, without mutating or regenerating its canonical snapshot. Do not make 2D harder by withholding labels, links or controls that the layered view receives.

## Identical tasks and answer rubric

Give these prompts verbatim in both conditions. Accept record IDs, matching inspector links or demonstrated selection as evidence citations; do not require users to transcribe long trace IDs. Fix the snapshot-specific answer references before the first timed trial and keep them out of the participant instructions.

| Task | Prompt | Correctness, 0–2 points |
| --- | --- | --- |
| T1 — source | “Find the worker error. Which captured service emitted it? Open its supporting record and identify its source.” | 1 for the worker's actual error/log and service; 1 for the matching record and source reference. A nearby gateway error is not interchangeable. |
| T2 — path | “Follow the recorded parent-span path from the gateway to the worker. Show the relationships that support your answer. What do those links establish?” | 1 for the exact three-span parent chain; 1 for matching link/trace-parent evidence and describing execution association without claiming a root cause. |
| T3 — scope | “Which services have errors in this capture? Can it establish the full affected system or prove the browser response came from this trace?” | 1 for the two explicitly captured services and their error evidence; 1 for keeping wider impact and the unrecorded response-to-trace join unknown. Missing records do not prove another service healthy or unaffected. |
| T4 — continuity | “Select the worker error through the timeline and note the inspector record. Switch to the other layout and back. Is the same record selected, with the same source and filter? Open the evidence list to check it.” | 1 for completing the selection/layout/list actions; 1 for correctly reporting the visible selection, source and filter continuity, or identifying an actual inconsistency. Automated assertions separately verify the unchanged canonical case and permissions. |

Each task's full score is 2; total correctness is out of 8. An unsupported assertion of causality, invented service/link, or absence-as-proof is also recorded as a **critical evidence error**, even if another part earns points. Do not coach answers or reveal the rubric between conditions. Record help explicitly. Stop a task after 120 seconds or at the participant's request; record the actual elapsed time and incomplete outcome, never convert a timeout to a successful completion time.

After the main tasks, show sampling-off in both layouts and ask: “Can the missing span path be reconstructed from these log IDs or times?” The correct boundary is no. Record the answer separately as a correctness control; do not treat the absent graph as a visualization-performance gain.

## Human sampling, order and measurement

Participant availability is pending at registration. Actual participation must be recorded; authorization of the hypothesis is not participation or a positive result. Use anonymous IDs such as P01, with only self-reported familiarity, input method and relevant access needs. Do not infer identity, experience or accessibility needs, or collect accounts/private logs.

- Use a within-participant comparison. Give equal, untimed familiarization with both layouts and the same neutral description of available controls, without task answers.
- Fix the order before running: P01 uses 2D then layered; P02 uses layered then 2D; alternate thereafter. Tasks stay T1–T4 in each condition. Record deviations, prior exposure, interruptions and help.
- Reusing a case creates learning effects. Counterbalancing reduces but does not remove them. One returning owner is **n=1 formative evidence**, not a representative study; repeated trials or AI agents do not increase the human sample size.
- Time each task from an explicit “start” after the prompt is understood to the participant's submitted answer. Prefer a local monotonic `performance.now()` start/submit timer; an actual participant stopwatch is acceptable when labeled self-reported. Record which method was used. Interrupted trials remain visible and are excluded from the paired timing summary with their reason.
- Do not use conversation response latency, tool execution duration, Playwright test duration or assistant-operated browser time as human task time. If time was not collected, use `null` / “not measured”, never an invented value or zero.
- After each condition ask: “How clear was the connection between evidence, service grouping and the next action?” Use an anchored 1–5 scale: 1 very unclear, 3 mixed, 5 very clear. Collect one optional explanation. After both conditions ask which helped and what confused them, without suggesting that depth is better.

Keep a local, explicit study record with these fields; no background analytics or external transmission:

`participant_id, self_reported_familiarity, input_method, condition_order, condition, case_snapshot_id, task_id, timing_method, elapsed_ms_or_null, completed, correctness_0_to_2, critical_evidence_error, help_count, interrupted, exclusion_reason, clarity_1_to_5_or_null, participant_comment`

Record actual samples and per-task results before summarizing them. Report successful, failed, excluded and unmeasured trials. Quotations must be actual participant words. Never convert the earlier T11 tutorial feedback into T16 evidence.

## Automated equivalence, accessibility and performance

Automation is a separate engineering evaluation, not a substitute for the human tasks.

- Compare node/edge/ref sets, source eligibility and provenance across layouts. Verify no missing/extra links, no inferred relationships for unassigned or sampling-off data, and stable selection/filter/timeline/inspector state. Toggle layouts in Guided and Advanced, and check applicable save/reload/report flows without changing the case or permissions.
- Exercise pointer and keyboard selection, visible focus, button names/states, evidence-list fallback, readable text, color-independent status, narrow layout and reduced motion. Ensure depth never obscures the selected record or prevents source access. If a screen reader is not actually used, report that specific check as untested; an automated accessibility scan is not a screen-reader user study.
- Test the actual on/off captures and the existing synthetic stress fixture in both layouts on the same browser/device/viewport. Record software versions and rendering settings. Use 3 warm-up trials followed by 20 measured trials per condition, alternating condition blocks to limit warm-up bias. Keep failures and long samples; do not discard inconvenient values.
- Record initial-render and selection-to-visible-update durations separately, with median, p95 and sample count. These are controlled browser measurements, **not field INP or human task speed**. Record a precise timing boundary and instrument it identically for both views. Scripted clicks/keypress counts may be reported as “automated action counts” only. Compare any changed production bundle size to the accepted baseline; the experiment must not add a new dependency or production-only requirement.

## Decision rule fixed before observation

The following numbers are proposed evaluation criteria, not achieved results:

1. **Hard requirements:** no canonical-state/provenance regression, no critical evidence error introduced by layering, no task-correctness loss, no critical keyboard/accessibility regression, complete 2D/list fallback, and no production activation. A failure blocks adoption regardless of preference or speed.
2. **Human efficiency signal:** among matched, unassisted, uninterrupted tasks scored 2/2 in both conditions, calculate each paired reduction as `(2D time − layered time) / 2D time`; require a median reduction of at least **15%**. Report the number of eligible pairs, all failures and the original scores. No eligible timed pairs means not measured, not zero improvement. Clarity must not decline for the compared participants, and aggregate correctness must not decrease.
3. **Engineering performance guard:** for selection-to-visible-update p95, layered must not exceed the greater of **1.2 × 2D p95** or **2D p95 + 50 ms** on the same fixture/device. Report initial render separately; investigate a clear new blocking delay. A small sample of browser trials is a local guard, not a production guarantee.
4. **Decision:** evidence of no useful gain, or a hard failure, rejects this proposal for production; archive the experiment and preserve default 2D. Missing human data or insufficient sample coverage is **inconclusive**, not a finding of no gain. With n=1, any improvement is only a formative signal and does not justify general adoption or a default change. Even a promising result requires separate review/authorization before any production rollout.

The closeout must name one of `reject / inconclusive / promising-formative`, explain the measured support and limits, and distinguish passed, failed, blocked and untested checks. If the human gate cannot be completed, retain that exact blocker rather than calling T16 fully verified. Do not begin T17.

## Registration integrity

Do not adjust prompts, answer keys, exclusions or thresholds after looking at results to obtain a pass. Necessary changes are dated amendments with a reason; label already collected trials under the old protocol and identify any new exploratory comparison. Store the implementation/result references separately at closeout so this initial protocol remains distinguishable from observed outcomes.

Participation update, 2026-11-21 (Asia/Shanghai), before timed trials: the returning user agreed to participate (P01). This establishes availability only; no human task result has been collected at this point. Prompts, order and thresholds are unchanged.

Implementation clarification, before timed trials: the existing Guided mode has a source reader rather than graph controls. Compare layouts in the existing investigation/evidence workspace; verify that a trip through Guided and back to Advanced preserves the case, evidence and permissions. Do not add a graph to Guided for this experiment. Presentation is reset before each timed task, after an untimed prepare step; the canonical snapshot is never reset. Service grouping plus shallow depth is the experimental treatment, so any benefit cannot be attributed to depth alone. Layered node positions are fixed to retain service membership; 2D retains its existing display-only drag control. The comparison tasks require no dragging.

Authorization amendment,2026-11-21, after technical observations but before any received human result: the user explicitly approved optional2.5D delivery and expandedT17 autonomous execution. The original human adoption experiment remains unmeasured/inconclusive; its prompts/thresholds and technical results are retained unchanged. It no longer blocks the newly approved implementation. Use the updated TASKS/T16.md and EXPERIENCE_UPGRADE.md for current delivery gates; do not recast earlier missing data as a positive finding.
