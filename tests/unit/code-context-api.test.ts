import assert from "node:assert/strict";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { MAX_REQUEST_BODY_BYTES, SESSION_COOKIE_NAME, startApiServer } from "../../apps/api/src/server.ts";
import { FileCaseStore } from "../../apps/api/src/store.ts";
import { previewCodeContextCapture, createCaseFromCodeContext, buildCodeContextView, type CodeContextCapture } from "../../packages/diagnostic-core/src/code-context.ts";

const route = "/api/code-context/demo";
interface HttpResult { status: number; headers: IncomingHttpHeaders; text: string; body: unknown }
interface RequestOptions { json?: unknown; raw?: string | Buffer; cookie?: string; headers?: Record<string, string | undefined> }

async function harness(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), "whyscope-code-context-api-"));
  const store = await FileCaseStore.open(directory);
  let api: Awaited<ReturnType<typeof startApiServer>>;
  try { api = await startApiServer({ store }); }
  catch (error) { await store.close(); await rm(directory, { recursive: true, force: true }); throw error; }
  t.after(async () => { await api.close(); await store.close(); await rm(directory, { recursive: true, force: true }); });
  return { api, directory };
}

async function request(api: Awaited<ReturnType<typeof startApiServer>>, method: string, path: string, options: RequestOptions = {}): Promise<HttpResult> {
  const headers: Record<string, string> = {};
  if (["POST", "PUT", "DELETE"].includes(method)) {
    headers["Origin"] = api.origin;
    headers["Content-Type"] = "application/json";
  }
  if (options.cookie) headers["Cookie"] = options.cookie;
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    const previous = Object.keys(headers).find(key => key.toLowerCase() === name.toLowerCase());
    if (previous) delete headers[previous];
    if (value !== undefined) headers[name] = value;
  }
  const payload = options.raw ?? (options.json === undefined ? undefined : JSON.stringify(options.json));
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest({ hostname: "127.0.0.1", port: Number(new URL(api.origin).port), method, path, headers }, response => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("error", reject);
      response.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve({ status: response.statusCode ?? 0, headers: response.headers, text, body: text ? JSON.parse(text) as unknown : undefined });
      });
    });
    outgoing.on("error", reject);
    outgoing.end(payload);
  });
}

async function session(api: Awaited<ReturnType<typeof startApiServer>>) {
  const created = await request(api, "POST", "/api/session", { json: {} });
  assert.equal(created.status, 201);
  const cookie = created.headers["set-cookie"]?.[0]?.split(";")[0];
  assert.ok(cookie);
  return { cookie, ownerId: (created.body as { ownerId: string }).ownerId };
}

function privateResponse(response: HttpResult): void {
  assert.equal(response.headers["cache-control"], "no-store");
  assert.equal(response.headers["x-content-type-options"], "nosniff");
  assert.ok(response.headers["content-security-policy"]?.includes("default-src 'none'"));
  assert.equal(response.headers["access-control-allow-origin"], undefined);
  assert.equal(response.headers["set-cookie"], undefined);
}

const permitted = (sourceMap: "present" | "missing") => ({ permission: "read-controlled-repository", sourceMap });
function captured(response: HttpResult): CodeContextCapture {
  assert.equal(response.status, 200, response.text);
  privateResponse(response);
  const value = previewCodeContextCapture(response.body).capture;
  assert.deepEqual(value, response.body);
  return value;
}
function view(capture: CodeContextCapture, ownerId: string) {
  return buildCodeContextView(createCaseFromCodeContext(capture, {
    caseId: "case-controlled-code-api", ownerId, recordedAt: new Date().toISOString(), retention: "session",
  }));
}

test("code context requires an authenticated session before reading repository data", async t => {
  const { api, directory } = await harness(t);
  for (const cookie of [undefined, `${SESSION_COOKIE_NAME}=invalid`, `${SESSION_COOKIE_NAME}=${"a".repeat(64)}`]) {
    const response = await request(api, "POST", route, { json: permitted("present"), ...(cookie ? { cookie } : {}) });
    assert.equal(response.status, 401);
    privateResponse(response);
    assert.doesNotMatch(response.text, /commitSha|sourcePath|stack|repository/);
  }
  assert.deepEqual(await readdir(join(directory, "sessions")), []);
  const identity = await session(api);
  assert.equal((await request(api, "POST", route, { cookie: `${identity.cookie}; ${identity.cookie}`, json: permitted("present") })).status, 401);
  assert.equal((await request(api, "DELETE", "/api/session", { cookie: identity.cookie })).status, 204);
  assert.equal((await request(api, "POST", route, { cookie: identity.cookie, json: permitted("present") })).status, 401);
  assert.deepEqual(await readdir(join(directory, "cases")), []);
});

