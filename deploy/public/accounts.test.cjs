'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {openAccounts,elo}=require('./accounts.cjs');
const {DatabaseSync}=require('node:sqlite');
const {randomBytes,scryptSync,createHash}=require('node:crypto');
const {createLobby}=require('./lobby.cjs');
const {makeServer}=require('./server.cjs');
const {Chess}=require('chess.js');
const password='local-test-passphrase-29';
const capture=new Map();
function testStore(file=':memory:',options={}){return openAccounts(file,{sendVerificationMail:async(email,code)=>{capture.set(email,code);},...options});}
async function verified(store,handle){
 const email=handle.toLowerCase()+'@example.invalid';
 const pending=await store.register({handle,password,email});assert.equal(pending.verificationRequired,true);assert.equal(pending.token,undefined);assert.equal(store.authenticate(pending.pendingToken),null);
 return store.verify(store.authenticatePending(pending.pendingToken),{code:capture.get(email)});
}
async function players(store){
 const a=await verified(store,'alice'),b=await verified(store,'bob');
 return {a,b,aid:store.authenticate(a.token),bid:store.authenticate(b.token)};
}
const rating=(store,id,category='rapid')=>store.profile(id).ratings.find(r=>r.category===category);
test('credential hashing, single active login, private profiles, invalid passwords and token logout',async()=>{
 const store=testStore();try{
   assert.equal(store.authenticate('anything'),null);await assert.rejects(store.register({handle:'x',password:'short'}),/Choose/);
   const {a,aid}=await players(store);assert.equal(a.profile.handle,'alice');assert.equal(a.profile.ratings.length,4);
   assert.equal(rating(store,aid).elo,1200);assert.equal(Object.hasOwn(a.profile,'password'),false);
   await assert.rejects(store.register({handle:'ALICE',password,email:'alice@example.invalid'}),/unavailable/);
   await assert.rejects(store.login({handle:'alice',password:'no'}),/Invalid/);
   const restored=await store.login({handle:'ALICE',password});assert.equal(store.authenticate(a.token),null);assert.equal(store.authenticate(restored.token),aid);
   store.logout(restored.token);assert.equal(store.authenticate(restored.token),null);
 }finally{store.close();}
});
test('verified email sign-in accepts long and case-insensitive addresses without confusing pending accounts',async()=>{
 const store=testStore();try{
   const email='a'.repeat(64)+'@'+'b'.repeat(63)+'.'+'c'.repeat(63)+'.'+'d'.repeat(53)+'.invalid';
   assert.equal(email.length,254);
   const pending=await store.register({handle:'email_owner',password,email}),id=store.authenticatePending(pending.pendingToken);
   await assert.rejects(store.login({handle:email,password}),{message:'Invalid username, email or password.',status:401});
   const verified=store.verify(id,{code:capture.get(email)});
   const impostor=await store.register({handle:'pending_same_email',password:'another-test-passphrase',email});
   assert.equal(impostor.verificationRequired,true);
   const result=await store.login({handle:email.toUpperCase(),password});
   assert.equal(store.authenticate(result.token),id);assert.equal(result.profile.handle,'email_owner');
   assert.equal(store.authenticate(verified.token),null);
   assert.equal(JSON.stringify(result.profile).includes(email),false);
   for(const [identifier,secret] of [[email,'another-test-passphrase'],['unknown-long-email@example.invalid',password],[email+'x',password],[email,'wrong']]){
     await assert.rejects(store.login({handle:identifier,password:secret}),{message:'Invalid username, email or password.',status:401});
   }
   assert.equal((await store.login({handle:'pending_same_email',password:'another-test-passphrase'})).verificationRequired,true);
   const oldLogin=await store.login({handle:'EMAIL_OWNER',password});
   assert.equal(store.authenticate(oldLogin.token),id);
   await assert.rejects(store.register({handle:email,password,email}),/Choose a 3–24/);
 }finally{store.close();}
});
test('guest and registered queues isolate, game finalization once, account login transfer reconnects and survives database restart',async()=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'orbit-account-test-')),filename=path.join(folder,'game.sqlite');
 let store=testStore(filename);
 try{
   const {a,b,aid,bid}=await players(store),l=createLobby({accounts:store,chooseWhite:()=>true});
   l.attachAccount(a.token,aid);l.attachAccount(b.token,bid);
   const guest1=l.createSession().token,guest2=l.createSession().token;
   l.join(a.token,{format:'blitz3'});l.join(guest1,{format:'blitz3'});assert.equal(l.status(a.token).state,'waiting');assert.equal(l.status(guest1).state,'waiting');
   l.join(guest2,{format:'blitz3'});assert.equal(l.status(a.token).state,'waiting');assert.equal(l.status(guest1).game.ranked,undefined);
   const paired=l.join(b.token,{format:'blitz3'}).game;assert.equal(paired.ranked,true);assert.equal(paired.whiteName,'alice');assert.equal(l.status(a.token).game.id,paired.id);
   l.ready(a.token,{gameId:paired.id});l.ready(b.token,{gameId:paired.id});
   let g=l.status(a.token).game;g=l.move(a.token,{gameId:g.id,from:'e2',to:'e4',revision:g.revision}).game;
   // A new valid login rebinds the original account game rather than occupying a second seat.
   const relogin=await store.login({handle:'alice',password});l.attachAccount(relogin.token,aid);
   assert.equal(l.status(relogin.token).game.id,paired.id);assert.equal(l.hasSession(a.token),false);
   g=l.move(b.token,{gameId:g.id,from:'e7',to:'e5',revision:g.revision}).game;l.resign(b.token,{gameId:g.id});g=l.status(relogin.token).game;
   assert.equal(g.saved,true);assert.equal(g.result.winner,'w');assert.deepEqual(store.history(aid).games.map(x=>x.id),[g.id]);
   assert.equal(rating(store,aid,'blitz').elo,1216);assert.equal(rating(store,bid,'blitz').elo,1184);assert.equal(rating(store,aid,'bullet').elo,1200);
   store.finish({id:g.id,moves:g.moves,fen:g.fen,result:g.result});store.finish({id:g.id,moves:g.moves,fen:g.fen,result:g.result});
   assert.equal(rating(store,aid,'blitz').played,1);assert.equal(rating(store,bid,'blitz').played,1);
   const outsider=await verified(store,'charlie');const cid=store.authenticate(outsider.token);assert.throws(()=>store.game(cid,g.id),/not found/);
   const saved=store.game(aid,g.id);assert.deepEqual(saved.moves,['e4','e5']);assert.equal(saved.ratingChange,16);
   store.close();store=testStore(filename);
   assert.equal(store.authenticate(relogin.token),aid);assert.deepEqual(store.game(aid,g.id).moves,['e4','e5']);assert.equal(rating(store,aid,'blitz').elo,1216);
   assert.equal(store.history(aid).nextOffset,null);
 }finally{store.close();fs.rmSync(folder,{recursive:true,force:true});}
});
test('never-ready, early abort and restart are recorded without rating changes; old guest games never rated',async()=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'orbit-void-test-')),file=path.join(folder,'test.sqlite');
 let store=testStore(file),time=0;
 try{
   const {a,b,aid,bid}=await players(store),l=createLobby({accounts:store,now:()=>time,readyMs:1000,chooseWhite:()=>true});
   l.attachAccount(a.token,aid);l.attachAccount(b.token,bid);l.join(a.token,{format:'rapid'});let g=l.join(b.token,{format:'rapid'}).game;l.ready(a.token,{gameId:g.id});
   time=1001;g=l.status(a.token).game;assert.equal(g.result.reason,'not-ready');assert.equal(store.game(aid,g.id).status,'unrated');assert.equal(rating(store,aid).played,0);
   l.join(a.token,{format:'rapid'});g=l.join(b.token,{format:'rapid'}).game;l.ready(a.token,{gameId:g.id});l.ready(b.token,{gameId:g.id});g=l.status(a.token).game;
   g=l.move(a.token,{gameId:g.id,from:'e2',to:'e4',revision:g.revision}).game;
   // Abrupt restart: one durable move remains reviewable, no Elo assigned.
   store.close();store=testStore(file);const archived=store.game(aid,g.id);assert.equal(archived.status,'aborted');assert.equal(archived.reason,'server-restart');assert.deepEqual(archived.moves,['e4']);
   assert.equal(rating(store,aid).elo,1200);assert.equal(rating(store,bid).played,0);assert.equal(store.history(aid).games.length,2);
 }finally{store.close();fs.rmSync(folder,{recursive:true,force:true});}
});
test('Elo is zero sum for unequal ratings and draws',()=>{const a=elo(1400,1200,null);assert.equal(a.white+a.black,2600);assert.ok(a.white<1400);assert.ok(a.black>1200);});
test('account endpoints enforce origin, token, credentials, read access and revoked sessions',async()=>{
 const accounts=testStore(),origin='http://127.0.0.1:4300',server=makeServer({accounts,origin});
 await new Promise(resolve=>server.listen(4290,'127.0.0.1',resolve));
 const req=(p,body={},token='',headers={})=>fetch('http://127.0.0.1:4290/v1/'+p,{method:'POST',headers:{Connection:'close',Origin:origin,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...headers},body:JSON.stringify(body)});
 try{
   const health=await fetch('http://127.0.0.1:4290/v1/health',{headers:{Origin:origin}}).then(r=>r.json());assert.equal(health.accounts,true);assert.equal(health.social,false);
   assert.equal((await req('account/profile')).status,401);
   assert.equal((await req('account/register',{handle:'wrong',password},'',{Origin:'https://evil.invalid'})).status,403);
   const email='a-long-orbitchess-test.email-address@example.invalid';const r=await req('account/register',{handle:'tester',password,email});assert.equal(r.status,200);const pending=await r.json();assert.equal(pending.verificationRequired,true);assert.equal(pending.token,undefined);assert.equal(JSON.stringify(pending).includes(capture.get(email)),false);
   assert.equal((await req('account/profile',{},pending.pendingToken)).status,401);assert.equal((await req('join',{format:'rapid'},pending.pendingToken)).status,401);
   const verified=await req('account/verify',{code:capture.get(email)},pending.pendingToken);assert.equal(verified.status,200);const original=await verified.json();
   const login=await req('account/login',{handle:email.toUpperCase(),password});assert.equal(login.status,200);const a=await login.json();assert.equal(a.profile.handle,'tester');assert.equal(accounts.authenticate(original.token),null);
   assert.equal((await req('account/verify',{code:capture.get(email)},pending.pendingToken)).status,401);
   const g=await req('session').then(r=>r.json());assert.equal((await req('account/profile',{},g.token)).status,401);
   assert.equal((await req('status',{},a.token)).status,200);
   assert.equal((await req('join',{format:'rapid'},a.token)).status,200);
   assert.equal((await req('account/logout',{},a.token)).status,200);
   assert.equal((await req('account/history',{},a.token)).status,401);assert.equal((await req('status',{},a.token)).status,401);
 }finally{await new Promise(resolve=>server.close(resolve));accounts.close();}
});
test('account-store failure cannot break guest pairings',async()=>{
 const accounts=testStore();try{
   const {a,b,aid,bid}=await players(accounts),broken={...accounts,getUser(){throw Error('store down');}};
   const lobby=createLobby({accounts:broken,chooseWhite:()=>true});lobby.attachAccount(a.token,aid);lobby.attachAccount(b.token,bid);
   lobby.join(a.token,{format:'rapid'});assert.equal(lobby.join(b.token,{format:'rapid'}).state,'waiting');
   const guest=lobby.createSession().token,other=lobby.createSession().token;assert.equal(lobby.join(guest,{format:'rapid'}).state,'waiting');assert.equal(lobby.join(other,{format:'rapid'}).state,'game');
 }finally{accounts.close();}
});

