import assert from "node:assert/strict";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { AUTH_BODY_BYTES, type AuthRuntimeOptions, type AuthStatus } from "../../apps/api/src/auth.ts";
import { ACCOUNT_COOKIE_NAME, EXPECTED_OWNER_HEADER, SESSION_COOKIE_NAME, startApiServer } from "../../apps/api/src/server.ts";
import { FileCaseStore, type HistoryMigrationResult, type HistoryQuery, type HistorySearchResult, type StoredCase } from "../../apps/api/src/store.ts";
import { type DiagnosticCase, type DiagnosticReport } from "../../packages/diagnostic-core/src/index.ts";
import { createRecognizedCaseFixture } from "../fixtures/recognized-case.ts";

const clientId = "authored-local-tests.apps.googleusercontent.com";
const query: HistoryQuery = { query: "", status: null, epistemicState: null, sourceKind: null, cursor: null, limit: 50 };
interface Result { status: number; headers: IncomingHttpHeaders; body: unknown; text: string }
interface Options { cookie?: string; json?: unknown; raw?: string | Buffer; headers?: Record<string, string | string[] | undefined> }
interface Harness { directory: string; store: FileCaseStore; api: Awaited<ReturnType<typeof startApiServer>> }
interface Identity { cookie: string; ownerId: string }

/** These constructor-injected identities are authored tests, never live Google outcomes. */
const testAuth: AuthRuntimeOptions = { googleClientId: clientId, verifyCredential: async (credential, nonce) => {
  const value = JSON.parse(credential) as { subject?: string; nonce?: string };
  if (typeof value.subject !== "string" || value.nonce !== nonce) throw new Error("authored-invalid-credential");
  return { subject: value.subject, displayName: "Authored test account" };
} };

async function harness(t: TestContext, auth: AuthRuntimeOptions = testAuth): Promise<Harness> {
  const directory = await mkdtemp(join(tmpdir(), "whyscope-auth-api-test-"));
  const store = await FileCaseStore.open(directory, auth.now ? { now: auth.now } : {});
  let api: Harness["api"];
  try { api = await startApiServer({ store, auth }); }
  catch (error) { await store.close(); await rm(directory, { recursive: true, force: true }); throw error; }
  const h = { directory, store, api };
  t.after(async () => { await h.api.close(); await h.store.close(); await rm(directory, { recursive: true, force: true }); });
  return h;
}

async function request(h: Harness, method: string, path: string, options: Options = {}): Promise<Result> {
  const headers: Record<string, string | string[]> = {};
  if (["POST", "PUT", "DELETE"].includes(method)) { headers.Origin = h.api.origin; headers["Content-Type"] = "application/json"; }
  if (options.cookie) headers.Cookie = options.cookie;
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    const previous = Object.keys(headers).find(key => key.toLowerCase() === name.toLowerCase());
    if (previous) delete headers[previous];
    if (value !== undefined) headers[name] = value;
  }
  const data = options.raw ?? (options.json === undefined ? undefined : JSON.stringify(options.json));
  if (data !== undefined && !Object.keys(headers).some(name => ["content-length", "transfer-encoding"].includes(name.toLowerCase()))) {
    headers["Content-Length"] = String(Buffer.byteLength(data));
  }
  return new Promise<Result>((resolve, reject) => {
    const outgoing = httpRequest({ hostname: "127.0.0.1", port: new URL(h.api.origin).port, method, path, headers }, response => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("error", reject);
      response.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve({ status: response.statusCode ?? 0, headers: response.headers, text, body: text ? JSON.parse(text) as unknown : undefined });
      });
    });
    outgoing.on("error", reject);
    outgoing.end(data);
  });
}

