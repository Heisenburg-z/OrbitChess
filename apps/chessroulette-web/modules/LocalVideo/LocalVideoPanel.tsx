'use client';

import { useEffect, useRef, useState } from 'react';
import type { Signal, SignalStatus } from './signaling';

type Kind = 'video' | 'audio';
type Phase = 'idle' | 'waiting' | 'connecting' | 'connected';
type Session = { token: string; after: number; callId?: string; role?: 'offerer' | 'answerer'; pendingCandidates: RTCIceCandidateInit[]; connectTimer?: ReturnType<typeof setTimeout> };
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function PlayerVideo({ stream, muted, label }: { stream: MediaStream; muted: boolean; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (element) {
      element.srcObject = stream;
      void element.play().catch(() => undefined);
    }
    return () => { if (element) element.srcObject = null; };
  }, [stream]);
  return (
    <div className="relative overflow-hidden rounded-xl bg-black">
      <video ref={ref} aria-label={label} autoPlay playsInline muted={muted}
        controls={!muted} className="aspect-video w-full object-cover" />
      <span className="absolute left-2 top-2 rounded bg-black/70 px-2 py-1 text-xs text-white">{label}</span>
    </div>
  );
}

export function LocalVideoPanel({ roomId, userId }: { roomId: string; userId: string }) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const tracks = useRef<Partial<Record<Kind, MediaStreamTrack>>>({});
  const senders = useRef<Partial<Record<Kind, RTCRtpSender>>>({});
  const pc = useRef<RTCPeerConnection | null>(null);
  const remoteTracks = useRef<MediaStreamTrack[]>([]);
  const sessionRef = useRef<Session | null>(null);
  const generation = useRef(0);
  const mounted = useRef(false);
  const busy = useRef(false);
  const cameraOn = Boolean(local?.getVideoTracks().length);
  const micOn = Boolean(local?.getAudioTracks().length);
  const inCall = phase !== 'idle';

  function active(session: Session) {
    return mounted.current && sessionRef.current === session;
  }

  async function command(session: Session, action: string, signal?: Signal): Promise<SignalStatus> {
    const response = await fetch('/api/local-video', {
      method: 'POST', cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, roomId, userId, token: session.token,
        after: session.after, callId: session.callId, signal }),
      keepalive: action === 'leave',
      signal: action === 'leave' ? undefined : AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error('The private video service is unavailable.');
    return response.json();
  }

  function refreshLocal() {
    const selected = Object.values(tracks.current).filter((t): t is MediaStreamTrack => !!t && t.readyState === 'live');
    if (mounted.current) setLocal(selected.length ? new MediaStream(selected) : null);
  }

  function dispose(message = '', update = true) {
    generation.current++;
    const session = sessionRef.current;
    sessionRef.current = null;
    if (session?.connectTimer) clearTimeout(session.connectTimer);
    const connection = pc.current;
    pc.current = null;
    if (connection) {
      connection.ontrack = null;
      connection.onicecandidate = null;
      connection.onconnectionstatechange = null;
      connection.close();
    }
    senders.current = {};
    for (const track of Object.values(tracks.current)) track?.stop();
    tracks.current = {};
    remoteTracks.current = [];
    busy.current = false;
    // Keepalive is best-effort; the server lease also ends abandoned calls.
    if (session) void command(session, 'leave').catch(() => undefined);
    if (mounted.current && update) {
      setLocal(null);
      setRemote(null);
      setPhase('idle');
      setPending(false);
      setNotice(message);
    }
  }

  useEffect(() => {
    mounted.current = true;
    const leavePage = () => dispose('', false);
    const restorePage = (event: PageTransitionEvent) => { if (event.persisted) dispose('Video stopped when you left this page.'); };
    window.addEventListener('pagehide', leavePage);
    window.addEventListener('pageshow', restorePage);
    return () => {
      mounted.current = false;
      window.removeEventListener('pagehide', leavePage);
      window.removeEventListener('pageshow', restorePage);
      dispose('', false);
    };
    // The parent keys this component by chess room and player.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, userId]);

  async function toggle(kind: Kind) {
    const existing = tracks.current[kind];
    if (existing) {
      // Stop the device, not just the transmitted track. Re-enable requires a click.
      delete tracks.current[kind];
      existing.stop();
      refreshLocal();
      try { await senders.current[kind]?.replaceTrack(null); }
      catch { if (sessionRef.current) dispose('Video connection ended. You can try again.'); }
      return;
    }
    if (busy.current) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setNotice('Camera and mic require a secure HTTPS page or localhost.');
      return;
    }
    busy.current = true;
    setPending(true);
    setNotice('');
    const requestedGeneration = generation.current;
    try {
      // This is the only getUserMedia call, reached only from an explicit button.
      const stream = await navigator.mediaDevices.getUserMedia({
        video: kind === 'video', audio: kind === 'audio',
      });
      if (!mounted.current || requestedGeneration !== generation.current) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      const track = stream.getTracks().find(t => t.kind === kind);
      if (!track) throw new Error('Device did not provide a track.');
      stream.getTracks().filter(t => t !== track).forEach(t => t.stop());
      tracks.current[kind] = track;
      track.addEventListener('ended', () => {
        if (tracks.current[kind] === track) {
          delete tracks.current[kind];
          void senders.current[kind]?.replaceTrack(null).catch(() => undefined);
          refreshLocal();
        }
      }, { once: true });
      refreshLocal();
      await senders.current[kind]?.replaceTrack(track);
    } catch {
      if (mounted.current && requestedGeneration === generation.current) {
        // If a track was obtained but could not be attached, do not leave the device running.
        tracks.current[kind]?.stop();
        delete tracks.current[kind];
        refreshLocal();
        setNotice(kind === 'video' ? 'Camera unavailable or permission denied. You can still join without video.' :
          'Microphone unavailable or permission denied. You can still play.');
      }
    } finally {
      if (mounted.current && requestedGeneration === generation.current) {
        busy.current = false;
        setPending(false);
      }
    }
  }

  function fail(session: Session, message: string) {
    if (active(session)) dispose(message);
  }

  async function sendSignal(session: Session, signal: Signal) {
    if (!active(session)) return;
    const result = await command(session, 'signal', signal);
    if (result.status !== 'ok') throw new Error('Video signaling ended.');
  }

  async function attachTracks(connection: RTCPeerConnection) {
    for (const transceiver of connection.getTransceivers()) {
      const kind = transceiver.receiver.track.kind as Kind;
      if (kind !== 'video' && kind !== 'audio') continue;
      transceiver.direction = 'sendrecv';
      senders.current[kind] = transceiver.sender;
      await transceiver.sender.replaceTrack(tracks.current[kind] ?? null);
    }
  }

  async function openPeer(session: Session, role: 'offerer' | 'answerer') {
    if (!active(session)) return;
    // No third-party STUN/TURN server. This test uses a trusted local network.
    const connection = new RTCPeerConnection({ iceServers: [], bundlePolicy: 'max-bundle' });
    pc.current = connection;
    setPhase('connecting');
    session.connectTimer = setTimeout(() => fail(session, 'Direct video could not connect. Keep both devices on the same Wi-Fi; chess is still available.'), 30000);
    connection.onconnectionstatechange = () => {
      if (!active(session)) return;
      if (connection.connectionState === 'connected') {
        if (session.connectTimer) clearTimeout(session.connectTimer);
        setPhase('connected');
      }
      if (['failed', 'disconnected', 'closed'].includes(connection.connectionState)) {
        fail(session, 'Video connection ended. Chess is still available.');
      }
    };
    connection.ontrack = event => {
      if (!active(session)) return;
      if (!remoteTracks.current.includes(event.track)) {
        remoteTracks.current.push(event.track);
        setRemote(new MediaStream(remoteTracks.current));
      }
    };
    connection.onicecandidate = event => {
      if (!event.candidate || !active(session)) return;
      const c = event.candidate.toJSON();
      void sendSignal(session, { type: 'candidate', candidate: {
        candidate: c.candidate ?? '', sdpMid: c.sdpMid ?? null,
        sdpMLineIndex: c.sdpMLineIndex ?? null, usernameFragment: c.usernameFragment ?? null,
      } }).catch(() => fail(session, 'Could not exchange video connection details.'));
    };
    if (role === 'offerer') {
      connection.addTransceiver('video', { direction: 'sendrecv' });
      connection.addTransceiver('audio', { direction: 'sendrecv' });
      await attachTracks(connection);
      const offer = await connection.createOffer();
      await connection.setLocalDescription(offer);
      if (connection.localDescription?.sdp) {
        await sendSignal(session, { type: 'offer', sdp: connection.localDescription.sdp });
      }
    }
  }

  async function receive(session: Session, signal: Signal) {
    const connection = pc.current;
    if (!connection || !active(session)) return;
    if (signal.type === 'candidate') {
      if (!connection.remoteDescription) session.pendingCandidates.push(signal.candidate);
      else await connection.addIceCandidate(signal.candidate);
      return;
    }
    if (signal.type === 'offer' && session.role !== 'answerer') throw new Error('Unexpected video offer');
    if (signal.type === 'answer' && session.role !== 'offerer') throw new Error('Unexpected video answer');
    await connection.setRemoteDescription({ type: signal.type, sdp: signal.sdp });
    for (const candidate of session.pendingCandidates.splice(0)) await connection.addIceCandidate(candidate);
    if (signal.type === 'offer') {
      await attachTracks(connection);
      const answer = await connection.createAnswer();
      await connection.setLocalDescription(answer);
      if (connection.localDescription?.sdp) {
        await sendSignal(session, { type: 'answer', sdp: connection.localDescription.sdp });
      }
    }
  }

  function join() {
    if (sessionRef.current || busy.current) return;
    if (!window.isSecureContext || typeof RTCPeerConnection === 'undefined') {
      setNotice('Video calls require a supported browser on HTTPS or localhost.');
      return;
    }
    const session: Session = { token: crypto.randomUUID(), after: 0, pendingCandidates: [] };
    sessionRef.current = session;
    setNotice('');
    setPhase('waiting');
    void (async () => {
      let state = await command(session, 'join');
      while (active(session)) {
        if (state.status === 'ready') {
          if (!session.callId) {
            session.callId = state.callId;
            session.role = state.role;
            await openPeer(session, state.role);
          }
          if (state.callId !== session.callId) throw new Error('Video call changed.');
          for (const message of state.messages) {
            if (!active(session)) return;
            if (message.seq <= session.after) continue;
            await receive(session, message.signal);
            session.after = message.seq;
          }
        } else if (state.status !== 'waiting') {
          throw new Error(state.status === 'busy' ? 'This player already has an active video call.' :
            'The other player left or the search ended. Join again if you both want video.');
        }
        await pause(500);
        if (!active(session)) return;
        state = await command(session, 'poll');
      }
    })().catch(error => fail(session, error instanceof Error ? error.message : 'Video unavailable. Chess is still available.'));
  }

  return (
    <section className="rounded-xl border border-slate-600 bg-slate-900 p-3 flex flex-col gap-3" aria-label="Private video call">
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">Private video · test</p>
        <h2 className="font-semibold text-white">Video with your opponent</h2>
        <p className="text-xs text-slate-300">Camera and microphone are off by default. Preview locally, then join only if you want to share. You can also join without devices.</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {local && cameraOn ? <PlayerVideo stream={local} muted label="Your preview" /> :
          <div className="aspect-video rounded-xl bg-slate-800 grid place-items-center text-xs text-slate-300">Your camera is off</div>}
        {remote ? <PlayerVideo stream={remote} muted={false} label="Opponent" /> :
          <div className="aspect-video rounded-xl bg-slate-800 grid place-items-center text-xs text-slate-300">Opponent video off</div>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={() => void toggle('video')}
          className="rounded-lg border border-slate-500 px-3 py-2 text-xs text-white disabled:opacity-50">
          {cameraOn ? 'Turn camera off' : 'Preview camera'}
        </button>
        <button type="button" disabled={pending} onClick={() => void toggle('audio')}
          className="rounded-lg border border-slate-500 px-3 py-2 text-xs text-white disabled:opacity-50">
          {micOn ? 'Mute microphone' : 'Enable microphone'}
        </button>
      </div>
      <p role="status" aria-live="polite" className="text-sm text-slate-200">
        {phase === 'waiting' ? 'Waiting for your opponent to join video…' :
          phase === 'connecting' ? 'Connecting video…' :
          phase === 'connected' ? 'Video connected' : 'Not sharing any media'}
      </p>
      {notice && <p role="alert" className="text-xs text-amber-300">{notice}</p>}
      {inCall ? (
        <button type="button" onClick={() => dispose('Video ended. Camera and microphone released.')}
          className="rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white">Leave video</button>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={pending} onClick={join}
            className="rounded-lg bg-emerald-400 px-3 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50">
            {cameraOn || micOn ? 'Join video call' : 'Join without camera or mic'}
          </button>
          {(local || pending) && <button type="button" onClick={() => dispose('Preview stopped.')}
            className="rounded-lg border border-slate-500 px-3 py-2 text-sm text-white">Stop preview</button>}
        </div>
      )}
    </section>
  );
}
