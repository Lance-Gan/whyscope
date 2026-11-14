# Architecture and evidence contracts (reference for core/connector tasks)

## Minimal architecture
Monorepo TypeScript: `apps/web`, `apps/api` (may start as a web backend if simpler), `apps/demo-app`, `packages/diagnostic-core`, `packages/ui`, `packages/schemas`, `tests` and `docs`. `apps/extension` only at T12. Avoid queue, ClickHouse, microservices and new infrastructure until usage demands it. Start with simple persistence and portable JSON schemas; PostgreSQL when multi-user saved cases are needed.

## Domain objects
- DiagnosticCase: id/owner/env/status; preferred display mode only affects view.
- Observation: what user or collector said happened, source/precision level.
- Evidence: id, source, collected_at, type, content ref, redaction/quality flags, scope.
- Relation: endpoints, `relation_kind` (explicit trace link / computed / time correlation / suggested), supporting evidence ids and provenance.
- Hypothesis: supports/refutes, status, predicted discriminating checks; never silently promoted to fact.
- DiagnosticStep/StepResult: preconditions, expected outcomes, user action, result, rollback if possible.
- Verification: what was tested, environment/build, measured outcome, limits.
- DataSource: consent, capability scope, retention and revocation.

## Epistemic states
Observed = recorded by a named source (not necessarily correct); Derived = deterministic and recomputable; Hypothesis = unproven; Simulated = fixture only. User-supplied statements keep their source label, not falsely represented as directly instrumented facts.

## Rules
- Browser error code or HTTP 500 never proves server root cause.
- Relation `occurred-near-in-time` is NOT causation; missing Trace ID cannot be invented.
- Graph renders structured evidence; LLM output cannot directly write canonical Observed records.
- A rendered graph is optional for simple cases; support list/keyboard alternative.
- Diagnostic step recommendation must track why it discriminates between hypotheses; safe actions only.
- Persist one case across Guided/Advanced switches; invalid evidence or incomplete import does not corrupt the case.

## Core interfaces (conceptual, implement after tests)
`classify(input) -> observations + known category + unknowns`
`nextSteps(case,evidence,results) -> ranked safe checks + rationales`
`recordStepResult(case,step,result) -> updated case`
`deriveRelations(evidence) -> sourced typed edges`
`verify(case,method,result) -> scoped verification`
`redact(input,kind) -> redacted preview + warnings`

Use stable schema versioning and deterministic fixtures. Record timestamps in UTC with clear UI timezone. Separate canonical evidence store from display and model summaries.
