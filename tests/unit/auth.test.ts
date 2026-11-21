import assert from "node:assert/strict";
import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { test } from "node:test";
import { OAuth2Client } from "google-auth-library";
import { AUTH_LIMITS, AuthError, AuthRuntime, type SessionBinding } from "../../apps/api/src/auth.ts";
import { configuredGoogleClientId, createGoogleCredentialVerifier } from "../../apps/api/src/google-auth.ts";

const clientId = "authored-local-test.apps.googleusercontent.com";
const guest: SessionBinding = { kind: "guest", token: "a".repeat(64) };
const accepted = { subject: "authored-subject", displayName: "Authored test account" };
const errorCode = (code: string) => (error: unknown) => error instanceof AuthError && error.code === code;

test("missing or invalid Google configuration disables challenges and even an injected verifier", async () => {
  let calls = 0;
  for (const googleClientId of [undefined, "", "https://untrusted.invalid/client", " client.apps.googleusercontent.com", "client.apps.googleusercontent.com\n"]) {
    const runtime = new AuthRuntime({ googleClientId, verifyCredential: async () => { calls++; return accepted; } });
    assert.deepEqual(runtime.configuration(), { configured: false, clientId: null });
    assert.throws(() => runtime.challenge(guest), errorCode("AUTH_UNAVAILABLE"));
    await assert.rejects(runtime.verify(guest, "private-credential", "nonce"), errorCode("AUTH_UNAVAILABLE"));
  }
  assert.equal(calls, 0);
  assert.equal(configuredGoogleClientId(clientId), clientId);
});

test("a challenge is opaque, session-typed, single use, and failed foreign use does not consume its owner's challenge", async () => {
  const received: string[] = [];
  const runtime = new AuthRuntime({ googleClientId: clientId, verifyCredential: async (_credential, nonce) => { received.push(nonce); return accepted; } });
  const challenge = runtime.challenge(guest);
  assert.match(challenge.nonce, /^[A-Za-z0-9_-]{43}$/);
  assert.ok(Date.parse(challenge.expiresAt) > Date.now());
  await assert.rejects(runtime.verify({ ...guest, token: "b".repeat(64) }, "token", challenge.nonce), errorCode("AUTH_REJECTED"));
  await assert.rejects(runtime.verify({ ...guest, kind: "account" }, "token", challenge.nonce), errorCode("AUTH_REJECTED"));
  assert.deepEqual(await runtime.verify(guest, "token", challenge.nonce), accepted);
  await assert.rejects(runtime.verify(guest, "token", challenge.nonce), errorCode("AUTH_REJECTED"));
  assert.deepEqual(received, [challenge.nonce]);
});

test("expiry, runtime restart, and explicit invalidation reject pending challenges", async () => {
  let now = Date.now();
  const options = { googleClientId: clientId, now: () => now, verifyCredential: async () => accepted };
  const runtime = new AuthRuntime(options);
  const expired = runtime.challenge(guest);
  now += AUTH_LIMITS.challengeLifetimeMs;
  await assert.rejects(runtime.verify(guest, "token", expired.nonce), errorCode("AUTH_REJECTED"));
  const restarted = runtime.challenge(guest);
  await assert.rejects(new AuthRuntime(options).verify(guest, "token", restarted.nonce), errorCode("AUTH_REJECTED"));
  const invalidated = runtime.challenge(guest);
  runtime.invalidate(guest);
  await assert.rejects(runtime.verify(guest, "token", invalidated.nonce), errorCode("AUTH_REJECTED"));
});

