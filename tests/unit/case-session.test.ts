import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { FileCaseStore, StoreError } from "../../apps/api/src/store.ts";
import { createCaseSession, CaseSessionError } from "../../apps/web/src/case-session.ts";
import { answerDiagnosticStep, createDemoCase, getCasePlanObservationId, getDiagnosticState, setCaseMode, type DiagnosticCase } from "../../packages/diagnostic-core/src/index.ts";

class MemoryStorage {
  values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
}

const recordedAt = "2030-01-01T00:00:00.000Z";
const response = (data: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const options = () => {
  let id = 0;
  return { storage: new MemoryStorage(), now: () => recordedAt, newId: () => `test-${++id}` };
};

async function apiFixture(t: TestContext) {
  const directory = await fs.mkdtemp(join(tmpdir(), "whyscope-client-"));
  const store = await FileCaseStore.open(directory);
  t.after(async () => { await store.close(); await fs.rm(directory, { recursive: true, force: true }); });
  let identity: Awaited<ReturnType<FileCaseStore["createSession"]>> | null = null;
  const calls: { path: string; method: string; body: unknown; credentials: string | undefined; headers: Headers }[] = [];
  const fetcher: typeof globalThis.fetch = async (input, init) => {
    assert.equal(typeof input, "string");
    const path = String(input);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) as unknown : undefined;
    calls.push({ path, method, body, credentials: init?.credentials, headers: new Headers(init?.headers) });
    assert.equal(init?.mode, "same-origin");
    assert.equal(init?.redirect, "error");
    assert.equal(init?.cache, "no-store");
    assert.ok(path.startsWith("/api/"));
    if (path === "/api/session") {
      if (method === "POST") {
        assert.deepEqual(body, {});
        identity = await store.createSession();
      }
      return identity ? response({ ownerId: identity.ownerId, expiresAt: identity.expiresAt }, method === "POST" ? 201 : 200) : response({}, 401);
    }
    if (!identity) return response({}, 401);
    try {
      if (path === "/api/cases" && method === "POST") return response(await store.create(identity.ownerId, body), 201);
      const id = decodeURIComponent(path.slice("/api/cases/".length));
      if (method === "GET") return response(await store.read(identity.ownerId, id));
      if (method === "PUT") {
        const update = body as { revision: number; case: unknown };
        return response(await store.update(identity.ownerId, id, update.case, update.revision));
      }
      if (method === "DELETE") {
        const revision = Number(new Headers(init?.headers).get("If-Match")?.replaceAll('"', ""));
        await store.delete(identity.ownerId, id, revision);
        return response(null, 204);
      }
    } catch (error) {
      if (error instanceof StoreError) return response({ error: { code: error.code } }, error.status);
      throw error;
    }
    return response({}, 404);
  };
  return { store, calls, fetcher, owner: () => identity!.ownerId, token: () => identity!.token, changeSession: async () => { identity = await store.createSession(); } };
}

function firstAnswer(value: DiagnosticCase): DiagnosticCase {
  const observationId = getCasePlanObservationId(value)!;
  const nextStep = getDiagnosticState(value, observationId).nextStep!;
  return answerDiagnosticStep(value, {
    observationId, stepId: nextStep.id, answer: "yes", sourceId: value.dataSources[0]!.id,
    recordedAt: "2030-01-01T00:01:00.000Z", resultId: "client-answer-1", verificationId: "client-verification-1",
    note: "Authored client state test only; no actual user check occurred.",
  });
}

