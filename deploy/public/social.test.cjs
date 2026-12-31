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
  assert.deepEqual(Object.keys(listed.players[0]).sort(),['title','avatar','country','handle','historyShared','joinedAt','online','ratings','relationship','self'].sort());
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
  assert.equal((await call('social/identity',{country:'ZA',avatar:'orbit'})).status,401);
  assert.equal((await call('social/identity',{country:'ZA',avatar:'orbit'},a.token,{Origin:'https://evil.invalid'})).status,403);
  assert.equal((await call('social/identity',{country:'ZA',avatar:'https://evil.invalid'},a.token)).status,400);
  assert.deepEqual(await call('social/identity',{country:'ZA',avatar:'rook'},a.token).then(r=>r.json()),{country:'ZA',avatar:'rook'});
  assert.deepEqual(await call('social/identity',{country:null,avatar:null},a.token).then(r=>r.json()),{country:null,avatar:null});
  assert.equal((await call('social/country',{country:'ZA'})).status,401);
  assert.equal((await call('social/country',{country:'ZA'},a.token,{Origin:'https://evil.invalid'})).status,403);
  assert.equal((await call('social/country',{country:'XX'},a.token)).status,400);
  assert.deepEqual(await call('social/country',{country:'ZA'},a.token).then(r=>r.json()),{country:'ZA'});
  assert.deepEqual(await call('social/country',{country:null},a.token).then(r=>r.json()),{country:null});
  assert.equal((await call('social/dashboard')).status,401);assert.equal((await call('players/search',{},'',{Origin:'https://evil.invalid'})).status,403);
  assert.equal((await call('players/profile',{handle:'alice'})).status,404);
  assert.equal((await call('players/leaderboard',{category:'rapid'},'',{Origin:'https://evil.invalid'})).status,403);
  assert.equal((await call('players/head-to-head',{handle:'alice',against:'bob'},'',{Origin:'https://evil.invalid'})).status,403);
  const comparison=await call('players/head-to-head',{handle:'alice',against:'bob'}).then(r=>r.json());assert.equal(comparison.available,false);assert.equal(comparison.stats,null);
  const privateRank=await call('players/leaderboard',{category:'rapid'},a.token).then(r=>r.json());assert.equal(privateRank.my.publicProfile,false);assert.deepEqual(privateRank.entries,[]);
  assert.equal((await call('social/privacy',privacy(),a.token)).status,200);assert.equal((await call('players/profile',{handle:'alice'})).status,200);
  const board=await call('players/leaderboard',{category:'rapid'}).then(r=>r.json());assert.equal(board.my,null);assert.equal(board.entries[0].handle,'alice');assert.equal(board.entries[0].rank,null);
  assert.equal((await call('players/leaderboard',{category:'invalid'})).status,400);
  assert.equal((await call('social/challenge',{action:'send',handle:'alice',format:'rapid'},a.token)).status,403);
  s.logout(a.token);assert.equal((await call('players/search',{},a.token)).status,401);assert.equal((await call('players/leaderboard',{},a.token)).status,401);assert.equal((await call('players/head-to-head',{handle:'alice'},a.token)).status,401);
 }finally{await new Promise(resolve=>server.close(resolve));s.close();}
});

