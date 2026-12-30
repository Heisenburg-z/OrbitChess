'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {openAccounts}=require('./accounts.cjs');
const {createLobby}=require('./lobby.cjs');
const {makeServer}=require('./server.cjs');
const {Chess}=require('chess.js');
const {randomBytes}=require('node:crypto');
const password='local-test-password-123';
const codes=new Map();
function store(options={}){return openAccounts(':memory:',{sendVerificationMail:async(email,code)=>codes.set(email,code),...options});}
async function verified(s,handle){const email=handle+'@example.invalid',p=await s.register({handle,email,password});const a=s.verify(s.authenticatePending(p.pendingToken),{code:codes.get(email)});return {token:a.token,id:s.authenticate(a.token),handle};}
const privacy=(profile=true,history=true,presence=true)=>({profile,history,presence});
function completed(s,a,b,format='rapid',friendly=false){
 const id=randomBytes(18).toString('base64url'),chess=new Chess();s.begin({id,whiteId:a.id,blackId:b.id,format,fen:chess.fen(),friendly});
 chess.move('e4');chess.move('e5');s.finish({id,moves:chess.history(),fen:chess.fen(),result:{winner:'w',reason:'resigned'}});return id;
}
test('private defaults, verified public profiles, safe fields, opt-in both-party history and visibility revocation',async()=>{
 const s=store();try{
  const a=await verified(s,'alice'),b=await verified(s,'bob'),c=await verified(s,'carol');
  const pending=await s.register({handle:'unverified',password,email:'unverified@example.invalid'});
  const id=completed(s,a,b);
  assert.deepEqual(s.social.dashboard(a.id).privacy,privacy(false,false,false));
  assert.deepEqual(s.social.search(null,{}).players,[]);
  assert.throws(()=>s.social.viewProfile(c.id,{handle:a.handle}),/not found/);
  assert.throws(()=>s.social.friend(c.id,{handle:a.handle,action:'remove'}),/not found/);
  assert.throws(()=>s.social.friend(c.id,{handle:a.handle,action:'accept'}),/not found/);
  assert.throws(()=>s.social.publicGame(c.id,{id}),/not found/);
  assert.equal(s.social.publicGame(a.id,{id}).moves.length,2);
  assert.throws(()=>s.social.setPrivacy(a.id,privacy(false,true,false)),/requires/);
  s.social.setPrivacy(a.id,privacy());s.social.setPrivacy(b.id,privacy(true,false,false));
  const listed=s.social.search(null,{query:'ali'});assert.deepEqual(listed.players.map(x=>x.handle),['alice']);
  assert.deepEqual(Object.keys(listed.players[0]).sort(),['handle','historyShared','joinedAt','online','ratings','relationship','self'].sort());
  assert.ok(!JSON.stringify(listed).includes('example.invalid'));
  assert.deepEqual(s.social.viewProfile(c.id,{handle:a.handle}).games,[]);
  assert.throws(()=>s.social.publicGame(null,{id}),/not found/);
  s.social.setPrivacy(b.id,privacy());
  assert.deepEqual(s.social.viewProfile(c.id,{handle:a.handle}).games.map(x=>x.id),[id]);
  const shared=s.social.publicGame(null,{id});assert.deepEqual(shared.moves,['e4','e5']);assert.equal(shared.white,'alice');assert.equal(shared.black,'bob');assert.equal(shared.friendly,false);
  assert.equal(shared.email,undefined);assert.equal(shared.white_id,undefined);assert.equal(shared.password,undefined);
  s.safety.block(c.id,b.id);assert.throws(()=>s.social.publicGame(c.id,{id}),/not found/);assert.deepEqual(s.social.viewProfile(c.id,{handle:a.handle}).games,[]);
  s.social.setPrivacy(b.id,privacy(false,false,false));assert.throws(()=>s.social.publicGame(null,{id}),/not found/);assert.equal(s.social.publicGame(b.id,{id}).moves.length,2);
  assert.equal(s.authenticate(pending.pendingToken),null);
 }finally{s.close();}
});
test('friend requests and presence are scoped; block and removal cancel relationships and challenges',async()=>{
 let now=1_000_000;const s=store({now:()=>now});try{
  const a=await verified(s,'alice'),b=await verified(s,'bob'),c=await verified(s,'carol');
  assert.throws(()=>s.social.friend(a.id,{handle:b.handle,action:'request'}),/not found/);
  s.social.setPrivacy(b.id,privacy(true,false,true));
  const sent=s.social.friend(a.id,{handle:b.handle,action:'request'});assert.equal(sent[0].relationship,'sent');
  assert.equal(s.social.friend(a.id,{handle:b.handle,action:'request'}).length,1);
  assert.throws(()=>s.social.friend(a.id,{handle:b.handle,action:'accept'}),/no longer/);
  assert.throws(()=>s.social.friend(c.id,{handle:a.handle,action:'accept'}),/not found/);
  assert.equal(s.social.dashboard(b.id).friends[0].relationship,'received');
  s.social.friend(b.id,{handle:a.handle,action:'accept'});
  s.social.touch(b.id);assert.equal(s.social.dashboard(a.id).friends[0].online,true);
  now+=45_001;assert.equal(s.social.dashboard(a.id).friends[0].online,false);
  s.social.setPrivacy(b.id,privacy(true,false,false));assert.equal(s.social.dashboard(a.id).friends[0].online,null);
  assert.throws(()=>s.social.challenge(c.id,{action:'send',handle:b.handle,format:'rapid'}),/accepted friend/);
  const challenge=s.social.challenge(a.id,{action:'send',handle:b.handle,format:'rapid'}).challenges[0];
  assert.throws(()=>s.social.challenge(c.id,{action:'accept',id:challenge.id},()=>assert.fail()),/not found/);
  assert.throws(()=>s.social.challenge(a.id,{action:'accept',id:challenge.id},()=>assert.fail()),/recipient/);
  s.safety.block(b.id,a.id);assert.deepEqual(s.social.dashboard(a.id).friends,[]);assert.deepEqual(s.social.dashboard(a.id).challenges,[]);
  assert.throws(()=>s.social.challenge(b.id,{action:'accept',id:challenge.id},()=>assert.fail()),/not found/);
  assert.throws(()=>s.social.viewProfile(a.id,{handle:b.handle}),/not found/);
 }finally{s.close();}
});
test('friendly challenge acceptance pairs exactly once; friend match archive visible and Elo unchanged',async()=>{
 const s=store();try{
  const a=await verified(s,'alice'),b=await verified(s,'bob'),c=await verified(s,'carol');
  const l=createLobby({accounts:s,chooseWhite:()=>true});
  s.social.setPrivacy(b.id,privacy());s.social.setPrivacy(a.id,privacy());s.social.friend(a.id,{action:'request',handle:b.handle});s.social.friend(b.id,{action:'accept',handle:a.handle});
  l.attachAccount(a.token,a.id);l.attachAccount(b.token,b.id);l.attachAccount(c.token,c.id);
  const challenge=s.social.challenge(a.id,{action:'send',handle:b.handle,format:'blitz3'}).challenges[0];
  const accept=()=>s.social.challenge(b.id,{action:'accept',id:challenge.id},(from,to,f)=>l.friendGame(from,to,f));
  const r=accept();assert.throws(accept,/not found/);assert.equal(l.getFriendGame(a.id).id,r.gameId);assert.equal(l.getFriendGame(b.id).id,r.gameId);assert.equal(l.getFriendGame(c.id),null);
  assert.equal(l.status(a.token).game.friendly,true);assert.equal(l.status(b.token).game.ranked,true);assert.equal(l.status(c.token).state,'idle');
  l.ready(a.token,{gameId:r.gameId});l.ready(b.token,{gameId:r.gameId});let g=l.status(a.token).game;
  g=l.move(a.token,{gameId:g.id,from:'e2',to:'e4',revision:g.revision}).game;
  g=l.move(b.token,{gameId:g.id,from:'e7',to:'e5',revision:g.revision}).game;l.resign(b.token,{gameId:g.id});
  assert.equal(s.game(a.id,g.id).status,'unrated');assert.equal(s.game(a.id,g.id).friendly,true);assert.equal(s.profile(a.id).ratings.find(r=>r.category==='blitz').elo,1200);
  assert.equal(s.social.publicGame(null,{id:g.id}).friendly,true);assert.deepEqual(s.social.dashboard(a.id).progress.blitz,[]);
  const rated=completed(s,a,b,'blitz');assert.equal(s.social.dashboard(a.id).progress.blitz.length,2);assert.equal(s.social.dashboard(a.id).progress.blitz[1].rating,1216);
  assert.equal(s.social.dashboard(a.id).recent.some(x=>x.id===rated),true);
 }finally{s.close();}
});
test('challenge expiry and stale account tokens cannot allocate a game',async()=>{
 let now=1_000_000;const s=store({now:()=>now});try{
  const a=await verified(s,'alice'),b=await verified(s,'bob');const l=createLobby({accounts:s,chooseWhite:()=>true});
  s.social.setPrivacy(b.id,privacy());s.social.friend(a.id,{action:'request',handle:b.handle});s.social.friend(b.id,{action:'accept',handle:a.handle});l.attachAccount(a.token,a.id);l.attachAccount(b.token,b.id);
  let c=s.social.challenge(a.id,{action:'send',handle:b.handle,format:'rapid'}).challenges[0];now+=2*60_000+1;assert.throws(()=>s.social.challenge(b.id,{action:'accept',id:c.id},()=>assert.fail()),/not found/);
  c=s.social.challenge(a.id,{action:'send',handle:b.handle,format:'rapid'}).challenges[0];s.logout(a.token);
  assert.throws(()=>s.social.challenge(b.id,{action:'accept',id:c.id},(from,to,f)=>l.friendGame(from,to,f)),/unavailable/);assert.equal(l.getFriendGame(a.id),null);
 }finally{s.close();}
});
test('social HTTP boundaries enforce origin, verified bearer and public opt-in',async()=>{
 const s=store(),origin='http://127.0.0.1:4300',server=makeServer({accounts:s,origin});await new Promise(resolve=>server.listen(4290,'127.0.0.1',resolve));
 const call=(p,body={},token='',headers={})=>fetch('http://127.0.0.1:4290/v1/'+p,{method:'POST',headers:{Connection:'close',Origin:origin,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...headers},body:JSON.stringify(body)});
 try{
  const a=await verified(s,'alice');
  assert.equal((await call('social/dashboard')).status,401);assert.equal((await call('players/search',{},'',{Origin:'https://evil.invalid'})).status,403);
  assert.equal((await call('players/profile',{handle:'alice'})).status,404);
  assert.equal((await call('social/privacy',privacy(),a.token)).status,200);assert.equal((await call('players/profile',{handle:'alice'})).status,200);
  assert.equal((await call('social/challenge',{action:'send',handle:'alice',format:'rapid'},a.token)).status,403);
  s.logout(a.token);assert.equal((await call('players/search',{},a.token)).status,401);
 }finally{await new Promise(resolve=>server.close(resolve));s.close();}
});