const owned = (identity: Identity) => ({ cookie: identity.cookie, headers: { [EXPECTED_OWNER_HEADER]: identity.ownerId } });
const cookieValue = (result: Result, name: string): string => {
  const value = result.headers["set-cookie"]?.find(cookie => cookie.startsWith(`${name}=`));
  assert.ok(value, `Expected ${name} cookie`);
  return value.split(";")[0]!;
};
async function guest(h: Harness): Promise<Identity> {
  const result = await request(h, "POST", "/api/session", { json: {} });
  assert.equal(result.status, 201, result.text);
  assert.deepEqual(Object.keys(result.body as object).sort(), ["expiresAt", "ownerId"]);
  return { cookie: cookieValue(result, SESSION_COOKIE_NAME), ownerId: (result.body as { ownerId: string }).ownerId };
}
async function challenge(h: Harness, identity: Identity): Promise<string> {
  const result = await request(h, "POST", "/api/auth/google/challenge", { ...owned(identity), json: {} });
  assert.equal(result.status, 200, result.text);
  return (result.body as { nonce: string }).nonce;
}
async function login(h: Harness, identity: Identity, subject = "authored-subject-a"): Promise<Identity & { status: AuthStatus }> {
  const nonce = await challenge(h, identity);
  const result = await request(h, "POST", "/api/auth/google", { ...owned(identity), json: { credential: JSON.stringify({ subject, nonce }), nonce } });
  assert.equal(result.status, 200, result.text);
  const status = result.body as AuthStatus;
  assert.equal(status.principal?.kind, "account");
  const retainedGuest = identity.cookie.split("; ").find(cookie => cookie.startsWith(`${SESSION_COOKIE_NAME}=`));
  return { cookie: [retainedGuest, cookieValue(result, ACCOUNT_COOKIE_NAME)].filter(Boolean).join("; "), ownerId: status.principal!.ownerId, status };
}
function caseFor(identity: Identity, id: string): DiagnosticCase {
  const value = createRecognizedCaseFixture("HTTP 500\nAuthored raw-only detail: private-capture-marker");
  value.id = id;
  value.ownerId = identity.ownerId;
  for (const collection of [value.dataSources, value.observations, value.evidence, value.relations, value.hypotheses, value.steps, value.stepResults, value.verifications]) {
    for (const entity of collection) { entity.caseId = id; entity.ownerId = identity.ownerId; }
  }
  for (const source of value.dataSources) source.retention = "until-deleted";
  return value;
}
async function save(h: Harness, identity: Identity, id: string): Promise<DiagnosticCase> {
  const value = caseFor(identity, id);
  const result = await request(h, "POST", "/api/cases", { ...owned(identity), json: value });
  assert.equal(result.status, 201, result.text);
  assert.deepEqual(result.body, { case: value, revision: 1 });
  return value;
}
function safeResponse(result: Result, privateValues: string[] = []): void {
  assert.equal(result.headers["cache-control"], "no-store");
  assert.equal(result.headers["x-content-type-options"], "nosniff");
  assert.equal(result.headers["access-control-allow-origin"], undefined);
  for (const value of privateValues) assert.equal(result.text.includes(value), false, `Private value reflected in response`);
}

test("Google-disabled API keeps guest history usable and never invokes an injected verifier", async t => {
  let calls = 0;
  const h = await harness(t, { verifyCredential: async () => { calls++; throw new Error(); } });
  const initial = await request(h, "GET", "/api/auth");
  assert.deepEqual(initial.body, { principal: null, google: { configured: false, clientId: null }, guestAvailable: false });
  const identity = await guest(h);
  const status = (await request(h, "GET", "/api/auth", { cookie: identity.cookie })).body as AuthStatus;
  assert.equal(status.principal?.kind, "guest");
  assert.equal(status.principal?.ownerId, identity.ownerId);
  assert.equal(status.guestAvailable, true);
  const value = await save(h, identity, "case-guest-without-google");
  const listed = await request(h, "POST", "/api/history/search", { ...owned(identity), json: query });
  assert.equal(listed.status, 200);
  assert.deepEqual((listed.body as HistorySearchResult).items.map(item => item.id), [value.id]);
  for (const [path, json] of [["/api/auth/google/challenge", {}], ["/api/auth/google", { credential: "authored-private-token", nonce: "a".repeat(43) }]] as const) {
    const result = await request(h, "POST", path, { ...owned(identity), json });
    assert.equal(result.status, 503, result.text);
    safeResponse(result, ["authored-private-token", h.directory]);
  }
  assert.equal(calls, 0);
  assert.equal((await request(h, "GET", `/api/cases/${value.id}`, { cookie: identity.cookie })).status, 200, "legacy guest read remains compatible");
});

