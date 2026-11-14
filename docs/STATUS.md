# WhyScope — rolling state

Updated: 2026-11-14 (Asia/Shanghai)
Current batch: Phase A — authorized T01 → T02 → T03 → T04 only
Current checkpoint: T01 — acceptance PASS; commit/push checkpoint pending
Last completed baseline: T00, PR #1 MERGED; PRE00 preserved
Branch: codex/phase-A-diagnostic-core
Base: 8fb112abd3051c6af9357440799a45774e3b84bd
Approved remote: https://github.com/Lance-Gan/whyscope.git — PRIVATE (verified)
Authenticated account: Lance-Gan, personal account via existing gh keyring
T02–T04: NOT STARTED; T05 not authorized

## T01 changes

- Strict version 1 schemas/types for all nine domain entities, same-case/owner typed references, explicit UTC timestamps, source/redaction metadata and bounded JSON round trips.
- Transitive simulated/model/inferred provenance checks, source/evidence-backed trace relations, immutable canonical facts, one-way source revocation and display-only mode changes.
- Append-only answer/undo history and scoped verification validation; model/hypothetical/inferred answers cannot constitute verified checks.
- Deterministic synthetic fixture factories and model contract in docs/DIAGNOSTIC_MODEL.md. Exact zod@4.6.7 runtime dependency supplies unknown-input validation.
- Bounded batch exception recorded in workflow docs and docs/PHASE_A.md; no other product scope added.

## Observed checks

- PR #1 merge and fast-forward verified. Baseline npm run check PASS (4 tests); main CI run 43560032247 SUCCESS at the merge commit.
- Final npm run check PASS: strict typecheck, lint, 31/31 unit tests (27 added plus 4 existing), Vite build.
- Independent Node boundary suite PASS (5/5); adversarial review found and verified fixes for model guesses becoming verified, source revocation, and historical collection time imports.
- npm install audit: 118 packages, 0 vulnerabilities; npm ls zod/minimatch confirms exact Zod and prior safe minimatch override retained.
- Marked the pure core package side-effect-free after measuring unnecessary sample bundling: production JS reduced from 97.52 kB to 1.35 kB, preserving the existing T00 sample behavior.
- git diff --check and staged diff check PASS; 14 scoped files reviewed, credential-pattern/excluded-path scan PASS. Remote checkpoint verification follows this commit.

## Limitations

- This is a validated core contract, not a diagnostic engine, auth boundary, text sanitizer, UI workflow or persistence. redacted metadata alone does not prove sanitization.
- No live system evidence was collected and no real fault/verification was claimed; test cases are authored specimens. E2E script remains an explicit zero-test placeholder.
- UI flow unchanged; no new browser smoke required. Existing PRE00/MCP limitations remain unchanged in TOOL_SETUP_STATUS.md.
- Git may need per-command HTTP/1.1; no global Git settings, MCPs, Skills or production systems changed.

## Next action

- Review/stage/commit/push and verify the T01 checkpoint, then continue T02 under the bounded Phase A authorization.
