'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {openAccounts}=require('./accounts.cjs');
const {createLobby}=require('./lobby.cjs');
const {makeServer}=require('./server.cjs');
const {createGoogleProvider}=require('./google-auth.cjs');
const password='test-password-strong-123',newPassword='new-test-password-strong-456';
const MIN=60_000;
function fixture(options={}){
 const codes=new Map(),resets=new Map(),identity=new Map(),calls=[];
 let time=Date.now();
 const google={authorise(args){calls.push(args);return 'https://accounts.google.com/o/oauth2/v2/auth?state='+args.state;},async exchange(code,verifier,nonce){
  const row=identity.get(code);if(!row||row.nonce!==nonce||require('node:crypto').createHash('sha256').update(verifier).digest('base64url')!==row.challenge)throw Error('bad token');
  return row.value;
 }};
 const store=openAccounts(':memory:',{now:()=>time,sendVerificationMail:async(email,code)=>{codes.set(email,code);},sendResetMail:async(email,code)=>{const list=resets.get(email)||[];list.push(code);resets.set(email,list);},google,...options});
 async function verified(handle,email=handle+'@gmail.com'){
  const p=await store.register({handle,email,password});return store.verify(store.authenticatePending(p.pendingToken),{code:codes.get(email)});
 }
 async function start(intent,value,token='',body={}){
  const id=store.authenticate(token);
  const flow=await store.authSecurity.startGoogle({intent,...body},id,token);
  const call=calls.at(-1),code='test-auth-code-'+calls.length;
  identity.set(code,{value,nonce:call.nonce,challenge:call.challenge});
  return {state:flow.state,binding:flow.binding,code};
 }
 function finish(flow,token=''){return store.authSecurity.finishGoogle(flow,store.authenticate(token),token);}
 return {store,verified,resets,start,finish,advance:n=>time+=n,google};
}
const claims=(email,subject='stable-google-subject')=>({subject,email,emailVerified:true});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('password recovery does not enumerate; one-time high entropy code replaces password and revokes sessions',async()=>{
 const f=fixture(),a=await f.verified('alice');const id=f.store.authenticate(a.token);
 try{
  const first=f.store.authSecurity.requestReset({email:' ALICE@gmail.com '});
  assert.deepEqual(first,f.store.authSecurity.requestReset({email:'absent@gmail.com'}));
  assert.deepEqual(first,f.store.authSecurity.requestReset({email:'not-email'}));
  f.store.authSecurity.requestReset({email:'alice@gmail.com'});await tick();
  assert.equal(f.resets.get('alice@gmail.com').length,1);assert.equal(f.resets.has('absent@gmail.com'),false);
  const code=f.resets.get('alice@gmail.com')[0];assert.match(code,/^[A-Za-z0-9_-]{43}$/);
  await assert.rejects(f.store.authSecurity.resetPassword({code,password:'x'}),/Choose/);
  assert.equal(f.store.authenticate(a.token),id);
  assert.deepEqual(await f.store.authSecurity.resetPassword({code,password:newPassword}),{reset:true});
  assert.equal(f.store.authenticate(a.token),null);
  await assert.rejects(f.store.authSecurity.resetPassword({code,password}),/expired/);
  await assert.rejects(f.store.login({handle:'alice',password}),/Invalid/);
  const b=await f.store.login({handle:'alice',password:newPassword});assert.equal(f.store.authenticate(b.token),id);
  assert.deepEqual(b.profile.ratings,a.profile.ratings);
 }finally{f.store.close();}
});
test('reset expiry, resend invalidation, bounded recipient sends and nonverified accounts',async()=>{
 const f=fixture();try{
  await f.verified('alice');
  await f.store.register({handle:'pending',email:'pending@gmail.com',password});
  f.store.authSecurity.requestReset({email:'pending@gmail.com'});
  f.store.authSecurity.requestReset({email:'alice@gmail.com'});await tick();
  assert.equal(f.resets.has('pending@gmail.com'),false);
  const first=f.resets.get('alice@gmail.com')[0];
  f.advance(MIN+1);f.store.authSecurity.requestReset({email:'alice@gmail.com'});await tick();
  const second=f.resets.get('alice@gmail.com')[1];assert.notEqual(first,second);
  await assert.rejects(f.store.authSecurity.resetPassword({code:first,password:newPassword}),/expired/);
  f.advance(MIN+1);f.store.authSecurity.requestReset({email:'alice@gmail.com'});await tick();
  f.advance(MIN+1);f.store.authSecurity.requestReset({email:'alice@gmail.com'});await tick();
  assert.equal(f.resets.get('alice@gmail.com').length,3);
  f.advance(15*MIN);await assert.rejects(f.store.authSecurity.resetPassword({code:f.resets.get('alice@gmail.com')[2],password:newPassword}),/expired/);
 }finally{f.store.close();}
});
test('Google never links on email alone; explicit recent-password linkage preserves account and match history',async()=>{
 const f=fixture(),a=await f.verified('alice'),b=await f.verified('bob'),aid=f.store.authenticate(a.token),bid=f.store.authenticate(b.token);
 try{
  const l=createLobby({accounts:f.store,chooseWhite:()=>true});l.attachAccount(a.token,aid);l.attachAccount(b.token,bid);
  l.join(a.token,{format:'rapid'});const gameId=l.join(b.token,{format:'rapid'}).game.id;l.ready(a.token,{gameId});l.ready(b.token,{gameId});
  let g=l.status(a.token).game;g=l.move(a.token,{gameId,from:'e2',to:'e4',revision:g.revision}).game;g=l.move(b.token,{gameId,from:'e7',to:'e5',revision:g.revision}).game;l.resign(b.token,{gameId});
  await assert.rejects(f.finish(await f.start('login',claims('alice@gmail.com'))),/existing OrbitChess/);
  await assert.rejects(f.start('link',claims('alice@gmail.com'),a.token,{password:'wrong'}),/Incorrect/);
  await assert.rejects(f.finish(await f.start('link',claims('bob@gmail.com'),a.token,{password}),a.token),/same verified email/);
  const attempt=await f.start('link',claims('alice@gmail.com'),a.token,{password});
  await assert.rejects(f.finish({...attempt,binding:'B'.repeat(43)},a.token),/expired/);
  await assert.rejects(f.finish(attempt,b.token),/expired/);
  const linked=await f.finish(attempt,a.token);assert.equal(linked.profile.googleLinked,true);assert.equal(linked.token,a.token);
  await assert.rejects(f.finish(attempt,a.token),/expired/);
  const login=await f.finish(await f.start('login',claims('alice@gmail.com')));
  assert.equal(f.store.authenticate(login.token),aid);assert.equal(f.store.authenticate(a.token),null);assert.equal(login.profile.ratings.find(r=>r.category==='rapid').elo,1216);assert.equal(f.store.game(aid,g.id).moves.length,2);
  await assert.rejects(f.finish(await f.start('link',claims('bob@gmail.com'),b.token,{password}),b.token),/already linked/);
  const local=await f.store.login({handle:'alice',password});assert.equal(f.store.authenticate(local.token),aid);assert.equal(local.profile.googleLinked,true);
 }finally{f.store.close();}
});
test('new Google registration uses stable subject, verified authoritative address, chosen unique name; expired/replayed/invalid claims fail',async()=>{
 const f=fixture();try{
  await assert.rejects(f.finish(await f.start('register',{...claims('invalid@gmail.com'),emailVerified:false},'',{handle:'invalid'})),/expired/);
  await assert.rejects(f.finish(await f.start('register',claims('person@example.invalid'),'',{handle:'other'})),/verify your email/);
  const expired=await f.start('register',claims('new@gmail.com'),'',{handle:'new_player'});
  f.advance(5*MIN);await assert.rejects(f.finish(expired),/expired/);
  const flow=await f.start('register',claims('new@gmail.com'),'',{handle:'new_player'});
  const result=await f.finish(flow);assert.equal(result.profile.handle,'new_player');assert.equal(result.profile.emailVerified,true);assert.equal(result.profile.googleLinked,true);assert.equal(result.profile.ratings.length,4);
  await assert.rejects(f.finish(flow),/expired/);
  const id=f.store.authenticate(result.token),signed=await f.finish(await f.start('login',claims('changed@gmail.com')));
  assert.equal(f.store.authenticate(signed.token),id);
  await assert.rejects(f.finish(await f.start('register',claims('different@gmail.com','another'),'',{handle:'new_player'})),/unavailable/);
  await assert.rejects(f.finish(await f.start('register',claims('new@gmail.com','another'),'',{handle:'second_player'})),/existing OrbitChess/);
 }finally{f.store.close();}
});
test('pending Google link cannot be completed after reset/login rotation',async()=>{
 const f=fixture(),a=await f.verified('alice');
 try{
  const flow=await f.start('link',claims('alice@gmail.com'),a.token,{password});
  const b=await f.store.login({handle:'alice',password});await assert.rejects(f.finish(flow,b.token),/expired/);await assert.rejects(f.finish(flow,a.token),/expired/);
  const resetFlow=await f.start('link',claims('alice@gmail.com'),b.token,{password});
  f.store.authSecurity.requestReset({email:'alice@gmail.com'});await tick();
  await f.store.authSecurity.resetPassword({code:f.resets.get('alice@gmail.com')[0],password:newPassword});
  const c=await f.store.login({handle:'alice',password:newPassword});assert.equal(c.profile.googleLinked,false);await assert.rejects(f.finish(resetFlow,c.token),/expired/);
 }finally{f.store.close();}
});
test('missing Google configuration fails closed and OAuth URL uses PKCE, nonce, state, limited scopes and exact redirect',async()=>{
 const f=fixture({google:null,sendResetMail:null});try{
  assert.equal(f.store.authSecurity.googleConfigured,false);assert.equal(f.store.authSecurity.passwordRecovery,false);
  await assert.rejects(f.store.authSecurity.startGoogle({intent:'login'},null,''),/not configured/);assert.throws(()=>f.store.authSecurity.requestReset({email:'none@gmail.com'}),/not available/);
  const provider=createGoogleProvider({clientId:'fake-client.apps.googleusercontent.com',clientSecret:'test-not-real-secret-123'});
  const u=new URL(provider.authorise({state:'state',nonce:'nonce',challenge:'challenge'}));
  assert.equal(u.origin,'https://accounts.google.com');assert.equal(u.pathname,'/o/oauth2/v2/auth');
  assert.equal(u.searchParams.get('redirect_uri'),'https://chess.devorbit.co.za/account');assert.equal(u.searchParams.get('response_type'),'code');assert.equal(u.searchParams.get('code_challenge_method'),'S256');assert.equal(u.searchParams.get('nonce'),'nonce');assert.equal(u.searchParams.get('state'),'state');assert.equal(u.searchParams.get('scope'),'openid email');
 }finally{f.store.close();}
});
test('HTTP recovery and Google routes enforce origin, bounded credential attempts and no token leakage',async()=>{
 const f=fixture(),a=await f.verified('alice'),origin='http://127.0.0.1:4300';
 const s=makeServer({accounts:f.store,origin});await new Promise(r=>s.listen(0,'127.0.0.1',r));
 const req=(path,body={},headers={})=>new Promise((resolve,reject)=>{
  const request=require('node:http').request({hostname:'127.0.0.1',port:s.address().port,path:'/v1/account/'+path,method:'POST',headers:{Host:'localhost:4290',Origin:origin,'Content-Type':'application/json',Connection:'close',...headers}},response=>{
    const chunks=[];response.on('data',c=>chunks.push(c));response.on('end',()=>resolve({status:response.statusCode,json:async()=>JSON.parse(Buffer.concat(chunks).toString('utf8'))}));
  });request.on('error',reject);request.end(JSON.stringify(body));
 });
 try{
  assert.equal((await req('reset-request',{email:'alice@gmail.com'},{Origin:'https://evil.invalid'})).status,403);
  const known=await req('reset-request',{email:'alice@gmail.com'}),unknown=await req('reset-request',{email:'none@gmail.com'});
  assert.equal(known.status,200);assert.equal(unknown.status,200);assert.deepEqual(await known.json(),await unknown.json());await tick();
  assert.equal((await req('reset-password',{code:f.resets.get('alice@gmail.com')[0],password:newPassword})).status,200);
  assert.equal((await req('profile',{}, {Authorization:'Bearer '+a.token})).status,401);
  assert.equal((await req('google-start',{intent:'link',password:newPassword})).status,401);
  for(let i=0;i<4;i++)assert.equal((await req('reset-request',{email:'none@gmail.com'})).status,200);
  assert.equal((await req('google-start',{intent:'login'})).status,429);
 }finally{await new Promise(r=>s.close(r));f.store.close();}
});

