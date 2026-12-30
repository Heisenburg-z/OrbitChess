import React,{useEffect,useRef,useState} from 'react';
import Link from '../link';
import {accountCapability,accountRegister,accountLogin,accountProfile,accountHistory,accountLogout,readAccountToken,saveAccountToken,PublicError,timeFormats,formatName,type PlayerProfile,type SavedGame,type TimeFormat} from './publicClient';

const categoryNames={bullet:'Bullet',blitz:'Blitz',rapid:'Rapid',classical:'Classical'} as const;
function gameOutcome(g:SavedGame){return (g.status==='aborted'||['not-ready','time-limit','move-limit'].includes(g.reason)||g.reason==='disconnected'&&g.winner===null)?'Aborted':g.winner===null?'Draw':g.winner===g.color?'Won':'Lost';}
export function AccountPage(){
 const [profile,setProfile]=useState<PlayerProfile|null>(null),[games,setGames]=useState<SavedGame[]>([]),[nextOffset,setNextOffset]=useState<number|null>(null);
 const [available,setAvailable]=useState<boolean|null>(null),[registering,setRegistering]=useState(false),[handle,setHandle]=useState(''),[password,setPassword]=useState('');
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[format,setFormat]=useState<TimeFormat>('rapid');
 const token=useRef(readAccountToken()),mounted=useRef(true);
 function report(e:unknown){setError(e instanceof Error?e.message:'The account service is unavailable. Try again.');if(e instanceof PublicError&&e.status===401){token.current='';saveAccountToken('');setProfile(null);setGames([]);setNextOffset(null);}}
 async function load(key:string){const [p,h]=await Promise.all([accountProfile(key),accountHistory(key)]);if(!mounted.current)return;setProfile(p);setGames(h.games);setNextOffset(h.nextOffset);}
 async function startup(){
   setBusy(true);setError('');
   try{const ok=await accountCapability();if(!mounted.current)return;setAvailable(ok);if(ok&&token.current)await load(token.current);}
   catch(e){if(mounted.current)report(e);}finally{if(mounted.current)setBusy(false);}
 }
 useEffect(()=>{mounted.current=true;void startup();return()=>{mounted.current=false;};},[]);
 async function submit(e:React.FormEvent){
   e.preventDefault();if(busy)return;setBusy(true);setError('');
   try{const result=await (registering?accountRegister(handle,password):accountLogin(handle,password));if(!mounted.current)return;token.current=result.token;saveAccountToken(result.token);setPassword('');setProfile(result.profile);
     const h=await accountHistory(result.token);if(mounted.current){setGames(h.games);setNextOffset(h.nextOffset);}
   }catch(e){if(mounted.current)report(e);}finally{if(mounted.current)setBusy(false);}
 }
 async function signOut(){
   if(!token.current||busy)return;setBusy(true);setError('');
   try{await accountLogout(token.current);token.current='';saveAccountToken('');setProfile(null);setGames([]);setNextOffset(null);}
   catch(e){report(e);}finally{setBusy(false);}
 }
 async function next(){
   if(!token.current||nextOffset===null||busy)return;setBusy(true);setError('');
   try{const h=await accountHistory(token.current,nextOffset);setGames(old=>[...old,...h.games.filter(g=>!old.some(x=>x.id===g.id))]);setNextOffset(h.nextOffset);}
   catch(e){report(e);}finally{setBusy(false);}
 }
 return <main className="account-shell">
   <header className="account-header"><Link className="public-brand" href="/"><img src="/orbitchess-icon.svg" alt=""/>OrbitChess</Link><Link className="orbit-cta" href="/">Guest chess</Link>{profile&&<button className="orbit-cta" disabled={busy} onClick={signOut}>Sign out</button>}</header>
   {error&&<p className="public-message public-error" role="alert">{error}</p>}
   {available===null?<section className="public-wait"><div className="public-spinner"/><h1>Loading player accounts…</h1></section>:!available?<section className="public-wait"><h1>Player accounts are coming online</h1><p>Guest chess is still available. Try again once the account service has been upgraded.</p><button className="orbit-cta" onClick={()=>void startup()} disabled={busy}>Retry</button></section>:!profile?<section className="account-auth">
     <div><p className="orbit-eyebrow">YOUR CHESS JOURNEY</p><h1>{registering?'Create your player account':'Welcome back'}</h1><p>Save games, build ratings in four time categories, and review past matches.</p></div>
     <form className="account-form" onSubmit={submit}><label htmlFor="account-handle">Username</label><input id="account-handle" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={24} required value={handle} onChange={e=>setHandle(e.target.value)}/>
     <label htmlFor="account-password">Password</label><input id="account-password" type="password" autoComplete={registering?'new-password':'current-password'} minLength={registering?12:1} maxLength={256} required value={password} onChange={e=>setPassword(e.target.value)}/>
     {registering&&<p className="account-hint">Choose a username of 3–24 letters, numbers or underscores and a password of at least 12 characters. Use a pseudonym. Email recovery is not available in this beta; keep your password safe.</p>}
     <button className="orbit-cta orbit-cta--primary" disabled={busy} type="submit">{busy?'Please wait…':registering?'Create account':'Sign in'}</button></form>
     <button className="account-switch" onClick={()=>{setRegistering(v=>!v);setError('');setPassword('');}} disabled={busy}>{registering?'Already have an account? Sign in':'New player? Create an account'}</button>
     <Link className="orbit-cta" href="/">Continue as guest</Link>
   </section>:<>
    <section className="account-intro"><div><p className="orbit-eyebrow">PLAYER DASHBOARD · BETA</p><h1>{profile.handle}</h1><p>Your ratings and saved games. Ratings are provisional; public leaderboard and chat are not enabled yet.</p></div><span className="account-avatar">{profile.handle.slice(0,2).toUpperCase()}</span></section>
    <div className="rating-grid">{profile.ratings.map(r=><article key={r.category}><span>{categoryNames[r.category]}</span><strong>{r.elo}</strong><small>{r.played} rated · {r.wins} W / {r.draws} D / {r.losses} L</small></article>)}</div>
    <div className="account-panels"><section className="account-panel"><h2>Ranked play</h2><p>Match with registered players in a separate queue. Blitz 3+0 and 3+2 share a rating category. No video or audio.</p>
     <div className="public-formats" role="group" aria-label="Ranked time format">{(Object.entries(timeFormats) as [TimeFormat,(typeof timeFormats)[TimeFormat]][]).map(([id,f])=><button key={id} aria-pressed={id===format} onClick={()=>setFormat(id)}><strong>{f.label}</strong><span>{f.time}</span></button>)}</div>
     <Link className="orbit-cta orbit-cta--primary" href={'/play?mode=ranked&format='+format}>Play ranked</Link></section>
    <section className="account-panel"><span className="orbit-eyebrow">PLANNED</span><h2>Social chess</h2><p>Camera, microphone and chat with other signed-in players. Public access will follow a controlled media and safety pilot.</p><button className="orbit-cta" disabled>Coming later</button></section></div>
    <section className="account-panel account-history"><div className="account-history-heading"><div><h2>Game history</h2><p>Review a saved match and analyze it with Stockfish anytime.</p></div><button className="orbit-cta" disabled={busy} onClick={()=>{setBusy(true);void load(token.current).catch(report).finally(()=>setBusy(false));}}>Refresh</button></div>
     {games.length?<div className="account-game-list">{games.map(g=><Link className="account-game" href={'/review?id='+encodeURIComponent(g.id)} key={g.id}><span><strong>{g.opponent}</strong><small>{formatName(g.format)} · {g.plies} plies · {new Date(g.endedAt).toLocaleDateString()}</small></span><span><strong className={gameOutcome(g)==='Won'?'win':gameOutcome(g)==='Lost'?'loss':''}>{gameOutcome(g)}</strong><small>{g.ratingChange===null?'Unrated':(g.ratingChange>=0?'+':'')+g.ratingChange+' Elo'}</small></span><span aria-hidden="true">›</span></Link>)}</div>:<p className="account-empty">No saved games yet. Start a ranked match to build your history.</p>}
     {nextOffset!==null&&<button className="orbit-cta" onClick={()=>void next()} disabled={busy}>Load more</button>}
    </section>
   </>}
 </main>;
}
