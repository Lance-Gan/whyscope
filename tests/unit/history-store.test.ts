import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { FileCaseStore, type HistoryQuery, type HistoryCopySelection } from "../../apps/api/src/store.ts";
import { createArchitectureDemoCase, createCaseFromText, getCasePlanObservationId, getDiagnosticState, setCaseMode, type DiagnosticCase } from "../../packages/diagnostic-core/src/index.ts";

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const query: HistoryQuery = { query: "", status: null, epistemicState: null, sourceKind: null, cursor: null, limit: 50 };
async function harness(t: TestContext, now?: () => number) {
  const directory = await fs.mkdtemp(join(tmpdir(), "whyscope-history-store-"));
  const value = { directory, store: await FileCaseStore.open(directory, now ? { now } : {}) };
  t.after(async () => { await value.store.close(); await fs.rm(directory, { recursive: true, force: true }); });
  return value;
}
function diagnostic(ownerId: string, caseId: string): DiagnosticCase {
  return createCaseFromText("HTTP 500\nRAW_DIAGNOSTIC_MARKER_DO_NOT_SEARCH", {
    ownerId, caseId, recordedAt: "2026-11-21T00:00:00.000Z", occurredAt: null,
    environment: "Authored local storage test", sourceLabel: "Authored test text", retention: "until-deleted", simulated: true,
  });
}
const casePath = (directory: string, owner: string, id: string) => join(directory, "cases", `${digest(`${owner}\0${id}`)}.json`);
function remap(value: DiagnosticCase, id: string, owner: string): DiagnosticCase {
  const copy = structuredClone(value);
  copy.id = id; copy.ownerId = owner;
  for (const collection of [copy.dataSources, copy.observations, copy.evidence, copy.relations, copy.hypotheses, copy.steps, copy.stepResults, copy.verifications, copy.repairVerifications ?? []]) {
    for (const entity of collection) { entity.caseId = id; entity.ownerId = owner; }
  }
  return copy;
}

test("history exposes only current-owner metadata, supports combined filters and distinguishes save time from event time", async t => {
  let now = Date.parse("2026-11-22T12:00:00.000Z");
  const { store, directory } = await harness(t, () => now);
  const alice = await store.createSession(), bob = await store.createSession();
  const first = diagnostic(alice.ownerId, "alpha-case");
  const record = await store.create(alice.ownerId, first);
  await store.create(bob.ownerId, diagnostic(bob.ownerId, "bob-private-case"));
  const architecture = createArchitectureDemoCase({ caseId: "architecture-case", ownerId: alice.ownerId, retention: "until-deleted" });
  await store.create(alice.ownerId, architecture);
  const history = await store.searchHistory(alice.ownerId, query);
  assert.equal(history.items.length, 2);
  const entry = history.items.find(item => item.id === first.id)!;
  assert.equal(entry.savedAt, new Date(now).toISOString());
  assert.equal(entry.createdAt, first.createdAt);
  assert.equal(entry.updatedAt, first.updatedAt);
  assert.notEqual(entry.savedAt, first.createdAt);
  assert.deepEqual(Object.keys(entry).sort(), ["createdAt", "epistemicState", "evidenceCount", "id", "revision", "savedAt", "sourceKinds", "status", "title", "updatedAt"]);
  assert.doesNotMatch(JSON.stringify(history), /RAW_DIAGNOSTIC_MARKER|bob-private-case|ownerId|content|sourceIds|dataSources/);
  assert.equal((await store.searchHistory(alice.ownerId, { ...query, query: "raw_diagnostic_marker" })).items.length, 0);
  assert.deepEqual((await store.searchHistory(alice.ownerId, { ...query, query: " ARCHITECTURE ", status: "open", epistemicState: "simulated", sourceKind: "telemetry" })).items.map(item => item.id), [architecture.id]);
  assert.equal((await store.searchHistory(alice.ownerId, { ...query, status: "verified" })).items.length, 0);
  assert.equal((await store.searchHistory(alice.ownerId, { ...query, epistemicState: "observed" })).items.length, 0);
  assert.deepEqual(JSON.parse(await fs.readFile(casePath(directory, alice.ownerId, first.id), "utf8")), record, "Canonical disk format remains exact");
  now += 1000;
  const updated = await store.update(alice.ownerId, first.id, setCaseMode(first, "advanced"), 1);
  const changed = (await store.searchHistory(alice.ownerId, query)).items.find(item => item.id === first.id)!;
  assert.equal(changed.revision, updated.revision);
  assert.equal(changed.savedAt, new Date(now).toISOString());
  assert.equal(changed.updatedAt, first.updatedAt, "Saving a presentation change invents no event or case-update time");
});

