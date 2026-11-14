# WhyScope — rolling state

Updated: 2026-11-14 (Asia/Shanghai)
Current batch: Phase A — authorized T01 → T02 → T03 → T04 only
Current checkpoint: T03 — acceptance PASS; commit/push checkpoint pending
Branch: codex/phase-A-diagnostic-core / origin/codex/phase-A-diagnostic-core
Approved remote: https://github.com/Lance-Gan/whyscope.git — PRIVATE
Verified pushed checkpoints: T01 0fe4fa6574f5ef0f9ca4788cfb44a13fcca72120; T02 d7ccea8d71fe268c691e0f45c305964dafa26355
T04: NOT STARTED; T05 not authorized; PRE00/T00 preserved

## T03 changes

- Deterministic connection-error and HTTP500 plans: manual read-only symptom check, then request/environment context check; explicit rationale, preconditions and yes/no/unknown branches.
- Scoped hypothesis status/support/refutation derives from active answers. Two yes answers verify only the user-reported captured symptom/context; root cause remains unknown, no repair or live check claimed.
- Append-only answer/undo events preserve historical verification; undo invalidates downstream active answers, enables revisit, and removes stale current verification/hypothesis support.
- Replay validates every history prefix, complete safe templates, named manual sources and exact scoped verification; arbitrary imported instructions or illegal branches cannot become executable checks.
- Mode changes and serialize/reload preserve progress. Single plan per case; T01 schema unchanged. docs/DIAGNOSTIC_ENGINE.md records API and scope.
- Fixed a T02 redaction regression uncovered by engine replay: preserve quoted secret-value delimiters so structured notes remain stable on subsequent validation.

## Observed checks

- Final npm run check PASS: typecheck, lint, 117/117 unit/integration tests, Vite build.
- Both paths cover every yes/no/unknown combination, repeat/undo/backtrack, old invalid branches hidden behind undo, template/provenance/verification tampering, source revocation and explicit IDs/times.
- Cross-module tests cover recognition → plan → answers → mode switch → JSON reload → undo/revisit with both observed-label schema specimens and simulated fixtures; structured secret-bearing notes redact and replay successfully.
- Independent engine/core-flow review: 36/36 tests PASS plus direct adversarial assertions; no remaining T03 blocker. History remains readable after later source revocation; new events from that source are denied.
- T01 CI 43562047853 and T02 CI 43562663956 SUCCESS at their exact pushed commits.
- git diff --check PASS. Staged scope/credential review follows before commit; sample production JS remains 1.35 kB, UI unchanged.

## Limitations / handoff

- One diagnostic plan per case; supported paths are connection errors and HTTP500. A verified scope is neither root-cause proof nor fix verification. No browser automation, AI, deployment or persistence yet.
- T04 persistence must validate complete engine replay as well as schema/update invariants; e.g. editing environment after checks cannot invalidate historical verification silently.
- Redaction is best effort; synthetic tests are not real observations. E2E remains an explicit zero-test placeholder; existing PRE00/MCP limitations unchanged.
- Direct github.com:443 is unreliable. Reused existing system proxy 127.0.0.1:7890 via per-command Git http.proxy + HTTP/1.1; no global network/Git settings changed.

## Next action

- Commit/push and verify T03, then implement T04 persistence and the safe local API boundary.
