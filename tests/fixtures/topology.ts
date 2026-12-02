import { parseDiagnosticCase, type ComponentDescriptor, type Relation } from "../../packages/diagnostic-core/src/index.ts";
import { createEvidenceGraphFixture } from "./evidence-graph.ts";

/** Explicitly simulated display stress case with repeated events, source collisions
 * and crossing, reverse, parallel and unconfirmed associations. */
export function createTopologyFixture() {
  const base = createEvidenceGraphFixture(48);
  const roles: ComponentDescriptor[] = [
    { layer: "frontend", kind: "browser", name: "Checkout client" },
    { layer: "api", kind: "endpoint", name: "Public gateway" },
    { layer: "services", kind: "service", name: "Checkout worker" },
    { layer: "infrastructure", kind: "database", name: "Orders store" },
    { layer: "services", kind: "service", name: "Dispatch" },
    { layer: "infrastructure", kind: "queue", name: "Dispatch" },
    { layer: "api", kind: "endpoint", name: "Public gateway" },
  ];
  const evidence = base.evidence.map((e, i) => i >= 46 ? e : { ...e, component: roles[i % roles.length]! });
  const observations = base.observations.map((o, i) => ({ ...o, summary: i % 3 === 0 ? "Retry observed" : "Request observed" }));
  const relations = [...base.relations];
  function add(from: number, to: number, kind: Relation["kind"]) {
    const a = observations[from]!, b = observations[to]!;
    relations.push({ ...base.relations[2]!, id: "authored-topology-link-" + relations.length,
      kind, from: { kind: "observation", id: a.id }, to: { kind: "observation", id: b.id },
      sourceIds: [...new Set([...a.sourceIds, ...b.sourceIds])], evidenceIds: [...new Set([...a.evidenceIds, ...b.evidenceIds])],
      rationale: "Authored " + kind + " layout specimen. Scope is the simulated fixture.", traceId: null });
  }
  for (let i = 0; i < 40; i++) add(i, (i * 5 + 11) % 46, i % 3 === 0 ? "suggested" : "computed");
  add(9, 2, "occurred-near-in-time"); add(9, 2, "computed"); add(2, 9, "suggested");
  return parseDiagnosticCase({ ...base, observations, evidence, relations });
}