test("history pagination reaches every result and its owner/filter-bound signed cursor survives restart", async t => {
  const h = await harness(t, () => Date.parse("2026-11-22T12:00:00.000Z"));
  const alice = await h.store.createSession(), bob = await h.store.createSession();
  for (let index = 0; index < 55; index++) await h.store.create(alice.ownerId, diagnostic(alice.ownerId, `case-${String(index).padStart(2, "0")}`));
  await h.store.create(bob.ownerId, diagnostic(bob.ownerId, "case-00"));
  const first = await h.store.searchHistory(alice.ownerId, query);
  assert.equal(first.items.length, 50);
  assert.ok(first.nextCursor);
  await assert.rejects(h.store.searchHistory(bob.ownerId, { ...query, cursor: first.nextCursor }), { code: "INVALID_HISTORY_QUERY" });
  await assert.rejects(h.store.searchHistory(alice.ownerId, { ...query, query: "different", cursor: first.nextCursor }), { code: "INVALID_HISTORY_QUERY" });
  const corrupt = `${first.nextCursor.slice(0, -2)}xx`;
  await assert.rejects(h.store.searchHistory(alice.ownerId, { ...query, cursor: corrupt }), { code: "INVALID_HISTORY_QUERY" });
  await h.store.close();
  h.store = await FileCaseStore.open(h.directory);
  const second = await h.store.searchHistory(alice.ownerId, { ...query, cursor: first.nextCursor });
  assert.equal(second.items.length, 5);
  assert.equal(second.nextCursor, null);
  assert.equal(new Set([...first.items, ...second.items].map(item => item.id)).size, 55);
  assert.equal((await fs.stat(join(h.directory, "history-key.json"))).mode & 0o777, 0o600);
  assert.equal((await h.store.searchHistory(bob.ownerId, query)).items.length, 1);
});

test("history query schema rejects unbounded, malformed and hostile inputs before projection", async t => {
  const { store } = await harness(t);
  const { ownerId } = await store.createSession();
  for (const input of [
    { ...query, limit: 0 }, { ...query, limit: 51 }, { ...query, limit: 1.5 }, { ...query, query: "x".repeat(201) },
    { ...query, status: "healthy" }, { ...query, epistemicState: "certain" }, { ...query, sourceKind: "secret" },
    { ...query, cursor: "x".repeat(1025) }, { ...query, cursor: "../../private" }, { ...query, ownerId },
  ]) await assert.rejects(store.searchHistory(ownerId, input as HistoryQuery), { code: "INVALID_HISTORY_QUERY" });
  let invoked = false;
  await assert.rejects(store.searchHistory(ownerId, { ...query, get query() { invoked = true; return "private"; } }), { code: "INVALID_HISTORY_QUERY" });
  assert.equal(invoked, false);
});

test("legacy records have unknown save time; corruption produces an error rather than an empty or partial history", async t => {
  const { store, directory } = await harness(t);
  const { ownerId } = await store.createSession();
  const value = diagnostic(ownerId, "legacy-history");
  await store.create(ownerId, value);
  const metaPath = join(directory, "case-meta", `${digest(`${ownerId}\0${value.id}`)}.json`);
  await fs.rm(metaPath);
  assert.equal((await store.searchHistory(ownerId, query)).items[0]!.savedAt, null);
  assert.deepEqual((await store.read(ownerId, value.id)).case, value);
  await store.create(ownerId, diagnostic(ownerId, "another-valid-case"));
  await fs.writeFile(casePath(directory, ownerId, value.id), "{broken private text", "utf8");
  await assert.rejects(store.searchHistory(ownerId, query), { code: "HISTORY_UNAVAILABLE" });
  assert.equal(await fs.readFile(casePath(directory, ownerId, value.id), "utf8"), "{broken private text");
});

test("history validates canonical filenames and private metadata; deletion removes only the selected owner's result", async t => {
  const { store, directory } = await harness(t);
  const first = await store.createSession(), other = await store.createSession();
  await store.create(first.ownerId, diagnostic(first.ownerId, "same-case"));
  await store.create(other.ownerId, diagnostic(other.ownerId, "same-case"));
  await assert.rejects(store.delete(first.ownerId, "same-case", 2), { code: "STALE_REVISION" });
  await store.delete(first.ownerId, "same-case", 1);
  assert.equal((await store.searchHistory(first.ownerId, query)).items.length, 0);
  assert.equal((await store.searchHistory(other.ownerId, query)).items.length, 1);
  const value = diagnostic(first.ownerId, "mismatched-name");
  await fs.writeFile(join(directory, "cases", `${"f".repeat(64)}.json`), JSON.stringify({ revision: 1, case: value }), { mode: 0o600 });
  await assert.rejects(store.searchHistory(first.ownerId, query), { code: "HISTORY_UNAVAILABLE" });
});

