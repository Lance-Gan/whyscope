import { createHash, randomBytes, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import * as fs from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  DataSourceSchema,
  MAX_CASE_BYTES,
  getDiagnosticState,
  parseDiagnosticCase,
  redactDiagnosticText,
  validateCaseUpdate,
  validateDiagnosticImportText,
  type DiagnosticCase,
} from "../../../packages/diagnostic-core/src/index.ts";
import {
  afterHistoryCursor, compareHistory, decodeHistoryCursor, encodeHistoryCursor, historyCopySelections,
  historyEntry, historyMatches, historyQuery,
  type AccountIdentity, type HistoryCopySelection, type HistoryMigrationResult, type HistoryQuery, type HistorySearchResult,
} from "./history-store.ts";
export type { AccountIdentity, HistoryCopySelection, HistoryEntry, HistoryMigrationResult, HistoryQuery, HistorySearchResult } from "./history-store.ts";

export class StoreError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "StoreError";
    this.status = status;
    this.code = code;
  }
}

export interface StoredCase { revision: number; case: DiagnosticCase }
export interface AnonymousSession { ownerId: string; expiresAt: string }
const sessionLifetime = 30 * 24 * 60 * 60 * 1000;
const ownerPattern = /^owner-[0-9a-f-]{36}$/;
const tokenPattern = /^[a-f0-9]{64}$/;
const idPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const hasCode = (error: unknown, code: string) => isObject(error) && error["code"] === code;
const exactFields = (value: unknown, fields: string): value is Record<string, unknown> => isObject(value)
  && Object.getPrototypeOf(value) === Object.prototype && Reflect.ownKeys(value).length === fields.split(",").length
  && Object.keys(value).sort().join(",") === fields
  && Object.values(Object.getOwnPropertyDescriptors(value)).every(descriptor => "value" in descriptor && descriptor.enumerable);
const timestamp = (value: unknown): value is string => DataSourceSchema.shape.createdAt.safeParse(value).success;
interface AccountRecord { kind: "google-account"; subjectHash: string; ownerId: string; displayName: string }
interface CopyJournal {
  version: 1; guestOwnerId: string; accountOwnerId: string; sourceId: string; sourceRevision: number;
  destinationId: string; copyHash: string; status: "pending" | "complete";
}

function accountRecord(value: unknown, subjectHash: string): AccountRecord {
  if (!exactFields(value, "displayName,kind,ownerId,subjectHash") || value.kind !== "google-account" || value.subjectHash !== subjectHash
    || typeof value.ownerId !== "string" || !ownerPattern.test(value.ownerId) || typeof value.displayName !== "string"
    || !value.displayName.trim() || value.displayName.length > 120 || redactDiagnosticText(value.displayName).text !== value.displayName) {
    throw new StoreError(500, "ACCOUNT_STORAGE_INVALID", "Account storage could not be validated.");
  }
  return value as unknown as AccountRecord;
}

/** Reject unreviewed text instead of silently rewriting canonical records at save time. */
function validateStoredCase(input: unknown): DiagnosticCase {
  try {
    const value = parseDiagnosticCase(input);
    if (value.dataSources.some((source) => source.retention !== "until-deleted")) {
      throw new Error("Durable save requires an explicit until-deleted retention choice");
    }
    const visit = (item: unknown): void => {
      if (typeof item === "string") {
        if (redactDiagnosticText(item).text !== item) throw new Error("Redacted preview required");
      } else if (Array.isArray(item)) item.forEach(visit);
      else if (isObject(item)) for (const [key, child] of Object.entries(item)) {
        if (key === "redacted" && child !== true) throw new Error("Redaction acknowledgement required");
        visit(child);
      }
    };
    visit(value);
    const plans = value.steps.filter((step) => step.code.startsWith("diagnostic."));
    const observations = new Set(plans.flatMap((step) => step.basisRefs.filter((ref) => ref.kind === "observation").map((ref) => ref.id)));
    if (plans.length > 0) {
      if (observations.size !== 1) throw new Error("One supported diagnostic plan required");
      getDiagnosticState(value, [...observations][0]!);
    } else if (value.stepResults.length > 0 || value.verifications.length > 0 || value.status === "verified") {
      throw new Error("Saved check history requires a supported replayable plan");
    }
    return value;
  } catch {
    throw new StoreError(422, "INVALID_CASE", "Case must be valid, redacted and replayable. Review the local preview before saving.");
  }
}

