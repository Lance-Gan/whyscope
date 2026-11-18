import assert from "node:assert/strict";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { MAX_REQUEST_BODY_BYTES, SESSION_COOKIE_NAME, startApiServer } from "../../apps/api/src/server.ts";
import { FileCaseStore } from "../../apps/api/src/store.ts";
import { previewTelemetryCapture, type TelemetryCapture } from "../../packages/diagnostic-core/src/telemetry.ts";

const route = "/api/telemetry/demo";
interface HttpResult { status: number; headers: IncomingHttpHeaders; text: string; body: unknown }
interface RequestOptions { json?: unknown; raw?: string | Buffer; cookie?: string; headers?: Record<string, string | undefined> }

async function harness(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), "whyscope-telemetry-api-"));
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

function captured(response: HttpResult): TelemetryCapture {
  assert.equal(response.status, 200, response.text);
  privateResponse(response);
  // Validate the actual API payload at the same untrusted-data boundary as UI intake.
  const value = previewTelemetryCapture(response.body).capture;
  assert.deepEqual(value, response.body);
  assert.equal(value.request.method, "GET");
  assert.equal(value.request.path, "/failure");
  assert.equal(value.request.statusCode, 500);
  return value;
}

test("telemetry requires a current owner session and never creates one implicitly", async t => {
  const { api, directory } = await harness(t);
  for (const cookie of [undefined, `${SESSION_COOKIE_NAME}=invalid`, `${SESSION_COOKIE_NAME}=${"a".repeat(64)}`]) {
    const response = await request(api, "POST", route, { json: { sampling: "on" }, ...(cookie ? { cookie } : {}) });
    assert.equal(response.status, 401);
    privateResponse(response);
    assert.doesNotMatch(response.text, /traceId|spanId|resourceSpans/);
  }
  assert.deepEqual(await readdir(join(directory, "sessions")), []);
  const identity = await session(api);
  assert.equal((await request(api, "POST", route, { cookie: `${identity.cookie}; ${identity.cookie}`, json: { sampling: "on" } })).status, 401);
  assert.equal((await request(api, "DELETE", "/api/session", { cookie: identity.cookie })).status, 204);
  assert.equal((await request(api, "POST", route, { cookie: identity.cookie, json: { sampling: "on" } })).status, 401);
  assert.deepEqual(await readdir(join(directory, "cases")), []);
});

test("telemetry preserves Host, Origin, Fetch-Site, MIME and encoding boundaries", async t => {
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
    const response = await request(api, "POST", route, { cookie, json: { sampling: "on" }, headers: scenario.headers });
    assert.equal(response.status, scenario.status, JSON.stringify(scenario.headers));
    privateResponse(response);
    assert.doesNotMatch(response.text, /untrusted\.invalid|traceId|spanId/);
  }
  for (const method of ["GET", "PUT", "DELETE", "OPTIONS"]) {
    assert.equal((await request(api, method, route, { cookie })).status, 405, method);
  }
  assert.equal((await request(api, "POST", `${route}?target=http://untrusted.invalid`, { cookie, json: { sampling: "on" } })).status, 400);
  assert.equal((await request(api, "POST", `${route}/extra`, { cookie, json: { sampling: "on" } })).status, 404);
  assert.deepEqual(await readdir(join(directory, "cases")), []);
});

test("telemetry accepts only the bounded sampling choice, never caller URLs, headers, logs or ownership", async t => {
  const { api, directory } = await harness(t);
  const { cookie } = await session(api);
  const privateMarker = "authored-private-value-do-not-reflect";
  const invalid: unknown[] = [
    null, [], {}, "on", { sampling: true }, { sampling: null }, { sampling: "ON" }, { sampling: "unknown" },
    { sampling: "on", url: `http://127.0.0.1/${privateMarker}` },
    { sampling: "off", headers: { Authorization: `Bearer ${privateMarker}` } },
    { sampling: "on", ownerId: privateMarker },
    { sampling: "on", logs: [{ body: privateMarker }] },
    { sampling: "off", endpoint: `https://untrusted.invalid/${privateMarker}` },
  ];
  for (const json of invalid) {
    const response = await request(api, "POST", route, { cookie, json });
    assert.equal(response.status, 400);
    privateResponse(response);
    assert.equal(response.text.includes(privateMarker), false);
    assert.equal(response.text.includes(directory), false);
  }
  for (const raw of ["", "{", Buffer.from([0xff, 0xfe]), '{"sampling":"on","__proto__":{"polluted":true}}']) {
    assert.equal((await request(api, "POST", route, { cookie, raw })).status, 400);
  }
  // Reject the declared size before sending an oversized upload into an endpoint
  // that accepts only a tiny, fixed control envelope.
  assert.equal((await request(api, "POST", route, { cookie, headers: { "Content-Length": String(MAX_REQUEST_BODY_BYTES + 1) } })).status, 413);
  assert.deepEqual(await readdir(join(directory, "cases")), []);
});

