import { createServer, type IncomingMessage, type RequestListener, type Server, type ServerResponse } from "node:http";
import { MAX_CASE_BYTES, buildDiagnosticReport } from "../../../packages/diagnostic-core/src/index.ts";
import { FileCaseStore, StoreError } from "./store.ts";

export const SESSION_COOKIE_NAME = "whyscope_session";
export const MAX_REQUEST_BODY_BYTES = MAX_CASE_BYTES + 1_024;
const sessionMaxAge = 30 * 24 * 60 * 60;
let telemetryRunning = false;
let codeContextRunning = false;
let verificationRunning = false;

class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

const securityHeaders = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
  "Referrer-Policy": "no-referrer",
};

function respond(response: ServerResponse, status: number, body?: unknown): void {
  response.statusCode = status;
  for (const [name, value] of Object.entries(securityHeaders)) response.setHeader(name, value);
  if (body === undefined) {
    response.end();
  } else {
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.end(JSON.stringify(body));
  }
}

function reject(response: ServerResponse, error: unknown): void {
  const expected = error instanceof ApiError || error instanceof StoreError;
  const status = expected && [400, 401, 403, 404, 405, 409, 413, 415, 422, 429, 500, 503].includes(error.status) ? error.status : 500;
  const code = expected && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(error.code) ? error.code : "INTERNAL_ERROR";
  // Store messages, untrusted values, stack traces, bodies and cookies are never reflected.
  const message = status >= 500 ? "The local request could not be completed." : "The request was rejected by the local API boundary.";
  response.setHeader("Connection", "close");
  respond(response, status, { error: { code, message } });
}

function singleHeader(request: IncomingMessage, name: string): string | undefined {
  const count = request.rawHeaders.filter((_, index) => index % 2 === 0 && request.rawHeaders[index]!.toLowerCase() === name).length;
  if (count > 1) throw new ApiError(400, "DUPLICATE_HEADER");
  const value = request.headers[name];
  if (Array.isArray(value)) throw new ApiError(400, "DUPLICATE_HEADER");
  return value;
}

function enforceRequestBoundary(request: IncomingMessage, origin: string): void {
  if (singleHeader(request, "host") !== new URL(origin).host) throw new ApiError(403, "HOST_REJECTED");
  const suppliedOrigin = singleHeader(request, "origin");
  if (suppliedOrigin !== undefined && suppliedOrigin !== origin) throw new ApiError(403, "ORIGIN_REJECTED");
  const fetchSite = singleHeader(request, "sec-fetch-site");
  if (fetchSite !== undefined && !["same-origin", "none"].includes(fetchSite)) throw new ApiError(403, "CROSS_SITE_REJECTED");
  if (["POST", "PUT", "DELETE"].includes(request.method ?? "")) {
    if (suppliedOrigin !== origin) throw new ApiError(403, "ORIGIN_REQUIRED");
    const mime = singleHeader(request, "content-type");
    if (!mime || !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(mime)) throw new ApiError(415, "JSON_REQUIRED");
    const encoding = singleHeader(request, "content-encoding");
    if (encoding !== undefined && encoding !== "identity") throw new ApiError(415, "ENCODING_REJECTED");
  }
}