test('leaderboard separates time controls, ties, unplayed accounts, private and blocked players',async()=>{
 const s=store();try{
  const a=await verified(s,'alice'),b=await verified(s,'bob'),c=await verified(s,'carol'),d=await verified(s,'david'),newbie=await verified(s,'newcomer'),hidden=await verified(s,'private_user');
  const pending=await s.register({handle:'pending_user',email:'pending@example.invalid',password});
  s.social.setPrivacy(s.authenticatePending(pending.pendingToken),privacy());
  completed(s,a,b,'blitz3');completed(s,c,d,'blitz');
  completed(s,hidden,newbie,'classical');
  completed(s,b,a,'bullet',true); // friendly here must not affect Elo or rank
  assert.deepEqual(s.social.leaderboard(null,{category:'blitz'}).entries,[]);
  assert.deepEqual(s.social.leaderboard(a.id,{category:'blitz'}).my,{rank:null,elo:1216,played:1,publicProfile:false});
  for(const p of [a,b,c,d,newbie])s.social.setPrivacy(p.id,privacy(true,false,false));
  let page=s.social.leaderboard(a.id,{category:'blitz'});
  assert.deepEqual(page.entries.map(x=>[x.handle,x.rank,x.elo,x.played]),[['alice',1,1216,1],['carol',1,1216,1],['bob',3,1184,1],['david',3,1184,1],['newcomer',null,1200,0]]);
  assert.equal(page.total,5);assert.equal(page.rankedCount,4);assert.equal(page.my.rank,1);assert.equal(page.entries[0].self,true);
  assert.deepEqual(Object.keys(page.entries[0]).sort(),['title','avatar','country','handle','elo','played','wins','losses','draws','rank','self'].sort());
  assert.equal(page.entries.some(x=>x.handle==='private_user'||x.handle==='pending_user'),false);
  assert.equal(JSON.stringify(page).includes('example.invalid'),false);
  assert.equal(s.social.leaderboard(null,{category:'bullet'}).rankedCount,0);
  assert.equal(s.social.leaderboard(null,{category:'rapid'}).rankedCount,0);
  assert.deepEqual(s.social.leaderboard(null,{category:'classical'}).entries[0],{title:null,avatar:null,country:null,handle:'newcomer',rank:1,elo:1184,played:1,wins:0,losses:1,draws:0,self:false});
  assert.equal(s.social.leaderboard(hidden.id,{category:'classical'}).my.publicProfile,false);
  s.safety.block(a.id,c.id);page=s.social.leaderboard(a.id,{category:'blitz'});
  assert.deepEqual(page.entries.map(x=>[x.handle,x.rank]),[['alice',1],['bob',3],['david',3],['newcomer',null]]);
  assert.equal(s.social.leaderboard(c.id,{category:'blitz'}).entries.some(x=>x.handle==='alice'),false);
  assert.equal(s.social.leaderboard(null,{category:'blitz'}).entries.some(x=>x.handle==='carol'),true);
  s.social.setPrivacy(c.id,privacy(false,false,false));
  page=s.social.leaderboard(a.id,{category:'blitz'});assert.deepEqual(page.entries.map(x=>[x.handle,x.rank]),[['alice',1],['bob',2],['david',2],['newcomer',null]]);
  assert.throws(()=>s.social.leaderboard(null,{category:'blitz3'}),/category/);
  assert.throws(()=>s.social.leaderboard(null,{offset:-1}),/page/);
 }finally{s.close();}
});

test('leaderboard pagination does not repeat players and own standing appears outside page',async()=>{
 const s=store();try{
  const players=[];
  for(let i=0;i<22;i++){const p=await verified(s,'player_'+String(i).padStart(2,'0'));s.social.setPrivacy(p.id,privacy(true,false,false));players.push(p);}
  const a=s.social.leaderboard(players[21].id,{category:'rapid'}),b=s.social.leaderboard(players[21].id,{category:'rapid',offset:20});
  assert.equal(a.entries.length,20);assert.equal(a.nextOffset,20);assert.equal(a.total,22);assert.equal(a.my.elo,1200);assert.equal(a.my.rank,null);
  assert.equal(b.entries.length,2);assert.equal(b.nextOffset,null);assert.ok(b.entries[1].self);assert.equal(new Set([...a.entries,...b.entries].map(x=>x.handle)).size,22);
  const empty=s.social.leaderboard(null,{category:'rapid',offset:40});assert.equal(empty.total,22);assert.equal(empty.entries.length,0);
 }finally{s.close();}
});

