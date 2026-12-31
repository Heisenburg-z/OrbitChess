import {TitledName} from './TitleBadge';
import {ProfileAvatar} from './ProfileIdentity';
import {CountryFlag} from './CountryFlag';
import React,{useEffect,useRef,useState} from 'react';
import Link from '../link';
import {readAccountToken,PublicError,type Rating} from './publicClient';
import {playerLeaderboard,type Leaderboard,type LeaderboardEntry} from './socialClient';
import {SocialHeader} from './PlayerDirectory';

const categories=[
 {id:'bullet',label:'Bullet',time:'1 + 0',icon:'ϟ'},
 {id:'blitz',label:'Blitz',time:'3 + 0 / 3 + 2',icon:'⚡'},
 {id:'rapid',label:'Rapid',time:'10 + 0',icon:'◷'},
 {id:'classical',label:'Classical',time:'30 + 0',icon:'♜'},
] as const;
type Category=Rating['category'];

function PlayerRow({entry}:{entry:LeaderboardEntry}){
 return <tr className={entry.self?'leader-row-self':undefined}>
   <td><span className={'leader-rank'+(entry.rank!==null&&entry.rank<=3?' leader-medal':'')}>{entry.rank===null?'—':'#'+entry.rank}</span></td>
   <td><Link className="leader-player" href={'/players/'+encodeURIComponent(entry.handle)}><CountryFlag country={entry.country}/><ProfileAvatar kind="leader" avatar={entry.avatar} handle={entry.handle}/><span><TitledName title={entry.title}>{entry.handle}</TitledName>{entry.self&&<small> · You</small>}</span></Link></td>
   <td><strong>{entry.elo}</strong>{entry.played===0&&<small className="leader-unranked">Unranked</small>}</td>
   <td>{entry.played}<small className="leader-record">{entry.wins}W {entry.losses}L {entry.draws}D</small></td>
 </tr>;
}
export function LeaderboardPage(){
 const [category,setCategory]=useState<Category>('rapid'),[offset,setOffset]=useState(0),[data,setData]=useState<Leaderboard|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(true),[expired,setExpired]=useState(false);
 const token=useRef(readAccountToken()),generation=useRef(0);
 async function load(c:Category,at:number){
  const id=++generation.current;setBusy(true);setError('');setData(null);
  try{
   let result:Leaderboard;
   try{result=await playerLeaderboard(c,at,token.current);}
   catch(e){if(!(e instanceof PublicError)||e.status!==401||!token.current)throw e;
    // Expired sessions may still browse the public table, but never leak personal data.
    if(id!==generation.current)return;token.current='';setExpired(true);result=await playerLeaderboard(c,at,'');
   }
   if(id!==generation.current)return;setData(result);
  }catch(e){if(id!==generation.current)return;setError(e instanceof PublicError&&e.status===404?'The leaderboard service is being updated. Please retry shortly.':e instanceof Error?e.message:'Could not load the leaderboard.');}
  finally{if(id===generation.current)setBusy(false);}
 }
 useEffect(()=>{void load(category,offset);return()=>{generation.current++;};},[category,offset]);
 const selected=categories.find(x=>x.id===category)!;
 return <main className="account-shell social-shell leader-shell"><SocialHeader/>
   <section className="account-intro leader-intro"><div><p className="orbit-eyebrow">ORBITCHESS COMMUNITY</p><h1>Leaderboards</h1><p>See how players rank across each time control. Ratings come from completed rated matches, not sign-ins or practice games.</p></div><span className="leader-trophy" aria-hidden="true">♜</span></section>
   <div className="leader-tabs" role="group" aria-label="Leaderboard time control">{categories.map(c=><button key={c.id} type="button" className="leader-tab" aria-pressed={c.id===category} onClick={()=>{setOffset(0);setCategory(c.id);}}><span aria-hidden="true">{c.icon}</span><strong>{c.label}</strong><small>{c.time}</small></button>)}</div>
   {expired&&<p className="account-empty" role="status">Your session expired. <Link href="/account">Sign in again</Link> to see your standing.</p>}
   {data?.my&&<section className="account-panel leader-my"><div><p className="orbit-eyebrow">YOUR {selected.label.toUpperCase()} STANDING</p><h2>{data.my.rank!==null?'#'+data.my.rank:!data.my.publicProfile?'Private profile':'Not ranked yet'}</h2><p>{data.my.elo} Elo · {data.my.played} rated games</p><small>{!data.my.publicProfile?'Enable your public profile to appear on leaderboards.':data.my.played===0?'Finish a rated match in this category to earn your first rank.':'Your rank updates after each rated match.'}</small></div><Link className="orbit-cta orbit-cta--primary" href={!data.my.publicProfile?'/dashboard?tab=privacy':'/play?mode=ranked&format='+category}>{!data.my.publicProfile?'Manage privacy':'Play ranked '+selected.label}</Link></section>}
   <section className="account-panel leader-panel"><div className="account-history-heading"><div><p className="orbit-eyebrow">GLOBAL RANKINGS</p><h2>{selected.label} leaderboard</h2><p>{data?data.rankedCount+' ranked · '+data.total+' public players':'Loading player standings…'}</p></div><button className="orbit-cta" type="button" disabled={busy} onClick={()=>void load(category,offset)}>Refresh</button></div>
   {busy&&<p role="status" className="account-empty">Loading {selected.label} ratings…</p>}
   {error&&<p role="alert" className="public-message public-error">{error}</p>}
   {data&&data.entries.length>0&&<><table className="leader-table" aria-label={selected.label+' player rankings'}><thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">Elo</th><th scope="col">Games</th></tr></thead><tbody>{data.entries.map(entry=><PlayerRow key={entry.handle} entry={entry}/>)}</tbody></table>
   {data.rankedCount===0&&<p className="account-empty">No public players have completed a rated {selected.label.toLowerCase()} match yet. New players appear with an unranked starting rating of 1200.</p>}</>}
   {data&&!data.entries.length&&<p className="account-empty">{data.total===0?'No public players yet. Sign in, open your dashboard and enable your public player profile to join the rankings.':'No players on this page. Return to the first page.'}</p>}
   {data&&(offset>0||data.nextOffset!==null)&&<div className="social-pagination"><button className="orbit-cta" disabled={busy||offset===0} onClick={()=>setOffset(Math.max(0,offset-20))}>Previous</button><span>Page {Math.floor(offset/20)+1}</span><button className="orbit-cta" disabled={busy||data.nextOffset===null} onClick={()=>data.nextOffset!==null&&setOffset(data.nextOffset)}>Next</button></div>}
   </section>
   <section className="account-panel leader-note"><h2>How rankings work</h2><p>Only verified players who choose a public profile are listed. One rated game earns a rank for that time control; tied ratings share the same rank. Friendly, guest, bot and puzzle games never change your rating. Both blitz formats share one rating.</p><Link className="orbit-cta" href={data?.my?'/dashboard?tab=privacy':'/account'}>{data?.my?'Manage your player profile':'Sign in to join'}</Link></section>
 </main>;
}
