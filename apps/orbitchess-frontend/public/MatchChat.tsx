import {TitledName} from './TitleBadge';
import React,{useEffect,useRef,useState} from 'react';
import {command,type Color,type MatchChat as ChatState} from './publicClient';

const reportReasons=[['harassment','Harassment or threats'],['hate','Hateful language'],['sexual-content','Sexual content'],['spam','Spam or scams'],['other','Other misconduct']] as const;
export function MatchChat({gameId,chat,color,opponent,opponentTitle,token,online,finished,sendCommand=command,onSafety,video=false}:{gameId:string;chat:ChatState;color:Color;opponent:string;opponentTitle?:string|null;token:string;online:boolean;finished:boolean;sendCommand?:typeof command;onSafety?:()=>void;video?:boolean}){
 const [draft,setDraft]=useState(''),[pending,setPending]=useState(false),[error,setError]=useState(''),[feedback,setFeedback]=useState(''),[reason,setReason]=useState(''),[reportOpen,setReportOpen]=useState(false),[local,setLocal]=useState<ChatState|null>(null);
 const retry=useRef<{text:string;id:string}|null>(null),list=useRef<HTMLDivElement>(null),busy=useRef(false);
 const shown=local&&local.version>chat.version?local:chat;
 const latest=shown.messages.at(-1);
 useEffect(()=>{const el=list.current;if(el)el.scrollTop=el.scrollHeight;},[latest?.id,latest?.by,shown.muted,shown.blocked]);
 async function act(body:object,onSuccess?:()=>void){
  if(busy.current||!online||!token)return;
  busy.current=true;setPending(true);setError('');setFeedback('');
  try{
    if(video&&['report','block'].includes((body as {action:string}).action))onSafety?.();
    const next=await sendCommand('chat',token,{gameId,...body});
    if(next.state!=='game'||next.game.id!==gameId||!next.game.chat)throw new Error('This match has changed.');
    setLocal(next.game.chat);onSuccess?.();
  }catch(e){setError(e instanceof Error?e.message:'Chat unavailable. Try again.');}
  finally{busy.current=false;setPending(false);}
 }
 function send(e:React.FormEvent){
  e.preventDefault();if(!shown.canSend||finished||!draft.trim()||pending)return;
  const text=draft.trim();
  if(retry.current?.text!==text)retry.current={text,id:crypto.randomUUID()};
  void act({action:'send',text,messageId:retry.current.id},()=>{setDraft(old=>old.trim()===text?'':old);retry.current=null;});
 }
 return <section className="match-chat" aria-label="Match chat">
  <div className="match-chat-header"><div><h2>Match chat</h2><small>Only you and <TitledName title={opponentTitle}>{opponent}</TitledName></small></div><span className="match-chat-badge">Verified</span></div>
  <p className="match-chat-note">Keep it respectful. Don't share personal details. Chat is temporary; reports save recent opponent messages for review.</p>
  <div ref={list} className="match-chat-messages" role="log" aria-label="Chat messages" aria-live="polite">
   {shown.messages.length?shown.messages.map(m=><div key={m.by+':'+m.id} className={'match-chat-message '+(m.by===color?'mine':'theirs')}><small>{m.by===color?'You':<TitledName title={opponentTitle}>{opponent}</TitledName>}</small><p>{m.text}</p></div>):<p className="match-chat-empty">{shown.blocked?'Opponent blocked.':shown.muted?'Opponent muted.':'No messages yet.'}</p>}
  </div>
  {shown.unavailable?<p className="match-chat-note">Chat is temporarily unavailable.</p>:shown.suspended?<p className="match-chat-note">Your chat access is suspended. You can still play chess.</p>:finished?<p className="match-chat-note">Match finished. You can still report or block before leaving.</p>:!shown.canSend?<p className="match-chat-note">Messaging is unavailable right now.</p>:<form className="match-chat-compose" onSubmit={send}><label htmlFor="match-chat-input" className="match-chat-label">Message (up to 200 characters)</label><div><input id="match-chat-input" value={draft} onChange={e=>setDraft(e.target.value)} maxLength={200} placeholder="Say something…" autoComplete="off" disabled={!online}/><button type="submit" className="orbit-cta orbit-cta--primary" disabled={!online||pending||!draft.trim()}>Send</button></div></form>}
  <div className="match-chat-tools">
   <button type="button" className="orbit-cta" disabled={!online||pending||shown.blocked||shown.unavailable} onClick={()=>void act({action:'mute',muted:!shown.muted})}>{shown.muted?'Unmute':'Mute'}</button>
   <button type="button" className="orbit-cta" disabled={!online||pending||shown.blocked||shown.unavailable} onClick={()=>{if(window.confirm('Block '+opponent+'? Chat will stop and you will not be matched again. Your '+(video?'video match ends.':'current game continues.')+' Unblock from your dashboard.'))void act({action:'block'},()=>setFeedback('Player blocked.'));}}>{shown.blocked?'Blocked':'Block'}</button>
   <button type="button" className="orbit-cta" disabled={!online||pending||shown.reported||shown.unavailable} onClick={()=>setReportOpen(v=>!v)}>{shown.reported?'Reported':'Report'}</button>
  </div>
  {reportOpen&&!shown.reported&&<form className="match-chat-report" onSubmit={e=>{e.preventDefault();if(reason)void act({action:'report',reason},()=>{setReportOpen(false);setFeedback('Report received for review.');});}}>
    <label htmlFor="match-chat-reason">Reason for report</label><select id="match-chat-reason" value={reason} required onChange={e=>setReason(e.target.value)}><option value="">Select a reason</option>{reportReasons.map(([v,label])=><option key={v} value={v}>{label}</option>)}</select><small>Recent opponent messages (up to 20) and the match ID will be saved for review for 30 days. {video?'Reporting ends this video match. No recording is saved.':'Reporting does not change the game result.'}</small><div><button type="submit" className="orbit-cta orbit-cta--primary" disabled={!reason||pending||!online}>Submit report</button><button type="button" className="orbit-cta" onClick={()=>setReportOpen(false)}>Cancel</button></div>
  </form>}
  {error&&<p role="alert" className="match-chat-feedback">{error}</p>}{feedback&&<p role="status" className="match-chat-feedback">{feedback}</p>}
 </section>;
}
