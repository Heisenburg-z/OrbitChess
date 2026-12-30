'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {openAccounts}=require('./accounts.cjs'),{createVideoPilot,cleanSdp}=require('./video.cjs'),{makeServer}=require('./server.cjs');
const {randomUUID}=require('node:crypto');
const relaySdp='v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=sendrecv\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=sendrecv\r\na=candidate:1 1 UDP 1 203.0.113.1 10000 typ relay raddr 192.168.1.3 rport 1234\r\n';
const hostSdp=relaySdp.replace('typ relay','typ host');
test('production signaling requires two-way audio/video and relay-only candidates',()=>{
 assert.throws(()=>cleanSdp(hostSdp,false),/relay/);
 assert.throws(()=>cleanSdp(relaySdp.replace('m=video','m=application'),false),/Audio and video/);
 assert.throws(()=>cleanSdp(relaySdp.replace('sendrecv','sendonly'),false),/directions/);
 assert.throws(()=>cleanSdp(relaySdp.repeat(200),false),/Invalid/);
 assert.match(cleanSdp(relaySdp,false),/raddr 0\.0\.0\.0 rport 0/);
 assert.equal(cleanSdp(relaySdp,false).includes('192.168.1.3'),false);
});
async function fixture(){
 const codes=new Map(),accounts=openAccounts(':memory:',{sendVerificationMail:async(email,code)=>codes.set(email,code)});
 async function user(handle){const email=handle.toLowerCase()+'@example.invalid',p=await accounts.register({handle,email,password:'synthetic-test-password'});return accounts.verify(accounts.authenticatePending(p.pendingToken),{code:codes.get(email)});}
 const a=await user('TesterA'),b=await user('TesterB'),c=await user('TesterC');
 const config={handles:new Set(['testera','testerb']),local:false,turnUrls:['turns:relay.example.invalid:5349?transport=tcp'],turnSecret:'fake-test-secret-only-abcdefghijklmnopqrstuvwxyz'};
 let time=100000;
 const pilot=createVideoPilot({accounts,config,now:()=>time,wall:()=>1700000000000,chooseWhite:()=>true});
 const make=u=>({id:accounts.authenticate(u.token),key:u.token,nonce:randomUUID(),profile:u.profile});
 const A=make(a),B=make(b),C=make(c);
 const call=(who,action,body={})=>pilot.command(who.id,who.key,action,{nonce:who.nonce,...body});
 const join=who=>call(who,'join',{adult:true,consent:true,preview:true,format:'blitz3'});
 return {accounts,pilot,A,B,C,call,join,advance:ms=>time+=ms};
}
test('invite and consent gate, participant-bound signaling, clock readiness, no Elo, safety leave',async()=>{
 const {accounts,pilot,A,B,C,call,join}=await fixture();
 try{
  assert.equal(call(C,'capability').available,false);assert.throws(()=>join(C),/approved/);
  assert.throws(()=>call(A,'join',{format:'rapid',adult:true,consent:true}),/preview/);
  assert.equal(join(A).state,'waiting');const game=join(B).game;
  assert.equal(game.friendly,true);assert.equal(game.clock.running,false);
  assert.throws(()=>call({...A,nonce:randomUUID()},'status'),/preview/);
  assert.throws(()=>call(A,'signal',{gameId:'wrong',type:'offer',sdp:relaySdp}),/changed/);
  assert.throws(()=>call(B,'signal',{gameId:game.id,type:'offer',sdp:relaySdp}),/Unexpected/);
  assert.throws(()=>call(A,'ready',{gameId:game.id,connected:true}),/Connect/);
  call(A,'signal',{gameId:game.id,type:'offer',sdp:relaySdp});
  const bState=call(B,'status').game;assert.match(bState.video.offer,/typ relay/);assert.equal(bState.video.offer.includes('192.168.1.3'),false);
  assert.equal(bState.video.iceServers[0].credential.includes('fake-test-secret'),false);assert.notEqual(call(A,'status').game.video.iceServers[0].credential,bState.video.iceServers[0].credential);
  call(B,'signal',{gameId:game.id,type:'answer',sdp:relaySdp});
  assert.equal(call(A,'ready',{gameId:game.id,connected:true}).game.clock.running,false);
  assert.throws(()=>call(A,'move',{gameId:game.id,revision:0,from:'e2',to:'e4'}),/Waiting/);
  assert.equal(call(B,'ready',{gameId:game.id,connected:true}).game.clock.running,true);
  const s=call(A,'status').game;
  const moved=call(A,'move',{gameId:game.id,revision:s.revision,from:'e2',to:'e4'}).game;
  call(B,'move',{gameId:game.id,revision:moved.revision,from:'e7',to:'e5'});
  call(A,'chat',{gameId:game.id,action:'report',reason:'harassment'});
  const ended=call(B,'status').game;
  assert.ok(ended.result);assert.equal(ended.video.closed,true);assert.equal(ended.video.offer,undefined);
  assert.deepEqual(accounts.profile(A.id).ratings,A.profile.ratings);
  assert.deepEqual(accounts.profile(B.id).ratings,B.profile.ratings);
  assert.equal(accounts.history(A.id).games[0].friendly,true);
  assert.ok(accounts.safety.reported(game.id,A.id));
  assert.throws(()=>call(A,'signal',{gameId:game.id,type:'offer',sdp:relaySdp}),/ended/);
 }finally{accounts.close();}
});
test('lease ends video game and clears signals; cancel queue and block prevent rematch',async()=>{
 const {accounts,A,B,call,join,advance}=await fixture();
 try{
  assert.equal(join(A).state,'waiting');assert.equal(call(A,'cancel').state,'idle');assert.equal(join(A).state,'waiting');
  let g=join(B).game;call(A,'signal',{gameId:g.id,type:'offer',sdp:relaySdp});advance(12001);
  const ended=call(B,'status').game;assert.ok(ended.result);assert.equal(ended.video.closed,true);
  assert.equal(join(A).state,'waiting');g=join(B).game;
  call(B,'chat',{gameId:g.id,action:'block'});assert.ok(call(A,'status').game.result);
  assert.ok(accounts.safety.incompatible(A.id,B.id));assert.equal(join(A).state,'waiting');assert.equal(join(B).state,'waiting');
 }finally{accounts.close();}
});
test('HTTP route disabled by default, unrelated guest play and origin rules unchanged',async()=>{
 const s=openAccounts(':memory:'),server=makeServer({origin:'http://127.0.0.1:4300',accounts:s});
 await new Promise(r=>server.listen(4290,'127.0.0.1',r));
 try{
  const base='http://127.0.0.1:4290/v1/';
  const h=await(await fetch(base+'health')).json();assert.equal(h.videoPilot,false);
  const req=(path,origin)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...(origin?{Origin:origin}:{})},body:'{}'});
  assert.equal((await req('video/join','http://127.0.0.1:4300')).status,503);
  assert.equal((await req('video/join')).status,403);
  assert.equal((await req('session','http://127.0.0.1:4300')).status,200);
 }finally{await new Promise(r=>server.close(r));s.close();}
});
