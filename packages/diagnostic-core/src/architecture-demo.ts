import { z } from "zod";
import type { DemoCaseContext } from "./demo-catalog.ts";
import { createCaseFromText, getIntakeEntityIds } from "./intake.ts";
import {
  DataSourceSchema, parseDiagnosticCase,
  type ComponentDescriptor, type DiagnosticCase, type Evidence, type Relation,
} from "./model.ts";

// Authored times/context demonstrate ordering only. They are not recorded runtime facts.
const authoredAt = "2026-11-21T00:00:00.000Z";
const collectedAt = "2026-11-21T00:00:00.100Z";
const traceId = "a1111111111111111111111111111111";
const contextSchema = z.strictObject({
  caseId: DataSourceSchema.shape.caseId, ownerId: DataSourceSchema.shape.ownerId,
  retention: DataSourceSchema.shape.retention, recordedAt: DataSourceSchema.shape.createdAt.optional(),
});
const component = (layer: ComponentDescriptor["layer"], kind: ComponentDescriptor["kind"], name: string): ComponentDescriptor => ({ layer, kind, name });
const roles = {
  browser: component("frontend", "browser", "Web client"),
  api: component("api", "endpoint", "Requests API"),
  service: component("services", "service", "Order service"),
  database: component("infrastructure", "database", "Orders database"),
  queue: component("infrastructure", "queue", "Notification queue"),
};
const declaration = (role: ComponentDescriptor): string => `Declared component: ${role.layer} / ${role.kind} / ${role.name}`;
const time = (milliseconds: number): string => new Date(Date.parse(authoredAt) + milliseconds).toISOString();
const nanos = (milliseconds: number): string => (BigInt(Date.parse(authoredAt) + milliseconds) * 1_000_000n).toString();

/** Explicitly authored example, separate from the three captured demo scenarios. */
export function createArchitectureDemoCase(context: DemoCaseContext): DiagnosticCase {
  const parsed = contextSchema.parse(context);
  const recordedAt = parsed.recordedAt ?? collectedAt;
  const base = createCaseFromText([
    "AUTHORED SIMULATED architecture example; no browser or server was contacted.",
    "HTTP 500 Internal Server Error",
    "Authored request: GET https://architecture.example.invalid/orders",
    declaration(roles.browser),
    `Authored example time: ${time(70)}`,
    "No browser-to-server trace context was supplied; this HTTP response has no trace join.",
  ].join("\n"), {
    caseId: parsed.caseId, ownerId: parsed.ownerId, recordedAt, occurredAt: time(70),
    retention: parsed.retention, simulated: true,
    environment: "AUTHORED SIMULATED four-layer architecture; no live collection or verified cause",
    sourceLabel: "AUTHORED SIMULATED architecture fixture",
  });
  const stem = getIntakeEntityIds(base.id).sourceId;
  const telemetrySourceId = `${stem}-telemetry`;
  const common = {
    caseId: base.id, ownerId: base.ownerId, createdAt: recordedAt,
    origin: "fixture" as const, epistemicState: "simulated" as const, redacted: true,
  };
  const scope = "AUTHORED SIMULATED trace/log example; IDs, roles and timestamps are authored, not collected telemetry";
  const telemetrySource = DataSourceSchema.parse({
    ...common, id: telemetrySourceId, occurredAt: null, kind: "telemetry",
    label: "AUTHORED SIMULATED trace and log dataset", consent: "local-only",
    capabilities: ["read-telemetry"], scope, retention: parsed.retention, revokedAt: null,
  });
  const makeTrace = (suffix: string, role: ComponentDescriptor, offset: number, telemetry: NonNullable<Evidence["telemetry"]>, detail: string): Evidence => ({
    ...common, id: `${stem}-${suffix}`, sourceIds: [telemetrySourceId], occurredAt: time(offset),
    kind: "trace", content: `${detail}\nAUTHORED SIMULATED; not a runtime capture.\n${declaration(role)}\nAuthored trace ID: ${traceId}\nAuthored span ID: ${telemetry.spanId}\nAuthored example time: ${time(offset)}`,
    scope, collectedAt, qualityFlags: ["redacted", "synthetic"], derivedFrom: [], traceId, component: role, telemetry,
  });
  const span = (suffix: string, role: ComponentDescriptor, offset: number, spanId: string, parentSpanId: string | null): Evidence => makeTrace(
    suffix, role, offset,
    { signal: "span", serviceName: role.name, spanId, parentSpanId, startTimeUnixNano: nanos(offset), endTimeUnixNano: nanos(65), status: "error" },
    `Span: ${role.name} · authored error example\nAuthored parent span: ${parentSpanId ?? "none (example root)"}\nAuthored status: error`,
  );
  const log = (suffix: string, role: ComponentDescriptor, offset: number, spanId: string): Evidence => makeTrace(
    suffix, role, offset,
    { signal: "log", serviceName: role.name, spanId, timeUnixNano: nanos(offset), observedTimeUnixNano: nanos(offset), severityText: "ERROR", severityNumber: 17 },
    `AUTHORED SIMULATED error log for ${role.name}; this is an example event, not a diagnosed cause.`,
  );
  const apiSpan = span("api-span", roles.api, 10, "1111111111111111", null);
  const serviceSpan = span("service-span", roles.service, 20, "2222222222222222", "1111111111111111");
  const databaseSpan = span("database-span", roles.database, 30, "3333333333333333", "2222222222222222");
  const databaseLog = log("database-log", roles.database, 40, "3333333333333333");
  const serviceLog = log("service-log", roles.service, 50, "2222222222222222");
  const apiLog = log("api-log", roles.api, 60, "1111111111111111");
  const queue: Evidence = {
    ...common, id: `${stem}-queue`, sourceIds: [base.dataSources[0]!.id], occurredAt: null,
    kind: "text", content: `AUTHORED SIMULATED component declaration.\n${declaration(roles.queue)}\nNo events, execution relationship, health or impact information is supplied.`,
    scope: "Authored component declaration only; relationship, health and impact are unknown",
    collectedAt, qualityFlags: ["redacted", "synthetic"], derivedFrom: [], traceId: null, component: roles.queue,
  };
  const relation = (parent: Evidence, child: Evidence): Relation => ({
    ...common, id: `${stem}-link-${child.id.slice(stem.length + 1)}`,
    sourceIds: [telemetrySourceId], occurredAt: null,
    from: { kind: "evidence", id: parent.id }, to: { kind: "evidence", id: child.id },
    kind: "explicit-trace", evidenceIds: [parent.id, child.id], traceId,
    rationale: `AUTHORED SIMULATED ${child.telemetry!.signal === "span" ? "parent-child span" : "log-to-span context"} association. Matching authored IDs support this example link; it is not causal proof or an observed failure path.`,
  });
  return parseDiagnosticCase({
    ...base,
    dataSources: [
      { ...base.dataSources[0]!, scope: "Authored component and HTTP example only; no capture, browser permission or runtime collection" },
      telemetrySource,
    ],
    evidence: [
      { ...base.evidence[0]!, component: roles.browser, collectedAt, scope: "AUTHORED SIMULATED browser HTTP example with declared frontend role; no trace join" },
      apiSpan, serviceSpan, databaseSpan, databaseLog, serviceLog, apiLog, queue,
    ],
    relations: [relation(apiSpan, serviceSpan), relation(serviceSpan, databaseSpan), relation(databaseSpan, databaseLog), relation(serviceSpan, serviceLog), relation(apiSpan, apiLog)],
  });
}
