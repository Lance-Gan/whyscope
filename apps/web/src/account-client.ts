import { MAX_CASE_BYTES, DataSourceSchema, EpistemicStateSchema } from '@whyscope/diagnostic-core';
import type { AuthPrincipal, AuthStatus } from '../../api/src/auth.ts';
export type { AuthPrincipal, AuthStatus } from '../../api/src/auth.ts';
export const IDENTITY_SIGNAL = 'whyscope.identity-change.v1';
export const EXPECTED_OWNER = 'X-WhyScope-Expected-Owner';
const ownerPattern = /^owner-[0-9a-f-]{36}$/;
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const exact = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).sort().join(',') === keys.sort().join(',');
const instant = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
export class AccountError extends Error {
  readonly code: string;
  constructor(code: string, message: string) { super(message); this.code = code; this.name = 'AccountError'; }
}
const invalid = () => new AccountError('INVALID_RESPONSE', 'The local service returned an invalid response. No investigation was changed.');
export function parsePrincipal(value: unknown): AuthPrincipal | null {
  if (value === null) return null;
  if (!object(value) || !exact(value, ['kind','ownerId','expiresAt','displayName']) || !['guest','account'].includes(String(value.kind))
    || typeof value.ownerId !== 'string' || !ownerPattern.test(value.ownerId) || !instant(value.expiresAt)
    || !(value.displayName === null || (typeof value.displayName === 'string' && value.displayName.length <= 120))) throw invalid();
  return value as unknown as AuthPrincipal;
}
export function parseAuthStatus(value: unknown): AuthStatus {
  if (!object(value) || !exact(value,['principal','google','guestAvailable']) || !object(value.google)
    || !exact(value.google,['configured','clientId']) || typeof value.google.configured !== 'boolean' || typeof value.guestAvailable !== 'boolean') throw invalid();
  const {configured,clientId} = value.google;
  if (configured ? typeof clientId !== 'string' || !/^[A-Za-z0-9_-]{1,200}\.apps\.googleusercontent\.com$/.test(clientId) : clientId !== null) throw invalid();
  return {principal:parsePrincipal(value.principal),google:{configured,clientId:clientId as string|null},guestAvailable:value.guestAvailable};
}
export async function accountRequest(path: string, options: { ownerId?: string; method?: string; body?: unknown; headers?: Record<string,string>; signal?: AbortSignal } = {}): Promise<unknown> {
  const method = options.method ?? 'GET';
  let response: Response;
  try { response = await fetch(path, {method,credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',
    signal: options.signal ?? AbortSignal.timeout(8_000), headers:{...(options.ownerId ? {[EXPECTED_OWNER]:options.ownerId}:{}),...(method==='GET'?{}:{'Content-Type':'application/json'}),...options.headers},
    ...(method==='GET'?{}:{body:JSON.stringify(options.body??{})})}); }
  catch { throw new AccountError('OFFLINE','The local service is unavailable. Your saved investigations have not been changed.'); }
  if (!response.ok) {
    let code='REQUEST_REJECTED';
    try { const data:unknown=await response.json(); if(object(data)&&object(data.error)&&typeof data.error.code==='string'&&/^[A-Z_]{1,64}$/.test(data.error.code))code=data.error.code; } catch { /* No response content is reflected. */ }
    const message = code==='PRINCIPAL_CHANGED' ? 'Your account changed in another tab. Refresh your local history before continuing.'
      : response.status===401 ? 'This local session expired. Reconnect before opening saved investigations.'
      : response.status===409 ? 'The saved revision changed. Refresh the list before trying again.'
      : code==='AUTH_UNAVAILABLE' ? 'Google Sign-In is not configured for this local workspace. Guest access remains available.'
      : response.status===429 ? 'Too many requests. Wait a moment and try again.' : 'The local request was rejected. No successful change is assumed.';
    throw new AccountError(code,message);
  }
  if(response.status===204)return null;
  if(!/^application\/json(?:;|$)/i.test(response.headers.get('content-type')??''))throw invalid();
  const text=await response.text(); if(new TextEncoder().encode(text).byteLength>MAX_CASE_BYTES+16_384)throw invalid();
  try{return JSON.parse(text) as unknown;}catch{throw invalid();}
}
export async function readAuth():Promise<AuthStatus>{return parseAuthStatus(await accountRequest('/api/auth'));}
export interface HistoryQuery {query:string;status:'open'|'unresolved'|'verified'|null;epistemicState:'observed'|'derived'|'hypothesis'|'simulated'|null;sourceKind:string|null;cursor:string|null;limit:number}
export interface HistoryEntry {id:string;revision:number;title:string;createdAt:string;updatedAt:string;savedAt:string|null;status:'open'|'unresolved'|'verified';epistemicState:'observed'|'derived'|'hypothesis'|'simulated';sourceKinds:string[];evidenceCount:number}
export const initialHistoryQuery = ():HistoryQuery => ({query:'',status:null,epistemicState:null,sourceKind:null,cursor:null,limit:20});
export function parseHistory(value:unknown):{items:HistoryEntry[];nextCursor:string|null} {
 if(!object(value)||!exact(value,['items','nextCursor'])||!Array.isArray(value.items)||value.items.length>50||!(value.nextCursor===null||typeof value.nextCursor==='string'&&value.nextCursor.length<=4096))throw invalid();
 const items=value.items.map(item=>{
  if(!object(item)||!exact(item,['id','revision','title','createdAt','updatedAt','savedAt','status','epistemicState','sourceKinds','evidenceCount'])
   ||typeof item.id!=='string'||!DataSourceSchema.shape.caseId.safeParse(item.id).success||!Number.isSafeInteger(item.revision)||Number(item.revision)<1
   ||typeof item.title!=='string'||item.title.length>1000||!instant(item.createdAt)||!instant(item.updatedAt)||!(item.savedAt===null||instant(item.savedAt))
   ||!['open','unresolved','verified'].includes(String(item.status))||!EpistemicStateSchema.safeParse(item.epistemicState).success
   ||!Array.isArray(item.sourceKinds)||item.sourceKinds.length>20||!item.sourceKinds.every(kind=>DataSourceSchema.shape.kind.safeParse(kind).success)
   ||!Number.isSafeInteger(item.evidenceCount)||Number(item.evidenceCount)<0)throw invalid();
  return item as unknown as HistoryEntry;
 });
 if(new Set(items.map(item=>item.id)).size!==items.length)throw invalid();
 return {items,nextCursor:value.nextCursor as string|null};
}
