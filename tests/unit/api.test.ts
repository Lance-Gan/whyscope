import assert from "node:assert/strict";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { MAX_REQUEST_BODY_BYTES, SESSION_COOKIE_NAME, startApiServer } from "../../apps/api/src/server.ts";
import { FileCaseStore, type StoredCase } from "../../apps/api/src/store.ts";
import {
  answerDiagnosticStep,
  getDiagnosticState,
  initializeDiagnosticPlan,
  setCaseMode,
  type DiagnosticCase,
  type DiagnosticReport,
} from "../../packages/diagnostic-core/src/index.ts";
import { createRecognizedCaseFixture } from "../fixtures/recognized-case.ts";

interface HttpResult { status: number; headers: IncomingHttpHeaders; body: unknown; text: string }
interface Harness { directory: string; store: FileCaseStore; api: Awaited<ReturnType<typeof startApiServer>> }
interface RequestOptions { json?: unknown; raw?: string | Buffer; cookie?: string; headers?: Record<string, string | undefined> }

async function harness(t: TestContext): Promise<Harness> {
  const directory = await mkdtemp(join(tmpdir(), "whyscope-api-test-"));
  const store = await FileCaseStore.open(directory);
  let api: Harness["api"];
  try { api = await startApiServer({ store }); }
  catch (error) { await store.close(); await rm(directory, { recursive: true, force: true }); throw error; }
  const value = { directory, store, api };
  t.after(async () => {
    await value.api.close();
    await value.store.close();
    await rm(directory, { recursive: true, force: true });
  });
  return value;
}

async function request(api: Harness["api"], method: string, path: string, options: RequestOptions = {}): Promise<HttpResult> {
  const endpoint = new URL(api.origin);
  const headers: Record<string, string> = {};
  if (["POST", "PUT", "DELETE"].includes(method)) {
    headers["Origin"] = api.origin;
    headers["Content-Type"] = "application/json";
  }
  if (options.cookie) headers["Cookie"] = options.cookie;
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    const existing = Object.keys(headers).find((key) => key.toLowerCase() === name.toLowerCase());
    if (existing) delete headers[existing];
    if (value !== undefined) headers[name] = value;
  }
  const data = options.raw ?? (options.json === undefined ? undefined : JSON.stringify(options.json));
  return new Promise<HttpResult>((resolve, rejectRequest) => {
    const outgoing = httpRequest({ hostname: "127.0.0.1", port: Number(endpoint.port), method, path, headers }, (response) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("error", rejectRequest);
      response.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve({ status: response.statusCode ?? 0, headers: response.headers, text, body: text ? JSON.parse(text) as unknown : undefined });
      });
    });
    outgoing.on("error", rejectRequest);
    outgoing.end(data);
  });
}

async function session(api: Harness["api"]): Promise<{ cookie: string; ownerId: string; response: HttpResult }> {
  const response = await request(api, "POST", "/api/session", { json: {} });
  assert.equal(response.status, 201);
  const setCookie = response.headers["set-cookie"]?.[0];
  assert.ok(setCookie);
  const ownerId = (response.body as { ownerId: string }).ownerId;
  assert.equal(typeof ownerId, "string");
  return { cookie: setCookie.split(";")[0]!, ownerId, response };
}

function ownedCase(ownerId: string, verified = false): DiagnosticCase {
  let value = createRecognizedCaseFixture("HTTP 500");
  value.ownerId = ownerId;
  for (const collection of [value.dataSources, value.observations, value.evidence, value.relations, value.hypotheses, value.steps, value.stepResults, value.verifications]) {
    for (const entity of collection) entity.ownerId = ownerId;
  }
  for (const source of value.dataSources) source.retention = "until-deleted";
  if (verified) {
    const observationId = value.observations[0]!.id;
    value = initializeDiagnosticPlan(value, observationId, "2026-11-14T00:01:00.000Z");
    for (const number of [1, 2]) {
      const step = getDiagnosticState(value, observationId).nextStep;
      assert.ok(step);
      value = answerDiagnosticStep(value, {
        observationId, stepId: step.id, answer: "yes", sourceId: "source-1",
        recordedAt: `2026-11-14T00:0${number + 1}:00.000Z`,
        resultId: `api-result-${number}`, verificationId: `api-verification-${number}`,
        note: "Authored schema test answer; no real system was checked.",
      });
    }
  }
  return value;
}

