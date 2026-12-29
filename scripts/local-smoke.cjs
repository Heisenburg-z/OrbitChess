/* Runs against an isolated, already-started local OrbitChess stack.
   It uses two synthetic Movex clients, not actual browser cameras. */
const assert = require('node:assert/strict');
const { initMovex } = require('movex');
const { randomUUID } = require('node:crypto');
const suffix = randomUUID().slice(0, 8);
const alice = 'fixture-alice-' + suffix;
const bob = 'fixture-bob-' + suffix;
const definition = require('../.movex/dist/index.js').default;
const url = 'http://127.0.0.1:3333';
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
function connect(id) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Movex connect timed out')), 12000);
    const stop = initMovex({
      url, apiKey: 'local-development', clientId: id,
      clientInfo: { displayName: id },
      onReady: client => { clearTimeout(timeout); resolve(client); },
      onConnectionError: error => { clearTimeout(timeout); reject(error); }
    }, definition);
    stops.push(stop);
  });
}
async function main() {
  const home = await fetch(webUrl + '/');
  assert.equal(home.status, 200);
  assert.match(await home.text(), /We are back/);
  const auth = await fetch(webUrl + '/api/auth/providers');
  assert.equal(auth.status, 403);
  const a = await connect(alice), b = await connect(bob);
  const ra = a.register('room'), rb = b.register('room');
  const room = await ra.create({activity:{activityType:'meetup',activityState:{participantsById:{},match:null}}},'local-smoke-' + suffix).resolveUnwrap();
  const oa = ra.bind(room.rid), ob = rb.bind(room.rid);
  const state = o => o.getUnwrappedState()?.activity?.activityState;
  await until(() => state(oa) && state(ob), 'both clients receive shared room state');
  oa.dispatch({type:'meetup:join',payload:{userId:alice,isStar:true}});
  await until(() => state(ob)?.participantsById?.[alice], 'Bob sees Alice join');
  ob.dispatch({type:'meetup:join',payload:{userId:bob,isStar:false}});
  await until(() => state(oa)?.match && state(ob)?.match, 'both clients see created match');
  console.log('PASS: two independent guests join and share a chess match.');
  const players = state(oa).match.gameInPlay.players;
  oa.dispatch({type:'play:start',payload:{at:Date.now(),players}});
  await until(() => state(ob)?.match?.gameInPlay?.startedAt, 'remote game starts');
  const white = players.w === alice ? oa : ob;
  const black = white === oa ? ob : oa;
  white.dispatch({type:'play:move',payload:{from:'e2',to:'e4',moveAt:Date.now()}});
  await until(() => /e4/.test(state(black)?.match?.gameInPlay?.pgn || ''), 'opponent receives first move');
  black.dispatch({type:'play:move',payload:{from:'e7',to:'e5',moveAt:Date.now()}});
  await until(() => /e5/.test(state(white)?.match?.gameInPlay?.pgn || ''), 'opponent receives reply');
  assert.equal(state(oa).match.gameInPlay.pgn,state(ob).match.gameInPlay.pgn);
  console.log('PASS: both synthetic clients agree on two legal chess moves.');
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{for(const stop of stops)stop();});