test("offline triage stays immediate, redacted and reloadable without sending diagnostic input", async () => {
  const config = options();
  let requests = 0;
  const fetcher: typeof globalThis.fetch = async () => { requests++; throw new Error("offline specimen"); };
  const session = createCaseSession({ ...config, fetch: fetcher });
  const demo = session.createDemo("javascript");
  assert.equal(requests, 0);
  assert.equal(demo.case?.epistemicState, "simulated");
  assert.equal(demo.case?.dataSources[0]?.retention, "session");
  assert.match(demo.case!.ownerId, /^local-/);
  assert.equal((await session.initialize()).connection, "offline");
  assert.deepEqual(session.getState().case, demo.case);
  const intake = session.intake("HTTP 500\nAuthorization: Bearer specimen-client-secret");
  assert.equal(requests, 1);
  assert.equal(intake.case?.epistemicState, "derived");
  assert.doesNotMatch([...config.storage.values.values()].join(""), /specimen-client-secret/);
  assert.match(intake.case!.evidence[0]!.content, /\[REDACTED\]/);
  const restored = createCaseSession({ ...config, fetch: fetcher }).getState();
  assert.deepEqual(restored.case, intake.case);
  intake.case!.environment = "A caller mutated its snapshot";
  assert.notEqual(session.getState().case?.environment, intake.case!.environment);
  await assert.rejects(session.save(), (error) => error instanceof CaseSessionError && error.code === "OFFLINE");
  assert.equal(session.getState().persistence, "tab");
  assert.equal(session.getState().busy, false);
});

test("late initialization never replaces a demo opened while its session request was pending", async () => {
  let finish!: (value: Response) => void;
  const fetcher: typeof globalThis.fetch = () => new Promise((resolve) => { finish = resolve; });
  const session = createCaseSession({ ...options(), fetch: fetcher });
  const initializing = session.initialize({ caseId: "old-case-from-url" });
  const current = session.createDemo("connection");
  finish(response({ ownerId: "owner-11111111-1111-1111-1111-111111111111", expiresAt: "2030-02-01T00:00:00.000Z" }));
  const initialized = await initializing;
  assert.equal(initialized.initialized, true);
  assert.deepEqual(initialized.case, current.case);
  assert.equal(initialized.connection, "ready");
});

test("explicit first save creates a durable owned copy without rewriting the tab case or progress", async (t) => {
  const api = await apiFixture(t);
  const config = options();
  const session = createCaseSession({ ...config, fetch: api.fetcher });
  const initial = session.createDemo("http").case!;
  session.update(firstAnswer(initial));
  const original = session.getState().case!;
  await session.initialize();
  assert.deepEqual(api.calls.map((call) => [call.method, call.path, call.body]), [["GET", "/api/session", undefined], ["POST", "/api/session", {}]]);
  const saved = await session.save();
  assert.equal(saved.persistence, "device");
  assert.equal(saved.revision, 1);
  assert.equal(saved.dirty, false);
  assert.notEqual(saved.case?.id, original.id);
  assert.equal(saved.case?.ownerId, api.owner());
  assert.ok(saved.case!.dataSources.every((source) => source.retention === "until-deleted"));
  assert.equal(original.dataSources[0]?.retention, "session");
  assert.match(original.ownerId, /^local-/);
  assert.deepEqual(saved.case?.evidence.map((evidence) => evidence.content), original.evidence.map((evidence) => evidence.content));
  assert.deepEqual(saved.case?.stepResults.map((result) => [result.id, result.sequence, result.action]), original.stepResults.map((result) => [result.id, result.sequence, result.action]));
  assert.equal(getDiagnosticState(saved.case!, getCasePlanObservationId(saved.case!)!).nextStep?.id, original.steps[1]?.id);
  assert.deepEqual((await api.store.read(api.owner(), saved.case!.id)).case, saved.case);
  assert.ok(api.calls.every((call) => call.credentials === "same-origin"));
  assert.doesNotMatch([...config.storage.values.values()].join(""), new RegExp(api.token()));
});

test("subsequent saves use revision CAS and explicit deletion clears the saved copy and tab cache", async (t) => {
  const api = await apiFixture(t);
  const config = options();
  const session = createCaseSession({ ...config, fetch: api.fetcher });
  session.createDemo("javascript");
  const saved = await session.save();
  const beforeCalls = api.calls.length;
  session.update(setCaseMode(saved.case!, "advanced"));
  assert.equal(api.calls.length, beforeCalls);
  const updated = await session.save();
  assert.equal(updated.case?.id, saved.case?.id);
  assert.equal(updated.revision, 2);
  const write = api.calls.find((call) => call.method === "PUT")!;
  assert.equal((write.body as { revision: number }).revision, 1);
  const cleared = await session.remove();
  assert.equal(cleared.case, null);
  assert.equal(config.storage.values.size, 0);
  const deletion = api.calls.find((call) => call.method === "DELETE")!;
  assert.equal(deletion.headers.get("If-Match"), '"2"');
  await assert.rejects(api.store.read(api.owner(), saved.case!.id), (error) => error instanceof StoreError && error.status === 404);
});