test('disclosed new signup preference applies after verification and can be switched off; legacy clients stay private',async()=>{
 const s=store();try{
  const old=await verified(s,'existing_private');
  const publicPending=await s.register({handle:'new_public',email:'new_public@example.invalid',password,publicProfile:true});
  const privatePending=await s.register({handle:'new_private',email:'new_private@example.invalid',password,publicProfile:false});
  assert.deepEqual(s.social.search(null,{}).players,[]);assert.deepEqual(s.social.leaderboard(null,{}).entries,[]);
  assert.throws(()=>s.social.viewProfile(null,{handle:'new_public'}),/not found/);
  const a=s.verify(s.authenticatePending(publicPending.pendingToken),{code:codes.get('new_public@example.invalid')});
  const b=s.verify(s.authenticatePending(privatePending.pendingToken),{code:codes.get('new_private@example.invalid')});
  const aid=s.authenticate(a.token),bid=s.authenticate(b.token);
  assert.deepEqual(s.social.dashboard(aid).privacy,privacy(true,false,false));
  assert.deepEqual(s.social.dashboard(bid).privacy,privacy(false,false,false));
  assert.deepEqual(s.social.dashboard(old.id).privacy,privacy(false,false,false));
  assert.deepEqual(s.social.leaderboard(null,{}).entries.map(x=>x.handle),['new_public']);
  assert.equal(s.social.viewProfile(null,{handle:'new_public'}).online,null);
  assert.deepEqual(s.social.viewProfile(null,{handle:'new_public'}).games,[]);
  s.social.setPrivacy(aid,privacy(false,false,false));
  const login=await s.login({handle:'new_public',password,publicProfile:true});assert.equal(s.authenticate(login.token),aid);
  assert.deepEqual(s.social.dashboard(aid).privacy,privacy(false,false,false));assert.deepEqual(s.social.leaderboard(null,{}).entries,[]);
  await assert.rejects(s.register({handle:'bad_choice',password,email:'bad_choice@example.invalid',publicProfile:'true'}),/visibility/);
 }finally{s.close();}
});

test('head-to-head includes only shared completed games, handles reversed colors, draws, and privacy/block changes',async()=>{
 const s=store();try{
  const a=await verified(s,'alice'),b=await verified(s,'bob'),c=await verified(s,'carol');
  const first=completed(s,a,b),second=completed(s,b,a,'blitz'),friendly=completed(s,a,b,'blitz3',true);completed(s,a,c);
  const drawId=randomBytes(18).toString('base64url'),chess=new Chess();
  s.begin({id:drawId,whiteId:b.id,blackId:a.id,format:'rapid',fen:chess.fen()});chess.move('e4');chess.move('e5');s.finish({id:drawId,moves:chess.history(),fen:chess.fen(),result:{winner:null,reason:'agreement'}});
  const unavailable={available:false,players:null,stats:null,games:[],nextOffset:null};
  assert.deepEqual(s.social.headToHead(a.id,{handle:'bob'}),unavailable);
  s.social.setPrivacy(a.id,privacy(true,true,false));s.social.setPrivacy(b.id,privacy(true,false,false));
  assert.deepEqual(s.social.headToHead(a.id,{handle:'bob'}),unavailable);
  assert.deepEqual(s.social.headToHead(null,{handle:'alice',against:'bob'}),unavailable);
  assert.deepEqual(s.social.headToHead(a.id,{handle:'missing'}),unavailable);
  s.social.setPrivacy(b.id,privacy(true,true,false));s.social.setPrivacy(c.id,privacy(true,true,false));
  const comparison=s.social.headToHead(a.id,{handle:'bob'});
  assert.equal(comparison.available,true);assert.deepEqual(comparison.players,['bob','alice']);assert.deepEqual(comparison.stats,{played:4,wins:1,losses:2,draws:1});assert.deepEqual(new Set(comparison.games.map(g=>g.id)),new Set([first,second,friendly,drawId]));
  assert.equal(JSON.stringify(comparison).includes('example.invalid'),false);assert.equal(JSON.stringify(comparison).includes(a.id),false);
  const anonymous=s.social.headToHead(null,{handle:'alice',against:'bob'});assert.deepEqual(anonymous.stats,{played:4,wins:2,losses:1,draws:1});
  // Only the chosen pair is counted; pagination doesn't affect totals.
  assert.equal(s.social.headToHead(null,{handle:'alice',against:'bob',offset:20}).stats.played,4);
  assert.deepEqual(s.social.headToHead(null,{handle:'alice'}),unavailable);
  assert.deepEqual(s.social.headToHead(a.id,{handle:'alice'}),unavailable);
  s.safety.block(c.id,b.id);assert.deepEqual(s.social.headToHead(c.id,{handle:'alice',against:'bob'}),unavailable);
  s.safety.block(a.id,b.id);assert.deepEqual(s.social.headToHead(a.id,{handle:'bob'}),unavailable);
  assert.equal(s.social.headToHead(null,{handle:'alice',against:'bob'}).available,true);
  s.social.setPrivacy(b.id,privacy(false,false,false));assert.deepEqual(s.social.headToHead(null,{handle:'alice',against:'bob'}),unavailable);
  assert.throws(()=>s.social.headToHead(null,{handle:'alice',against:'bob',offset:-1}),/Invalid page/);
 }finally{s.close();}
});
test('country selection is optional, whitelist-only, persistent and follows profile visibility',async()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'orbit-country-')),file=path.join(dir,'accounts.sqlite');
 let s=openAccounts(file,{sendVerificationMail:async(email,code)=>codes.set(email,code)});
 try{
  const a=await verified(s,'flag_player'),b=await verified(s,'other_player');
  assert.equal(s.profile(a.id).country,null);
  for(const country of ['XX','za','<svg>',{},42,undefined,'US/ZA'])assert.throws(()=>s.setCountry(a.id,{country}),/valid country/);
  assert.deepEqual(s.setCountry(a.id,{country:'ZA'}),{country:'ZA'});
  assert.equal(s.profile(a.id).country,'ZA');
  assert.equal(s.identity(a.id,b.id,'rapid').country,null);
  assert.equal(s.identity(a.id,a.id,'rapid').country,'ZA');
  s.social.setPrivacy(a.id,privacy(true,true,true));
  assert.equal(s.social.search(null,{query:'flag_player'}).players[0].country,'ZA');
  assert.equal(s.social.leaderboard(null,{}).entries.find(x=>x.handle===a.handle).country,'ZA');
  assert.equal(s.social.viewProfile(null,{handle:a.handle}).country,'ZA');
  assert.equal(s.identity(a.id,b.id,'rapid').country,'ZA');
  const id=completed(s,a,b);assert.equal(s.game(b.id,id).whiteCountry,'ZA');
  s.social.setPrivacy(a.id,privacy(false,false,false));assert.equal(s.game(b.id,id).whiteCountry,null);
  s.close();s=openAccounts(file);assert.equal(s.profile(a.id).country,'ZA');
  assert.deepEqual(s.setCountry(a.id,{country:null}),{country:null});assert.equal(s.profile(a.id).country,null);
 }finally{s.close();fs.rmSync(dir,{recursive:true,force:true});}
});

