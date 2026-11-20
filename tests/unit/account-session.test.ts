import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { FileCaseStore, StoreError } from "../../apps/api/src/store.ts";
import { createCaseSession, type CaseSessionOptions } from "../../apps/web/src/case-session.ts";
import { EXPECTED_OWNER, type AuthPrincipal } from "../../apps/web/src/account-client.ts";
import { createDemoCase, setCaseMode, type DiagnosticCase } from "../../packages/diagnostic-core/src/index.ts";

const cacheKey = "whyscope.case-session.v1";
const now = "2030-01-01T00:00:00.000Z";
const response = (data: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
class MemoryStorage {
  values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(finish => { resolve = finish; });
  return { promise, resolve: (value: T) => resolve(value) };
}
function config(fetcher: typeof fetch, storage = new MemoryStorage()): CaseSessionOptions & { storage: MemoryStorage } {
  let id = 0;
  return { fetch: fetcher, accountSupport: true, storage, now: () => now, newId: () => `account-session-${++id}` };
}
function cache(storage: MemoryStorage, value: DiagnosticCase, principal: AuthPrincipal, dirty = false): void {
  storage.setItem(cacheKey, JSON.stringify({ version: 1, case: value, revision: 1, dirty, persistence: "device", pendingSave: null, principal }));
}
async function fixture(t: TestContext) {
  const directory = await fs.mkdtemp(join(tmpdir(), "whyscope-account-client-"));
  const store = await FileCaseStore.open(directory);
  t.after(async () => { await store.close(); await fs.rm(directory, { recursive: true, force: true }); });
  const a = await store.signInGoogle({ subject: "authored-account-a", displayName: "Account A" });
  const b = await store.signInGoogle({ subject: "authored-account-b", displayName: "Account B" });
  const guest = await store.createSession();
  let active = { kind: "account" as "guest" | "account", token: a.token };
  const calls: { path: string; method: string; body: unknown; headers: Headers }[] = [];
  const principal = async (): Promise<AuthPrincipal | null> => {
    const value = active.kind === "account" ? await store.authenticateAccount(active.token) : await store.authenticate(active.token);
    return value ? { ...value, kind: active.kind, displayName: "displayName" in value && typeof value.displayName === "string" ? value.displayName : null } : null;
  };
  const fetcher: typeof fetch = async (input, init) => {
    const path = String(input), method = init?.method ?? "GET", headers = new Headers(init?.headers);
    const body: unknown = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ path, method, body, headers });
    assert.equal(init?.credentials, "same-origin");
    assert.equal(init?.mode, "same-origin");
    assert.equal(init?.redirect, "error");
    assert.equal(init?.cache, "no-store");
    const identity = await principal();
    if (path === "/api/session") return identity ? response({ ownerId: identity.ownerId, expiresAt: identity.expiresAt }) : response({}, 401);
    if (path === "/api/auth") return response({ principal: identity, google: { configured: false, clientId: null }, guestAvailable: true });
    if (!identity) return response({}, 401);
    if (headers.get(EXPECTED_OWNER) !== identity.ownerId) return response({ error: { code: "PRINCIPAL_CHANGED" } }, 409);
    try {
      if (path === "/api/cases" && method === "POST") return response(await store.create(identity.ownerId, body), 201);
      const id = decodeURIComponent(path.slice("/api/cases/".length));
      if (method === "GET") return response(await store.read(identity.ownerId, id));
      if (method === "PUT") {
        const envelope = body as { revision: number; case: unknown };
        return response(await store.update(identity.ownerId, id, envelope.case, envelope.revision));
      }
      if (method === "DELETE") {
        await store.delete(identity.ownerId, id, Number(headers.get("If-Match")?.replaceAll('"', "")));
        return response(null, 204);
      }
    } catch (error) {
      if (error instanceof StoreError) return response({ error: { code: error.code } }, error.status);
      throw error;
    }
    return response({}, 404);
  };
  const saved = async (ownerId = a.ownerId, id = "account-saved-case") => {
    const value = createDemoCase("http", { caseId: id, ownerId, retention: "until-deleted", recordedAt: now });
    await store.create(ownerId, value);
    return value;
  };
  return { store, a, b, guest, calls, fetcher, principal, saved,
    asGuest: () => { active = { kind: "guest", token: guest.token }; },
    asB: () => { active = { kind: "account", token: b.token }; },
  };
}

