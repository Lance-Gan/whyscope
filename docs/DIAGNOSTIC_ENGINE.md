# Diagnostic checks (T03)

The deterministic engine uses the T01 version 1 schema and T02 recognition output.
It supports one active diagnostic plan per case, for a recognized connection
failure, HTTP 500 or captured JavaScript TypeError (added in T05). This is a deliberately small core workflow; it does not
implement UI, browser automation, repairs, model calls or arbitrary user-authored
check execution.

## What the checks establish

1. Does the existing capture actually show the selected connection error, HTTP 500 or TypeError?
2. If yes, does that capture clearly match the intended request/environment?

Each step supplies its question, rationale, expected outcomes, preconditions and
yes/no/unknown branches. A no or unknown answer leaves the outcome unresolved.
Two yes answers can verify only that the user-reported symptom and captured
context agree. They do **not** establish a root cause, identify a resetting side,
prove an application bug, or verify a fix. Every outcome retains this scope and
its limitations; `rootCause` remains `unknown`.

The scoped hypothesis is supported, refuted or left open based on the active
answers. Its epistemic state remains hypothesis (or simulated), not Observed.
Manual answers retain their named user-report source; fixture answers and their
dependent verification remain simulated.

## API and replay

- `initializeDiagnosticPlan(case, observationId, recordedAt)` appends a stable
  plan for a supported observation without rewriting its evidence.
- `getDiagnosticState(case, observationId)` reconstructs the allowed next step,
  active answers, hypothesis state and scoped outcome from the stored history.
- `answerDiagnosticStep(case, input)` records an allowed manual yes/no/unknown
  answer and its scoped verification. The caller supplies IDs, source and UTC
  recording time. Notes pass through local text redaction.
- `undoDiagnosticStep(case, input)` records an undo event; it does not delete old
  results. Undo invalidates the target and subsequent active answers. Revisiting
  or repeating a check requires this explicit backtrack.

Replay validates every historical transition, including steps later undone, so
an illegal branch cannot be hidden behind an undo. Existing historical
verification records remain for audit, but invalidated support cannot keep the
case's current status verified. Display-mode changes and validated JSON round
trips preserve the same evidence, permissions and progress.

The current limit of one plan per case keeps the T01 case-wide undo semantics
unambiguous. A caller must not append another plan's answer history. Multiple
concurrent investigations inside one case require a later explicit design decision.

Tests include all three pathways, yes/no/unknown, repeats and backtracking, invalid
transitions, provenance and replay. `tests/unit/core-flow.test.ts` exercises the
recognize → plan → answer → switch mode → serialize/reload → undo/revisit path
using authored fixtures, without claiming any real fault or successful repair.