test("API binds only loopback and returns scoped anonymous cookies without exposing their token", async (t) => {
  const h = await harness(t);
  const address = h.api.server.address();
  assert.ok(address && typeof address !== "string");
  assert.equal(address.address, "127.0.0.1");
  const identity = await session(h.api);
  const setCookie = identity.response.headers["set-cookie"]![0]!;
  assert.ok(setCookie.startsWith(`${SESSION_COOKIE_NAME}=`));
  for (const attribute of ["HttpOnly", "SameSite=Strict", "Path=/api", "Max-Age="]) assert.ok(setCookie.includes(attribute));
  const token = identity.cookie.slice(SESSION_COOKIE_NAME.length + 1);
  assert.equal(identity.response.text.includes(token), false);
  const current = await request(h.api, "GET", "/api/session", { cookie: identity.cookie });
  assert.equal(current.status, 200);
  assert.deepEqual(current.body, identity.response.body);
  const health = await request(h.api, "GET", "/api/health");
  assert.equal(health.status, 200);
  for (const response of [identity.response, current, health]) {
    assert.equal(response.headers["cache-control"], "no-store");
    assert.equal(response.headers["x-content-type-options"], "nosniff");
    assert.ok(response.headers["content-security-policy"]?.includes("default-src 'none'"));
    assert.equal(response.headers["access-control-allow-origin"], undefined);
  }
});

test("authenticated owner can create/read/update/delete while another session cannot access the same case", async (t) => {
  const h = await harness(t);
  const alice = await session(h.api);
  const bob = await session(h.api);
  const value = ownedCase(alice.ownerId);
  const created = await request(h.api, "POST", "/api/cases", { cookie: alice.cookie, json: value });
  assert.equal(created.status, 201);
  assert.equal(created.headers["etag"], '"1"');
  assert.deepEqual(created.body, { revision: 1, case: value });
  const read = await request(h.api, "GET", `/api/cases/${value.id}`, { cookie: alice.cookie });
  assert.deepEqual(read.body, created.body);
  assert.equal((await request(h.api, "GET", `/api/cases/${value.id}`)).status, 401);
  assert.equal((await request(h.api, "GET", `/api/cases/${value.id}`, { cookie: bob.cookie })).status, 404);
  assert.equal((await request(h.api, "PUT", `/api/cases/${value.id}`, { cookie: bob.cookie, json: { revision: 1, case: value } })).status, 404);
  assert.equal((await request(h.api, "DELETE", `/api/cases/${value.id}`, { cookie: bob.cookie, headers: { "If-Match": '"1"' } })).status, 404);
  assert.equal((await request(h.api, "POST", "/api/cases", { cookie: bob.cookie, json: value })).status, 403);
  const advanced = setCaseMode(value, "advanced");
  const updated = await request(h.api, "PUT", `/api/cases/${value.id}`, { cookie: alice.cookie, json: { revision: 1, case: advanced } });
  assert.equal(updated.status, 200);
  assert.deepEqual(updated.body, { revision: 2, case: advanced });
  assert.equal(updated.headers["etag"], '"2"');
  assert.equal((await request(h.api, "DELETE", `/api/cases/${value.id}`, { cookie: alice.cookie, headers: { "If-Match": '"1"' } })).status, 409);
  assert.equal((await request(h.api, "DELETE", `/api/cases/${value.id}`, { cookie: alice.cookie, headers: { "If-Match": '"2"' } })).status, 204);
  assert.equal((await request(h.api, "GET", `/api/cases/${value.id}`, { cookie: alice.cookie })).status, 404);
});

