import React, { useState } from 'react';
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
  function connect(e: React.FormEvent) {
    e.preventDefault();
    try {
      const value = draft.trim().replace(/\/$/, '');
      if (!value) throw new Error('Enter your private server address.');
      configureHostedBackend(value);
      try { sessionStorage.setItem(key, value); } catch {}
      setBackend(value); setError('');
    } catch (err) { setError(err instanceof Error ? err.message : 'Invalid server address.'); }
  }
  function clear() { configureHostedBackend(); try { sessionStorage.removeItem(key); } catch {} setBackend(''); setDraft(''); }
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
        <p className="hosted-status">{backend ? 'Private tester mode' : 'Public multiplayer is in preparation.'}</p>
        {path !== '/' && !backend && <p className="orbit-home__note">Configure your authorized private server to open a room.</p>}
        {backend ? <div>
          <Link className="orbit-cta orbit-cta--primary" href="/room/find">Connect</Link>
          <Link className="orbit-cta" href="/room/new?activity=meetup&star=1">Private match</Link>
          <button type="button" className="orbit-cta" onClick={clear}>Disconnect server</button>
        </div> : <div>
          <button type="button" className="orbit-cta orbit-cta--primary" onClick={() => setOpen(v => !v)} aria-expanded={open}>Private tester access</button>
          <a className="orbit-cta" href="https://github.com/Heisenburg-z/OrbitChess">Explore the project</a>
        </div>}
        {open && !backend && <form onSubmit={connect} className="hosted-form">
          <label htmlFor="server-address">Your private HTTPS server address</label>
          <input id="server-address" type="url" autoComplete="off" spellCheck={false} placeholder="https://device.tailnet.ts.net:8443" value={draft} onChange={e => setDraft(e.target.value)} required />
          <p>Connect Tailscale first. The address stays in this browser session; the public site does not proxy your local server.</p>
          <button className="orbit-cta" type="submit">Use private server</button>
          {error && <p role="alert">{error}</p>}
        </form>}
      </div>
    } />
    <Footer />
  </div>;
}
createRoot(document.getElementById('root')!).render(<App />);