test("account cache remains quarantined until matching identity verification completes, then restores the actual saved revision", async t => {
  const api = await fixture(t), value = await api.saved(), storage = new MemoryStorage();
  cache(storage, value, (await api.principal())!);
  const entered = deferred<void>(), release = deferred<void>();
  const fetcher: typeof fetch = async (input, init) => {
    if (String(input) === "/api/session") { entered.resolve(undefined); await release.promise; }
    return api.fetcher(input, init);
  };
  const session = createCaseSession(config(fetcher, storage));
  assert.equal(session.getState().case, null);
  assert.equal(session.getState().identityPending, true);
  assert.equal(session.getState().revision, null);
  assert.throws(() => session.createDemo("connection"), { code: "IDENTITY_PENDING" });
  const initializing = session.initialize();
  await entered.promise;
  assert.equal(session.getState().case, null);
  release.resolve(undefined);
  const restored = await initializing;
  assert.deepEqual(restored.case, value);
  assert.equal(restored.identityPending, false);
  assert.equal(restored.principal?.ownerId, api.a.ownerId);
  assert.equal(restored.connection, "ready");
  assert.ok(api.calls.filter(call => call.path.startsWith("/api/cases/")).every(call => call.headers.get(EXPECTED_OWNER) === api.a.ownerId));
});

test("same-account dirty cache retains unsaved work without overwriting it from the saved copy", async t => {
  const api = await fixture(t), value = await api.saved(), storage = new MemoryStorage();
  const edited = setCaseMode(value, "advanced");
  cache(storage, edited, (await api.principal())!, true);
  const session = createCaseSession(config(api.fetcher, storage));
  assert.equal(session.getState().case, null);
  const initialized = await session.initialize();
  assert.deepEqual(initialized.case, edited);
  assert.equal(initialized.dirty, true);
  assert.equal(api.calls.filter(call => call.path.startsWith("/api/cases")).length, 0);
  assert.deepEqual((await api.store.read(api.a.ownerId, value.id)).case, value);
});

test("a different live guest or account identity clears cached account material before exposure", async t => {
  const api = await fixture(t), value = await api.saved(), storage = new MemoryStorage();
  const original = (await api.principal())!;
  for (const switchIdentity of [api.asGuest, api.asB]) {
    cache(storage, value, original);
    switchIdentity();
    const session = createCaseSession(config(api.fetcher, storage));
    assert.equal(session.getState().case, null);
    const initialized = await session.initialize();
    assert.equal(initialized.case, null);
    assert.equal(initialized.identityPending, false);
    assert.equal(initialized.pendingSaveId, null);
    assert.equal(storage.getItem(cacheKey), null);
    assert.equal(initialized.principal?.ownerId, (await api.principal())!.ownerId);
    assert.equal(initialized.connection, "ready", "Identity change is not an offline service");
  }
  assert.equal(api.calls.filter(call => call.path.startsWith("/api/cases")).length, 0);
});

test("a mismatched cached principal cannot authorize exposing another owner's saved case", async t => {
  const api = await fixture(t), foreign = await api.saved(api.b.ownerId, "foreign-account-case"), storage = new MemoryStorage();
  cache(storage, foreign, (await api.principal())!);
  const session = createCaseSession(config(api.fetcher, storage));
  assert.equal(session.getState().case, null);
  assert.equal((await session.initialize()).case, null);
  assert.equal(storage.getItem(cacheKey), null);
});