test('credential rotation cancels pending friendly invitations while retaining friends',async()=>{
 const f=fixture(),a=await f.verified('alice'),b=await f.verified('bob');
 const aid=f.store.authenticate(a.token),bid=f.store.authenticate(b.token);
 try{
  f.store.social.setPrivacy(bid,{profile:true,history:false,presence:true});
  f.store.social.friend(aid,{action:'request',handle:'bob'});
  f.store.social.friend(bid,{action:'accept',handle:'alice'});
  f.store.social.touch(aid);
  f.store.social.challenge(aid,{action:'send',handle:'bob',format:'rapid'});
  assert.equal(f.store.social.dashboard(bid).challenges.length,1);
  f.store.authSecurity.requestReset({email:'alice@gmail.com'});await tick();
  await f.store.authSecurity.resetPassword({code:f.resets.get('alice@gmail.com')[0],password:newPassword});
  assert.equal(f.store.social.dashboard(bid).challenges.length,0);
  assert.equal(f.store.social.dashboard(aid).friends[0].relationship,'friend');
  const next=await f.store.login({handle:'alice',password:newPassword});
  assert.equal(f.store.authenticate(next.token),aid);
  f.store.social.challenge(aid,{action:'send',handle:'bob',format:'rapid'});
  const rotated=await f.store.login({handle:'alice',password:newPassword});
  assert.equal(f.store.authenticate(next.token),null);
  assert.equal(f.store.authenticate(rotated.token),aid);
  assert.equal(f.store.social.dashboard(bid).challenges.length,0);
 }finally{f.store.close();}
});

