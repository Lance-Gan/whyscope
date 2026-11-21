import {
  MAX_CASE_BYTES,
  DataSourceSchema,
  createCaseFromText,
  createCaseFromBrowserCapture,
  createCaseFromTelemetry,
  createCaseFromCodeContext,
  createCaseFromRepairCapture,
  appendRepairCapture,
  createDemoCase,
  createArchitectureDemoCase,
  getCasePlanObservationId,
  parseDiagnosticCase,
  redactDiagnosticText,
  validateCaseUpdate,
  type DemoId,
  type DiagnosticCase,
} from "../../../packages/diagnostic-core/src/index.ts";

import { EXPECTED_OWNER, parseAuthStatus, parsePrincipal, type AuthPrincipal } from "./account-client.ts";

export interface SessionState {
  principal: AuthPrincipal | null;
  identityPending: boolean;
  case: DiagnosticCase | null;
  revision: number | null;
  dirty: boolean;
  initialized: boolean;
  busy: boolean;
  connection: "ready" | "offline";
  persistence: "tab" | "device";
  storage: "tab" | "memory";
  notice: string | null;
  pendingSaveId: string | null;
}

interface TabStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface CaseSessionOptions {
  fetch?: typeof globalThis.fetch;
  accountSupport?: boolean;
  storage?: TabStorage | null;
  now?: () => string;
  newId?: () => string;
}

export interface CaseSession {
  getState(): SessionState;
  /** Local invalidation counter; never persisted or sent to the server. */
  getIdentityVersion(): number;
  invalidateIdentity(): SessionState;
  openSaved(id: string, options?: { discardChanges?: boolean }): Promise<SessionState>;
  initialize(options?: { caseId?: string }): Promise<SessionState>;
  createDemo(id: DemoId): SessionState;
  createArchitectureDemo(): SessionState;
  intake(text: unknown, options?: { environment?: string; sourceLabel?: string }): SessionState;
  intakeBrowser(capture: unknown): SessionState;
  intakeTelemetry(capture: unknown): SessionState;
  intakeCodeContext(capture: unknown): SessionState;
  intakeRepair(capture: unknown): SessionState;
  appendRepair(capture: unknown): SessionState;
  update(nextCase: DiagnosticCase): SessionState;
  save(): Promise<SessionState>;
  reloadSaved(options?: { discardChanges?: boolean }): Promise<SessionState>;
  remove(): Promise<SessionState>;
  /** Discard the tab's working copy; this does not delete an existing saved copy. */
  clear(): SessionState;
}

export class CaseSessionError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "CaseSessionError";
  }
}

const storageKey = "whyscope.case-session.v1";
const unavailable = () => new CaseSessionError("OFFLINE", "The local save service is unavailable. Your current case remains in this tab.");
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** Match the API's redaction and replay boundary before caching or sending a case. */
function checkedCase(input: unknown): DiagnosticCase {
  const value = parseDiagnosticCase(input);
  const visit = (item: unknown): void => {
    if (typeof item === "string") {
      if (redactDiagnosticText(item).text !== item) throw new CaseSessionError("UNREDACTED", "Review and redact the case before storing it.");
    } else if (Array.isArray(item)) item.forEach(visit);
    else if (isObject(item)) for (const [key, child] of Object.entries(item)) {
      if (key === "redacted" && child !== true) throw new CaseSessionError("UNREDACTED", "Review and redact the case before storing it.");
      visit(child);
    }
  };
  visit(value);
  if (getCasePlanObservationId(value) === null && (value.stepResults.length > 0 || value.verifications.length > 0 || value.status === "verified")) {
    throw new CaseSessionError("INVALID_CASE", "The saved diagnostic history cannot be replayed safely.");
  }
  return value;
}

function browserStorage(): TabStorage | null {
  try { return (globalThis as unknown as { sessionStorage?: TabStorage }).sessionStorage ?? null; }
  catch { return null; }
}