test('email code expires, caps guesses, resends and protects duplicate verified emails',async()=>{
 let now=Date.now();const store=testStore(':memory:',{now:()=>now});try{
  const pending=await store.register({handle:'verifyuser',password,email:'verifyuser@example.invalid'});
  const id=store.authenticatePending(pending.pendingToken),first=capture.get('verifyuser@example.invalid');
  assert.ok(/^\d{8}$/.test(first));assert.equal(store.authenticate(pending.pendingToken),null);
  await assert.rejects(store.resend(id,{}),/limit/);
  const wrong=first==='00000000'?'00000001':'00000000';for(let i=0;i<5;i++)assert.throws(()=>store.verify(id,{code:wrong}),/Incorrect/);
  assert.throws(()=>store.verify(id,{code:first}),/expired|attempts/);
  now+=61_000;await store.resend(id,{});const second=capture.get('verifyuser@example.invalid');
  now+=16*60_000;assert.throws(()=>store.verify(id,{code:second}),/expired/);
  await store.resend(id,{});const good=capture.get('verifyuser@example.invalid'),result=store.verify(id,{code:good});
  assert.equal(result.profile.emailVerified,true);assert.equal(store.authenticate(result.token),id);assert.equal(store.authenticatePending(pending.pendingToken),null);
  // More sends to the same address are blocked for an hour.
  const another=await store.register({handle:'otheruser',email:'verifyuser@example.invalid',password});assert.equal(another.delivery,'failed');assert.equal(store.authenticate(another.pendingToken),null);
  now+=61*60_000;const login=await store.login({handle:'otheruser',password});const other=store.authenticatePending(login.pendingToken);await store.resend(other,{});assert.throws(()=>store.verify(other,{code:capture.get('verifyuser@example.invalid')}),/already verified/);
 }finally{store.close();}
});
test('legacy username-only accounts and existing tokens migrate fail-closed without losing ratings',async()=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'orbit-migration-')),file=path.join(folder,'legacy.sqlite');
 const db=new DatabaseSync(file),salt=randomBytes(16),proof=scryptSync(password,salt,64),token=randomBytes(32).toString('base64url');
 db.exec(`CREATE TABLE accounts(id TEXT PRIMARY KEY,handle TEXT NOT NULL UNIQUE COLLATE NOCASE,salt BLOB NOT NULL,password BLOB NOT NULL,created INTEGER NOT NULL);
 CREATE TABLE tokens(token_hash TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES accounts(id),expires INTEGER NOT NULL);
 CREATE TABLE ratings(account_id TEXT NOT NULL REFERENCES accounts(id),category TEXT NOT NULL,elo INTEGER NOT NULL,played INTEGER NOT NULL,wins INTEGER NOT NULL,losses INTEGER NOT NULL,draws INTEGER NOT NULL,PRIMARY KEY(account_id,category));`);
 db.prepare('INSERT INTO accounts VALUES(?,?,?,?,?)').run('legacy','legacy_player',salt,proof,Date.now());
 db.prepare('INSERT INTO tokens VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),'legacy',Date.now()+100000);
 for(const category of ['bullet','blitz','rapid','classical'])db.prepare('INSERT INTO ratings VALUES(?,?,?,?,?,?,?)').run('legacy',category,1337,4,3,1,0);
 db.close();const store=testStore(file);try{
  assert.equal(store.authenticate(token),null);const pending=await store.login({handle:'legacy_player',password});assert.equal(pending.email,null);
  assert.equal(store.authenticate(pending.pendingToken),null);const id=store.authenticatePending(pending.pendingToken);
  await store.resend(id,{email:'legacy@example.invalid'});const account=store.verify(id,{code:capture.get('legacy@example.invalid')});
  assert.equal(account.profile.ratings.find(r=>r.category==='rapid').elo,1337);assert.equal(store.authenticate(account.token),'legacy');
 }finally{store.close();fs.rmSync(folder,{recursive:true,force:true});}
});
test('no SMTP configured prevents signup, guest matchmaking stays available',async()=>{
 const store=openAccounts(':memory:');try{assert.equal(store.mailConfigured,false);
 await assert.rejects(store.register({handle:'newuser',password,email:'new@example.invalid'}),/Email delivery/);
 const lobby=createLobby({accounts:store});const a=lobby.createSession().token,b=lobby.createSession().token;lobby.join(a,{format:'rapid'});assert.equal(lobby.join(b,{format:'rapid'}).state,'game');
 }finally{store.close();}
});
