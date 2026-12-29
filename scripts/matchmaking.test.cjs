const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createQueue } = require('../apps/chessroulette-web/modules/Matchmaking/queue.ts');

function fixture(options = {}) {
  let time = 0, rooms = 0;
  const queue = createQueue({ now: () => time, newRoomId: () => 'room-' + ++rooms, ...options });
  return { queue, advance: ms => { time += ms; } };
}
const join = (q, token) => q.join(token, 'guest-' + token);
const poll = (q, token) => q.poll(token, 'guest-' + token);
const cancel = (q, token) => q.cancel(token, 'guest-' + token);
const ready = (q, token, id) => q.ready(token, 'guest-' + token, id);

test('one guest waits; second pairs; guest cannot mark a room ready', () => {
  const { queue: q } = fixture();
  assert.deepEqual(join(q, 'a'), { status: 'waiting' });
  assert.deepEqual(join(q, 'b'), { status: 'preparing', role: 'guest', roomId: 'room-1' });
  assert.deepEqual(poll(q, 'a'), { status: 'preparing', role: 'host', roomId: 'room-1' });
  assert.equal(ready(q, 'b', 'room-1').status, 'preparing');
  assert.equal(ready(q, 'a', 'room-2').status, 'preparing');
  assert.equal(ready(q, 'a', 'room-1').status, 'matched');
  assert.deepEqual(poll(q, 'b'), { status: 'matched', role: 'guest', roomId: 'room-1' });
});
test('four simultaneous joins form disjoint pairs, duplicate tickets remain idempotent', async () => {
  const { queue: q } = fixture();
  await Promise.all(['a','b','c','d'].map(t => Promise.resolve().then(() => join(q, t))));
  assert.equal(poll(q, 'a').roomId, poll(q, 'b').roomId);
  assert.equal(poll(q, 'c').roomId, poll(q, 'd').roomId);
  assert.notEqual(poll(q, 'a').roomId, poll(q, 'c').roomId);
  assert.deepEqual(join(q, 'a'), poll(q, 'a'));
  assert.equal(q.join('other-ticket','guest-a').status, 'duplicate');
  assert.equal(q.poll('a','guest-b').status, 'expired');
});
test('cancel waiting and late join cannot resurrect cancelled ticket', () => {
  const { queue: q } = fixture();
  join(q, 'a');
  assert.equal(cancel(q, 'a').status, 'cancelled');
  assert.equal(join(q, 'a').status, 'cancelled');
  assert.equal(join(q, 'b').status, 'waiting');
  assert.equal(cancel(q, 'missing').status, 'cancelled');
  assert.equal(join(q, 'missing').status, 'cancelled');
});
test('cancel preparation repairs remaining guest; stale ready never changes next room', () => {
  const { queue: q } = fixture();
  join(q, 'a'); join(q, 'b');
  cancel(q, 'b');
  assert.equal(poll(q, 'a').status, 'waiting');
  join(q, 'c');
  assert.equal(poll(q, 'a').roomId, 'room-2');
  assert.equal(ready(q, 'a', 'room-1').status, 'preparing');
  assert.equal(ready(q, 'a', 'room-2').status, 'matched');
  assert.equal(poll(q, 'c').status, 'matched');
});
test('disconnect lease removes waiting guest and permits new match', () => {
  const { queue: q, advance } = fixture();
  join(q, 'a');
  advance(15000);
  assert.equal(poll(q, 'a').status, 'expired');
  assert.equal(join(q, 'b').status, 'waiting');
  assert.equal(join(q, 'c').status, 'preparing');
});
test('disconnect during preparation releases the still-active partner', () => {
  const { queue: q, advance } = fixture();
  join(q, 'a'); join(q, 'b');
  advance(10000); poll(q, 'b');
  advance(5001);
  assert.equal(poll(q, 'a').status, 'expired');
  assert.equal(poll(q, 'b').status, 'waiting');
  join(q, 'c');
  assert.equal(poll(q, 'b').roomId, 'room-2');
});
test('waiting timeout is absolute even with heartbeats', () => {
  const { queue: q, advance } = fixture({ waitMs: 25000 });
  join(q, 'a');
  advance(10000); poll(q, 'a');
  advance(10000); poll(q, 'a');
  advance(5000);
  assert.equal(poll(q, 'a').status, 'expired');
});
test('preparing room expires both tickets after timeout', () => {
  const { queue: q, advance } = fixture({ prepareMs: 20000 });
  join(q, 'a'); join(q, 'b');
  advance(10000); poll(q, 'a'); poll(q, 'b');
  advance(10000);
  assert.equal(poll(q, 'a').status, 'expired');
  assert.equal(poll(q, 'b').status, 'expired');
});
test('matched assignment remains stable and expires, enabling rejoin', () => {
  const { queue: q, advance } = fixture();
  join(q, 'a'); join(q, 'b'); ready(q, 'a', 'room-1');
  assert.equal(cancel(q, 'b').status, 'matched');
  assert.equal(poll(q, 'a').roomId, 'room-1');
  advance(60000);
  assert.equal(poll(q, 'a').status, 'expired');
  assert.equal(q.join('new-ticket','guest-a').status, 'waiting');
});
test('capacity is bounded', () => {
  const { queue: q } = fixture({ capacity: 2 });
  join(q, 'a'); join(q, 'b');
  assert.equal(join(q, 'c').status, 'busy');
  cancel(q, 'a');
  assert.equal(join(q, 'c').status, 'preparing');
});