/** Enforce the import format policy on new capture bytes, without locking old
 * readable records out of deletion or ordinary mode/history updates. */
function validateNewCaptures(value: DiagnosticCase, previous?: DiagnosticCase): void {
  try {
    for (const evidence of value.evidence) {
      const retained = previous?.evidence.find(item => item.id === evidence.id);
      if (!retained || retained.content !== evidence.content) validateDiagnosticImportText(evidence.content);
    }
  } catch {
    throw new StoreError(422, "INVALID_CAPTURE", "Capture content is outside the supported text import boundary.");
  }
}

async function privateDirectory(path: string): Promise<void> {
  await fs.mkdir(path, { recursive: true, mode: 0o700 });
  const stat = await fs.lstat(path);
  if (!stat.isDirectory() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0) {
    throw new StoreError(500, "UNSAFE_DIRECTORY", "Use a dedicated private data directory with mode 0700.");
  }
}

async function readJson(path: string, limit: number): Promise<unknown> {
  const handle = await fs.open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > limit || (stat.mode & 0o077) !== 0) throw new Error("Unsafe stored file");
    const text = await handle.readFile("utf8");
    if (Buffer.byteLength(text) > limit) throw new Error("Stored file too large");
    return JSON.parse(text) as unknown;
  } finally { await handle.close(); }
}

async function atomicJson(path: string, value: unknown, replace: boolean): Promise<void> {
  const temporary = `${path}.${randomUUID()}.tmp`;
  const handle = await fs.open(temporary, "wx", 0o600);
  try {
    await handle.writeFile(JSON.stringify(value), "utf8");
    await handle.sync();
  } catch (error) {
    await handle.close();
    await fs.rm(temporary, { force: true });
    throw error;
  }
  await handle.close();
  try {
    if (replace) await fs.rename(temporary, path);
    else await fs.link(temporary, path); // Publish a complete file; never replace an existing create.
  } finally { await fs.rm(temporary, { force: true }); }
}

/** One loopback server, private local JSON files; no database or network access. */
export class FileCaseStore {
  private readonly directory: string;
  private readonly now: () => number;
  private readonly lock: fs.FileHandle;
  private readonly historyKey: string;
  private pending: Promise<void> = Promise.resolve();
  private closing = false;

  private constructor(directory: string, lock: fs.FileHandle, now: () => number, historyKey: string) {
    this.directory = directory;
    this.lock = lock;
    this.now = now;
    this.historyKey = historyKey;
  }

  static async open(directory: string, options: { now?: () => number } = {}): Promise<FileCaseStore> {
    const path = resolve(directory);
    await privateDirectory(path);
    await privateDirectory(join(path, "cases"));
    await privateDirectory(join(path, "sessions"));
    for (const directory of ["accounts", "account-sessions", "case-meta", "history-copies"]) await privateDirectory(join(path, directory));
    let lock: fs.FileHandle;
    try { lock = await fs.open(join(path, ".lock"), "wx", 0o600); }
    catch (error) {
      if (hasCode(error, "EEXIST")) throw new StoreError(409, "STORE_LOCKED", "This data directory is already locked. Stop its server before reopening.");
      throw error;
    }
    try {
      await lock.writeFile(String(process.pid), "utf8");
      const keyPath = join(path, "history-key.json");
      let key: unknown;
      try { key = await readJson(keyPath, 256); }
      catch (error) {
        if (!hasCode(error, "ENOENT")) throw new StoreError(500, "HISTORY_KEY_INVALID", "Private history configuration is invalid.");
        key = { key: randomBytes(32).toString("hex") };
        await atomicJson(keyPath, key, false);
      }
      if (!exactFields(key, "key") || typeof key.key !== "string" || !tokenPattern.test(key.key)) throw new StoreError(500, "HISTORY_KEY_INVALID", "Private history configuration is invalid.");
      return new FileCaseStore(path, lock, options.now ?? Date.now, key.key);
    }
    catch (error) { await lock.close(); await fs.rm(join(path, ".lock"), { force: true }); throw error; }
  }

  private ensureOpen(): void {
    if (this.closing) throw new StoreError(503, "STORE_CLOSED", "Local storage is closed.");
  }

  private mutate<T>(operation: () => Promise<T>): Promise<T> {
    this.ensureOpen();
    const job = this.pending.then(operation);
    this.pending = job.then(() => undefined, () => undefined);
    return job;
  }

