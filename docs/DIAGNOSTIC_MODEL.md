# Diagnostic model contract (T01)

`packages/diagnostic-core/src/model.ts` defines the version 1 runtime boundary.
Zod is the one added runtime dependency: TypeScript types alone cannot validate
unknown JSON. Schemas are strict and bounded; unsupported versions are rejected,
not silently migrated. The case parser validates the complete reference graph,
not just each object's local shape.

## Meaning and provenance

- Observed means a named source recorded a statement, not that its explanation is
  true. A user report retains its user provenance.
- Derived means a deterministic transformation, never an automatic promotion to
  observed root cause. A hypothesis remains an unproven claim.
- Simulated lineage remains simulated through linked evidence; a case containing
  simulated records is also marked simulated. Model output must
  not become canonical Observed evidence, directly or through a source link.
- UTC record timestamps use ISO 8601 with milliseconds and `Z`. Unknown event
  time (`occurredAt`) is `null`; `collectedAt` is an explicitly supplied collection
  time and may precede creation of the imported record. No clocks, trace IDs or
  causal links are invented.
- Relations have typed endpoints, source links and supporting evidence. An
  observed relation needs evidence; time correlation is not causation.

Records carry case/owner identity, origin, epistemic state and a redaction flag.
References must resolve to the declared entity kind within the same owned case.
Data sources describe consent, capabilities, scope, retention and revocation.
Validation cannot establish whether a submitted statement is true, whether a
claimed instrument was actually used, or whether all sensitive text was removed.
`redacted: true` is metadata, not a sanitizer. Callers must enforce the relevant
collection, privacy and access boundaries; no cloud transfer is implemented here.

## API and updates

- `parseDiagnosticCase(unknown)` validates and returns a case; failure throws.
- `serializeCase(case)` and `deserializeCase(text)` validate bounded versioned
  JSON. Invalid imports must be rejected before replacing a valid case.
- `setCaseMode(case, mode)` changes only Guided/Advanced display preference.
- `validateCaseUpdate(previous, next)` validates an update against the stored
  identity and provenance. Existing facts and result history cannot be silently
  rewritten or relabeled to increase certainty. A source may be revoked once;
  revocation cannot be undone or used to add new facts through that lineage.

Schema validation is not authorization. A storage/API caller must authenticate
the owner independently and validate both the submitted case and its transition
from the stored version; accepting an owner field from a request is insufficient.

## History reserved for deterministic checks

Steps include rationale, explicit preconditions, manual read-only safety and
yes/no/unknown branches. Results use a contiguous sequence and distinguish answers
from undo events. Undo preserves recorded history while invalidating the target
answer and its dependent active path. Verification records describe a tested
scope, environment/build and limitations. Old verification history may remain,
but an invalidated result cannot continue to support a verified case status.
Verified outcomes need observed or explicitly simulated answers; model output,
hypotheses and derived guesses do not constitute completed checks.

This task defines and validates these records. It does not implement a diagnostic
engine, UI, live collection, persistence or model integration. Deterministic
fixtures use fixed synthetic data; they are not evidence of real failures.
