const test=require('node:test');
const assert=require('node:assert/strict');
const {createLobby,FORMATS}=require('./lobby.cjs');
function fixture(opts={}){let t=0;const l=createLobby({now:()=>t,chooseWhite:()=>true,disconnectMs:1e9,...opts});return {l,a:l.createSession().token,b:l.createSession().token,advance:ms=>t+=ms};}
function timed(l,a,b,format){assert.equal(l.join(a,{format}).format,format);const paired=l.join(b,{format});assert.equal(paired.game.format,format);assert.equal(paired.game.clock.running,false);assert.equal(l.ready(a).game.clock.running,false);const active=l.ready(b).game;assert.equal(active.clock.running,true);return l.status(a).game;}
test('four fixed public formats pair only with the same format; old clients stay untimed',()=>{
 const {l,a,b}=fixture();const c=l.createSession().token,d=l.createSession().token;
 assert.equal(l.join(a,{format:'bullet'}).state,'waiting');assert.equal(l.join(b,{format:'rapid'}).state,'waiting');
 const rapid=l.join(c,{format:'rapid'});assert.equal(rapid.game.id,l.status(b).game.id);assert.equal(l.status(a).state,'waiting');
 const bullet=l.join(d,{format:'bullet'});assert.equal(bullet.game.id,l.status(a).game.id);
 assert.notEqual(rapid.game.id,bullet.game.id);
 assert.deepEqual(Object.keys(FORMATS).filter(x=>x!=='untimed'),['bullet','blitz','rapid','classical']);
 const e=l.createSession().token;assert.throws(()=>l.join(e,{format:'constructor'}),/supported/);
 assert.equal(l.join(e).format,'untimed');
});
test('timed clock starts only once both players are ready; increment and turn change authoritative',()=>{
 const {l,a,b,advance}=fixture();
 l.join(a,{format:'blitz'});let g=l.join(b,{format:'blitz'}).game;
 advance(2000);assert.equal(l.status(a).game.clock.w,180000);
 assert.throws(()=>l.move(a,{from:'e2',to:'e4',revision:g.revision}),/Waiting/);
 l.ready(a);advance(3000);g=l.ready(b).game;assert.equal(g.clock.w,180000);assert.equal(g.clock.b,180000);assert.equal(g.clock.incrementMs,2000);
 advance(5000);g=l.status(a).game;assert.equal(g.clock.w,175000);assert.equal(g.clock.b,180000);
 const played=l.move(a,{from:'e2',to:'e4',revision:g.revision}).game;assert.equal(played.clock.w,177000);assert.equal(played.turn,'b');
 advance(4000);const black=l.status(b).game;assert.equal(black.clock.b,176000);assert.equal(black.clock.w,177000);
 const next=l.move(b,{from:'e7',to:'e5',revision:black.revision}).game;assert.equal(next.clock.b,178000);assert.equal(next.turn,'w');
 assert.equal(l.ready(a).game.revision,next.revision);
});
test('flag fall is server-authoritative, late move rejected and clock remains frozen',()=>{
 const {l,a,b,advance}=fixture();let g=timed(l,a,b,'bullet');advance(60001);
 assert.throws(()=>l.move(a,{from:'e2',to:'e4',revision:g.revision}),/ended|expired/);
 g=l.status(b).game;assert.equal(g.clock.w,0);assert.equal(g.clock.running,false);assert.deepEqual(g.result,{reason:'timeout',winner:'b'});
 advance(5000);assert.equal(l.status(b).game.clock.b,60000);
});
test('unready timed game expires rather than charging clock unfairly',()=>{
 const {l,a,b,advance}=fixture({readyMs:1000});l.join(a,{format:'rapid'});l.join(b,{format:'rapid'});l.ready(a);
 advance(1001);const game=l.status(a).game;assert.deepEqual(game.result,{reason:'not-ready',winner:null});assert.equal(game.clock.w,600000);
});
test('draw offers are participant-specific, revision-bound, withdrawable, mutually agreed, and cool down',()=>{
 const {l,a,b,advance}=fixture({drawCooldownMs:1000});timed(l,a,b,'rapid');
 const offer=l.draw(a,{action:'offer'}).game.drawOffer;assert.equal(offer.by,'w');assert.deepEqual(l.status(b).game.drawOffer,offer);
 assert.throws(()=>l.draw(a,{action:'accept',offerRevision:offer.revision}),/not available/);
 assert.throws(()=>l.draw(b,{action:'accept',offerRevision:999}),/no longer/);
 assert.equal(l.draw(b,{action:'decline',offerRevision:offer.revision}).game.drawOffer,null);
 assert.throws(()=>l.draw(a,{action:'offer'}),/Wait before/);
 advance(1001);const second=l.draw(a,{action:'offer'}).game.drawOffer;l.draw(a,{action:'withdraw',offerRevision:second.revision});
 const offered=l.draw(b,{action:'offer'}).game.drawOffer;
 const agreed=l.draw(a,{action:'accept',offerRevision:offered.revision}).game;
 assert.deepEqual(agreed.result,{reason:'agreement',winner:null});assert.equal(agreed.clock.running,false);assert.equal(l.status(b).game.result.reason,'agreement');
});
test('recipient move implicitly declines offer; draw and clocks survive status/reconnect',()=>{
 const {l,a,b,advance}=fixture();let g=timed(l,a,b,'classical');
 g=l.move(a,{from:'e2',to:'e4',revision:g.revision}).game;
 const offered=l.draw(a,{action:'offer'}).game;
 advance(2000);const status=l.status(b).game;assert.equal(status.clock.b,1798000);assert.ok(status.drawOffer);
 const move=l.move(b,{from:'e7',to:'e5',revision:offered.revision}).game;assert.equal(move.drawOffer,null);
 assert.throws(()=>l.draw(b,{action:'accept',offerRevision:offered.drawOffer.revision}),/no longer/);
});