test("verified account session rotation preserves guest access, legacy payloads, and durable identity", async t => {
  const h = await harness(t);
  const anonymous = await guest(h);
  const guestCase = await save(h, anonymous, "case-retained-guest");
  const account = await login(h, anonymous);
  assert.notEqual(account.ownerId, anonymous.ownerId);
  assert.equal(account.status.guestAvailable, true);
  assert.equal(account.status.google.clientId, clientId);
  assert.equal(account.status.principal?.displayName, "Authored test account");
  const current = await request(h, "GET", "/api/session", { cookie: account.cookie });
  assert.deepEqual(current.body, { ownerId: account.ownerId, expiresAt: account.status.principal!.expiresAt });
  safeResponse(current, [account.cookie, "authored-subject-a"]);
  const posted = await request(h, "POST", "/api/session", { cookie: account.cookie, json: {} });
  assert.deepEqual(posted.body, current.body);
  assert.equal(posted.headers["set-cookie"], undefined, "session bootstrap must not replace retained guest access");
  const privateCase = await save(h, account, "case-durable-account");
  const rotated = await login(h, account);
  assert.equal(rotated.ownerId, account.ownerId);
  assert.notEqual(rotated.cookie, account.cookie);
  assert.equal((await request(h, "GET", `/api/cases/${privateCase.id}`, owned(account))).status, 409, "revoked account cookie falls back only to separately valid guest, so old expected owner rejects");
  assert.equal((await request(h, "GET", `/api/cases/${privateCase.id}`, owned(rotated))).status, 200);
  await h.api.close();
  await h.store.close();
  h.store = await FileCaseStore.open(h.directory);
  h.api = await startApiServer({ store: h.store, auth: testAuth });
  assert.equal((await request(h, "GET", `/api/cases/${privateCase.id}`, owned(rotated))).status, 200);
  const logout = await request(h, "POST", "/api/auth/logout", { ...owned(rotated), json: {} });
  assert.equal(logout.status, 204);
  assert.ok(logout.headers["set-cookie"]?.some(value => value.startsWith(`${ACCOUNT_COOKIE_NAME}=`) && value.includes("Max-Age=0")));
  assert.equal((await request(h, "GET", `/api/cases/${privateCase.id}`, owned(rotated))).status, 409);
  assert.equal((await request(h, "GET", `/api/cases/${guestCase.id}`, owned(anonymous))).status, 200);
  const returned = await login(h, anonymous);
  assert.equal(returned.ownerId, account.ownerId);
  assert.equal((await request(h, "GET", `/api/cases/${privateCase.id}`, owned(returned))).status, 200);
});

