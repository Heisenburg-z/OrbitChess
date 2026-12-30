'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createLobby,LobbyError}=require('./lobby.cjs');
const {openAccounts}=require('./accounts.cjs');
const {makeServer}=require('./server.cjs');

function setup(opts={}){
 let now=0;const l=createLobby({now:()=>now,chooseWhite:()=>true,disconnectMs:1e9,...opts});
 return {l,newToken:()=>l.createSession().token,advance:ms=>now+=ms};
}
function pair(l,a,b,format='rapid'){
 assert.equal(l.join(a,{format}).state,'waiting');
 const game=l.join(b,{format}).game;
 assert.ok(game);assert.equal(l.status(a).game.id,game.id);
 return game;
}
function ready(l,a,b,id){l.ready(a,{gameId:id});return l.ready(b,{gameId:id}).game;}
function refused(fn){assert.throws(fn,e=>e instanceof LobbyError&&e.status===409&&/game (changed|ID required)/i.test(e.message));}
test('all game commands are scoped to the originally observed game, even with identical revisions',()=>{
 const {l,newToken}=setup(),a=newToken(),b=newToken();
 const old=ready(l,a,b,pair(l,a,b).id);
 const firstOffer=l.draw(a,{gameId:old.id,action:'offer'}).game.drawOffer;
 l.resign(a,{gameId:old.id});
 const fresh=pair(l,a,b);
 assert.notEqual(fresh.id,old.id);
 refused(()=>l.ready(a,{gameId:old.id}));refused(()=>l.ready(a,{}));
 assert.equal(l.status(a).game.ready,false);
 const current=ready(l,a,b,fresh.id);
 assert.equal(current.revision,old.revision);
 for(const [method,token,body] of [
  ['move',a,{from:'e2',to:'e4',revision:old.revision}],
  ['resign',a,{}],['draw',a,{action:'offer'}],
  ['premove',b,{action:'queue',from:'e7',to:'e5',revision:current.revision}],
  ['premove',b,{action:'cancel'}],
 ]){
   refused(()=>l[method](token,{...body,gameId:old.id}));
   refused(()=>l[method](token,body));
 }
 const after=l.status(a).game;
 assert.equal(after.id,fresh.id);assert.deepEqual(after.moves,[]);assert.equal(after.result,null);assert.equal(after.drawOffer,null);
 // Draw revisions, just like board revisions, can coincide in a new game.
 const newOffer=l.draw(a,{gameId:fresh.id,action:'offer'}).game.drawOffer;
 assert.equal(firstOffer.revision,newOffer.revision);
 refused(()=>l.draw(b,{gameId:old.id,action:'accept',offerRevision:firstOffer.revision}));
 assert.equal(l.status(b).game.result,null);
 const moved=l.move(a,{gameId:fresh.id,from:'e2',to:'e4',revision:newOffer.revision}).game;
 assert.deepEqual(moved.moves,['e4']);
});
test('at active-room capacity completed games free a slot and remain readable until bounded eviction',()=>{
 const {l,newToken,advance}=setup({maxRooms:1,maxRetainedRooms:1,retentionMs:5000});
 const a=newToken(),b=newToken(),c=newToken(),d=newToken();
 const first=pair(l,a,b);ready(l,a,b,first.id);
 l.join(c,{format:'rapid'});assert.equal(l.join(d,{format:'rapid'}).state,'waiting');
 l.resign(a,{gameId:first.id});
 const second=l.status(c).game;assert.notEqual(second.id,first.id);
 assert.equal(l.status(b).game.id,first.id);assert.equal(l.status(b).game.result.reason,'resigned');
 // Both old players can queue again, but the second active room still occupies its slot.
 assert.equal(l.join(a,{format:'rapid'}).state,'waiting');
 assert.equal(l.join(b,{format:'rapid'}).state,'waiting');
 ready(l,c,d,second.id);l.resign(d,{gameId:second.id});
 const third=l.status(a).game;assert.notEqual(third.id,first.id);assert.equal(l.status(b).game.id,third.id);
 assert.equal(l.status(c).game.id,second.id);assert.equal(l.status(d).game.result.reason,'resigned');
 advance(5001);assert.equal(l.status(c).state,'idle');assert.equal(l.status(a).game.id,third.id);
});
test('evicting an old retained result never clears a participant’s newer seat',()=>{
 const {l,newToken}=setup({maxRooms:1,maxRetainedRooms:1}),a=newToken(),b=newToken(),c=newToken();
 const first=pair(l,a,b);l.resign(a,{gameId:first.id});
 const second=pair(l,a,c);l.resign(c,{gameId:second.id});
 assert.equal(l.status(b).state,'idle','old completed view evicted under retention cap');
 assert.equal(l.status(a).game.id,second.id);assert.equal(l.status(c).game.id,second.id);
});
const codes=new Map();
async function verified(s,handle,publicProfile){
 const email=handle+'@example.invalid';
 const pending=await s.register({handle,email,password:'local-only-reliability-passphrase',...(publicProfile===undefined?{}:{publicProfile})});
 const player=s.verify(s.authenticatePending(pending.pendingToken),{code:codes.get(email)});
 return {...player,id:s.authenticate(player.token)};
}
function store(){return openAccounts(':memory:',{sendVerificationMail:async(email,code)=>codes.set(email,code)});}
test('friendly challenges share the active capacity and preserve finished ranked archive and Elo',async()=>{
 const s=store();try{
  const a=await verified(s,'alice'),b=await verified(s,'bob'),c=await verified(s,'carol'),d=await verified(s,'delta');
  const {l}=setup({accounts:s,maxRooms:1,maxRetainedRooms:1});
  for(const p of [a,b,c,d])l.attachAccount(p.token,p.id);
  s.social.setPrivacy(d.id,{profile:true,history:false,presence:false});
  s.social.friend(c.id,{action:'request',handle:'delta'});s.social.friend(d.id,{action:'accept',handle:'carol'});
  const challenge=s.social.challenge(c.id,{action:'send',handle:'delta',format:'rapid'}).challenges[0];
  const accept=()=>s.social.challenge(d.id,{action:'accept',id:challenge.id},(from,to,format)=>l.friendGame(from,to,format));
  const old=ready(l,a.token,b.token,pair(l,a.token,b.token).id);
  assert.throws(accept,e=>e.status===503&&/lobby is full/.test(e.message));
  let g=l.move(a.token,{gameId:old.id,revision:old.revision,from:'e2',to:'e4'}).game;
  g=l.move(b.token,{gameId:old.id,revision:g.revision,from:'e7',to:'e5'}).game;
  assert.equal(l.resign(b.token,{gameId:old.id}).game.saved,true);
  const accepted=accept();assert.equal(l.getFriendGame(c.id).id,accepted.gameId);
  assert.equal(l.status(a.token).game.id,old.id);
  assert.throws(accept,/not found/);
  ready(l,c.token,d.token,accepted.gameId);l.resign(c.token,{gameId:accepted.gameId});
  assert.equal(s.game(a.id,old.id).status,'rated');
  assert.equal(s.profile(a.id).ratings.find(r=>r.category==='rapid').elo,1216);
  assert.equal(s.game(c.id,accepted.gameId).friendly,true);
  assert.equal(s.profile(c.id).ratings.find(r=>r.category==='rapid').elo,1200);
 }finally{s.close();}
});
test('unsaved registered results reserve capacity, survive retention expiry and persist once after recovery',async()=>{
 const s=store();try{
  const a=await verified(s,'alice'),b=await verified(s,'bob');
  const {l,newToken,advance}=setup({accounts:s,maxRooms:1,maxRetainedRooms:1,retentionMs:100});
  l.attachAccount(a.token,a.id);l.attachAccount(b.token,b.id);
  let g=ready(l,a.token,b.token,pair(l,a.token,b.token).id);
  const id=g.id;
  g=l.move(a.token,{gameId:id,revision:g.revision,from:'e2',to:'e4'}).game;
  g=l.move(b.token,{gameId:id,revision:g.revision,from:'e7',to:'e5'}).game;
  const finish=s.finish;let reject=true;s.finish=game=>{if(reject)throw Error('synthetic storage error');return finish(game);};
  assert.equal(l.resign(b.token,{gameId:id}).game.saved,false);
  advance(101);assert.equal(l.status(a.token).game.id,id);assert.equal(l.join(a.token,{format:'rapid'}).game.saved,false);
  const c=newToken(),d=newToken();l.join(c,{format:'rapid'});assert.equal(l.join(d,{format:'rapid'}).state,'waiting');
  reject=false;l.sweep();assert.equal(l.status(c).state,'game');
  assert.equal(s.game(a.id,id).status,'rated');
  l.sweep();assert.equal(s.profile(a.id).ratings.find(r=>r.category==='rapid').played,1);
 }finally{s.close();}
});
test('HTTP API rejects identifier-less and mismatched commands; correct commands still work',async()=>{
 const {l}=setup();const origin='http://127.0.0.1:4300',server=makeServer({origin,lobby:l});
 await new Promise(r=>server.listen(4290,'127.0.0.1',r));
 const req=(path,token='',body={})=>fetch('http://127.0.0.1:4290/v1/'+path,{method:'POST',headers:{Connection:'close',Origin:origin,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
 try{
  const health=await fetch('http://127.0.0.1:4290/v1/health',{headers:{Origin:origin}}).then(r=>r.json());assert.equal(health.gameIdRequired,true);
  const a=(await req('session').then(r=>r.json())).token,b=(await req('session').then(r=>r.json())).token;
  await req('join',a,{format:'rapid'});const g=(await req('join',b,{format:'rapid'}).then(r=>r.json())).game;
  assert.equal((await req('ready',a,{})).status,409);
  assert.equal((await req('ready',a,{gameId:'not-current'})).status,409);
  assert.equal((await req('ready',a,{gameId:g.id})).status,200);
  const active=(await req('ready',b,{gameId:g.id}).then(r=>r.json())).game;
  assert.equal((await req('move',a,{from:'e2',to:'e4',revision:active.revision})).status,409);
  assert.equal((await req('move',a,{gameId:g.id,from:'e2',to:'e4',revision:active.revision})).status,200);
 }finally{await new Promise(r=>server.close(r));}
});
test('reclaimed rooms preserve leaderboard isolation, saved rated results and disclosed profile privacy',async()=>{
 const s=store();try{
  const a=await verified(s,'alice',true),b=await verified(s,'bob',true),c=await verified(s,'carol',false);
  const {l,newToken}=setup({accounts:s,maxRooms:1,maxRetainedRooms:2});
  for(const p of [a,b,c])l.attachAccount(p.token,p.id);
  assert.equal(s.social.dashboard(a.id).privacy.profile,true);
  assert.equal(s.social.dashboard(a.id).privacy.history,false);
  assert.equal(s.social.dashboard(a.id).privacy.presence,false);
  assert.equal(s.social.dashboard(c.id).privacy.profile,false);
  let g=ready(l,a.token,b.token,pair(l,a.token,b.token,'blitz3').id);
  const ratedId=g.id;
  g=l.move(a.token,{gameId:ratedId,revision:g.revision,from:'e2',to:'e4'}).game;
  g=l.move(b.token,{gameId:ratedId,revision:g.revision,from:'e7',to:'e5'}).game;
  assert.equal(l.resign(b.token,{gameId:ratedId}).game.saved,true);
  assert.equal(l.resign(b.token,{gameId:ratedId}).game.saved,true);
  const standings=()=>s.social.leaderboard(null,{category:'blitz'}).entries.map(p=>[p.handle,p.rank,p.elo,p.played]);
  const before=[['alice',1,1216,1],['bob',2,1184,1]];
  assert.deepEqual(standings(),before);
  assert.equal(s.social.leaderboard(null,{category:'rapid'}).rankedCount,0);
  assert.equal(s.game(a.id,ratedId).status,'rated');
  assert.throws(()=>s.social.publicGame(null,{id:ratedId}),/not found/);
  // The guest pair starts immediately despite the retained ranked result.
  const guestA=newToken(),guestB=newToken();
  const guest=ready(l,guestA,guestB,pair(l,guestA,guestB,'blitz3').id);
  l.resign(guestB,{gameId:guest.id});
  assert.deepEqual(standings(),before);
  s.social.setPrivacy(c.id,{profile:true,history:false,presence:false});
  s.social.friend(a.id,{action:'request',handle:'carol'});s.social.friend(c.id,{action:'accept',handle:'alice'});
  const challenge=s.social.challenge(a.id,{action:'send',handle:'carol',format:'blitz3'}).challenges[0];
  const friendly=s.social.challenge(c.id,{action:'accept',id:challenge.id},(from,to,format)=>l.friendGame(from,to,format));
  g=ready(l,a.token,c.token,friendly.gameId);
  g=l.move(a.token,{gameId:g.id,revision:g.revision,from:'e2',to:'e4'}).game;
  g=l.move(c.token,{gameId:g.id,revision:g.revision,from:'e7',to:'e5'}).game;
  l.resign(c.token,{gameId:g.id});
  assert.equal(s.game(a.id,friendly.gameId).friendly,true);
  assert.deepEqual(standings().filter(row=>row[3]>0),before);
  assert.equal(s.profile(c.id).ratings.find(r=>r.category==='blitz').played,0);
  s.social.setPrivacy(b.id,{profile:false,history:false,presence:false});
  assert.equal(standings().some(row=>row[0]==='bob'),false);
  assert.equal(s.social.leaderboard(b.id,{category:'blitz'}).my.publicProfile,false);
  assert.equal(s.game(b.id,ratedId).status,'rated');
 }finally{s.close();}
});