test("a failed CAS keeps local progress and never overwrites another tab's saved revision", async (t) => {
  const api = await apiFixture(t);
  const session = createCaseSession({ ...options(), fetch: api.fetcher });
  session.createDemo("http");
  const saved = await session.save();
  const remote = await api.store.update(api.owner(), saved.case!.id, setCaseMode(saved.case!, "advanced"), 1);
  const local = session.update(firstAnswer(saved.case!));
  await assert.rejects(session.save(), (error) => error instanceof CaseSessionError && error.code === "CONFLICT");
  const kept = session.getState();
  assert.deepEqual(kept.case, local.case);
  assert.equal(kept.dirty, true);
  assert.equal(kept.revision, 1);
  assert.equal(kept.busy, false);
  assert.deepEqual(await api.store.read(api.owner(), saved.case!.id), remote);
  await assert.rejects(session.remove(), (error) => error instanceof CaseSessionError && error.code === "CONFLICT");
  assert.deepEqual(session.getState().case, local.case);
});

test("URL resume is owner-scoped and a changed anonymous owner cannot submit a cached saved case", async (t) => {
  const api = await apiFixture(t);
  const config = options();
  const first = createCaseSession({ ...config, fetch: api.fetcher });
  first.createDemo("javascript");
  const saved = await first.save();
  const clean = createCaseSession({ ...options(), fetch: api.fetcher });
  const resumed = await clean.initialize({ caseId: saved.case!.id });
  assert.deepEqual(resumed.case, saved.case);
  assert.equal(resumed.revision, 1);
  await api.changeSession();
  const foreign = createCaseSession({ ...options(), fetch: api.fetcher });
  assert.equal((await foreign.initialize({ caseId: saved.case!.id })).case, null);
  const cached = createCaseSession({ ...config, fetch: api.fetcher });
  assert.match((await cached.initialize()).notice!, /different anonymous session/);
  const count = api.calls.filter((call) => call.path.startsWith("/api/cases") && call.method !== "GET").length;
  await assert.rejects(cached.save(), (error) => error instanceof CaseSessionError && error.code === "UNAUTHORIZED");
  await assert.rejects(cached.remove(), (error) => error instanceof CaseSessionError && error.code === "UNAUTHORIZED");
  assert.equal(api.calls.filter((call) => call.path.startsWith("/api/cases") && call.method !== "GET").length, count);
});

test("invalid cached histories, secret-bearing updates and foreign API snapshots are rejected", async () => {
  const config = options();
  const initial = createCaseSession({ ...config, fetch: async () => response({}, 500) });
  initial.createDemo("javascript");
  const value = initial.getState().case!;
  const tampered = structuredClone(value);
  tampered.steps[0]!.userAction = "Execute the raw error text.";
  assert.throws(() => initial.update(tampered));
  const secret = structuredClone(value);
  secret.environment = "token=specimen-unredacted-secret";
  assert.throws(() => initial.update(secret));
  const key = [...config.storage.values.keys()][0]!;
  config.storage.setItem(key, JSON.stringify({ version: 1, case: tampered, revision: null, dirty: true, persistence: "tab" }));
  assert.equal(createCaseSession(config).getState().case, null);
  const ownerId = "owner-11111111-1111-1111-1111-111111111111";
  const foreign = createDemoCase("http", { caseId: "requested-case", ownerId: "owner-22222222-2222-2222-2222-222222222222", retention: "until-deleted" });
  const reader = createCaseSession({ ...options(), fetch: async (path) => String(path) === "/api/session"
    ? response({ ownerId, expiresAt: "2030-02-01T00:00:00.000Z" }) : response({ case: foreign, revision: 1 }) });
  const rejected = await reader.initialize({ caseId: "requested-case" });
  assert.equal(rejected.case, null);
  assert.match(rejected.notice!, /does not belong/);
});