function apiError(status: number): CaseSessionError {
  if (status === 409) return new CaseSessionError("CONFLICT", "The saved copy changed in another tab. Your changes remain here; reopen the saved copy before saving again.");
  if (status === 401 || status === 403) return new CaseSessionError(status === 401 ? "SESSION_REQUIRED" : "UNAUTHORIZED", "This anonymous session cannot access that saved case. The working copy is unchanged.");
  if (status === 404) return new CaseSessionError("NOT_FOUND", "That saved case is unavailable to this anonymous session.");
  if (status >= 500) return unavailable();
  return new CaseSessionError("REJECTED", "The local service rejected this request. The current case has been kept.");
}

function snapshot(input: unknown, ownerId: string, caseId?: string): { case: DiagnosticCase; revision: number } {
  if (!isObject(input) || Object.keys(input).sort().join(",") !== "case,revision" || !Number.isSafeInteger(input["revision"]) || (input["revision"] as number) < 1) {
    throw new CaseSessionError("INVALID_RESPONSE", "The local service returned an invalid saved case.");
  }
  const value = checkedCase(input["case"]);
  if (value.ownerId !== ownerId || (caseId !== undefined && value.id !== caseId) || value.dataSources.some((source) => source.retention !== "until-deleted")) {
    throw new CaseSessionError("INVALID_RESPONSE", "The saved case does not belong to this request and anonymous session.");
  }
  return { case: value, revision: input["revision"] as number };
}

/**
 * Local tab state plus an explicit same-origin durable-save boundary.
 * No credentials are read by JavaScript. Only save() sends diagnostic content.
 */
