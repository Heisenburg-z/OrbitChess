import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Header from '@app/components/Header/Header';
import Footer from '@app/components/Footer';
import { MainHomeSection } from '@app/modules/Home/MainHomeSection';
import { MovexProvider } from '@app/providers/MovexProvider';
import { QuickMatch } from '@app/modules/Matchmaking/QuickMatch';
import { RoomContainer } from '@app/modules/Room/RoomContainer';
import { RoomTemplate } from '@app/modules/Room/RoomTemplate';
import { JoinOrCreateRoom } from '@app/modules/Room/components/JoinOrCreateRoom';
import { configureHostedBackend } from '@app/modules/LocalAccess/hostedClient';
import { usePathname, useSearchParams } from './navigation';
import Link from './link';
import { checkPrivateServer, reachabilityError } from './privateAccess';
import { normalizePrivateAddress } from '@app/modules/LocalAccess/origin';
import { BotGame } from './public/BotGame';
import { AccountPage } from './public/AccountPage';
import { PublicGame } from './public/PublicGame';
import { checkPublicHealth, publicApi, parseFormat, timeFormats, type TimeFormat } from './public/publicClient';

const key = 'orbit-private-backend';
const meetupParams = {activity:'meetup'} as const;
function restore() {
  try { const value = sessionStorage.getItem(key) || ''; configureHostedBackend(value || undefined); return value; } catch { return ''; }
}

