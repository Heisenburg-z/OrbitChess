'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {openAccounts,elo}=require('./accounts.cjs');
const {createLobby}=require('./lobby.cjs');
const {makeServer}=require('./server.cjs');
const {Chess}=require('chess.js');
const password='local-test-passphrase-29';
async function players(store){
 const a=await store.register({handle:'alice',password}),b=await store.register({handle:'bob',password});
 return {a,b,aid:store.authenticate(a.token),bid:store.authenticate(b.token)};
}
const rating=(store,id,category='rapid')=>store.profile(id).ratings.find(r=>r.category===category);
test('credential hashing, single active login, private profiles, invalid passwords and token logout',async()=>{
 const store=openAccounts(':memory:');try{
   assert.equal(store.authenticate('anything'),null);await assert.rejects(store.register({handle:'x',password:'short'}),/Choose/);
   const {a,aid}=await players(store);assert.equal(a.profile.handle,'alice');assert.equal(a.profile.ratings.length,4);
   assert.equal(rating(store,aid).elo,1200);assert.equal(Object.hasOwn(a.profile,'password'),false);
   await assert.rejects(store.register({handle:'ALICE',password}),/unavailable/);
   await assert.rejects(store.login({handle:'alice',password:'no'}),/Invalid/);
   const restored=await store.login({handle:'ALICE',password});assert.equal(store.authenticate(a.token),null);assert.equal(store.authenticate(restored.token),aid);
   store.logout(restored.token);assert.equal(store.authenticate(restored.token),null);
 }finally{store.close();}
});
test('guest and registered queues isolate, game finalization once, account login transfer reconnects and survives database restart',async()=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'orbit-account-test-')),filename=path.join(folder,'game.sqlite');
 let store=openAccounts(filename);
 try{
   const {a,b,aid,bid}=await players(store),l=createLobby({accounts:store,chooseWhite:()=>true});
   l.attachAccount(a.token,aid);l.attachAccount(b.token,bid);
   const guest1=l.createSession().token,guest2=l.createSession().token;
   l.join(a.token,{format:'blitz3'});l.join(guest1,{format:'blitz3'});assert.equal(l.status(a.token).state,'waiting');assert.equal(l.status(guest1).state,'waiting');
   l.join(guest2,{format:'blitz3'});assert.equal(l.status(a.token).state,'waiting');assert.equal(l.status(guest1).game.ranked,undefined);
   const paired=l.join(b.token,{format:'blitz3'}).game;assert.equal(paired.ranked,true);assert.equal(paired.whiteName,'alice');assert.equal(l.status(a.token).game.id,paired.id);
   l.ready(a.token);l.ready(b.token);
   let g=l.status(a.token).game;g=l.move(a.token,{from:'e2',to:'e4',revision:g.revision}).game;
   // A new valid login rebinds the original account game rather than occupying a second seat.
   const relogin=await store.login({handle:'alice',password});l.attachAccount(relogin.token,aid);
   assert.equal(l.status(relogin.token).game.id,paired.id);assert.equal(l.hasSession(a.token),false);
   g=l.move(b.token,{from:'e7',to:'e5',revision:g.revision}).game;l.resign(b.token);g=l.status(relogin.token).game;
   assert.equal(g.saved,true);assert.equal(g.result.winner,'w');assert.deepEqual(store.history(aid).games.map(x=>x.id),[g.id]);
   assert.equal(rating(store,aid,'blitz').elo,1216);assert.equal(rating(store,bid,'blitz').elo,1184);assert.equal(rating(store,aid,'bullet').elo,1200);
   store.finish({id:g.id,moves:g.moves,fen:g.fen,result:g.result});store.finish({id:g.id,moves:g.moves,fen:g.fen,result:g.result});
   assert.equal(rating(store,aid,'blitz').played,1);assert.equal(rating(store,bid,'blitz').played,1);
   const outsider=await store.register({handle:'charlie',password});const cid=store.authenticate(outsider.token);assert.throws(()=>store.game(cid,g.id),/not found/);
   const saved=store.game(aid,g.id);assert.deepEqual(saved.moves,['e4','e5']);assert.equal(saved.ratingChange,16);
   store.close();store=openAccounts(filename);
   assert.equal(store.authenticate(relogin.token),aid);assert.deepEqual(store.game(aid,g.id).moves,['e4','e5']);assert.equal(rating(store,aid,'blitz').elo,1216);
   assert.equal(store.history(aid).nextOffset,null);
 }finally{store.close();fs.rmSync(folder,{recursive:true,force:true});}
});
test('never-ready, early abort and restart are recorded without rating changes; old guest games never rated',async()=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'orbit-void-test-')),file=path.join(folder,'test.sqlite');
 let store=openAccounts(file),time=0;
 try{
   const {a,b,aid,bid}=await players(store),l=createLobby({accounts:store,now:()=>time,readyMs:1000,chooseWhite:()=>true});
   l.attachAccount(a.token,aid);l.attachAccount(b.token,bid);l.join(a.token,{format:'rapid'});let g=l.join(b.token,{format:'rapid'}).game;l.ready(a.token);
   time=1001;g=l.status(a.token).game;assert.equal(g.result.reason,'not-ready');assert.equal(store.game(aid,g.id).status,'unrated');assert.equal(rating(store,aid).played,0);
   l.join(a.token,{format:'rapid'});g=l.join(b.token,{format:'rapid'}).game;l.ready(a.token);l.ready(b.token);g=l.status(a.token).game;
   g=l.move(a.token,{from:'e2',to:'e4',revision:g.revision}).game;
   // Abrupt restart: one durable move remains reviewable, no Elo assigned.
   store.close();store=openAccounts(file);const archived=store.game(aid,g.id);assert.equal(archived.status,'aborted');assert.equal(archived.reason,'server-restart');assert.deepEqual(archived.moves,['e4']);
   assert.equal(rating(store,aid).elo,1200);assert.equal(rating(store,bid).played,0);assert.equal(store.history(aid).games.length,2);
 }finally{store.close();fs.rmSync(folder,{recursive:true,force:true});}
});
test('Elo is zero sum for unequal ratings and draws',()=>{const a=elo(1400,1200,null);assert.equal(a.white+a.black,2600);assert.ok(a.white<1400);assert.ok(a.black>1200);});
test('account endpoints enforce origin, token, credentials, read access and revoked sessions',async()=>{
 const accounts=openAccounts(':memory:'),origin='http://127.0.0.1:4300',server=makeServer({accounts,origin});
 await new Promise(resolve=>server.listen(4290,'127.0.0.1',resolve));
 const req=(p,body={},token='',headers={})=>fetch('http://127.0.0.1:4290/v1/'+p,{method:'POST',headers:{Connection:'close',Origin:origin,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...headers},body:JSON.stringify(body)});
 try{
   const health=await fetch('http://127.0.0.1:4290/v1/health',{headers:{Origin:origin}}).then(r=>r.json());assert.equal(health.accounts,true);assert.equal(health.social,false);
   assert.equal((await req('account/profile')).status,401);
   assert.equal((await req('account/register',{handle:'wrong',password},'',{Origin:'https://evil.invalid'})).status,403);
   const r=await req('account/register',{handle:'tester',password});assert.equal(r.status,200);const a=await r.json();
   const g=await req('session').then(r=>r.json());assert.equal((await req('account/profile',{},g.token)).status,401);
   assert.equal((await req('status',{},a.token)).status,200);
   assert.equal((await req('join',{format:'rapid'},a.token)).status,200);
   assert.equal((await req('account/logout',{},a.token)).status,200);
   assert.equal((await req('account/history',{},a.token)).status,401);assert.equal((await req('status',{},a.token)).status,401);
 }finally{await new Promise(resolve=>server.close(resolve));accounts.close();}
});
test('account-store failure cannot break guest pairings',async()=>{
 const accounts=openAccounts(':memory:');try{
   const {a,b,aid,bid}=await players(accounts),broken={...accounts,getUser(){throw Error('store down');}};
   const lobby=createLobby({accounts:broken,chooseWhite:()=>true});lobby.attachAccount(a.token,aid);lobby.attachAccount(b.token,bid);
   lobby.join(a.token,{format:'rapid'});assert.equal(lobby.join(b.token,{format:'rapid'}).state,'waiting');
   const guest=lobby.createSession().token,other=lobby.createSession().token;assert.equal(lobby.join(guest,{format:'rapid'}).state,'waiting');assert.equal(lobby.join(other,{format:'rapid'}).state,'game');
 }finally{accounts.close();}
});
