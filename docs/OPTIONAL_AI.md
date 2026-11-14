# Optional advice boundary — no live AI

T10 prepares a provider-independent contract. It does **not** connect a model,
install an SDK, read an API key, configure billing or add an AI HTTP endpoint.
The product's **AI assistance** disclosure returns **Live AI is unavailable** and
the current deterministic diagnostic explanation/check. It never displays test
mock responses as real analysis, and requesting it makes no network call.

## Separation from evidence

Canonical observations, captured evidence, sources, check answers and verification
stay owned by the existing engine. Advice is a read-only projection. The adapter
does not return a mutated case or a patch to apply. Guided/Advanced and manual
checks continue to work when optional advice is unavailable or rejected.

The request projection excludes raw captures and owner credentials. Its permitted
evidence/source references and structured categories come from the current case;
they do not grant a provider access to hidden logs, arbitrary URLs or a browser.
Capture text and provider output remain untrusted data, never instructions.

A local SHA-256 digest binds the complete validated case snapshot, including
changes that reuse a timestamp. Request/output copies are made before any async
validation wait, so later caller mutation cannot introduce executable accessors.
Replies use a bounded strict schema and claims that can be checked against the
request and current evidence. Made-up, wrong-kind, stale, revoked or model-tainted
references fail closed. Contradictory structured category/code/status claims and
unsupported check IDs cannot replace the deterministic explanation. Suggested
checks refer to existing safe manual checks; model-generated commands and arbitrary
free-form claims are outside this contract. Hypotheses remain unverified.

This is structural/reference validation, not proof that a future model understands
the incident. A source reference alone never proves causality. The product still
shows unknown root cause and the narrow scope of any manual capture confirmation.

## Test-only behavior

The deterministic mock and provider-invocation harness live under `tests/fixtures`.
Production imports neither. Tests exercise valid structured examples, disabled
mode, malformed/conflicting output, prompt-injection specimens, invented sources,
rate limits and canonical immutability. Test fixtures are explicitly synthetic;
passing them does not verify any live-model capability.

The test adapter allows three starts per 60-second window and one outstanding
provider operation, with a one-second timeout ceiling. Failed replies count; a
timeout keeps the concurrency slot until that provider actually settles.
The in-memory request limiter is an architectural guard for the test adapter, not
a distributed quota or a production billing control. No live retry, streaming,
provider credential, service SLA or provider-specific behavior is tested here.

## Deferred before any live integration

Live provider selection and authorization, reviewed minimal data-transfer consent,
server-side credentials and transport, service quotas/cancellation, provider
privacy/retention and actual adversarial evaluation require separate authorized
work. Local-only evidence permission must not become cloud-transfer consent.
No settings in this build activate a provider. T11 validates the non-AI product;
it must not describe a mock suite as live AI acceptance.