test("stale timestamp metadata stays unknown and corrupt or unsafe sidecars cannot create a false history timestamp", async t => {
  const { store, directory } = await harness(t);
  const { ownerId } = await store.createSession();
  const value = diagnostic(ownerId, "metadata-case");
  await store.create(ownerId, value);
  const path = join(directory, "case-meta", `${digest(`${ownerId}\0${value.id}`)}.json`);
  const metadata = JSON.parse(await fs.readFile(path, "utf8")) as Record<string, unknown>;
  await fs.writeFile(path, JSON.stringify({ ...metadata, recordHash: "0".repeat(64) }), "utf8");
  assert.equal((await store.searchHistory(ownerId, query)).items[0]!.savedAt, null);
  await fs.writeFile(path, JSON.stringify({ ...metadata, savedAt: "not-an-event-time" }), "utf8");
  await assert.rejects(store.searchHistory(ownerId, query), { code: "HISTORY_UNAVAILABLE" });
  assert.deepEqual((await store.read(ownerId, value.id)).case, value, "Bad auxiliary metadata never makes the canonical case unreadable");
  await fs.writeFile(path, JSON.stringify(metadata), "utf8");
  await fs.chmod(path, 0o644);
  await assert.rejects(store.searchHistory(ownerId, query), { code: "HISTORY_UNAVAILABLE" });
});

test("explicit copy preserves source bytes, all references and diagnostic state with new case/owner identities", async t => {
  const { store, directory } = await harness(t);
  const guest = await store.createSession(), account = await store.signInGoogle({ subject: "copy-recipient", displayName: "Recipient" });
  const value = createArchitectureDemoCase({ caseId: "guest-architecture", ownerId: guest.ownerId, retention: "until-deleted" });
  await store.create(guest.ownerId, value);
  const original = await fs.readFile(casePath(directory, guest.ownerId, value.id), "utf8");
  const result = await store.copyGuestHistory(guest.ownerId, account.ownerId, [{ id: value.id, revision: 1 }]);
  assert.deepEqual(result.failed, []);
  assert.equal(result.copied.length, 1);
  const copied = result.copied[0]!;
  assert.notEqual(copied.id, value.id);
  const restored = await store.read(account.ownerId, copied.id);
  assert.deepEqual(restored.case, remap(value, copied.id, account.ownerId));
  assert.deepEqual(restored.case.evidence.map(item => item.content), value.evidence.map(item => item.content));
  assert.equal(getDiagnosticState(restored.case, getCasePlanObservationId(restored.case)!).rootCause, "unknown");
  assert.equal(await fs.readFile(casePath(directory, guest.ownerId, value.id), "utf8"), original);
  assert.equal((await store.searchHistory(guest.ownerId, query)).items[0]!.id, value.id);
  assert.equal((await store.searchHistory(account.ownerId, query)).items[0]!.id, copied.id);
  await assert.rejects(store.read(guest.ownerId, copied.id), { code: "CASE_NOT_FOUND" });
});

test("copy retries and concurrent requests are idempotent, survive restart and distinguish partial failures", async t => {
  const h = await harness(t);
  const guest = await h.store.createSession(), account = await h.store.signInGoogle({ subject: "retry-recipient", displayName: "Recipient" });
  const good = diagnostic(guest.ownerId, "good"), stale = diagnostic(guest.ownerId, "stale");
  await h.store.create(guest.ownerId, good);
  await h.store.create(guest.ownerId, stale);
  await h.store.update(guest.ownerId, stale.id, setCaseMode(stale, "advanced"), 1);
  const selected = [{ id: "good", revision: 1 }, { id: "stale", revision: 1 }, { id: "missing", revision: 1 }];
  const [first, simultaneous] = await Promise.all([
    h.store.copyGuestHistory(guest.ownerId, account.ownerId, selected), h.store.copyGuestHistory(guest.ownerId, account.ownerId, selected),
  ]);
  assert.deepEqual(simultaneous, first);
  assert.deepEqual(first.failed.map(item => item.code), ["STALE_REVISION", "NOT_FOUND"]);
  await h.store.close(); h.store = await FileCaseStore.open(h.directory);
  assert.deepEqual(await h.store.copyGuestHistory(guest.ownerId, account.ownerId, selected), first);
  assert.equal((await h.store.searchHistory(account.ownerId, query)).items.length, 1);
  const outsider = await h.store.createSession();
  assert.deepEqual((await h.store.copyGuestHistory(outsider.ownerId, account.ownerId, [{ id: "good", revision: 1 }])).failed.map(item => item.code), ["NOT_FOUND"]);
});

