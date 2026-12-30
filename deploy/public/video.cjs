'use strict';
// Separate, invite-only adult video pilot. No recording and no direct ICE
// candidates in production. Chess uses the existing friendly/unrated engine.
const {randomBytes,createHmac}=require('node:crypto');
const fs=require('node:fs');
const {createLobby,LobbyError,keyOf,FORMATS}=require('./lobby.cjs');
const {performance}=require('node:perf_hooks');
const id=()=>randomBytes(32).toString('base64url');
const noncePattern=/^[a-f0-9-]{36}$/i;
const LEASE=12_000, RETAIN=5*60_000;
const reasons=['harassment','hate','sexual-content','spam','other'];
// No TURN secret from client/environment exposed to the frontend.
function privateTurnUrl(value){
 if(typeof value!=='string')return false;
 const m=value.match(/^turn:(100\.([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})):3479\?transport=tcp$/);
 return !!m&&Number(m[2])>=64&&Number(m[2])<=127&&Number(m[3])<=255&&Number(m[4])<=255&&m.slice(2,5).every(x=>String(Number(x))===x);
}
function loadVideoConfig(){
 if(process.env.ORBIT_VIDEO_PILOT!=='1')return null;
 try{
  const c=JSON.parse(fs.readFileSync('/data/video-pilot.json','utf8'));
  if(!Array.isArray(c.handles)||c.handles.length<2||c.handles.length>16||!c.handles.every(h=>typeof h==='string'&&/^[A-Za-z0-9_]{3,24}$/.test(h))||new Set(c.handles.map(h=>h.toLowerCase())).size!==c.handles.length||
    typeof c.turnSecret!=='string'||!/^[0-9a-f]{64}$/.test(c.turnSecret)||!Array.isArray(c.turnUrls)||c.turnUrls.length!==1||!c.turnUrls.every(privateTurnUrl))throw Error();
  return {handles:new Set(c.handles.map(h=>h.toLowerCase())),turnSecret:c.turnSecret,turnUrls:c.turnUrls,local:false};
 }catch{console.error('Video chess pilot unavailable: TURN configuration or tester list is missing/invalid.');return null;}
}
function cleanSdp(value,local){
 if(typeof value!=='string'||Buffer.byteLength(value)>16000||!value.startsWith('v=0')||/[\0]/.test(value))throw new LobbyError('Invalid video signaling.');
 const lines=value.split(/\r?\n/);
 // Non-trickle SDP: exactly one audio/video media section; no data channel.
 const media=lines.filter(l=>l.startsWith('m='));
 if(media.length!==2||media.some(l=>l.split(' ')[1]==='0')||!media.some(l=>l.startsWith('m=audio '))||!media.some(l=>l.startsWith('m=video ')))throw new LobbyError('Audio and video are required.');
 if(lines.some(l=>/^a=(sendonly|recvonly|inactive)$/.test(l)))throw new LobbyError('Both audio and video directions are required.');
 const candidates=lines.filter(l=>l.startsWith('a=candidate:'));
 if(!candidates.length||!local&&candidates.some(l=>! /\btyp relay(?: |$)/.test(l)))throw new LobbyError('The private media relay is unavailable.',409);
 // Relay candidates may carry a related (local) address: remove it before
 // forwarding. The relay endpoint itself is left unchanged.
 return lines.map(l=>!local&&l.startsWith('a=candidate:')?l.replace(/ raddr \S+ rport \d+/g,' raddr 0.0.0.0 rport 0'):l).join('\r\n');
}
function createVideoPilot({accounts,config,now=()=>performance.now(),wall=Date.now,chooseWhite}){
 if(!accounts||!config)return null;
 const chess=createLobby({accounts,queueFriendly:true,now,chooseWhite,maxSessions:32,maxRooms:4,maxRetainedRooms:8,maxQueue:12,queueLeaseMs:LEASE,disconnectMs:LEASE,sessionMs:RETAIN,readyMs:60_000,retentionMs:RETAIN,gameMs:30*60_000});
 const seats=new Map(),rooms=new Map();
 const eligible=accountId=>{
  const user=accounts.getUser(accountId);
  return !!user&&user.verified_at!==null&&config.handles.has(user.handle.toLowerCase())&&!accounts.safety.suspended(accountId);
 };
 function credentials(){
  if(config.local)return [];
  const username=Math.floor(wall()/1000+3600)+':'+randomBytes(12).toString('hex');
  return [{urls:config.turnUrls,username,credential:createHmac('sha1',config.turnSecret).update(username).digest('base64')}];
 }
 function roomFor(g){
  let room=rooms.get(g.id);
  if(!room){room={id:g.id,members:{},offer:null,answer:null,closed:false,updated:now(),connected:new Set()};rooms.set(g.id,room);}
  return room;
 }
 function closeRoom(g){const r=rooms.get(g.id);if(r){r.closed=true;r.offer=null;r.answer=null;r.connected.clear();r.updated=now();}}
 function observed(seat,state){
  if(state.state==='game'){
   const g=state.game,r=roomFor(g);
   r.members[g.color]=seat.accountId;seat.gameId=g.id;seat.color=g.color;
   if(g.result){closeRoom(g);seat.ended=true;seat.ice=null;}
   if(!g.result&&!r.closed&&r.members.w&&r.members.b&&(!eligible(r.members.w)||!eligible(r.members.b)||accounts.safety.incompatible(r.members.w,r.members.b))){
    state=chess.resign(seat.token,{gameId:g.id});closeRoom(g);seat.ended=true;
   }
   if(!state.game.result&&!r.closed){
    if(!seat.ice)seat.ice=credentials();
    state.game.video={relayOnly:!config.local,iceServers:seat.ice,offer:r.offer,answer:r.answer,connected:r.connected.has(g.color),closed:false};
   }else state.game.video={closed:true};
  }
  return state;
 }
 function end(seat){
  // Never transfer camera permission across a login/tab; stop the current
  // isolated match and purge signaling immediately.
  try{
   const state=chess.status(seat.token);
   if(state.state==='game'&&!state.game.result){closeRoom(state.game);chess.resign(seat.token,{gameId:state.game.id});}
   else if(state.state==='waiting')chess.cancel(seat.token);
  }catch{}
  if(seat.gameId){const r=rooms.get(seat.gameId);if(r){r.closed=true;r.offer=null;r.answer=null;r.connected.clear();}}
  seat.ended=true;seat.ice=null;
 }
 function sweep(){
  chess.sweep();
  for(const [account,seat] of seats){
   if(!seat.ended&&now()-seat.seen>=LEASE)end(seat);
   if(seat.ended&&now()-seat.seen>=RETAIN){seats.delete(account);try{chess.signOutAccount(seat.token,account);}catch{}}
  }
  for(const [game,r] of rooms)if(r.closed&&now()-r.updated>=RETAIN)rooms.delete(game);
 }
 function stopAccount(account){const s=seats.get(account);if(s)end(s);}
 function command(account,accountBearer,action,body={}){
  sweep();
  if(action==='capability')return {available:eligible(account),pilot:true};
  if(!eligible(account)){stopAccount(account);throw new LobbyError('Video chess is restricted to approved verified adult testers.',403);}
  if(typeof body.nonce!=='string'||!noncePattern.test(body.nonce))throw new LobbyError('Start with a new camera preview.',409);
  let seat=seats.get(account);
  if(action==='join'){
   if(body.consent!==true||body.adult!==true||body.preview!==true||!Object.hasOwn(FORMATS,body.format)||!FORMATS[body.format])throw new LobbyError('Confirm consent, age 18+ and camera/microphone preview.');
   if(seat&&!seat.ended&&(seat.nonce!==body.nonce||seat.accountKey!==keyOf(accountBearer)))throw new LobbyError('Close the other video session first.',409);
   if(!seat||seat.ended){
    if(seats.size>=32&&!seat)throw new LobbyError('Video pilot is full.',503);
    if(seat){try{chess.signOutAccount(seat.token,account);}catch{}}
    seat={accountId:account,accountKey:keyOf(accountBearer),nonce:body.nonce,token:id(),seen:now(),ended:false,ice:null,gameId:null};
    chess.attachAccount(seat.token,account);seats.set(account,seat);
   }
   seat.seen=now();
   return observed(seat,chess.join(seat.token,{format:body.format}));
  }
  if(!seat||seat.nonce!==body.nonce||seat.accountKey!==keyOf(accountBearer))throw new LobbyError('Start with a new camera preview.',409);
  const state=observed(seat,chess.status(seat.token));
  if(action==='status'){seat.seen=now();return state;}
  if(action==='cancel'&&state.state!=='game'){end(seat);seat.seen=now();return {state:'idle'};}
  if(state.state!=='game'||state.game.id!==body.gameId)throw new LobbyError('The video match changed.',409);
  const g=state.game,r=roomFor(g);seat.seen=now();
  if(action==='leave'||action==='resign'){end(seat);return observed(seat,chess.status(seat.token));}
  // Report/block can be used after ending. Report saves only text chat
  // evidence through existing moderation, not any audio, video or SDP.
  if(action==='chat'){
   if(body.action==='report'&&!reasons.includes(body.reason))throw new LobbyError('Choose a report reason.');
   const result=chess.chat(seat.token,body);
   if(['block','report'].includes(body.action)){end(seat);return observed(seat,chess.status(seat.token));}
   return observed(seat,result);
  }
  if(g.result||r.closed||seat.ended)throw new LobbyError('This video match ended.',409);
  if(action==='signal'){
   const type=g.color==='w'?'offer':'answer';
   if(body.type!==type||type==='answer'&&!r.offer)throw new LobbyError('Unexpected video signal.',409);
   const sdp=cleanSdp(body.sdp,config.local);
   if(r[type]&&r[type]!==sdp)throw new LobbyError('This call is already negotiated.',409);
   r[type]=sdp;r.updated=now();return observed(seat,state);
  }
  if(action==='ready'){
   if(body.connected!==true||!r.offer||!r.answer)throw new LobbyError('Connect both cameras and microphones before starting.',409);
   r.connected.add(g.color);return observed(seat,chess.ready(seat.token,body));
  }
  if(!r.connected.has('w')||!r.connected.has('b'))throw new LobbyError('Waiting for both video connections.',409);
  if(!['move','premove','draw'].includes(action))throw new LobbyError('Invalid video action.');
  return observed(seat,chess[action](seat.token,body));
 }
 return {command,sweep,stopAccount,eligible};
}
module.exports={loadVideoConfig,createVideoPilot,cleanSdp};
