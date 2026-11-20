import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { DataSourceSchema, EpistemicStateSchema, redactDiagnosticText, type DiagnosticCase } from "../../../packages/diagnostic-core/src/index.ts";

export interface AccountIdentity { ownerId: string; expiresAt: string; displayName: string }
export interface HistoryQuery {
  query: string; status: DiagnosticCase["status"] | null; epistemicState: DiagnosticCase["epistemicState"] | null;
  sourceKind: DiagnosticCase["dataSources"][number]["kind"] | null; cursor: string | null; limit: number;
}
export interface HistoryEntry {
  id: string; revision: number; title: string; createdAt: string; updatedAt: string; savedAt: string | null;
  status: DiagnosticCase["status"]; epistemicState: DiagnosticCase["epistemicState"];
  sourceKinds: DiagnosticCase["dataSources"][number]["kind"][]; evidenceCount: number;
}
export interface HistorySearchResult { items: HistoryEntry[]; nextCursor: string | null }
export interface HistoryCopySelection { id: string; revision: number }
export interface HistoryMigrationResult {
  copied: { sourceId: string; sourceRevision: number; id: string; revision: number }[];
  failed: { sourceId: string; sourceRevision: number; code: "NOT_FOUND" | "STALE_REVISION" | "COPY_UNAVAILABLE" }[];
}
export const storeHash = (value: string): string => createHash("sha256").update(value).digest("hex");
const idPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;
const fail = (): never => { throw new TypeError("Invalid history request"); };
function exact(value: unknown, keys: string): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    && Object.getPrototypeOf(value) === Object.prototype && Reflect.ownKeys(value).length === keys.split(",").length && Object.keys(value).sort().join(",") === keys
    && Object.values(Object.getOwnPropertyDescriptors(value)).every(descriptor => "value" in descriptor && descriptor.enumerable);
}
export function historyQuery(input: unknown): HistoryQuery {
  if (!exact(input, "cursor,epistemicState,limit,query,sourceKind,status")) return fail();
  if (typeof input.query !== "string" || input.query.length > 200 || (input.status !== null && !["open", "unresolved", "verified"].includes(input.status as string))
    || (input.epistemicState !== null && !EpistemicStateSchema.safeParse(input.epistemicState).success)
    || (input.sourceKind !== null && !DataSourceSchema.shape.kind.safeParse(input.sourceKind).success)
    || (input.cursor !== null && (typeof input.cursor !== "string" || input.cursor.length > 1024))
    || !Number.isSafeInteger(input.limit) || (input.limit as number) < 1 || (input.limit as number) > 50) return fail();
  return { ...input, query: input.query.trim().toLowerCase() } as unknown as HistoryQuery;
}
export function historyCopySelections(input: unknown): HistoryCopySelection[] {
  if (!Array.isArray(input) || input.length < 1 || input.length > 20 || Object.getPrototypeOf(input) !== Array.prototype
    || Reflect.ownKeys(input).length !== input.length + 1) return fail();
  for (let index = 0; index < input.length; index++) {
    const descriptor = Object.getOwnPropertyDescriptor(input, String(index));
    if (!descriptor || !("value" in descriptor)) return fail();
  }
  const seen = new Set<string>();
  return input.map(entry => {
    if (!exact(entry, "id,revision") || typeof entry.id !== "string" || !idPattern.test(entry.id) || seen.has(entry.id)
      || !Number.isSafeInteger(entry.revision) || (entry.revision as number) < 1) return fail();
    seen.add(entry.id);
    return { id: entry.id, revision: entry.revision as number };
  });
}
export function historyEntry(record: { revision: number; case: DiagnosticCase }, savedAt: string | null): HistoryEntry {
  const value = record.case;
  return {
    id: value.id, revision: record.revision,
    title: redactDiagnosticText(value.observations[0]?.summary ?? "Untitled investigation").text.slice(0, 160),
    createdAt: value.createdAt, updatedAt: value.updatedAt, savedAt, status: value.status, epistemicState: value.epistemicState,
    sourceKinds: [...new Set(value.dataSources.map(source => source.kind))].sort(), evidenceCount: value.evidence.length,
  };
}
const orderTime = (entry: HistoryEntry): string => entry.savedAt ?? entry.updatedAt;
export function compareHistory(a: HistoryEntry, b: HistoryEntry): number {
  const first = orderTime(a), second = orderTime(b);
  return first === second ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : first > second ? -1 : 1;
}
export function historyMatches(entry: HistoryEntry, query: HistoryQuery): boolean {
  return (query.status === null || entry.status === query.status)
    && (query.epistemicState === null || entry.epistemicState === query.epistemicState)
    && (query.sourceKind === null || entry.sourceKinds.includes(query.sourceKind))
    && (!query.query || `${entry.title} ${entry.id}`.toLowerCase().includes(query.query));
}
const filterHash = ({ query, status, epistemicState, sourceKind }: HistoryQuery): string => storeHash(JSON.stringify({ query, status, epistemicState, sourceKind }));
export function encodeHistoryCursor(entry: HistoryEntry, ownerId: string, query: HistoryQuery, key: string): string {
  const payload = Buffer.from(JSON.stringify({ owner: storeHash(ownerId), filter: filterHash(query), time: orderTime(entry), id: entry.id })).toString("base64url");
  return `${payload}.${createHmac("sha256", key).update(payload).digest("base64url")}`;
}
export function decodeHistoryCursor(cursor: string, ownerId: string, query: HistoryQuery, key: string): { time: string; id: string } {
  if (cursor.length > 1024 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(cursor)) return fail();
  const [payload, signature] = cursor.split(".") as [string, string];
  const expected = createHmac("sha256", key).update(payload).digest();
  const received = Buffer.from(signature, "base64url");
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return fail();
  let value: unknown;
  try { value = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); } catch { return fail(); }
  if (!exact(value, "filter,id,owner,time") || value.owner !== storeHash(ownerId) || value.filter !== filterHash(query)
    || typeof value.id !== "string" || !idPattern.test(value.id) || !DataSourceSchema.shape.createdAt.safeParse(value.time).success) return fail();
  return { time: value.time as string, id: value.id };
}
export function afterHistoryCursor(entry: HistoryEntry, cursor: { time: string; id: string }): boolean {
  const time = orderTime(entry);
  return time < cursor.time || (time === cursor.time && entry.id > cursor.id);
}
