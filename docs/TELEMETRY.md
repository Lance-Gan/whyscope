# Controlled Node/OpenTelemetry capture (T13)

The workspace's **Run local telemetry capture** action calls `runTelemetryDemo({ sampling: "on" | "off" })` through the local API. It makes a real HTTP request through two named Node services, `whyscope-demo-gateway` and `whyscope-demo-worker`, which run on separate ephemeral IPv4 loopback ports in the **same Node process**. The worker deliberately throws a controlled error and returns HTTP 500. This is observed execution of a controlled demo, not evidence about the user's production application.

The gateway creates a server span and an outgoing client span. A W3C `traceparent` header crosses the actual gateway-to-worker HTTP request; the worker extracts it to create its server span. Each service emits a structured error log with its own active server span context. Official OpenTelemetry SDKs generate IDs and timestamps; official OTLP HTTP/JSON exporters send records to a third, short-lived loopback listener. The collector normalizes and redacts each received payload before retaining it in memory. No fixture substitutes for the request, exporter, collector, or IDs.

With sampling on, a successful run returns three spans and two logs. With sampling off, the actual SDK's `AlwaysOffSampler` exports no spans; two real logs retain their unsampled execution context IDs. Missing spans remain missing, and no graph edge is inferred merely because two logs share a time or trace ID. Retained parent/span relationships describe execution context, not proof of failure causation. Chrome request IDs have no documented propagation into this run and are never joined to its trace IDs.

## Privacy and lifecycle

- All three listeners bind only `127.0.0.1` on OS-selected ports. They accept fixed paths, methods, exact Host headers and separate random, in-memory capabilities. The collector rejects browser `Origin` headers; it is not a public OTLP endpoint.
- Exporter endpoints, resources, samplers and HTTP agents are explicit. No global OTel provider is registered, no resource detectors scan the machine, and agents disable environment proxies. The API accepts no arbitrary endpoint, command, repository, header or path.
- Official exporters read environment fallback headers and certificate files even when given explicit URLs. The lab therefore refuses to start if any `OTEL_EXPORTER_OTLP*` variable is set, before constructing exporters. It never displays their values, reads the referenced files, or mutates the process environment. An existing external exporter configuration must be removed from the **local demo process** before this bounded demo can run.
- Raw request headers, capability values, cookies, query strings, response bodies, stack traces and file paths are not stored in the capture. Only allowlisted normalized telemetry attributes survive. Unknown input fields are discarded after whole-tree validation; malformed JSON, invalid UTF-8, unsafe text and unsupported OTLP bodies are rejected with static errors.
- Intake is limited to 64 KiB per request, 16 authenticated requests per run, 40 spans, 60 logs, a 2-second body/request/export timeout and a 15-second collector lifetime. Final captures pass the shared 64 KiB validation again. There are no unbounded retries, disk telemetry files or background capture.
- Logs use an official bounded batch processor (queue/batch 8) and explicit flush. This matters: the current SDK's simple log processor does not wait for all ordinary-resource network exports in `forceFlush`; the sampling-off integration test exposed that race. The result is returned only after the expected observed records have arrived.
- All listeners and providers shut down in `finally`; agents close, and collector memory is cleared. The user reviews the redacted capture before creating a case through the existing persistence boundary. Case retention, export and deletion use existing case controls.

This is a small controlled integration, not a general observability backend or an arbitrary production collector. It has no external AI connection, paid service, API key or production export destination. The ephemeral local capability is generated for each run and is not an external service credential.

## Dependency verification

Official npm registry metadata was checked on 2026-11-16 before installation. Exact direct versions are locked in the demo workspace and root lockfile:

| Package | Version | Purpose |
| --- | --- | --- |
| `@opentelemetry/api` | 1.10.0 | Explicit context, span/log API |
| `@opentelemetry/core` | 3.1.1 | W3C Trace Context propagator |
| `@opentelemetry/resources` | 3.1.1 | Explicit service-name resources |
| `@opentelemetry/sdk-trace` | 3.1.1 | Independent tracer providers and sampler |
| `@opentelemetry/sdk-logs` | 3.1.1 | Independent structured log providers |
| `@opentelemetry/exporter-trace-otlp-http` | 0.301.2 | Actual HTTP/JSON span exporter |
| `@opentelemetry/exporter-logs-otlp-http` | 0.301.2 | Actual HTTP/JSON log exporter |

SDK 3.1.1 peers require API `>=1.10.0 <1.11.0`; the exporters require `^1.10.0` and depend on SDK 3.1.1. Their Node minimum is 22.15.0, compatible with this repository's Node 26.8.1. The old `sdk-trace-base` package is not used: its current 2.12.0 peer range excludes API 1.10. No automatic instrumentation, browser OTel SDK or infrastructure dependency was installed. The official shared OTLP transformer transitively includes `sdk-metrics` 3.1.1; WhyScope does not import it, register a meter provider or export metrics. Installation with `--ignore-scripts` added 11 packages including transitives and reported zero audited vulnerabilities.

OpenTelemetry's current [JavaScript status](https://opentelemetry.io/docs/languages/js/) marks traces stable and logs **Development**. Its [official HTTP/JSON exporter documentation](https://github.com/open-telemetry/opentelemetry-js/tree/main/experimental/packages/exporter-trace-otlp-http) also warns that experimental exporters may have breaking changes. Versions are pinned; upgrades require rerunning the real integration suite. See the official [instrumentation](https://opentelemetry.io/docs/languages/js/instrumentation/) and [W3C propagation](https://opentelemetry.io/docs/languages/js/propagation/) documentation for the underlying model.

## Verification

`tests/unit/telemetry-lab.test.ts` exercises actual ephemeral HTTP listeners and official SDK/exporters: cross-service trace parents, log-to-span context, real 500 response, sequential/concurrent sampling on/off, provider isolation, cleanup, collector authentication/Host/Origin/routes, content-type, invalid UTF-8/JSON, input size/count limits, redaction and incomplete-body timeout. It also checks environment exporter configuration refusal. `tests/unit/telemetry-api.test.ts` covers the real API boundary; shared normalization and case association have separate core tests. Browser tests exercise review, case creation, graph/timeline and mode continuity.

Run the focused lab check from the repository root:

```sh
npx tsc --project tsconfig.test.json
node --test .cache/unit/tests/unit/telemetry-lab.test.js
```

The tests require permission to listen on local loopback ports. Current observed results and the batch checkpoint belong in `docs/STATUS.md`; no live production or external model integration is claimed by this test suite.

On 2026-11-16, all eight focused lab tests passed against the actual SDK/exporter/collector implementation. TypeScript compilation and focused ESLint passed. Actual sequential `on → off → on → off` runs each returned HTTP 500, with three spans/two logs for `on` and zero spans/two logs for `off`. Seven separate API integration tests also passed. Root-level regression and browser results are recorded in STATUS after the task gate completes.