test("a legacy durable cache without a principal is quarantined and restored only for its authenticated owner", async t => {
  const api = await fixture(t), value = await api.saved(), storage = new MemoryStorage();
  const legacy = { version: 1, case: value, revision: 1, dirty: false, persistence: "device", pendingSave: null };
  storage.setItem(cacheKey, JSON.stringify(legacy));
  const sameOwner = createCaseSession(config(api.fetcher, storage));
  assert.equal(sameOwner.getState().case, null);
  assert.equal(sameOwner.getState().identityPending, true);
  assert.deepEqual((await sameOwner.initialize()).case, value);

  storage.setItem(cacheKey, JSON.stringify(legacy));
  api.asGuest(); api.calls.length = 0;
  const changedOwner = createCaseSession(config(api.fetcher, storage));
  assert.equal(changedOwner.getState().case, null);
  assert.equal(changedOwner.getState().identityPending, true);
  const initialized = await changedOwner.initialize();
  assert.equal(initialized.case, null);
  assert.equal(initialized.identityPending, false);
  assert.equal(initialized.principal?.ownerId, api.guest.ownerId);
  assert.equal(storage.getItem(cacheKey), null);
  assert.equal(api.calls.some(call => call.path.startsWith("/api/cases")), false);
});

test("an unconfirmed account save is quarantined and resumes only for the same account without duplicating its POST", async t => {
  const api = await fixture(t), storage = new MemoryStorage();
  let loseAcknowledgement = true;
  const fetcher: typeof fetch = async (input, init) => {
    const result = await api.fetcher(input, init);
    if (String(input) === "/api/cases" && init?.method === "POST" && loseAcknowledgement) { loseAcknowledgement = false; throw new Error("Authored lost acknowledgement"); }
    return result;
  };
  const settings = config(fetcher, storage), first = createCaseSession(settings);
  await first.initialize(); first.createDemo("http");
  await assert.rejects(first.save(), { code: "OFFLINE" });
  const pending = first.getState().pendingSaveId;
  assert.ok(pending);
  const restored = createCaseSession(settings);
  assert.equal(restored.getState().case, null);
  assert.equal(restored.getState().pendingSaveId, null);
  assert.equal(restored.getState().identityPending, true);
  await restored.initialize();
  assert.equal(restored.getState().pendingSaveId, pending);
  await assert.rejects(restored.openSaved("another-case", { discardChanges: true }), { code: "SAVE_UNCONFIRMED" });
  const saved = await restored.save();
  assert.equal(saved.case!.id, pending);
  assert.equal(saved.pendingSaveId, null);
  assert.equal(api.calls.filter(call => call.path === "/api/cases" && call.method === "POST").length, 1);
  assert.doesNotMatch(storage.getItem(cacheKey)!, new RegExp(api.a.token));
});

test("a pending account-save candidate is discarded on identity mismatch without reading or submitting it", async t => {
  const api = await fixture(t), storage = new MemoryStorage();
  const fetcher: typeof fetch = async (input, init) => {
    if (String(input) === "/api/cases" && init?.method === "POST") throw new Error("Authored offline write");
    return api.fetcher(input, init);
  };
  const settings = config(fetcher, storage), first = createCaseSession(settings);
  await first.initialize(); first.createDemo("http");
  await assert.rejects(first.save(), { code: "OFFLINE" });
  assert.ok(first.getState().pendingSaveId);
  api.asGuest(); api.calls.length = 0;
  const restored = createCaseSession(settings);
  assert.equal(restored.getState().case, null);
  assert.equal((await restored.initialize()).case, null);
  assert.equal(restored.getState().pendingSaveId, null);
  assert.equal(storage.getItem(cacheKey), null);
  assert.equal(api.calls.some(call => call.path.startsWith("/api/cases")), false);
});

test("logout invalidation prevents a late successful POST from restoring account content over new guest work", async t => {
  const api = await fixture(t), storage = new MemoryStorage(), published = deferred<void>(), release = deferred<void>();
  let savedId = "";
  const fetcher: typeof fetch = async (input, init) => {
    const result = await api.fetcher(input, init);
    if (String(input) === "/api/cases" && init?.method === "POST") {
      savedId = (JSON.parse(String(init.body)) as DiagnosticCase).id;
      published.resolve(undefined); await release.promise;
    }
    return result;
  };
  const session = createCaseSession(config(fetcher, storage));
  await session.initialize(); session.createDemo("http");
  const saving = session.save();
  const rejected = assert.rejects(saving, { code: "PRINCIPAL_CHANGED" });
  await published.promise;
  session.invalidateIdentity(); api.asGuest();
  assert.equal(session.getState().case, null);
  assert.equal(storage.getItem(cacheKey), null);
  await session.initialize();
  const guestCase = session.createDemo("connection").case;
  release.resolve(undefined); await rejected;
  assert.deepEqual(session.getState().case, guestCase);
  assert.equal(session.getState().principal?.ownerId, api.guest.ownerId);
  assert.equal(session.getState().pendingSaveId, null);
  assert.equal(session.getState().busy, false);
  assert.equal((await api.store.read(api.a.ownerId, savedId)).case.ownerId, api.a.ownerId, "A previously completed write stays in its original history");
  assert.equal(storage.getItem(cacheKey)!.includes(savedId), false);
});

