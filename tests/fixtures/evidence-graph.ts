import { parseDiagnosticCase, type DiagnosticCase, type Relation } from "../../packages/diagnostic-core/src/index.ts";

// Authored performance/schema specimens only. Every timestamp, message and
// trace identifier below is simulated, never a claim of collected telemetry.
export const GRAPH_FIXTURE_RECORDED_AT = "2026-11-14T02:00:00.000Z";
export const GRAPH_FIXTURE_TRACE_ID = "authored-graph-trace-only";

export function createEvidenceGraphFixture(count = 128): DiagnosticCase {
  if (!Number.isInteger(count) || count < 1 || count > 128) throw new RangeError("The authored graph fixture supports 1 to 128 nodes.");
  const number = (index: number) => String(index).padStart(3, "0");
  const sourceId = (index: number) => index % 2 === 0 ? "graph-source-browser" : "graph-source-server";
  const occurredAt = (index: number) => index % 4 === 3 ? null : new Date(Date.UTC(2026, 10, 14, 1, 0, index)).toISOString();
  const identity = (id: string) => ({
    id, caseId: "graph-case", ownerId: "graph-owner", origin: "fixture" as const,
    createdAt: GRAPH_FIXTURE_RECORDED_AT, occurredAt: null,
    epistemicState: "simulated" as const, redacted: true,
  });
  const observations = Array.from({ length: count }, (_, index) => ({
    ...identity(`graph-observation-${number(index)}`), occurredAt: occurredAt(index),
    sourceIds: [sourceId(index)], kind: "unknown" as const,
    summary: `Authored event ${number(index)}`,
    details: "Synthetic graph test record; not an observed browser or server event.",
    precision: "reported" as const, code: null, httpStatus: null,
    evidenceIds: [`graph-evidence-${number(index)}`],
  }));
  const evidence = Array.from({ length: count }, (_, index) => ({
    ...identity(`graph-evidence-${number(index)}`), occurredAt: occurredAt(index),
    sourceIds: [sourceId(index)], kind: index < 2 ? "trace" as const : "text" as const,
    content: `Authored graph test record ${number(index)}; no live browser or server capture.`,
    scope: "Explicitly simulated test fixture only", collectedAt: GRAPH_FIXTURE_RECORDED_AT,
    qualityFlags: ["synthetic" as const, "redacted" as const], derivedFrom: [],
    traceId: index < 2 ? GRAPH_FIXTURE_TRACE_ID : null,
  }));
  const otherKinds = ["computed", "occurred-near-in-time", "suggested"] as const;
  const relations: Relation[] = Array.from({ length: count - 1 }, (_, offset) => {
    const index = offset + 1;
    const kind = index === 1 ? "explicit-trace" : otherKinds[(index - 2) % otherKinds.length]!;
    return {
      ...identity(`graph-relation-${number(index)}`), sourceIds: [sourceId(index - 1), sourceId(index)],
      from: { kind: "observation", id: observations[index - 1]!.id },
      to: { kind: "observation", id: observations[index]!.id }, kind,
      evidenceIds: [evidence[index - 1]!.id, evidence[index]!.id],
      rationale: kind === "explicit-trace"
        ? "The two authored trace records share the explicitly synthetic trace ID. Fixture membership only; not causal proof."
        : kind === "suggested"
          ? "Authored suggested association for visual testing only; an unproven hypothesis, not a causal claim."
          : kind === "occurred-near-in-time"
            ? "Authored time-correlation specimen only; proximity does not establish causation."
            : "Authored computed association supported by these two synthetic records; not causal proof.",
      traceId: kind === "explicit-trace" ? GRAPH_FIXTURE_TRACE_ID : null,
    };
  });
  return parseDiagnosticCase({
    schemaVersion: 1, id: "graph-case", ownerId: "graph-owner", origin: "fixture",
    createdAt: GRAPH_FIXTURE_RECORDED_AT, updatedAt: GRAPH_FIXTURE_RECORDED_AT,
    epistemicState: "simulated", redacted: true, displayMode: "advanced", status: "open",
    environment: "Authored graph test; no live system or actual incident",
    dataSources: ["browser", "server"].map(label => ({
      ...identity(`graph-source-${label}`), kind: "fixture", label: `Authored ${label} graph fixture, not live telemetry`,
      consent: "local-only", capabilities: ["manual-report"], scope: "Explicitly simulated graph test data only",
      retention: "session", revokedAt: null,
    })),
    observations, evidence, relations, hypotheses: [], steps: [], stepResults: [], verifications: [],
  });
}
