'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {mkdtempSync,rmSync}=require('node:fs'),{tmpdir}=require('node:os'),{join}=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {openBotArena}=require('./bot-arena.cjs'),{openAccounts}=require('./accounts.cjs'),{makeServer}=require('./server.cjs');
const {Chess}=require('chess.js');
function fixture(options={}){
 let time=100000;const db=new DatabaseSync(':memory:');db.exec("PRAGMA foreign_keys=ON; CREATE TABLE accounts(id TEXT PRIMARY KEY); INSERT INTO accounts VALUES('a'),('b'),('c');");
 const arena=openBotArena(db,{now:()=>time,whiteFirst:()=>true,...options});
 const make=(owner,name)=>arena.manage(owner,'register',{name});
 const a=make('a','WhiteBot'),b=make('b','BlackBot');
 const cmd=(bot,action,body={})=>arena.command(bot.id,action,body);
 const start=()=>{assert.equal(cmd(a,'join',{afterGameId:null}).state,'waiting');time+=1;const g=cmd(b,'join',{afterGameId:null}).game;return cmd(a,'status').game;};
 return {db,arena,a,b,cmd,start,advance:ms=>time+=ms};
}
test('bot keys hashed, separate owners, resource bounds, rotation, revoke',()=>{
 const {db,arena,a,b}=fixture({maxBots:3,maxPerOwner:2});try{
  assert.equal(arena.auth(a.key),a.id);assert.equal(arena.auth('A'.repeat(43)),null);
  assert.notEqual(db.prepare('SELECT key_hash FROM arena_bots WHERE id=?').get(a.id).key_hash,a.key);
  assert.equal(JSON.stringify(arena.manage('a','list',{})).includes(a.key),false);
  assert.throws(()=>arena.manage('b','rotate',{botId:a.id}),/not found/);
  assert.throws(()=>arena.manage('a','register',{name:'whitebot'}),/taken/);
  arena.manage('a','register',{name:'Another'});
  assert.throws(()=>arena.manage('a','register',{name:'Full'}),/capacity/);
  assert.throws(()=>arena.manage('b','register',{name:'Full'}),/capacity/);
  const renewed=arena.manage('a','rotate',{botId:a.id});assert.equal(arena.auth(a.key),null);assert.equal(arena.auth(renewed.key),a.id);
  arena.manage('a','revoke',{botId:a.id});assert.equal(arena.auth(renewed.key),null);
  assert.equal(arena.auth(b.key),b.id);
 }finally{db.close();}
});
test('matchmaking, versioned legal UCI, idempotency, authoritative mate, private PGN',()=>{
 const {db,arena,a,b,cmd,start}=fixture();try{
  const g=start();assert.equal(g.kind,'bot-arena');assert.equal(g.color,'w');assert.equal(g.fen,new Chess().fen());
  const move=(bot,revision,uci,gameId=g.id)=>cmd(bot,'move',{gameId,revision,uci}).game;
  assert.throws(()=>move(b,0,'e7e5'),/status/);
  assert.throws(()=>move(a,0,'e2e5'),/Illegal/);
  assert.throws(()=>move(a,0,'f2f3','wrong'),/status/);
  assert.equal(move(a,0,'f2f3').revision,1);
  assert.equal(move(a,0,'f2f3').revision,1);
  assert.throws(()=>move(a,0,'g2g4'),/status/);
  move(b,1,'e7e5');move(a,2,'g2g4');const done=move(b,3,'d8h4');
  assert.deepEqual(done.result,{winner:'b',reason:'checkmate'});
  assert.equal(move(b,3,'d8h4').revision,4);
  const h=arena.manage('a','history',{botId:a.id});assert.equal(h.games[0].id,g.id);
  const pgn=arena.manage('b','pgn',{botId:b.id,gameId:g.id}).pgn;assert.match(pgn,/0-1/);assert.match(pgn,/Qh4#/);
  assert.throws(()=>arena.manage('c','pgn',{botId:a.id,gameId:g.id}),/not found/);
  assert.throws(()=>cmd(a,'join',{afterGameId:null}),/status/);
  assert.equal(cmd(a,'join',{afterGameId:g.id}).state,'waiting');
  const next=cmd(b,'join',{afterGameId:g.id}).game;assert.notEqual(next.id,g.id);
  assert.throws(()=>move(a,0,'e2e4'),/status/);
 }finally{db.close();}
});
test('deadlines survive rejected late moves; lease expires; revocation aborts',()=>{
 const {db,arena,a,b,cmd,start,advance}=fixture();try{
  const g=start();advance(14999);assert.equal(cmd(a,'status').game.clock.moveRemainingMs,1);advance(1);
  assert.throws(()=>cmd(a,'move',{gameId:g.id,revision:0,uci:'e2e4'}),/status/);
  assert.deepEqual(cmd(a,'status').lastGame.result,{winner:'b',reason:'timeout'});
  assert.equal(cmd(a,'join',{afterGameId:g.id}).state,'waiting');advance(30000);assert.equal(cmd(a,'status').state,'idle');
  cmd(a,'join',{afterGameId:g.id});const next=cmd(b,'join',{afterGameId:g.id}).game;
  arena.manage('a','revoke',{botId:a.id});assert.deepEqual(cmd(b,'status').lastGame.result,{winner:null,reason:'revoked'});
  assert.equal(arena.manage('b','history',{botId:b.id}).games[0].id,next.id);
 }finally{db.close();}
});
test('full HTTP pilot: origin boundaries, verified identity, no cross-use or human rating writes, persistence on restart',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'orbit-arena-'));const dbFile=join(dir,'test.sqlite'),codes=new Map();let now=100000;
 const open=()=>openAccounts(dbFile,{botArenaEnabled:true,now:()=>now,sendVerificationMail:async(email,code)=>codes.set(email,code)});
 let s=open(),server;const origin='http://127.0.0.1:4300';
 async function player(handle){const email=handle+'@example.invalid';const pending=await s.register({handle,email,password:'synthetic-pass-123'});return {pending:pending.pendingToken,...s.verify(s.authenticatePending(pending.pendingToken),{code:codes.get(email)})};}
 async function start(){server=makeServer({origin,accounts:s,now:()=>now});await new Promise(r=>server.listen(4290,'127.0.0.1',r));}
 async function req(path,token,body={},browser=true,method='POST'){
  const res=await fetch('http://127.0.0.1:4290/v1/'+path,{method,headers:{Connection:'close',...(browser?{Origin:origin}:{}),'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(method==='POST'?{body:JSON.stringify(body)}:{})});return {status:res.status,data:await res.json(),cors:res.headers.get('Access-Control-Allow-Origin')};
 }
 try{
  const a=await player('alice'),b=await player('bob');await start();
  assert.equal((await req('health',null,{},true,'GET')).data.botArena,true);
  const owner='arena/owner/',engine='arena/engine/';
  assert.equal((await req(owner+'register',a.pending,{name:'Nope'})).status,401);
  assert.equal((await req(owner+'register',a.token,{name:'NoOrigin'},false)).status,403);
  const aa=(await req(owner+'register',a.token,{name:'Alpha'})).data,bb=(await req(owner+'register',b.token,{name:'Beta'})).data;
  assert.equal((await req(engine+'status',aa.key,{},true)).status,403);
  assert.equal((await req(engine+'status',a.token,{},false)).status,401);
  assert.equal((await req('join',aa.key)).status,401);
  assert.equal((await req('session',null,{},false)).status,403);
  assert.equal((await req(owner+'list',aa.key)).status,401);
  assert.equal((await req(engine+'join',aa.key,{afterGameId:null},false)).data.state,'waiting');
  const g=(await req(engine+'join',bb.key,{afterGameId:null},false)).data.game;
  const w=g.color==='w'?bb:aa,k=g.color==='w'?aa:bb;
  assert.equal((await req(engine+'move',w.key,{gameId:g.id,revision:0,uci:'e2e4'},false)).data.game.revision,1);
  await new Promise(r=>server.close(r));server=null;s.close();s=open();await start();
  const state=(await req(engine+'status',k.key,{},false)).data.game;assert.equal(state.revision,1);
  assert.equal((await req(engine+'move',k.key,{gameId:g.id,revision:1,uci:'e7e5'},false)).data.game.revision,2);
  now+=15000;assert.equal((await req(engine+'status',w.key,{},false)).data.lastGame.result.reason,'timeout');
  assert.deepEqual(s.profile(s.authenticate(a.token)).ratings,a.profile.ratings);
  assert.equal(s.history(s.authenticate(a.token)).games.length,0);
  const pgn=await req(owner+'pgn',a.token,{botId:aa.id,gameId:g.id});assert.equal(pgn.status,200);assert.match(pgn.data.pgn,/e4 e5/);
  assert.equal((await req(owner+'pgn',b.token,{botId:aa.id,gameId:g.id})).status,404);
 }finally{if(server)await new Promise(r=>server.close(r));s.close();rmSync(dir,{recursive:true,force:true});}
});
test('default disabled; no machine route by default',async()=>{
 const s=openAccounts(':memory:');const server=makeServer({origin:'http://127.0.0.1:4300',accounts:s});
 await new Promise(r=>server.listen(4290,'127.0.0.1',r));try{
  const h=await fetch('http://127.0.0.1:4290/v1/health');assert.equal((await h.json()).botArena,false);
  const r=await fetch('http://127.0.0.1:4290/v1/arena/engine/status',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});assert.equal(r.status,503);
 }finally{await new Promise(r=>server.close(r));s.close();}
});
test('repetition is detected from durable history; promotion requires explicit piece',()=>{
 const {db,a,b,cmd,start}=fixture();try{
  const g=start();let revision=0;
  for(const uci of ['g1f3','g8f6','f3g1','f6g8','g1f3','g8f6','f3g1','f6g8']){
   const r=cmd(revision%2?b:a,'move',{gameId:g.id,revision,uci}).game;revision++;if(revision===8)assert.deepEqual(r.result,{winner:null,reason:'draw'});
  }
  // New game color is dynamically assigned. Force a known sequence to promotion.
  cmd(a,'join',{afterGameId:g.id});const next=cmd(b,'join',{afterGameId:g.id}).game;
  const w=next.color==='w'?b:a,k=next.color==='w'?a:b;
  for(const [i,uci] of ['a2a4','h7h5','a4a5','h5h4','a5a6','h4h3','a6b7','h3g2'].entries())cmd(i%2?k:w,'move',{gameId:next.id,revision:i,uci});
  assert.throws(()=>cmd(w,'move',{gameId:next.id,revision:8,uci:'b7a8'}),/Illegal/);
  const promoted=cmd(w,'move',{gameId:next.id,revision:8,uci:'b7a8n'}).game;
  assert.match(promoted.moves[8],/=N/);assert.equal(new Chess(promoted.fen).get('a8').type,'n');
 }finally{db.close();}
});
test('one active room cap and total retained cap do not touch human capacity',()=>{
 const {db,arena,a,b,cmd,start,advance}=fixture({maxActive:1,maxQueue:2,maxGames:1});try{
  const c=arena.manage('c','register',{name:'Third'}),d=arena.manage('c','register',{name:'Fourth'}),e=arena.manage('b','register',{name:'Fifth'});
  const g=start();assert.throws(()=>cmd(c,'join',{afterGameId:null}),/capacity/);
  // The total game cap stops the next admission even before this match ends.
  assert.throws(()=>cmd(d,'join',{afterGameId:null}),/capacity/);
  assert.throws(()=>cmd(e,'join',{afterGameId:null}),/capacity/);
  advance(15000);assert.equal(cmd(a,'status').lastGame.result.reason,'timeout');
  assert.throws(()=>cmd(a,'join',{afterGameId:g.id}),/capacity/);
 }finally{db.close();}
});
test('queue cap, idle cancellation and one concurrent match per bot',()=>{
 const {db,arena,a,b,cmd,start,advance}=fixture({maxActive:1,maxQueue:2});try{
  const c=arena.manage('c','register',{name:'Third'}),d=arena.manage('c','register',{name:'Fourth'}),e=arena.manage('b','register',{name:'Fifth'});
  const g=start();assert.equal(cmd(a,'join',{afterGameId:null}).game.id,g.id);
  assert.equal(cmd(c,'join',{afterGameId:null}).state,'waiting');
  assert.equal(cmd(d,'join',{afterGameId:null}).state,'waiting');
  assert.throws(()=>cmd(e,'join',{afterGameId:null}),/queue is full/);
  assert.throws(()=>cmd(c,'cancel',{afterGameId:g.id}),/status/);
  assert.equal(cmd(c,'cancel',{afterGameId:null}).state,'idle');
  assert.equal(cmd(e,'join',{afterGameId:null}).state,'waiting');
  advance(15000);assert.equal(cmd(d,'status').state,'game');
  assert.equal(cmd(e,'status').game.id,cmd(d,'status').game.id);
  assert.notEqual(cmd(e,'status').game.id,g.id);
 }finally{db.close();}
});
test('anonymous Arena throttling cannot starve authenticated status or moves, even at the shared IP or global limit',async()=>{
 const http=require('node:http');const codes=new Map();let now=100000;
 const s=openAccounts(':memory:',{botArenaEnabled:true,now:()=>now,sendVerificationMail:async(email,code)=>codes.set(email,code)});
 const origin='https://chess.devorbit.co.za',server=makeServer({origin,edge:'cloudflare',accounts:s,now:()=>now});
 const agent=new http.Agent({keepAlive:true,maxSockets:1});
 const req=(action,{ip='192.0.2.1',key,body={},owner=false,method='POST'}={})=>new Promise((resolve,reject)=>{
  const data=JSON.stringify(body);
  const r=http.request({hostname:'127.0.0.1',port:4290,agent,method,path:'/v1/arena/'+(owner?'owner/':'engine/')+action,headers:{Host:'chess-api.devorbit.co.za','CF-Connecting-IP':ip,'Content-Type':'application/json',...(method==='POST'?{'Content-Length':Buffer.byteLength(data)}:{}),...(owner?{Origin:origin}:{}),...(key?{Authorization:'Bearer '+key}:{})}},res=>{
   let out='';res.setEncoding('utf8');res.on('data',x=>out+=x);res.on('end',()=>resolve({status:res.statusCode,data:out?JSON.parse(out):null}));
  });r.on('error',reject);r.end(method==='POST'?data:undefined);
 });
 async function player(handle){const email=handle+'@example.invalid',p=await s.register({handle,email,password:'synthetic-pass-123'});return s.verify(s.authenticatePending(p.pendingToken),{code:codes.get(email)});}
 try{
  const a=await player('alpha'),b=await player('beta');
  await new Promise(r=>server.listen(4290,'127.0.0.1',r));
  const aa=(await req('register',{owner:true,key:a.token,body:{name:'Alpha'}})).data;
  const bb=(await req('register',{owner:true,key:b.token,body:{name:'Beta'}})).data;
  assert.equal((await req('join',{key:aa.key,body:{afterGameId:null}})).data.state,'waiting');
  const g=(await req('join',{key:bb.key,body:{afterGameId:null}})).data.game,w=g.color==='w'?bb:aa,k=g.color==='w'?aa:bb;
  const bogus='oba1_'+'A'.repeat(43);
  // A fixed, nonexistent synthetic key and missing credentials are enough
  // to fill an anonymous quota; no real network ingress is involved.
  let limited=0;
  for(let i=0;i<365;i++){
   const r=await req('status',{key:i%2?bogus:undefined});assert.ok([401,429].includes(r.status));if(r.status===429)limited++;
  }
  assert.ok(limited>0,'same-IP anonymous requests remain bounded');
  now+=14999;
  const state=await req('status',{key:w.key});
  assert.equal(state.status,200,'valid bot status survives anonymous same-IP throttling');
  assert.equal(state.data.game.clock.moveRemainingMs,1);
  const first=await req('move',{key:w.key,body:{gameId:g.id,revision:0,uci:'e2e4'}});
  assert.equal(first.status,200,'on-time move is not blocked by anonymous traffic');
  assert.equal(first.data.game.revision,1);
  // Fill the global anonymous budget with reserved documentation addresses.
  // An otherwise unused client address must also be throttled.
  for(let n=2;n<=11;n++)for(let i=0;i<360;i++)await req('status',{ip:'192.0.2.'+n,key:bogus});
  assert.equal((await req('list',{ip:'192.0.2.100',owner:true})).status,429,'anonymous global limit reached');
  assert.equal((await req('list',{ip:'192.0.2.100',owner:true,key:a.token})).status,200,'verified owners have a separate control budget');
  assert.equal((await req('list',{ip:'192.0.2.100',owner:true,method:'OPTIONS'})).status,204,'preflight is isolated too');
  now+=14999;
  assert.equal((await req('status',{ip:'192.0.2.100',key:k.key})).status,200);
  const second=await req('move',{ip:'192.0.2.100',key:k.key,body:{gameId:g.id,revision:1,uci:'e7e5'}});
  assert.equal(second.status,200,'global anonymous limit cannot block a legal move');
  assert.equal(second.data.game.revision,2);assert.equal(second.data.game.result,null);
  // Even a bot's own over-polling must not consume its move allowance.
  for(let i=0;i<120;i++)await req('status',{key:w.key});
  assert.equal((await req('status',{key:w.key})).status,429);
  assert.equal((await req('status',{key:k.key})).status,200,'one bot cannot drain another bot status quota');
  const third=await req('move',{key:w.key,body:{gameId:g.id,revision:2,uci:'g1f3'}});
  assert.equal(third.status,200);assert.equal(third.data.game.revision,3);
  // Saturating authenticated non-game control traffic cannot starve play.
  for(let i=0;i<360;i++)await req('list',{owner:true,key:a.token});
  assert.equal((await req('list',{owner:true,key:b.token})).status,429);
  // Moves remain bounded independently for each verified bot (idempotent
  // retries are safe, but still consume only that bot's own move budget).
  for(let i=0;i<240;i++)await req('move',{key:w.key,body:{gameId:g.id,revision:2,uci:'g1f3'}});
  assert.equal((await req('move',{key:w.key,body:{gameId:g.id,revision:2,uci:'g1f3'}})).status,429);
  const fourth=await req('move',{key:k.key,body:{gameId:g.id,revision:3,uci:'b8c6'}});
  assert.equal(fourth.status,200);assert.equal(fourth.data.game.revision,4);
  assert.equal(fourth.data.game.result,null);
  // Authentication still gates the reserved lanes, including wrong scope;
  // neither anonymous credentials nor a verified human bearer can move.
  for(const key of [bogus,a.token,undefined])assert.equal((await req('move',{key,body:{gameId:g.id,revision:4,uci:'d2d4'}})).status,429);
 }finally{agent.destroy();if(server.listening)await new Promise(r=>server.close(r));s.close();}
});
test('spectator reads protected by per-game consent, only bot data, current and finished snapshots',()=>{
 const {db,arena,a,b,cmd,start,advance}=fixture();try{
  const g=start();
  assert.equal(arena.watch(null,'list',{}).active.length,0);
  assert.throws(()=>arena.watch('c','game',{gameId:g.id}),/not found/);
  assert.equal(arena.watch('a','list',{}).active[0].id,g.id);
  const own=arena.watch('a','game',{gameId:g.id}).game;
  assert.equal(own.revision,0);assert.deepEqual(own.mine,[{name:'WhiteBot',shared:false}]);assert.equal(own.shared,false);
  assert.throws(()=>arena.manage('c','visibility',{botId:a.id,gameId:g.id,shared:true}),/not found/);
  arena.manage('a','visibility',{botId:a.id,gameId:g.id,shared:true});
  assert.throws(()=>arena.watch(null,'game',{gameId:g.id}),/not found/);
  arena.manage('b','visibility',{botId:b.id,gameId:g.id,shared:true});
  const pub=arena.watch(null,'game',{gameId:g.id}).game;
  assert.equal(pub.shared,true);assert.deepEqual(pub.mine,[]);
  for(const k of ['color','owner','botId','key','key_hash']) assert.ok(!(k in pub));
  assert.ok(!JSON.stringify(pub).includes(a.id));assert.ok(!JSON.stringify(pub).includes(a.key));
  advance(1000);assert.equal(arena.watch(null,'game',{gameId:g.id}).game.clock.moveRemainingMs,14000);
  for(const [i,uci] of ['f2f3','e7e5','g2g4','d8h4'].entries())cmd(i%2?b:a,'move',{gameId:g.id,revision:i,uci});
  const finished=arena.watch(null,'game',{gameId:g.id}).game;
  assert.deepEqual(finished.result,{winner:'b',reason:'checkmate'});assert.equal(finished.revision,4);assert.equal(finished.moves[3],'Qh4#');
  assert.equal(arena.watch(null,'list',{}).finished[0].id,g.id);
  assert.equal(arena.watch('a','list',{scope:'mine'}).finished[0].id,g.id);
  assert.equal(arena.watch('c','list',{scope:'mine'}).finished.length,0);
  assert.throws(()=>arena.watch(null,'list',{scope:'mine'}),/Sign in/);
  arena.manage('a','visibility',{botId:a.id,gameId:g.id,shared:false});
  assert.throws(()=>arena.watch(null,'game',{gameId:g.id}),/not found/);
  assert.equal(arena.watch('b','game',{gameId:g.id}).game.shared,false);
  assert.throws(()=>arena.watch(null,'list',{offset:-1}),/Invalid page/);
 }finally{db.close();}
});
test('spectator throttling independent of legitimate moves, origin and credentials respected',async()=>{
 const codes=new Map(),s=openAccounts(':memory:',{botArenaEnabled:true,sendVerificationMail:async(email,code)=>codes.set(email,code)});
 const origin='http://127.0.0.1:4300',server=makeServer({origin,accounts:s});
 async function owner(handle){const email=handle+'@example.invalid',r=await s.register({handle,email,password:'synthetic-pass-123'});return s.verify(s.authenticatePending(r.pendingToken),{code:codes.get(email)}).token;}
 await new Promise(r=>server.listen(4290,'127.0.0.1',r));
 async function call(path,token,body={},browser=true){const r=await fetch('http://127.0.0.1:4290/v1/arena/'+path,{method:'POST',headers:{'Content-Type':'application/json',Connection:'close',...(browser?{Origin:origin}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});return [r.status,await r.json()];}
 try{
  const a=await owner('spectator_a'),b=await owner('spectator_b'),[,aa]=await call('owner/register',a,{name:'WatchWhite'}),[,bb]=await call('owner/register',b,{name:'WatchBlack'});
  await call('engine/join',aa.key,{afterGameId:null},false);const [,joined]=await call('engine/join',bb.key,{afterGameId:null},false),g=joined.game,w=g.color==='w'?bb:aa;
  assert.equal((await call('watch/game',null,{gameId:g.id}))[0],404);
  assert.equal((await call('watch/game',a,{gameId:g.id}))[0],200);
  assert.equal((await call('watch/list',aa.key))[0],401);
  assert.equal((await call('watch/list',null,{},false))[0],403);
  let status;for(let i=0;i<151;i++)[status]=await call('watch/list',null);
  assert.equal(status,429);
  assert.equal((await call('engine/status',w.key,{},false))[0],200);
  assert.equal((await call('engine/move',w.key,{gameId:g.id,revision:0,uci:'e2e4'},false))[0],200);
 }finally{await new Promise(r=>server.close(r));s.close();}
});
