'use client';

import { orbitApiUrl } from '@app/modules/LocalAccess/hostedClient';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMovexClient, useMovexResourceType } from 'movex-react';
import movexConfig from '@app/movex.config';
import { initialRoomState } from '@app/modules/Room/movex';
import { links } from '@app/modules/Room/links';
import type { QueueStatus } from './queue';

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function withTimeout<T>(operation: PromiseLike<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('The chess room did not start. Please retry.')), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function command(action: string, token: string, userId: string, roomId?: string): Promise<QueueStatus> {
  const result = await fetch(orbitApiUrl('/api/matchmaking'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, token, userId, roomId }),
    cache: 'no-store',
    keepalive: action === 'cancel',
    signal: action === 'cancel' ? undefined : AbortSignal.timeout(10_000),
  });
  if (!result.ok) throw new Error('Matchmaking is unavailable. Please retry.');
  return result.json();
}

export function QuickMatch() {
  const router = useRouter();
  const userId = useMovexClient(movexConfig)?.id;
  const urlUserId = useSearchParams().get('userId');
  const roomResource = useMovexResourceType(movexConfig, 'room');
  const resourceRef = useRef(roomResource);
  resourceRef.current = roomResource;
  // Start only after the guest's URL identity is committed and Movex is ready.
  const available = Boolean(roomResource && urlUserId && userId === urlUserId);
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState('Connecting to the chess server…');
  const [failed, setFailed] = useState(false);
  const stopRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (available && userId) return;
    const timer = setTimeout(() => {
      setFailed(true);
      setPhase('Could not connect to the chess server. Check that Movex is running and retry.');
    }, 15_000);
    return () => clearTimeout(timer);
  }, [available, userId]);

  useEffect(() => {
    if (!available || !userId) return;
    const token = crypto.randomUUID();
    let active = true;
    let matched = false;
    const cancel = () => {
      if (!active) return;
      active = false;
      if (!matched) void command('cancel', token, userId).catch(() => undefined);
    };
    stopRef.current = cancel;
    setFailed(false);
    setPhase('Searching for an opponent…');

    async function run() {
      // Join only once per ticket. Polling renews the waiting lease.
      let state = await command('join', token, userId!);
      while (active) {
        if (state.status === 'matched') {
          matched = true;
          setPhase('Opponent found! Opening your match…');
          router.replace(links.getRoomLink({
            id: state.roomId, activity: 'meetup', userId: userId!,
            ...(state.role === 'host' ? { star: '1' } : {}),
            quick: '1',
          }));
          return;
        }
        if (state.status === 'preparing') {
          setPhase('Opponent found. Preparing your board…');
          if (state.role === 'host') {
            const room = resourceRef.current;
            if (!room) throw new Error('Chess server disconnected. Please retry.');
            await withTimeout(room.create({
              ...initialRoomState,
              activity: {
                activityType: 'meetup',
                activityState: { participantsById: {}, match: null },
              },
            }, state.roomId).resolveUnwrap(), 8_000);
            if (!active) return;
            state = await command('ready', token, userId!, state.roomId);
            continue;
          }
        } else if (state.status === 'waiting') {
          setPhase('Searching for an opponent…');
        } else {
          const reason = state.status === 'duplicate'
            ? 'This guest is already searching. Open a separate browser profile.'
            : state.status === 'busy'
            ? 'The local queue is full. Please retry.'
            : 'Search ended. Try finding another opponent.';
          throw new Error(reason);
        }
        await delay(800);
        if (!active) return;
        state = await command('poll', token, userId!);
      }
    }

    void run().catch(error => {
      if (!active) return;
      cancel();
      setFailed(true);
      setPhase(error instanceof Error ? error.message : 'Could not find an opponent. Please retry.');
    });
    // A page closed while waiting is eventually removed by the server lease even if this request is lost.
    window.addEventListener('pagehide', cancel);
    return () => {
      window.removeEventListener('pagehide', cancel);
      cancel();
    };
  }, [available, userId, router, attempt]);

  const retry = () => {
    if (!available || !userId) {
      window.location.reload();
      return;
    }
    setAttempt(v => v + 1);
  };

  const leave = () => {
    stopRef.current();
    router.push('/');
  };

  return (
    <main className="min-h-screen grid place-items-center px-5 py-12">
      <section className="w-full max-w-lg rounded-3xl border border-slate-600 bg-slate-900 p-8 text-center shadow-xl">
        <p className="text-sm font-bold uppercase tracking-widest text-emerald-400">OrbitChess · Local test</p>
        <h1 className="mt-4 text-3xl font-bold text-white">Find an opponent</h1>
        <p className="mt-3 text-slate-300">Two players, one shared board. Cameras are off.</p>
        {!failed && <div aria-hidden className="mx-auto my-8 h-12 w-12 motion-safe:animate-spin rounded-full border-4 border-slate-700 border-t-emerald-400" />}
        <p role="status" aria-live="polite" className="my-6 text-lg font-medium text-white">{phase}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <button type="button" onClick={leave} className="rounded-lg border border-slate-500 px-5 py-3 font-medium text-white">Cancel search</button>
          {failed && <button type="button" onClick={retry} className="rounded-lg bg-emerald-400 px-5 py-3 font-semibold text-slate-950">Try again</button>}
        </div>
        <Link href={links.getOnDemandRoomCreationLink({ activity: 'meetup', star: '1' })} onClick={() => stopRef.current()} className="mt-6 inline-block text-sm underline text-slate-300">Play privately with a friend</Link>
      </section>
    </main>
  );
}
