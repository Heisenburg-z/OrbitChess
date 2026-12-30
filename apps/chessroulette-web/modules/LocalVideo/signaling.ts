/** Ephemeral, two-player signaling for the loopback-only OrbitChess sandbox.
 * No SDP/candidates are exposed outside the room or retained after a call.
 * This is not a public signaling/authentication service.
 */
export type Signal =
  | { type: 'offer' | 'answer'; sdp: string }
  | { type: 'candidate'; candidate: { candidate: string; sdpMid: string | null; sdpMLineIndex: number | null; usernameFragment?: string | null } };
export type SignalMessage = { seq: number; signal: Signal };
export type SignalStatus =
  | { status: 'waiting' }
  | { status: 'ready'; callId: string; role: 'offerer' | 'answerer'; messages: SignalMessage[]; rtcConfig?: RTCConfiguration }
  | { status: 'closed' | 'busy' | 'full' | 'invalid' }
  | { status: 'ok' };

type Member = { userId: string; token: string; seenAt: number; nextSeq: number; inbox: SignalMessage[] };
type Room = {
  players: readonly [string, string];
  slots: Map<string, Member>;
  startedAt: number;
  callId?: string;
  offerSent: boolean;
  answerSent: boolean;
};
export type Identity = { roomId: string; userId: string; token: string };

export function createSignalHub({
  newCallId,
  now = Date.now,
  leaseMs = 15000,
  waitingMs = 120000,
  maxRooms = 64,
  maxMessages = 128,
}: {
  newCallId: () => string;
  now?: () => number;
  leaseMs?: number;
  waitingMs?: number;
  maxRooms?: number;
  maxMessages?: number;
}) {
  const rooms = new Map<string, Room>();
  const closedTickets = new Map<string, number>();

  function rememberClosed(token: string) {
    if (closedTickets.size >= maxRooms * 8) {
      const oldest = closedTickets.keys().next().value;
      if (oldest !== undefined) closedTickets.delete(oldest);
    }
    closedTickets.set(token, now() + waitingMs);
  }

  function closeRoom(id: string) {
    const room = rooms.get(id);
    for (const member of room?.slots.values() ?? []) rememberClosed(member.token);
    rooms.delete(id);
  }

  function sweep() {
    const t = now();
    for (const [token, until] of closedTickets) if (until <= t) closedTickets.delete(token);
    for (const [id, room] of rooms) {
      if ((!room.callId && t - room.startedAt >= waitingMs) ||
          [...room.slots.values()].some(m => t - m.seenAt >= leaseMs)) {
        closeRoom(id);
      }
    }
  }

  function member(identity: Identity) {
    const room = rooms.get(identity.roomId);
    const slot = room?.slots.get(identity.userId);
    if (!room || !slot || slot.token !== identity.token) return null;
    return { room, slot };
  }

  function view(room: Room, slot: Member, after = 0): SignalStatus {
    if (!room.callId) return { status: 'waiting' };
    // Only discard explicitly acknowledged messages; retries can safely replay them.
    const acknowledged = Math.min(after, slot.nextSeq - 1);
    slot.inbox = slot.inbox.filter(m => m.seq > acknowledged);
    return {
      status: 'ready',
      callId: room.callId,
      role: slot.userId === room.players[0] ? 'offerer' : 'answerer',
      messages: slot.inbox.slice(0, 32),
    };
  }

  function join(identity: Identity, opponentId: string): SignalStatus {
    sweep();
    const { roomId, userId, token } = identity;
    if (!userId || userId === opponentId) return { status: 'invalid' };
    if (closedTickets.has(token)) return { status: 'closed' };
    // A token belongs to a single participant in a single room.
    for (const [id, r] of rooms) {
      for (const m of r.slots.values()) {
        if (m.token === token && (id !== roomId || m.userId !== userId)) return { status: 'invalid' };
      }
    }
    const players = [userId, opponentId].sort() as [string, string];
    let room = rooms.get(roomId);
    if (!room) {
      if (rooms.size >= maxRooms) return { status: 'full' };
      room = { players, slots: new Map(), startedAt: now(), offerSent: false, answerSent: false };
      rooms.set(roomId, room);
    }
    if (room.players[0] !== players[0] || room.players[1] !== players[1]) return { status: 'invalid' };
    const existing = room.slots.get(userId);
    if (existing) {
      if (existing.token !== token) return { status: 'busy' };
      existing.seenAt = now();
      return view(room, existing);
    }
    const slot: Member = { userId, token, seenAt: now(), nextSeq: 1, inbox: [] };
    room.slots.set(userId, slot);
    if (room.slots.size === 2) room.callId = newCallId();
    return view(room, slot);
  }

  function poll(identity: Identity, after: number): SignalStatus {
    sweep();
    const record = member(identity);
    if (!record) return { status: 'closed' };
    record.slot.seenAt = now();
    return view(record.room, record.slot, after);
  }

  function send(identity: Identity, callId: string, signal: Signal): SignalStatus {
    sweep();
    const record = member(identity);
    if (!record || record.room.callId !== callId) return { status: 'closed' };
    const { room, slot } = record;
    const isOfferer = slot.userId === room.players[0];
    // At most one offer and answer, and only from their assigned participants.
    if (signal.type === 'offer' && (!isOfferer || room.offerSent)) return { status: 'invalid' };
    if (signal.type === 'answer' && (isOfferer || !room.offerSent || room.answerSent)) return { status: 'invalid' };
    const recipient = room.slots.get(isOfferer ? room.players[1] : room.players[0]);
    if (!recipient) return { status: 'closed' };
    if (recipient.inbox.length >= maxMessages) {
      // Fail closed, rather than dropping an offer or silently sending old candidates.
      closeRoom(identity.roomId);
      return { status: 'full' };
    }
    if (signal.type === 'offer') room.offerSent = true;
    if (signal.type === 'answer') room.answerSent = true;
    slot.seenAt = now();
    recipient.inbox.push({ seq: recipient.nextSeq++, signal });
    return { status: 'ok' };
  }

  function leave(identity: Identity): SignalStatus {
    sweep();
    // The other player must explicitly start a new call; no auto-reconnect.
    if (member(identity)) closeRoom(identity.roomId);
    else rememberClosed(identity.token);
    return { status: 'closed' };
  }

  return { join, poll, send, leave };
}