test("verified evidence and check state survive server/store reload with the same anonymous cookie", async (t) => {
  const h = await harness(t);
  const identity = await session(h.api);
  const value = ownedCase(identity.ownerId, true);
  const created = await request(h.api, "POST", "/api/cases", { cookie: identity.cookie, json: value });
  assert.equal(created.status, 201);
  const before = created.body as StoredCase;
  await h.api.close();
  assert.deepEqual(await h.store.read(identity.ownerId, value.id), before);
  await h.store.close();
  h.store = await FileCaseStore.open(h.directory);
  h.api = await startApiServer({ store: h.store });
  const reloaded = await request(h.api, "GET", `/api/cases/${value.id}`, { cookie: identity.cookie });
  assert.equal(reloaded.status, 200);
  assert.deepEqual(reloaded.body, before);
  const saved = (reloaded.body as StoredCase).case;
  assert.deepEqual(saved.evidence, value.evidence);
  assert.deepEqual(saved.stepResults, value.stepResults);
  assert.deepEqual(saved.verifications, value.verifications);
  assert.deepEqual(getDiagnosticState(saved, value.observations[0]!.id), getDiagnosticState(value, value.observations[0]!.id));
  assert.equal(saved.status, "verified");
});

test("invalid payloads, raw sensitive text and stale revisions cannot replace an existing case", async (t) => {
  const h = await harness(t);
  const identity = await session(h.api);
  const value = ownedCase(identity.ownerId);
  const sessionOnly = structuredClone(value);
  sessionOnly.dataSources[0]!.retention = "session";
  assert.equal((await request(h.api, "POST", "/api/cases", { cookie: identity.cookie, json: sessionOnly })).status, 422);
  assert.equal((await request(h.api, "GET", `/api/cases/${value.id}`, { cookie: identity.cookie })).status, 404);
  assert.equal((await request(h.api, "POST", "/api/cases", { cookie: identity.cookie, json: value })).status, 201);
  const invalid = [
    { ...value, schemaVersion: 2 },
    { ...value, unknownField: true },
    { ...value, redacted: false },
    { ...value, environment: "Authorization: Bearer specimen-secret-not-for-persistence" },
  ];
  for (const body of invalid) {
    const response = await request(h.api, "PUT", `/api/cases/${value.id}`, { cookie: identity.cookie, json: { revision: 1, case: body } });
    assert.equal(response.status, 422);
    assert.equal(response.text.includes("specimen-secret-not-for-persistence"), false);
    assert.deepEqual((await request(h.api, "GET", `/api/cases/${value.id}`, { cookie: identity.cookie })).body, { revision: 1, case: value });
  }
  const next = setCaseMode(value, "advanced");
  const results = await Promise.all([
    request(h.api, "PUT", `/api/cases/${value.id}`, { cookie: identity.cookie, json: { revision: 1, case: next } }),
    request(h.api, "PUT", `/api/cases/${value.id}`, { cookie: identity.cookie, json: { revision: 1, case: next } }),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
  assert.deepEqual((await request(h.api, "GET", `/api/cases/${value.id}`, { cookie: identity.cookie })).body, { revision: 2, case: next });
});

test("private report export preserves evidence references and scoped checks without returning raw captures or ownership", async (t) => {
  const h = await harness(t);
  const alice = await session(h.api);
  const bob = await session(h.api);
  const value = ownedCase(alice.ownerId, true);
  value.evidence[0]!.content += "\nPRIVATE_CAPTURE_MARKER_NOT_FOR_REPORT";
  assert.equal((await request(h.api, "POST", "/api/cases", { cookie: alice.cookie, json: value })).status, 201);
  const reportPath = `/api/cases/${value.id}/report`;
  const response = await request(h.api, "GET", reportPath, { cookie: alice.cookie });
  assert.equal(response.status, 200);
  assert.equal(response.headers["content-type"], "application/json; charset=utf-8");
  assert.equal(response.headers["content-disposition"], 'attachment; filename="whyscope-report.json"');
  assert.equal(response.headers["cache-control"], "no-store");
  assert.equal(response.headers["x-content-type-options"], "nosniff");
  assert.ok(response.headers["content-security-policy"]?.includes("default-src 'none'"));
  assert.equal(response.headers["access-control-allow-origin"], undefined);
  const report = response.body as DiagnosticReport;
  assert.equal(report.format, "whyscope-diagnostic-report");
  assert.equal(report.case.id, value.id);
  assert.deepEqual(report.evidence.map(item => item.id), value.evidence.map(item => item.id));
  assert.deepEqual(report.evidence[0]!.sourceIds, value.evidence[0]!.sourceIds);
  assert.equal(report.evidence[0]!.link, `#evidence:${value.evidence[0]!.id}`);
  assert.equal(report.scope.outcome, "verified");
  assert.equal(report.scope.rootCause, "unknown");
  assert.equal(report.scope.repairTested, false);
  assert.equal(report.history.length, value.stepResults.length);
  assert.equal(report.verificationHistory.length, value.verifications.length);
  assert.equal(report.privacy.rawCapturesIncluded, false);
  assert.equal(report.privacy.publicSharingEnabled, false);
  for (const evidence of report.evidence) assert.equal(Object.hasOwn(evidence, "content"), false);
  for (const privateText of ["PRIVATE_CAPTURE_MARKER_NOT_FOR_REPORT", alice.ownerId, alice.cookie, "ownerId"]) {
    assert.equal(response.text.includes(privateText), false);
  }
  assert.deepEqual((await request(h.api, "GET", `/api/cases/${value.id}`, { cookie: alice.cookie })).body, { revision: 1, case: value });
  assert.equal((await request(h.api, "GET", reportPath)).status, 401);
  assert.equal((await request(h.api, "GET", reportPath, { cookie: bob.cookie })).status, 404);
  assert.equal((await request(h.api, "GET", reportPath, { cookie: alice.cookie, headers: { Origin: "https://example.invalid" } })).status, 403);
  for (const method of ["POST", "PUT", "DELETE"]) {
    assert.equal((await request(h.api, method, reportPath, { cookie: alice.cookie })).status, 405, method);
  }
  assert.equal((await request(h.api, "GET", `${reportPath}?public=true`, { cookie: alice.cookie })).status, 400);
  assert.equal((await request(h.api, "GET", `${reportPath}/extra`, { cookie: alice.cookie })).status, 404);
  assert.equal((await request(h.api, "GET", "/api/cases/%2e%2e%2fprivate/report", { cookie: alice.cookie })).status, 400);
  assert.equal((await request(h.api, "DELETE", `/api/cases/${value.id}`, { cookie: alice.cookie, headers: { "If-Match": '"2"' } })).status, 409);
  assert.equal((await request(h.api, "GET", reportPath, { cookie: alice.cookie })).status, 200);
  assert.equal((await request(h.api, "DELETE", `/api/cases/${value.id}`, { cookie: alice.cookie, headers: { "If-Match": '"1"' } })).status, 204);
  assert.equal((await request(h.api, "GET", reportPath, { cookie: alice.cookie })).status, 404);
  assert.deepEqual(await readdir(join(h.directory, "cases")), []);
});

test("direct saves independently reject unsupported capture content despite client redaction claims", async (t) => {
  const h = await harness(t);
  const identity = await session(h.api);
  const value = ownedCase(identity.ownerId);
  const captures = [
    "HTTP 500\n<script>privatePayloadMarker()</script>",
    'HTTP 500\n<img\nsrc=x\nonerror="privatePayloadMarker()">',
    '{"message":"HTTP 500","details":"privatePayloadMarker"}',
    '[{"message":"HTTP 500","details":"privatePayloadMarker"}]',
    '{"log":{"entries":[{"request":{"headers":[{"name":"Cookie","value":"privatePayloadMarker"}]}}]}}',
    '{"\\u0068eaders":[{"name":"Accept","value":"privatePayloadMarker"}]}',
    "HTTP 500\u0000privatePayloadMarker",
    "HTTP 500\ud800privatePayloadMarker",
    "é".repeat(4_097),
    "HTTP 500\nAuthorization: Bearer privatePayloadMarker",
  ];
  for (const content of captures) {
    const invalid = structuredClone(value);
    invalid.evidence[0]!.content = content;
    assert.equal(invalid.evidence[0]!.redacted, true);
    const response = await request(h.api, "POST", "/api/cases", { cookie: identity.cookie, json: invalid });
    assert.equal(response.status, 422);
    assert.equal(response.text.includes("privatePayloadMarker"), false);
    assert.equal(response.text.includes(content), false);
    assert.deepEqual(await readdir(join(h.directory, "cases")), []);
  }
  // Inert markup inside a bounded plain-text diagnostic remains useful text.
  value.evidence[0]!.content += "\n<div>literal log fragment</div>";
  assert.equal((await request(h.api, "POST", "/api/cases", { cookie: identity.cookie, json: value })).status, 201);
  const invalidUpdate = structuredClone(value);
  invalidUpdate.evidence.push({ ...value.evidence[0]!, id: "untrusted-evidence", content: captures[0]! });
  assert.equal((await request(h.api, "PUT", `/api/cases/${value.id}`, { cookie: identity.cookie, json: { revision: 1, case: invalidUpdate } })).status, 422);
  assert.deepEqual((await request(h.api, "GET", `/api/cases/${value.id}`, { cookie: identity.cookie })).body, { revision: 1, case: value });
});

test("HTTP trust boundary rejects wrong Host/Origin, cross-site metadata, MIME and query paths", async (t) => {
  const h = await harness(t);
  const identity = await session(h.api);
  const cases: { method: string; path: string; options: RequestOptions; status: number }[] = [
    { method: "GET", path: "/api/health", options: { headers: { Host: "example.invalid" } }, status: 403 },
    { method: "GET", path: "/api/session", options: { cookie: identity.cookie, headers: { Origin: "https://example.invalid" } }, status: 403 },
    { method: "GET", path: "/api/session", options: { cookie: identity.cookie, headers: { "Sec-Fetch-Site": "cross-site" } }, status: 403 },
    { method: "GET", path: "/api/session", options: { cookie: identity.cookie, headers: { "Sec-Fetch-Site": "same-site" } }, status: 403 },
    { method: "POST", path: "/api/session", options: { json: {}, headers: { Origin: undefined } }, status: 403 },
    { method: "POST", path: "/api/session", options: { json: {}, headers: { Origin: "null" } }, status: 403 },
    { method: "POST", path: "/api/session", options: { json: {}, headers: { "Content-Type": "text/plain" } }, status: 415 },
    { method: "POST", path: "/api/session", options: { json: {}, headers: { "Content-Encoding": "gzip" } }, status: 415 },
    { method: "GET", path: "/api/health?target=https://example.invalid", options: {}, status: 400 },
    { method: "GET", path: "http://example.invalid/api/health", options: {}, status: 400 },
    { method: "GET", path: "/api/cases/%2e%2e%2fsecret", options: { cookie: identity.cookie }, status: 400 },
    { method: "OPTIONS", path: "/api/cases", options: {}, status: 405 },
    { method: "GET", path: "/api/cases", options: { cookie: identity.cookie }, status: 405 },
  ];
  for (const entry of cases) {
    const response = await request(h.api, entry.method, entry.path, entry.options);
    assert.equal(response.status, entry.status, `${entry.method} ${entry.path}`);
    assert.equal(response.headers["cache-control"], "no-store");
    assert.equal(response.headers["x-content-type-options"], "nosniff");
    assert.equal(response.headers["access-control-allow-origin"], undefined);
    assert.equal(response.text.includes("example.invalid"), false);
  }
});

test("malformed JSON, UTF-8, oversized bodies and invalid envelopes are rejected before persistence", async (t) => {
  const h = await harness(t);
  const identity = await session(h.api);
  for (const body of ["{", "", "null", "[]", '{"extra":true}']) {
    assert.equal((await request(h.api, "POST", "/api/session", { raw: body })).status, 400);
  }
  assert.equal((await request(h.api, "POST", "/api/session", { raw: Buffer.from([0xff, 0xfe]) })).status, 400);
  const large = "x".repeat(MAX_REQUEST_BODY_BYTES + 1);
  // The declared size alone is rejected before upload; do not race a megabyte
  // write against the deliberate early connection close.
  assert.equal((await request(h.api, "POST", "/api/cases", { cookie: identity.cookie, headers: { "Content-Length": String(Buffer.byteLength(large)) } })).status, 413);
  assert.equal((await request(h.api, "POST", "/api/cases", { cookie: identity.cookie, raw: large, headers: { "Transfer-Encoding": "chunked" } })).status, 413);
  for (const envelope of [{}, { revision: 0, case: {} }, { revision: "1", case: {} }, { revision: 1, case: {}, extra: true }]) {
    assert.equal((await request(h.api, "PUT", "/api/cases/case-1", { cookie: identity.cookie, json: envelope })).status, 400);
  }
  assert.equal((await request(h.api, "DELETE", "/api/cases/case-1", { cookie: identity.cookie })).status, 400);
  assert.equal((await request(h.api, "DELETE", "/api/cases/case-1", { cookie: identity.cookie, headers: { "If-Match": "1" } })).status, 400);
  assert.deepEqual(await readdir(join(h.directory, "cases")), []);
});

test("revoking an anonymous session expires its cookie and immediately removes access", async (t) => {
  const h = await harness(t);
  const identity = await session(h.api);
  const value = ownedCase(identity.ownerId);
  assert.equal((await request(h.api, "POST", "/api/cases", { cookie: identity.cookie, json: value })).status, 201);
  const revoked = await request(h.api, "DELETE", "/api/session", { cookie: identity.cookie });
  assert.equal(revoked.status, 204);
  assert.ok(revoked.headers["set-cookie"]?.[0]?.includes("Max-Age=0"));
  assert.equal((await request(h.api, "GET", "/api/session", { cookie: identity.cookie })).status, 401);
  assert.equal((await request(h.api, "GET", `/api/cases/${value.id}`, { cookie: identity.cookie })).status, 401);
  assert.equal((await request(h.api, "GET", `/api/cases/${value.id}/report`, { cookie: identity.cookie })).status, 401);
  const duplicate = `${identity.cookie}; ${identity.cookie}`;
  assert.equal((await request(h.api, "GET", "/api/session", { cookie: duplicate })).status, 401);
});

test("corrupt stored state is not leaked, overwritten or deleted by an API request", async (t) => {
  const h = await harness(t);
  const identity = await session(h.api);
  const value = ownedCase(identity.ownerId);
  assert.equal((await request(h.api, "POST", "/api/cases", { cookie: identity.cookie, json: value })).status, 201);
  const files = await readdir(join(h.directory, "cases"));
  assert.equal(files.length, 1);
  const storedPath = join(h.directory, "cases", files[0]!);
  const corrupt = '{"untrusted":"specimen-corrupt-private-text",';
  await writeFile(storedPath, corrupt, "utf8");
  for (const method of ["GET", "PUT", "DELETE"]) {
    const response = await request(h.api, method, `/api/cases/${value.id}`, {
      cookie: identity.cookie,
      ...(method === "PUT" ? { json: { revision: 1, case: value } } : {}),
      ...(method === "DELETE" ? { headers: { "If-Match": '"1"' } } : {}),
    });
    assert.equal(response.status, 500);
    assert.equal(response.text.includes("specimen-corrupt-private-text"), false);
    assert.equal(response.text.includes(h.directory), false);
    assert.equal(await readFile(storedPath, "utf8"), corrupt);
  }
  const report = await request(h.api, "GET", `/api/cases/${value.id}/report`, { cookie: identity.cookie });
  assert.equal(report.status, 500);
  assert.equal(report.text.includes("specimen-corrupt-private-text"), false);
  assert.equal(report.text.includes(h.directory), false);
  assert.equal(report.headers["content-disposition"], undefined);
  assert.equal(await readFile(storedPath, "utf8"), corrupt);
});
