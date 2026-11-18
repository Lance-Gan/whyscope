import { z } from "zod";
import {
  DataSourceSchema,
  MAX_CASE_ENTITIES,
  RelationSchema,
  parseDiagnosticCase,
  type DataSource,
  type DiagnosticCase,
  type EpistemicState,
  type Evidence,
  type Observation,
  type Relation,
} from "./model.ts";

export interface EvidenceViewRef {
  kind: "observation" | "evidence" | "relation";
  id: string;
}

export interface EvidenceViewNode {
  key: string;
  ref: { kind: "observation" | "evidence"; id: string };
  label: string;
  description: string;
  category: string;
  epistemicState: EpistemicState;
  occurredAt: string | null;
  /** Entity recording time only; never an occurrence fallback. */
  recordedAt: string;
  sourceIds: string[];
  evidenceIds: string[];
}

export interface EvidenceViewEdge {
  key: string;
  ref: { kind: "relation"; id: string };
  from: string;
  to: string;
  kind: Relation["kind"];
  rationale: string;
  evidenceIds: string[];
  sourceIds: string[];
  epistemicState: EpistemicState;
  occurredAt: string | null;
  traceId: string | null;
}

type ViewRecord = { kind: "observation"; value: Observation }
  | { kind: "evidence"; value: Evidence }
  | { kind: "relation"; value: Relation };

export interface EvidenceView {
  nodes: EvidenceViewNode[];
  edges: EvidenceViewEdge[];
  timeline: { known: EvidenceViewNode[]; unknown: EvidenceViewNode[] };
  graphSupported: boolean;
  totalNodes: number;
  totalEdges: number;
  /** Canonical proposals without capture support remain readable, but are not graph edges. */
  excludedRelationIds: string[];
  /** One validated lookup index shared by projections; never canonical case updates. */
  index: {
    records: ReadonlyMap<string, ViewRecord>;
    evidence: ReadonlyMap<string, Evidence>;
    sources: ReadonlyMap<string, DataSource>;
  };
}

export interface EvidenceSelection {
  key: string;
  ref: EvidenceViewRef;
  label: string;
  description: string;
  epistemicState: EpistemicState;
  occurredAt: string | null;
  recordedAt: string;
  sourceIds: string[];
  sources: DataSource[];
  evidence: Evidence[];
  relation: Relation | null;
}

export interface EvidenceViewFilter {
  from?: string;
  to?: string;
  includeUnknown?: boolean;
  sourceIds?: string[];
  relationKinds?: Relation["kind"][];
}

const filterSchema = z.strictObject({
  from: DataSourceSchema.shape.createdAt.optional(),
  to: DataSourceSchema.shape.createdAt.optional(),
  includeUnknown: z.boolean().optional(),
  sourceIds: z.array(DataSourceSchema.shape.id).max(MAX_CASE_ENTITIES).optional(),
  relationKinds: z.array(RelationSchema.shape.kind).max(4).optional(),
});

function key(kind: EvidenceViewRef["kind"], id: string): string { return `${kind}:${id}`; }

