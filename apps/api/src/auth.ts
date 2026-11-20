import { createHash, randomBytes } from "node:crypto";
import { configuredGoogleClientId, createGoogleCredentialVerifier, type GoogleCredentialVerifier, type VerifiedGoogleIdentity } from "./google-auth.ts";

export interface AuthPrincipal {
  kind: "guest" | "account";
  ownerId: string;
  expiresAt: string;
  displayName: string | null;
}
export interface AuthStatus {
  principal: AuthPrincipal | null;
  google: { configured: boolean; clientId: string | null };
  guestAvailable: boolean;
}
export interface AuthRuntimeOptions {
  googleClientId?: string;
  /** Constructor-only seams for tests; never selected by an HTTP/env flag. */
  verifyCredential?: GoogleCredentialVerifier;
  now?: () => number;
  verificationTimeoutMs?: number;
}
export interface SessionBinding { kind: "guest" | "account"; token: string }
export class AuthError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
    this.name = "AuthError";
  }
}

export const AUTH_BODY_BYTES = 16_384;
export const AUTH_LIMITS = Object.freeze({ challengeLifetimeMs: 120_000, windowMs: 60_000, challengesPerSession: 10, submissionsPerSession: 5,
  challengesGlobal: 120, submissionsGlobal: 30, concurrentVerifications: 2, trackedSessions: 1_024, pendingChallenges: 1_024 });
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const bindingKey = (session: SessionBinding) => hash(`${session.kind}\0${session.token}`);
interface Rate { startedAt: number; lastUsedAt: number; challenges: number; submissions: number; generation: number }
interface VerifiedAttempt { binding: string; rate: Rate; generation: number; expiresAt: number }

/** One runtime per mounted handler, shared across requests; restart expires challenges. */
export class AuthRuntime {
  readonly clientId: string | null;
  private readonly now: () => number;
  private readonly timeoutMs: number;
  private readonly rates = new Map<string, Rate>();
  private readonly challenges = new Map<string, { binding: string; expiresAt: number }>();
  private readonly verifiedAttempts = new WeakMap<VerifiedGoogleIdentity, VerifiedAttempt>();
  private globalRate: Rate;
  private activeVerifications = 0;
  private verifier: GoogleCredentialVerifier | undefined;

  constructor(options: AuthRuntimeOptions = {}) {
    this.clientId = configuredGoogleClientId(options.googleClientId);
    this.now = options.now ?? Date.now;
    this.timeoutMs = options.verificationTimeoutMs ?? 4_000;
    if (!Number.isInteger(this.timeoutMs) || this.timeoutMs < 1 || this.timeoutMs > 10_000) throw new TypeError("Invalid authentication timeout.");
    this.globalRate = { startedAt: this.now(), lastUsedAt: this.now(), challenges: 0, submissions: 0, generation: 0 };
    // A supplied test verifier does not enable authentication without config.
    this.verifier = this.clientId ? options.verifyCredential : undefined;
  }

  configuration(): AuthStatus["google"] { return { configured: this.clientId !== null, clientId: this.clientId }; }

  private available(): void {
    if (!this.clientId) throw new AuthError(503, "AUTH_UNAVAILABLE");
  }