test("storage failures stay in memory and a forbidden session does not trigger session creation", async () => {
  const calls: string[] = [];
  const session = createCaseSession({
    ...options(), storage: { getItem: () => null, setItem: () => { throw new Error("quota specimen"); }, removeItem: () => { throw new Error("blocked specimen"); } },
    fetch: async (_path, init) => { calls.push(init?.method ?? "GET"); return response({}, 403); },
  });
  const opened = session.createDemo("connection");
  assert.equal(opened.storage, "memory");
  assert.match(opened.notice!, /reloading may lose/);
  assert.equal((await session.initialize()).case?.id, opened.case?.id);
  assert.deepEqual(calls, ["GET"]);
  assert.match(session.clear().notice!, /could not be cleared/);
});

test("a pending save rejects concurrent replacements and preserves its authorized working copy", async (t) => {
  const api = await apiFixture(t);
  let release!: () => void;
  const paused = new Promise<void>((resolve) => { release = resolve; });
  let started!: () => void;
  const startedSave = new Promise<void>((resolve) => { started = resolve; });
  const session = createCaseSession({ ...options(), fetch: async (path, init) => {
    if (String(path) === "/api/cases" && init?.method === "POST") { started(); await paused; }
    return api.fetcher(path, init);
  } });
  const value = session.createDemo("http").case!;
  const pending = session.save();
  await startedSave;
  assert.equal(session.getState().busy, true);
  assert.throws(() => session.createDemo("connection"), /Wait/);
  assert.throws(() => session.update(setCaseMode(value, "advanced")), /Wait/);
  assert.throws(() => session.clear(), /Wait/);
  release();
  const saved = await pending;
  assert.equal(saved.busy, false);
  assert.equal(saved.case?.observations[0]?.kind, "http");
});

test("clean cached copies refresh their revision, while dirty reload requires explicit discard", async (t) => {
  const api = await apiFixture(t);
  const config = options();
  const session = createCaseSession({ ...config, fetch: api.fetcher });
  session.createDemo("http");
  const saved = await session.save();
  const advanced = await api.store.update(api.owner(), saved.case!.id, setCaseMode(saved.case!, "advanced"), 1);
  const restored = createCaseSession({ ...config, fetch: api.fetcher });
  const refreshed = await restored.initialize({ caseId: saved.case!.id });
  assert.deepEqual(refreshed.case, advanced.case);
  assert.equal(refreshed.revision, 2);
  const dirty = restored.update(firstAnswer(refreshed.case!));
  const requests = api.calls.length;
  await assert.rejects(restored.reloadSaved(), (error) => error instanceof CaseSessionError && error.code === "UNSAVED_CHANGES");
  assert.equal(api.calls.length, requests);
  assert.deepEqual(restored.getState().case, dirty.case);
  const reloaded = await restored.reloadSaved({ discardChanges: true });
  assert.deepEqual(reloaded.case, advanced.case);
  assert.equal(reloaded.revision, 2);
  assert.equal(reloaded.dirty, false);
  const remote = await api.store.update(api.owner(), saved.case!.id, setCaseMode(advanced.case, "guided"), 2);
  const cleanReload = await restored.reloadSaved();
  assert.deepEqual(cleanReload.case, remote.case);
  assert.equal(cleanReload.revision, 3);
});

test("a lost POST response recovers the same pending candidate after tab reload without duplicate copies", async (t) => {
  const api = await apiFixture(t);
  const config = options();
  let loseResponse = true;
  const fetcher: typeof globalThis.fetch = async (path, init) => {
    const result = await api.fetcher(path, init);
    if (loseResponse && String(path) === "/api/cases" && init?.method === "POST") {
      loseResponse = false;
      throw new Error("Authored response loss after actual FileCaseStore persistence");
    }
    return result;
  };
  const session = createCaseSession({ ...config, fetch: fetcher });
  const initial = session.createDemo("javascript");
  await assert.rejects(session.save(), (error) => error instanceof CaseSessionError && error.code === "OFFLINE");
  const uncertain = session.getState();
  assert.deepEqual(uncertain.case, initial.case);
  assert.ok(uncertain.pendingSaveId);
  assert.equal(uncertain.busy, false);
  assert.throws(() => session.clear(), /Retry Save or Delete/);
  assert.throws(() => session.createDemo("http"), /Retry Save or Delete/);
  assert.throws(() => session.update(setCaseMode(initial.case!, "advanced")), /Retry Save or Delete/);
  const stored = await api.store.read(api.owner(), uncertain.pendingSaveId);
  const restored = createCaseSession({ ...config, fetch: fetcher });
  assert.equal(restored.getState().pendingSaveId, uncertain.pendingSaveId);
  const recovered = await restored.save();
  assert.deepEqual(recovered.case, stored.case);
  assert.equal(recovered.revision, 1);
  assert.equal(recovered.pendingSaveId, null);
  assert.equal(api.calls.filter((call) => call.path === "/api/cases" && call.method === "POST").length, 1);
});

