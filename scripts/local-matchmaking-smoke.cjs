/* Runs only against the local, camera-off stack. Uses synthetic Movex clients
   plus the real web matchmaking API; no browser, account or video required. */
const assert = require('node:assert/strict');
const { initMovex } = require('movex');
const { randomUUID } = require('node:crypto');
const definition = require('../.movex/dist/index.js').default;
const webUrl = process.env.ORBITCHESS_SMOKE_WEB_URL || 'http://127.0.0.1:4200';
assert.ok(['http://127.0.0.1:4200', 'http://web:4200'].includes(webUrl));
const stops = [];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn, description) {
  for (let i = 0; i < 120; i++) {
    if (fn()) return;
    await pause(100);
  }
  throw Error('Timed out: ' + description);
}
function guest() {
  return { userId: 'fixture-' + randomUUID(), token: randomUUID() };
}
async function command(who, action, roomId) {
  const response = await fetch(webUrl + '/api/matchmaking', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:4200' },
    body: JSON.stringify({ ...who, action, roomId }),
  });
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  return body;
}
function connect(id) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Movex connect timed out')), 12000);
    const stop = initMovex({
      url: 'http://127.0.0.1:3333', apiKey: 'local-development',
      clientId: id, clientInfo: { displayName: id },
      onReady: client => { clearTimeout(timeout); resolve(client); },
      onConnectionError: error => { clearTimeout(timeout); reject(error); }
    }, definition);
    stops.push(stop);
  });
}
async function main() {
  const home = await fetch(webUrl + '/');
  assert.equal(home.status, 200);
  assert.match(await home.text(), /\/room\/find/);
  const page = await fetch(webUrl + '/room/find');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Find an opponent/);
  const first = guest(), second = guest();
  const foreign = await fetch(webUrl + '/api/matchmaking', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://example.invalid' },
    body: JSON.stringify({ ...first, action: 'join' }),
  });
  assert.equal(foreign.status, 403);
  assert.equal((await command(first, 'join')).status, 'waiting');
  const secondPair = await command(second, 'join');
  assert.equal(secondPair.status, 'preparing');
  assert.equal(secondPair.role, 'guest');
  const firstPair = await command(first, 'poll');
  assert.equal(firstPair.role, 'host');
  assert.equal(firstPair.roomId, secondPair.roomId);
  const a = await connect(first.userId), b = await connect(second.userId);
  const ra = a.register('room'), rb = b.register('room');
  const room = await ra.create({
    activity: { activityType: 'meetup', activityState: { participantsById: {}, match: null } },
  }, firstPair.roomId).resolveUnwrap();
  assert.equal((await command(first, 'ready', firstPair.roomId)).status, 'matched');
  assert.equal((await command(second, 'poll')).status, 'preparing', 'guest waits for host to enter');
  const oa = ra.bind(room.rid);
  const state = o => {
    const activity = o.getUnwrappedState()?.activity;
    return activity?.activityType === 'meetup' ? activity.activityState : undefined;
  };
  await until(() => state(oa) && oa.get().subscribers[first.userId], 'host subscribed');
  oa.dispatch({ type: 'meetup:join', payload: { userId: first.userId, isStar: true } });
  await until(() => state(oa)?.participantsById?.[first.userId], 'host joined');
  let matched;
  for (let i = 0; i < 25; i++) {
    matched = await command(second, 'poll');
    if (matched.status === 'matched') break;
    await pause(100);
  }
  assert.equal(matched.status, 'matched');
  assert.equal(matched.roomId, firstPair.roomId);
  const hostPage = await fetch(webUrl + '/room/a/meetup/' + matched.roomId +
    '?star=1&quick=1&userId=' + first.userId);
  assert.equal(hostPage.status, 200);
  const guestPage = await fetch(webUrl + '/room/a/meetup/' + matched.roomId +
    '?quick=1&userId=' + second.userId);
  assert.equal(guestPage.status, 200);
  const ob = rb.bind(room.rid);
  await until(() => state(ob)?.participantsById?.[first.userId] && oa.get().subscribers[second.userId], 'guest subscribed and sees host');
  ob.dispatch({ type: 'meetup:join', payload: { userId: second.userId, isStar: false } });
  await until(() => state(oa)?.match && state(ob)?.match, 'both clients receive match');
  const players = state(oa).match.gameInPlay.players;
  oa.dispatch({ type: 'play:start', payload: { at: Date.now(), players } });
  await until(() => state(ob)?.match?.gameInPlay?.startedAt, 'game starts');
  const white = players.w === first.userId ? oa : ob;
  const black = white === oa ? ob : oa;
  white.dispatch({ type: 'play:move', payload: { from:'e2', to:'e4', moveAt: Date.now() } });
  await until(() => /e4/.test(state(black)?.match?.gameInPlay?.pgn || ''), 'first move syncs');
  black.dispatch({ type: 'play:move', payload: { from:'e7', to:'e5', moveAt: Date.now() } });
  await until(() => /e5/.test(state(white)?.match?.gameInPlay?.pgn || ''), 'second move syncs');
  assert.equal(state(oa).match.gameInPlay.pgn, state(ob).match.gameInPlay.pgn);
  console.log('PASS: local HTTP queue matched two independent guests and synchronized two legal moves.');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  for (const stop of stops) stop();
});
