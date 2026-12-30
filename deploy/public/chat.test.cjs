'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {openAccounts}=require('./accounts.cjs'),{createLobby}=require('./lobby.cjs'),{makeServer}=require('./server.cjs');
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const capture=new Map(),password='chat-test-passphrase-29';
const store=(file=':memory:',opts={})=>openAccounts(file,{sendVerificationMail:async(email,code)=>capture.set(email,code),...opts});
async function player(s,handle){const email=handle+'@example.invalid';const p=await s.register({handle,password,email});const a=s.verify(s.authenticatePending(p.pendingToken),{code:capture.get(email)});return {...a,id:s.authenticate(a.token)};}
function attach(l,...players){for(const p of players)l.attachAccount(p.token,p.id);}
function pair(l,a,b){l.join(a.token,{format:'rapid'});const id=l.join(b.token,{format:'rapid'}).game.id;l.ready(a.token,{gameId:id});l.ready(b.token,{gameId:id});return id;}
const send=(l,p,id,text,n=1)=>l.chat(p.token,{action:'send',gameId:id,text,messageId:'message-test-'+String(n).padStart(8,'0')}).game.chat;

test('chat is game-scoped, server derives sender, no board revision change, mute and block filter messages',async()=>{
 let now=0;const s=store();try{
  const a=await player(s,'alice'),b=await player(s,'bob'),c=await player(s,'charlie'),d=await player(s,'delta');
  const l=createLobby({accounts:s,now:()=>now,chooseWhite:()=>true});attach(l,a,b,c,d);
  const id=pair(l,a,b),other=pair(l,c,d),before=l.status(a.token).game.revision;
  assert.throws(()=>send(l,c,id,'intrusion'),/match changed/);
  assert.equal(l.status(c.token).game.id,other);assert.deepEqual(l.status(c.token).game.chat.messages,[]);
  assert.throws(()=>send(l,a,id,'x'.repeat(201)),/1–200/);assert.throws(()=>send(l,a,id,'a\u202eb'),/control/);
  const text='<img src=x onerror=alert(1)> & hello';
  assert.equal(send(l,a,id,text).messages[0].text,text);
  assert.equal(l.status(b.token).game.chat.messages[0].by,'w');
  assert.equal(l.status(a.token).game.revision,before);
  assert.equal(send(l,a,id,text).messages.length,1,'retry is idempotent');
  assert.throws(()=>send(l,a,id,'spam',2),/Slow down/);
  now+=1001;send(l,a,id,'next',2);
  l.chat(b.token,{action:'mute',gameId:id,muted:true});assert.deepEqual(l.status(b.token).game.chat.messages,[]);
  now+=1001;send(l,a,id,'another',3);assert.deepEqual(l.status(b.token).game.chat.messages,[]);
  l.chat(b.token,{action:'mute',gameId:id,muted:false});assert.equal(l.status(b.token).game.chat.messages.length,3);
  l.chat(b.token,{action:'block',gameId:id});assert.equal(l.status(b.token).game.chat.blocked,true);
  assert.equal(l.status(a.token).game.chat.blocked,false);assert.equal(l.status(a.token).game.chat.canSend,false);
  assert.deepEqual(l.status(b.token).game.chat.messages,[]);assert.throws(()=>send(l,a,id,'blocked',4),/unavailable/);
  assert.equal(l.move(a.token,{gameId:id,from:'e2',to:'e4',revision:before}).game.moves.length,1,'block does not end or interrupt chess');
  const guest1=l.createSession().token,guest2=l.createSession().token;l.join(guest1,{format:'rapid'});const g=l.join(guest2,{format:'rapid'}).game;assert.equal(g.chat,undefined);
  assert.throws(()=>l.chat(guest1,{action:'report',gameId:g.id,reason:'spam'}),/verified/);
 }finally{s.close();}
});
test('reports, persistent blocks, operator review and suspension, compatible matchmaking, expiration',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'orbit-chat-test-')),file=path.join(dir,'accounts.sqlite');
 let time=Date.now(),clock=0,s=store(file,{now:()=>time});
 try{
  const a=await player(s,'alice'),b=await player(s,'bob'),c=await player(s,'charlie');
  let l=createLobby({accounts:s,now:()=>clock,chooseWhite:()=>true});attach(l,a,b,c);
  const id=pair(l,a,b);send(l,b,id,'abusive synthetic text');send(l,a,id,'my own message');
  assert.throws(()=>l.chat(a.token,{action:'report',gameId:id,reason:'invalid'}),/reason/);
  l.chat(a.token,{action:'report',gameId:id,reason:'harassment',evidence:[{text:'forged'}]});
  assert.equal(l.status(a.token).game.chat.reported,true);assert.equal(l.status(b.token).game.chat.reported,false);
  l.chat(a.token,{action:'report',gameId:id,reason:'harassment'});
  l.chat(a.token,{action:'block',gameId:id});
  const db=new DatabaseSync(file),row=db.prepare('SELECT * FROM chat_reports').all();assert.equal(row.length,1);
  assert.equal(row[0].reporter,a.id);assert.equal(row[0].accused,b.id);assert.deepEqual(JSON.parse(row[0].evidence).map(m=>m.text),['abusive synthetic text']);db.close();
  const cli=(...args)=>spawnSync(process.execPath,[path.join(__dirname,'moderate.cjs'),...args],{env:{...process.env,ORBIT_ACCOUNTS_DB:file},encoding:'utf8'});
  assert.equal(cli('list').status,0);assert.match(cli('show',row[0].id).stdout,/abusive synthetic text/);assert.equal(cli('suspend','bob','2').status,0);
  assert.equal(l.status(b.token).game.chat.suspended,true);assert.equal(cli('resolve',row[0].id).status,0);assert.equal(cli('restore','bob').status,0);
  l.resign(b.token,{gameId:id});assert.throws(()=>send(l,b,id,'after result',2),/unavailable/);
  s.close();s=store(file,{now:()=>time});assert.deepEqual(s.profile(a.id).blockedPlayers,['bob']);
  l=createLobby({accounts:s,now:()=>clock,chooseWhite:()=>true});attach(l,a,b,c);
  l.join(a.token,{format:'rapid'});assert.equal(l.join(b.token,{format:'rapid'}).state,'waiting');
  const x=l.join(c.token,{format:'rapid'}).game;assert.equal(x.whiteName,'alice');assert.equal(x.blackName,'charlie');assert.equal(l.status(b.token).state,'waiting');
  assert.deepEqual(s.safety.unblock(a.id,'bob').blockedPlayers,[]);assert.equal(s.safety.incompatible(a.id,b.id),false);
  time+=31*86400000;s.safety.cleanup(true);const after=new DatabaseSync(file);assert.equal(after.prepare('SELECT COUNT(*) n FROM chat_reports').get().n,0);after.close();
 }finally{s.close();fs.rmSync(dir,{recursive:true,force:true});}
});
test('HTTP rejects guests, pending verification, expired accounts and cross-origin chat; no public moderator endpoint',async()=>{
 const s=store(),origin='http://127.0.0.1:4300',server=makeServer({origin,accounts:s});
 await new Promise(r=>server.listen(4290,'127.0.0.1',r));
 const req=(route,body={},token='',o=origin)=>fetch('http://127.0.0.1:4290/v1/'+route,{method:'POST',headers:{Origin:o,'Content-Type':'application/json',Connection:'close',Authorization:'Bearer '+token},body:JSON.stringify(body)});
 try{
  const a=await player(s,'alice'),b=await player(s,'bob'),pending=await s.register({handle:'pending',email:'pending@example.invalid',password});
  const guest=await req('session').then(r=>r.json());
  assert.equal((await req('chat',{},guest.token)).status,403);assert.equal((await req('chat',{},pending.pendingToken)).status,401);
  assert.equal((await req('chat',{},a.token,'https://evil.invalid')).status,403);
  assert.equal((await req('moderation/reports',{},a.token)).status,404);
  await req('join',{format:'rapid'},a.token);const paired=await req('join',{format:'rapid'},b.token).then(r=>r.json());
  const id=paired.game.id;await req('ready',{gameId:id},a.token);await req('ready',{gameId:id},b.token);
  assert.equal((await req('chat',{action:'send',gameId:id,text:'hi',messageId:'message-test-123456'},a.token)).status,200);
  const remote=await req('status',{},b.token).then(r=>r.json());assert.equal(remote.game.chat.messages[0].text,'hi');
  const login=await s.login({handle:'alice',password});
  assert.equal((await req('chat',{action:'block',gameId:id},a.token)).status,401);
  assert.equal((await req('chat',{action:'block',gameId:id},login.token)).status,200);
  const unblocked=await req('account/unblock',{handle:'bob'},login.token).then(r=>r.json());assert.deepEqual(unblocked.blockedPlayers,[]);
 }finally{await new Promise(r=>server.close(r));s.close();}
});
