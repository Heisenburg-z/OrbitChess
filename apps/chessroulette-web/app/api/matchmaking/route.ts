import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createQueue, type QueueStatus } from '@app/modules/Matchmaking/queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const localEnabled = () =>
  process.env.NEXT_PUBLIC_ENV === 'local-dev' &&
  process.env.ORBITCHESS_LOCAL_MATCHMAKING === 'true' &&
    process.env.NEXT_PUBLIC_CAMERA_ON !== 'true';

const globalQueue = globalThis as typeof globalThis & {
  orbitLocalQueue?: ReturnType<typeof createQueue>;
};

const queue = () =>
  (globalQueue.orbitLocalQueue ??= createQueue({
    newRoomId: () => 'quick-' + randomUUID(),
  }));

function json(value: unknown, status = 200) {
  return NextResponse.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
}

function isLoopbackOrigin(origin: string | null) {
  if (!origin) return false;
  try {
    const url = new URL(origin);
    return (url.protocol === 'http:' || url.protocol === 'https:') &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
      url.origin === origin;
  } catch {
    return false;
  }
}


async function getMeetupRoom(roomId: string) {
  const base = process.env.MOVEX_INTERNAL_ENDPOINT_URL || 'http://127.0.0.1:3333';
  try {
    const result = await fetch(`${base}/api/resources/room:${encodeURIComponent(roomId)}/state`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!result.ok) return null;
    const [room] = await result.json();
    return room?.activity?.activityType === 'meetup' ? room : null;
  } catch {
    return null;
  }
}


async function expose(state: QueueStatus) {
  if (state.status === 'matched' && state.role === 'guest') {
    // Let the host bind and join before the second browser enters. This also
    // avoids simultaneous initial Movex subscriptions/action reconciliation.
    const room = await getMeetupRoom(state.roomId);
    const participants = Object.values(room?.activity?.activityState?.participantsById || {});
    if (!participants.some(participant =>
      typeof participant === 'object' && participant !== null &&
      'role' in participant && participant.role === 'star'
    )) {
      return json({ ...state, status: 'preparing' });
    }
  }
  return json(state);
}

export async function POST(req: NextRequest) {
  if (!localEnabled()) return json({ error: 'Local matchmaking unavailable' }, 404);
  if (!isLoopbackOrigin(req.headers.get('origin'))) return json({ error: 'Local origin required' }, 403);

  const contentLength = Number(req.headers.get('content-length') || 0);
  if (contentLength > 2048) return json({ error: 'Request too large' }, 413);
  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 2048) return json({ error: 'Request too large' }, 413);
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    body = value as Record<string, unknown>;
  } catch {
    return json({ error: 'Invalid request' }, 400);
  }

  const { action, token, userId, roomId } = body;
  if (typeof token !== 'string' || !/^[0-9a-f-]{36}$/i.test(token) ||
      typeof userId !== 'string' || !/^[a-z0-9_-]{1,80}$/i.test(userId)) {
    return json({ error: 'Invalid guest ticket' }, 400);
  }

  if (action === 'join') return expose(queue().join(token, userId));
  if (action === 'poll') return expose(queue().poll(token, userId));
  if (action === 'cancel') return json(queue().cancel(token, userId));
  if (action === 'ready' && typeof roomId === 'string' && /^quick-[0-9a-f-]{36}$/i.test(roomId)) {
    // The host may navigate only after the created room exists.
    if (!await getMeetupRoom(roomId)) return json({ error: 'Room is not ready' }, 409);
    return expose(queue().ready(token, userId, roomId));
  }
  return json({ error: 'Invalid action' }, 400);
}
