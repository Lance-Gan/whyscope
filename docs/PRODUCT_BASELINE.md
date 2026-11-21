# WhyScope — product contract (approved baseline)

## Purpose
An English-first interactive evidence-based Web diagnostics and investigation tool: understand observed failures, narrow plausible causes via user-in-the-loop checks, and verify what was resolved. Working title WhyScope (name/trademark/domain not cleared). Future Chinese name candidate: 寻因.

## Users and surfaces
- Core: Web developers, independent full-stack developers and small teams. Learners and beginners use the **same** core with clearer explanation.
- Open to general Chrome/Web users; don't create a separate PC-repair product.
- Web application is the center; Chrome MV3 side panel and read-only Node/OTel integration are later optional data channels.

## Path
1. Anonymous visitor can inspect interactive simulated case instantly (visible first 10–20 seconds, no signup or upload).
2. Enter an error, paste logs, upload redacted allowed files, or use an authorized connector.
3. Initial triage: what is observed, what is unknown, safe next step. Do **not** overstate root-cause confidence.
4. When further investigation is useful, offer **Guided Diagnosis** (one explained step at a time) or **Advanced Investigation** (free evidence exploration). Advanced can be entered directly; modes share a case and can switch anytime.
5. Per-element `Explain simply` / `Show technical details`. Not three separate compulsory user identity modes.
6. Investigate via safe checks, 2D nodes/relations, timeline, source detail, hypotheses; verify and export report.

## Visual
Modern, concise, fast 2D tool with modest shadows, raised cards, accessible semantic colors, restrained motion. Simple issues need no graph. Under the explicit2026-11-21 T16/T17 upgrade, optional 2.5D layered exploration is approved alongside default2D, with honest comparative validation; no full3D or invented topology. See `EXPERIENCE_UPGRADE.md` for the bounded expansion.

## Authorized local history and identity expansion
The2026-11-21 upgrade adds persistent explicitly retained guest history and optional Google-only account sessions/history on the local server. All diagnostic functionality remains available to guests. Account boundaries, explicit guest migration, ownership, deletion/export and privacy require verification; no cloud synchronization, paid auth service or deployment is implied. The original guest-first diagnostic purpose and evidence invariants remain unchanged.

## Product differentiator to validate
More than AI error translation: evidence provenance + deterministic step branching + explainable relationships + verification record, all continuously usable across modes. Treat differentiation as hypothesis requiring real user tests.

## Focus
Chrome/Web loading, HTTP/API errors, JavaScript/TypeScript, front-end/Node services, logs/Trace when provided. No arbitrary OS repair, vendor support tickets, automatic production code fixes, omniscient diagnostics, or enterprise monitoring replacement.

## Original six professional capabilities retained
Fault intake/grouping; evidence relationships/service graph; timeline/replay of recorded events (not deterministic runtime replay); AI-assisted evidence-backed investigation; code/deployment correlation; repair/test verification. Some are P1/P2, **not** implied already implemented.

## Success conditions
- A user sees and manipulates one truthful, explicitly simulated diagnostic in the first 10–20 seconds.
- Guided/Advanced change workflow presentation, never truth, rights or stored data.
- Real Web evidence flows to traceable graph/timeline and can be used in tests.
- Diagnosis explicitly distinguishes unknown from confirmed; safe fallback without LLM.
- Developers can test an actual JS/API failure; novices can complete a safe browser-error path.
- Repeated use improves at least one measurable troubleshooting outcome compared with a sensible baseline.
