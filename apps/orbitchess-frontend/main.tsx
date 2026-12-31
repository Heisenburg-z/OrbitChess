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
import { VideoChess } from './public/VideoChess';
import { BotArenaPage } from './public/BotArenaPage';
import { BotGame } from './public/BotGame';
import { readPractice } from './public/practicePosition';
import { AccountPage } from './public/AccountPage';
import { AppearanceProvider } from './public/Appearance';
import { PublicGame } from './public/PublicGame';
import { HomeLobby } from './public/HomeLobby';
import { PuzzlesPage } from './public/PuzzlesPage';
import { OpeningLab } from './public/OpeningLab';
import { StudyRoom } from './public/StudyRoom';
import { PlayerDirectory } from './public/PlayerDirectory';
import { LeaderboardPage } from './public/LeaderboardPage';
import { PlayerDashboardExtras } from './public/PlayerDashboardExtras';
import { checkPublicHealth, publicApi, parseFormat, type TimeFormat } from './public/publicClient';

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
  const [publicReady,setPublicReady]=useState<boolean|null>(null);
  const [timeFormat,setTimeFormat]=useState<TimeFormat>('rapid');
  useEffect(()=>{if(!publicApi||path!=='/')return;let active=true;setPublicReady(null);const check=()=>void checkPublicHealth(timeFormat).then(ok=>{if(active)setPublicReady(ok)});check();const timer=setInterval(check,30000);return()=>{active=false;clearInterval(timer);};},[path,timeFormat]);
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
  if(path==='/video')return <VideoChess/>;
  if(path==='/arena')return <BotArenaPage/>;
  if(path==='/puzzles')return <PuzzlesPage/>;
  if(path==='/openings')return <OpeningLab/>;
  if(path==='/study')return <StudyRoom/>;
  if(path==='/account')return <AccountPage/>;
  if(path==='/dashboard')return <PlayerDashboardExtras/>;
  if(path==='/leaderboard')return <LeaderboardPage/>;
  if(path==='/players')return <PlayerDirectory key="directory"/>;
  const player=path.match(/^\/players\/([a-zA-Z0-9_]{3,24})$/);
  if(player)return <PlayerDirectory key={player[1].toLowerCase()} handle={player[1]} against={params.get('vs')??undefined}/>;
  if(path==='/bots'){const practice=params.get('position')==='review'?readPractice():null;return <BotGame key={practice?'position':'standard'} initialMoves={practice?.moves} back={practice?.back}/>;}
  if(path==='/review'){const publicArchive=params.get('public')==='1';return <PublicGame key={'archive:'+publicArchive+':'+params.get('id')} mode="ranked" archiveId={params.get('id')??'invalid'} publicArchive={publicArchive}/>;}
  if(path==='/play'){const mode=params.get('mode')==='ranked'?'ranked':'guest';const attachChallenge=mode==='ranked'&&params.get('challenge')==='1';return <PublicGame key={'play:'+mode+':'+attachChallenge} mode={mode} requestedFormat={parseFormat(params.get('format'))} attachChallenge={attachChallenge}/>;}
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
  const privateTools=<>
    {backend ? <>
      <p className="hosted-status" role="status">{verified?'Private server reached. Ready to connect to a game.':'Private tester mode'}</p>
      <div className="lobby-private-actions">
        <Link className="orbit-cta orbit-cta--primary" href="/room/find">Connect</Link>
        <Link className="orbit-cta" href="/room/new?activity=meetup&star=1">Private match</Link>
        <button type="button" className="orbit-cta" onClick={clear}>Disconnect server</button>
      </div>
    </>:null}
    {!backend && <form onSubmit={connect} className="hosted-form" noValidate>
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
  </>;
  if(path==='/')return <HomeLobby format={timeFormat} onFormat={setTimeFormat} publicAvailable={!!publicApi} publicReady={publicReady} privateOpen={open} onPrivateToggle={setOpen} privateTools={privateTools}/>;
  // Preserve the legacy private-room entry flow for direct room URLs.
  return <div className="orbit-home-shell flex flex-col min-h-full">
    <Header showOnboarding />
    <MainHomeSection hostedAccess={
      <div className="orbit-home__actions hosted-access">
        {!backend&&<><p className="hosted-status" role="status">Configure your authorized private server to open a room.</p>
          <button type="button" className="orbit-cta orbit-cta--primary" onClick={()=>setOpen(v=>!v)} disabled={checking} aria-expanded={open}>Private tester access</button>
          <Link className="orbit-cta" href="/">Return to lobby</Link>
        </>}
        {(backend||open)&&privateTools}
      </div>
    } />
    <Footer />
  </div>;
}
createRoot(document.getElementById('root')!).render(<AppearanceProvider><App /></AppearanceProvider>);