async function readBody(request: IncomingMessage): Promise<string> {
  const length = singleHeader(request, "content-length");
  if (length !== undefined && (!/^\d+$/.test(length) || Number(length) > MAX_REQUEST_BODY_BYTES)) throw new ApiError(413, "BODY_TOO_LARGE");
  return new Promise<string>((resolve, rejectBody) => {
    let bytes = 0;
    const chunks: Buffer[] = [];
    const cleanup = () => {
      request.off("data", onData);
      request.off("end", onEnd);
      request.off("aborted", onAborted);
      request.off("error", onError);
    };
    const onData = (chunk: Buffer) => {
      bytes += chunk.byteLength;
      if (bytes > MAX_REQUEST_BODY_BYTES) {
        request.pause();
        cleanup();
        rejectBody(new ApiError(413, "BODY_TOO_LARGE"));
      } else chunks.push(chunk);
    };
    const onEnd = () => {
      cleanup();
      try {
        resolve(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
      } catch {
        rejectBody(new ApiError(400, "INVALID_UTF8"));
      }
    };
    const onAborted = () => {
      cleanup();
      rejectBody(new ApiError(400, "INCOMPLETE_BODY"));
    };
    const onError = () => {
      cleanup();
      rejectBody(new ApiError(400, "INVALID_BODY"));
    };
    request.on("data", onData);
    request.on("end", onEnd);
    request.on("aborted", onAborted);
    request.on("error", onError);
  });
}

async function readJson(request: IncomingMessage, allowEmpty = false): Promise<unknown> {
  const text = await readBody(request);
  if (allowEmpty && text.length === 0) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError(400, "INVALID_JSON");
  }
}

function plainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function emptyObject(value: unknown): void {
  if (!plainObject(value) || Object.keys(value).length !== 0) throw new ApiError(400, "EMPTY_OBJECT_REQUIRED");
}

function sessionToken(request: IncomingMessage): string | undefined {
  const cookie = singleHeader(request, "cookie");
  if (!cookie) return undefined;
  const matches = cookie.split(";").map((part) => part.trim()).filter((part) => part.startsWith(`${SESSION_COOKIE_NAME}=`));
  if (matches.length === 0) return undefined;
  if (matches.length !== 1) throw new ApiError(401, "INVALID_SESSION");
  const token = matches[0]!.slice(SESSION_COOKIE_NAME.length + 1);
  if (!/^[A-Za-z0-9_-]{32,256}$/.test(token)) throw new ApiError(401, "INVALID_SESSION");
  return token;
}

async function authenticate(request: IncomingMessage, store: FileCaseStore): Promise<{ token: string; ownerId: string; expiresAt: string }> {
  const token = sessionToken(request);
  if (!token) throw new ApiError(401, "SESSION_REQUIRED");
  const identity = await store.authenticate(token);
  if (!identity) throw new ApiError(401, "INVALID_SESSION");
  return { token, ...identity };
}

function cookie(value: string, maxAge: number): string {
  return `${SESSION_COOKIE_NAME}=${value}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=${maxAge}`;
}

