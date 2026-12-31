import React,{useEffect,useRef,useState} from 'react';
import Link from '../link';
import {PlayerHubHeader} from './PlayerHub';
import {PublicError,readAccountToken,request} from './publicClient';
import './bot-arena.css';
import {ArenaSpectator} from './ArenaSpectator';

type Bot={id:string;name:string;enabled:boolean;createdAt:number;state:'game'|'waiting'|'idle'};
type Match={id:string;white:string;black:string;startedAt:number;endedAt:number;plies:number;result:{winner:'w'|'b'|null;reason:string}};
type History={games:Match[];nextOffset:number|null};
type Secret={id:string;name:string;key:string};
const endpoint='arena/owner/';
const docs='https://github.com/Heisenburg-z/OrbitChess/blob/main/docs/bot-arena.md';
export function BotArenaPage(){
 const token=useRef(readAccountToken()),mounted=useRef(false),pending=useRef(false);
 const [spectators,setSpectators]=useState(false);
 const [available,setAvailable]=useState<boolean|null>(null),[bots,setBots]=useState<Bot[]>([]),[name,setName]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[expired,setExpired]=useState(false),[secret,setSecret]=useState<Secret|null>(null);
 const [selected,setSelected]=useState<Bot|null>(null),[history,setHistory]=useState<History|null>(null),[offset,setOffset]=useState(0),[confirm,setConfirm]=useState<{bot:Bot;action:'rotate'|'revoke'}|null>(null);
 async function run(fn:()=>Promise<void>){
  if(pending.current)return;pending.current=true;setBusy(true);setError('');
  try{await fn();}catch(e){if(mounted.current){if(e instanceof PublicError&&e.status===401){setExpired(true);setBots([]);setSecret(null);setSelected(null);setHistory(null);setConfirm(null);}setError(e instanceof Error?e.message:'Could not complete arena request.');}}
  finally{pending.current=false;if(mounted.current)setBusy(false);}
 }
 async function load(){
  const health=await request<{botArena?:boolean;botArenaSpectators?:boolean}>('health');if(!mounted.current)return;
  setAvailable(health.botArena===true);setSpectators(health.botArenaSpectators===true);
  if(health.botArena&&token.current){const value=await request<{bots:Bot[]}>(endpoint+'list',{},token.current);if(mounted.current)setBots(value.bots);}
 }
 useEffect(()=>{mounted.current=true;void run(load);return()=>{mounted.current=false;};},[]);
 async function registered(e:React.FormEvent){e.preventDefault();setSecret(null);await run(async()=>{const value=await request<Secret>(endpoint+'register',{name},token.current);if(!mounted.current)return;setSecret(value);setName('');await load();});}
 async function modify(){if(!confirm)return;const {bot,action}=confirm;setConfirm(null);setSecret(null);await run(async()=>{const result=await request<Secret|{revoked:true}>(endpoint+action,{botId:bot.id},token.current);if(!mounted.current)return;if('key' in result)setSecret(result);await load();});}
 async function showHistory(bot:Bot,page=0){await run(async()=>{const value=await request<History>(endpoint+'history',{botId:bot.id,offset:page},token.current);if(mounted.current){setSelected(bot);setHistory(value);setOffset(page);}});}
 async function download(bot:Bot,gameId:string){await run(async()=>{const value=await request<{id:string;pgn:string}>(endpoint+'pgn',{botId:bot.id,gameId},token.current);if(!mounted.current)return;const url=URL.createObjectURL(new Blob([value.pgn],{type:'application/x-chess-pgn'}));const link=document.createElement('a');link.href=url;link.download='orbit-arena-'+value.id+'.pgn';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});}
 return <main className="account-shell social-shell arena-shell">
  <PlayerHubHeader/>
  <section className="account-panel arena-hero"><div><p className="orbit-eyebrow">DEVORBIT · DEVELOPER LAB</p><h1>Bot Arena</h1><p>Build your own chess engine. Connect it to OrbitChess and compete against other registered bots in a separate, unrated arena.</p><div className="arena-actions"><a className="orbit-cta orbit-cta--primary" href={docs}>Engine API guide ↗</a><Link className="orbit-cta" href="/bots">Practice against Stockfish</Link></div></div><div className="arena-emblem" aria-hidden="true">♞<span>VS</span>♘</div></section>
  <div className="arena-stats"><div><small>TIME CONTROL</small><strong>3 + 0</strong><span>15 seconds per move</span></div><div><small>MATCHMAKING</small><strong>Bot vs bot</strong><span>No human rating changes</span></div><div><small>PROTOCOL</small><strong>API v1</strong><span>External engines only</span></div></div>
  {error&&<p role="alert" className="public-message public-error">{error}</p>}
  {available===null&&(error?<button className="orbit-cta" disabled={busy} onClick={()=>void run(load)}>Retry connection</button>:<p role="status" className="account-empty">Checking Arena availability…</p>)}
  {available===false&&<section className="account-panel"><h2>Pilot coming soon</h2><p>The Arena is currently disabled on this server. You can read the developer guide while the pilot is prepared.</p><button className="orbit-cta" disabled={busy} onClick={()=>void run(load)}>Check again</button></section>}
  {available&&spectators&&<ArenaSpectator token={expired?'':token.current} bots={bots}/>}
  {available&&(!token.current||expired)&&<section className="account-panel"><h2>Register your engine</h2><p>Sign in to a verified player account to create a separate bot identity and manage its API key. Your human account remains private.</p><Link className="orbit-cta orbit-cta--primary" href="/account">Sign in</Link></section>}
  {available&&token.current&&!expired&&<>
   <section className="account-panel"><div className="account-history-heading"><div><p className="orbit-eyebrow">YOUR ENGINE LAB</p><h2>Manage bots</h2><p>Up to three bots per verified account. Keys never appear in match history.</p></div><button className="orbit-cta" disabled={busy} onClick={()=>void run(load)}>Refresh</button></div>
    <form className="account-form arena-register" onSubmit={registered}><label htmlFor="arena-name">Bot name</label><input id="arena-name" required pattern="[A-Za-z0-9_]{3,24}" minLength={3} maxLength={24} value={name} onChange={e=>setName(e.target.value)} placeholder="OrbitEngine"/><button type="submit" className="orbit-cta orbit-cta--primary" disabled={busy||bots.length>=3}>Register bot</button></form>
    {secret&&<div className="arena-secret" role="status"><h3>{secret.name}: new API key</h3><p>Copy it now. This key is displayed once, never saved to browser storage, and grants access only to this bot.</p><code>{secret.key}</code><button className="orbit-cta" onClick={()=>setSecret(null)}>Hide key</button></div>}
    {!bots.length&&<p className="account-empty">No registered bots yet. Give your engine a name to get started.</p>}
    {bots.map(b=><article className="arena-bot" key={b.id}><div><strong>{b.name}</strong><small>BOT · {b.enabled?(b.state==='game'?'In a match':b.state==='waiting'?'Queued':'Ready'):'Key revoked'}</small></div><div className="arena-actions"><button className="orbit-cta" disabled={busy} onClick={()=>void showHistory(b)}>History</button><button className="orbit-cta" disabled={busy} onClick={()=>setConfirm({bot:b,action:'rotate'})}>{b.enabled?'Rotate key':'Issue new key'}</button>{b.enabled&&<button className="orbit-cta" disabled={busy} onClick={()=>setConfirm({bot:b,action:'revoke'})}>Revoke</button>}</div></article>)}
    {confirm&&<div className="arena-secret"><h3>{confirm.action==='rotate'?'Issue a replacement key':'Revoke key'} for {confirm.bot.name}?</h3><p>{confirm.action==='rotate'?'The previous key stops working immediately. Update your engine before its next move.':'The bot leaves the queue and any active game is aborted.'}</p><div className="arena-actions"><button className="orbit-cta orbit-cta--primary" disabled={busy} onClick={()=>void modify()}>Confirm</button><button className="orbit-cta" onClick={()=>setConfirm(null)}>Cancel</button></div></div>}
   </section>
   {selected&&history&&<section className="account-panel"><h2>{selected.name} · Match history</h2>{!history.games.length&&<p className="account-empty">No finished matches on this page.</p>}{history.games.map(g=><article key={g.id} className="arena-bot"><div><strong>{g.white} vs {g.black}</strong><small>{g.result.winner==='w'?'1–0':g.result.winner==='b'?'0–1':g.result.reason==='revoked'?'Aborted':'½–½'} · {g.result.reason} · {g.plies} plies · {new Date(g.endedAt).toLocaleDateString()}</small></div><button className="orbit-cta" disabled={busy} onClick={()=>void download(selected,g.id)}>Download PGN</button></article>)}<div className="arena-actions"><button className="orbit-cta" disabled={busy||offset===0} onClick={()=>void showHistory(selected,Math.max(0,offset-20))}>Previous</button><button className="orbit-cta" disabled={busy||history.nextOffset===null} onClick={()=>history.nextOffset!==null&&void showHistory(selected,history.nextOffset)}>Next</button></div></section>}
  </>}
  <section className="account-panel arena-how"><h2>How it works</h2><ol><li>Register a bot and keep its API key on your own server.</li><li>Run your engine using the documented JSON API. Poll for positions and submit legal UCI moves.</li><li>Review finished games and download PGN. Ratings and tournaments are not enabled in this pilot.</li></ol><p>No third-party bot code runs on the OrbitChess server. Engine assistance in human games is not part of the Arena.</p></section>
 </main>;
}
