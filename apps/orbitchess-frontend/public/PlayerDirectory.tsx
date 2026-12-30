import React,{useEffect,useRef,useState} from 'react';
import Link from '../link';
import {readAccountToken,formatName,timeFormats,type TimeFormat, type Rating} from './publicClient';
import {directorySearch,directoryProfile,friendAction,challengeAction,type PublicPlayer,type DirectoryProfile, type Relationship} from './socialClient';
import './social.css';

export function SocialHeader(){
 return <header className="account-header"><Link className="public-brand" href="/"><img src="/orbitchess-icon.svg" alt=""/>OrbitChess</Link><Link className="orbit-cta" href="/players">Players</Link><Link className="orbit-cta" href="/leaderboard">Leaderboard</Link><Link className="orbit-cta" href="/dashboard">Dashboard</Link><Link className="orbit-cta" href="/account">Account</Link></header>;
}
export function Presence({online}:{online:boolean|null}){
 return online===null?null:<span className={'social-presence '+(online?'online':'offline')}><i aria-hidden="true"/>{online?'Online':'Offline'}</span>;
}
const labels={bullet:'Bullet',blitz:'Blitz',rapid:'Rapid',classical:'Classical'};
export function RatingTiles({ratings}:{ratings:Rating[]}){
 return <div className="rating-grid">{ratings.map(r=><article key={r.category}><span>{labels[r.category]}</span><strong>{r.elo}</strong><small>{r.played} rated · {r.wins} W / {r.losses} L / {r.draws} D</small></article>)}</div>;
}
function PlayerCard({player}:{player:PublicPlayer}){
 return <Link className="social-player-card" href={'/players/'+encodeURIComponent(player.handle)}>
   <span className="social-avatar" aria-hidden="true">{player.handle.slice(0,2).toUpperCase()}</span>
   <div><strong>{player.handle}</strong><small>Joined {new Date(player.joinedAt).toLocaleDateString()}</small><Presence online={player.online}/></div>
   <div className="social-card-rating"><small>Rapid</small><b>{player.ratings.find(r=>r.category==='rapid')?.elo??'—'}</b></div><span aria-hidden="true">›</span>
 </Link>;
}
export function ChallengeForm({handle,token,onSent}:{handle:string;token:string;onSent:()=>void}){
 const [format,setFormat]=useState<TimeFormat>('rapid'),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function send(e:React.FormEvent){e.preventDefault();if(busy)return;setBusy(true);setError('');try{await challengeAction(token,{action:'send',handle,format});onSent();}catch(e){setError(e instanceof Error?e.message:'Could not send challenge.');}finally{setBusy(false);}}
 return <form className="social-challenge-form" onSubmit={send}><label>Time control <select value={format} onChange={e=>setFormat(e.target.value as TimeFormat)}>{(Object.keys(timeFormats) as TimeFormat[]).map(f=><option key={f} value={f}>{formatName(f)}</option>)}</select></label><button className="orbit-cta orbit-cta--primary" disabled={busy} type="submit">Challenge (unrated)</button>{error&&<p className="social-error" role="alert">{error}</p>}</form>;
}