test("expected-owner preconditions prevent reads, reports and mutations under a changed cookie principal", async t => {
  const h = await harness(t);
  const a = await login(h, await guest(h), "authored-account-a");
  const b = await login(h, await guest(h), "authored-account-b");
  const first = await save(h, a, "case-shared-id");
  await save(h, b, first.id);
  const wrong = { cookie: b.cookie, headers: { [EXPECTED_OWNER_HEADER]: a.ownerId } };
  for (const [method, path, json, extra] of [
    ["GET", `/api/cases/${first.id}`, undefined, {}],
    ["GET", `/api/cases/${first.id}/report`, undefined, {}],
    ["PUT", `/api/cases/${first.id}`, { case: first, revision: 1 }, {}],
    ["DELETE", `/api/cases/${first.id}`, {}, { "If-Match": '"1"' }],
    ["POST", "/api/cases", first, {}],
    ["POST", "/api/history/search", query, {}],
    ["POST", "/api/auth/logout", {}, {}],
  ] as const) {
    const result = await request(h, method, path, { ...wrong, json, headers: { ...wrong.headers, ...extra } });
    assert.equal(result.status, 409, `${method} ${path}: ${result.text}`);
    assert.equal((result.body as { error: { code: string } }).error.code, "PRINCIPAL_CHANGED");
  }
  for (const path of [`/api/cases/${first.id}`, `/api/cases/${first.id}/report`]) {
    assert.equal((await request(h, "GET", path, { cookie: a.cookie })).status, 400);
    assert.equal((await request(h, "GET", path, owned(a))).status, 200);
  }
  assert.deepEqual((await request(h, "GET", `/api/cases/${first.id}`, owned(a))).body, { case: first, revision: 1 });
  assert.equal((await request(h, "GET", `/api/cases/${first.id}`, { cookie: a.cookie, headers: { [EXPECTED_OWNER_HEADER]: [a.ownerId, a.ownerId] } })).status, 400);
});

test("new routes retain exact Host/Origin, fetch-site, JSON, method and bounded-body protections", async t => {
  const h = await harness(t);
  const identity = await guest(h);
  const targets = ["/api/auth/google/challenge", "/api/auth/google", "/api/auth/logout", "/api/history/search", "/api/history/guest/search", "/api/history/migrate"];
  for (const path of targets) {
    for (const [headers, status] of [
      [{ Origin: undefined }, 403], [{ Origin: "https://untrusted.invalid" }, 403], [{ Host: "untrusted.invalid" }, 403],
      [{ "Sec-Fetch-Site": "cross-site" }, 403], [{ "Sec-Fetch-Site": "same-site" }, 403],
      [{ "Content-Type": "text/plain" }, 415], [{ "Content-Encoding": "gzip" }, 415],
    ] as const) {
      const result = await request(h, "POST", path, { ...owned(identity), json: {}, headers: { ...owned(identity).headers, ...headers } });
      assert.equal(result.status, status, `${path}: ${result.text}`);
      safeResponse(result);
    }
    assert.equal((await request(h, "POST", path, { ...owned(identity), raw: "x".repeat(AUTH_BODY_BYTES + 1) })).status, 413);
    assert.equal((await request(h, "GET", path, owned(identity))).status, 405);
    assert.equal((await request(h, "POST", `${path}?owner=foreign`, { ...owned(identity), json: {} })).status, 400);
  }
  assert.equal((await request(h, "POST", "/api/auth/google/challenge", { cookie: identity.cookie, json: {} })).status, 400);
  assert.equal((await request(h, "POST", "/api/history/search", { cookie: identity.cookie, json: query })).status, 400);
});

test("nonce validation rejects replay, wrong session, changed claims, expiry and unexpected fields without exposing credentials", async t => {
  let now = Date.now();
  const h = await harness(t, { ...testAuth, now: () => now });
  const a = await guest(h), b = await guest(h);
  const nonce = await challenge(h, a);
  const credential = JSON.stringify({ subject: "authored-private-subject", nonce });
  const foreign = await request(h, "POST", "/api/auth/google", { ...owned(b), json: { credential, nonce } });
  assert.equal(foreign.status, 401);
  const malformed = [null, [], {}, { credential, nonce, ownerId: a.ownerId }, { credential, nonce: false }, { credential: "x".repeat(12_001), nonce }];
  for (const json of malformed) {
    const result = await request(h, "POST", "/api/auth/google", { ...owned(a), json });
    assert.equal(result.status, 400);
    safeResponse(result, [credential, h.directory]);
  }
  const accepted = await request(h, "POST", "/api/auth/google", { ...owned(a), json: { credential, nonce } });
  assert.equal(accepted.status, 200);
  const replay = await request(h, "POST", "/api/auth/google", { ...owned(a), json: { credential, nonce } });
  assert.equal(replay.status, 401);
  safeResponse(replay, [credential, "authored-private-subject", nonce]);
  const expired = await challenge(h, b);
  now += 120_000;
  assert.equal((await request(h, "POST", "/api/auth/google", { ...owned(b), json: { credential, nonce: expired } })).status, 401);
  const changed = await challenge(h, b);
  assert.equal((await request(h, "POST", "/api/auth/google", { ...owned(b), json: { credential, nonce: changed } })).status, 401);
  assert.equal((await request(h, "POST", "/api/auth/google", { ...owned(b), json: { credential: JSON.stringify({ subject: "authored", nonce: changed }), nonce: changed } })).status, 401, "failed verification consumed the nonce");
});

