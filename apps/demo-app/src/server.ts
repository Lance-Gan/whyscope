import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export interface DemoServerEvent {
  eventId: string;
  correlationId: string;
  timestamp: string;
  source: "demo-server";
  kind: "request-received" | "controlled-error";
  provenance: "simulated";
  message: string;
  error?: { name: string; message: string; stack?: string };
}

const contentSecurityPolicy = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function respond(response: ServerResponse, status: number, body: string, type = "application/json; charset=utf-8"): void {
  response.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": contentSecurityPolicy,
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin",
  });
  response.end(body);
}

function reject(response: ServerResponse, status: number, message: string): void {
  respond(response, status, JSON.stringify({ provenance: "simulated", error: message }));
}

function sameOriginRequest(request: IncomingMessage, origin: string): boolean {
  const hostCount = request.rawHeaders.filter((value, index) => index % 2 === 0 && value.toLowerCase() === "host").length;
  return hostCount === 1 && request.headers.host === new URL(origin).host
    && (request.headers.origin === undefined || request.headers.origin === origin)
    && (request.headers["sec-fetch-site"] === undefined || ["same-origin", "none"].includes(String(request.headers["sec-fetch-site"])));
}

function failControlledRequest(): never {
  throw new Error("Controlled demo API failure: the example operation intentionally threw.");
}

function runHttpFailure(response: ServerResponse): void {
  const correlationId = randomUUID();
  const events: DemoServerEvent[] = [];
  const emit = (kind: DemoServerEvent["kind"], message: string, error?: DemoServerEvent["error"]) => {
    const event: DemoServerEvent = {
      eventId: randomUUID(), correlationId, timestamp: new Date().toISOString(),
      source: "demo-server", kind, provenance: "simulated", message,
      ...(error ? { error } : {}),
    };
    // These are emitted application events, not traces or spans. No request
    // headers, query parameters, account data or arbitrary input is logged.
    console.log(JSON.stringify(event));
    events.push(event);
  };
  emit("request-received", "GET /api/failure received by the controlled demo server.");
  try {
    failControlledRequest();
  } catch (caught) {
    if (!(caught instanceof Error)) throw caught;
    const error = { name: caught.name, message: caught.message, stack: caught.stack };
    emit("controlled-error", "The intentional demo exception was caught; the response status is HTTP 500.", error);
    respond(response, 500, JSON.stringify({ provenance: "simulated", scenario: "http", error, events }));
  }
}

/** Intentionally faulty, loopback-only controlled lab. It never fetches URLs. */
export async function startDemoApp({ port = 0 }: { port?: number } = {}): Promise<{ server: Server; origin: string; close(): Promise<void> }> {
  if (!Number.isInteger(port) || port < 0 || port > 65_535) throw new TypeError("The demo port must be an integer from 0 to 65535.");
  const packageUrl = import.meta.resolve("@whyscope/demo-app/package.json");
  const [html, client] = await Promise.all([
    readFile(new URL("./public/index.html", packageUrl), "utf8"),
    readFile(new URL("./public/client.mjs", packageUrl), "utf8"),
  ]);
  let origin = "";
  const server = createServer({ maxHeaderSize: 16_384 }, (request, response) => {
    if (!sameOriginRequest(request, origin)) { reject(response, 403, "The controlled lab accepts same-origin loopback requests only."); return; }
    if (request.method !== "GET") { reject(response, 405, "Only GET is available in this controlled lab."); return; }
    // An exact allowlist prevents proxying, path traversal and query-driven behavior.
    switch (request.url) {
      case "/health": respond(response, 200, JSON.stringify({ status: "ok", provenance: "simulated", access: "loopback-only" })); break;
      case "/":
      case "/index.html": respond(response, 200, html, "text/html; charset=utf-8"); break;
      case "/client.mjs": respond(response, 200, client, "text/javascript; charset=utf-8"); break;
      case "/api/failure": runHttpFailure(response); break;
      case "/api/reset":
        // A real TCP reset, not an HTTP error carrying a network-error label.
        request.socket.resetAndDestroy();
        break;
      default: reject(response, 404, "This route is not part of the controlled lab.");
    }
  });
  server.headersTimeout = 5_000;
  server.requestTimeout = 10_000;
  server.keepAliveTimeout = 1_000;
  server.maxRequestsPerSocket = 100;
  server.on("clientError", (_error, socket) => {
    if (socket.writable) socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
  });
  await new Promise<void>((ready, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(port, "127.0.0.1", () => { server.off("error", rejectListen); ready(); });
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("The demo did not bind a loopback TCP address.");
  origin = `http://127.0.0.1:${address.port}`;
  let closing: Promise<void> | undefined;
  return {
    server, origin,
    close() {
      closing ??= new Promise<void>((closed, rejectClose) => {
        server.close((error) => error ? rejectClose(error) : closed());
        server.closeAllConnections();
      });
      return closing;
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const portText = process.env.WHYSCOPE_DEMO_PORT ?? "5174";
  if (!/^\d{1,5}$/.test(portText)) throw new TypeError("WHYSCOPE_DEMO_PORT must be an integer from 0 to 65535.");
  const app = await startDemoApp({ port: Number(portText) });
  console.log(`SIMULATED WhyScope controlled lab listening at ${app.origin}`);
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => { void app.close().catch(() => { process.exitCode = 1; }); });
}