function App() {
  const path = usePathname().replace(/\/$/, '') || '/';
  const params = useSearchParams();
  const [backend, setBackend] = useState(restore);
  const [draft, setDraft] = useState(backend);
  const [open, setOpen] = useState(!!backend);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [verified, setVerified] = useState(false);
  const [fallback, setFallback] = useState('');
  const pending = useRef(false);
  const [publicReady,setPublicReady]=useState(false);
  const [timeFormat,setTimeFormat]=useState<TimeFormat>('rapid');
  useEffect(()=>{if(!publicApi||path!=='/')return;let active=true;const check=()=>void checkPublicHealth(timeFormat).then(ok=>{if(active)setPublicReady(ok)});check();const timer=setInterval(check,30000);return()=>{active=false;clearInterval(timer);};},[path,timeFormat]);
  async function connect(e: React.FormEvent) {
    e.preventDefault();
    if (pending.current) return;
    setError(''); setFallback('');
    let value: string;
    try {
      value = normalizePrivateAddress(draft, process.env.NEXT_PUBLIC_ORBITCHESS_TEST_HOSTED === 'true');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid server address.');
      return;
    }
    setDraft(value); setChecking(true); pending.current = true;
    try {
      await checkPrivateServer(value);
      configureHostedBackend(value);
      try { sessionStorage.setItem(key, value); } catch {}
      setBackend(value); setVerified(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : reachabilityError);
      setFallback(value);
    } finally {
      pending.current = false; setChecking(false);
    }
  }
  function clear() {
    configureHostedBackend();
    try { sessionStorage.removeItem(key); } catch {}
    setBackend(''); setDraft(''); setVerified(false); setError(''); setFallback('');
  }
  if(path==='/account')return <AccountPage/>;
  if(path==='/bots')return <BotGame/>;
  if(path==='/review')return <PublicGame key={'archive:'+params.get('id')} mode="ranked" archiveId={params.get('id')??'invalid'}/>;
  if(path==='/play'){const mode=params.get('mode')==='ranked'?'ranked':'guest';return <PublicGame key={'play:'+mode} mode={mode} requestedFormat={parseFormat(params.get('format'))}/>;}
  const room = path.match(/^\/room\/a\/meetup\/([a-z0-9_-]{1,100})$/i);
  const join = path.match(/^\/room\/join\/([a-z0-9_-]{1,100})$/i);
  if (backend && (path === '/room/find' || path === '/room/new' || room || join)) {
    return <MovexProvider endpointOverride={backend}>
      {path === '/room/find' ? <QuickMatch /> :
       room ? <RoomTemplate roomId={room[1]} activity="meetup" themeName={params.get('theme') || undefined}>
        <RoomContainer rid={`room:${room[1]}`} activity="meetup" iceServers={[]} />
       </RoomTemplate> :
       join ? <JoinOrCreateRoom mode="join" roomId={join[1]} activityParams={meetupParams} /> :
       <JoinOrCreateRoom mode="create" activityParams={meetupParams} />}
    </MovexProvider>;
  }
  return <div className="orbit-home-shell flex flex-col min-h-full">
    <Header showOnboarding />
    <MainHomeSection hostedAccess={
      <div className="orbit-home__actions hosted-access">
        <p className="hosted-status" role="status">{backend ? (verified ? 'Private server reached. Ready to connect to a game.' : 'Private tester mode') : publicApi ? (publicReady?'Online chess is ready. Choose your time format.':'Timed chess server is offline or updating.') : 'Public multiplayer is in preparation.'}</p>
        {path !== '/' && !backend && <p className="orbit-home__note">Configure your authorized private server to open a room.</p>}
        {path==='/'&&publicApi&&<><div className="public-formats" role="group" aria-label="Time format">{(Object.entries(timeFormats) as [TimeFormat,(typeof timeFormats)[TimeFormat]][]).map(([id,format])=><button key={id} type="button" aria-pressed={timeFormat===id} onClick={()=>setTimeFormat(id)}><strong>{format.label}</strong><span>{format.time}</span></button>)}</div><div className="public-home-action"><Link className="orbit-cta orbit-cta--primary" href={'/play?format='+timeFormat}>Play online</Link><span className="public-home-label">Timed casual chess · no sign-in</span></div><div className="account-home-links"><Link className="orbit-cta account-home-ranked" href="/account"><strong>Ranked chess</strong><small>Sign in · Elo · saved games</small></Link><Link className="orbit-cta account-home-ranked" href="/bots"><strong>Practice bots</strong><small>Stockfish · 5 levels · unrated</small></Link><div className="account-home-social"><strong>Social chess</strong><small>Camera + mic + chat · planned</small></div></div></>}
        {backend ? <div>
          <Link className="orbit-cta orbit-cta--primary" href="/room/find">Connect</Link>
          <Link className="orbit-cta" href="/room/new?activity=meetup&star=1">Private match</Link>
          <button type="button" className="orbit-cta" onClick={clear}>Disconnect server</button>
        </div> : <div>
          <button type="button" className={publicApi?"orbit-cta":"orbit-cta orbit-cta--primary"} onClick={() => { if (!checking) setOpen(v => !v); }} disabled={checking} aria-expanded={open}>Private tester access</button>
          <a className="orbit-cta" href="https://github.com/Heisenburg-z/OrbitChess">Explore the project</a>
        </div>}
        {open && !backend && <form onSubmit={connect} className="hosted-form" noValidate>
          <label htmlFor="server-address">Your private HTTPS server address</label>
          <input id="server-address" type="text" inputMode="url" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} placeholder="https://device.tailnet.ts.net:8443" value={draft} onChange={e => { setDraft(e.target.value); setError(''); setFallback(''); }} disabled={checking} aria-invalid={!!error} aria-describedby="private-server-hint private-server-feedback" />
          <p id="private-server-hint">Connect Tailscale first. The address stays in this browser session; the public site does not proxy your local server.</p>
          <button className="orbit-cta orbit-cta--primary" type="submit" disabled={checking} aria-busy={checking}>{checking ? 'Checking private server…' : 'Use private server'}</button>
          <div id="private-server-feedback" className="hosted-feedback" role="status" aria-live="polite">
            {checking && <p>Connecting to your Ubuntu server. If prompted, allow local network access.</p>}
            {error && <p className="hosted-error" role="alert">{error}</p>}
            {fallback && <a href={fallback} target="_blank" rel="noreferrer">Open your private server directly ↗</a>}
          </div>
        </form>}
      </div>
    } />
    <Footer />
  </div>;
}
createRoot(document.getElementById('root')!).render(<App />);