export function PlayerDirectory({handle}:{handle?:string}){
 const [players,setPlayers]=useState<PublicPlayer[]>([]),[player,setPlayer]=useState<DirectoryProfile|null>(null),[query,setQuery]=useState(''),[submitted,setSubmitted]=useState(''),[offset,setOffset]=useState(0),[nextOffset,setNextOffset]=useState<number|null>(null);
 const [error,setError]=useState(''),[busy,setBusy]=useState(true),[mutation,setMutation]=useState(false),[notice,setNotice]=useState(''),[relation,setRelation]=useState<Relationship>(null);
 const generation=useRef(0),token=useRef(readAccountToken());
 async function load(q:string,at:number){
   const requestId=++generation.current;setBusy(true);setError('');
   try{
     if(handle){
       const item=await directoryProfile(handle,at,token.current);
       if(requestId!==generation.current)return;setPlayer(item);setRelation(item.relationship);setNextOffset(item.nextOffset);
     }else{
       const data=await directorySearch(q,at,token.current);
       if(requestId!==generation.current)return;setPlayers(data.players);setNextOffset(data.nextOffset);
     }
     setOffset(at);setSubmitted(q);
   }catch(e){if(requestId!==generation.current)return;setError(e instanceof Error?e.message:'Could not load players.');setPlayer(null);setPlayers([]);setNextOffset(null);}
   finally{if(requestId===generation.current)setBusy(false);}
 }
 useEffect(()=>{setNotice('');setPlayer(null);setPlayers([]);setOffset(0);setQuery('');setSubmitted('');setRelation(null);void load('',0);return()=>{generation.current++;};},[handle]);
 async function act(action:'request'|'accept'|'remove'){
   if(!handle||mutation)return;setMutation(true);setError('');setNotice('');try{const list=await friendAction(token.current,handle,action);setRelation(list.find(f=>f.handle.toLowerCase()===handle.toLowerCase())?.relationship??null);setNotice(action==='request'?'Friend request sent.':action==='accept'?'Friend request accepted.':'Connection removed.');}catch(e){setError(e instanceof Error?e.message:'Could not update friend request.');}finally{setMutation(false);}
 }
 return <main className="account-shell social-shell"><SocialHeader/>
   {handle?<><div className="social-breadcrumb"><Link href="/players">← All players</Link></div>{player&&<><section className="account-intro"><div><p className="orbit-eyebrow">PUBLIC PLAYER PROFILE</p><h1>{player.handle}</h1><p>Joined {new Date(player.joinedAt).toLocaleDateString()}</p><Presence online={player.online}/></div><span className="account-avatar">{player.handle.slice(0,2).toUpperCase()}</span></section><RatingTiles ratings={player.ratings}/>
   <section className="account-panel social-friend-controls"><h2>Connect</h2>
   {player.self?<p>This is your profile. <Link href="/dashboard">Manage privacy settings</Link>.</p>:!token.current?<p><Link href="/account">Sign in</Link> to connect with other players.</p>:relation==='friend'?<><p>You are friends. Friendly matches are timed, saved and do not change your Elo.</p><ChallengeForm token={token.current} handle={player.handle} onSent={()=>setNotice('Challenge sent. Open your dashboard to join when your friend accepts.')}/><button className="orbit-cta" disabled={mutation} onClick={()=>void act('remove')}>Remove friend</button></>:relation==='received'?<><button className="orbit-cta orbit-cta--primary" disabled={mutation} onClick={()=>void act('accept')}>Accept request</button><button className="orbit-cta" disabled={mutation} onClick={()=>void act('remove')}>Decline request</button></>:relation==='sent'?<button className="orbit-cta" disabled={mutation} onClick={()=>void act('remove')}>Cancel friend request</button>:<button className="orbit-cta orbit-cta--primary" disabled={mutation} onClick={()=>void act('request')}>Send friend request</button>}
   {notice&&<p role="status">{notice} <Link href="/dashboard">Open dashboard</Link></p>}</section>
   <section className="account-panel social-history"><h2>Public games</h2><p>Only completed games where both players allow public history are visible.</p>{player.games.length?<div className="account-game-list">{player.games.map(g=><Link key={g.id} className="account-game social-public-game" href={'/review?public=1&id='+encodeURIComponent(g.id)}><span><strong>{g.white} vs {g.black}</strong><small>{formatName(g.format)}{g.friendly?' · Friendly':''} · {g.plies} plies · {new Date(g.endedAt).toLocaleDateString()}</small></span><span><strong>{g.winner===null?'Draw':g.winner==='w'?'White won':'Black won'}</strong></span><span aria-hidden="true">›</span></Link>)}</div>:<p className="account-empty">No shared games yet.</p>}</section></>}</>:<>
   <section className="account-intro"><div><p className="orbit-eyebrow">ORBITCHESS COMMUNITY</p><h1>Find players</h1><p>Browse players who have chosen to make their profiles visible. Connect and challenge friends.</p></div></section>
   <form className="account-panel social-search" onSubmit={e=>{e.preventDefault();void load(query.trim(),0);}}><label htmlFor="player-search">Search by username</label><div><input id="player-search" value={query} onChange={e=>setQuery(e.target.value)} maxLength={24} placeholder="Username" autoComplete="off" pattern="[A-Za-z0-9_]*"/><button className="orbit-cta orbit-cta--primary" type="submit" disabled={busy}>Search</button></div></form>
   {players.length?<div className="social-player-list">{players.map(p=><PlayerCard key={p.handle} player={p}/>)}</div>:!busy&&!error&&<p className="account-empty">No public players match your search yet. Players must enable their public profile in <Link href="/dashboard">Dashboard → Privacy settings</Link> to appear here.</p>}</>}
   {busy&&<p role="status">Loading players…</p>}{error&&<p className="public-message public-error" role="alert">{error}</p>}
   {(offset>0||nextOffset!==null)&&<div className="social-pagination"><button className="orbit-cta" disabled={busy||offset===0} onClick={()=>void load(submitted,Math.max(0,offset-20))}>Previous</button><button className="orbit-cta" disabled={busy||nextOffset===null} onClick={()=>nextOffset!==null&&void load(submitted,nextOffset)}>Next</button></div>}
 </main>;
}