test("an uncommitted failed POST retries the same candidate ID after checking it is absent", async (t) => {
  const api = await apiFixture(t);
  let failPost = true;
  const attemptedIds: string[] = [];
  const fetcher: typeof globalThis.fetch = async (path, init) => {
    if (String(path) === "/api/cases" && init?.method === "POST") {
      attemptedIds.push((JSON.parse(String(init.body)) as DiagnosticCase).id);
      if (failPost) { failPost = false; return response({}, 500); }
    }
    return api.fetcher(path, init);
  };
  const session = createCaseSession({ ...options(), fetch: fetcher });
  session.createDemo("http");
  await assert.rejects(session.save());
  const id = session.getState().pendingSaveId;
  const saved = await session.save();
  assert.equal(saved.case?.id, id);
  assert.deepEqual(attemptedIds, [id, id]);
  assert.ok(api.calls.some((call) => call.method === "GET" && call.path === `/api/cases/${id}`));
});

test("a pending save blocks another URL case from replacing its working copy during initialization", async (t) => {
  const api = await apiFixture(t);
  const config = options();
  const fetcher: typeof globalThis.fetch = async (path, init) => {
    const result = await api.fetcher(path, init);
    if (String(path) === "/api/cases" && init?.method === "POST") throw new Error("Authored response loss after persistence");
    return result;
  };
  const session = createCaseSession({ ...config, fetch: fetcher });
  session.createDemo("javascript");
  await assert.rejects(session.save());
  const pending = session.getState();
  const other = createDemoCase("http", {
    caseId: "another-owned-saved-case", ownerId: api.owner(), retention: "until-deleted", recordedAt,
  });
  await api.store.create(api.owner(), other);
  const restored = createCaseSession({ ...config, fetch: fetcher });
  for (const client of [session, restored]) {
    const start = api.calls.length;
    const initialized = await client.initialize({ caseId: other.id });
    assert.equal(initialized.initialized, true);
    assert.equal(initialized.connection, "ready");
    assert.deepEqual(initialized.case, pending.case);
    assert.equal(initialized.persistence, "tab");
    assert.equal(initialized.case?.dataSources[0]?.retention, "session");
    assert.equal(initialized.pendingSaveId, pending.pendingSaveId);
    assert.match(initialized.notice!, /not confirmed|unconfirmed/);
    assert.deepEqual(api.calls.slice(start).map((call) => [call.method, call.path]), [["GET", "/api/session"]]);
  }
});

test("explicit pending deletion removes a possibly committed copy and clears its recovery record", async (t) => {
  const api = await apiFixture(t);
  const config = options();
  const session = createCaseSession({ ...config, fetch: async (path, init) => {
    const result = await api.fetcher(path, init);
    if (String(path) === "/api/cases" && init?.method === "POST") throw new Error("Authored response loss after persistence");
    return result;
  } });
  session.createDemo("http");
  await assert.rejects(session.save());
  const id = session.getState().pendingSaveId!;
  const deleted = await session.remove();
  assert.equal(deleted.case, null);
  assert.equal(deleted.pendingSaveId, null);
  assert.equal(config.storage.values.size, 0);
  await assert.rejects(api.store.read(api.owner(), id), (error) => error instanceof StoreError && error.status === 404);
  assert.ok(api.calls.some((call) => call.method === "DELETE" && call.path === `/api/cases/${id}` && call.headers.get("If-Match") === '"1"'));
});