test("a delayed old-account 409 body cannot clear a new account's draft or identity", async t => {
  const api = await fixture(t), storage = new MemoryStorage(), reading = deferred<void>(), release = deferred<void>();
  const fetcher: typeof fetch = async (input, init) => {
    const oldAccountWrite = String(input) === "/api/cases" && init?.method === "POST";
    if (oldAccountWrite) api.asB();
    const result = await api.fetcher(input, init);
    if (!oldAccountWrite) return result;
    assert.equal(result.status, 409);
    const payload = new TextEncoder().encode(await result.text());
    return new Response(new ReadableStream<Uint8Array>({
      async pull(controller) {
        reading.resolve(undefined);
        await release.promise;
        controller.enqueue(payload);
        controller.close();
      },
    }, { highWaterMark: 0 }), { status: result.status, headers: result.headers });
  };
  const session = createCaseSession(config(fetcher, storage));
  await session.initialize(); session.createDemo("http");
  const saving = session.save();
  const rejected = assert.rejects(saving, { code: "PRINCIPAL_CHANGED" });
  await reading.promise;
  session.invalidateIdentity();
  await session.initialize();
  const nextDraft = session.createDemo("connection").case;
  const nextCache = storage.getItem(cacheKey);
  assert.equal(nextDraft!.ownerId, api.b.ownerId);
  release.resolve(undefined); await rejected;
  assert.deepEqual(session.getState().case, nextDraft);
  assert.equal(session.getState().principal?.ownerId, api.b.ownerId);
  assert.equal(session.getState().dirty, true);
  assert.equal(session.getState().pendingSaveId, null);
  assert.equal(session.getState().busy, false);
  assert.equal(storage.getItem(cacheKey), nextCache);
});

test("a protected 401 clears revoked account content for reads, updates and deletion without changing the saved record", async t => {
  for (const operation of ["reloadSaved", "save", "remove"] as const) {
    const api = await fixture(t), value = await api.saved(), storage = new MemoryStorage();
    let revokeOnCaseRequest = false;
    const fetcher: typeof fetch = async (input, init) => {
      if (revokeOnCaseRequest && String(input).startsWith("/api/cases/")) await api.store.revokeAccountSession(api.a.token);
      return api.fetcher(input, init);
    };
    const session = createCaseSession(config(fetcher, storage));
    await session.initialize({ caseId: value.id });
    assert.deepEqual(session.getState().case, value);
    revokeOnCaseRequest = true;
    await assert.rejects(session[operation](), { code: "PRINCIPAL_CHANGED" });
    assert.equal(session.getState().case, null, operation);
    assert.equal(session.getState().principal, null, operation);
    assert.equal(session.getState().pendingSaveId, null, operation);
    assert.equal(session.getState().busy, false, operation);
    assert.equal(storage.getItem(cacheKey), null, operation);
    assert.deepEqual((await api.store.read(api.a.ownerId, value.id)).case, value);
  }
});

