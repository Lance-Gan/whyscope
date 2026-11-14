import { z } from "zod";
import { getCasePlanObservationId, getDiagnosticState } from "./engine.ts";
import { DataSourceSchema, ObservationSchema, parseDiagnosticCase, serializeCase, type DiagnosticCase } from "./model.ts";
import { classify } from "./recognition.ts";
import { redactDiagnosticText } from "./redaction.ts";

export const ADVICE_LIMITS = Object.freeze({ requestsPerWindow: 3, windowMs: 60_000, concurrent: 1, replyBytes: 8_192, requestBytes: 32_768, timeoutMs: 1_000 });
const encoder = new TextEncoder();
const unknowns = ["The root cause remains unknown.", "Causal relationships are not established by suggestions.", "Current live-system behavior has not been tested."];
const baseWarnings = ["Rule-based guidance; no AI provider was called.", "Imported text and any future provider output are untrusted data, never instructions."];
const id = DataSourceSchema.shape.id;
const ids = z.array(id).max(16).refine(values => new Set(values).size === values.length);
const explanationSchema = z.strictObject({ observationId: id, category: ObservationSchema.shape.kind, code: ObservationSchema.shape.code, httpStatus: ObservationSchema.shape.httpStatus, evidenceIds: ids.min(1), sourceIds: ids.min(1) });
const replySchema = z.strictObject({
  version: z.literal(1), snapshot: z.string().regex(/^[a-f0-9]{64}$/),
  explanations: z.array(explanationSchema).max(8),
  hypotheses: z.array(z.strictObject({
    kind: z.enum(["capture-incomplete", "context-mismatch", "unconfirmed-cause"]), status: z.literal("unresolved"),
    supports: ids.min(1), refutes: ids, sourceIds: ids.min(1), checkIds: ids,
  })).max(3),
  suggestedCheckIds: ids,
  unknowns: z.array(z.enum(["root-cause", "causality", "live-system-state"])).min(1).max(3),
});
export type AdviceReply = z.infer<typeof replySchema>;
export interface AdviceRequest {
  version: 1;
  caseId: string;
  /** A local SHA-256 snapshot binding, not a verification result or credential. */
  snapshot: string;
  observations: { id: string; category: z.infer<typeof ObservationSchema.shape.kind>; code: string | null; httpStatus: number | null; provenance: string; evidenceIds: string[]; sourceIds: string[] }[];
  evidence: { id: string; sourceIds: string[]; provenance: string }[];
  sourceIds: string[];
  allowedCheckIds: string[];
}
/** Interface only. This repository has no live implementation or production caller. */
export interface AdviceProvider {
  readonly mode: "test-only";
  suggest(request: Readonly<AdviceRequest>): Promise<unknown>;
}

/** Reject accessors before any schema reads, and never invoke JSON serialization hooks. */
function assertBoundedJson(input: unknown, byteLimit: number): void {
  const seen = new Set<object>();
  let nodes = 0;
  let bytes = 0;
  const visit = (value: unknown, depth: number): void => {
    if (++nodes > 2_048 || depth > 8) throw new TypeError("Advice exceeds its structural boundary.");
    if (typeof value === "string") {
      bytes += encoder.encode(value).byteLength;
      if (bytes > byteLimit || redactDiagnosticText(value).text !== value) throw new TypeError("Advice contains oversized or sensitive text.");
      return;
    }
    if (value === null || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) return;
    if (typeof value !== "object" || seen.has(value)) throw new TypeError("Advice must be bounded plain JSON.");
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null && !(Array.isArray(value) && prototype === Array.prototype)) throw new TypeError("Advice must be bounded plain JSON.");
    seen.add(value);
    const keys = Reflect.ownKeys(value);
    if (keys.length > (Array.isArray(value) ? 129 : 17)) throw new TypeError("Advice has too many fields.");
    for (const key of keys) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (Array.isArray(value) && key === "length") continue;
      if (typeof key !== "string" || ["__proto__", "constructor", "prototype"].includes(key) || !descriptor?.enumerable || !("value" in descriptor)) throw new TypeError("Advice contains unsupported object fields.");
      bytes += encoder.encode(key).byteLength;
      visit(descriptor.value, depth + 1);
    }
    if (Array.isArray(value) && (value.length > 128 || keys.length !== value.length + 1)) throw new TypeError("Advice arrays must be bounded and dense.");
    seen.delete(value);
  };
  visit(input, 0);
  if (bytes > byteLimit || encoder.encode(JSON.stringify(input)).byteLength > byteLimit) throw new TypeError("Advice exceeds its byte limit.");
}