  private casePath(ownerId: string, id: string): string {
    if (!ownerPattern.test(ownerId)) throw new StoreError(403, "OWNER_DENIED", "The authenticated owner is invalid.");
    if (!idPattern.test(id)) throw new StoreError(422, "INVALID_ID", "Case ID is invalid.");
    return join(this.directory, "cases", `${hash(`${ownerId}\0${id}`)}.json`);
  }

  createSession(): Promise<AnonymousSession & { token: string }> {
    return this.mutate(async () => {
      const token = randomBytes(32).toString("hex");
      const session = { ownerId: `owner-${randomUUID()}`, expiresAt: new Date(this.now() + sessionLifetime).toISOString() };
      await atomicJson(join(this.directory, "sessions", `${hash(token)}.json`), session, false);
      return { ...session, token };
    });
  }

  async authenticate(token: string): Promise<AnonymousSession | null> {
    this.ensureOpen();
    if (!tokenPattern.test(token)) return null;
    try {
      const value = await readJson(join(this.directory, "sessions", `${hash(token)}.json`), 1024);
      if (!isObject(value) || Object.keys(value).length !== 2 || typeof value["ownerId"] !== "string" || !ownerPattern.test(value["ownerId"]) || typeof value["expiresAt"] !== "string") return null;
      const expires = Date.parse(value["expiresAt"]);
      if (!Number.isFinite(expires) || expires <= this.now()) return null;
      return { ownerId: value["ownerId"], expiresAt: value["expiresAt"] };
    } catch { return null; } // No owner/token/path details are exposed on failed authentication.
  }

  revokeSession(token: string): Promise<void> {
    return this.mutate(async () => {
      if (tokenPattern.test(token)) await fs.rm(join(this.directory, "sessions", `${hash(token)}.json`), { force: true });
    });
  }

  private accountSessionPath(token: string): string {
    return join(this.directory, "account-sessions", `${hash(token)}.json`);
  }

  private async readAccountSession(token: string): Promise<AccountIdentity | null> {
    if (!tokenPattern.test(token)) return null;
    try {
      const value = await readJson(this.accountSessionPath(token), 2048);
      if (!exactFields(value, "accountKey,expiresAt,kind,ownerId") || value.kind !== "account-session"
        || typeof value.accountKey !== "string" || !tokenPattern.test(value.accountKey)
        || typeof value.ownerId !== "string" || !ownerPattern.test(value.ownerId)
        || !timestamp(value.expiresAt) || Date.parse(value.expiresAt) <= this.now()) return null;
      const account = accountRecord(await readJson(join(this.directory, "accounts", `${value.accountKey}.json`), 2048), value.accountKey);
      if (account.ownerId !== value.ownerId) return null;
      return { ownerId: value.ownerId, expiresAt: value.expiresAt, displayName: account.displayName };
    } catch { return null; }
  }

  async authenticateAccount(token: string): Promise<AccountIdentity | null> {
    this.ensureOpen();
    return this.readAccountSession(token);
  }

  /** Only the server's verified Google claims may reach this method. No token parsing or network work occurs here. */
  signInGoogle(identity: { subject: string; displayName: string }, replacedToken?: string): Promise<AccountIdentity & { token: string }> {
    return this.mutate(async () => {
      if (!exactFields(identity, "displayName,subject") || typeof identity.subject !== "string"
        || !/^[A-Za-z0-9._-]{1,255}$/.test(identity.subject) || typeof identity.displayName !== "string" || identity.displayName.length > 120) {
        throw new StoreError(400, "INVALID_ACCOUNT_IDENTITY", "Verified account identity is malformed.");
      }
      // Re-check inside the single writer queue, after any asynchronous token verification.
      if (replacedToken !== undefined && (typeof replacedToken !== "string" || !await this.readAccountSession(replacedToken))) {
        throw new StoreError(409, "IDENTITY_CHANGED", "The previous account session is no longer active.");
      }
      const subjectHash = hash(`google\0${identity.subject}`);
      const accountPath = join(this.directory, "accounts", `${subjectHash}.json`);
      const displayName = redactDiagnosticText(identity.displayName).text.trim().slice(0, 120) || "Google account";
      let previous: AccountRecord | null = null;
      try { previous = accountRecord(await readJson(accountPath, 2048), subjectHash); }
      catch (error) { if (!hasCode(error, "ENOENT")) throw new StoreError(500, "ACCOUNT_STORAGE_INVALID", "Account storage could not be validated."); }
      const account: AccountRecord = { kind: "google-account", subjectHash, ownerId: previous?.ownerId ?? `owner-${randomUUID()}`, displayName };
      if (!previous || previous.displayName !== displayName) await atomicJson(accountPath, account, previous !== null);
      const token = randomBytes(32).toString("hex");
      const expiresAt = new Date(this.now() + sessionLifetime).toISOString();
      await atomicJson(this.accountSessionPath(token), { kind: "account-session", accountKey: subjectHash, ownerId: account.ownerId, expiresAt }, false);
      if (replacedToken !== undefined) {
        try { await fs.unlink(this.accountSessionPath(replacedToken)); }
        catch (error) { await fs.rm(this.accountSessionPath(token), { force: true }); throw error; }
      }
      return { ownerId: account.ownerId, displayName, expiresAt, token };
    });
  }

