const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createSignalHub } = require('../apps/chessroulette-web/modules/LocalVideo/signaling.ts');
const { isPrivateTestOrigin, isTailnetOrigin } = require('../apps/chessroulette-web/modules/LocalAccess/origin.ts');
const identity = (userId, roomId = 'room-1', token = 'token-' + userId) => ({ roomId, userId, token });
const a = identity('alice'), b = identity('bob');
const offer = { type: 'offer', sdp: 'fixture offer' }, answer = { type: 'answer', sdp: 'fixture answer' };
const candidate = { type: 'candidate', candidate: { candidate: 'fixture candidate', sdpMid: '0', sdpMLineIndex: 0 } };
function fixture(options = {}) {
  let time = 0, call = 0;
  const hub = createSignalHub({ now: () => time, newCallId: () => 'call-' + ++call, ...options });
  return { hub, advance: ms => time += ms };
}
function pair(hub) {
  assert.equal(hub.join(a, b.userId).status, 'waiting');
  const second = hub.join(b, a.userId);
  assert.equal(second.status, 'ready');
  assert.equal(second.role, 'answerer');
  assert.equal(hub.poll(a, 0).role, 'offerer');
  return second.callId;
}
test('one consent cannot create a call or send signals', () => {
  const { hub } = fixture();
  assert.equal(hub.join(a, b.userId).status, 'waiting');
  assert.equal(hub.send(a, 'call-1', offer).status, 'closed');
  assert.equal(hub.poll(b, 0).status, 'closed');
});
test('two explicit joins pair exact opponents, not other users or rooms', () => {
  const { hub } = fixture();
  const call = pair(hub);
  assert.equal(hub.join(identity('charlie'), 'alice').status, 'invalid');
  assert.equal(hub.join(identity('alice', 'room-1', 'wrong'), 'bob').status, 'busy');
  assert.equal(hub.join(identity('alice', 'room-2', a.token), 'bob').status, 'invalid');
  assert.equal(hub.send(identity('alice', 'room-2'), call, offer).status, 'closed');
  assert.equal(hub.send(identity('alice', 'room-1', 'wrong'), call, offer).status, 'closed');
});
test('offer answer roles, cross-call tokens and message acknowledgement', () => {
  const { hub } = fixture();
  const call = pair(hub);
  assert.equal(hub.send(b, call, offer).status, 'invalid');
  assert.equal(hub.send(b, call, answer).status, 'invalid');
  assert.equal(hub.send(a, 'old-call', offer).status, 'closed');
  assert.equal(hub.send(a, call, candidate).status, 'ok');
  assert.equal(hub.send(a, call, offer).status, 'ok');
  assert.equal(hub.send(a, call, offer).status, 'invalid');
  const messages = hub.poll(b, 0).messages;
  assert.equal(messages.length, 2);
  assert.deepEqual(hub.poll(b, 0).messages, messages);
  assert.deepEqual(hub.poll(b, 1).messages, messages.slice(1));
  assert.equal(hub.poll(b, 2).messages.length, 0);
  assert.equal(hub.send(b, call, answer).status, 'ok');
  assert.deepEqual(hub.poll(a, 0).messages.map(m => m.signal), [answer]);
});
test('one leave ends both and prevents late join or late signal', () => {
  const { hub } = fixture();
  const call = pair(hub);
  assert.equal(hub.leave(a).status, 'closed');
  assert.equal(hub.poll(b, 0).status, 'closed');
  assert.equal(hub.join(a, b.userId).status, 'closed');
  assert.equal(hub.join(b, a.userId).status, 'closed');
  assert.equal(hub.send(b, call, answer).status, 'closed');
  assert.equal(hub.join(identity('alice','room-1','new-token'), 'bob').status, 'waiting');
});
test('leave arriving before join cannot resurrect a cancelled ticket', () => {
  const { hub } = fixture();
  hub.leave(a);
  assert.equal(hub.join(a, b.userId).status, 'closed');
});
test('disconnect lease drops both even if another peer polls', () => {
  const { hub, advance } = fixture();
  pair(hub); advance(10000); hub.poll(a, 0); advance(5001);
  assert.equal(hub.poll(a, 0).status, 'closed');
  assert.equal(hub.poll(b, 0).status, 'closed');
});
test('waiting consent expires even when heartbeats arrive', () => {
  const { hub, advance } = fixture({ waitingMs: 20000 });
  hub.join(a, b.userId); advance(10000); hub.poll(a, 0); advance(10000);
  assert.equal(hub.poll(a, 0).status, 'closed');
});
test('bounded inbox fails closed instead of dropping a signal', () => {
  const { hub } = fixture({ maxMessages: 1 });
  const call = pair(hub);
  assert.equal(hub.send(a, call, offer).status, 'ok');
  assert.equal(hub.send(a, call, candidate).status, 'full');
  assert.equal(hub.poll(b, 0).status, 'closed');
});
test('origin guard permits only loopback or exact configured HTTPS tailnet origin', () => {
  const phone = 'https://test-computer.example-tail.ts.net:8443';
  assert.equal(isTailnetOrigin(phone), true);
  assert.equal(isPrivateTestOrigin(phone, phone), true);
  assert.equal(isPrivateTestOrigin('http://localhost:4200', phone), true);
  assert.equal(isPrivateTestOrigin('http://127.0.0.1:4280', phone), true);
  assert.equal(isPrivateTestOrigin(phone, undefined), false);
  assert.equal(isPrivateTestOrigin('https://other.example-tail.ts.net:8443', phone), false);
  assert.equal(isPrivateTestOrigin('https://example.com', 'https://example.com'), false);
  assert.equal(isTailnetOrigin('https://test.ts.net.evil.example'), false);
  assert.equal(isTailnetOrigin('http://test.ts.net'), false);
});

test('hosted chess origin requires explicit opt-in and rejects arbitrary public origins', () => {
  const frontend = 'https://chess.devorbit.co.za';
  const phone = 'https://test-computer.example-tail.ts.net:8443';
  assert.equal(isPrivateTestOrigin(frontend, phone), false);
  assert.equal(isPrivateTestOrigin(frontend, phone, frontend), true);
  assert.equal(isPrivateTestOrigin('https://chess.devorbit.co.za.evil.example', phone, frontend), false);
  assert.equal(isPrivateTestOrigin('https://other.example', phone, 'https://other.example'), false);
  assert.equal(isPrivateTestOrigin(phone, phone, frontend), true);
});
