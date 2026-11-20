import { createServer, type IncomingMessage, type RequestListener, type Server, type ServerResponse } from "node:http";
import { MAX_CASE_BYTES, buildDiagnosticReport, DataSourceSchema, EpistemicStateSchema } from "../../../packages/diagnostic-core/src/index.ts";
import { FileCaseStore, StoreError, type HistoryQuery } from "./store.ts";
import { AUTH_BODY_BYTES, AuthError, AuthRuntime, type AuthPrincipal, type AuthRuntimeOptions, type AuthStatus } from "./auth.ts";

export const SESSION_COOKIE_NAME = "whyscope_session";
export const ACCOUNT_COOKIE_NAME = "whyscope_account";
export const EXPECTED_OWNER_HEADER = "x-whyscope-expected-owner";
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
  const expected = error instanceof ApiError || error instanceof StoreError || error instanceof AuthError;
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

async function readBody(request: IncomingMessage, limit = MAX_REQUEST_BODY_BYTES): Promise<string> {
  const length = singleHeader(request, "content-length");
  if (length !== undefined && (!/^\d+$/.test(length) || Number(length) > limit)) throw new ApiError(413, "BODY_TOO_LARGE");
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
      if (bytes > limit) {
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

async function readJson(request: IncomingMessage, allowEmpty = false, limit = MAX_REQUEST_BODY_BYTES): Promise<unknown> {
  const text = await readBody(request, limit);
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

function sessionToken(request: IncomingMessage, name = SESSION_COOKIE_NAME): string | undefined {
  const cookie = singleHeader(request, "cookie");
  if (!cookie) return undefined;
  const matches = cookie.split(";").map((part) => part.trim()).filter((part) => part.startsWith(`${name}=`));
  if (matches.length === 0) return undefined;
  if (matches.length !== 1) throw new ApiError(401, "INVALID_SESSION");
  const token = matches[0]!.slice(name.length + 1);
  if (!/^[A-Za-z0-9_-]{32,256}$/.test(token)) throw new ApiError(401, "INVALID_SESSION");
  return token;
}

interface AuthenticatedIdentity extends AuthPrincipal { token: string }
interface RequestIdentities {
  active: AuthenticatedIdentity | null;
  guest: AuthenticatedIdentity | null;
  account: AuthenticatedIdentity | null;
}

function cookie(value: string, maxAge: number, name = SESSION_COOKIE_NAME): string {
  return `${name}=${value}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=${maxAge}`;
}

function appendCookie(response: ServerResponse, value: string): void {
  const previous = response.getHeader("Set-Cookie");
  response.setHeader("Set-Cookie", [...(Array.isArray(previous) ? previous.map(String) : previous ? [String(previous)] : []), value]);
}

async function identities(request: IncomingMessage, response: ServerResponse, store: FileCaseStore): Promise<RequestIdentities> {
  const guestToken = sessionToken(request);
  const accountToken = sessionToken(request, ACCOUNT_COOKIE_NAME);
  const [guestSession, accountSession] = await Promise.all([
    guestToken ? store.authenticate(guestToken) : null,
    accountToken ? store.authenticateAccount(accountToken) : null,
  ]);
  const guest: AuthenticatedIdentity | null = guestSession && guestToken ? { ...guestSession, token: guestToken, kind: "guest", displayName: null } : null;
  const account: AuthenticatedIdentity | null = accountSession && accountToken ? { ...accountSession, token: accountToken, kind: "account" } : null;
  if (accountToken && !account) appendCookie(response, cookie("", 0, ACCOUNT_COOKIE_NAME));
  return { active: account ?? guest, guest, account };
}

function authenticated(request: IncomingMessage, context: RequestIdentities, requireExpected = false): AuthenticatedIdentity {
  const identity = context.active;
  if (!identity) throw new ApiError(401, sessionToken(request) || sessionToken(request, ACCOUNT_COOKIE_NAME) ? "INVALID_SESSION" : "SESSION_REQUIRED");
  const expected = singleHeader(request, EXPECTED_OWNER_HEADER);
  if (expected === undefined && (requireExpected || identity.kind === "account")) throw new ApiError(400, "PRINCIPAL_REQUIRED");
  if (expected !== undefined && (!/^owner-[0-9a-f-]{36}$/.test(expected) || expected !== identity.ownerId)) throw new ApiError(409, "PRINCIPAL_CHANGED");
  return identity;
}

function authStatus(context: RequestIdentities, runtime: AuthRuntime): AuthStatus {
  const value = context.active;
  return { principal: value ? { kind: value.kind, ownerId: value.ownerId, expiresAt: value.expiresAt, displayName: value.displayName } : null,
    google: runtime.configuration(), guestAvailable: context.guest !== null };
}

function historyQuery(value: unknown): HistoryQuery {
  if (!plainObject(value) || Object.keys(value).sort().join(",") !== "cursor,epistemicState,limit,query,sourceKind,status"
    || typeof value.query !== "string" || value.query.length > 200
    || (value.status !== null && !["open", "unresolved", "verified"].includes(value.status as string))
    || (value.epistemicState !== null && !EpistemicStateSchema.safeParse(value.epistemicState).success)
    || (value.sourceKind !== null && !DataSourceSchema.shape.kind.safeParse(value.sourceKind).success)
    || (value.cursor !== null && (typeof value.cursor !== "string" || value.cursor.length < 1 || value.cursor.length > 2_048))
    || !Number.isInteger(value.limit) || (value.limit as number) < 1 || (value.limit as number) > 50) throw new ApiError(400, "INVALID_HISTORY_QUERY");
  return value as unknown as HistoryQuery;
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

async function route(request: IncomingMessage, response: ServerResponse, store: FileCaseStore, origin: string, runtime: AuthRuntime): Promise<void> {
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
      const context = await identities(request, response, store);
      if (context.account) {
        respond(response, 201, { ownerId: context.account.ownerId, expiresAt: context.account.expiresAt });
        return;
      }
      const session = await store.createSession();
      if (!/^[A-Za-z0-9_-]{32,256}$/.test(session.token)) throw new ApiError(500, "INVALID_SESSION_STATE");
      const maxAge = Math.max(0, Math.min(sessionMaxAge, Math.floor((Date.parse(session.expiresAt) - Date.now()) / 1_000)));
      appendCookie(response, cookie(session.token, maxAge));
      respond(response, 201, { ownerId: session.ownerId, expiresAt: session.expiresAt });
      return;
    }
    if (method !== "GET" && method !== "DELETE") throw new ApiError(405, "METHOD_NOT_ALLOWED");
    const context = await identities(request, response, store);
    const session = context.active;
    if (!session) throw new ApiError(401, sessionToken(request) || sessionToken(request, ACCOUNT_COOKIE_NAME) ? "INVALID_SESSION" : "SESSION_REQUIRED");
    if (method === "GET") {
      respond(response, 200, { ownerId: session.ownerId, expiresAt: session.expiresAt });
    } else {
      authenticated(request, context);
      emptyObject(await readJson(request, true));
      if (context.account) throw new ApiError(409, "ACCOUNT_SESSION_ACTIVE");
      await store.revokeSession(session.token);
      runtime.invalidate(session);
      appendCookie(response, cookie("", 0));
      respond(response, 204);
    }
    return;
  }
  if (requestedPath === "/api/auth") {
    if (method !== "GET") throw new ApiError(405, "METHOD_NOT_ALLOWED");
    respond(response, 200, authStatus(await identities(request, response, store), runtime));
    return;
  }
  if (["/api/auth/google/challenge", "/api/auth/google", "/api/auth/logout"].includes(requestedPath)) {
    if (method !== "POST") throw new ApiError(405, "METHOD_NOT_ALLOWED");
    const body = await readJson(request, false, AUTH_BODY_BYTES);
    const context = await identities(request, response, store);
    const identity = authenticated(request, context, true);
    if (requestedPath === "/api/auth/google/challenge") {
      emptyObject(body);
      respond(response, 200, runtime.challenge(identity));
    } else if (requestedPath === "/api/auth/logout") {
      emptyObject(body);
      // A guest logout also cancels a sign-in which is still being verified.
      runtime.invalidate(identity);
      if (context.account) {
        await store.revokeAccountSession(context.account.token);
      }
      appendCookie(response, cookie("", 0, ACCOUNT_COOKIE_NAME));
      respond(response, 204);
    } else {
      if (!plainObject(body) || Object.keys(body).sort().join(",") !== "credential,nonce"
        || typeof body.credential !== "string" || body.credential.length < 1 || body.credential.length > 12_000
        || typeof body.nonce !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(body.nonce)) throw new ApiError(400, "INVALID_AUTH_REQUEST");
      const verified = await runtime.verify(identity, body.credential, body.nonce);
      // Revalidate the request's credential after external verification; a
      // concurrent logout/revocation must not recreate its account session.
      const stillValid = identity.kind === "account" ? await store.authenticateAccount(identity.token) : await store.authenticate(identity.token);
      if (!stillValid || stillValid.ownerId !== identity.ownerId) throw new ApiError(409, "PRINCIPAL_CHANGED");
      runtime.assertCurrent(identity, verified);
      const session = await store.signInGoogle(verified, context.account?.token);
      try { runtime.assertCurrent(identity, verified); }
      catch (error) {
        // Logout can race the store's single-writer queue too. A newly issued
        // token must be revoked before it can be returned to that stale request.
        await store.revokeAccountSession(session.token);
        throw error;
      }
      const maxAge = Math.max(0, Math.min(sessionMaxAge, Math.floor((Date.parse(session.expiresAt) - Date.now()) / 1_000)));
      appendCookie(response, cookie(session.token, maxAge, ACCOUNT_COOKIE_NAME));
      runtime.invalidate(identity);
      const account: AuthenticatedIdentity = { ...session, kind: "account" };
      respond(response, 200, authStatus({ ...context, account, active: account }, runtime));
    }
    return;
  }
  if (["/api/history/search", "/api/history/guest/search", "/api/history/migrate"].includes(requestedPath)) {
    if (method !== "POST") throw new ApiError(405, "METHOD_NOT_ALLOWED");
    const body = await readJson(request, false, AUTH_BODY_BYTES);
    const context = await identities(request, response, store);
    const identity = authenticated(request, context, true);
    if (requestedPath !== "/api/history/search" && (!context.account || !context.guest)) throw new ApiError(403, "BOTH_SESSIONS_REQUIRED");
    if (requestedPath === "/api/history/migrate") {
      if (!plainObject(body) || Object.keys(body).sort().join(",") !== "cases,permission" || !Array.isArray(body.cases)
        || body.cases.length < 1 || body.cases.length > 20 || body.cases.some(item => !plainObject(item)
          || Object.keys(item).sort().join(",") !== "id,revision" || typeof item.id !== "string"
          || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(item.id) || !Number.isSafeInteger(item.revision) || (item.revision as number) < 1)
        || new Set(body.cases.map(item => (item as { id: string }).id)).size !== body.cases.length) throw new ApiError(400, "INVALID_MIGRATION_REQUEST");
      if (body.permission !== "copy-guest-history") throw new ApiError(403, "COPY_PERMISSION_REQUIRED");
      respond(response, 200, await store.copyGuestHistory(context.guest!.ownerId, context.account!.ownerId, body.cases as { id: string; revision: number }[]));
    } else {
      respond(response, 200, await store.searchHistory(requestedPath === "/api/history/guest/search" ? context.guest!.ownerId : identity.ownerId, historyQuery(body)));
    }
    return;
  }
  if (requestedPath === "/api/verification/demo") {
    if (method !== "POST") throw new ApiError(405, "METHOD_NOT_ALLOWED");
    authenticated(request, await identities(request, response, store));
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
    authenticated(request, await identities(request, response, store));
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
    authenticated(request, await identities(request, response, store));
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
    const identity = authenticated(request, await identities(request, response, store));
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
  const identity = authenticated(request, await identities(request, response, store));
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
export function createApiHandler(store: FileCaseStore, getOrigin: () => string, options: AuthRuntimeOptions = {}): RequestListener {
  const runtime = new AuthRuntime(options);
  return (request, response) => {
    void (async () => {
      const origin = getOrigin();
      const parsed = /^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})$/.exec(origin);
      if (!parsed || Number(parsed[1]) > 65_535) throw new ApiError(503, "LOCAL_LISTENER_REQUIRED");
      await route(request, response, store, origin, runtime);
    })().catch((error: unknown) => {
      if (!response.headersSent && !response.destroyed) {
        response.once("finish", () => { if (!request.complete) request.destroy(); });
        reject(response, error);
      } else response.destroy();
    });
  };
}

export async function startApiServer({ store, port = 0, auth }: { store: FileCaseStore; port?: number; auth?: AuthRuntimeOptions }): Promise<{ server: Server; origin: string; close(): Promise<void> }> {
  if (!Number.isInteger(port) || port < 0 || port > 65_535) throw new TypeError("The local API port must be an integer from 0 to 65535.");
  let origin = "";
  const server = createServer({ maxHeaderSize: 16_384 }, createApiHandler(store, () => origin, auth));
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
