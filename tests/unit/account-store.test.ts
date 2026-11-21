import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { FileCaseStore } from "../../apps/api/src/store.ts";

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const account = { subject: "authored-google-sub-1", displayName: "Test participant" };
async function harness(t: TestContext, now?: () => number) {
  const directory = await fs.mkdtemp(join(tmpdir(), "whyscope-account-store-"));
  const value = { directory, store: await FileCaseStore.open(directory, now ? { now } : {}) };
  t.after(async () => { await value.store.close(); await fs.rm(directory, { recursive: true, force: true }); });
  return value;
}

test("account owners use verified subject identity, private hashed records and a separate credential namespace", async t => {
  const { directory, store } = await harness(t);
  const guest = await store.createSession();
  const first = await store.signInGoogle(account);
  assert.match(first.ownerId, /^owner-[0-9a-f-]{36}$/);
  assert.notEqual(first.ownerId, guest.ownerId);
  assert.deepEqual(await store.authenticateAccount(first.token), { ownerId: first.ownerId, expiresAt: first.expiresAt, displayName: first.displayName });
  assert.equal(await store.authenticate(first.token), null);
  assert.equal(await store.authenticateAccount(guest.token), null);
  assert.equal((await store.authenticate(guest.token))?.ownerId, guest.ownerId);
  const second = await store.signInGoogle({ ...account, displayName: "Changed display name" });
  assert.equal(second.ownerId, first.ownerId, "Display names do not identify accounts");
  const other = await store.signInGoogle({ subject: "another-authored-sub", displayName: second.displayName });
  assert.notEqual(other.ownerId, first.ownerId);
  const names = await fs.readdir(join(directory, "accounts"));
  assert.equal(names.length, 2);
  assert.ok(names.every(name => /^[a-f0-9]{64}\.json$/.test(name)));
  for (const folder of ["accounts", "account-sessions"]) {
    assert.equal((await fs.stat(join(directory, folder))).mode & 0o777, 0o700);
    for (const name of await fs.readdir(join(directory, folder))) {
      const path = join(directory, folder, name);
      assert.equal((await fs.stat(path)).mode & 0o777, 0o600);
      const text = await fs.readFile(path, "utf8");
      for (const privateValue of [account.subject, guest.token, first.token, second.token, other.token]) assert.equal(text.includes(privateValue), false);
    }
  }
});

test("rotation revokes only the replaced account credential and concurrent stale rotations fail closed", async t => {
  const { store } = await harness(t);
  const guest = await store.createSession();
  const first = await store.signInGoogle(account);
  const attempts = await Promise.allSettled([
    store.signInGoogle(account, first.token), store.signInGoogle(account, first.token),
  ]);
  assert.equal(attempts.filter(result => result.status === "fulfilled").length, 1);
  const rejected = attempts.find(result => result.status === "rejected");
  assert.ok(rejected?.status === "rejected");
  assert.equal((rejected.reason as { code: string }).code, "IDENTITY_CHANGED");
  assert.equal(await store.authenticateAccount(first.token), null);
  assert.equal((await store.authenticate(guest.token))?.ownerId, guest.ownerId);
  const result = attempts.find(value => value.status === "fulfilled");
  assert.ok(result?.status === "fulfilled");
  assert.notEqual(result.value.token, first.token);
  await store.revokeAccountSession(result.value.token);
  assert.equal(await store.authenticateAccount(result.value.token), null);
  await assert.rejects(store.signInGoogle({ subject: "never-created-after-logout", displayName: "Other" }, result.value.token), { code: "IDENTITY_CHANGED" });
});

test("account mapping and hashed sessions survive restart; expiration and logout preserve guest access", async t => {
  let now = Date.parse("2026-11-21T12:00:00.000Z");
  const h = await harness(t, () => now);
  const first = await h.store.signInGoogle(account);
  await h.store.close();
  h.store = await FileCaseStore.open(h.directory, { now: () => now });
  assert.equal((await h.store.authenticateAccount(first.token))?.ownerId, first.ownerId);
  now += 30 * 24 * 60 * 60 * 1000;
  assert.equal(await h.store.authenticateAccount(first.token), null);
  await assert.rejects(h.store.signInGoogle(account, first.token), { code: "IDENTITY_CHANGED" });
  const guest = await h.store.createSession();
  const returning = await h.store.signInGoogle(account);
  assert.equal(returning.ownerId, first.ownerId);
  await h.store.revokeAccountSession(returning.token);
  await h.store.revokeAccountSession(returning.token);
  assert.equal(await h.store.authenticateAccount(returning.token), null);
  assert.equal((await h.store.authenticate(guest.token))?.ownerId, guest.ownerId);
});

test("identity claims are strict, names are redacted and corrupt account mappings are never replaced", async t => {
  const { store, directory } = await harness(t);
  for (const identity of [
    { ...account, email: "person@example.invalid" }, { ...account, subject: "person@example.invalid" },
    { ...account, subject: "" }, { ...account, subject: "x".repeat(256) }, { ...account, displayName: "x".repeat(121) },
  ]) await assert.rejects(store.signInGoogle(identity), { code: "INVALID_ACCOUNT_IDENTITY" });
  let invoked = false;
  await assert.rejects(store.signInGoogle({ ...account, get displayName() { invoked = true; return "secret"; } }), { code: "INVALID_ACCOUNT_IDENTITY" });
  assert.equal(invoked, false);
  const redacted = await store.signInGoogle({ ...account, displayName: "person@example.invalid" });
  assert.equal(redacted.displayName, "[REDACTED]");
  const expanded = await store.signInGoogle({ subject: "redaction-expands-label", displayName: "token=x ".repeat(15) });
  assert.ok(expanded.displayName.length <= 120);
  assert.ok(await store.authenticateAccount(expanded.token));
  const path = join(directory, "accounts", `${digest(`google\0${account.subject}`)}.json`);
  await fs.writeFile(path, '{"broken":"private-profile-marker"', "utf8");
  assert.equal(await store.authenticateAccount(redacted.token), null);
  await assert.rejects(store.signInGoogle(account), { code: "ACCOUNT_STORAGE_INVALID" });
  assert.equal(await fs.readFile(path, "utf8"), '{"broken":"private-profile-marker"');
});

test("session record tampering, unsafe file permissions and credential namespace copying cannot grant access", async t => {
  const { store, directory } = await harness(t);
  const guest = await store.createSession();
  const signedIn = await store.signInGoogle(account);
  const path = join(directory, "account-sessions", `${digest(signedIn.token)}.json`);
  const valid = await fs.readFile(path, "utf8");
  const record = JSON.parse(valid) as Record<string, unknown>;
  await fs.writeFile(path, JSON.stringify({ ...record, ownerId: guest.ownerId }), "utf8");
  assert.equal(await store.authenticateAccount(signedIn.token), null);
  await fs.writeFile(path, valid, "utf8");
  await fs.chmod(path, 0o644);
  assert.equal(await store.authenticateAccount(signedIn.token), null);
  await fs.chmod(path, 0o600);
  assert.ok(await store.authenticateAccount(signedIn.token));
  await fs.copyFile(join(directory, "sessions", `${digest(guest.token)}.json`), join(directory, "account-sessions", `${digest(guest.token)}.json`));
  assert.equal(await store.authenticateAccount(guest.token), null);
  await fs.copyFile(path, join(directory, "sessions", `${digest(signedIn.token)}.json`));
  assert.equal(await store.authenticate(signedIn.token), null);
});