function path(request: IncomingMessage): string {
  const value = request.url;
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[?#\\]/.test(value)) throw new ApiError(400, "INVALID_PATH");
  return value;
}

function revisionHeader(request: IncomingMessage): number {
  const value = singleHeader(request, "if-match");
  const matched = value ? /^"([1-9]\d{0,15})"$/.exec(value) : null;
  const revision = Number(matched?.[1]);
  if (!Number.isSafeInteger(revision) || revision < 1) throw new ApiError(400, "REVISION_REQUIRED");
  return revision;
}

async function route(request: IncomingMessage, response: ServerResponse, store: FileCaseStore, origin: string): Promise<void> {
  enforceRequestBoundary(request, origin);
  const requestedPath = path(request);
  const method = request.method ?? "";
  if (requestedPath === "/api/health") {
    if (method !== "GET") throw new ApiError(405, "METHOD_NOT_ALLOWED");
    respond(response, 200, { status: "ok", access: "loopback-only" });
    return;
  }
  if (requestedPath === "/api/session") {
    if (method === "POST") {
      emptyObject(await readJson(request));
      const session = await store.createSession();
      if (!/^[A-Za-z0-9_-]{32,256}$/.test(session.token)) throw new ApiError(500, "INVALID_SESSION_STATE");
      const maxAge = Math.max(0, Math.min(sessionMaxAge, Math.floor((Date.parse(session.expiresAt) - Date.now()) / 1_000)));
      response.setHeader("Set-Cookie", cookie(session.token, maxAge));
      respond(response, 201, { ownerId: session.ownerId, expiresAt: session.expiresAt });
      return;
    }
    if (method !== "GET" && method !== "DELETE") throw new ApiError(405, "METHOD_NOT_ALLOWED");
    const session = await authenticate(request, store);
    if (method === "GET") {
      respond(response, 200, { ownerId: session.ownerId, expiresAt: session.expiresAt });
    } else {
      emptyObject(await readJson(request, true));
      await store.revokeSession(session.token);
      response.setHeader("Set-Cookie", cookie("", 0));
      respond(response, 204);
    }
    return;
  }
  if (requestedPath === "/api/verification/demo") {
    if (method !== "POST") throw new ApiError(405, "METHOD_NOT_ALLOWED");
    await authenticate(request, store);
    const body = await readJson(request);
    if (!plainObject(body) || Object.keys(body).sort().join(",") !== "change,permission"
      || !["fix", "none"].includes(body.change as string)) throw new ApiError(400, "INVALID_VERIFICATION_REQUEST");
    if (body.permission !== "run-controlled-verification") throw new ApiError(403, "VERIFICATION_PERMISSION_REQUIRED");
    if (verificationRunning) throw new ApiError(429, "VERIFICATION_BUSY");
    verificationRunning = true;
    try {
      const { runVerificationDemo } = await import("../../demo-app/src/verification-lab.ts");
      respond(response, 200, await runVerificationDemo({ permission: "run-controlled-verification", change: body.change as "fix" | "none" }));
    } catch { throw new ApiError(503, "VERIFICATION_UNAVAILABLE"); }
    finally { verificationRunning = false; }
    return;
  }
  if (requestedPath === "/api/code-context/demo") {
    if (method !== "POST") throw new ApiError(405, "METHOD_NOT_ALLOWED");
    await authenticate(request, store);
    const body = await readJson(request);
    if (!plainObject(body) || Object.keys(body).sort().join(",") !== "permission,sourceMap"
      || !["present", "missing"].includes(body.sourceMap as string)) throw new ApiError(400, "INVALID_CODE_CONTEXT_REQUEST");
    if (body.permission !== "read-controlled-repository") throw new ApiError(403, "REPOSITORY_PERMISSION_REQUIRED");
    if (codeContextRunning) throw new ApiError(429, "CODE_CONTEXT_BUSY");
    codeContextRunning = true;
    try {
      const { runCodeContextDemo } = await import("../../demo-app/src/code-context-lab.ts");
      respond(response, 200, await runCodeContextDemo({ permission: "read-controlled-repository", sourceMap: body.sourceMap as "present" | "missing" }));
    } catch { throw new ApiError(503, "CODE_CONTEXT_UNAVAILABLE"); }
    finally { codeContextRunning = false; }
    return;
  }
  if (requestedPath === "/api/telemetry/demo") {
    if (method !== "POST") throw new ApiError(405, "METHOD_NOT_ALLOWED");
    await authenticate(request, store);
    const body = await readJson(request);
    if (!plainObject(body) || Object.keys(body).join(",") !== "sampling" || !["on", "off"].includes(body.sampling as string)) throw new ApiError(400, "INVALID_TELEMETRY_REQUEST");
    if (telemetryRunning) throw new ApiError(429, "TELEMETRY_BUSY");
    telemetryRunning = true;
    try {
      // A deliberate, bounded local experiment. No collector or SDK runs at startup.
      const { runTelemetryDemo } = await import("../../demo-app/src/telemetry-lab.ts");
      const capture = await runTelemetryDemo({ sampling: body.sampling as "on" | "off" });
      respond(response, 200, capture);
    } catch {
      throw new ApiError(503, "TELEMETRY_UNAVAILABLE");
    } finally { telemetryRunning = false; }
    return;
  }
  if (requestedPath === "/api/cases") {
    if (method !== "POST") throw new ApiError(405, "METHOD_NOT_ALLOWED");
    const identity = await authenticate(request, store);
    const result = await store.create(identity.ownerId, await readJson(request));
    response.setHeader("ETag", `"${result.revision}"`);
    respond(response, 201, result);
    return;
  }
  const matched = /^\/api\/cases\/([^/]+)(\/report)?$/.exec(requestedPath);
  if (!matched?.[1]) throw new ApiError(404, "NOT_FOUND");
  let id: string;
  try { id = decodeURIComponent(matched[1]); } catch { throw new ApiError(400, "INVALID_PATH"); }
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(id)) throw new ApiError(400, "INVALID_CASE_ID");
  const reporting = matched[2] !== undefined;
  if (reporting ? method !== "GET" : !["GET", "PUT", "DELETE"].includes(method)) throw new ApiError(405, "METHOD_NOT_ALLOWED");
  const identity = await authenticate(request, store);
  if (reporting) {
    const saved = await store.read(identity.ownerId, id);
    // This is a private projection of the persisted revision, never a public
    // share route or a dump of raw evidence, headers, cookies or owner identity.
    const report = buildDiagnosticReport(saved.case);
    response.setHeader("Content-Disposition", 'attachment; filename="whyscope-report.json"');
    respond(response, 200, report);
    return;
  }
  if (method === "GET") {
    const result = await store.read(identity.ownerId, id);
    response.setHeader("ETag", `"${result.revision}"`);
    respond(response, 200, result);
  } else if (method === "PUT") {
    const body = await readJson(request);
    if (!plainObject(body) || Object.keys(body).length !== 2 || !Object.hasOwn(body, "revision") || !Object.hasOwn(body, "case") || !Number.isSafeInteger(body.revision) || (body.revision as number) < 1) throw new ApiError(400, "INVALID_UPDATE_ENVELOPE");
    const result = await store.update(identity.ownerId, id, body.case, body.revision as number);
    response.setHeader("ETag", `"${result.revision}"`);
    respond(response, 200, result);
  } else {
    const revision = revisionHeader(request);
    emptyObject(await readJson(request, true));
    await store.delete(identity.ownerId, id, revision);
    respond(response, 204);
  }
}

