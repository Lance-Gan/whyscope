import { useLayoutEffect, useRef, type ReactNode } from 'react';
export function LocalDialog({title,onClose,children,className=''}:{title:string;onClose:()=>void;children:ReactNode;className?:string}) {
 const ref=useRef<HTMLDialogElement>(null);
 useLayoutEffect(()=>{const dialog=ref.current;const opener=document.activeElement;if(dialog&&!dialog.open)dialog.showModal();return()=>{if(dialog?.open)dialog.close();if(opener instanceof HTMLElement&&opener.isConnected)opener.focus({preventScroll:true});};},[]);
 return <dialog ref={ref} className={`local-dialog ${className}`} aria-label={title} onCancel={event=>{event.preventDefault();onClose();}} onKeyDown={event=>{
  if(event.key!=="Tab")return;
  const controls=[...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]')].filter(control=>control.getClientRects().length>0&&!control.closest('[hidden], [inert]'));
  const first=controls[0],last=controls.at(-1);
  if(first&&last&&((event.shiftKey&&document.activeElement===first)||(!event.shiftKey&&document.activeElement===last))){event.preventDefault();(event.shiftKey?last:first).focus();}
 }}>
  <header><h2>{title}</h2><button type="button" aria-label={`Close ${title}`} onClick={onClose}>Close</button></header>{children}
 </dialog>;
}
