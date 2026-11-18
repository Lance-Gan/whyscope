import assert from "node:assert/strict";
import { request } from "node:http";
import { connect } from "node:net";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { logs, trace } from "@opentelemetry/api";
import { runTelemetryDemo, startTelemetryCollector } from "../../apps/demo-app/src/telemetry-lab.ts";
import { previewTelemetryCapture } from "../../packages/diagnostic-core/src/index.ts";

type Collector = Awaited<ReturnType<typeof startTelemetryCollector>>;

async function post(collector: Collector, body: Buffer | string, options: {
  path?: string; method?: string; headers?: Record<string, string>;
} = {}): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request(`${collector.origin}${options.path ?? "/v1/logs"}`, {
      method: options.method ?? "POST", agent: false,
      headers: {
        "content-type": "application/json", "x-whyscope-local-capability": collector.capability,
        ...options.headers,
      },
    }, (res) => {
      let text = "";
      res.on("data", (chunk: Buffer) => { text += chunk.toString(); });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: text }));
      res.on("error", reject);
    });
    req.setTimeout(4_000, () => req.destroy(new Error("Test request timed out.")));
    req.on("error", reject);
    req.end(body);
  });
}

function otlpLogs(count = 1): string {
  return JSON.stringify({ resourceLogs: [{
    resource: { attributes: [{ key: "service.name", value: { stringValue: "collector-test" } }] },
    scopeLogs: [{ logRecords: Array.from({ length: count }, () => ({
      body: { stringValue: "Controlled test entry" }, severityText: "ERROR", severityNumber: 17,
    })) }],
  }] });
}