/** Reuse the exact API boundary on a trusted loopback HTTP listener, without a proxy. */
export function createApiHandler(store: FileCaseStore, getOrigin: () => string): RequestListener {
  return (request, response) => {
    void (async () => {
      const origin = getOrigin();
      const parsed = /^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})$/.exec(origin);
      if (!parsed || Number(parsed[1]) > 65_535) throw new ApiError(503, "LOCAL_LISTENER_REQUIRED");
      await route(request, response, store, origin);
    })().catch((error: unknown) => {
      if (!response.headersSent && !response.destroyed) {
        response.once("finish", () => { if (!request.complete) request.destroy(); });
        reject(response, error);
      } else response.destroy();
    });
  };
}

export async function startApiServer({ store, port = 0 }: { store: FileCaseStore; port?: number }): Promise<{ server: Server; origin: string; close(): Promise<void> }> {
  if (!Number.isInteger(port) || port < 0 || port > 65_535) throw new TypeError("The local API port must be an integer from 0 to 65535.");
  let origin = "";
  const server = createServer({ maxHeaderSize: 16_384 }, createApiHandler(store, () => origin));
  server.headersTimeout = 5_000;
  server.requestTimeout = 10_000;
  server.keepAliveTimeout = 1_000;
  server.maxRequestsPerSocket = 100;
  server.on("clientError", (_error, socket) => {
    if (socket.writable) socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: default-src 'none'; frame-ancestors 'none'; sandbox\r\nContent-Length: 0\r\n\r\n");
  });
  await new Promise<void>((resolve, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", rejectListen);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("The local API did not bind a loopback TCP address.");
  origin = `http://127.0.0.1:${address.port}`;
  let closing: Promise<void> | undefined;
  return {
    server, origin,
    close() {
      closing ??= new Promise<void>((resolve, rejectClose) => {
        server.close((error) => error ? rejectClose(error) : resolve());
        server.closeIdleConnections();
      });
      return closing;
    },
  };
}
