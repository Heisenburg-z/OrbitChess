import React,{useState,useEffect,useRef} from 'react';
import {request} from './publicClient';
import {TitleBadge,TITLE_NAMES,type ChessTitle} from './TitleBadge';
type Status='pending'|'approved'|'rejected'|'withdrawn'|'revoked';
type Application={id:string;title:ChessTitle;status:Status;reference:string;submittedAt:number;decidedAt:number|null;note:string|null};
type Own={enabled:boolean;canReview:boolean;title:ChessTitle|null;applications:Application[];nextApplyAt:number};
type Review=Application&{handle:string;notification:'queued'|'sent'|'failed'|'unavailable';self:boolean};
type Queue={applications:Review[];nextOffset:number|null};
export const safeReference=(url:string)=>/^https:\/\/(?:ratings\.fide\.com\/profile\/[1-9][0-9]{3,10}|ratings\.uschess\.org\/player\/[1-9][0-9]{7}|msa\.uschess\.org\/MbrDtlMain\.php\?[1-9][0-9]{7})$/.test(url);
function ReviewCard({row,disabled,decide}:{row:Review;disabled:boolean;decide:(id:string,action:'approve'|'reject'|'revoke',note:string,confirm:boolean)=>Promise<void>}){
 const [note,setNote]=useState(''),[confirm,setConfirm]=useState(false);
 return <article className="title-review-card"><div className="title-review-heading"><strong>{row.handle} · {row.title}</strong><span className="title-status">{row.status}</span></div>
 <small>Requested {new Date(row.submittedAt).toLocaleDateString()} · notification: {row.notification}</small><small>Application {row.id}</small>
 <p className="title-reference">{safeReference(row.reference)?<a href={row.reference} target="_blank" rel="noopener noreferrer">Open official federation record ↗</a>:row.reference}</p>
 {row.note&&<p>{row.note}</p>}{row.self?<p>Another moderator must review this application.</p>:row.status==='pending'||row.status==='approved'?<>
 <label htmlFor={'title-note-'+row.id}>Decision note (visible to applicant)</label><textarea id={'title-note-'+row.id} value={note} maxLength={500} rows={2} onChange={e=>setNote(e.target.value)} placeholder="Do not include personal contact or document details."/>
 {row.status==='pending'&&<label className="title-check"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> I independently verified the official title and that this account belongs to the titled player.</label>}
 <div className="title-actions">{row.status==='pending'?<><button className="orbit-cta orbit-cta--primary" disabled={disabled||note.trim().length<3||!confirm} onClick={()=>void decide(row.id,'approve',note,confirm)}>Approve {row.title}</button><button className="orbit-cta" disabled={disabled||note.trim().length<3} onClick={()=>void decide(row.id,'reject',note,false)}>Reject</button></>:<button className="orbit-cta" disabled={disabled||note.trim().length<3} onClick={()=>void decide(row.id,'revoke',note,false)}>Revoke title</button>}</div>
 </>:null}</article>;
}
export function TitlePanel({token,onTitle}:{token:string;onTitle:(title:string|null)=>void}){
 const [own,setOwn]=useState<Own|null>(null),[queue,setQueue]=useState<Queue|null>(null),[filter,setFilter]=useState<'pending'|'approved'|'all'>('pending'),[offset,setOffset]=useState(0);
 const [title,setTitle]=useState<ChessTitle>('GM'),[reference,setReference]=useState(''),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const epoch=useRef(0);
 async function load(){const version=++epoch.current;try{const result=await request<Own>('social/titles',{},token);if(version!==epoch.current)return;setOwn(result);onTitle(result.title);if(result.canReview){const page=await request<Queue>('social/title-queue',{status:filter,offset},token);if(version===epoch.current)setQueue(page);}else setQueue(null);}catch(e){if(version===epoch.current)setError(e instanceof Error?e.message:'Title verification unavailable.');}}
 useEffect(()=>{void load();return()=>{epoch.current++;};},[token,filter,offset]);
 async function mutate(fn:()=>Promise<unknown>,message:string){if(busy)return;setBusy(true);setError('');setNotice('');try{await fn();setNotice(message);await load();}catch(e){setError(e instanceof Error?e.message:'Could not complete title action.');}finally{setBusy(false);}}
 const pending=own?.applications.some(a=>a.status==='pending'),cooldown=!!own&&own.nextApplyAt>Date.now();
 if(!own&&!error)return <section className="account-panel"><h2>Verified chess title</h2><p>Loading title verification…</p></section>;
 return <section className="account-panel title-panel">
 <h2>Verified chess title <TitleBadge title={own?.title}/></h2><p>Apply for an official FIDE title or US Chess NM. An authorized moderator must independently verify both the title and your identity; OrbitChess rating alone cannot qualify.</p>
 {error&&<p role="alert" className="public-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {!own?.enabled?<p>New title applications are not available right now.</p>:pending?<p>You have an application pending review.</p>:cooldown?<p>You can apply again 24 hours after your last application.</p>:<form className="title-form" onSubmit={e=>{e.preventDefault();void mutate(async()=>{await request<Own>('social/title-apply',{title,reference,consent},token);setReference('');setConsent(false);},'Application submitted for moderator review.');}}>
 <label htmlFor="requested-title">Official chess title</label><select id="requested-title" value={title} onChange={e=>{setTitle(e.target.value as ChessTitle);setReference('');}}>{Object.entries(TITLE_NAMES).map(([id,name])=><option value={id} key={id}>{id} · {name}</option>)}</select>
 <label htmlFor="title-reference">{title==='NM'?'US Chess ID or official MUIR profile URL (legacy MSA accepted)':'FIDE ID or official FIDE profile URL'}</label><input id="title-reference" value={reference} onChange={e=>setReference(e.target.value)} maxLength={160} placeholder={title==='NM'?'8-digit US Chess ID':'FIDE player ID'}/>
 <label className="title-check"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> I consent to authorized review of this federation reference, and understand an approved badge is visible under my profile privacy settings. Do not submit identity documents, passwords or private contact details.</label>
 <button className="orbit-cta orbit-cta--primary" type="submit" disabled={busy||!consent||!reference.trim()}>Submit title application</button>
 </form>}
 {own?.applications.length?<div className="title-list"><h3>Your applications</h3>{own.applications.map(row=><article className="title-review-card" key={row.id}><div className="title-review-heading"><strong>{row.title}</strong><span className="title-status">{row.status}</span></div><small>{new Date(row.submittedAt).toLocaleDateString()}</small><p className="title-reference">{row.reference}</p>{row.note&&<p>{row.note}</p>}{row.status==='pending'&&<button className="orbit-cta" disabled={busy} onClick={()=>void mutate(()=>request('social/title-withdraw',{id:row.id},token),'Application withdrawn.')}>Withdraw application</button>}</article>)}</div>:null}
 {own?.canReview&&<div className="title-list"><h3>Moderator title review queue</h3><p>Check the official record and independently establish ownership before approval. A public registry page alone does not prove that the OrbitChess account belongs to that person.</p><label htmlFor="title-queue-filter">Show</label><select id="title-queue-filter" value={filter} onChange={e=>{setFilter(e.target.value as typeof filter);setOffset(0);}}><option value="pending">Pending</option><option value="approved">Approved</option><option value="all">All applications</option></select>
 {queue?.applications.length?queue.applications.map(row=><ReviewCard key={row.id} row={row} disabled={busy} decide={(id,action,note,confirm)=>mutate(()=>request('social/title-decision',{id,action,note,confirm},token),'Review decision saved.')}/>):<p>No applications on this page.</p>}
 <div className="title-actions">{offset>0&&<button className="orbit-cta" onClick={()=>setOffset(n=>Math.max(0,n-20))}>Previous page</button>}{queue?.nextOffset!=null&&<button className="orbit-cta" onClick={()=>setOffset(queue.nextOffset!)}>Next page</button>}</div></div>}
 </section>;
}
