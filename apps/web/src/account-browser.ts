import { MAX_CASE_BYTES } from "@whyscope/diagnostic-core";
import { AccountError, IDENTITY_SIGNAL } from "./account-client.ts";
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const invalid = () => new AccountError("INVALID_REPORT", "The report could not be exported safely.");
export function announceIdentityChange():void {
  try { localStorage.setItem(IDENTITY_SIGNAL,JSON.stringify({at:Date.now(),nonce:crypto.randomUUID()})); } catch { /* Focus revalidation remains available. */ }
  window.dispatchEvent(new Event(IDENTITY_SIGNAL));
}
export function downloadPrivateReport(value:unknown):void {
  if(!object(value)||JSON.stringify(value).length>MAX_CASE_BYTES)throw invalid();
  const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));
  const anchor=document.createElement('a');anchor.href=url;anchor.download='whyscope-report.json';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
