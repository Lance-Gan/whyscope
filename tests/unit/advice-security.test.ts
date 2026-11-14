import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ADVICE_LIMITS, buildAdviceRequest, createCaseFromText, getDeterministicAdvice,
  requestLiveAdvice, validateAdviceReply, type AdviceReply, type AdviceRequest, type DiagnosticCase,
} from "../../packages/diagnostic-core/src/index.ts";
import { createAdviceTestHarness, createDeterministicAdviceProvider } from "../fixtures/test-advice-provider.ts";

function capture(caseId = "advice-security-case"): DiagnosticCase {
  return createCaseFromText("HTTP 500\nAuthored private capture marker", {
    caseId, ownerId: "authored-owner-not-for-provider", recordedAt: "2026-11-14T00:00:00.000Z", occurredAt: null,
    environment: "Authored test environment", sourceLabel: "Authored local report", simulated: false, retention: "session",
  });
}
const replyFor = async (request: AdviceRequest): Promise<AdviceReply> => await createDeterministicAdviceProvider().suggest(request) as AdviceReply;

test("advice rejects executable object shapes, cycles and oversized output without invoking hooks or reflecting content", async () => {
  const value = capture();
  const before = structuredClone(value);
  const request = await buildAdviceRequest(value);
  let executions = 0;
  const accessor = await replyFor(request);
  Object.defineProperty(accessor, "explanations", { enumerable: true, get() { executions++; return []; } });
  const serializationHook = Object.assign(await replyFor(request), { toJSON() { executions++; return {}; } });
  const inherited = Object.assign(Object.create({ get hidden() { executions++; return true; } }) as Record<string, unknown>, await replyFor(request));
  const cyclic = Object.assign(await replyFor(request), { extra: null as unknown });
  cyclic.extra = cyclic;
  const poisoned = JSON.parse(JSON.stringify(await replyFor(request))) as Record<string, unknown>;
  Object.defineProperty(poisoned, "__proto__", { value: { polluted: true }, enumerable: true });
  const large = Object.assign(await replyFor(request), { extra: "private-reply-marker".repeat(ADVICE_LIMITS.replyBytes) });
  for (const output of [accessor, serializationHook, inherited, cyclic, poisoned, large]) {
    await assert.rejects(validateAdviceReply(value, request, output), error => {
      assert.ok(error instanceof TypeError);
      assert.equal(error.message.includes("private-reply-marker"), false);
      return true;
    });
  }
  assert.equal(executions, 0);
  assert.equal(Object.hasOwn(Object.prototype, "polluted"), false);
  assert.deepEqual(value, before);
});

test("asynchronous snapshot validation cannot run hooks installed after the output preflight", async () => {
  const value = capture();
  const request = await buildAdviceRequest(value);
  const output = await replyFor(request);
  let executions = 0;
  const pending = validateAdviceReply(value, request, output);
  Object.defineProperty(output, "explanations", { enumerable: true, get() { executions++; return []; } });
  Object.defineProperty(request, "observations", { enumerable: true, get() { executions++; return []; } });
  const result = await pending;
  assert.equal(result.status, "simulated-test");
  assert.equal(result.explanations.length, 1);
  assert.equal(executions, 0);
});

test("wrong-kind, cross-case and contradictory claims are rejected even when all fields have valid shapes", async () => {
  const value = capture();
  const request = await buildAdviceRequest(value);
  const other = await buildAdviceRequest(capture("other-case"));
  const valid = await replyFor(request);
  const changes: ((reply: AdviceReply) => void)[] = [
    reply => { reply.explanations[0]!.observationId = request.evidence[0]!.id; },
    reply => { reply.explanations[0]!.evidenceIds = [request.observations[0]!.id]; },
    reply => { reply.explanations[0]!.sourceIds = [request.evidence[0]!.id]; },
    reply => { reply.explanations[0]!.observationId = other.observations[0]!.id; },
    reply => { reply.explanations[0]!.httpStatus = 404; },
    reply => { reply.explanations[0]!.category = "javascript"; reply.explanations[0]!.code = "TypeError"; },
    reply => { reply.hypotheses[0]!.supports = [other.evidence[0]!.id]; },
    reply => { reply.hypotheses[0]!.refutes = [...reply.hypotheses[0]!.supports]; },
    reply => { reply.hypotheses[0]!.sourceIds = other.sourceIds; },
    reply => { reply.suggestedCheckIds = [other.allowedCheckIds[0]!]; },
    reply => { reply.unknowns = ["causality"]; },
  ];
  for (const change of changes) {
    const output = structuredClone(valid);
    change(output);
    await assert.rejects(validateAdviceReply(value, request, output), TypeError);
  }
  const response = await validateAdviceReply(value, request, valid);
  assert.equal(response.canonicalMutationAllowed, false);
  assert.equal(response.status, "simulated-test");
});