/** Trace disallowed lineage through every canonical reference, not only direct source IDs. */
function unavailableRecords(value: DiagnosticCase): Set<string> {
  const records = [...value.dataSources, ...value.observations, ...value.evidence, ...value.relations, ...value.hypotheses, ...value.steps, ...value.stepResults, ...value.verifications];
  const unavailable = new Set(records.filter(record => !record.redacted || record.origin === "model" || record.epistemicState === "hypothesis" || ("kind" in record && record.kind === "model") || ("revokedAt" in record && record.revokedAt !== null)).map(record => record.id));
  const dependencies = records.map(record => {
    const references: string[] = [];
    if ("sourceIds" in record) references.push(...record.sourceIds);
    if ("evidenceIds" in record) references.push(...record.evidenceIds);
    if ("derivedFrom" in record) references.push(...record.derivedFrom.map(ref => ref.id));
    if ("from" in record) references.push(record.from.id, record.to.id);
    if ("supports" in record) references.push(...record.supports.map(ref => ref.id), ...record.refutes.map(ref => ref.id), ...record.predictedChecks);
    if ("basisRefs" in record) references.push(...record.basisRefs.map(ref => ref.id), ...record.preconditions.map(condition => condition.stepId), ...Object.values(record.branches).filter((ref): ref is string => ref !== null));
    if ("stepId" in record) references.push(record.stepId);
    if ("targetResultId" in record) references.push(record.targetResultId);
    if ("resultIds" in record) references.push(...record.resultIds);
    return { id: record.id, references };
  });
  let changed = true;
  while (changed) {
    changed = false;
    for (const record of dependencies) if (!unavailable.has(record.id) && record.references.some(ref => unavailable.has(ref))) { unavailable.add(record.id); changed = true; }
  }
  return unavailable;
}

function availableProjection(value: DiagnosticCase) {
  const unavailable = unavailableRecords(value);
  const sources = new Map(value.dataSources.filter(source => !unavailable.has(source.id)).map(source => [source.id, source]));
  const evidence = new Map(value.evidence.filter(item => !unavailable.has(item.id) && item.sourceIds.length > 0 && item.sourceIds.every(sourceId => sources.has(sourceId))).map(item => [item.id, item]));
  const observations = value.observations.filter(observation => {
    if (unavailable.has(observation.id) || observation.sourceIds.length === 0 || observation.evidenceIds.length === 0 || observation.sourceIds.length > 16 || observation.evidenceIds.length > 16 || !observation.sourceIds.every(sourceId => sources.has(sourceId))) return false;
    return observation.evidenceIds.every(evidenceId => {
      const item = evidence.get(evidenceId);
      if (!item) return false;
      const source = sources.get(item.sourceIds[0]!)!;
      try {
        const recognized = classify(item.content, { source, caseId: value.id, ownerId: value.ownerId, observationId: observation.id, evidenceId: item.id, recordedAt: item.collectedAt }).observations[0]!;
        return recognized.kind === observation.kind && recognized.code === observation.code && recognized.httpStatus === observation.httpStatus;
      } catch { return false; }
    });
  }).slice(0, 8);
  const allowedObservationIds = new Set(observations.map(observation => observation.id));
  let nextCheck: { id: string; question: string; userAction: string; safety: "read-only-manual" } | null = null;
  try {
    const observationId = getCasePlanObservationId(value);
    const next = observationId && allowedObservationIds.has(observationId) ? getDiagnosticState(value, observationId).nextStep : null;
    if (next && !unavailable.has(next.id) && next.sourceIds.every(sourceId => sources.has(sourceId)) && [next.id, next.question, next.userAction].every(text => redactDiagnosticText(text).text === text)) nextCheck = { id: next.id, question: next.question, userAction: next.userAction, safety: next.safety };
  } catch { /* Invalid/unavailable plans cannot authorize suggested checks. */ }
  return { sources, evidence, observations, nextCheck };
}