  revokeAccountSession(token: string): Promise<void> {
    return this.mutate(async () => {
      if (tokenPattern.test(token)) await fs.rm(this.accountSessionPath(token), { force: true });
    });
  }

  async read(ownerId: string, id: string): Promise<StoredCase> {
    this.ensureOpen();
    return this.readRecord(ownerId, id);
  }

  private async readRecord(ownerId: string, id: string): Promise<StoredCase> {
    const path = this.casePath(ownerId, id);
    try {
      const value = await readJson(path, MAX_CASE_BYTES + 1024);
      if (!isObject(value) || Object.keys(value).length !== 2 || !Number.isSafeInteger(value["revision"]) || (value["revision"] as number) < 1) throw new Error("Invalid record envelope");
      const diagnosticCase = validateStoredCase(value["case"]);
      if (diagnosticCase.ownerId !== ownerId || diagnosticCase.id !== id) throw new Error("Stored owner mismatch");
      return { revision: value["revision"] as number, case: diagnosticCase };
    } catch (error) {
      if (hasCode(error, "ENOENT")) throw new StoreError(404, "CASE_NOT_FOUND", "Case not found for this session.");
      throw new StoreError(500, "CORRUPT_STORAGE", "Stored case is invalid; no data was overwritten.");
    }
  }

  private metadataPath(ownerId: string, id: string): string {
    return join(this.directory, "case-meta", `${hash(`${ownerId}\0${id}`)}.json`);
  }

  /** Auxiliary write times leave the existing canonical file and public response format unchanged. */
  private async recordSavedAt(record: StoredCase): Promise<void> {
    try {
      const stat = await fs.lstat(this.casePath(record.case.ownerId, record.case.id), { bigint: true });
      await atomicJson(this.metadataPath(record.case.ownerId, record.case.id), {
        recordHash: hash(JSON.stringify(record)), mtimeNs: stat.mtimeNs.toString(), savedAt: new Date(this.now()).toISOString(),
      }, true);
    } catch { /* The canonical save succeeded; an unavailable auxiliary timestamp stays unknown. */ }
  }

  private async savedAt(record: StoredCase): Promise<string | null> {
    let metadata: unknown;
    try { metadata = await readJson(this.metadataPath(record.case.ownerId, record.case.id), 512); }
    catch (error) {
      if (hasCode(error, "ENOENT")) return null;
      throw new StoreError(500, "HISTORY_METADATA_INVALID", "History metadata could not be validated.");
    }
    if (!exactFields(metadata, "mtimeNs,recordHash,savedAt") || typeof metadata.recordHash !== "string" || !tokenPattern.test(metadata.recordHash)
      || typeof metadata.mtimeNs !== "string" || !/^\d+$/.test(metadata.mtimeNs) || !timestamp(metadata.savedAt)) {
      throw new StoreError(500, "HISTORY_METADATA_INVALID", "History metadata could not be validated.");
    }
    const stat = await fs.lstat(this.casePath(record.case.ownerId, record.case.id), { bigint: true });
    return metadata.recordHash === hash(JSON.stringify(record)) && metadata.mtimeNs === stat.mtimeNs.toString() ? metadata.savedAt : null;
  }