test("concurrent nonce replay reaches the verifier once and failures never disclose its exception", async () => {
  let calls = 0;
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  const runtime = new AuthRuntime({ googleClientId: clientId, verifyCredential: async () => { calls++; await wait; return accepted; } });
  const { nonce } = runtime.challenge(guest);
  const first = runtime.verify(guest, "private-token", nonce);
  await assert.rejects(runtime.verify(guest, "private-token", nonce), errorCode("AUTH_REJECTED"));
  release();
  assert.deepEqual(await first, accepted);
  assert.equal(calls, 1);
  const rejecting = new AuthRuntime({ googleClientId: clientId, verifyCredential: async () => { throw new Error("private-token-and-claims"); } });
  const rejected = rejecting.challenge(guest);
  await assert.rejects(rejecting.verify(guest, "private-token", rejected.nonce), error => {
    assert.equal(String(error).includes("private-token"), false);
    return errorCode("AUTH_REJECTED")(error);
  });
  await assert.rejects(rejecting.verify(guest, "private-token", rejected.nonce), errorCode("AUTH_REJECTED"));
});

test("logout invalidates consumed in-flight attempts and already verified results awaiting session publication", async () => {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const runtime = new AuthRuntime({ googleClientId: clientId, verifyCredential: async () => { await held; return accepted; } });
  const challenge = runtime.challenge(guest);
  const pending = runtime.verify(guest, "token", challenge.nonce);
  runtime.invalidate(guest);
  release();
  await assert.rejects(pending, errorCode("PRINCIPAL_CHANGED"));
  const next = runtime.challenge(guest);
  const verified = await runtime.verify(guest, "token", next.nonce);
  runtime.assertCurrent(guest, verified);
  runtime.invalidate(guest);
  assert.throws(() => runtime.assertCurrent(guest, verified), errorCode("PRINCIPAL_CHANGED"));
});

test("challenge and credential limits bound each session and the global request window", async () => {
  let now = Date.now();
  const runtime = new AuthRuntime({ googleClientId: clientId, now: () => now, verifyCredential: async () => accepted });
  for (let i = 0; i < AUTH_LIMITS.challengesPerSession; i++) runtime.challenge(guest);
  assert.throws(() => runtime.challenge(guest), errorCode("AUTH_RATE_LIMITED"));
  for (let i = 0; i < AUTH_LIMITS.submissionsPerSession; i++) await assert.rejects(runtime.verify(guest, "token", "unknown"), errorCode("AUTH_REJECTED"));
  await assert.rejects(runtime.verify(guest, "token", "unknown"), errorCode("AUTH_RATE_LIMITED"));
  now += AUTH_LIMITS.windowMs;
  assert.ok(runtime.challenge(guest).nonce);
  const global = new AuthRuntime({ googleClientId: clientId, verifyCredential: async () => accepted });
  for (let i = 0; i < AUTH_LIMITS.challengesGlobal; i++) global.challenge({ kind: "guest", token: `session-${i}` });
  assert.throws(() => global.challenge({ kind: "guest", token: "new-session" }), errorCode("AUTH_RATE_LIMITED"));
  const submissions = new AuthRuntime({ googleClientId: clientId, verifyCredential: async () => accepted });
  for (let i = 0; i < AUTH_LIMITS.submissionsGlobal; i++) await assert.rejects(submissions.verify({ kind: "guest", token: `session-${i}` }, "token", "unknown"), errorCode("AUTH_REJECTED"));
  await assert.rejects(submissions.verify(guest, "token", "unknown"), errorCode("AUTH_RATE_LIMITED"));
});

test("verification timeout retains concurrency slots until background verification actually settles", async () => {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const runtime = new AuthRuntime({ googleClientId: clientId, verificationTimeoutMs: 10, verifyCredential: async () => { await held; return accepted; } });
  const a = runtime.challenge(guest), b = runtime.challenge(guest), c = runtime.challenge(guest);
  // This test timer also keeps the event loop alive while the timeout is unref'd.
  const releaseTimer = setTimeout(release, 100);
  try {
    await Promise.all([a, b].map(challenge => assert.rejects(runtime.verify(guest, "token", challenge.nonce), errorCode("AUTH_UNAVAILABLE"))));
    await assert.rejects(runtime.verify(guest, "token", c.nonce), errorCode("AUTH_BUSY"));
    release();
    await held;
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.deepEqual(await runtime.verify(guest, "token", c.nonce), accepted);
  } finally { clearTimeout(releaseTimer); release(); }
});

