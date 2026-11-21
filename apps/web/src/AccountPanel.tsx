import { useEffect, useRef, useState } from 'react';
import { AccountError, accountRequest, initialHistoryQuery, parseAuthStatus, parseHistory, type AuthStatus, type HistoryEntry } from './account-client.ts';
import { LocalDialog } from './LocalDialog.tsx';
import './HistoryPanel.css';
interface GoogleIdentity {initialize(options:{client_id:string;nonce:string;auto_select:false;ux_mode:'popup';callback:(response:{credential?:unknown})=>void}):void;renderButton(target:HTMLElement,options:{theme:'outline';size:'large';shape:'rectangular';text:'signin_with';width:number}):void;cancel():void}
declare global {interface Window {google?:{accounts:{id:GoogleIdentity}}}}
let loadingGoogle:Promise<GoogleIdentity>|null=null;
function loadGoogle():Promise<GoogleIdentity>{
 if(window.google?.accounts.id)return Promise.resolve(window.google.accounts.id);
 if(loadingGoogle)return loadingGoogle;
 loadingGoogle=new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;script.defer=true;script.referrerPolicy='strict-origin-when-cross-origin';
  const timer=setTimeout(()=>{script.remove();loadingGoogle=null;reject(new Error('Google Sign-In could not load.'));},8000);
  script.onload=()=>{clearTimeout(timer);if(window.google?.accounts.id)resolve(window.google.accounts.id);else{loadingGoogle=null;reject(new Error('Google Sign-In is unavailable.'));}};
  script.onerror=()=>{clearTimeout(timer);script.remove();loadingGoogle=null;reject(new Error('Google Sign-In could not load.'));};document.head.append(script);
 });return loadingGoogle;
}
interface Props {status:AuthStatus|null;disabled:boolean;onClose:()=>void;onTransition:(action:()=>Promise<void>)=>void;onIdentityChanged:()=>Promise<void>;onIdentityInvalid:()=>void}
export function AccountPanel({status,disabled,onClose,onTransition,onIdentityChanged,onIdentityInvalid}:Props){
 const slot=useRef<HTMLDivElement>(null);
 const epoch=useRef(0);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[prepared,setPrepared]=useState(false);
 const [guestRows,setGuestRows]=useState<HistoryEntry[]|null>(null),[guestCursor,setGuestCursor]=useState<string|null>(null);
 const [selected,setSelected]=useState<string[]>([]),[consent,setConsent]=useState(false);
 const principal=status?.principal,owner=principal?.ownerId;
 useEffect(()=>()=>{epoch.current++;window.google?.accounts.id.cancel();},[]);
 function failure(cause:unknown){setError(cause instanceof AccountError?cause.message:'Google Sign-In could not be completed. Guest access is still available.');if(cause instanceof AccountError&&['PRINCIPAL_CHANGED','SESSION_REQUIRED','INVALID_SESSION'].includes(cause.code))onIdentityInvalid();}
 async function prepare(){
  if(!owner||!status?.google.configured||!status.google.clientId||disabled)return;
  const run=++epoch.current;setBusy(true);setError('');setNotice('');
  try{
   const response=await accountRequest('/api/auth/google/challenge',{method:'POST',ownerId:owner});
   if(!response||typeof response!=='object'||!('nonce' in response)||typeof response.nonce!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(response.nonce))throw new Error('Invalid sign-in challenge');
   const nonce=response.nonce,google=await loadGoogle();if(run!==epoch.current||!slot.current)return;
   google.initialize({client_id:status.google.clientId,nonce,auto_select:false,ux_mode:'popup',callback:result=>{
    if(run!==epoch.current||typeof result.credential!=='string'||result.credential.length>16000)return;
    setBusy(true);
    void accountRequest('/api/auth/google',{method:'POST',ownerId:owner,body:{credential:result.credential,nonce}}).then(parseAuthStatus).then(async()=>{
     if(run!==epoch.current)return;setPrepared(false);await onIdentityChanged();
    }).catch(cause=>{if(run===epoch.current)failure(cause);}).finally(()=>{if(run===epoch.current)setBusy(false);});
   }});
   slot.current.replaceChildren();google.renderButton(slot.current,{theme:'outline',size:'large',shape:'rectangular',text:'signin_with',width:Math.min(320,slot.current.clientWidth||280)});setPrepared(true);
  }catch(cause){if(run===epoch.current)failure(cause);}finally{if(run===epoch.current)setBusy(false);}
 }
 async function logout(){
  if(!owner||disabled)return;const run=++epoch.current;setBusy(true);setError('');
  try{await accountRequest('/api/auth/logout',{method:'POST',ownerId:owner});if(run!==epoch.current)return;await onIdentityChanged();}
  catch(cause){if(run===epoch.current)failure(cause);}finally{if(run===epoch.current)setBusy(false);}
 }
 async function reviewGuest(append=false){
  if(!owner||disabled)return;const run=++epoch.current;setBusy(true);setError('');setNotice('');
  try{const result=parseHistory(await accountRequest('/api/history/guest/search',{method:'POST',ownerId:owner,body:{...initialHistoryQuery(),limit:20,cursor:append?guestCursor:null}}));if(run!==epoch.current)return;setGuestRows(rows=>append?[...(rows??[]),...result.items]:result.items);setGuestCursor(result.nextCursor);}
  catch(cause){if(run===epoch.current)failure(cause);}finally{if(run===epoch.current)setBusy(false);}
 }
 async function copySelected(){
  if(!owner||!consent||!selected.length||disabled)return;const run=++epoch.current;setBusy(true);setError('');setNotice('');
  const cases=(guestRows??[]).filter(row=>selected.includes(row.id)).map(({id,revision})=>({id,revision}));
  try{const result=await accountRequest('/api/history/migrate',{method:'POST',ownerId:owner,body:{permission:'copy-guest-history',cases}});
   if(run!==epoch.current)return;
   if(!result||typeof result!=='object'||!('copied'in result)||!Array.isArray(result.copied)||!('failed'in result)||!Array.isArray(result.failed)||result.copied.length+result.failed.length!==cases.length)throw new Error('Invalid copy result');
   setNotice(`${result.copied.length} copied; ${result.failed.length} not copied. Guest originals are unchanged. Refresh guest history before retrying failed copies.`);setSelected([]);setConsent(false);
  }catch(cause){if(run===epoch.current)failure(cause);}finally{if(run===epoch.current)setBusy(false);}
 }
 return <LocalDialog title="Account and local history" onClose={()=>{if(!busy)onClose();}} className="account-dialog">
 <div className="account-state"><span className={`badge ${principal?.kind==='account'?'derived':''}`}>{principal?.kind==='account'?'Google account':'Guest'}</span><span>This device only</span></div>
 {principal?.kind==='account'?<><p className="account-identity">{principal.displayName||'Signed-in Google account'}</p><p>Saved investigations belong to this account on this local server. Signing out hides its history and clears its working content from this tab.</p><button type="button" disabled={disabled||busy} onClick={()=>onTransition(logout)}>Sign out of WhyScope</button></>:<><h3>Full access, no account required</h3><p>Guest investigations work without registration. An optional Google account keeps its own saved history on this device.</p><button type="button" disabled={disabled||busy||!owner||!status?.google.configured} onClick={()=>onTransition(prepare)}>Continue with Google</button>
 {!status?.google.configured&&<p className="account-note">Google Sign-In is not configured for this local workspace.</p>}
 <div ref={slot} className="google-signin-slot" aria-label="Google Sign-In" hidden={!prepared}/>
 {prepared&&<p className="account-note">Use the official Google button above. If its challenge expires, close this panel and start again. No diagnostic content is sent to Google.</p>}
 </>}
 <p className="account-note">This is local storage, not cloud synchronization. Guest access can be lost when this browser’s session expires or its cookies are cleared. Export important reports while access is available.</p>
 {error&&<p role="alert" className="error-message">{error}</p>}{notice&&<p role="status">{notice}</p>}{busy&&<p role="status">Working with the local service…</p>}
 {principal?.kind==='account'&&status?.guestAvailable&&<section aria-label="Copy guest history"><h3>Bring selected guest investigations</h3><p>Review and copy only the cases you choose. Original guest records stay unchanged.</p><button type="button" disabled={disabled||busy} onClick={()=>void reviewGuest()}>Review guest investigations</button>
 {guestRows&&<>{guestRows.length===0?<p>No saved guest investigations were found for this browser.</p>:<ul className="guest-copy-list">{guestRows.map(row=><li key={row.id}><label><input type="checkbox" aria-label={`Copy guest investigation ${row.id}`} checked={selected.includes(row.id)} disabled={disabled||busy||(!selected.includes(row.id)&&selected.length>=20)} onChange={event=>setSelected(previous=>event.target.checked?[...previous,row.id]:previous.filter(id=>id!==row.id))}/><span>{row.title}<small>{row.epistemicState} · {row.evidenceCount} records · revision {row.revision}</small></span></label></li>)}</ul>}
 {guestCursor&&<button type="button" disabled={busy} onClick={()=>void reviewGuest(true)}>More guest investigations</button>}
 <label className="consent"><input type="checkbox" checked={consent} disabled={disabled||busy} onChange={event=>setConsent(event.target.checked)}/>Keep my guest originals and copy the selected investigations to this account.</label><button type="button" disabled={disabled||busy||!consent||!selected.length} onClick={()=>void copySelected()}>Copy selected guest investigations</button></>}
 </section>}
 </LocalDialog>;
}