  searchHistory(ownerId: string, input: HistoryQuery): Promise<HistorySearchResult> {
    return this.mutate(async () => {
      if (!ownerPattern.test(ownerId)) throw new StoreError(403, "OWNER_DENIED", "The authenticated owner is invalid.");
      let query: HistoryQuery, cursor: { time: string; id: string } | null;
      try {
        query = historyQuery(input);
        cursor = query.cursor === null ? null : decodeHistoryCursor(query.cursor, ownerId, query, this.historyKey);
      } catch { throw new StoreError(400, "INVALID_HISTORY_QUERY", "History filters or cursor are invalid."); }
      const entries = [];
      try {
        for (const name of await fs.readdir(join(this.directory, "cases"))) {
          if (!/^[a-f0-9]{64}\.json$/.test(name)) continue; // Never enumerate unfinished atomic-write files.
          const value = await readJson(join(this.directory, "cases", name), MAX_CASE_BYTES + 1024);
          // A valid foreign envelope is never projected or reported as a result.
          if (isObject(value) && isObject(value.case) && typeof value.case.ownerId === "string" && value.case.ownerId !== ownerId) continue;
          if (!exactFields(value, "case,revision") || !Number.isSafeInteger(value.revision) || (value.revision as number) < 1) throw new Error("Invalid stored record");
          const diagnosticCase = validateStoredCase(value.case);
          if (diagnosticCase.ownerId !== ownerId || name !== `${hash(`${ownerId}\0${diagnosticCase.id}`)}.json`) throw new Error("Mismatched stored identity");
          const record = { revision: value.revision as number, case: diagnosticCase };
          const entry = historyEntry(record, await this.savedAt(record));
          if (historyMatches(entry, query) && (cursor === null || afterHistoryCursor(entry, cursor))) entries.push(entry);
        }
      } catch { throw new StoreError(500, "HISTORY_UNAVAILABLE", "Saved history could not be read completely."); }
      entries.sort(compareHistory);
      const items = entries.slice(0, query.limit);
      return { items, nextCursor: entries.length > items.length ? encodeHistoryCursor(items.at(-1)!, ownerId, query, this.historyKey) : null };
    });
  }

  private async publishCase(ownerId: string, value: DiagnosticCase): Promise<StoredCase> {
    validateNewCaptures(value);
    if (value.ownerId !== ownerId) throw new StoreError(403, "OWNER_DENIED", "Case owner must match the authenticated session.");
    const record = { revision: 1, case: value };
    try { await atomicJson(this.casePath(ownerId, value.id), record, false); }
    catch (error) {
      if (hasCode(error, "EEXIST")) throw new StoreError(409, "CASE_EXISTS", "A case with this ID already exists for this session.");
      throw error;
    }
    await this.recordSavedAt(record);
    return record;
  }

  private async copyOne(guestOwnerId: string, accountOwnerId: string, selection: HistoryCopySelection): Promise<StoredCase> {
    const journalPath = join(this.directory, "history-copies", `${hash(`${guestOwnerId}\0${selection.id}\0${selection.revision}\0${accountOwnerId}`)}.json`);
    let journal: CopyJournal | null = null;
    try {
      const raw = await readJson(journalPath, 2048);
      if (!exactFields(raw, "accountOwnerId,copyHash,destinationId,guestOwnerId,sourceId,sourceRevision,status,version")
        || raw.version !== 1 || raw.guestOwnerId !== guestOwnerId || raw.accountOwnerId !== accountOwnerId || raw.sourceId !== selection.id || raw.sourceRevision !== selection.revision
        || typeof raw.destinationId !== "string" || !idPattern.test(raw.destinationId) || typeof raw.copyHash !== "string" || !tokenPattern.test(raw.copyHash)
        || !["pending", "complete"].includes(raw.status as string)) throw new Error("Invalid copy journal");
      journal = raw as unknown as CopyJournal;
    } catch (error) { if (!hasCode(error, "ENOENT")) throw error; }

    if (journal) {
      try {
        const existing = await this.readRecord(accountOwnerId, journal.destinationId);
        if (journal.status === "pending") {
          if (hash(JSON.stringify(existing)) !== journal.copyHash) throw new Error("Pending copy differs from its journal");
          await atomicJson(journalPath, { ...journal, status: "complete" }, true);
        }
        return existing;
      } catch (error) {
        // A deleted completed copy is never silently recreated by a retry.
        if (journal.status === "complete" || !(error instanceof StoreError && error.status === 404)) throw new Error("The existing copied case is unavailable", { cause: error });
      }
    }
    const source = await this.readRecord(guestOwnerId, selection.id);
    if (source.revision !== selection.revision) throw new StoreError(409, "STALE_REVISION", "The selected guest case changed.");
    const copy = structuredClone(source.case);
    copy.id = journal?.destinationId ?? `case-${randomUUID()}`;
    copy.ownerId = accountOwnerId;
    for (const collection of [copy.dataSources, copy.observations, copy.evidence, copy.relations, copy.hypotheses, copy.steps, copy.stepResults, copy.verifications, copy.repairVerifications ?? []]) {
      for (const entity of collection) { entity.caseId = copy.id; entity.ownerId = accountOwnerId; }
    }
    const verified = validateStoredCase(copy);
    validateNewCaptures(verified);
    const copyHash = hash(JSON.stringify({ revision: 1, case: verified }));
    if (journal && journal.copyHash !== copyHash) throw new Error("The source no longer matches the pending copy");
    if (!journal) {
      journal = { version: 1, guestOwnerId, accountOwnerId, sourceId: selection.id, sourceRevision: selection.revision,
        destinationId: copy.id, copyHash, status: "pending" };
      await atomicJson(journalPath, journal, false);
    }
    const result = await this.publishCase(accountOwnerId, verified);
    await atomicJson(journalPath, { ...journal, status: "complete" }, true);
    return result;
  }