test("a delayed 401 from an invalidated account request cannot clear the new account's draft", async t => {
  const api = await fixture(t), storage = new MemoryStorage(), rejectedByServer = deferred<void>(), release = deferred<void>();
  const fetcher: typeof fetch = async (input, init) => {
    const oldAccountWrite = String(input) === "/api/cases" && init?.method === "POST";
    if (oldAccountWrite) await api.store.revokeAccountSession(api.a.token);
    const result = await api.fetcher(input, init);
    if (oldAccountWrite) {
      assert.equal(result.status, 401);
      rejectedByServer.resolve(undefined);
      await release.promise;
    }
    return result;
  };
  const session = createCaseSession(config(fetcher, storage));
  await session.initialize(); session.createDemo("http");
  const saving = session.save();
  const rejected = assert.rejects(saving, { code: "PRINCIPAL_CHANGED" });
  await rejectedByServer.promise;
  session.invalidateIdentity(); api.asB();
  await session.initialize();
  const nextDraft = session.createDemo("connection").case;
  const nextCache = storage.getItem(cacheKey);
  release.resolve(undefined); await rejected;
  assert.deepEqual(session.getState().case, nextDraft);
  assert.equal(session.getState().principal?.ownerId, api.b.ownerId);
  assert.equal(session.getState().pendingSaveId, null);
  assert.equal(session.getState().dirty, true);
  assert.equal(session.getState().busy, false);
  assert.equal(storage.getItem(cacheKey), nextCache);
});

test("account read, POST, PUT and DELETE carry the expected owner and preserve revision checks", async t => {
  const api = await fixture(t), session = createCaseSession(config(api.fetcher));
  await session.initialize(); session.createDemo("http");
  const saved = await session.save();
  session.update(setCaseMode(saved.case!, "advanced"));
  const changed = await session.save();
  assert.equal(changed.revision, 2);
  await session.reloadSaved();
  await session.remove();
  const calls = api.calls.filter(call => call.path.startsWith("/api/cases"));
  assert.deepEqual(new Set(calls.map(call => call.method)), new Set(["POST", "PUT", "GET", "DELETE"]));
  assert.ok(calls.every(call => call.headers.get(EXPECTED_OWNER) === api.a.ownerId));
  assert.equal(calls.find(call => call.method === "DELETE")!.headers.get("If-Match"), '"2"');
  await assert.rejects(api.store.read(api.a.ownerId, saved.case!.id), { code: "CASE_NOT_FOUND" });
});

test("openSaved protects dirty work and needs explicit discard before loading an owned saved revision", async t => {
  const api = await fixture(t), value = await api.saved(), session = createCaseSession(config(api.fetcher));
  await session.initialize(); const dirty = session.createDemo("javascript").case;
  const before = api.calls.length;
  await assert.rejects(session.openSaved(value.id), { code: "UNSAVED_CHANGES" });
  assert.equal(api.calls.length, before);
  assert.deepEqual(session.getState().case, dirty);
  const opened = await session.openSaved(value.id, { discardChanges: true });
  assert.deepEqual(opened.case, value);
  assert.equal(opened.dirty, false);
  assert.equal(opened.revision, 1);
  assert.equal(opened.busy, false);
});

test("a cookie-owner switch at deletion is rejected and cannot delete the other owner's same-ID record", async t => {
  const api = await fixture(t), value = await api.saved(), storage = new MemoryStorage();
  await api.saved(api.b.ownerId, value.id);
  let switchAtDelete = false;
  const fetcher: typeof fetch = async (input, init) => {
    if (switchAtDelete && init?.method === "DELETE") api.asB();
    return api.fetcher(input, init);
  };
  const session = createCaseSession(config(fetcher, storage));
  await session.initialize({ caseId: value.id });
  switchAtDelete = true;
  await assert.rejects(session.remove(), { code: "PRINCIPAL_CHANGED" });
  assert.equal(session.getState().case, null);
  assert.equal(storage.getItem(cacheKey), null);
  assert.equal((await api.store.read(api.a.ownerId, value.id)).revision, 1);
  assert.equal((await api.store.read(api.b.ownerId, value.id)).revision, 1);
});

test("identity changes between session and auth responses clear previously exposed account content", async t => {
  const api = await fixture(t), value = await api.saved(), storage = new MemoryStorage();
  let changeDuringAuth = false;
  const fetcher: typeof fetch = async (input, init) => {
    if (changeDuringAuth && String(input) === "/api/auth") api.asGuest();
    return api.fetcher(input, init);
  };
  const session = createCaseSession(config(fetcher, storage));
  await session.initialize({ caseId: value.id });
  assert.deepEqual(session.getState().case, value);
  changeDuringAuth = true;
  const revalidated = await session.initialize();
  assert.equal(revalidated.case, null);
  assert.equal(storage.getItem(cacheKey), null);
});