test("handler runtime persists across requests and applies session rate limits", async t => {
  const h = await harness(t);
  const identity = await guest(h);
  for (let i = 0; i < 10; i++) await challenge(h, identity);
  assert.equal((await request(h, "POST", "/api/auth/google/challenge", { ...owned(identity), json: {} })).status, 429);
  for (let i = 0; i < 5; i++) assert.equal((await request(h, "POST", "/api/auth/google", { ...owned(identity), json: { credential: "private", nonce: "x".repeat(43) } })).status, 401);
  assert.equal((await request(h, "POST", "/api/auth/google", { ...owned(identity), json: { credential: "private", nonce: "x".repeat(43) } })).status, 429);
});

test("guest and account session cookies are non-interchangeable and invalid account cookies clear safely", async t => {
  const h = await harness(t);
  const anonymous = await guest(h);
  const account = await login(h, anonymous);
  const guestToken = anonymous.cookie.split("=")[1]!;
  const accountToken = account.cookie.split("; ").find(value => value.startsWith(`${ACCOUNT_COOKIE_NAME}=`))!.split("=")[1]!;
  assert.equal((await request(h, "GET", "/api/session", { cookie: `${SESSION_COOKIE_NAME}=${accountToken}` })).status, 401);
  const invalid = await request(h, "GET", "/api/auth", { cookie: `${ACCOUNT_COOKIE_NAME}=${guestToken}` });
  assert.equal((invalid.body as AuthStatus).principal, null);
  assert.ok(invalid.headers["set-cookie"]?.[0]?.includes("Max-Age=0"));
  const duplicate = `${account.cookie}; ${ACCOUNT_COOKIE_NAME}=${accountToken}`;
  assert.equal((await request(h, "GET", "/api/auth", { cookie: duplicate })).status, 401);
  const deleted = await request(h, "DELETE", "/api/session", { ...owned(account), json: {} });
  assert.equal(deleted.status, 409, "legacy guest deletion cannot silently delete an active account or retained guest");
  assert.equal((await request(h, "GET", "/api/session", { cookie: anonymous.cookie })).status, 200);
});

test("account expiry restores only an independently valid guest and rejects the former account owner", async t => {
  let now = Date.now();
  const h = await harness(t, { ...testAuth, now: () => now });
  const account = await login(h, await guest(h));
  const privateCase = await save(h, account, "case-expired-account");
  now += 29 * 24 * 60 * 60 * 1_000;
  const freshGuest = await guest(h);
  const guestCase = await save(h, freshGuest, "case-still-valid-guest");
  now += 2 * 24 * 60 * 60 * 1_000;
  const accountCookie = account.cookie.split("; ").find(value => value.startsWith(`${ACCOUNT_COOKIE_NAME}=`))!;
  const cookies = `${freshGuest.cookie}; ${accountCookie}`;
  const current = await request(h, "GET", "/api/auth", { cookie: cookies });
  assert.equal((current.body as AuthStatus).principal?.ownerId, freshGuest.ownerId);
  assert.equal((current.body as AuthStatus).principal?.kind, "guest");
  assert.ok(current.headers["set-cookie"]?.some(value => value.startsWith(`${ACCOUNT_COOKIE_NAME}=`) && value.includes("Max-Age=0")));
  const stale = await request(h, "GET", `/api/cases/${privateCase.id}`, { cookie: cookies, headers: { [EXPECTED_OWNER_HEADER]: account.ownerId } });
  assert.equal(stale.status, 409);
  safeResponse(stale, [privateCase.evidence[0]!.content, account.ownerId]);
  assert.equal((await request(h, "GET", `/api/cases/${privateCase.id}`, owned(freshGuest))).status, 404);
  assert.equal((await request(h, "GET", `/api/cases/${guestCase.id}`, owned(freshGuest))).status, 200);
});

