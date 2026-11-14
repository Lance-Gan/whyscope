/** Test fixtures only. This file is never imported by web/API production code. */
import {
  ADVICE_LIMITS, buildAdviceRequest, createAdviceRateLimiter, getDeterministicAdvice,
  validateAdviceReply, type AdviceProvider, type AdviceReply, type AdviceRequest,
} from "../../packages/diagnostic-core/src/advice.ts";

export function createDeterministicAdviceProvider(): AdviceProvider {
  return {
    mode: "test-only",
    async suggest(request: Readonly<AdviceRequest>): Promise<AdviceReply> {
      return {
        version: 1, snapshot: request.snapshot,
        explanations: request.observations.map(({ id, category, code, httpStatus, evidenceIds, sourceIds }) => ({ observationId: id, category, code, httpStatus, evidenceIds: [...evidenceIds], sourceIds: [...sourceIds] })),
        hypotheses: request.evidence[0] ? [{ kind: "unconfirmed-cause", status: "unresolved", supports: [request.evidence[0].id], refutes: [], sourceIds: [...request.evidence[0].sourceIds], checkIds: [...request.allowedCheckIds] }] : [],
        suggestedCheckIds: [...request.allowedCheckIds], unknowns: ["root-cause", "causality", "live-system-state"],
      };
    },
  };
}

export function createAdviceTestHarness({ provider, now, timeoutMs = ADVICE_LIMITS.timeoutMs }: { provider: AdviceProvider; now: () => number; timeoutMs?: number }) {
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > ADVICE_LIMITS.timeoutMs) throw new TypeError("Invalid test-provider timeout.");
  const limiter = createAdviceRateLimiter(now);
  return {
    async request(input: unknown, getCurrentCase: () => unknown = () => input) {
      const currentCase = (): unknown => { try { return getCurrentCase(); } catch { return null; } };
      const fallback = (reason: "rate-limited" | "invalid-request" | "provider-unavailable" | "provider-failed" | "timeout" | "rejected-output") => ({
        ...getDeterministicAdvice(currentCase()), status: "fallback" as const, reason, label: "Deterministic fallback; no provider output was accepted.",
      });
      if (provider.mode !== "test-only") return fallback("provider-unavailable");
      const release = limiter.acquire();
      if (!release) return fallback("rate-limited");
      let request: AdviceRequest;
      try { request = await buildAdviceRequest(input); }
      catch { release(); return fallback("invalid-request"); }
      // The provider receives an independent request copy, never canonical state.
      const pending = Promise.resolve().then(() => provider.suggest(structuredClone(request)));
      // A timed-out provider retains the concurrency slot until it actually settles.
      void pending.then(release, release);
      const timeout = Symbol("provider-timeout");
      let timer: ReturnType<typeof setTimeout> | undefined;
      let output: unknown;
      try {
        output = await Promise.race([pending, new Promise<typeof timeout>(resolve => { timer = setTimeout(() => resolve(timeout), timeoutMs); })]);
      } catch { return fallback("provider-failed"); }
      finally { clearTimeout(timer); }
      if (output === timeout) return fallback("timeout");
      try { return await validateAdviceReply(currentCase(), request, output); }
      catch { return fallback("rejected-output"); }
    },
  };
}
