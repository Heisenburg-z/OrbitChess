import {TitleBadge} from './TitleBadge';
import {TitlePanel} from './TitlePanel';
import {CountryFlag,CountrySetting} from './CountryFlag';
import React,{useEffect,useRef,useState} from 'react';
import Link from '../link';
import {SavedMatchRow} from './PlayerLinks';
import {ProfileAvatar,ProfileIdentitySetting,IdentityPicker,emptyIdentity,type IdentityChoice} from './ProfileIdentity';
import {GoogleAction,PasswordRecovery,completeGoogleCallback} from './AuthExtras';
import {accountUnblock,accountCapability,accountRegister,accountLogin,accountProfile,accountHistory,accountLogout,accountVerify,accountResend,readAccountToken,saveAccountToken,readPendingVerification,savePendingVerification,PublicError,timeFormats,formatName,type PlayerProfile,type PendingVerification,type VerifiedAccount,type SavedGame,type TimeFormat} from './publicClient';

import {PlayerHubHeader,HubPanel,HubTabs,PlayerHandle,useHubSection} from './PlayerHub';

const accountTabs=[{id:'play',label:'Ranked play'},{id:'history',label:'Game history'},{id:'settings',label:'Settings'}] as const;
const categoryNames={bullet:'Bullet',blitz:'Blitz',rapid:'Rapid',classical:'Classical'} as const;
export function AccountPage(){
 const {active,select}=useHubSection('/account',accountTabs,'play');
 const [profile,setProfile]=useState<PlayerProfile|null>(null),[games,setGames]=useState<SavedGame[]>([]),[nextOffset,setNextOffset]=useState<number|null>(null);
 const [available,setAvailable]=useState<boolean|null>(null),[mailConfigured,setMailConfigured]=useState(false),[pending,setPending]=useState<PendingVerification|null>(readPendingVerification),[email,setEmail]=useState(''),[code,setCode]=useState(''),[registering,setRegistering]=useState(false),[handle,setHandle]=useState(''),[password,setPassword]=useState('');
 const [identityAvailable,setIdentityAvailable]=useState(false),[identity,setIdentity]=useState<IdentityChoice>(emptyIdentity);
 const [publicSignupAvailable,setPublicSignupAvailable]=useState(false),[publicProfile,setPublicProfile]=useState(true);
 const [recoveryAvailable,setRecoveryAvailable]=useState(false),[googleAvailable,setGoogleAvailable]=useState(false),[recovering,setRecovering]=useState(false);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[format,setFormat]=useState<TimeFormat>('rapid');
 const token=useRef(readAccountToken()),mounted=useRef(true);
 function report(e:unknown){setError(e instanceof Error?e.message:'The account service is unavailable. Try again.');if(e instanceof PublicError&&e.status===401){token.current='';saveAccountToken('');setProfile(null);setGames([]);setNextOffset(null);setPending(null);savePendingVerification(null);}}
 async function load(key:string){const [p,h]=await Promise.all([accountProfile(key),accountHistory(key)]);if(!mounted.current)return;setProfile(p);setGames(h.games);setNextOffset(h.nextOffset);}
 async function startup(){
   setBusy(true);setError('');
   try{const cap=await accountCapability();if(!mounted.current)return;setAvailable(cap.available);setMailConfigured(cap.mailConfigured);setRecoveryAvailable(cap.passwordRecovery);setGoogleAvailable(cap.googleSignIn);setPublicSignupAvailable(cap.signupPublicProfiles);setIdentityAvailable(cap.profilePersonalization);if(cap.available){let google:VerifiedAccount|null=null;try{google=await completeGoogleCallback(token.current);}catch(e){if(mounted.current)report(e);}if(google){await accept(google);}else if(token.current)await load(token.current);}}
   catch(e){if(mounted.current)report(e);}finally{if(mounted.current)setBusy(false);}
 }
 useEffect(()=>{mounted.current=true;void startup();return()=>{mounted.current=false;};},[]);
 function storePending(value:PendingVerification|null){setPending(value);savePendingVerification(value);}
 async function accept(result:VerifiedAccount){
   token.current=result.token;saveAccountToken(result.token,result.profile);storePending(null);setRegistering(false);setRecovering(false);setCode('');setPassword('');setEmail('');setProfile(result.profile);
   const h=await accountHistory(result.token);if(mounted.current){setGames(h.games);setNextOffset(h.nextOffset);}
 }
 async function submit(e:React.FormEvent){
   e.preventDefault();if(busy)return;setBusy(true);setError('');
   try{
     const result=await (registering?accountRegister(handle,password,email,publicSignupAvailable?publicProfile:undefined,identityAvailable?identity:undefined):accountLogin(handle,password));
     if(!mounted.current)return;
     if('verificationRequired' in result){token.current='';saveAccountToken('');setProfile(null);setPassword('');setEmail('');setCode('');storePending(result);}
     else await accept(result);
   }catch(e){if(mounted.current)report(e);}finally{if(mounted.current)setBusy(false);}
 }
 async function confirmCode(e:React.FormEvent){
   e.preventDefault();if(!pending||busy)return;setBusy(true);setError('');
   try{await accept(await accountVerify(pending.pendingToken,code.trim()));}catch(e){if(mounted.current)report(e);}finally{if(mounted.current)setBusy(false);}
 }
 async function sendCode(address?:string){
   if(!pending||busy)return;setBusy(true);setError('');
   try{const res=await accountResend(pending.pendingToken,address);storePending({...pending,...res});setEmail('');setCode('');}
   catch(e){if(mounted.current)report(e);}finally{if(mounted.current)setBusy(false);}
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
 return <main className="account-shell player-account">
   <PlayerHubHeader onSignOut={profile?signOut:undefined} busy={busy}/>
   {error&&<p className="public-message public-error" role="alert">{error}</p>}
   {available===null?<section className="public-wait"><div className="public-spinner"/><h1>Loading player accounts…</h1></section>:!available?<section className="public-wait"><h1>Player accounts are coming online</h1><p>Guest chess is still available. Try again once the account service has been upgraded.</p><button className="orbit-cta" onClick={()=>void startup()} disabled={busy}>Retry</button></section> :recovering?<PasswordRecovery onBack={()=>{setRecovering(false);setError('');setPassword('');}}/>:pending?<section className="account-auth">
     <div><p className="orbit-eyebrow">SECURE YOUR ACCOUNT</p><h1>Verify your email</h1><p>{pending.email?'We need to confirm '+pending.email+' before you can access ranked chess and your player history.':'Add your email address to unlock your existing account and keep your progress.'}</p>{pending.delivery==='sent'&&<p className="account-success" role="status">Verification code sent. It expires in 15 minutes; check your spam folder too.</p>}{pending.delivery==='failed'&&<p role="alert">Code delivery failed. Request another code when email service is available.</p>}{!mailConfigured&&<p role="status">Email sending is not configured yet. Guest chess and practice bots still work.</p>}</div>
     {pending.email&&<form className="account-form" onSubmit={confirmCode}><label htmlFor="verification-code">Eight-digit verification code</label><input id="verification-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}" maxLength={8} required value={code} onChange={e=>setCode(e.target.value.replace(/[^0-9]/g,''))}/><button type="submit" className="orbit-cta orbit-cta--primary" disabled={busy||code.length!==8}>Verify email</button><button type="button" className="orbit-cta" disabled={busy||!mailConfigured} onClick={()=>void sendCode()}>Resend code</button></form>}
     <form className="account-form" onSubmit={e=>{e.preventDefault();void sendCode(email);}}><label htmlFor="verify-email">{pending.email?'Use a different email address':'Email address'}</label><input id="verify-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/><button type="submit" disabled={busy||!mailConfigured} className="orbit-cta">Send verification code</button></form>
     <button className="account-switch" onClick={()=>{storePending(null);setEmail('');setCode('');setError('');setRegistering(false);}} disabled={busy}>Back to sign in</button><Link className="orbit-cta" href="/">Continue as guest</Link>
   </section>:!profile?<section className="account-auth">
     <div><p className="orbit-eyebrow">YOUR CHESS JOURNEY</p><h1>{registering?'Create your player account':'Welcome back'}</h1><p>Save games, build ratings in four time categories, and review past matches.</p></div>
     <form className="account-form" onSubmit={submit}><label htmlFor="account-handle">{registering?'Username':'Email address or username'}</label><input id="account-handle" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={registering?24:254} pattern={registering?'[A-Za-z0-9_]{3,24}':undefined} placeholder={registering?'Choose a username':'Verified email or username'} required value={handle} onChange={e=>setHandle(e.target.value)}/>
     {registering&&<><label htmlFor="account-email">Email address</label><input id="account-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></>}<label htmlFor="account-password">Password</label><input id="account-password" type="password" autoComplete={registering?'new-password':'current-password'} minLength={registering?12:1} maxLength={256} required value={password} onChange={e=>setPassword(e.target.value)}/>
     {registering&&<p className="account-hint">Choose a username of 3–24 letters, numbers or underscores and a password of at least 12 characters. Use a pseudonym. Your email is private and must be verified before ranked access. You can recover access using your verified email when password recovery is available.</p>}
     {registering&&identityAvailable&&<IdentityPicker value={identity} onChange={setIdentity} prefix="signup" handle={handle||'OC'} disabled={busy}/>}
     {registering&&publicSignupAvailable&&<label className="signup-privacy"><input type="checkbox" checked={publicProfile} onChange={e=>setPublicProfile(e.target.checked)} disabled={busy}/><span><strong>Make my player profile public</strong><small>Your username, optional country and profile avatar, joining date and ratings will be visible to everyone in the player directory and leaderboards after verification. Use a pseudonym. Your email, game history and online status stay private. You can change this in Dashboard → Privacy settings at any time.</small></span></label>}
      {!registering&&<p className="account-hint">Use your username or verified email address. If you have not verified your email yet, sign in with your username.</p>}{registering&&!mailConfigured&&<p className="account-hint">Email delivery is being configured. You can play guest chess or practice bots meanwhile.</p>}<button className="orbit-cta orbit-cta--primary" disabled={busy||registering&&!mailConfigured} type="submit">{busy?'Please wait…':registering?'Create account':'Sign in'}</button></form>
     {googleAvailable&&<GoogleAction intent={registering?'register':'login'} handle={handle} publicProfile={registering&&publicSignupAvailable?publicProfile:undefined} identity={registering&&identityAvailable?identity:undefined} disabled={busy} onError={report}/>}
     {!registering&&recoveryAvailable&&<button className="account-switch" disabled={busy} onClick={()=>{setRecovering(true);setPassword('');setError('');}}>Forgot password?</button>}
     <button className="account-switch" onClick={()=>{setRegistering(v=>!v);setPublicProfile(true);setIdentity(emptyIdentity);setHandle('');setError('');setPassword('');setEmail('');}} disabled={busy}>{registering?'Already have an account? Sign in':'New player? Create an account'}</button>
     <Link className="orbit-cta" href="/">Continue as guest</Link>
   </section>:<>
    <section className="account-intro player-hub-identity"><div><p className="orbit-eyebrow">PLAYER ACCOUNT · EMAIL VERIFIED</p><div className="profile-identity-heading"><CountryFlag country={profile.country}/><ProfileAvatar avatar={profile.avatar} handle={profile.handle}/><TitleBadge title={profile.title}/><PlayerHandle handle={profile.handle}/></div><p>Choose a ranked game, review your matches, and manage your account.</p></div></section>
    <HubTabs prefix="account" label="Account sections" tabs={accountTabs} active={active} onSelect={select}/>
    <HubPanel prefix="account" id="play" active={active}>
    <div className="rating-grid">{profile.ratings.map(r=><article key={r.category}><span>{categoryNames[r.category]}</span><strong>{r.elo}</strong><small>{r.played} rated · {r.wins} W / {r.draws} D / {r.losses} L</small></article>)}</div>
    <div className="account-panels"><section className="account-panel"><h2>Ranked play</h2><p>Match with registered players in a separate queue. Blitz 3+0 and 3+2 share a rating category. Text chat with safety controls; no video or audio.</p>
     <div className="public-formats" role="group" aria-label="Ranked time format">{(Object.entries(timeFormats) as [TimeFormat,(typeof timeFormats)[TimeFormat]][]).map(([id,f])=><button key={id} aria-pressed={id===format} onClick={()=>setFormat(id)}><strong>{f.label}</strong><span>{f.time}</span></button>)}</div>
     <Link className="orbit-cta orbit-cta--primary" href={'/play?mode=ranked&format='+format}>Play ranked</Link></section>
    <section className="account-panel"><span className="orbit-eyebrow">PLANNED</span><h2>Social chess</h2><p>Camera, microphone and chat with other signed-in players. Public access will follow a controlled media and safety pilot.</p><button className="orbit-cta" disabled>Coming later</button></section></div>
    </HubPanel>
    <HubPanel prefix="account" id="settings" active={active}>{active==='settings'&&profile.title!==undefined&&<TitlePanel token={token.current} onTitle={title=>setProfile(old=>old?{...old,title}:old)}/>}{profile.avatar===undefined?<CountrySetting country={profile.country} token={token.current} onSaved={country=>setProfile(old=>old?{...old,country}:old)}/>:<ProfileIdentitySetting country={profile.country} avatar={profile.avatar} handle={profile.handle} token={token.current} onSaved={identity=>setProfile(old=>old?{...old,...identity}:old)}/>}

    <section className="account-panel player-overview-actions"><div><h2>Board and avatar appearance</h2><p>Personalize your board, pieces and local avatar.</p></div><Link className="orbit-cta" href="/dashboard?tab=appearance">Appearance settings</Link></section>
    <section className="account-panel player-overview-actions"><div><h2>Profile privacy</h2><p>Control your public profile, game history and online status.</p></div><Link className="orbit-cta" href="/dashboard?tab=privacy">Privacy settings</Link></section>
    {profile.blockedPlayers!==undefined&&<section className="account-panel account-blocks"><h2>Blocked players</h2><p>Blocked players cannot message you or be matched with you.</p>{profile.chatSuspended&&<p className="account-hint">Your chat access is suspended. Chess remains available.</p>}{profile.blockedPlayers.length?<ul>{profile.blockedPlayers.map(name=><li key={name}><strong>{name}</strong><button className="orbit-cta" disabled={busy} onClick={()=>{setBusy(true);setError('');void accountUnblock(token.current,name).then(result=>setProfile(old=>old?{...old,blockedPlayers:result.blockedPlayers}:old)).catch(report).finally(()=>setBusy(false));}}>Unblock</button></li>)}</ul>:<p className="account-empty">No blocked players.</p>}</section>}
    {googleAvailable&&<section className="account-panel"><h2>Account security</h2>{profile.googleLinked?<p>Google account linked. You can use Google or your OrbitChess password to sign in.</p>:<><p>Link your Google account using the same verified email address. Your username, ratings and game history stay unchanged.</p><GoogleAction intent="link" token={token.current} disabled={busy} onError={report}/></>}</section>}
    </HubPanel>
    <HubPanel prefix="account" id="history" active={active}>
    <section className="account-panel account-history"><div className="account-history-heading"><div><h2>Game history</h2><p>Review a saved match and analyze it with Stockfish anytime.</p></div><button className="orbit-cta" disabled={busy} onClick={()=>{setBusy(true);void load(token.current).catch(report).finally(()=>setBusy(false));}}>Refresh</button></div>
     {games.length?<div className="account-game-list">{games.map(g=><SavedMatchRow key={g.id} game={g}/>)}</div>:<p className="account-empty">No saved games yet. Start a ranked match to build your history.</p>}
     {nextOffset!==null&&<button className="orbit-cta" onClick={()=>void next()} disabled={busy}>Load more</button>}
    </section>
    </HubPanel>
   </>}
 </main>;
}