  /** Explicit, selected copy only. Callers supply owners from two independently authenticated credentials. */
  copyGuestHistory(guestOwnerId: string, accountOwnerId: string, input: HistoryCopySelection[]): Promise<HistoryMigrationResult> {
    return this.mutate(async () => {
      if (!ownerPattern.test(guestOwnerId) || !ownerPattern.test(accountOwnerId) || guestOwnerId === accountOwnerId) throw new StoreError(403, "OWNER_DENIED", "Independent guest and account identities are required.");
      let selections: HistoryCopySelection[];
      try { selections = historyCopySelections(input); }
      catch { throw new StoreError(400, "INVALID_HISTORY_SELECTION", "Selected case identities and revisions are invalid."); }
      const result: HistoryMigrationResult = { copied: [], failed: [] };
      for (const selection of selections) {
        try {
          const copied = await this.copyOne(guestOwnerId, accountOwnerId, selection);
          result.copied.push({ sourceId: selection.id, sourceRevision: selection.revision, id: copied.case.id, revision: copied.revision });
        } catch (error) {
          const code = error instanceof StoreError && error.code === "CASE_NOT_FOUND" ? "NOT_FOUND"
            : error instanceof StoreError && error.code === "STALE_REVISION" ? "STALE_REVISION" : "COPY_UNAVAILABLE";
          result.failed.push({ sourceId: selection.id, sourceRevision: selection.revision, code });
        }
      }
      return result;
    });
  }

  create(ownerId: string, input: unknown): Promise<StoredCase> {
    return this.mutate(async () => {
      const value = validateStoredCase(input);
      return this.publishCase(ownerId, value);
    });
  }

  update(ownerId: string, id: string, input: unknown, expectedRevision: number): Promise<StoredCase> {
    return this.mutate(async () => {
      const previous = await this.readRecord(ownerId, id);
      if (previous.revision !== expectedRevision) throw new StoreError(409, "STALE_REVISION", "Case changed; reload before saving.");
      const value = validateStoredCase(input);
      validateNewCaptures(value, previous.case);
      if (value.ownerId !== ownerId || value.id !== id) throw new StoreError(403, "OWNER_DENIED", "Case identity must match the authenticated request.");
      try { validateCaseUpdate(previous.case, value); }
      catch { throw new StoreError(422, "INVALID_UPDATE", "Case update would rewrite identity, provenance or history."); }
      const record = { revision: previous.revision + 1, case: value };
      await atomicJson(this.casePath(ownerId, id), record, true);
      await this.recordSavedAt(record);
      return record;
    });
  }

  delete(ownerId: string, id: string, expectedRevision: number): Promise<void> {
    return this.mutate(async () => {
      const previous = await this.readRecord(ownerId, id);
      if (previous.revision !== expectedRevision) throw new StoreError(409, "STALE_REVISION", "Case changed; reload before deleting.");
      await fs.unlink(this.casePath(ownerId, id));
      await fs.rm(this.metadataPath(ownerId, id), { force: true }).catch(() => undefined);
    });
  }

  async close(): Promise<void> {
    if (this.closing) return;
    this.closing = true;
    await this.pending;
    await this.lock.close();
    await fs.unlink(join(this.directory, ".lock"));
  }
}