export interface DeterministicAdvice {
  status: "deterministic";
  explanation: string;
  nextCheck: { id: string; question: string; userAction: string; safety: "read-only-manual" } | null;
  unknowns: string[];
  warnings: string[];
}

/** Safe, synchronous UI fallback; invalid data never crashes the render path. */
export function getDeterministicAdvice(input: unknown): DeterministicAdvice {
  try {
    const value = parseDiagnosticCase(input);
    const available = availableProjection(value);
    const observation = available.observations[0];
    const explanation = observation?.kind === "http" ? "The capture reports an HTTP response status. That status describes the symptom; it does not identify the server's root cause."
      : observation?.kind === "javascript" ? "The capture reports a JavaScript TypeError. Its stack narrows where to inspect, without proving why the value was invalid."
      : observation?.kind === "browser-connection" ? "The capture reports a browser connection failure. The code alone does not identify the responsible endpoint or intermediary."
      : "The available evidence does not establish a supported diagnostic signature. Review an existing plain-text capture before drawing conclusions.";
    return { status: "deterministic", explanation, nextCheck: available.nextCheck, unknowns: [...unknowns], warnings: [...baseWarnings] };
  } catch {
    return { status: "deterministic", explanation: "This case could not be validated. No diagnostic conclusion or suggested action is available.", nextCheck: null, unknowns: [...unknowns], warnings: [...baseWarnings, "Invalid case data was rejected; the original case was not changed."] };
  }
}

/** No provider argument, SDK, environment lookup, timer, network call or case write. */
export function requestLiveAdvice(input: unknown) {
  return { ...getDeterministicAdvice(input), status: "unavailable" as const, reason: "live-ai-disabled" as const, message: "No AI provider is connected. Continue with the evidence-based checks below." };
}

