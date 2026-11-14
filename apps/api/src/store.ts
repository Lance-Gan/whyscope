import { createHash, randomBytes, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import * as fs from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  MAX_CASE_BYTES,
  getDiagnosticState,
  parseDiagnosticCase,
  redactDiagnosticText,
  validateCaseUpdate,
  validateDiagnosticImportText,
  type DiagnosticCase,
} from "../../../packages/diagnostic-core/src/index.ts";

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
  private pending: Promise<void> = Promise.resolve();
  private closing = false;

  private constructor(directory: string, lock: fs.FileHandle, now: () => number) {
    this.directory = directory;
    this.lock = lock;
    this.now = now;
  }

  static async open(directory: string, options: { now?: () => number } = {}): Promise<FileCaseStore> {
    const path = resolve(directory);
    await privateDirectory(path);
    await privateDirectory(join(path, "cases"));
    await privateDirectory(join(path, "sessions"));
    let lock: fs.FileHandle;
    try { lock = await fs.open(join(path, ".lock"), "wx", 0o600); }
    catch (error) {
      if (hasCode(error, "EEXIST")) throw new StoreError(409, "STORE_LOCKED", "This data directory is already locked. Stop its server before reopening.");
      throw error;
    }
    try { await lock.writeFile(String(process.pid), "utf8"); }
    catch (error) { await lock.close(); await fs.rm(join(path, ".lock"), { force: true }); throw error; }
    return new FileCaseStore(path, lock, options.now ?? Date.now);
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

  create(ownerId: string, input: unknown): Promise<StoredCase> {
    return this.mutate(async () => {
      const value = validateStoredCase(input);
      validateNewCaptures(value);
      if (value.ownerId !== ownerId) throw new StoreError(403, "OWNER_DENIED", "Case owner must match the authenticated session.");
      const record = { revision: 1, case: value };
      try { await atomicJson(this.casePath(ownerId, value.id), record, false); }
      catch (error) {
        if (hasCode(error, "EEXIST")) throw new StoreError(409, "CASE_EXISTS", "A case with this ID already exists for this session.");
        throw error;
      }
      return record;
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
      return record;
    });
  }

  delete(ownerId: string, id: string, expectedRevision: number): Promise<void> {
    return this.mutate(async () => {
      const previous = await this.readRecord(ownerId, id);
      if (previous.revision !== expectedRevision) throw new StoreError(409, "STALE_REVISION", "Case changed; reload before deleting.");
      await fs.unlink(this.casePath(ownerId, id));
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