export function createCaseSession(options: CaseSessionOptions = {}): CaseSession {
  const fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
  const storage = options.storage === undefined ? browserStorage() : options.storage;
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? (() => globalThis.crypto.randomUUID());
  let ownerId: string | null = null;
  const localOwner = `local-${newId()}`;
  let generation = 0;
  let identityEpoch = 0;
  let quarantined: { state: SessionState; pendingSave: DiagnosticCase | null } | null = null;
  let pendingSave: DiagnosticCase | null = null;
  let state: SessionState = {
    principal: null, identityPending: false, case: null, revision: null, dirty: false, initialized: false, busy: false,
    connection: "offline", persistence: "tab", storage: storage ? "tab" : "memory",
    notice: storage ? null : "Tab storage is unavailable. Keep this page open to retain your case.", pendingSaveId: null,
  };
  const getState = (): SessionState => structuredClone(state);

  function persist(): void {
    if (!storage) {
      state.storage = "memory";
      state.notice ??= "Tab storage is unavailable. Keep this page open to retain your case.";
      return;
    }
    try {
      if (state.case === null) storage.removeItem(storageKey);
      else storage.setItem(storageKey, JSON.stringify({ version: 1, case: state.case, revision: state.revision, dirty: state.dirty, persistence: state.persistence, pendingSave, principal: state.principal }));
      state.storage = "tab";
    } catch {
      state.storage = "memory";
      state.notice = state.case
        ? "Tab storage is unavailable. Your case is in memory only; reloading may lose these changes."
        : "The working view was cleared, but browser tab storage could not be cleared. Close this tab to discard its cache.";
    }
  }

  try {
    const serialized = storage?.getItem(storageKey);
    if (serialized) {
      if (new TextEncoder().encode(serialized).byteLength > MAX_CASE_BYTES * 2 + 2_048) throw new Error("Oversized tab state");
      const restored: unknown = JSON.parse(serialized);
      if (!isObject(restored) || !["case,dirty,pendingSave,persistence,revision,version", "case,dirty,persistence,revision,version", "case,dirty,pendingSave,persistence,principal,revision,version"].includes(Object.keys(restored).sort().join(",")) || restored["version"] !== 1 || typeof restored["dirty"] !== "boolean") throw new Error("Invalid tab state");
      const value = checkedCase(restored["case"]);
      const revision = restored["revision"];
      const persistence = restored["persistence"];
      if (persistence !== "tab" && persistence !== "device") throw new Error("Invalid persistence");
      if (persistence === "tab" ? revision !== null || value.dataSources.some((source) => source.retention !== "session") : !Number.isSafeInteger(revision) || (revision as number) < 1 || value.dataSources.some((source) => source.retention !== "until-deleted")) throw new Error("Invalid retention or revision");
      state = { ...state, case: value, revision: revision as number | null, dirty: restored["dirty"], persistence, principal: restored["principal"] === undefined ? null : parsePrincipal(restored["principal"]) };
      if (restored["pendingSave"] !== null && restored["pendingSave"] !== undefined) {
        const candidate = checkedCase(restored["pendingSave"]);
        if (persistence !== "tab" || candidate.id === value.id || !/^owner-[0-9a-f-]{36}$/.test(candidate.ownerId) || JSON.stringify(copyForSave(value, candidate.id, candidate.ownerId)) !== JSON.stringify(candidate)) throw new Error("Invalid pending copy");
        pendingSave = candidate;
        state.pendingSaveId = candidate.id;
        state.notice = "A previous save was not confirmed. Retry Save or Delete to resolve this copy before starting another case.";
      }
      if (options.accountSupport && (state.principal?.kind === "account" || state.persistence === "device" || pendingSave !== null)) {
        quarantined = { state: structuredClone(state), pendingSave };
        state = { ...state, case: null, revision: null, dirty: false, pendingSaveId: null, identityPending: true };
        pendingSave = null;
      }
    }
  } catch {
    state.principal = null;
    state.identityPending = false;
    state.case = null;
    state.revision = null;
    state.persistence = "tab";
    state.dirty = false;
    state.pendingSaveId = null;
    pendingSave = null;
    state.notice = "The tab's saved preview was invalid or unavailable and was not restored.";
    try { storage?.removeItem(storageKey); } catch { state.storage = "memory"; }
  }

  function invalidateIdentity(): SessionState {
    generation++; identityEpoch++;
    ownerId = null; pendingSave = null; quarantined = null;
    state = { ...state, case: null, revision: null, dirty: false, busy: false, persistence: "tab", principal: null,
      pendingSaveId: null, identityPending: false, notice: "The local identity changed. Previous account content was cleared from this tab; saved copies remain in their original history." };
    persist();
    return getState();
  }
  const identityChanged = () => new CaseSessionError("PRINCIPAL_CHANGED", "Your local identity changed. Reopen the correct history before continuing.");

  async function request(path: string, method = "GET", body?: unknown, headers?: Record<string, string>): Promise<{ status: number; data: unknown }> {
    const started = generation;
    const protectedRequest = path.startsWith("/api/cases");
    let response: Response;
    try {
      response = await fetcher(path, {
        method, credentials: "same-origin", mode: "same-origin", redirect: "error", cache: "no-store",
        signal: AbortSignal.timeout(4_000),
        headers: { ...(protectedRequest && ownerId ? { [EXPECTED_OWNER]: ownerId } : {}), ...(method === "GET" ? {} : { "Content-Type": "application/json" }), ...headers },
        ...(method === "GET" ? {} : { body: JSON.stringify(body ?? {}) }),
      });
    } catch { throw unavailable(); }
    if (protectedRequest && generation !== started) throw identityChanged();
    if (!response.ok) {
      if (protectedRequest && response.status === 401) { invalidateIdentity(); throw identityChanged(); }
      if (response.status === 409) {
        const data: unknown = await response.json().catch(() => null);
        if (protectedRequest && generation !== started) throw identityChanged();
        if (isObject(data) && isObject(data["error"]) && data["error"]["code"] === "PRINCIPAL_CHANGED") { invalidateIdentity(); throw identityChanged(); }
      }
      throw apiError(response.status);
    }
    if (response.status === 204) return { status: response.status, data: null };
    if (!/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")) throw unavailable();
    let text: string;
    try { text = await response.text(); } catch { throw unavailable(); }
    if (protectedRequest && generation !== started) throw identityChanged();
    if (new TextEncoder().encode(text).byteLength > MAX_CASE_BYTES + 1_024) throw new CaseSessionError("INVALID_RESPONSE", "The local response exceeded the case size limit.");
    try { return { status: response.status, data: JSON.parse(text) as unknown }; }
    catch { throw new CaseSessionError("INVALID_RESPONSE", "The local service returned invalid JSON."); }
  }

  // Serialize session establishment so a late initialize cannot replace a save's cookie.
  let sessionRequest: Promise<string> | null = null;
  async function authenticate(): Promise<string> {
    if (sessionRequest) return sessionRequest;
    const startedIdentity = identityEpoch;
    sessionRequest = (async () => {
      let response;
      try { response = await request("/api/session"); }
      catch (error) {
        if (!(error instanceof CaseSessionError) || error.code !== "SESSION_REQUIRED") throw error;
        response = await request("/api/session", "POST", {});
      }
      const data = response.data;
      if (!isObject(data) || Object.keys(data).sort().join(",") !== "expiresAt,ownerId" || typeof data["ownerId"] !== "string" || !/^owner-[0-9a-f-]{36}$/.test(data["ownerId"])) throw new CaseSessionError("INVALID_RESPONSE", "The local anonymous session response was invalid.");
      DataSourceSchema.shape.createdAt.parse(data["expiresAt"]);
      if (identityEpoch !== startedIdentity) throw identityChanged();
      if (options.accountSupport) {
        const status = parseAuthStatus((await request("/api/auth")).data);
        if (identityEpoch !== startedIdentity) throw identityChanged();
        if (!status.principal || status.principal.ownerId !== data["ownerId"]) {
          invalidateIdentity(); state.principal = status.principal; ownerId = status.principal?.ownerId ?? null;
          state.connection = status.principal ? "ready" : "offline";
          throw identityChanged();
        }
        const previous = quarantined?.state.principal ?? state.principal;
        if (previous && (previous.ownerId !== status.principal.ownerId || previous.kind !== status.principal.kind)) {
          invalidateIdentity(); state.principal = status.principal; ownerId = status.principal.ownerId;
          state.connection = "ready";
          throw identityChanged();
        }
        const candidate = quarantined?.state ?? state;
        const candidatePending = quarantined?.pendingSave ?? pendingSave;
        const foreignSaved = candidate.persistence === "device" && candidate.case?.ownerId !== status.principal.ownerId;
        const foreignPending = candidatePending !== null && candidatePending.ownerId !== status.principal.ownerId;
        const foreignAccountWorking = candidate.principal?.kind === "account" && candidate.case !== null
          && candidate.case.ownerId !== status.principal.ownerId && !candidate.case.ownerId.startsWith("local-");
        if (foreignSaved || foreignPending || foreignAccountWorking) {
          invalidateIdentity(); state.principal = status.principal; ownerId = status.principal.ownerId; state.connection = "ready";
          throw identityChanged();
        }
        state.principal = status.principal;
        if (quarantined) {
          state = { ...quarantined.state, principal: status.principal, identityPending: false, initialized: state.initialized };
          pendingSave = quarantined.pendingSave; quarantined = null;
        }
        state.identityPending = false;
      }
      ownerId = data["ownerId"];
      state.connection = "ready";
      return ownerId;
    })();
    try { return await sessionRequest; }
    catch (error) { if (!(error instanceof CaseSessionError && error.code === "PRINCIPAL_CHANGED")) state.connection = "offline"; throw error; }
    finally { sessionRequest = null; }
  }

  function assertIdle(): void {
    if (state.busy) throw new CaseSessionError("BUSY", "Wait for the current save or deletion to finish.");
  }

  function assertEditable(): void {
    assertIdle();
    if (state.identityPending) throw new CaseSessionError("IDENTITY_PENDING", "Verify the current account before using its cached investigation.");
    if (pendingSave) throw new CaseSessionError("SAVE_UNCONFIRMED", "The previous save may have completed. Retry Save or Delete to resolve that copy before changing or clearing this case.");
  }

  function replaceLocal(value: DiagnosticCase): SessionState {
    state = { ...state, case: checkedCase(value), revision: null, persistence: "tab", dirty: true, notice: null };
    generation++;
    persist();
    return getState();
  }

  function copyForSave(value: DiagnosticCase, id: string, authenticatedOwner: string): DiagnosticCase {
    const copy = structuredClone(value);
    copy.id = id;
    copy.ownerId = authenticatedOwner;
    for (const collection of [copy.dataSources, copy.observations, copy.evidence, copy.relations, copy.hypotheses, copy.steps, copy.stepResults, copy.verifications, copy.repairVerifications ?? []]) {
      for (const entity of collection) { entity.caseId = copy.id; entity.ownerId = authenticatedOwner; }
    }
    for (const source of copy.dataSources) source.retention = "until-deleted";
    return checkedCase(copy);
  }

  function acceptSaved(saved: { case: DiagnosticCase; revision: number }, notice: string): void {
    pendingSave = null;
    state = { ...state, ...saved, persistence: "device", dirty: false, notice, pendingSaveId: null };
    persist();
  }

  const session: CaseSession = {
    getState,
    getIdentityVersion: () => identityEpoch,
    invalidateIdentity,
    async openSaved(id, { discardChanges = false } = {}) {
      assertEditable();
      DataSourceSchema.shape.caseId.parse(id);
      if (state.dirty && !discardChanges) throw new CaseSessionError("UNSAVED_CHANGES", "Save or explicitly discard tab changes before opening another investigation.");
      state.busy = true; const started = ++generation;
      try {
        const authenticatedOwner = await authenticate();
        if (generation !== started) throw identityChanged();
        const saved = snapshot((await request(`/api/cases/${encodeURIComponent(id)}`)).data, authenticatedOwner, id);
        if (generation !== started) throw identityChanged();
        acceptSaved(saved, "Opened the saved investigation from this device.");
      } catch (error) {
        if (generation === started) state.notice = error instanceof CaseSessionError ? error.message : "The saved investigation could not be opened.";
        throw error;
      } finally { if (generation === started) state.busy = false; }
      return getState();
    },
    async initialize({ caseId } = {}) {
      const started = generation;
      try {
        if (caseId !== undefined) DataSourceSchema.shape.caseId.parse(caseId);
        const authenticatedOwner = await authenticate();
        if (generation !== started) { state.initialized = true; return getState(); }
        if (pendingSave) { state.initialized = true; return getState(); }
        if (state.persistence === "device" && state.case?.ownerId !== authenticatedOwner) {
          state.notice = "This tab's saved copy belongs to a different anonymous session. It has not been sent to the service.";
        }
        const requestedId = caseId ?? (state.persistence === "device" && !state.dirty && state.case?.ownerId === authenticatedOwner ? state.case.id : undefined);
        if (requestedId !== undefined) {
          const cached = state.case?.id === requestedId && (state.persistence === "tab" || (state.dirty && state.case.ownerId === authenticatedOwner));
          if (!cached) {
            const loaded = snapshot((await request(`/api/cases/${encodeURIComponent(requestedId)}`)).data, authenticatedOwner, requestedId);
            if (generation === started) {
              state = { ...state, ...loaded, persistence: "device", dirty: false, notice: null };
              generation++;
              persist();
            }
          }
        }
      } catch (error) {
        if (generation === started) state.notice = error instanceof CaseSessionError ? error.message : "The requested saved case could not be restored safely.";
      } finally { state.initialized = true; }
      return getState();
    },
    createDemo(id) {
      assertEditable();
      return replaceLocal(createDemoCase(id, { caseId: `case-${newId()}`, ownerId: ownerId ?? localOwner, retention: "session", recordedAt: now() }));
    },
    createArchitectureDemo() {
      assertEditable();
      return replaceLocal(createArchitectureDemoCase({ caseId: `case-${newId()}`, ownerId: ownerId ?? localOwner, retention: "session", recordedAt: now() }));
    },
    intake(text, inputOptions = {}) {
      assertEditable();
      return replaceLocal(createCaseFromText(text, {
        caseId: `case-${newId()}`, ownerId: ownerId ?? localOwner,
        recordedAt: now(), occurredAt: null, simulated: false, retention: "session",
        environment: inputOptions.environment ?? "User-supplied capture; environment not established",
        sourceLabel: inputOptions.sourceLabel ?? "Manual text supplied in this browser tab",
      }));
    },
    intakeBrowser(capture) {
      assertEditable();
      return replaceLocal(createCaseFromBrowserCapture(capture, {
        caseId: `case-${newId()}`, ownerId: ownerId ?? localOwner,
        recordedAt: now(), retention: "session",
      }));
    },
    intakeTelemetry(capture) {
      assertEditable();
      return replaceLocal(createCaseFromTelemetry(capture, {
        caseId: `case-${newId()}`, ownerId: ownerId ?? localOwner,
        recordedAt: now(), retention: "session",
      }));
    },
    intakeCodeContext(capture) {
      assertEditable();
      return replaceLocal(createCaseFromCodeContext(capture, {
        caseId: `case-${newId()}`, ownerId: ownerId ?? localOwner,
        recordedAt: now(), retention: "session",
      }));
    },
    intakeRepair(capture) {
      assertEditable();
      return replaceLocal(createCaseFromRepairCapture(capture, {
        caseId: `case-${newId()}`, ownerId: ownerId ?? localOwner,
        recordedAt: now(), retention: "session",
      }));
    },
    appendRepair(capture) {
      assertEditable();
      if (!state.case) throw new CaseSessionError("NO_CASE", "Open a controlled verification case first.");
      return session.update(appendRepairCapture(state.case, capture, { recordedAt: now() }));
    },
    update(nextCase) {
      assertEditable();
      if (!state.case) throw new CaseSessionError("NO_CASE", "Open an example or paste an error first.");
      state.case = checkedCase(validateCaseUpdate(state.case, nextCase));
      state.dirty = true;
      state.notice = null;
      generation++;
      persist();
      return getState();
    },
    async save() {
      assertIdle();
      if (!state.case) throw new CaseSessionError("NO_CASE", "Open an example or paste an error first.");
      state.busy = true;
      state.notice = null;
      const started = ++generation;
      try {
        const authenticatedOwner = await authenticate();
        if (generation !== started || !state.case) throw identityChanged();
        const existing = state.persistence === "device";
        if (existing && state.case.ownerId !== authenticatedOwner) throw apiError(403);
        let recovered: { case: DiagnosticCase; revision: number } | null = null;
        if (pendingSave) {
          if (pendingSave.ownerId !== authenticatedOwner) throw apiError(403);
          try { recovered = snapshot((await request(`/api/cases/${encodeURIComponent(pendingSave.id)}`)).data, authenticatedOwner, pendingSave.id); }
          catch (error) { if (!(error instanceof CaseSessionError) || error.code !== "NOT_FOUND") throw error; }
          if (recovered && JSON.stringify(recovered.case) !== JSON.stringify(pendingSave)) throw new CaseSessionError("CONFLICT", "The pending saved copy changed. Explicitly reload it to inspect the saved revision.");
        }
        const value = existing ? checkedCase(state.case) : pendingSave ?? copyForSave(state.case, `case-${newId()}`, authenticatedOwner);
        if (!existing && !pendingSave) { pendingSave = value; state.pendingSaveId = value.id; persist(); }
        let response;
        try {
          response = recovered ? { data: recovered } : existing
            ? await request(`/api/cases/${encodeURIComponent(value.id)}`, "PUT", { revision: state.revision, case: value })
            : await request("/api/cases", "POST", value);
        } catch (error) {
          if (!existing && error instanceof CaseSessionError && ["REJECTED", "SESSION_REQUIRED", "UNAUTHORIZED"].includes(error.code)) {
            pendingSave = null;
            state.pendingSaveId = null;
            persist();
          }
          throw error;
        }
        const saved = snapshot(response.data, authenticatedOwner, value.id);
        if ((!recovered && saved.revision !== (existing ? state.revision! + 1 : 1)) || JSON.stringify(saved.case) !== JSON.stringify(value)) throw new CaseSessionError("INVALID_RESPONSE", "The save response did not match the submitted case. Your working copy was preserved.");
        acceptSaved(saved, existing ? "Saved on this device." : "A new copy was saved on this device. Its case link now identifies the saved copy.");
      } catch (error) {
        if (error instanceof CaseSessionError && error.code === "OFFLINE") state.connection = "offline";
        state.notice = error instanceof CaseSessionError ? error.message : "The case could not be saved safely. Your working copy was preserved.";
        if (pendingSave) state.notice += " The save outcome is unconfirmed. Retry Save or Delete to resolve the same copy.";
        throw error instanceof CaseSessionError ? error : new CaseSessionError("SAVE_FAILED", state.notice);
      } finally { if (generation === started) state.busy = false; }
      return getState();
    },
    async reloadSaved({ discardChanges = false } = {}) {
      assertIdle();
      const id = pendingSave?.id ?? (state.persistence === "device" ? state.case?.id : undefined);
      const expectedOwner = pendingSave?.ownerId ?? state.case?.ownerId;
      if (!id) throw new CaseSessionError("NOT_SAVED", "This case has no saved copy to reload.");
      if (state.dirty && !discardChanges) throw new CaseSessionError("UNSAVED_CHANGES", "Explicitly choose to discard local changes before reloading the saved copy.");
      state.busy = true;
      const started = ++generation;
      try {
        const authenticatedOwner = await authenticate();
        if (generation !== started) throw identityChanged();
        if (expectedOwner !== authenticatedOwner) throw apiError(403);
        const saved = snapshot((await request(`/api/cases/${encodeURIComponent(id)}`)).data, authenticatedOwner, id);
        acceptSaved(saved, "Reloaded the saved copy from this device.");
      } catch (error) {
        state.notice = error instanceof CaseSessionError ? error.message : "The saved case could not be reloaded safely. Your working copy was preserved.";
        throw error instanceof CaseSessionError ? error : new CaseSessionError("RELOAD_FAILED", state.notice);
      } finally { if (generation === started) state.busy = false; }
      return getState();
    },
    async remove() {
      assertIdle();
      if (state.case && (state.persistence === "device" || pendingSave)) {
        state.busy = true;
        const started = ++generation;
        try {
          const authenticatedOwner = await authenticate();
          if (generation !== started || !state.case) throw identityChanged();
          const value = pendingSave ?? state.case;
          if (value.ownerId !== authenticatedOwner) throw apiError(403);
          let revision = state.revision;
          if (pendingSave) {
            try {
              const saved = snapshot((await request(`/api/cases/${encodeURIComponent(value.id)}`)).data, authenticatedOwner, value.id);
              if (JSON.stringify(saved.case) !== JSON.stringify(value)) throw new CaseSessionError("CONFLICT", "The pending saved copy changed. Reload it before deleting.");
              revision = saved.revision;
            } catch (error) { if (!(error instanceof CaseSessionError) || error.code !== "NOT_FOUND") throw error; }
          }
          if (revision !== null) {
            const deleted = await request(`/api/cases/${encodeURIComponent(value.id)}`, "DELETE", {}, { "If-Match": `"${revision}"` });
            if (deleted.status !== 204) throw new CaseSessionError("INVALID_RESPONSE", "Deletion was not confirmed by the local service. The working copy was preserved.");
          }
          pendingSave = null;
          state.pendingSaveId = null;
        } catch (error) {
          state.notice = error instanceof CaseSessionError ? error.message : "The saved copy could not be deleted. It has been kept in the current view.";
          throw error instanceof CaseSessionError ? error : new CaseSessionError("DELETE_FAILED", state.notice);
        } finally { if (generation === started) state.busy = false; }
      }
      return session.clear();
    },
    clear() {
      assertEditable();
      state = { ...state, case: null, revision: null, persistence: "tab", dirty: false, notice: null };
      generation++;
      persist();
      return getState();
    },
  };
  return session;
}