test("repository reads require the exact explicit permission and reject broader or missing grants", async t => {
  const { api, directory } = await harness(t);
  const { cookie } = await session(api);
  for (const permission of [null, false, true, "", "read-repository", "read-all-repositories", "write-controlled-repository", "read-controlled-repository "]) {
    const response = await request(api, "POST", route, { cookie, json: { permission, sourceMap: "present" } });
    assert.equal(response.status, 403);
    assert.deepEqual(response.body, { error: { code: "REPOSITORY_PERMISSION_REQUIRED", message: "The request was rejected by the local API boundary." } });
    privateResponse(response);
  }
  assert.equal((await request(api, "POST", route, { cookie, json: { sourceMap: "present" } })).status, 400);
  assert.deepEqual(await readdir(join(directory, "cases")), []);
});

test("code context enforces the existing host, origin, MIME, method and request-size boundary", async t => {
  const { api, directory } = await harness(t);
  const { cookie } = await session(api);
  const denied: { headers: RequestOptions["headers"]; status: number }[] = [
    { headers: { Host: "untrusted.invalid" }, status: 403 },
    { headers: { Origin: undefined }, status: 403 },
    { headers: { Origin: "null" }, status: 403 },
    { headers: { Origin: "https://untrusted.invalid" }, status: 403 },
    { headers: { "Sec-Fetch-Site": "cross-site" }, status: 403 },
    { headers: { "Sec-Fetch-Site": "same-site" }, status: 403 },
    { headers: { "Content-Type": undefined }, status: 415 },
    { headers: { "Content-Type": "text/plain" }, status: 415 },
    { headers: { "Content-Type": "application/json; charset=utf-16" }, status: 415 },
    { headers: { "Content-Encoding": "gzip" }, status: 415 },
  ];
  for (const scenario of denied) {
    const response = await request(api, "POST", route, { cookie, json: permitted("present"), headers: scenario.headers });
    assert.equal(response.status, scenario.status, JSON.stringify(scenario.headers));
    privateResponse(response);
    assert.doesNotMatch(response.text, /untrusted\.invalid|commitSha|sourcePath/);
  }
  for (const method of ["GET", "PUT", "DELETE", "OPTIONS"]) {
    assert.equal((await request(api, method, route, { cookie })).status, 405, method);
  }
  assert.equal((await request(api, "POST", `${route}?repository=private`, { cookie, json: permitted("present") })).status, 400);
  assert.equal((await request(api, "POST", `${route}/extra`, { cookie, json: permitted("present") })).status, 404);
  assert.equal((await request(api, "POST", route, { cookie, headers: { "Content-Length": String(MAX_REQUEST_BODY_BYTES + 1) } })).status, 413);
  assert.deepEqual(await readdir(join(directory, "cases")), []);
});

test("code context cannot select caller repositories, revisions, paths, URLs, headers or scripts", async t => {
  const { api, directory } = await harness(t);
  const { cookie } = await session(api);
  const marker = "authored-private-context-do-not-reflect";
  const invalid: unknown[] = [
    null, [], {}, "present", { permission: "read-controlled-repository" },
    { permission: "read-controlled-repository", sourceMap: true },
    { permission: "read-controlled-repository", sourceMap: "automatic" },
    { ...permitted("present"), repository: `/private/${marker}` },
    { ...permitted("present"), revision: `--upload-pack=${marker}` },
    { ...permitted("present"), path: `../../${marker}` },
    { ...permitted("present"), url: `https://untrusted.invalid/${marker}` },
    { ...permitted("missing"), headers: { Authorization: `Bearer ${marker}` } },
    { ...permitted("present"), sourceMapUrl: `file:///private/${marker}` },
    { ...permitted("present"), script: marker },
    { ...permitted("present"), ownerId: marker },
  ];
  for (const json of invalid) {
    const response = await request(api, "POST", route, { cookie, json });
    assert.equal(response.status, 400);
    privateResponse(response);
    assert.equal(response.text.includes(marker), false);
    assert.equal(response.text.includes(directory), false);
  }
  for (const raw of ["", "{", Buffer.from([0xff, 0xfe]), '{"permission":"read-controlled-repository","sourceMap":"present","__proto__":{"polluted":true}}']) {
    assert.equal((await request(api, "POST", route, { cookie, raw })).status, 400);
  }
  assert.deepEqual(await readdir(join(directory, "cases")), []);
});