test("revoked and indirectly model-derived records cannot become eligible evidence or authorize checks", async () => {
  const original = capture();
  const request = await buildAdviceRequest(original);
  const output = await replyFor(request);
  const revoked = structuredClone(original);
  revoked.dataSources[0]!.revokedAt = "2026-11-14T00:01:00.000Z";
  const tainted = structuredClone(original);
  tainted.dataSources.push({ ...tainted.dataSources[0]!, id: "advice-model-source", kind: "model", origin: "model", epistemicState: "hypothesis" });
  tainted.evidence.push({ ...tainted.evidence[0]!, id: "advice-model-evidence", origin: "model", epistemicState: "hypothesis", sourceIds: ["advice-model-source"] });
  tainted.evidence[0]!.derivedFrom = [{ kind: "evidence", id: "advice-model-evidence" }];
  for (const value of [revoked, tainted]) {
    const projected = await buildAdviceRequest(value);
    assert.deepEqual(projected.evidence, []);
    assert.deepEqual(projected.observations, []);
    assert.deepEqual(projected.sourceIds, []);
    assert.deepEqual(projected.allowedCheckIds, []);
    assert.equal(getDeterministicAdvice(value).nextCheck, null);
    await assert.rejects(validateAdviceReply(value, request, output), TypeError);
    const forged = structuredClone(output);
    forged.snapshot = projected.snapshot;
    await assert.rejects(validateAdviceReply(value, projected, forged), TypeError);
  }
});

test("stale content with unchanged case timestamps fails closed after an asynchronous provider response", async () => {
  const value = capture();
  const before = structuredClone(value);
  let current = value;
  const harness = createAdviceTestHarness({ now: () => 0, provider: {
    mode: "test-only",
    async suggest(request) {
      current = structuredClone(value);
      current.evidence[0]!.content += "\nA later authored capture change with the same timestamp";
      return createDeterministicAdviceProvider().suggest(request);
    },
  } });
  const result = await harness.request(value, () => current);
  assert.equal(current.updatedAt, value.updatedAt);
  assert.equal(result.status, "fallback");
  if (result.status === "fallback") assert.equal(result.reason, "rejected-output");
  assert.deepEqual(value, before);
});

test("a provider mutating its request copy cannot rewrite case data or validate fabricated references", async () => {
  const value = capture();
  const before = structuredClone(value);
  const harness = createAdviceTestHarness({ now: () => 0, provider: {
    mode: "test-only",
    async suggest(request) {
      const text = JSON.stringify(request);
      assert.equal(text.includes(value.ownerId), false);
      assert.equal(text.includes("Authored private capture marker"), false);
      request.observations[0]!.httpStatus = 404;
      request.evidence[0]!.id = "fabricated-provider-reference";
      return createDeterministicAdviceProvider().suggest(request);
    },
  } });
  const result = await harness.request(value);
  assert.equal(result.status, "fallback");
  if (result.status === "fallback") assert.equal(result.reason, "rejected-output");
  assert.deepEqual(value, before);
});

test("invalid cases never execute getters or crash live-unavailable and deterministic UI paths", () => {
  let executions = 0;
  const malicious = { get schemaVersion() { executions++; throw new Error("private-invalid-case-marker"); } };
  const circular: Record<string, unknown> = {};
  circular["self"] = circular;
  for (const value of [null, [], malicious, circular, { schemaVersion: 99 }, "private-invalid-case-marker"]) {
    const fallback = getDeterministicAdvice(value);
    const live = requestLiveAdvice(value);
    assert.equal(fallback.status, "deterministic");
    assert.equal(fallback.nextCheck, null);
    assert.equal(live.status, "unavailable");
    assert.equal(live.nextCheck, null);
    assert.equal(JSON.stringify([fallback, live]).includes("private-invalid-case-marker"), false);
  }
  assert.equal(executions, 0);
});

test("concurrent requests and failed replies cannot evade the test provider budget", async () => {
  const value = capture();
  let release!: (output: unknown) => void;
  let started!: () => void;
  const entered = new Promise<void>(resolve => { started = resolve; });
  let calls = 0;
  const harness = createAdviceTestHarness({ now: () => 0, provider: {
    mode: "test-only",
    async suggest() {
      calls++;
      if (calls === 1) { started(); return await new Promise(resolve => { release = resolve; }); }
      return { private: "invalid-reply-marker" };
    },
  } });
  const first = harness.request(value);
  await entered;
  const concurrent = await harness.request(value);
  assert.equal(concurrent.status, "fallback");
  if (concurrent.status === "fallback") assert.equal(concurrent.reason, "rate-limited");
  assert.equal(calls, 1);
  release({ malformed: true });
  assert.equal((await first).status, "fallback");
  for (let index = 1; index < ADVICE_LIMITS.requestsPerWindow; index++) assert.equal((await harness.request(value)).status, "fallback");
  const limited = await harness.request(value);
  assert.equal(limited.status, "fallback");
  if (limited.status === "fallback") assert.equal(limited.reason, "rate-limited");
  assert.equal(calls, ADVICE_LIMITS.requestsPerWindow);
});