test("real local HTTP/JSON telemetry preserves cross-service execution parents and log context", async () => {
  const started = Date.now();
  const capture = await runTelemetryDemo({ sampling: "on" });
  const finished = Date.now();
  assert.equal(capture.request.statusCode, 500);
  assert.equal(capture.spans.length, 3);
  assert.equal(capture.logs.length, 2);
  assert.deepEqual(previewTelemetryCapture(capture).capture, capture);
  const ingress = capture.spans.find((span) => span.parentSpanId === null)!;
  const client = capture.spans.find((span) => span.name === "GET worker /failure")!;
  const worker = capture.spans.find((span) => span.serviceName === "whyscope-demo-worker")!;
  assert.equal(ingress.serviceName, "whyscope-demo-gateway");
  assert.equal(client.parentSpanId, ingress.spanId);
  assert.equal(worker.parentSpanId, client.spanId);
  assert.equal(new Set(capture.spans.map((span) => span.traceId)).size, 1);
  for (const span of capture.spans) {
    assert.equal(span.status, "error");
    assert.equal(span.attributes["http.response.status_code"], 500);
    assert.ok(span.startTime && Date.parse(span.startTime) >= started && Date.parse(span.startTime) <= finished);
    assert.ok(span.endTimeUnixNano && span.startTimeUnixNano && BigInt(span.endTimeUnixNano) >= BigInt(span.startTimeUnixNano));
  }
  for (const log of capture.logs) {
    assert.ok(capture.spans.some((span) => span.traceId === log.traceId && span.spanId === log.spanId && span.serviceName === log.serviceName));
    assert.equal(log.severityText, "ERROR");
    assert.ok(log.time && Date.parse(log.time) >= started && Date.parse(log.time) <= finished);
  }
  assert.doesNotMatch(JSON.stringify(capture), /x-whyscope-local-capability|traceparent|127\.0\.0\.1|stacktrace|file:\/\//);
});

test("sequential and concurrent real runs flush sampled-off logs without fabricated spans or global providers", async () => {
  const globalTracer = trace.getTracerProvider();
  const globalLogger = logs.getLoggerProvider();
  const beforeServers = process.getActiveResourcesInfo().filter((type) => type === "TCPServerWrap").length;
  const on = await runTelemetryDemo({ sampling: "on" });
  const off = await runTelemetryDemo({ sampling: "off" });
  const concurrent = await Promise.all([runTelemetryDemo({ sampling: "off" }), runTelemetryDemo({ sampling: "on" })]);
  const captures = [on, off, ...concurrent];
  for (const capture of captures) {
    assert.equal(capture.request.statusCode, 500);
    assert.equal(capture.logs.length, 2);
    assert.equal(capture.spans.length, capture.sampling === "on" ? 3 : 0);
    assert.ok(capture.logs.every((log) => log.traceId !== null && log.spanId !== null));
    assert.equal(new Set(capture.logs.map((log) => log.traceId)).size, 1);
  }
  assert.equal(new Set(captures.map((capture) => capture.logs[0]!.traceId)).size, 4);
  assert.equal(trace.getTracerProvider(), globalTracer);
  assert.equal(logs.getLoggerProvider(), globalLogger);
  await setImmediate();
  assert.equal(process.getActiveResourcesInfo().filter((type) => type === "TCPServerWrap").length, beforeServers);
});

test("collector rejects missing capability, wrong Host, browser Origin, wrong route and media type", async () => {
  const collector = await startTelemetryCollector();
  try {
    const checks: Array<{ path?: string; method?: string; headers?: Record<string, string>; status: number }> = [
      { headers: { "x-whyscope-local-capability": "" }, status: 403 },
      { headers: { host: "untrusted.invalid" }, status: 403 },
      { headers: { origin: "http://127.0.0.1:4183" }, status: 403 },
      { path: "/v1/logs?ignored=no", status: 404 },
      { method: "PUT", status: 404 },
      { headers: { "content-type": "text/plain" }, status: 415 },
      { headers: { "content-encoding": "gzip" }, status: 415 },
    ];
    for (const options of checks) {
      const response = await post(collector, otlpLogs(), options);
      assert.equal(response.status, options.status);
      assert.equal(response.body, "{}");
    }
    assert.deepEqual(collector.read(), { spans: [], logs: [], rejected: true });
  } finally { await collector.close(); }
});

test("collector rejects malformed JSON, invalid UTF-8 and oversized input before retaining data", async () => {
  const collector = await startTelemetryCollector();
  try {
    assert.equal((await post(collector, "{")).status, 400);
    const malformed = Buffer.concat([Buffer.from('{"resourceLogs":[],"ignored":"'), Buffer.from([0xff]), Buffer.from('"}')]);
    assert.equal((await post(collector, malformed)).status, 400);
    assert.equal((await post(collector, "x".repeat(65_537), { headers: { "content-length": "65537" } })).status, 413);
    assert.equal((await post(collector, '{"__proto__":{"polluted":true}}')).status, 400);
    assert.deepEqual(collector.read(), { spans: [], logs: [], rejected: true });
  } finally { await collector.close(); }
});

test("real collector redacts ingress and discards private fields before retaining normalized logs", async () => {
  const collector = await startTelemetryCollector();
  try {
    const body = JSON.stringify({ resourceLogs: [{
      resource: { attributes: [{ key: "service.name", value: { stringValue: "controlled-test" } }] },
      scopeLogs: [{ logRecords: [{
        body: { stringValue: "password=synthetic-not-a-real-credential" },
        attributes: [{ key: "http.request.header.authorization", value: { stringValue: "synthetic-private-header" } }],
      }] }],
    }] });
    assert.equal((await post(collector, body)).status, 200);
    const retained = collector.read();
    assert.equal(retained.logs.length, 1);
    assert.deepEqual(retained.logs[0]!.attributes, {});
    assert.doesNotMatch(JSON.stringify(retained), /synthetic-not-a-real-credential|synthetic-private-header/);
    assert.match(retained.logs[0]!.body, /REDACTED/i);
  } finally { await collector.close(); }
});

test("collector enforces aggregate record and request counts and deletes its in-memory records on close", async () => {
  const collector = await startTelemetryCollector();
  try {
    assert.equal((await post(collector, otlpLogs(60))).status, 200);
    assert.equal((await post(collector, otlpLogs())).status, 413);
    assert.equal(collector.read().logs.length, 60);
    for (let index = 0; index < 14; index++) assert.equal((await post(collector, otlpLogs(0))).status, 200);
    assert.equal((await post(collector, otlpLogs(0))).status, 429);
  } finally { await collector.close(); }
  assert.deepEqual(collector.read().logs, []);
  await assert.rejects(post(collector, otlpLogs()));
});

test("collector closes an incomplete authenticated body within its read timeout", async () => {
  const collector = await startTelemetryCollector();
  try {
    const url = new URL(collector.origin);
    await new Promise<void>((resolve, reject) => {
      const socket = connect(Number(url.port), "127.0.0.1");
      socket.setTimeout(4_000, () => { socket.destroy(); reject(new Error("Collector did not bound body reading.")); });
      socket.on("connect", () => socket.write(`POST /v1/logs HTTP/1.1\r\nHost: ${url.host}\r\nContent-Type: application/json\r\nContent-Length: 100\r\nx-whyscope-local-capability: ${collector.capability}\r\n\r\n{`));
      socket.on("data", () => {});
      socket.on("error", (error: NodeJS.ErrnoException) => { if (error.code !== "ECONNRESET") reject(error); });
      socket.on("close", () => resolve());
    });
    assert.deepEqual(collector.read().logs, []);
  } finally { await collector.close(); }
});

test("lab refuses environment exporter configuration and unsupported options without reading values", async () => {
  const key = "OTEL_EXPORTER_OTLP_CLIENT_KEY";
  const previous = process.env[key];
  process.env[key] = "synthetic-file-that-must-not-be-read";
  try {
    await assert.rejects(runTelemetryDemo({ sampling: "on" }), /does not accept environment-based OTLP/);
    assert.equal(process.env[key], "synthetic-file-that-must-not-be-read");
  } finally {
    if (previous === undefined) delete process.env[key]; else process.env[key] = previous;
  }
  await assert.rejects(runTelemetryDemo({ sampling: "unknown" } as unknown as { sampling: "on" }), /Choose sampling/);
  await assert.rejects(runTelemetryDemo({ sampling: "on", endpoint: "https://untrusted.invalid" } as { sampling: "on" }), /Choose sampling/);
});
