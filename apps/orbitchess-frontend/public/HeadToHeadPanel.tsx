import React,{useEffect,useRef,useState} from 'react';
import Link from '../link';
import {PublicError} from './publicClient';
import {playerHeadToHead,type HeadToHead} from './socialClient';
import {PlayerName,PublicMatchTable} from './PlayerLinks';

export function HeadToHeadPanel({handle,against,token}:{handle:string;against?:string;token:string}){
 const [data,setData]=useState<HeadToHead|null>(null),[offset,setOffset]=useState(0),[busy,setBusy]=useState(true),[error,setError]=useState('');
 const gen=useRef(0);
 async function load(at:number){
  const current=++gen.current;setBusy(true);setError('');setData(null);
  try{const value=await playerHeadToHead(handle,against,at,token);if(current===gen.current){setData(value);setOffset(at);}}
  catch(e){if(current===gen.current)setError(e instanceof PublicError&&e.status===404?'Head-to-head service is updating. Try again shortly.':e instanceof Error?e.message:'Could not load shared history.');}
  finally{if(current===gen.current)setBusy(false);}
 }
 useEffect(()=>{void load(0);return()=>{gen.current++;};},[handle,against,token]);
 return <section className="account-panel social-history head-to-head"><div className="account-history-heading"><div><p className="orbit-eyebrow">PLAYER MATCHUP</p><h2>Head-to-head</h2><p>{against?'Compare two players’ shared games.':'Your public games against this player.'}</p></div><button className="orbit-cta" type="button" disabled={busy} onClick={()=>void load(offset)}>Refresh</button></div>
  {busy&&<p role="status" className="account-empty">Loading shared history…</p>}
  {error&&<p role="alert" className="public-message public-error">{error}</p>}
  {data&&!data.available&&<p className="account-empty">Head-to-head history is unavailable. Both players must enable public profiles and public game history. <Link href="/dashboard?tab=privacy">Privacy settings</Link></p>}
  {data?.available&&<><div className="head-matchup"><strong><PlayerName handle={data.players[0]} title={data.playerTitles?.[0]}/></strong><span>VS</span><strong><PlayerName handle={data.players[1]} title={data.playerTitles?.[1]}/></strong></div>
   <div className="head-stats"><div><strong>{data.stats.wins}</strong><small><PlayerName handle={data.players[0]} title={data.playerTitles?.[0]}/> wins</small></div><div><strong>{data.stats.draws}</strong><small>Draws</small></div><div><strong>{data.stats.losses}</strong><small><PlayerName handle={data.players[1]} title={data.playerTitles?.[1]}/> wins</small></div></div>
   <p>{data.stats.played} shared completed games · Rated and friendly results included. Private games are not counted.</p>
   {data.games.length?<PublicMatchTable games={data.games}/>:<p className="account-empty">No shared completed matches between these players yet.</p>}
   {(offset>0||data.nextOffset!==null)&&<div className="social-pagination"><button className="orbit-cta" disabled={busy||offset===0} onClick={()=>void load(Math.max(0,offset-20))}>Previous</button><span>Page {Math.floor(offset/20)+1}</span><button className="orbit-cta" disabled={busy||data.nextOffset===null} onClick={()=>data.nextOffset!==null&&void load(data.nextOffset)}>Next</button></div>}</>}
 </section>;
}
