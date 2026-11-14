import assert from "node:assert/strict";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { test, type TestContext } from "node:test";
import { startDemoApp, type DemoServerEvent } from "../../apps/demo-app/src/server.ts";

type DemoApp = Awaited<ReturnType<typeof startDemoApp>>;
interface HttpResult { status: number; headers: IncomingHttpHeaders; text: string }

async function harness(t: TestContext): Promise<DemoApp> {
  const app = await startDemoApp();
  t.after(() => app.close());
  return app;
}

async function request(app: DemoApp, path: string, options: { method?: string; headers?: Record<string, string> } = {}): Promise<HttpResult> {
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest({
      hostname: "127.0.0.1", port: new URL(app.origin).port,
      path, method: options.method ?? "GET", headers: options.headers, agent: false,
    }, (response) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("error", reject);
      response.on("end", () => resolve({ status: response.statusCode ?? 0, headers: response.headers, text: Buffer.concat(chunks).toString("utf8") }));
    });
    outgoing.on("error", reject);
    outgoing.setTimeout(3_000, () => outgoing.destroy(new Error("The controlled demo request timed out.")));
    outgoing.end();
  });
}

test("controlled demo binds only loopback, serves a labeled lab and restricts resources to itself", async (t) => {
  const app = await harness(t);
  const address = app.server.address();
  assert.ok(address && typeof address !== "string");
  assert.equal(address.address, "127.0.0.1");
  const health = await request(app, "/health");
  assert.equal(health.status, 200);
  assert.deepEqual(JSON.parse(health.text), { status: "ok", provenance: "simulated", access: "loopback-only" });
  const html = await request(app, "/");
  assert.equal(html.status, 200);
  assert.match(html.text, /SIMULATED/);
  for (const label of ["Run connection reset", "Run JavaScript TypeError", "Run HTTP 500", "Open captured evidence"]) assert.ok(html.text.includes(label));
  assert.equal((await request(app, "/index.html")).text, html.text);
  const client = await request(app, "/client.mjs");
  assert.equal(client.status, 200);
  assert.match(client.headers["content-type"] ?? "", /text\/javascript/);
  for (const response of [health, html, client]) {
    assert.equal(response.headers["cache-control"], "no-store");
    assert.equal(response.headers["x-content-type-options"], "nosniff");
    assert.equal(response.headers["access-control-allow-origin"], undefined);
    assert.match(String(response.headers["content-security-policy"] ?? ""), /connect-src 'self'/);
    assert.equal(response.headers["set-cookie"], undefined);
  }
});

test("HTTP 500 comes from a real controlled exception and returns the exact events emitted for each request", async (t) => {
  const emitted: string[] = [];
  t.mock.method(console, "log", (line: string) => emitted.push(line));
  const app = await harness(t);
  const eventIds = new Set<string>();
  const correlationIds = new Set<string>();
  for (let index = 0; index < 3; index += 1) {
    const before = Date.now();
    const offset = emitted.length;
    const response = await request(app, "/api/failure", { headers: { Authorization: "Bearer never-emit-this-test-marker", Cookie: "session=never-emit-this-test-marker" } });
    const after = Date.now();
    assert.equal(response.status, 500);
    const body = JSON.parse(response.text) as { provenance: string; scenario: string; error: { name: string; message: string; stack: string }; events: DemoServerEvent[] };
    assert.equal(body.provenance, "simulated");
    assert.equal(body.scenario, "http");
    assert.equal(body.error.name, "Error");
    assert.match(body.error.stack, /failControlledRequest/);
    assert.match(body.error.stack, /runHttpFailure/);
    assert.ok(body.error.stack.includes(body.error.message));
    assert.equal(body.events.length, 2);
    assert.deepEqual(body.events.map((event) => event.kind), ["request-received", "controlled-error"]);
    assert.deepEqual(emitted.slice(offset).map((line) => JSON.parse(line) as unknown), body.events);
    assert.deepEqual(body.events[1]!.error, body.error);
    assert.equal(body.events[0]!.correlationId, body.events[1]!.correlationId);
    assert.ok(!correlationIds.has(body.events[0]!.correlationId));
    correlationIds.add(body.events[0]!.correlationId);
    for (const event of body.events) {
      assert.ok(!eventIds.has(event.eventId));
      eventIds.add(event.eventId);
      assert.ok(Date.parse(event.timestamp) >= before && Date.parse(event.timestamp) <= after);
      assert.equal(event.provenance, "simulated");
      assert.equal(event.source, "demo-server");
    }
    assert.equal(response.text.includes("never-emit-this-test-marker"), false);
  }
  assert.equal(eventIds.size, 6);
  assert.equal(correlationIds.size, 3);
  assert.equal(emitted.join("\n").includes("never-emit-this-test-marker"), false);
});

test("the connection example repeatedly resets actual TCP requests without an HTTP response", async (t) => {
  const app = await harness(t);
  for (let index = 0; index < 3; index += 1) {
    await assert.rejects(request(app, "/api/reset"), (error: NodeJS.ErrnoException) => error.code === "ECONNRESET");
    assert.equal((await request(app, "/health")).status, 200);
  }
});

test("the lab rejects cross-origin requests, arbitrary destinations, paths and write methods", async (t) => {
  const app = await harness(t);
  const emitted: string[] = [];
  t.mock.method(console, "log", (line: string) => emitted.push(line));
  const rejectedHeaders: Record<string, string>[] = [
    { Host: "untrusted.invalid" },
    { Origin: "https://untrusted.invalid" },
    { "Sec-Fetch-Site": "cross-site" },
    { "Sec-Fetch-Site": "same-site" },
  ];
  for (const headers of rejectedHeaders) {
    const response = await request(app, "/api/failure", { headers });
    assert.equal(response.status, 403);
    assert.equal(response.text.includes("untrusted.invalid"), false);
  }
  for (const path of [
    "/unknown", "/api/failure?target=https://untrusted.invalid", "/api/reset?target=http://169.254.169.254/",
    "http://untrusted.invalid/api/failure", "//untrusted.invalid/api/failure", "/../package.json", "/%2e%2e/package.json",
  ]) assert.equal((await request(app, path)).status, 404, path);
  for (const method of ["POST", "PUT", "DELETE", "OPTIONS"]) {
    const response = await request(app, "/api/failure", { method });
    assert.equal(response.status, 405);
    assert.equal(response.headers["access-control-allow-origin"], undefined);
  }
  assert.equal(emitted.length, 0);
});

test("demo startup rejects invalid ports and close is idempotent", async () => {
  for (const port of [-1, 65_536, 1.5, Number.NaN]) await assert.rejects(startDemoApp({ port }), TypeError);
  const app = await startDemoApp();
  await Promise.all([app.close(), app.close()]);
  assert.equal(app.server.listening, false);
});