const keyOne = generateKeyPairSync("rsa", { modulusLength: 2048 });
const keyTwo = generateKeyPairSync("rsa", { modulusLength: 2048 });
function signedToken(changes: Record<string, unknown> = {}, key: KeyObject = keyOne.privateKey, kid = "first", algorithm = "RS256"): string {
  const now = Math.floor(Date.now() / 1_000);
  const payload = { iss: "https://accounts.google.com", aud: clientId, sub: "authored-google-subject", name: "Authored local identity", iat: now - 1, exp: now + 120, nonce: "authored-nonce", ...changes };
  const encoded = [JSON.stringify({ alg: algorithm, kid, typ: "JWT" }), JSON.stringify(payload)].map(value => Buffer.from(value).toString("base64url")).join(".");
  return `${encoded}.${sign("RSA-SHA256", Buffer.from(encoded), key).toString("base64url")}`;
}
function localVerifier() {
  const client = new OAuth2Client({ clientId });
  let calls = 0;
  let unavailable = false;
  let certificates: Record<string, string> = { first: keyOne.publicKey.export({ type: "spki", format: "pem" }).toString() };
  client.getFederatedSignonCertsAsync = async () => {
    calls++;
    if (unavailable) throw new Error("authored-key-fetch-private-error");
    return { certs: certificates, format: "PEM" as Awaited<ReturnType<OAuth2Client["getFederatedSignonCertsAsync"]>>["format"] };
  };
  return { verify: createGoogleCredentialVerifier(clientId, { client }), calls: () => calls,
    fail: () => { unavailable = true; },
    rotate: () => { certificates = { second: keyTwo.publicKey.export({ type: "spki", format: "pem" }).toString() }; } };
}

test("official Google library validates locally signed tokens and refreshed signing keys without external requests", async () => {
  const local = localVerifier();
  assert.deepEqual(await local.verify(signedToken({ email: "first@example.invalid" }), "authored-nonce"), { subject: "authored-google-subject", displayName: "Authored local identity" });
  assert.equal((await local.verify(signedToken({ email: "changed@example.invalid" }), "authored-nonce")).subject, "authored-google-subject");
  local.rotate();
  await assert.rejects(local.verify(signedToken(), "authored-nonce"), /could not be verified/);
  assert.equal((await local.verify(signedToken({}, keyTwo.privateKey, "second"), "authored-nonce")).subject, "authored-google-subject");
  assert.equal(local.calls(), 4);
  local.fail();
  await assert.rejects(local.verify(signedToken({}, keyTwo.privateKey, "second"), "authored-nonce"), error => {
    assert.doesNotMatch(String(error), /private-error|eyJ/);
    return true;
  });
});

test("official verification rejects tampering, unsigned tokens, wrong claims, expiry and absent or wrong nonce", async () => {
  const local = localVerifier();
  const good = signedToken();
  const parts = good.split(".");
  const tampered = `${parts[0]}.${Buffer.from(JSON.stringify({ sub: "attacker" })).toString("base64url")}.${parts[2]}`;
  const now = Math.floor(Date.now() / 1_000);
  const invalid = [tampered, `${parts[0]}.${parts[1]}.`, signedToken({}, keyTwo.privateKey), signedToken({}, keyOne.privateKey, "first", "none"),
    ...[{ aud: "other-client" }, { iss: "https://untrusted.invalid" }, { exp: now - 1 }, { exp: String(now + 60) },
      { sub: undefined }, { sub: "bad subject" }, { nonce: undefined }, { nonce: "wrong-nonce" }, { iat: now + 90 }].map(changes => signedToken(changes))];
  for (const token of invalid) await assert.rejects(local.verify(token, "authored-nonce"), error => {
    assert.equal(String(error).includes(token), false);
    return /could not be verified/.test(String(error));
  });
});