test("authenticated telemetry emits real cross-service IDs and timestamps without automatically saving a case", async t => {
  const { api, directory } = await harness(t);
  const identity = await session(api);
  const before = Date.now();
  const response = await request(api, "POST", route, { cookie: identity.cookie, json: { sampling: "on" } });
  const after = Date.now();
  const value = captured(response);
  assert.equal(value.sampling, "on");
  assert.equal(value.spans.length, 3);
  assert.equal(value.logs.length, 2);
  assert.equal(new Set(value.spans.map(span => span.serviceName)).size, 2);
  assert.equal(new Set(value.spans.map(span => span.traceId)).size, 1);
  assert.equal(new Set(value.spans.map(span => span.spanId)).size, 3);
  assert.ok(Date.parse(value.request.occurredAt) >= before && Date.parse(value.request.occurredAt) <= after);
  assert.ok(Date.parse(value.collectedAt) >= Date.parse(value.request.occurredAt) && Date.parse(value.collectedAt) <= after);
  let crossServiceParents = 0;
  for (const span of value.spans) {
    assert.match(span.traceId, /^[0-9a-f]{32}$/);
    assert.match(span.spanId, /^[0-9a-f]{16}$/);
    assert.ok(span.startTime !== null && span.endTime !== null && span.startTimeUnixNano !== null && span.endTimeUnixNano !== null);
    assert.ok(Date.parse(span.startTime) >= before && Date.parse(span.endTime) <= after);
    if (span.parentSpanId !== null) {
      const parent = value.spans.find(candidate => candidate.traceId === span.traceId && candidate.spanId === span.parentSpanId);
      assert.ok(parent, "The controlled lab must export the actual propagated parent");
      if (parent.serviceName !== span.serviceName) crossServiceParents++;
    }
  }
  assert.equal(crossServiceParents, 1);
  for (const log of value.logs) {
    assert.ok(log.time !== null && log.timeUnixNano !== null && log.observedTime !== null);
    assert.ok(value.spans.some(span => span.traceId === log.traceId && span.spanId === log.spanId && span.serviceName === log.serviceName));
  }
  for (const privateValue of [identity.cookie, identity.ownerId, directory]) assert.equal(response.text.includes(privateValue), false);
  assert.deepEqual(await readdir(join(directory, "cases")), []);
});

test("sampling off returns actual unrecorded contexts without manufacturing missing spans", async t => {
  const { api, directory } = await harness(t);
  const { cookie } = await session(api);
  const value = captured(await request(api, "POST", route, { cookie, json: { sampling: "off" } }));
  assert.equal(value.sampling, "off");
  assert.deepEqual(value.spans, []);
  assert.equal(value.logs.length, 2);
  for (const log of value.logs) {
    assert.match(log.traceId ?? "", /^[0-9a-f]{32}$/);
    assert.match(log.spanId ?? "", /^[0-9a-f]{16}$/);
    assert.ok(log.time !== null);
  }
  assert.equal(new Set(value.logs.map(log => log.traceId)).size, 1);
  assert.deepEqual(await readdir(join(directory, "cases")), []);
});

test("the real telemetry lab has one module-wide run at a time and releases its busy gate", async t => {
  const first = await harness(t);
  const second = await harness(t);
  const firstIdentity = await session(first.api);
  const secondIdentity = await session(second.api);
  const simultaneous = await Promise.all([
    request(first.api, "POST", route, { cookie: firstIdentity.cookie, json: { sampling: "on" } }),
    request(second.api, "POST", route, { cookie: secondIdentity.cookie, json: { sampling: "on" } }),
  ]);
  assert.deepEqual(simultaneous.map(result => result.status).sort(), [200, 429]);
  const busy = simultaneous.find(result => result.status === 429)!;
  assert.deepEqual(busy.body, { error: { code: "TELEMETRY_BUSY", message: "The request was rejected by the local API boundary." } });
  privateResponse(busy);
  const firstCapture = captured(simultaneous.find(result => result.status === 200)!);
  const next = captured(await request(second.api, "POST", route, { cookie: secondIdentity.cookie, json: { sampling: "on" } }));
  assert.notEqual(firstCapture.spans[0]!.traceId, next.spans[0]!.traceId, "Separate actual requests must not reuse a prerecorded trace");
  assert.deepEqual(await readdir(join(first.directory, "cases")), []);
  assert.deepEqual(await readdir(join(second.directory, "cases")), []);
});

test("an unsafe exporter environment fails with a private 503 and releases the gate without a mock provider", async t => {
  const { api, directory } = await harness(t);
  const { cookie } = await session(api);
  const key = "OTEL_EXPORTER_OTLP_ENDPOINT";
  const previous = process.env[key];
  const marker = "authored-invalid-exporter-config-not-a-url";
  try {
    // This intentionally invalid, test-process-only value cannot identify an
    // external destination. The real lab rejects it before creating exporters.
    process.env[key] = marker;
    const failed = await request(api, "POST", route, { cookie, json: { sampling: "on" } });
    assert.equal(failed.status, 503);
    assert.deepEqual(failed.body, { error: { code: "TELEMETRY_UNAVAILABLE", message: "The local request could not be completed." } });
    privateResponse(failed);
    assert.equal(failed.text.includes(marker), false);
    assert.equal(failed.text.includes(directory), false);
    assert.doesNotMatch(failed.text, /stack|telemetry-lab|OTEL_EXPORTER/);
  } finally {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  }
  const recovered = captured(await request(api, "POST", route, { cookie, json: { sampling: "on" } }));
  assert.equal(recovered.spans.length, 3);
  assert.deepEqual(await readdir(join(directory, "cases")), []);
});
