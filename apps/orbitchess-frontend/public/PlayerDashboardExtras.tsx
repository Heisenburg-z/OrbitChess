import {TitledName} from './TitleBadge';
import {CountryFlag} from './CountryFlag';
import React,{useEffect,useRef,useState} from 'react';
import Link from '../link';
import {useRouter} from '../navigation';
import {formatName,readAccountToken,type Rating} from './publicClient';
import {playerDashboard,privacySave,friendAction,challengeAction,type Dashboard,type Privacy,type RatingPoint,type Friend,type Challenge} from './socialClient';
import {SocialHeader,Presence,RatingTiles,ChallengeForm} from './PlayerDirectory';
import './social.css';
import {SavedMatchTable} from './PlayerLinks';
import {AppearancePanel} from './AppearancePanel';
import {ProfileAvatar} from './ProfileIdentity';
import {rememberAppearanceOwner} from './accountAppearanceSession';
import {HubPanel,HubTabs,PlayerHandle,useHubSection} from './PlayerHub';

const dashboardTabs=[{id:'overview',label:'Overview'},{id:'games',label:'Matches'},{id:'friends',label:'Friends'},{id:'privacy',label:'Privacy'},{id:'appearance',label:'Appearance'}] as const;

function ProgressChart({points}:{points:RatingPoint[]}){
 if(!points.length)return <p className="account-empty">Rating progression appears after your first rated match.</p>;
 const values=points.map(p=>p.rating),min=Math.min(...values)-10,max=Math.max(...values)+10;
 const y=(n:number)=>92-(n-min)/(max-min)*84,x=(i:number)=>points.length===1?150:12+276*i/(points.length-1),line=points.map((p,i)=>x(i)+','+y(p.rating)).join(' ');
 return <><svg className="social-chart" viewBox="0 0 300 105" role="img" aria-label={'Rating progression from '+points[0].rating+' to '+points[points.length-1].rating}><line x1="12" y1="50" x2="288" y2="50" stroke="#436052" strokeDasharray="4 4"/><polyline points={line} fill="none" stroke="#7ce2a8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/><circle cx={x(points.length-1)} cy={y(points[points.length-1].rating)} r="4" fill="#b5f4cb"/></svg><div className="social-chart-labels"><span>Start: {points[0].rating}</span><span>Latest: {points[points.length-1].rating}</span></div></>;
}
const friendlyLink=(format:string)=>'/play?mode=ranked&challenge=1&format='+encodeURIComponent(format);
export function PlayerDashboardExtras(){
 const {active,select}=useHubSection('/dashboard',dashboardTabs,'overview');
 const router=useRouter(),token=useRef(readAccountToken()),generation=useRef(0),mutationRef=useRef(false),fetching=useRef<number|null>(null);
 const [data,setData]=useState<Dashboard|null>(null),[privacy,setPrivacy]=useState<Privacy|null>(null),[category,setCategory]=useState<Rating['category']>('rapid');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[actionError,setActionError]=useState(''),[notice,setNotice]=useState(''),[challengeHandle,setChallengeHandle]=useState('');
 async function refresh(initial=false){
   if(!token.current)return;
   if((mutationRef.current||fetching.current!==null)&&!initial)return;
   const gen=++generation.current;fetching.current=gen;if(initial)setBusy(true);
   try{const result=await playerDashboard(token.current);if(gen!==generation.current)return;rememberAppearanceOwner(token.current,result.profile);setData(result);setPrivacy(old=>initial||old===null?result.privacy:old);setError('');}
   catch(e){if(gen!==generation.current)return;setError(e instanceof Error?e.message:'Dashboard is not available.');}
   finally{if(fetching.current===gen)fetching.current=null;if(gen===generation.current&&!mutationRef.current)setBusy(false);}
 }
 useEffect(()=>{void refresh(true);const timer=setInterval(()=>void refresh(),6000);return()=>{clearInterval(timer);generation.current++;fetching.current=null;};},[]);
 async function mutate(fn:()=>Promise<unknown>,success:string){
   if(mutationRef.current)return;mutationRef.current=true;generation.current++;fetching.current=null;setBusy(true);setActionError('');setNotice('');
   try{await fn();setNotice(success);}catch(e){setActionError(e instanceof Error?e.message:'Could not complete this action.');}
   finally{mutationRef.current=false;setBusy(false);void refresh();}
 }
 function changeFriend(friend:Friend,action:'accept'|'remove'){void mutate(()=>friendAction(token.current,friend.handle,action),action==='accept'?'Friend added.':'Connection removed.');}
 function challenge(c:Challenge,action:'accept'|'decline'|'cancel'){
   void mutate(async()=>{const r=await challengeAction(token.current,{action,id:c.id});if(r.gameId)router.push(friendlyLink(c.format));},action==='accept'?'Challenge accepted.':action==='decline'?'Challenge declined.':'Challenge canceled.');
 }
 const totals=data?.profile.ratings.reduce((acc,r)=>({played:acc.played+r.played,wins:acc.wins+r.wins,losses:acc.losses+r.losses,draws:acc.draws+r.draws}),{played:0,wins:0,losses:0,draws:0});
 const pendingCount=(data?.challenges.filter(c=>c.incoming).length??0)+(data?.friends.filter(f=>f.relationship==='received').length??0);
 const tabs=dashboardTabs.map(t=>({...t,badge:t.id==='friends'?pendingCount:undefined}));
 return <main className="account-shell social-shell player-dashboard"><SocialHeader/>
 {!token.current?<section className="account-panel social-history"><h1>Player dashboard</h1><p>Sign in to see your ratings, games and friends.</p><Link className="orbit-cta orbit-cta--primary" href="/account">Sign in</Link></section>:<>
 {error&&<p className="public-message public-error" role="alert">{error}</p>}{actionError&&<p className="public-message public-error" role="alert">{actionError}</p>}{notice&&<p className="account-success" role="status">{notice}</p>}
 {!data?<section className="public-wait"><h1>{busy?'Loading your dashboard…':'Dashboard unavailable'}</h1><button className="orbit-cta" disabled={busy} onClick={()=>void refresh(true)}>Retry</button><Link className="orbit-cta" href="/account">Account</Link></section>:<>
 <section className="account-intro player-hub-identity"><div><p className="orbit-eyebrow">PLAYER DASHBOARD</p><div className="profile-identity-heading"><CountryFlag country={data.profile.country}/><ProfileAvatar avatar={data.profile.avatar} handle={data.profile.handle}/><PlayerHandle title={data.profile.title} handle={data.profile.handle}/></div><p>Track your progress, match history and connections.</p></div></section>
 {data.friendlyGame&&<section className="social-invite account-panel" role="status"><div><h2>Your friendly match is ready</h2><p>{formatName(data.friendlyGame.format)} · Unrated. Join before the ready timer expires.</p></div><Link className="orbit-cta orbit-cta--primary" href={friendlyLink(data.friendlyGame.format)}>Join friendly game</Link></section>}
 <HubTabs prefix="dashboard" label="Dashboard sections" tabs={tabs} active={active} onSelect={select}/>
 <HubPanel prefix="dashboard" id="overview" active={active}>
 <section className="account-panel player-overview-actions"><div><h2>Ready for your next match?</h2><p>Play ranked or compare your rating with the community.</p></div><div className="player-action-links"><Link className="orbit-cta orbit-cta--primary" href="/account?tab=play">Play ranked</Link><Link className="orbit-cta" href="/leaderboard">Rankings</Link></div></section>
 <RatingTiles ratings={data.profile.ratings}/>
 <div className="player-overview-grid">
 {totals&&<section className="account-panel social-stats"><h2>Rated results</h2><div><strong>{totals.played}</strong><small>Rated games</small></div><div><strong>{totals.wins}</strong><small>Wins</small></div><div><strong>{totals.losses}</strong><small>Losses</small></div><div><strong>{totals.draws}</strong><small>Draws</small></div></section>}
 <section className="account-panel"><h2>Rating progression</h2><p>Latest 50 rated games in the selected time category. Friendly results do not change your rating.</p><label className="social-category">Time control <select value={category} onChange={e=>setCategory(e.target.value as Rating['category'])}><option value="bullet">Bullet</option><option value="blitz">Blitz</option><option value="rapid">Rapid</option><option value="classical">Classical</option></select></label><ProgressChart points={data.progress[category]}/></section>
 </div>
 </HubPanel>
 <HubPanel prefix="dashboard" id="appearance" active={active}>{active==='appearance'&&<AppearancePanel profile={data.profile}/>}</HubPanel>
 <HubPanel prefix="dashboard" id="privacy" active={active}>
 <section className="account-panel"><h2 id="privacy">Privacy settings</h2><p>Manage whether you appear in the player directory and leaderboards. New sign-ups have a public profile by default unless they opt out. Existing settings are unchanged. Email, game history and online status have separate privacy protections.</p>{privacy&&<form className="social-privacy" onSubmit={e=>{e.preventDefault();void mutate(async()=>{const saved=await privacySave(token.current,privacy);setPrivacy(saved);},'Privacy settings saved.');}}>
 <label><input type="checkbox" checked={privacy.profile} onChange={e=>setPrivacy(p=>p?{...p,profile:e.target.checked,history:e.target.checked?p.history:false}:p)}/><span><strong>Public player profile</strong><small>Show username, optional country flag and profile avatar, joining date and rated statistics to anyone, including on public leaderboards.</small></span></label>
 <label><input type="checkbox" disabled={!privacy.profile} checked={privacy.history} onChange={e=>setPrivacy(p=>p?{...p,history:e.target.checked}:p)}/><span><strong>Public game history</strong><small>Anyone can see completed games only if your opponent also opts in.</small></span></label>
 <label><input type="checkbox" checked={privacy.presence} onChange={e=>setPrivacy(p=>p?{...p,presence:e.target.checked}:p)}/><span><strong>Show online status</strong><small>Friends and public profile visitors may see when you are online. Blocks affect signed-in interactions; public pages remain visible anonymously.</small></span></label>
 <button className="orbit-cta orbit-cta--primary" disabled={busy} type="submit">Save privacy settings</button></form>}</section><section className="account-panel player-overview-actions"><div><h2>Verified chess title</h2><p>Apply for an official title and check your application in account settings.</p></div><Link href="/account?tab=settings" className="orbit-cta">Title verification</Link></section><section className="account-panel player-overview-actions"><div><h2>Account controls</h2><p>Manage security and blocked players.</p></div><Link className="orbit-cta" href="/account?tab=settings">Account settings</Link></section></HubPanel>
 <HubPanel prefix="dashboard" id="friends" active={active}>
 <div className="player-connections-grid">
 <section className="account-panel social-challenges"><h2>Friendly challenges</h2><p>Invitations expire after two minutes. Friendly games are unrated; both players need to join.</p>{data.challenges.length?<div className="social-list">{data.challenges.map(c=><article key={c.id}><div><strong>{c.incoming?'From':'To'} <TitledName title={c.title}>{c.handle}</TitledName></strong><small>{formatName(c.format)} · {c.incoming?'Incoming':'Waiting for acceptance'}</small></div><div className="social-actions">{c.incoming?<><button className="orbit-cta orbit-cta--primary" disabled={busy} onClick={()=>challenge(c,'accept')}>Accept</button><button className="orbit-cta" disabled={busy} onClick={()=>challenge(c,'decline')}>Decline</button></>:<button className="orbit-cta" disabled={busy} onClick={()=>challenge(c,'cancel')}>Cancel</button>}</div></article>)}</div>:<p className="account-empty">No pending challenges.</p>}</section>
 <section className="account-panel social-friends"><div className="account-history-heading"><div><h2>Friends and requests</h2><p>Online status is shown only when a player allows it.</p></div><Link className="orbit-cta" href="/players">Find players</Link></div>{data.friends.length?<div className="social-list">{data.friends.map(f=><article key={f.handle}><div>{f.profileShared?<Link href={'/players/'+encodeURIComponent(f.handle)}><strong><TitledName title={f.title}>{f.handle}</TitledName></strong></Link>:<strong>{f.handle}</strong>}<small>{f.relationship==='received'?'Incoming request':f.relationship==='sent'?'Request sent':'Friend'} <Presence online={f.online}/></small></div><div className="social-actions">{f.relationship==='friend'?<><button className="orbit-cta orbit-cta--primary" onClick={()=>setChallengeHandle(h=>h===f.handle?'':f.handle)}>Challenge</button><button className="orbit-cta" disabled={busy} onClick={()=>changeFriend(f,'remove')}>Remove</button></>:<>{f.relationship==='received'&&<button className="orbit-cta orbit-cta--primary" disabled={busy} onClick={()=>changeFriend(f,'accept')}>Accept</button>}<button className="orbit-cta" disabled={busy} onClick={()=>changeFriend(f,'remove')}>{f.relationship==='received'?'Decline':'Cancel'}</button></>}</div>{challengeHandle===f.handle&&f.relationship==='friend'&&<ChallengeForm token={token.current} handle={f.handle} onSent={()=>{setChallengeHandle('');setNotice('Challenge sent.');void refresh();}}/>}</article>)}</div>:<p className="account-empty">Your friends and incoming requests will appear here.</p>}</section>
 </div>
 </HubPanel>
 <HubPanel prefix="dashboard" id="games" active={active}>
 <section className="account-panel social-history"><div className="account-history-heading"><h2>Recent matches</h2><Link className="orbit-cta" href="/account?tab=history">Full history</Link></div>{data.recent.length?<SavedMatchTable games={data.recent} self={data.profile}/>:<p className="account-empty">Play a match to begin your history.</p>}</section>
 </HubPanel>
 </>}</>}
 </main>;
}
