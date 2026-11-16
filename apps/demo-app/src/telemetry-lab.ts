import { randomBytes, timingSafeEqual } from "node:crypto";
import { Agent, createServer, request, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import {
  ROOT_CONTEXT, SeverityNumber, SpanKind, SpanStatusCode,
  defaultTextMapGetter, defaultTextMapSetter, trace,
} from "@opentelemetry/api";
import { W3CTraceContextPropagator } from "@opentelemetry/core";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { AlwaysOffSampler, AlwaysOnSampler, SimpleSpanProcessor, TracerProvider } from "@opentelemetry/sdk-trace";
import { BatchLogRecordProcessor, LoggerProvider } from "@opentelemetry/sdk-logs";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import {
  MAX_TELEMETRY_LOGS, MAX_TELEMETRY_SPANS, normalizeOtlpExport, previewTelemetryCapture, type TelemetryCapture,
} from "../../../packages/diagnostic-core/src/index.ts";

const BODY_LIMIT = 65_536;
const TIMEOUT_MS = 2_000;
const CAPABILITY_HEADER = "x-whyscope-local-capability";
const propagator = new W3CTraceContextPropagator();

function localOrigin(server: Server): string {
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Local telemetry service did not start.");
  return `http://127.0.0.1:${address.port}`;
}

async function listen(server: Server): Promise<void> {
  server.requestTimeout = TIMEOUT_MS;
  server.headersTimeout = TIMEOUT_MS;
  server.keepAliveTimeout = 100;
  server.maxConnections = 8;
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => { server.off("error", reject); resolve(); });
  });
}

async function close(server: Server): Promise<void> {
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections();
  });
}

function authorized(req: IncomingMessage, server: Server, capability: string): boolean {
  const supplied = req.headers[CAPABILITY_HEADER];
  return req.headers.host === new URL(localOrigin(server)).host
    && req.headers.origin === undefined
    && typeof supplied === "string"
    && Buffer.byteLength(supplied) === Buffer.byteLength(capability)
    && timingSafeEqual(Buffer.from(supplied), Buffer.from(capability));
}

function reply(res: ServerResponse, status: number, text = "{}"): void {
  res.writeHead(status, {
    "Content-Type": "application/json", "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff", "Connection": "close",
  });
  res.end(text);
}

class IntakeError extends Error {
  readonly status: number;
  constructor(status: number) { super("Telemetry intake rejected."); this.status = status; }
}

async function jsonBody(req: IncomingMessage): Promise<unknown> {
  const length = req.headers["content-length"];
  if (length && (!/^\d+$/.test(length) || Number(length) > BODY_LIMIT)) throw new IntakeError(413);
  const buffers: Buffer[] = [];
  let bytes = 0;
  const timer = setTimeout(() => req.destroy(new IntakeError(408)), TIMEOUT_MS);
  try {
    for await (const value of req) {
      const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value as string);
      bytes += chunk.byteLength;
      if (bytes > BODY_LIMIT) throw new IntakeError(413);
      buffers.push(chunk);
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(buffers))) as unknown;
  } catch (error) {
    if (error instanceof IntakeError) throw error;
    throw new IntakeError(400);
  } finally { clearTimeout(timer); }
}

/** Short-lived local collector. Exported to exercise its real HTTP trust boundary in tests. */
export async function startTelemetryCollector() {
  const capability = randomBytes(32).toString("hex");
  const spans: TelemetryCapture["spans"] = [];
  const logs: TelemetryCapture["logs"] = [];
  let closed = false;
  let rejected = false;
  let requests = 0;
  const server = createServer({ maxHeaderSize: 4_096 }, (req, res) => {
    void (async () => {
      if (closed || !authorized(req, server, capability)) throw new IntakeError(403);
      if (req.method !== "POST" || !["/v1/traces", "/v1/logs"].includes(req.url ?? "")) throw new IntakeError(404);
      if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers["content-type"] ?? "")
          || req.headers["content-encoding"] !== undefined) throw new IntakeError(415);
      if (++requests > 16) throw new IntakeError(429);
      const kind = req.url === "/v1/traces" ? "traces" : "logs";
      const normalized = normalizeOtlpExport(kind, await jsonBody(req));
      if (closed || spans.length + normalized.spans.length > MAX_TELEMETRY_SPANS || logs.length + normalized.logs.length > MAX_TELEMETRY_LOGS) {
        throw new IntakeError(413);
      }
      spans.push(...normalized.spans);
      logs.push(...normalized.logs);
      reply(res, 200);
    })().catch((error: unknown) => {
      rejected = true;
      if (!res.destroyed && !res.headersSent) reply(res, error instanceof IntakeError ? error.status : 400);
      req.resume();
    });
  });
  await listen(server);
  const lifetime = setTimeout(() => { void stop(); }, 15_000);
  lifetime.unref();
  async function stop(): Promise<void> {
    if (closed) return;
    closed = true;
    clearTimeout(lifetime);
    await close(server);
    spans.length = 0;
    logs.length = 0;
  }
  return {
    origin: localOrigin(server), capability,
    read: () => ({ spans: structuredClone(spans), logs: structuredClone(logs), rejected }),
    close: stop,
  };
}