test("copy recovery handles durable pending states before and after publication without duplicating records", async t => {
  const h = await harness(t);
  const guest = await h.store.createSession(), account = await h.store.signInGoogle({ subject: "recovery-recipient", displayName: "Recipient" });
  const value = diagnostic(guest.ownerId, "recover-copy");
  await h.store.create(guest.ownerId, value);
  const selection = [{ id: value.id, revision: 1 }];
  const first = await h.store.copyGuestHistory(guest.ownerId, account.ownerId, selection);
  const id = first.copied[0]!.id;
  const journalPath = join(h.directory, "history-copies", (await fs.readdir(join(h.directory, "history-copies")))[0]!);
  const journal = JSON.parse(await fs.readFile(journalPath, "utf8")) as Record<string, unknown>;
  // Authored durable crash-state fixtures; no claim of killing a live process.
  await fs.writeFile(journalPath, JSON.stringify({ ...journal, status: "pending" }), "utf8");
  await h.store.close(); h.store = await FileCaseStore.open(h.directory);
  assert.deepEqual(await h.store.copyGuestHistory(guest.ownerId, account.ownerId, selection), first);
  await fs.rm(casePath(h.directory, account.ownerId, id));
  await fs.writeFile(journalPath, JSON.stringify({ ...journal, status: "pending" }), "utf8");
  assert.deepEqual(await h.store.copyGuestHistory(guest.ownerId, account.ownerId, selection), first);
  assert.equal((await h.store.searchHistory(account.ownerId, query)).items.length, 1);
  await h.store.delete(account.ownerId, id, 1);
  assert.equal((await h.store.copyGuestHistory(guest.ownerId, account.ownerId, selection)).failed[0]!.code, "COPY_UNAVAILABLE");
  assert.equal((await h.store.searchHistory(account.ownerId, query)).items.length, 0, "A completed but deleted copy is not silently restored");
});

test("copy validation completes before any write and corrupt journals cannot overwrite existing cases", async t => {
  const { store, directory } = await harness(t);
  const guest = await store.createSession(), account = await store.signInGoogle({ subject: "validation-recipient", displayName: "Recipient" });
  await store.create(guest.ownerId, diagnostic(guest.ownerId, "source"));
  const selected = { id: "source", revision: 1 };
  for (const input of [[], [selected, selected], [selected, { id: "other", revision: 0 }], [{ ...selected, ownerId: guest.ownerId }], Array.from({ length: 21 }, (_, i) => ({ id: `case-${i}`, revision: 1 }))]) {
    await assert.rejects(store.copyGuestHistory(guest.ownerId, account.ownerId, input as HistoryCopySelection[]), { code: "INVALID_HISTORY_SELECTION" });
  }
  await assert.rejects(store.copyGuestHistory(guest.ownerId, guest.ownerId, [selected]), { code: "OWNER_DENIED" });
  assert.equal((await fs.readdir(join(directory, "history-copies"))).length, 0);
  assert.equal((await store.searchHistory(account.ownerId, query)).items.length, 0);
  const result = await store.copyGuestHistory(guest.ownerId, account.ownerId, [selected]);
  const path = join(directory, "history-copies", (await fs.readdir(join(directory, "history-copies")))[0]!);
  await fs.writeFile(path, "{corrupt private journal", "utf8");
  const bytes = await fs.readFile(casePath(directory, account.ownerId, result.copied[0]!.id), "utf8");
  assert.equal((await store.copyGuestHistory(guest.ownerId, account.ownerId, [selected])).failed[0]!.code, "COPY_UNAVAILABLE");
  assert.equal(await fs.readFile(casePath(directory, account.ownerId, result.copied[0]!.id), "utf8"), bytes);
  assert.equal(await fs.readFile(path, "utf8"), "{corrupt private journal");
});

test("pending-copy recovery rejects a different published record while a completed copy may be revisited after legitimate edits", async t => {
  const { store, directory } = await harness(t);
  const guest = await store.createSession(), account = await store.signInGoogle({ subject: "copy-conflict", displayName: "Recipient" });
  const value = diagnostic(guest.ownerId, "conflict-source");
  await store.create(guest.ownerId, value);
  const selection = [{ id: value.id, revision: 1 }];
  const first = await store.copyGuestHistory(guest.ownerId, account.ownerId, selection);
  const id = first.copied[0]!.id, saved = await store.read(account.ownerId, id);
  const changed = await store.update(account.ownerId, id, setCaseMode(saved.case, "advanced"), saved.revision);
  assert.equal((await store.copyGuestHistory(guest.ownerId, account.ownerId, selection)).copied[0]!.revision, changed.revision);
  const path = join(directory, "history-copies", (await fs.readdir(join(directory, "history-copies")))[0]!);
  const journal = JSON.parse(await fs.readFile(path, "utf8")) as Record<string, unknown>;
  await fs.writeFile(path, JSON.stringify({ ...journal, status: "pending" }), "utf8");
  assert.equal((await store.copyGuestHistory(guest.ownerId, account.ownerId, selection)).failed[0]!.code, "COPY_UNAVAILABLE");
  assert.deepEqual(await store.read(account.ownerId, id), changed);
});