test("a concurrent account logout prevents a delayed credential response from recreating the session", async t => {
  let hold = false;
  let reached!: () => void, release!: () => void;
  const entering = new Promise<void>(resolve => { reached = resolve; });
  const held = new Promise<void>(resolve => { release = resolve; });
  const h = await harness(t, { ...testAuth, verifyCredential: async (credential, nonce) => {
    if (hold) { reached(); await held; }
    return testAuth.verifyCredential!(credential, nonce);
  } });
  const account = await login(h, await guest(h));
  hold = true;
  const nonce = await challenge(h, account);
  const pending = request(h, "POST", "/api/auth/google", { ...owned(account), json: { credential: JSON.stringify({ subject: "authored-next", nonce }), nonce } });
  await entering;
  assert.equal((await request(h, "POST", "/api/auth/logout", { ...owned(account), json: {} })).status, 204);
  release();
  const rejected = await pending;
  assert.equal(rejected.status, 409);
  assert.equal(rejected.headers["set-cookie"], undefined);
  assert.equal(((await request(h, "GET", "/api/auth", { cookie: account.cookie })).body as AuthStatus).principal?.kind, "guest");
});

test("guest logout cancels an in-flight sign-in and requires a fresh challenge before a later login", async t => {
  let reached!: () => void, release!: () => void;
  const entering = new Promise<void>(resolve => { reached = resolve; });
  const held = new Promise<void>(resolve => { release = resolve; });
  const h = await harness(t, { ...testAuth, verifyCredential: async (credential, nonce) => {
    reached();
    await held;
    return testAuth.verifyCredential!(credential, nonce);
  } });
  const anonymous = await guest(h);
  const nonce = await challenge(h, anonymous);
  const credential = JSON.stringify({ subject: "authored-cancelled-subject", nonce });
  const pending = request(h, "POST", "/api/auth/google", { ...owned(anonymous), json: { credential, nonce } });
  await entering;
  const logout = await request(h, "POST", "/api/auth/logout", { ...owned(anonymous), json: {} });
  assert.equal(logout.status, 204);
  release();
  const rejected = await pending;
  assert.equal(rejected.status, 409, rejected.text);
  assert.equal(rejected.headers["set-cookie"], undefined);
  const status = (await request(h, "GET", "/api/auth", { cookie: anonymous.cookie })).body as AuthStatus;
  assert.equal(status.principal?.kind, "guest");
  assert.equal(status.principal?.ownerId, anonymous.ownerId);
  assert.equal((await request(h, "POST", "/api/auth/google", { ...owned(anonymous), json: { credential, nonce } })).status, 401);
  const subsequent = await login(h, anonymous, "authored-after-explicit-retry");
  assert.equal(subsequent.status.principal?.kind, "account");
});