function serviceProviders(serviceName: string, sampling: "on" | "off", collector: Awaited<ReturnType<typeof startTelemetryCollector>>) {
  const resource = resourceFromAttributes({ "service.name": serviceName });
  const agent = new Agent({ keepAlive: false, proxyEnv: {} });
  const options = {
    headers: { [CAPABILITY_HEADER]: collector.capability },
    timeoutMillis: TIMEOUT_MS, concurrencyLimit: 4,
    httpAgentOptions: () => agent,
  };
  const tracerProvider = new TracerProvider({
    resource, sampler: sampling === "on" ? new AlwaysOnSampler() : new AlwaysOffSampler(),
    spanLimits: { attributeCountLimit: 8, attributeValueLengthLimit: 128, eventCountLimit: 0, linkCountLimit: 0 },
    spanProcessors: [new SimpleSpanProcessor({ exporter: new OTLPTraceExporter({ ...options, url: `${collector.origin}/v1/traces` }) })],
  });
  const loggerProvider = new LoggerProvider({
    resource, logRecordLimits: { attributeCountLimit: 8, attributeValueLengthLimit: 128 },
    loggerConfigurator: () => ({ enabled: true, minimumSeverity: SeverityNumber.UNSPECIFIED, traceBased: false }),
    processors: [new BatchLogRecordProcessor({
      exporter: new OTLPLogExporter({ ...options, url: `${collector.origin}/v1/logs` }),
      maxQueueSize: 8, maxExportBatchSize: 8, scheduledDelayMillis: 30_000, exportTimeoutMillis: TIMEOUT_MS,
    })],
  });
  return {
    tracer: tracerProvider.getTracer("whyscope-controlled-demo", "1"),
    logger: loggerProvider.getLogger("whyscope-controlled-demo", "1"),
    flush: () => Promise.all([tracerProvider.forceFlush({ timeoutMillis: 3_000 }), loggerProvider.forceFlush({ timeoutMillis: 3_000 })]),
    shutdown: async () => {
      try { await Promise.all([tracerProvider.shutdown(), loggerProvider.shutdown()]); }
      finally { agent.destroy(); }
    },
  };
}

async function getFailure(origin: string, capability: string, headers: Record<string, string> = {}): Promise<number> {
  return new Promise((resolve, reject) => {
    const agent = new Agent({ keepAlive: false, proxyEnv: {} });
    const req = request(`${origin}/failure`, {
      method: "GET", agent, headers: { ...headers, [CAPABILITY_HEADER]: capability },
    }, (res) => {
      let bytes = 0;
      res.on("data", (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > 1_024) res.destroy(new Error("Local demo response exceeded its limit."));
      });
      res.once("error", reject);
      res.once("end", () => resolve(res.statusCode ?? 0));
    });
    const timer = setTimeout(() => req.destroy(new Error("Local demo request timed out.")), TIMEOUT_MS);
    req.once("close", () => { clearTimeout(timer); agent.destroy(); });
    req.once("error", reject);
    req.end();
  });
}

