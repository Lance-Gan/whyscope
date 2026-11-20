import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AccountError, accountRequest, initialHistoryQuery, parseHistory, type AuthPrincipal, type HistoryEntry, type HistoryQuery } from './account-client.ts';
import { downloadPrivateReport } from "./account-browser.ts";
import { LocalDialog } from './LocalDialog.tsx';
import './HistoryPanel.css';
interface Props {principal:AuthPrincipal|null;disabled:boolean;currentId?:string;currentDirty:boolean;onOpen:(id:string)=>void;onDeleted:(id:string)=>void;onClose:()=>void;onIdentityInvalid:()=>void;refreshKey:number}
const sourceKinds=['user-report','import','browser','telemetry','repository','runtime','rule','model','fixture'];
const date=(value:string|null)=>value?new Date(value).toLocaleString('en',{dateStyle:'medium',timeStyle:'short'}):'time not recorded';
export function HistoryPanel({principal,disabled,currentId,currentDirty,onOpen,onDeleted,onClose,onIdentityInvalid,refreshKey}:Props) {
 const [query,setQuery]=useState(initialHistoryQuery);
 const [applied,setApplied]=useState(initialHistoryQuery);
 const [items,setItems]=useState<HistoryEntry[]>([]);
 const [nextCursor,setNextCursor]=useState<string|null>(null);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState('');
 const [deleting,setDeleting]=useState<HistoryEntry|null>(null);
 const serial=useRef(0);
 const owner=principal?.ownerId;
 async function search(next:HistoryQuery,append=false){
  if(!owner)return;
  const run=++serial.current;setLoading(true);setError('');
  try{const result=parseHistory(await accountRequest('/api/history/search',{method:'POST',ownerId:owner,body:next}));
   if(run!==serial.current)return;
   setItems(previous=>append?[...previous,...result.items.filter(item=>!previous.some(old=>old.id===item.id))]:result.items);setNextCursor(result.nextCursor);setApplied(next);
  }catch(cause){if(run!==serial.current)return;setError(cause instanceof AccountError?cause.message:'Saved investigations could not be loaded.');if(cause instanceof AccountError&&['PRINCIPAL_CHANGED','INVALID_SESSION','SESSION_REQUIRED'].includes(cause.code))onIdentityInvalid();}
  finally{if(run===serial.current)setLoading(false);}
 }
 useEffect(()=>{void search(initialHistoryQuery());return()=>{serial.current++;};},[owner,refreshKey]);
 function submit(event:FormEvent){event.preventDefault();void search({...query,cursor:null});}
 async function exportEntry(item:HistoryEntry){
  if(!owner||disabled)return;const run=serial.current;setError('');
  try{const report=await accountRequest(`/api/cases/${encodeURIComponent(item.id)}/report`,{ownerId:owner});if(run===serial.current)downloadPrivateReport(report);}
  catch(cause){if(run!==serial.current)return;setError(cause instanceof AccountError?cause.message:'The report could not be exported.');if(cause instanceof AccountError&&['PRINCIPAL_CHANGED','INVALID_SESSION','SESSION_REQUIRED'].includes(cause.code))onIdentityInvalid();}
 }
 async function remove(){
  if(!deleting||!owner||disabled)return;const item=deleting,run=++serial.current;setLoading(true);setError('');
  try{await accountRequest(`/api/cases/${encodeURIComponent(item.id)}`,{method:'DELETE',ownerId:owner,headers:{'If-Match':`"${item.revision}"`}});if(run!==serial.current)return;setDeleting(null);setItems(previous=>previous.filter(row=>row.id!==item.id));onDeleted(item.id);}
  catch(cause){if(run!==serial.current)return;setDeleting(null);setError(cause instanceof AccountError?cause.message:'Deletion could not be confirmed. Refresh before retrying.');if(cause instanceof AccountError&&['PRINCIPAL_CHANGED','INVALID_SESSION','SESSION_REQUIRED'].includes(cause.code))onIdentityInvalid();}
  finally{if(run===serial.current)setLoading(false);}
 }
 return <main className="history-page" aria-label="Investigation history"><header className="history-heading"><div><span className="eyebrow">{principal?.kind==='account'?'Account history':'Guest history'} · this device</span><h1>Saved investigations</h1><p>Return to the evidence you chose to keep.</p></div><button type="button" onClick={onClose}>Return to workspace</button></header>
 <p className="history-privacy">Saved cases stay on this local server. This is not cloud sync. Guest access depends on this browser’s local session; export important reports before clearing cookies.</p>
 {!principal?<p role="status">Connect to the local service to browse saved investigations. Guest diagnosis remains available.</p>:<>
 <form className="history-search" onSubmit={submit}><label>Search saved investigations<input aria-label="Search saved investigations" type="search" maxLength={200} value={query.query} onChange={event=>setQuery({...query,query:event.target.value})} placeholder="Search titles and metadata" /></label><button type="submit" disabled={loading}>Search history</button>
 <details><summary>Filter history</summary><div className="history-filters"><label>History status<select aria-label="History status" value={query.status??'all'} onChange={event=>setQuery({...query,status:event.target.value==='all'?null:event.target.value as HistoryQuery['status']})}><option value="all">All statuses</option>{['open','unresolved','verified'].map(status=><option key={status}>{status}</option>)}</select></label>
 <label>History provenance<select aria-label="History provenance" value={query.epistemicState??'all'} onChange={event=>setQuery({...query,epistemicState:event.target.value==='all'?null:event.target.value as HistoryQuery['epistemicState']})}><option value="all">All provenance</option>{['observed','derived','hypothesis','simulated'].map(kind=><option key={kind}>{kind}</option>)}</select></label>
 <label>History source<select aria-label="History source" value={query.sourceKind??'all'} onChange={event=>setQuery({...query,sourceKind:event.target.value==='all'?null:event.target.value})}><option value="all">All sources</option>{sourceKinds.map(kind=><option key={kind}>{kind}</option>)}</select></label></div></details></form>
 {error&&<p role="alert" className="error-message">{error} <button type="button" onClick={()=>void search({...applied,cursor:null})}>Refresh history</button></p>}
 {loading&&<p role="status">Loading saved investigations…</p>}
 {!loading&&!error&&items.length===0&&<section className="history-empty"><h2>{query.query||query.status||query.epistemicState||query.sourceKind?'No matching investigations':'Your history starts with an explicit save'}</h2><p>Open a case, then choose Save a copy on this device. Unsaved cases remain in their current tab.</p><button type="button" onClick={onClose}>Open workspace</button></section>}
 <div className="history-results" aria-busy={loading}>{items.map(item=><article key={item.id} className="history-row" aria-label={`Saved investigation ${item.id}`}><div><div className="history-row-meta"><span className={`badge ${item.epistemicState}`}>{item.epistemicState}</span><span>{item.status}</span><span>{item.evidenceCount} records</span></div><h2>{item.title}</h2><p><span>Saved {date(item.savedAt)}</span><span>{item.sourceKinds.join(' · ')}</span></p><small>Case {item.id} · revision {item.revision}</small></div><div className="history-row-actions"><button type="button" onClick={()=>onOpen(item.id)} disabled={disabled||loading}>Open investigation</button><button type="button" onClick={()=>void exportEntry(item)} disabled={disabled||loading}>Export report</button><button type="button" className="danger" onClick={()=>setDeleting(item)} disabled={disabled||loading||(currentId===item.id&&currentDirty)}>Delete investigation</button></div></article>)}</div>
 {nextCursor&&<button type="button" disabled={loading} onClick={()=>void search({...applied,cursor:nextCursor},true)}>Load more investigations</button>}
 </>}
 {deleting&&<LocalDialog title="Delete saved investigation" onClose={()=>{if(!loading)setDeleting(null);}}><p>Delete the saved copy of <strong>{deleting.title}</strong> from this device? Downloaded reports and other copies remain.</p><div className="dialog-actions"><button type="button" disabled={loading} onClick={()=>setDeleting(null)}>Cancel</button><button type="button" className="danger" disabled={disabled||loading} onClick={()=>void remove()}>Delete saved copy</button></div></LocalDialog>}
 </main>;
}