test('Google registration binds explicit public profile choice without changing existing account privacy',async()=>{
 const f=fixture();try{
  const old=await f.verified('old_private');
  const flow=await f.start('register',claims('newpublic@gmail.com','subject_public'),'',{handle:'google_public',publicProfile:true,country:'ZA',avatar:'nova'});
  const result=await f.finish({...flow,publicProfile:false,country:'GB',avatar:'rook'});assert.equal(result.profile.country,'ZA');assert.equal(result.profile.avatar,'nova');const aid=f.store.authenticate(result.token);
  assert.deepEqual(f.store.social.dashboard(aid).privacy,{profile:true,history:false,presence:false});
  assert.deepEqual(f.store.social.leaderboard(null,{}).entries.map(r=>r.handle),['google_public']);
  const privateFlow=await f.start('register',claims('newprivate@gmail.com','subject_private'),'',{handle:'google_private',publicProfile:false});
  const privateResult=await f.finish({...privateFlow,publicProfile:true});const bid=f.store.authenticate(privateResult.token);
  assert.deepEqual(f.store.social.dashboard(bid).privacy,{profile:false,history:false,presence:false});
  // Existing linked accounts ignore the registration preference; privacy remains unchanged.
  f.store.social.setPrivacy(aid,{profile:false,history:false,presence:false});
  const signed=await f.finish(await f.start('register',claims('newpublic@gmail.com','subject_public'),'',{handle:'google_public',publicProfile:true,country:'GB',avatar:'rook'}));
  assert.equal(f.store.authenticate(signed.token),aid);assert.equal(signed.profile.country,'ZA');assert.equal(signed.profile.avatar,'nova');
  assert.deepEqual(f.store.social.dashboard(aid).privacy,{profile:false,history:false,presence:false});
  const linked=await f.finish(await f.start('link',claims('old_private@gmail.com','subject_old'),old.token,{password,publicProfile:true}),old.token);
  assert.deepEqual(f.store.social.dashboard(f.store.authenticate(linked.token)).privacy,{profile:false,history:false,presence:false});
  assert.deepEqual(f.store.social.leaderboard(null,{}).entries,[]);
  await assert.rejects(f.start('register',claims('badavatar@gmail.com','bad_avatar'),'',{handle:'bad_avatar',avatar:'invalid'}),/valid profile avatar/);
  await assert.rejects(f.start('register',claims('invalidchoice@gmail.com','subject_invalid'),'',{handle:'bad_choice',publicProfile:'true'}),/visibility/);
 }finally{f.store.close();}
});
