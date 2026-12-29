/** A bounded single-process guest queue for the loopback-only development stack.
 * Synchronous mutations guarantee that a ticket cannot be assigned twice.
 * This is not suitable for multiple web replicas or public matchmaking.
 */
export type QueueStatus =
  | { status: 'waiting' }
  | { status: 'preparing'; role: 'host' | 'guest'; roomId: string }
  | { status: 'matched'; role: 'host' | 'guest'; roomId: string }
  | { status: 'expired' | 'cancelled' | 'duplicate' | 'busy' };

type Pair = { host: string; guest: string; roomId: string; createdAt: number; readyAt?: number };
type Entry = { token: string; userId: string; joinedAt: number; seenAt: number; pair?: Pair };

export function createQueue({
  now = Date.now,
  newRoomId,
  waitMs = 120_000,
  leaseMs = 15_000,
  prepareMs = 30_000,
  matchedMs = 60_000,
  capacity = 128,
}: {
  now?: () => number;
  newRoomId: () => string;
  waitMs?: number;
  leaseMs?: number;
  prepareMs?: number;
  matchedMs?: number;
  capacity?: number;
}) {
  const entries = new Map<string, Entry>();
  const cancelled = new Map<string, number>();

  function remove(entry: Entry) {
    entries.delete(entry.token);
    if (entry.pair && entry.pair.readyAt === undefined) {
      const other = entries.get(entry.pair.host === entry.token ? entry.pair.guest : entry.pair.host);
      if (other?.pair === entry.pair) other.pair = undefined;
    }
  }

  function sweep() {
    const t = now();
    for (const [token, until] of cancelled) {
      if (until <= t) cancelled.delete(token);
    }
    for (const entry of entries.values()) {
      const pair = entry.pair;
      if (pair?.readyAt !== undefined) {
        if (t - pair.readyAt >= matchedMs) remove(entry);
      } else if (t - entry.joinedAt >= waitMs || t - entry.seenAt >= leaseMs) {
        remove(entry);
      } else if (pair && t - pair.createdAt >= prepareMs) {
        // A room never became ready: expire both tickets; a new attempt is explicit.
        const other = entries.get(pair.host === entry.token ? pair.guest : pair.host);
        remove(entry);
        if (other) remove(other);
      }
    }
  }

  function pairWaiting() {
    const waiting = [...entries.values()].filter(e => !e.pair);
    while (waiting.length >= 2) {
      const host = waiting.shift()!;
      const guest = waiting.shift()!;
      const pair: Pair = { host: host.token, guest: guest.token, roomId: newRoomId(), createdAt: now() };
      host.pair = pair;
      guest.pair = pair;
    }
  }

  function status(entry: Entry): QueueStatus {
    if (!entry.pair) return { status: 'waiting' };
    return {
      status: entry.pair.readyAt === undefined ? 'preparing' : 'matched',
      role: entry.token === entry.pair.host ? 'host' : 'guest',
      roomId: entry.pair.roomId,
    };
  }

  function join(token: string, userId: string): QueueStatus {
    sweep();
    if (cancelled.has(token)) return { status: 'cancelled' };
    const entry = entries.get(token);
    if (entry) {
      if (entry.userId !== userId) return { status: 'duplicate' };
      entry.seenAt = now();
      pairWaiting();
      return status(entry);
    }
    if ([...entries.values()].some(e => e.userId === userId)) return { status: 'duplicate' };
    if (entries.size >= capacity) return { status: 'busy' };
    const t = now();
    const next = { token, userId, joinedAt: t, seenAt: t };
    entries.set(token, next);
    pairWaiting();
    return status(next);
  }

  function poll(token: string, userId: string): QueueStatus {
    sweep();
    const entry = entries.get(token);
    if (!entry || entry.userId !== userId) return { status: 'expired' };
    entry.seenAt = now();
    pairWaiting();
    return status(entry);
  }

  function ready(token: string, userId: string, roomId: string): QueueStatus {
    sweep();
    const entry = entries.get(token);
    if (!entry || entry.userId !== userId) return { status: 'expired' };
    entry.seenAt = now();
    const pair = entry.pair;
    // A cancelled/reassigned pair's late ready request cannot advance a new pair.
    if (pair?.host === token && pair.roomId === roomId && pair.readyAt === undefined) {
      pair.readyAt = now();
    }
    return status(entry);
  }

  function cancel(token: string, userId: string): QueueStatus {
    sweep();
    const entry = entries.get(token);
    if (entry && entry.userId !== userId) return { status: 'expired' };
    if (entry?.pair?.readyAt !== undefined) return status(entry);
    if (entry) remove(entry);
    // Prevent a late in-flight join from resurrecting a cancelled ticket.
    if (cancelled.size >= capacity * 2) {
      const oldest = cancelled.keys().next().value;
      if (oldest !== undefined) cancelled.delete(oldest);
    }
    cancelled.set(token, now() + waitMs);
    pairWaiting();
    return { status: 'cancelled' };
  }

  return { join, poll, ready, cancel };
}