test("logout racing session publication revokes the issued token before any account cookie is returned", async t => {
  const h = await harness(t);
  const anonymous = await guest(h);
  let published!: () => void, release!: () => void;
  const publishing = new Promise<void>(resolve => { published = resolve; });
  const held = new Promise<void>(resolve => { release = resolve; });
  const actualSignIn = h.store.signInGoogle.bind(h.store);
  let issuedToken = "";
  // Pause the actual private-store result after issuance, not a runtime login bypass.
  h.store.signInGoogle = async (...args) => {
    const issued = await actualSignIn(...args);
    issuedToken = issued.token;
    published();
    await held;
    return issued;
  };
  const nonce = await challenge(h, anonymous);
  const pending = request(h, "POST", "/api/auth/google", { ...owned(anonymous), json: { credential: JSON.stringify({ subject: "authored-publication-race", nonce }), nonce } });
  await publishing;
  assert.ok(await h.store.authenticateAccount(issuedToken));
  assert.equal((await request(h, "POST", "/api/auth/logout", { ...owned(anonymous), json: {} })).status, 204);
  release();
  const rejected = await pending;
  assert.equal(rejected.status, 409);
  assert.equal(rejected.headers["set-cookie"], undefined);
  assert.equal(await h.store.authenticateAccount(issuedToken), null);
});

test("history is owner-scoped, bounded metadata with filters, pagination, reopen, export and revision-checked deletion", async t => {
  const h = await harness(t, {});
  const a = await guest(h), b = await guest(h);
  const cases = [await save(h, a, "case-history-one"), await save(h, a, "case-history-two")];
  await save(h, b, "case-foreign-history");
  const first = await request(h, "POST", "/api/history/search", { ...owned(a), json: { ...query, limit: 1 } });
  assert.equal(first.status, 200);
  const page = first.body as HistorySearchResult;
  assert.equal(page.items.length, 1);
  assert.ok(page.nextCursor);
  assert.equal(page.items[0]!.evidenceCount, cases[0]!.evidence.length);
  assert.ok(page.items[0]!.savedAt);
  assert.deepEqual(Object.keys(page.items[0]!).sort(), ["createdAt", "epistemicState", "evidenceCount", "id", "revision", "savedAt", "sourceKinds", "status", "title", "updatedAt"]);
  safeResponse(first, [b.ownerId, h.directory, cases[0]!.evidence[0]!.content]);
  const second = await request(h, "POST", "/api/history/search", { ...owned(a), json: { ...query, limit: 1, cursor: page.nextCursor } });
  assert.equal(second.status, 200);
  assert.deepEqual(new Set([...page.items, ...(second.body as HistorySearchResult).items].map(item => item.id)), new Set(cases.map(value => value.id)));
  assert.equal((second.body as HistorySearchResult).nextCursor, null);
  assert.notEqual((await request(h, "POST", "/api/history/search", { ...owned(b), json: { ...query, limit: 1, cursor: page.nextCursor } })).status, 200);
  for (const invalid of [{ ...query, limit: 51 }, { ...query, query: "x".repeat(201) }, { ...query, status: "closed" }, { ...query, sourceKind: "all" }, { ...query, epistemicState: "confirmed" }, { ...query, ownerId: b.ownerId }]) {
    assert.equal((await request(h, "POST", "/api/history/search", { ...owned(a), json: invalid })).status, 400);
  }
  const filtered = await request(h, "POST", "/api/history/search", { ...owned(a), json: { ...query, status: cases[0]!.status, epistemicState: cases[0]!.epistemicState, sourceKind: cases[0]!.dataSources[0]!.kind, query: "HTTP" } });
  assert.equal((filtered.body as HistorySearchResult).items.length, 2);
  const value = cases[0]!;
  assert.deepEqual((await request(h, "GET", `/api/cases/${value.id}`, owned(a))).body, { case: value, revision: 1 });
  const report = await request(h, "GET", `/api/cases/${value.id}/report`, owned(a));
  assert.equal(report.status, 200);
  assert.ok((report.body as DiagnosticReport).evidence.every(item => item.rawContent === "omitted"));
  assert.equal((await request(h, "GET", `/api/cases/${value.id}/report`, owned(b))).status, 404);
  assert.equal((await request(h, "DELETE", `/api/cases/${value.id}`, { ...owned(a), json: {}, headers: { ...owned(a).headers, "If-Match": '"2"' } })).status, 409);
  assert.equal((await request(h, "DELETE", `/api/cases/${value.id}`, { ...owned(a), json: {}, headers: { ...owned(a).headers, "If-Match": '"1"' } })).status, 204);
  const remaining = await request(h, "POST", "/api/history/search", { ...owned(a), json: query });
  assert.deepEqual((remaining.body as HistorySearchResult).items.map(item => item.id), [cases[1]!.id]);
});

