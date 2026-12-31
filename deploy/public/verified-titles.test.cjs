'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {openAccounts}=require('./accounts.cjs'),{makeServer}=require('./server.cjs');
const {parseEvidence,parseModerators}=require('./verified-titles.cjs');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{randomBytes}=require('node:crypto'),{Chess}=require('chess.js');
const DAY=86400000,pass='synthetic-local-pass-123',tick=()=>new Promise(r=>setImmediate(r));
async function fixture(notify){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'orbit-titles-')),file=path.join(dir,'title.sqlite'),codes=new Map();let now=Date.now();
 const options={now:()=>now,sendVerificationMail:async(email,code)=>codes.set(email,code),sendTitleNotification:notify};
 let s=openAccounts(file,options);
 const player=async(handle,publicProfile=true)=>{const email=handle+'@example.invalid',p=await s.register({handle,email,password:pass,publicProfile}),v=s.verify(s.authenticatePending(p.pendingToken),{code:codes.get(email)});return {id:s.authenticate(v.token),token:v.token,handle};};
 const mod=await player('title_mod'),mod2=await player('title_second'),a=await player('title_applicant'),b=await player('title_rival');
 s.close();const reopen=()=>openAccounts(file,{...options,titleModeratorIds:[mod.id,mod2.id]});s=reopen();
 return {get s(){return s;},mod,mod2,a,b,player,advance:n=>{now+=n;},reopen:()=>{s.close();s=reopen();},dbFile:file,close:()=>{s.close();fs.rmSync(dir,{recursive:true,force:true});}};
}
const application=(title='GM',reference='987654321')=>({title,reference,consent:true});
const approve=(row,note='Official title and account ownership independently verified.')=>({id:row.id,action:'approve',confirm:true,note});
function finished(s,a,b){const id=randomBytes(18).toString('base64url'),chess=new Chess();s.begin({id,whiteId:a.id,blackId:b.id,format:'rapid',fen:chess.fen()});chess.move('e4');chess.move('e5');s.finish({id,moves:chess.history(),fen:chess.fen(),result:{winner:'w',reason:'resigned'}});return id;}
test('strict official references and configured moderator IDs reject malicious URLs, non-title strings and malformed configuration',()=>{
 assert.equal(parseEvidence('GM','https://ratings.fide.com/profile/987654321').key,'fide:987654321');
 for(const reference of ['12345678','https://msa.uschess.org/MbrDtlMain.php?12345678','https://ratings.uschess.org/player/12345678'])assert.deepEqual(parseEvidence('NM',reference),{key:'uschess:12345678',url:'https://ratings.uschess.org/player/12345678'});
 for(const reference of ['http://ratings.uschess.org/player/12345678','https://ratings.uschess.org.evil.test/player/12345678','https://ratings.uschess.org@evil.test/player/12345678','https://ratings.uschess.org/player/12345678?redirect=x','https://ratings.uschess.org/player/12345678/stats','https://ratings.uschess.org/player/12345678#x','https://ratings.uschess.org/player/01234567','https://ratings.uschess.org/player/123456789','https://msa.uschess.org/MbrDtlMain.php?12345678&x=1'])assert.throws(()=>parseEvidence('NM',reference),/US Chess/);
 for(const reference of ['http://ratings.fide.com/profile/12345','https://ratings.fide.com.evil.test/profile/12345','https://ratings.fide.com@evil.test/profile/12345','https://ratings.fide.com/profile/12345?redirect=x','https://ratings.fide.com/profile/012345','<svg>','https://127.0.0.1/profile/55555'])assert.throws(()=>parseEvidence('GM',reference),/FIDE/);
 assert.throws(()=>parseEvidence('XYZ','12345'),/supported/);assert.throws(()=>parseEvidence('NM','https://ratings.fide.com/profile/12345'),/US Chess/);
 assert.deepEqual(parseModerators('invalid'),[]);const id='A'.repeat(24);assert.deepEqual(parseModerators(id+','+id),[id]);assert.deepEqual(parseModerators(id+',broken'),[]);
});
test('verified account applies; notification is minimal; private evidence, atomic decision, duplicate claim, revoke, and audit persist',async()=>{
 const notices=[],f=await fixture(async event=>notices.push(event));try{
  const {a,b,mod,mod2}=f;let s=f.s;
  assert.equal(s.titles.enabled,true);assert.equal(s.profile(a.id).title,null);
  assert.throws(()=>s.titles.queue(a.id),/restricted/);assert.throws(()=>s.titles.decide(a.id,{}),/restricted/);
  assert.throws(()=>s.titles.apply(a.id,{...application(),consent:false}),/consent/);
  const row=s.titles.apply(a.id,application()).applications[0];await tick();
  assert.deepEqual(notices,[{id:row.id,handle:a.handle,title:'GM'}]);
  assert.equal(s.titles.queue(mod.id).applications[0].notification,'sent');
  assert.equal(s.titles.own(b.id).applications.length,0);assert.throws(()=>s.titles.withdraw(b.id,{id:row.id}),/not found/);
  assert.throws(()=>s.titles.apply(a.id,application('IM','123456789')),/pending/);
  assert.throws(()=>s.titles.decide(mod.id,{...approve(row),confirm:false}),/Confirm/);
  assert.equal(s.profile(a.id).title,null);
  assert.ok(!JSON.stringify(s.social.search(null,{})).includes('987654321'));
  s.titles.decide(mod.id,approve(row));assert.equal(s.profile(a.id).title,'GM');
  assert.equal(s.social.search(null,{query:a.handle}).players[0].title,'GM');
  assert.equal(s.social.leaderboard(null,{}).entries.find(x=>x.handle===a.handle).title,'GM');
  assert.ok(!JSON.stringify(s.social.viewProfile(null,{handle:a.handle})).includes(row.id));
  const id=finished(s,a,b);assert.equal(s.game(b.id,id).whiteTitle,'GM');
  const wb=s.history(b.id).games[0];assert.equal(wb.white,a.handle);assert.equal(wb.black,b.handle);assert.equal(wb.whiteTitle,'GM');assert.equal(wb.blackTitle,null);assert.equal(wb.whiteElo,1200);assert.equal(wb.blackElo,1200);
  s.social.setPrivacy(a.id,{profile:true,history:true,presence:false});s.social.setPrivacy(b.id,{profile:true,history:true,presence:false});
  const shared=s.social.viewProfile(null,{handle:a.handle}).games[0];assert.equal(shared.whiteTitle,'GM');assert.equal(shared.whiteElo,1200);
  assert.deepEqual(s.social.headToHead(b.id,{handle:a.handle}).playerTitles,['GM',null]);
  s.social.friend(b.id,{handle:a.handle,action:'request'});s.social.friend(a.id,{handle:b.handle,action:'accept'});
  assert.equal(s.social.dashboard(b.id).friends[0].title,'GM');
  s.social.setPrivacy(a.id,{profile:false,history:false,presence:false});assert.equal(s.game(b.id,id).whiteTitle,null);assert.equal(s.history(b.id).games[0].whiteTitle,null);assert.equal(s.history(b.id).games[0].whiteElo,null);assert.equal(s.history(a.id).games[0].whiteTitle,'GM');assert.equal(s.social.dashboard(b.id).friends[0].title,null);assert.equal(s.identity(a.id,a.id,'rapid').title,'GM');assert.throws(()=>s.social.viewProfile(null,{handle:a.handle}),/not found/);
  const duplicate=s.titles.apply(b.id,application('GM','https://ratings.fide.com/profile/987654321')).applications[0];
  assert.throws(()=>s.titles.decide(mod.id,approve(duplicate)),/already claimed/);assert.equal(s.profile(b.id).title,null);
  s.titles.decide(mod.id,{id:duplicate.id,action:'reject',note:'Ownership could not be independently verified.'});assert.equal(s.titles.own(b.id).applications[0].status,'rejected');
  const self=s.titles.apply(mod.id,application('FM','12345678')).applications[0];assert.throws(()=>s.titles.decide(mod.id,approve(self)),/Another moderator/);s.titles.decide(mod2.id,approve(self));
  assert.throws(()=>s.titles.apply(a.id,application('IM','987654321')),/24 hours/);f.advance(DAY+1);
  const update=s.titles.apply(a.id,application('IM','987654321')).applications[0];s.titles.decide(mod.id,approve(update));assert.equal(s.profile(a.id).title,'IM');
  assert.equal(s.titles.own(a.id).applications.find(x=>x.id===row.id).status,'revoked');
  f.reopen();s=f.s;assert.equal(s.profile(a.id).title,'IM');
  s.titles.decide(mod.id,{id:update.id,action:'revoke',note:'Title correction verified.'});assert.equal(s.profile(a.id).title,null);
  const reader=new DatabaseSync(f.dbFile,{readOnly:true});try{assert.equal(reader.prepare("SELECT COUNT(*) n FROM title_audit WHERE application_id=?").get(update.id).n,3);assert.equal(reader.prepare("SELECT actor_id FROM title_audit WHERE application_id=? AND action='revoked'").get(update.id).actor_id,mod.id);}finally{reader.close();}
 }finally{f.close();}
});
test('notification failure does not erase pending application; withdraw and disabled review are safe',async()=>{
 const f=await fixture(async()=>{throw Error('synthetic mail unavailable');});try{
  const row=f.s.titles.apply(f.a.id,application('NM','12345678')).applications[0];await tick();
  assert.equal(f.s.titles.queue(f.mod.id).applications[0].notification,'failed');assert.equal(f.s.titles.own(f.a.id).applications[0].status,'pending');
  f.s.titles.withdraw(f.a.id,{id:row.id});assert.equal(f.s.titles.own(f.a.id).applications[0].status,'withdrawn');assert.throws(()=>f.s.titles.decide(f.mod.id,approve(row)),/status changed/);
 }finally{f.close();}
 const s=openAccounts(':memory:');try{assert.equal(s.titles.enabled,false);assert.equal(s.titles.canReview('A'.repeat(24)),false);assert.throws(()=>s.titles.queue('A'.repeat(24)),/restricted/);}finally{s.close();}
});
test('HTTP routes enforce verified bearer, origin, reviewer role, privacy and explicit approval',async()=>{
 const f=await fixture(),origin='http://127.0.0.1:4300',server=makeServer({accounts:f.s,origin});await new Promise(r=>server.listen(4290,'127.0.0.1',r));
 const call=(route,body={},token='',from=origin)=>fetch('http://127.0.0.1:4290/v1/social/'+route,{method:'POST',headers:{Origin:from,Connection:'close','Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
 try{
  assert.equal((await call('title-apply',application())).status,401);
  assert.equal((await call('title-apply',application(),f.a.token,'https://evil.invalid')).status,403);
  assert.equal((await call('title-queue',{},f.a.token)).status,403);
  assert.equal((await call('title-apply',application(),f.a.token)).status,200);
  const own=await call('titles',{},f.a.token).then(r=>r.json()),row=own.applications[0];
  assert.equal((await call('title-decision',approve(row),f.a.token)).status,403);
  assert.equal((await call('title-decision',approve(row),f.mod.token)).status,200);
  assert.equal((await call('titles',{},f.a.token).then(r=>r.json())).title,'GM');
  f.s.logout(f.mod.token);assert.equal((await call('title-queue',{},f.mod.token)).status,401);
 }finally{await new Promise(r=>server.close(r));f.close();}
});
test('notification adapter is operator configured; rejects injected destinations and passes minimal payload',async()=>{
 const {titleNotification}=require('./mail.cjs');const seen=[];
 const sender={sendTitle:async(email,payload)=>seen.push({email,payload})};
 for(const bad of [undefined,'a@example.invalid,b@example.invalid','x\r\ny@example.invalid','not an email'])assert.equal(titleNotification(sender,bad),null);
 const send=titleNotification(sender,'reviewer@example.invalid');await send({id:'A'.repeat(24),handle:'synthetic',title:'IM'});
 assert.deepEqual(seen,[{email:'reviewer@example.invalid',payload:{id:'A'.repeat(24),handle:'synthetic',title:'IM'}}]);
});
test('queue capacity, pending unverified protection and disabled submission fail closed',async()=>{
 const f=await fixture();try{
  const pending=await f.s.register({handle:'pending_title',password:pass,email:'pending_title@example.invalid'});
  assert.throws(()=>f.s.titles.apply(f.s.authenticatePending(pending.pendingToken),application()),/verified account/);
  const db=new DatabaseSync(f.dbFile);try{
   // Simulate a full durable queue with independent synthetic account IDs, without mail sends.
   const add=db.prepare("INSERT INTO accounts(id,handle,salt,password,created,verified_at) VALUES(?,?,?, ?,?,?)");
   const insert=db.prepare("INSERT INTO title_applications(id,account_id,title,registry_key,evidence_url,status,submitted,notification) VALUES(?,?,?,?,?,'pending',?,'unavailable')");
   db.exec('BEGIN');for(let i=0;i<200;i++){const id=randomBytes(18).toString('base64url');add.run(id,'synthetic_q_'+i,Buffer.alloc(16),Buffer.alloc(64),1,1);insert.run(randomBytes(18).toString('base64url'),id,'GM','fide:'+i,'https://ratings.fide.com/profile/12345',1);}db.exec('COMMIT');
  }finally{db.close();}
  assert.throws(()=>f.s.titles.apply(f.a.id,application()),/queue is full/);
 }finally{f.close();}
});

test('MUIR and legacy MSA are one approved claim; existing legacy links display canonical MUIR',async()=>{
 const f=await fixture();try{
  const row=f.s.titles.apply(f.a.id,application('NM','https://msa.uschess.org/MbrDtlMain.php?12345678')).applications[0];
  assert.equal(row.reference,'https://ratings.uschess.org/player/12345678');
  const db=new DatabaseSync(f.dbFile);try{db.prepare('UPDATE title_applications SET evidence_url=? WHERE id=?').run('https://msa.uschess.org/MbrDtlMain.php?12345678',row.id);}finally{db.close();}
  assert.equal(f.s.titles.own(f.a.id).applications[0].reference,'https://ratings.uschess.org/player/12345678');
  assert.equal(f.s.titles.queue(f.mod.id).applications[0].reference,'https://ratings.uschess.org/player/12345678');
  f.s.titles.decide(f.mod.id,approve(row));const duplicate=f.s.titles.apply(f.b.id,application('NM','https://ratings.uschess.org/player/12345678')).applications[0];
  assert.throws(()=>f.s.titles.decide(f.mod.id,approve(duplicate)),/already claimed/);
 }finally{f.close();}
});