/** Real HTTP/JSON telemetry from two loopback Node services; never registers a global provider. */
export async function runTelemetryDemo(options: { sampling: "on" | "off" }): Promise<TelemetryCapture> {
  if (!options || Object.getPrototypeOf(options) !== Object.prototype || Object.keys(options).length !== 1
      || !["on", "off"].includes(options.sampling)) throw new TypeError("Choose sampling on or off.");
  // Official exporters merge environment headers and read certificate files even with an explicit URL.
  // Fail closed before constructing them; do not inspect values or mutate the host application's environment.
  if (Object.keys(process.env).some((name) => name.startsWith("OTEL_EXPORTER_OTLP"))) {
    throw new Error("The controlled demo does not accept environment-based OTLP exporter configuration.");
  }
  const collector = await startTelemetryCollector();
  const providers: ReturnType<typeof serviceProviders>[] = [];
  const servers: Server[] = [];
  const capability = randomBytes(32).toString("hex");
  try {
    const gateway = serviceProviders("whyscope-demo-gateway", options.sampling, collector);
    providers.push(gateway);
    const worker = serviceProviders("whyscope-demo-worker", options.sampling, collector);
    providers.push(worker);
    const workerServer = createServer({ maxHeaderSize: 4_096 }, (req, res) => {
      if (!authorized(req, workerServer, capability)) { reply(res, 403); return; }
      if (req.method !== "GET" || req.url !== "/failure") { reply(res, 404); return; }
      const incoming = propagator.extract(ROOT_CONTEXT, req.headers, defaultTextMapGetter);
      const span = worker.tracer.startSpan("GET /failure", { kind: SpanKind.SERVER, attributes: { "http.request.method": "GET", "http.route": "/failure" } }, incoming);
      try {
        throw new Error("Controlled worker failure");
      } catch {
        span.setAttribute("http.response.status_code", 500);
        span.setStatus({ code: SpanStatusCode.ERROR });
        worker.logger.emit({
          context: trace.setSpan(incoming, span), severityNumber: SeverityNumber.ERROR, severityText: "ERROR",
          body: "Controlled worker failure", attributes: { "http.response.status_code": 500, "error.type": "Error" },
        });
        reply(res, 500, '{"error":"Controlled worker failure"}');
      } finally { span.end(); }
    });
    servers.push(workerServer);
    await listen(workerServer);
    const gatewayServer = createServer({ maxHeaderSize: 4_096 }, (req, res) => {
      if (!authorized(req, gatewayServer, capability)) { reply(res, 403); return; }
      if (req.method !== "GET" || req.url !== "/failure") { reply(res, 404); return; }
      void (async () => {
        const span = gateway.tracer.startSpan("GET /failure", { kind: SpanKind.SERVER, attributes: { "http.request.method": "GET", "http.route": "/failure" } }, ROOT_CONTEXT);
        const context = trace.setSpan(ROOT_CONTEXT, span);
        const outgoing = gateway.tracer.startSpan("GET worker /failure", { kind: SpanKind.CLIENT, attributes: { "http.request.method": "GET", "http.route": "/failure" } }, context);
        const headers: Record<string, string> = {};
        propagator.inject(trace.setSpan(context, outgoing), headers, defaultTextMapSetter);
        try {
          const status = await getFailure(localOrigin(workerServer), capability, headers);
          outgoing.setAttribute("http.response.status_code", status);
          span.setAttribute("http.response.status_code", status);
          outgoing.setStatus({ code: status >= 400 ? SpanStatusCode.ERROR : SpanStatusCode.OK });
          span.setStatus({ code: status >= 400 ? SpanStatusCode.ERROR : SpanStatusCode.OK });
          gateway.logger.emit({
            context, severityNumber: SeverityNumber.ERROR, severityText: "ERROR",
            body: `Worker request returned HTTP ${status}`, attributes: { "http.response.status_code": status },
          });
          reply(res, status, '{"error":"Controlled upstream failure"}');
        } finally { outgoing.end(); span.end(); }
      })().catch(() => { if (!res.headersSent) reply(res, 502); });
    });
    servers.push(gatewayServer);
    await listen(gatewayServer);
    const occurredAt = new Date().toISOString();
    const statusCode = await getFailure(localOrigin(gatewayServer), capability);
    await Promise.all(providers.map((provider) => provider.flush()));
    const collected = collector.read();
    if (statusCode !== 500 || collected.rejected || collected.logs.length !== 2
        || collected.spans.length !== (options.sampling === "on" ? 3 : 0)) {
      throw new Error("The controlled telemetry run did not produce its required observed evidence.");
    }
    return previewTelemetryCapture({
      version: 1, collectedAt: new Date().toISOString(), sampling: options.sampling,
      spans: collected.spans, logs: collected.logs,
      request: { method: "GET", path: "/failure", statusCode, occurredAt },
    }).capture;
  } finally {
    await Promise.allSettled(servers.map(close));
    await Promise.allSettled(providers.map((provider) => provider.shutdown()));
    await collector.close();
  }
}