test('signup identity persists only after verification; malformed choices reject and visibility gates apply',async()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'orbit-identity-')),file=path.join(dir,'accounts.sqlite');
 let s=openAccounts(file,{sendVerificationMail:async(email,code)=>codes.set(email,code)});
 try{
  const body={handle:'new_identity',email:'new_identity@example.invalid',password,publicProfile:true};
  for(const bad of [{avatar:'<svg>'},{avatar:{}},{avatar:7},{country:'XX'},{country:'za'}])await assert.rejects(s.register({...body,...bad}),/valid (country|profile avatar)/);
  const pending=await s.register({...body,country:'ZA',avatar:'knight'});
  const aid=s.authenticatePending(pending.pendingToken);assert.equal(s.authenticate(pending.pendingToken),null);
  assert.equal(s.social.search(null,{query:body.handle}).players.length,0);assert.throws(()=>s.profile(aid),/Verify/);
  const verifiedAccount=s.verify(aid,{code:codes.get(body.email)});assert.equal(verifiedAccount.profile.country,'ZA');assert.equal(verifiedAccount.profile.avatar,'knight');
  const a={id:aid,handle:body.handle},b=await verified(s,'identity_rival');assert.equal(s.profile(b.id).avatar,null);
  assert.equal(s.social.search(null,{query:body.handle}).players[0].avatar,'knight');
  assert.equal(s.social.leaderboard(null,{}).entries.find(x=>x.handle===body.handle).avatar,'knight');
  assert.equal(s.social.viewProfile(null,{handle:body.handle}).avatar,'knight');
  const id=completed(s,a,b);assert.equal(s.game(b.id,id).whiteAvatar,'knight');
  s.social.setPrivacy(aid,privacy(false,false,false));assert.equal(s.game(b.id,id).whiteAvatar,null);assert.equal(s.identity(aid,b.id,'rapid').avatar,null);
  s.close();s=openAccounts(file);assert.equal(s.profile(aid).avatar,'knight');assert.equal(s.identity(aid,aid,'rapid').country,'ZA');
  for(const choices of [{country:'ZA'},{avatar:'rook'},{country:'XX',avatar:'rook'}])assert.throws(()=>s.setIdentity(aid,choices),/valid/);
  assert.deepEqual(s.setIdentity(aid,{country:null,avatar:null}),{country:null,avatar:null});assert.equal(s.profile(aid).avatar,null);
 }finally{s.close();fs.rmSync(dir,{recursive:true,force:true});}
});
