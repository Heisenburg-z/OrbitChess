const test=require('node:test');
const assert=require('node:assert/strict');
const {createLobby}=require('./lobby.cjs');
function setup(opts={}){let clock=0;const lobby=createLobby({now:()=>clock,chooseWhite:()=>true,...opts});const a=lobby.createSession().token,b=lobby.createSession().token;return {lobby,a,b,advance:n=>clock+=n};}
function match(l,a,b){assert.equal(l.join(a).state,'waiting');const black=l.join(b);const white=l.status(a);assert.equal(white.game.color,'w');assert.equal(black.game.color,'b');assert.equal(white.game.id,black.game.id);assert.equal(white.game.fen,black.game.fen);return white.game;}
const play=(l,token,gameId,from,to,revision,promotion)=>l.move(token,{gameId,from,to,revision,...(promotion?{promotion}:{})}).game;
test('automatic unique pairing, opposite sides and no other identifiers exposed',()=>{
 const {lobby:l,a,b}=setup();const g=match(l,a,b);
 const c=l.createSession().token,d=l.createSession().token;const g2=match(l,c,d);
 assert.notEqual(g.id,g2.id);assert.equal(l.status(a).game.id,g.id);
 assert.equal(l.join(a).game.id,g.id);assert.equal(l.status(c).game.id,g2.id);
 assert.equal(JSON.stringify(g).includes(a),false);assert.equal(JSON.stringify(g).includes(b),false);
});
test('server rejects invalid turn, illegal move, stale revision and outsider',()=>{
 const {lobby:l,a,b}=setup();const g=match(l,a,b),gameId=g.id;const outsider=l.createSession().token;
 assert.throws(()=>play(l,b,gameId,'e7','e5',0),/not your turn/);
 assert.throws(()=>play(l,a,gameId,'e2','e5',0),/Illegal move/);
 assert.throws(()=>play(l,outsider,gameId,'e2','e4',0),/No active game/);
 assert.equal(l.status(a).game.fen,g.fen);
 const g1=play(l,a,gameId,'e2','e4',0);
 assert.equal(g1.revision,1);assert.equal(l.status(b).game.fen,g1.fen);
 assert.throws(()=>play(l,b,gameId,'e7','e5',0),/Board changed/);
 const g2=play(l,b,gameId,'e7','e5',1);
 assert.deepEqual(l.status(a).game.moves,['e4','e5']);assert.equal(l.status(a).game.fen,g2.fen);
});
test('checkmate is computed on server; terminal game cannot be modified',()=>{
 const {lobby:l,a,b}=setup();const gameId=match(l,a,b).id;
 play(l,a,gameId,'f2','f3',0);play(l,b,gameId,'e7','e5',1);play(l,a,gameId,'g2','g4',2);
 const end=play(l,b,gameId,'d8','h4',3);assert.deepEqual(end.result,{reason:'checkmate',winner:'b'});assert.equal(l.status(a).game.result.winner,'b');assert.throws(()=>play(l,a,gameId,'e2','e4',end.revision),/ended/);
 assert.equal(l.join(a).state,'waiting');assert.deepEqual(l.status(b).game.result,{reason:'checkmate',winner:'b'});
});
test('queue cancel, idempotent join and timed expiry do not create duplicate matches',()=>{
 const {lobby:l,a,b,advance}=setup({queueMs:1000,disconnectMs:10000});
 assert.equal(l.join(a).state,'waiting');assert.equal(l.join(a).state,'waiting');assert.equal(l.cancel(a).state,'idle');assert.equal(l.join(b).state,'waiting');advance(1001);assert.equal(l.status(b).state,'idle');
 assert.equal(l.join(a).state,'waiting');assert.equal(l.join(b).state,'game');
 // Canceling after racing with pairing does not surrender.
 assert.equal(l.cancel(a).game.result,null);
});
test('reconnect within grace preserves game; expiry and resign are server authoritative',()=>{
 const {lobby:l,a,b,advance}=setup({disconnectMs:1000});const g=match(l,a,b),gameId=g.id;play(l,a,gameId,'e2','e4',0);
 advance(800);assert.equal(l.status(b).game.id,g.id);advance(201);
 assert.deepEqual(l.status(b).game.result,{reason:'disconnected',winner:'b'});
 l.join(a);const second=l.join(b).game;assert.equal(l.resign(a,{gameId:second.id}).game.result.reason,'resigned');
});
test('session expiry, capacity and retention are bounded',()=>{
 const {lobby:l,a,b,advance}=setup({maxSessions:2,maxRooms:1,sessionMs:2000,disconnectMs:1000,retentionMs:500});
 assert.throws(()=>l.createSession(),/full/);const gameId=match(l,a,b).id;l.resign(a,{gameId});advance(501);assert.equal(l.status(a).state,'idle');
 advance(2001);assert.throws(()=>l.status(a),/expired/);assert.ok(l.createSession().token);assert.ok(l.createSession().token);
});
test('all promotion choices are explicitly validated by server',()=>{
 const {lobby:l,a,b}=setup();const gameId=match(l,a,b).id;
 // Legal pawn race, white captures a7 and b8; reject implicit queen.
 play(l,a,gameId,'a2','a4',0);play(l,b,gameId,'h7','h5',1);play(l,a,gameId,'a4','a5',2);play(l,b,gameId,'h5','h4',3);play(l,a,gameId,'a5','a6',4);play(l,b,gameId,'h4','h3',5);play(l,a,gameId,'a6','b7',6);play(l,b,gameId,'h3','g2',7);
 assert.throws(()=>play(l,a,gameId,'b7','a8',8),/Illegal move/);
 const g=play(l,a,gameId,'b7','a8',8,'n');assert.match(g.moves.at(-1),/=N/);
});