test("guest history copying requires both credentials and permission, is idempotent, and preserves originals", async t => {
  const h = await harness(t);
  const anonymous = await guest(h), foreignGuest = await guest(h);
  const original = await save(h, anonymous, "case-to-copy");
  const stale = await save(h, anonymous, "case-stale-copy");
  const account = await login(h, anonymous);
  const selections = { permission: "copy-guest-history", cases: [{ id: original.id, revision: 1 }, { id: stale.id, revision: 2 }, { id: "case-missing", revision: 1 }] };
  const accountOnly = { ...account, cookie: account.cookie.split("; ").find(value => value.startsWith(`${ACCOUNT_COOKIE_NAME}=`))! };
  for (const identity of [anonymous, accountOnly]) {
    assert.equal((await request(h, "POST", "/api/history/migrate", { ...owned(identity), json: selections })).status, 403);
    assert.equal((await request(h, "POST", "/api/history/guest/search", { ...owned(identity), json: query })).status, 403);
  }
  const guestHistory = await request(h, "POST", "/api/history/guest/search", { ...owned(account), json: query });
  assert.deepEqual(new Set((guestHistory.body as HistorySearchResult).items.map(item => item.id)), new Set([original.id, stale.id]));
  assert.equal((await request(h, "POST", "/api/history/migrate", { ...owned(account), json: { ...selections, permission: "move-history" } })).status, 403);
  assert.equal((await request(h, "POST", "/api/history/migrate", { ...owned(account), json: { ...selections, ownerId: foreignGuest.ownerId } })).status, 400);
  assert.equal((await request(h, "POST", "/api/history/migrate", { ...owned(account), json: { permission: "copy-guest-history", cases: [selections.cases[0], selections.cases[0]] } })).status, 400);
  const result = await request(h, "POST", "/api/history/migrate", { ...owned(account), json: selections });
  assert.equal(result.status, 200, result.text);
  const migration = result.body as HistoryMigrationResult;
  assert.equal(migration.copied.length, 1);
  assert.deepEqual(migration.failed.map(item => item.code), ["STALE_REVISION", "NOT_FOUND"]);
  const copy = migration.copied[0]!;
  assert.notEqual(copy.id, original.id);
  const stored = (await request(h, "GET", `/api/cases/${copy.id}`, owned(account))).body as StoredCase;
  assert.equal(stored.case.ownerId, account.ownerId);
  assert.equal(stored.case.evidence[0]!.content, original.evidence[0]!.content);
  assert.equal(stored.case.evidence[0]!.epistemicState, original.evidence[0]!.epistemicState);
  assert.equal(stored.case.createdAt, original.createdAt);
  assert.deepEqual((await request(h, "GET", `/api/cases/${original.id}`, owned(anonymous))).body, { case: original, revision: 1 });
  assert.deepEqual((await request(h, "POST", "/api/history/migrate", { ...owned(account), json: selections })).body, migration);
  const otherGuest = { ...account, cookie: `${foreignGuest.cookie}; ${accountOnly.cookie}` };
  const foreign = await request(h, "POST", "/api/history/migrate", { ...owned(otherGuest), json: selections });
  assert.equal((foreign.body as HistoryMigrationResult).copied.length, 0);
  assert.ok((foreign.body as HistoryMigrationResult).failed.every(item => item.code === "NOT_FOUND"));
});
