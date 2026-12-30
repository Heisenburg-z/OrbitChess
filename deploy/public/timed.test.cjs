const test=require('node:test');
const assert=require('node:assert/strict');
const {createLobby,FORMATS}=require('./lobby.cjs');
function fixture(opts={}){let t=0;const l=createLobby({now:()=>t,chooseWhite:()=>true,disconnectMs:1e9,...opts});return {l,a:l.createSession().token,b:l.createSession().token,advance:ms=>t+=ms};}
function timed(l,a,b,format){assert.equal(l.join(a,{format}).format,format);const paired=l.join(b,{format});assert.equal(paired.game.format,format);assert.equal(paired.game.clock.running,false);assert.equal(l.ready(a,{gameId:paired.game.id}).game.clock.running,false);const active=l.ready(b,{gameId:paired.game.id}).game;assert.equal(active.clock.running,true);return l.status(a).game;}
test('five fixed public formats pair only with the same format; old clients stay untimed',()=>{
 const {l,a,b}=fixture();const c=l.createSession().token,d=l.createSession().token;
 assert.equal(l.join(a,{format:'bullet'}).state,'waiting');assert.equal(l.join(b,{format:'rapid'}).state,'waiting');
 const rapid=l.join(c,{format:'rapid'});assert.equal(rapid.game.id,l.status(b).game.id);assert.equal(l.status(a).state,'waiting');
 const bullet=l.join(d,{format:'bullet'});assert.equal(bullet.game.id,l.status(a).game.id);
 assert.notEqual(rapid.game.id,bullet.game.id);
 assert.deepEqual(Object.keys(FORMATS).filter(x=>x!=='untimed'),['bullet','blitz','blitz3','rapid','classical']);
 const e=l.createSession().token;assert.throws(()=>l.join(e,{format:'constructor'}),/supported/);
 assert.equal(l.join(e).format,'untimed');
});
test('timed clock starts only once both players are ready; increment and turn change authoritative',()=>{
 const {l,a,b,advance}=fixture();
 l.join(a,{format:'blitz'});let g=l.join(b,{format:'blitz'}).game;
 advance(2000);assert.equal(l.status(a).game.clock.w,180000);
 assert.throws(()=>l.move(a,{gameId:g.id,from:'e2',to:'e4',revision:g.revision}),/Waiting/);
 l.ready(a,{gameId:g.id});advance(3000);g=l.ready(b,{gameId:g.id}).game;assert.equal(g.clock.w,180000);assert.equal(g.clock.b,180000);assert.equal(g.clock.incrementMs,2000);
 advance(5000);g=l.status(a).game;assert.equal(g.clock.w,175000);assert.equal(g.clock.b,180000);
 const played=l.move(a,{gameId:g.id,from:'e2',to:'e4',revision:g.revision}).game;assert.equal(played.clock.w,177000);assert.equal(played.turn,'b');
 advance(4000);const black=l.status(b).game;assert.equal(black.clock.b,176000);assert.equal(black.clock.w,177000);
 const next=l.move(b,{gameId:g.id,from:'e7',to:'e5',revision:black.revision}).game;assert.equal(next.clock.b,178000);assert.equal(next.turn,'w');
 assert.equal(l.ready(a,{gameId:g.id}).game.revision,next.revision);
});
test('flag fall is server-authoritative, late move rejected and clock remains frozen',()=>{
 const {l,a,b,advance}=fixture();let g=timed(l,a,b,'bullet');advance(60001);
 assert.throws(()=>l.move(a,{gameId:g.id,from:'e2',to:'e4',revision:g.revision}),/ended|expired/);
 g=l.status(b).game;assert.equal(g.clock.w,0);assert.equal(g.clock.running,false);assert.deepEqual(g.result,{reason:'timeout',winner:'b'});
 advance(5000);assert.equal(l.status(b).game.clock.b,60000);
});
test('unready timed game expires rather than charging clock unfairly',()=>{
 const {l,a,b,advance}=fixture({readyMs:1000});l.join(a,{format:'rapid'});const gameId=l.join(b,{format:'rapid'}).game.id;l.ready(a,{gameId});
 advance(1001);const game=l.status(a).game;assert.deepEqual(game.result,{reason:'not-ready',winner:null});assert.equal(game.clock.w,600000);
});
test('draw offers are participant-specific, revision-bound, withdrawable, mutually agreed, and cool down',()=>{
 const {l,a,b,advance}=fixture({drawCooldownMs:1000});const gameId=timed(l,a,b,'rapid').id;
 const offer=l.draw(a,{gameId:gameId,action:'offer'}).game.drawOffer;assert.equal(offer.by,'w');assert.deepEqual(l.status(b).game.drawOffer,offer);
 assert.throws(()=>l.draw(a,{gameId:gameId,action:'accept',offerRevision:offer.revision}),/not available/);
 assert.throws(()=>l.draw(b,{gameId:gameId,action:'accept',offerRevision:999}),/no longer/);
 assert.equal(l.draw(b,{gameId:gameId,action:'decline',offerRevision:offer.revision}).game.drawOffer,null);
 assert.throws(()=>l.draw(a,{gameId:gameId,action:'offer'}),/Wait before/);
 advance(1001);const second=l.draw(a,{gameId:gameId,action:'offer'}).game.drawOffer;l.draw(a,{gameId:gameId,action:'withdraw',offerRevision:second.revision});
 const offered=l.draw(b,{gameId:gameId,action:'offer'}).game.drawOffer;
 const agreed=l.draw(a,{gameId:gameId,action:'accept',offerRevision:offered.revision}).game;
 assert.deepEqual(agreed.result,{reason:'agreement',winner:null});assert.equal(agreed.clock.running,false);assert.equal(l.status(b).game.result.reason,'agreement');
});
test('recipient move implicitly declines offer; draw and clocks survive status/reconnect',()=>{
 const {l,a,b,advance}=fixture();let g=timed(l,a,b,'classical');
 g=l.move(a,{gameId:g.id,from:'e2',to:'e4',revision:g.revision}).game;
 const offered=l.draw(a,{gameId:g.id,action:'offer'}).game;
 advance(2000);const status=l.status(b).game;assert.equal(status.clock.b,1798000);assert.ok(status.drawOffer);
 const move=l.move(b,{gameId:g.id,from:'e7',to:'e5',revision:offered.revision}).game;assert.equal(move.drawOffer,null);
 assert.throws(()=>l.draw(b,{gameId:g.id,action:'accept',offerRevision:offered.drawOffer.revision}),/no longer/);
});