  private rate(session: SessionBinding, kind: "challenges" | "submissions"): string {
    const now = this.now();
    for (const [key, value] of this.challenges) if (value.expiresAt <= now) this.challenges.delete(key);
    // Keep a binding generation through the longest possible challenge, even
    // when its rate window rolls over during verification or store publication.
    for (const [key, value] of this.rates) if (value.lastUsedAt + AUTH_LIMITS.challengeLifetimeMs <= now) this.rates.delete(key);
    if (this.globalRate.startedAt + AUTH_LIMITS.windowMs <= now) this.globalRate = { startedAt: now, lastUsedAt: now, challenges: 0, submissions: 0, generation: 0 };
    const key = bindingKey(session);
    let value = this.rates.get(key);
    if (!value) {
      if (this.rates.size >= AUTH_LIMITS.trackedSessions) throw new AuthError(429, "AUTH_RATE_LIMITED");
      value = { startedAt: now, lastUsedAt: now, challenges: 0, submissions: 0, generation: 0 };
      this.rates.set(key, value);
    }
    if (value.startedAt + AUTH_LIMITS.windowMs <= now) {
      value.startedAt = now;
      value.challenges = 0;
      value.submissions = 0;
    }
    value.lastUsedAt = now;
    const localLimit = kind === "challenges" ? AUTH_LIMITS.challengesPerSession : AUTH_LIMITS.submissionsPerSession;
    const globalLimit = kind === "challenges" ? AUTH_LIMITS.challengesGlobal : AUTH_LIMITS.submissionsGlobal;
    if (value[kind] >= localLimit || this.globalRate[kind] >= globalLimit) throw new AuthError(429, "AUTH_RATE_LIMITED");
    value[kind]++;
    this.globalRate[kind]++;
    return key;
  }

  challenge(session: SessionBinding): { nonce: string; expiresAt: string } {
    this.available();
    const binding = this.rate(session, "challenges");
    if (this.challenges.size >= AUTH_LIMITS.pendingChallenges) throw new AuthError(429, "AUTH_RATE_LIMITED");
    const nonce = randomBytes(32).toString("base64url");
    const expiresAt = this.now() + AUTH_LIMITS.challengeLifetimeMs;
    this.challenges.set(hash(nonce), { binding, expiresAt });
    return { nonce, expiresAt: new Date(expiresAt).toISOString() };
  }

  invalidate(session: SessionBinding): void {
    const binding = bindingKey(session);
    for (const [key, value] of this.challenges) if (value.binding === binding) this.challenges.delete(key);
    const rate = this.rates.get(binding);
    if (rate) rate.generation++;
  }

  /** Recheck after each store await, before publishing a new session cookie. */
  assertCurrent(session: SessionBinding, identity: VerifiedGoogleIdentity): void {
    const attempt = this.verifiedAttempts.get(identity);
    if (!attempt || attempt.binding !== bindingKey(session) || this.rates.get(attempt.binding) !== attempt.rate
      || attempt.rate.generation !== attempt.generation || attempt.expiresAt <= this.now()) throw new AuthError(409, "PRINCIPAL_CHANGED");
  }

  async verify(session: SessionBinding, credential: string, nonce: string): Promise<VerifiedGoogleIdentity> {
    this.available();
    const binding = this.rate(session, "submissions");
    if (this.activeVerifications >= AUTH_LIMITS.concurrentVerifications) throw new AuthError(429, "AUTH_BUSY");
    const key = hash(nonce);
    const challenge = this.challenges.get(key);
    if (!challenge || challenge.binding !== binding || challenge.expiresAt <= this.now()) throw new AuthError(401, "AUTH_REJECTED");
    // Consume synchronously, before any external await, including failed verification.
    this.challenges.delete(key);
    const rate = this.rates.get(binding)!;
    const generation = rate.generation;
    this.verifier ??= createGoogleCredentialVerifier(this.clientId!);
    this.activeVerifications++;
    const verification = Promise.resolve().then(() => this.verifier!(credential, nonce));
    // A timed-out verifier retains its slot until it actually settles. A hanging
    // external request therefore cannot create unbounded background requests.
    void verification.then(() => { this.activeVerifications--; }, () => { this.activeVerifications--; });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        verification,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new AuthError(503, "AUTH_UNAVAILABLE")), this.timeoutMs);
          timer.unref();
        }),
      ]);
      // Clone even a reused test-verifier value, so simultaneous attempts never
      // share their cancellation state. The weak map retains no settled token.
      const verified = { subject: result.subject, displayName: result.displayName };
      this.verifiedAttempts.set(verified, { binding, rate, generation, expiresAt: challenge.expiresAt });
      this.assertCurrent(session, verified);
      return verified;
    } catch (error) {
      if (error instanceof AuthError) throw error;
      throw new AuthError(401, "AUTH_REJECTED");
    } finally { if (timer) clearTimeout(timer); }
  }
}