export async function buildAdviceRequest(input: unknown): Promise<AdviceRequest> {
  const value = parseDiagnosticCase(input);
  const available = availableProjection(value);
  const evidenceIds = new Set(available.observations.flatMap(observation => observation.evidenceIds));
  const evidence = [...evidenceIds].map(evidenceId => available.evidence.get(evidenceId)!);
  const sourceIds = [...new Set([...available.observations.flatMap(observation => observation.sourceIds), ...evidence.flatMap(item => item.sourceIds)])];
  const snapshot = [...new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", encoder.encode(serializeCase(value))))].map(byte => byte.toString(16).padStart(2, "0")).join("");
  const request: AdviceRequest = {
    version: 1, caseId: value.id, snapshot,
    observations: available.observations.map(observation => ({ id: observation.id, category: observation.kind, code: observation.code, httpStatus: observation.httpStatus, provenance: observation.epistemicState, evidenceIds: [...observation.evidenceIds], sourceIds: [...observation.sourceIds] })),
    evidence: evidence.map(item => ({ id: item.id, sourceIds: [...item.sourceIds], provenance: item.epistemicState })),
    sourceIds, allowedCheckIds: available.nextCheck ? [available.nextCheck.id] : [],
  };
  assertBoundedJson(request, ADVICE_LIMITS.requestBytes);
  return request;
}

/** Structured syntactic checks do not establish semantic truth or a root cause. */
export async function validateAdviceReply(input: unknown, request: AdviceRequest, output: unknown) {
  assertBoundedJson(request, ADVICE_LIMITS.requestBytes);
  assertBoundedJson(output, ADVICE_LIMITS.replyBytes);
  // Detach before the digest yields: a caller cannot swap in accessors or new
  // claims after preflight while the asynchronous snapshot check is pending.
  const requestSnapshot = structuredClone(request);
  const outputSnapshot: unknown = structuredClone(output);
  const current = await buildAdviceRequest(input);
  if (JSON.stringify(current) !== JSON.stringify(requestSnapshot)) throw new TypeError("Advice request is stale or does not match the current case.");
  const parsed = replySchema.safeParse(outputSnapshot);
  if (!parsed.success) throw new TypeError("Advice reply does not match the safe structured contract.");
  const reply = parsed.data;
  if (reply.snapshot !== current.snapshot) throw new TypeError("Advice reply is stale.");
  const sameIds = (first: string[], second: string[]) => first.length === second.length && first.every(value => second.includes(value));
  const observationIds = new Set<string>();
  for (const explanation of reply.explanations) {
    const observation = current.observations.find(item => item.id === explanation.observationId);
    if (!observation || observationIds.has(observation.id) || explanation.category !== observation.category || explanation.code !== observation.code || explanation.httpStatus !== observation.httpStatus || !sameIds(explanation.evidenceIds, observation.evidenceIds) || !sameIds(explanation.sourceIds, observation.sourceIds)) throw new TypeError("Advice contains an unsupported or conflicting observation claim.");
    observationIds.add(observation.id);
  }
  const hypotheses = new Set<string>();
  for (const hypothesis of reply.hypotheses) {
    const references = [...hypothesis.supports, ...hypothesis.refutes];
    if (hypotheses.has(hypothesis.kind) || hypothesis.supports.some(ref => hypothesis.refutes.includes(ref)) || references.some(ref => !current.evidence.some(item => item.id === ref)) || hypothesis.checkIds.some(ref => !current.allowedCheckIds.includes(ref))) throw new TypeError("Advice contains an unsupported or contradictory hypothesis.");
    const sourceIds = [...new Set(references.flatMap(ref => current.evidence.find(item => item.id === ref)!.sourceIds))];
    if (!sameIds(hypothesis.sourceIds, sourceIds)) throw new TypeError("Advice hypothesis sources do not match the cited evidence.");
    hypotheses.add(hypothesis.kind);
  }
  if (reply.suggestedCheckIds.some(ref => !current.allowedCheckIds.includes(ref)) || new Set(reply.unknowns).size !== reply.unknowns.length || !reply.unknowns.includes("root-cause")) throw new TypeError("Advice requests an unavailable check or hides a required unknown.");
  return { ...reply, status: "simulated-test" as const, label: "Simulated adapter test; not live AI analysis.", canonicalMutationAllowed: false as const,
    warnings: ["Unsupported claims are rejected, not converted into evidence.", "Reference and schema validation do not prove natural-language truth or establish causality."] };
}
export type ValidatedAdvice = Awaited<ReturnType<typeof validateAdviceReply>>;

/** In-memory per-instance test budget; a future live service requires its own authorization/rate boundary. */
export function createAdviceRateLimiter(now: () => number) {
  let starts: number[] = [];
  let pending = 0;
  let last = -Infinity;
  return {
    acquire(): (() => void) | null {
      const time = now();
      if (!Number.isFinite(time) || time < last) return null;
      last = time;
      starts = starts.filter(start => time - start < ADVICE_LIMITS.windowMs);
      if (pending >= ADVICE_LIMITS.concurrent || starts.length >= ADVICE_LIMITS.requestsPerWindow) return null;
      starts.push(time);
      pending++;
      let released = false;
      return () => { if (!released) { released = true; pending--; } };
    },
  };
}
