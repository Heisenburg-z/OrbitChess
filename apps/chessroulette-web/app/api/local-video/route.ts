import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { isPrivateTestOrigin } from '@app/modules/LocalAccess/origin';
import { createSignalHub, type Signal, type SignalStatus } from '@app/modules/LocalVideo/signaling';
import { privateTurnConfiguration } from '@app/modules/LocalVideo/turn';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const globals = globalThis as typeof globalThis & {
  orbitVideoHub?: ReturnType<typeof createSignalHub>;
};
const hub = () => (globals.orbitVideoHub ??= createSignalHub({ newCallId: randomUUID }));
const json = (value: unknown, status = 200) =>
  NextResponse.json(value, { status, headers: { 'Cache-Control': 'no-store' } });

const enabled = () => process.env.NEXT_PUBLIC_ENV === 'local-dev' &&
  process.env.ORBITCHESS_LOCAL_VIDEO === 'true' &&
  process.env.NEXT_PUBLIC_LOCAL_VIDEO === 'true' &&
  process.env.NEXT_PUBLIC_CAMERA_ON !== 'true';



const idPattern = /^[a-z0-9_-]{1,100}$/i;
const tokenPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function asObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

function parseSignal(value: unknown): Signal | null {
  const obj = asObject(value);
  if (!obj) return null;
  if ((obj.type === 'offer' || obj.type === 'answer') &&
      typeof obj.sdp === 'string' && obj.sdp.length > 0 && obj.sdp.length <= 24000) {
    return { type: obj.type, sdp: obj.sdp };
  }
  if (obj.type === 'candidate') {
    const c = asObject(obj.candidate);
    if (c && typeof c.candidate === 'string' && c.candidate.length <= 4000 &&
        (c.sdpMid === null || (typeof c.sdpMid === 'string' && c.sdpMid.length <= 128)) &&
        (c.sdpMLineIndex === null || (typeof c.sdpMLineIndex === 'number' && Number.isInteger(c.sdpMLineIndex) && c.sdpMLineIndex >= 0 && c.sdpMLineIndex <= 32)) &&
        (c.usernameFragment === undefined || c.usernameFragment === null || (typeof c.usernameFragment === 'string' && c.usernameFragment.length <= 256))) {
      return { type: 'candidate', candidate: {
        candidate: c.candidate, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex,
        usernameFragment: c.usernameFragment,
      } };
    }
  }
  return null;
}

async function getOpponent(roomId: string, userId: string): Promise<string | null> {
  const base = process.env.MOVEX_INTERNAL_ENDPOINT_URL || 'http://127.0.0.1:3333';
  try {
    const response = await fetch(`${base}/api/resources/room:${encodeURIComponent(roomId)}/state`, {
      cache: 'no-store', signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const [room] = await response.json();
    const match = room?.activity?.activityType === 'meetup' && room.activity.activityState?.match;
    const a = match?.challenger?.id;
    const b = match?.challengee?.id;
    if (typeof a !== 'string' || typeof b !== 'string' || a === b) return null;
    return userId === a ? b : userId === b ? a : null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  if (!enabled()) return json({ error: 'Local video unavailable' }, 404);
  if (!isPrivateTestOrigin(req.headers.get('origin'), process.env.ORBITCHESS_PHONE_ORIGIN, process.env.ORBITCHESS_HOSTED_FRONTEND_ORIGIN)) return json({ error: 'Private test origin required' }, 403);
  if (Number(req.headers.get('content-length') || 0) > 32768) return json({ error: 'Request too large' }, 413);
  let body: Record<string, unknown> | null;
  try {
    const raw = await req.text();
    if (raw.length > 32768) return json({ error: 'Request too large' }, 413);
    body = asObject(JSON.parse(raw));
  } catch {
    body = null;
  }
  if (!body) return json({ error: 'Invalid request' }, 400);
  const { action, roomId, userId, token } = body;
  if (typeof roomId !== 'string' || !idPattern.test(roomId) ||
      typeof userId !== 'string' || !idPattern.test(userId) ||
      typeof token !== 'string' || !tokenPattern.test(token)) {
    return json({ error: 'Invalid video ticket' }, 400);
  }
  const identity = { roomId, userId, token };
  // Leave must work even if Movex has already lost the chess room.
  if (action === 'leave') return json(hub().leave(identity));
  // Every request checks the exact two chess participants. The local sandbox
  // still has no real account authentication; never expose this endpoint.
  const opponent = await getOpponent(roomId, userId);
  if (!opponent) {
    hub().leave(identity);
    return json({ status: 'closed' }, 403);
  }
  // Relay mode is explicit and local-only. If configured incorrectly, fail
  // closed instead of falling back to a direct connection unexpectedly.
  const relayEnabled = process.env.ORBITCHESS_PRIVATE_TURN === 'true';
  const rtcConfig = relayEnabled ? privateTurnConfiguration(
    process.env.ORBITCHESS_TURN_IP, process.env.ORBITCHESS_TURN_SECRET, token
  ) : null;
  if (relayEnabled && !rtcConfig) return json({ error: 'Private relay is not configured; run configure-relay.sh.' }, 503);
  const withRelay = (state: SignalStatus) => json(
    state.status === 'ready' && rtcConfig ? { ...state, rtcConfig } : state
  );
  // TURN credentials are issued only after both exact room participants
  // explicitly joined the video call, never on the homepage or preview.
  if (action === 'join') return withRelay(hub().join(identity, opponent));
  if (action === 'poll' && typeof body.after === 'number' &&
      Number.isSafeInteger(body.after) && body.after >= 0) {
    return withRelay(hub().poll(identity, body.after));
  }
  if (action === 'signal' && typeof body.callId === 'string' && tokenPattern.test(body.callId)) {
    const signal = parseSignal(body.signal);
    if (signal) return json(hub().send(identity, body.callId, signal));
  }
  return json({ error: 'Invalid action' }, 400);
}