test("authorized code context reads a real local commit and maps actual errors without saving or claiming a cause", async t => {
  const { api, directory } = await harness(t);
  const identity = await session(api);
  const before = Date.now();
  const response = await request(api, "POST", route, { cookie: identity.cookie, json: permitted("present") });
  const after = Date.now();
  const value = captured(response);
  assert.match(value.repository.commitSha, /^[0-9a-f]{40}$/);
  assert.match(value.release.artifactSha256, /^[0-9a-f]{64}$/);
  assert.match(value.release.sourceMapSha256 ?? "", /^[0-9a-f]{64}$/);
  assert.equal(value.release.artifactFile, "dist/failure.cjs");
  assert.ok(Date.parse(value.repository.committedAt) >= Math.floor(before / 1000) * 1000);
  assert.ok(Date.parse(value.repository.committedAt) <= after);
  assert.ok(Date.parse(value.release.activatedAt) >= before && Date.parse(value.release.activatedAt) <= after);
  assert.ok(Date.parse(value.collectedAt) >= Date.parse(value.release.activatedAt) && Date.parse(value.collectedAt) <= after);
  assert.equal(value.errors.length, 3);
  for (const error of value.errors) {
    assert.ok(error.occurredAt !== null && Date.parse(error.occurredAt) >= before && Date.parse(error.occurredAt) <= after);
    assert.equal(error.generated.file, "dist/failure.cjs");
    assert.equal(error.mapping.status, "mapped");
    assert.equal(error.mapping.sourcePath, "src/failure.ts");
    assert.ok(error.mapping.line !== null && error.mapping.line > 0);
    assert.ok(error.mapping.column !== null && error.mapping.column > 0);
    assert.ok(error.mapping.excerpt);
  }
  const mapped = view(value, identity.ownerId);
  assert.deepEqual(mapped.groups.map(group => group.count).sort(), [1, 2]);
  const diagnostic = createCaseFromCodeContext(value, {
    caseId: "case-code-api-provenance", ownerId: identity.ownerId, recordedAt: new Date().toISOString(), retention: "session",
  });
  assert.equal(diagnostic.verifications.length, 0);
  assert.ok(diagnostic.relations.every(relation => relation.kind === "occurred-near-in-time"));
  assert.ok(diagnostic.relations.every(relation => relation.epistemicState === "derived"));
  for (const privateValue of [identity.cookie, identity.ownerId, directory]) assert.equal(response.text.includes(privateValue), false);
  assert.doesNotMatch(response.text, /\/private\/|\/tmp\/|\/Users\/|file:\/\//);
  assert.deepEqual(await readdir(join(directory, "cases")), []);
});

test("missing source maps preserve generated frames and separate duplicate from distinct actual errors", async t => {
  const { api, directory } = await harness(t);
  const identity = await session(api);
  const value = captured(await request(api, "POST", route, { cookie: identity.cookie, json: permitted("missing") }));
  assert.equal(value.release.sourceMapSha256, null);
  assert.equal(value.errors.length, 3);
  for (const error of value.errors) {
    assert.equal(error.mapping.status, "missing");
    assert.equal(error.mapping.sourcePath, null);
    assert.equal(error.mapping.line, null);
    assert.equal(error.mapping.column, null);
    assert.equal(error.mapping.excerpt, null);
    assert.ok(error.mapping.reason);
    assert.equal(error.generated.file, "dist/failure.cjs");
    assert.ok(error.stack.includes("dist/failure.cjs"));
  }
  assert.deepEqual(view(value, identity.ownerId).groups.map(group => group.count).sort(), [1, 2]);
  assert.deepEqual(await readdir(join(directory, "cases")), []);
});

test("code-context concurrency is bounded across API instances and error grouping stays stable across real runs", async t => {
  const first = await harness(t);
  const second = await harness(t);
  const firstIdentity = await session(first.api);
  const secondIdentity = await session(second.api);
  const simultaneous = await Promise.all([
    request(first.api, "POST", route, { cookie: firstIdentity.cookie, json: permitted("present") }),
    request(second.api, "POST", route, { cookie: secondIdentity.cookie, json: permitted("present") }),
  ]);
  assert.deepEqual(simultaneous.map(response => response.status).sort(), [200, 429]);
  const busy = simultaneous.find(response => response.status === 429)!;
  assert.deepEqual(busy.body, { error: { code: "CODE_CONTEXT_BUSY", message: "The request was rejected by the local API boundary." } });
  privateResponse(busy);
  const earlier = captured(simultaneous.find(response => response.status === 200)!);
  const later = captured(await request(second.api, "POST", route, { cookie: secondIdentity.cookie, json: permitted("present") }));
  assert.deepEqual(view(earlier, firstIdentity.ownerId).groups.map(group => group.id).sort(), view(later, secondIdentity.ownerId).groups.map(group => group.id).sort());
  assert.deepEqual(await readdir(join(first.directory, "cases")), []);
  assert.deepEqual(await readdir(join(second.directory, "cases")), []);
});