test('3+0 is separately matched and never grants increment',()=>{
 const {l,a,b,advance}=fixture();const c=l.createSession().token,d=l.createSession().token;
 l.join(a,{format:'blitz3'});l.join(b,{format:'blitz'});assert.equal(l.status(a).state,'waiting');
 l.join(c,{format:'blitz'});assert.equal(l.status(a).state,'waiting');const gameId=l.join(d,{format:'blitz3'}).game.id;l.ready(a,{gameId});let g=l.ready(d,{gameId}).game;
 assert.equal(g.clock.incrementMs,0);advance(2000);g=l.move(a,{gameId:gameId,from:'e2',to:'e4',revision:g.revision}).game;assert.equal(g.clock.w,178000);
});
test('premove is private, executed once on new board and charged 100ms',()=>{
 const {l,a,b}=fixture();let g=timed(l,a,b,'blitz3');
 const queued=l.premove(b,{gameId:g.id,action:'queue',from:'e7',to:'e5',revision:g.revision}).game;
 assert.deepEqual(queued.premove,{from:'e7',to:'e5'});assert.equal(l.status(a).game.premove,null);assert.equal(queued.revision,g.revision);
 g=l.move(a,{gameId:g.id,from:'e2',to:'e4',revision:g.revision}).game;assert.deepEqual(g.moves,['e4','e5']);assert.equal(g.turn,'w');assert.equal(g.clock.b,179900);assert.equal(l.status(b).game.premove,null);
});
test('illegal, canceled, stale, and opponent-piece premoves do not execute',()=>{
 const {l,a,b}=fixture();let g=timed(l,a,b,'rapid');
 assert.throws(()=>l.premove(b,{gameId:g.id,action:'queue',from:'e2',to:'e4',revision:g.revision}),/own piece/);
 assert.throws(()=>l.premove(b,{gameId:g.id,action:'queue',from:'e7',to:'e5',revision:-1}),/changed/);
 l.premove(b,{gameId:g.id,action:'queue',from:'e7',to:'e5',revision:g.revision});l.premove(b,{gameId:g.id,action:'cancel'});g=l.move(a,{gameId:g.id,from:'e2',to:'e4',revision:g.revision}).game;assert.deepEqual(g.moves,['e4']);
 l.premove(a,{gameId:g.id,action:'queue',from:'e4',to:'e6',revision:g.revision});g=l.move(b,{gameId:g.id,from:'e7',to:'e5',revision:g.revision}).game;assert.deepEqual(g.moves,['e4','e5']);assert.equal(l.status(a).game.premove,null);
});
test('premove never bypasses flag fall or game result',()=>{
 const {l,a,b,advance}=fixture();let g=timed(l,a,b,'bullet');
 g=l.move(a,{gameId:g.id,from:'e2',to:'e4',revision:g.revision}).game;advance(59950);g=l.move(b,{gameId:g.id,from:'e7',to:'e5',revision:g.revision}).game;
 l.premove(b,{gameId:g.id,action:'queue',from:'b8',to:'c6',revision:g.revision});g=l.move(a,{gameId:g.id,from:'g1',to:'f3',revision:g.revision}).game;
 assert.deepEqual(g.moves,['e4','e5','Nf3']);assert.deepEqual(g.result,{reason:'timeout',winner:'w'});assert.equal(l.status(b).game.premove,null);
});
test('premove sent on opponent turn still executes if opponent move wins the race',()=>{
 const {l,a,b,advance}=fixture();const seen=timed(l,a,b,'blitz3');
 const after=l.move(a,{gameId:seen.id,from:'e2',to:'e4',revision:seen.revision}).game;advance(300);
 const result=l.premove(b,{action:'queue',gameId:seen.id,ply:seen.moves.length,revision:seen.revision,from:'e7',to:'e5'}).game;
 assert.deepEqual(result.moves,['e4','e5']);assert.equal(result.turn,'w');assert.equal(result.premove,null);assert.equal(result.clock.b,179600);
 assert.equal(l.status(a).game.revision,after.revision+1);
});
test('premove can survive a draw-only revision but refuses stale plies, wrong games, and illegal late moves',()=>{
 const {l,a,b}=fixture();const seen=timed(l,a,b,'rapid');
 l.draw(a,{gameId:seen.id,action:'offer'});
 let g=l.premove(b,{action:'queue',gameId:seen.id,ply:0,revision:seen.revision,from:'e7',to:'e5'}).game;
 assert.deepEqual(g.premove,{from:'e7',to:'e5'});
 l.premove(b,{action:'cancel',gameId:seen.id});
 g=l.move(a,{gameId:seen.id,from:'e2',to:'e4',revision:g.revision}).game;
 assert.throws(()=>l.premove(b,{action:'queue',gameId:'another',ply:0,from:'e7',to:'e5'}),/changed/);
 assert.throws(()=>l.premove(b,{action:'queue',gameId:seen.id,ply:1,from:'e7',to:'e5'}),/changed/);
 assert.throws(()=>l.premove(b,{action:'queue',gameId:seen.id,ply:0,from:'e7',to:'e4'}),/legal/);
 assert.deepEqual(l.status(b).game.moves,['e4']);
});