function timeline(nodes: EvidenceViewNode[]): EvidenceView["timeline"] {
  return {
    known: nodes.filter(node => node.occurredAt !== null).sort((a, b) => a.occurredAt! < b.occurredAt! ? -1 : a.occurredAt! > b.occurredAt! ? 1 : a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
    unknown: nodes.filter(node => node.occurredAt === null),
  };
}

/** Derived labels do not turn model output into independent capture support. */
function modelLineage(value: DiagnosticCase): Set<string> {
  const records = [
    ...value.dataSources, ...value.observations, ...value.evidence, ...value.relations,
    ...value.hypotheses, ...value.steps, ...value.stepResults, ...value.verifications, ...(value.repairVerifications ?? []),
  ];
  const tainted = new Set(records.filter(record => record.origin === "model" || ("kind" in record && record.kind === "model")).map(record => record.id));
  if (tainted.size === 0) return tainted;
  const dependencies = records.map(record => {
    const ids: string[] = [];
    if ("sourceIds" in record) ids.push(...record.sourceIds);
    if ("evidenceIds" in record) ids.push(...record.evidenceIds);
    if ("derivedFrom" in record) ids.push(...record.derivedFrom.map(ref => ref.id));
    if ("from" in record) ids.push(record.from.id, record.to.id);
    if ("supports" in record) ids.push(...record.supports.map(ref => ref.id), ...record.refutes.map(ref => ref.id), ...record.predictedChecks);
    if ("basisRefs" in record) ids.push(...record.basisRefs.map(ref => ref.id), ...record.preconditions.map(condition => condition.stepId), ...Object.values(record.branches).filter((id): id is string => id !== null));
    if ("stepId" in record) ids.push(record.stepId);
    if ("targetResultId" in record) ids.push(record.targetResultId);
    if ("resultIds" in record) ids.push(...record.resultIds);
    return { id: record.id, ids };
  });
  let changed = true;
  while (changed) {
    changed = false;
    for (const record of dependencies) {
      if (!tainted.has(record.id) && record.ids.some(id => tainted.has(id))) { tainted.add(record.id); changed = true; }
    }
  }
  return tainted;
}

/** Read-only projection of one validated case. No derived graph relationships or clock reads. */
function evidenceLabel(evidence: Evidence): string {
  const run = evidence.repairRun;
  if (run?.signal === "cleanup") return "Local run cleanup";
  if (run?.signal === "build") return `${run.phase === "before" ? "Before" : "After"} build · ${run.commitSha.slice(0, 12)}`;
  if (run?.signal === "check") return `${run.phase === "before" ? "Before" : "After"} regression · exit ${run.exitCode}`;
  if (run?.signal === "request") return `${run.phase === "before" ? "Before" : "After"} ${run.checkId === "permission-denied" ? "permission check" : run.path} · HTTP ${run.statusCode}`;
  const code = evidence.codeContext;
  if (code?.signal === "repository") return `Revision · ${code.commitSha.slice(0, 12)}`;
  if (code?.signal === "release") return `Local activation · ${code.label}`;
  if (code?.signal === "error") return code.stack.split("\n")[0]!.slice(0, 160);
  if (code?.signal === "mapping") return code.mapping.status === "mapped" ? `Source · ${code.mapping.sourcePath}:${code.mapping.line}` : "Source location unknown";
  if (!evidence.telemetry) return `${evidence.kind} evidence`;
  const signal = evidence.telemetry.signal === "span" ? evidence.content.split("\n")[0]!.replace(/^Span: /, "") : "log";
  return `${evidence.telemetry.serviceName} · ${signal}`;
}

function evidenceDescription(evidence: Evidence): string {
  if (evidence.codeContext?.signal === "mapping") return evidence.codeContext.mapping.reason;
  return evidence.telemetry ? `${evidence.content.split("\n")[0]} · ${evidence.scope}` : evidence.scope;
}

export function buildEvidenceView(input: DiagnosticCase): EvidenceView {
  const value = parseDiagnosticCase(input);
  const sourceIndex = new Map(value.dataSources.map(source => [source.id, source]));
  const evidenceIndex = new Map(value.evidence.map(evidence => [evidence.id, evidence]));
  const modelDerived = modelLineage(value);
  const representedEvidence = new Set(value.observations.flatMap(observation => observation.evidenceIds));
  const endpointEvidence = new Set(value.relations.flatMap(relation => [relation.from, relation.to]).filter(ref => ref.kind === "evidence").map(ref => ref.id));
  const nodes: EvidenceViewNode[] = value.observations.map(observation => ({
    key: key("observation", observation.id), ref: { kind: "observation", id: observation.id },
    label: observation.summary, description: observation.details, category: observation.kind,
    epistemicState: observation.epistemicState, occurredAt: observation.occurredAt, recordedAt: observation.createdAt,
    sourceIds: [...observation.sourceIds], evidenceIds: [...observation.evidenceIds],
  }));
  for (const evidence of value.evidence) {
    // A support record normally appears in its observation's reader. An actual
    // evidence endpoint must remain a node so its relation is never redirected.
    if (representedEvidence.has(evidence.id) && !endpointEvidence.has(evidence.id)) continue;
    nodes.push({
      key: key("evidence", evidence.id), ref: { kind: "evidence", id: evidence.id },
      label: evidenceLabel(evidence), description: evidenceDescription(evidence), category: evidence.kind,
      epistemicState: evidence.epistemicState, occurredAt: evidence.occurredAt, recordedAt: evidence.createdAt,
      sourceIds: [...evidence.sourceIds], evidenceIds: [evidence.id],
    });
  }
  const nodeIndex = new Map(nodes.map(node => [node.key, node]));
  const hasCaptureSupport = (evidenceId: string): boolean => {
    const evidence = evidenceIndex.get(evidenceId);
    return Boolean(evidence && !modelDerived.has(evidence.id) && evidence.epistemicState !== "hypothesis" && evidence.sourceIds.length > 0 && evidence.sourceIds.every(sourceId => {
      const source = sourceIndex.get(sourceId);
      return source && source.kind !== "model" && source.origin !== "model" && source.epistemicState !== "hypothesis";
    }));
  };
  const supported = (relation: Relation): boolean => relation.sourceIds.length > 0 && relation.evidenceIds.length > 0
    && relation.evidenceIds.every(hasCaptureSupport)
    && Boolean(nodeIndex.get(`${relation.from.kind}:${relation.from.id}`)?.sourceIds.length)
    && Boolean(nodeIndex.get(`${relation.to.kind}:${relation.to.id}`)?.sourceIds.length);
  const backedRelations = value.relations.filter(supported);
  const edges: EvidenceViewEdge[] = backedRelations.map(relation => ({
    key: key("relation", relation.id), ref: { kind: "relation", id: relation.id },
    // parseDiagnosticCase guarantees that both endpoints are observations/evidence.
    from: key(relation.from.kind as "observation" | "evidence", relation.from.id),
    to: key(relation.to.kind as "observation" | "evidence", relation.to.id),
    kind: relation.kind, rationale: relation.rationale,
    evidenceIds: [...relation.evidenceIds], sourceIds: [...relation.sourceIds],
    epistemicState: relation.epistemicState, occurredAt: relation.occurredAt, traceId: relation.traceId,
  }));
  const records = new Map<string, ViewRecord>();
  for (const observation of value.observations) records.set(key("observation", observation.id), { kind: "observation", value: observation });
  for (const evidence of value.evidence) records.set(key("evidence", evidence.id), { kind: "evidence", value: evidence });
  for (const relation of value.relations) records.set(key("relation", relation.id), { kind: "relation", value: relation });
  return {
    nodes, edges, timeline: timeline(nodes), graphSupported: edges.length > 0,
    totalNodes: nodes.length, totalEdges: edges.length,
    excludedRelationIds: value.relations.filter(relation => !supported(relation)).map(relation => relation.id),
    index: {
      records,
      evidence: evidenceIndex,
      sources: sourceIndex,
    },
  };
}

/**
 * Time bounds apply only to each visible node's own event time. Relationships
 * are associations, not timeline events: keep them only when both endpoints
 * remain visible. Their stored timestamps and epistemic kinds never change.
 */
export function filterEvidenceView(view: EvidenceView, filter: EvidenceViewFilter = {}): EvidenceView {
  const parsed = filterSchema.parse(filter);
  if (parsed.from !== undefined && parsed.to !== undefined && parsed.from > parsed.to) throw new TypeError("The event-time range starts after it ends.");
  const sources = parsed.sourceIds === undefined ? null : new Set(parsed.sourceIds);
  const kinds = parsed.relationKinds === undefined ? null : new Set(parsed.relationKinds);
  const nodes = view.nodes.filter(node => {
    if (sources !== null && !node.sourceIds.some(sourceId => sources.has(sourceId))) return false;
    if (node.occurredAt === null) return parsed.includeUnknown !== false;
    return (parsed.from === undefined || node.occurredAt >= parsed.from) && (parsed.to === undefined || node.occurredAt <= parsed.to);
  });
  const visible = new Set(nodes.map(node => node.key));
  const edges = view.edges.filter(edge => visible.has(edge.from) && visible.has(edge.to)
    && (kinds === null || kinds.has(edge.kind))
    && (sources === null || edge.sourceIds.some(sourceId => sources.has(sourceId))));
  return { ...view, nodes, edges, timeline: timeline(nodes), graphSupported: edges.length > 0 };
}

/** Direct source evidence lookup; support records remain readable outside the current time filter. */
export function getEvidenceSelection(view: EvidenceView, selectedKey: string): EvidenceSelection | null {
  const record = view.index.records.get(selectedKey);
  if (!record) return null;
  const value = record.value;
  const evidenceIds = record.kind === "evidence" ? [record.value.id] : record.value.evidenceIds;
  const evidence = evidenceIds.map(id => view.index.evidence.get(id)!);
  const sourceIds = [...new Set([...value.sourceIds, ...evidence.flatMap(item => item.sourceIds)])];
  return structuredClone({
    key: selectedKey, ref: { kind: record.kind, id: value.id },
    label: record.kind === "observation" ? record.value.summary : record.kind === "evidence" ? evidenceLabel(record.value) : `Relation · ${record.value.kind}`,
    description: record.kind === "observation" ? record.value.details : record.kind === "evidence" ? evidenceDescription(record.value) : record.value.rationale,
    epistemicState: value.epistemicState, occurredAt: value.occurredAt, recordedAt: value.createdAt,
    sourceIds: [...value.sourceIds], sources: sourceIds.map(id => view.index.sources.get(id)!),
    evidence,
    relation: record.kind === "relation" ? record.value : null,
  });
}
