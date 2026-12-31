'use strict';
const { randomBytes, createHash, randomInt } = require('node:crypto');
const { Chess } = require('chess.js');
const { performance } = require('node:perf_hooks');
const FORMATS=Object.freeze({bullet:{baseMs:60_000,incrementMs:0},blitz:{baseMs:180_000,incrementMs:2_000},blitz3:{baseMs:180_000,incrementMs:0},rapid:{baseMs:600_000,incrementMs:0},classical:{baseMs:1_800_000,incrementMs:0},untimed:null});
const keyOf = token => createHash('sha256').update(token).digest('hex');
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const squarePattern = /^[a-h][1-8]$/;
class LobbyError extends Error { constructor(message,status=400){super(message);this.status=status;} }
const other = side => side==='w'?'b':'w';

/** Single-process, bounded casual guest lobby. Never trusts a client board,
 * player color, room ID, move legality, or result. No identities/media. */
function createLobby({accounts=null,now=()=>performance.now(), chooseWhite=()=>randomInt(2)===0, maxSessions=128,maxRooms=48,maxRetainedRooms=maxRooms, maxQueue=64, queueMs=120_000, queueLeaseMs=10_000, disconnectMs=90_000, sessionMs=30*60_000, retentionMs=5*60_000, gameMs=2*60*60_000, readyMs=20_000, drawCooldownMs=20_000,queueFriendly=false}={}){
  const sessions=new Map(), games=new Map(), queue=new Map(), accountSessions=new Map();
  let finishOrder=0;
  if(!Number.isInteger(maxRetainedRooms)||maxRetainedRooms<1)throw new Error("maxRetainedRooms must be positive.");
  function snapshot(g){return {id:g.id,whiteId:g.ranked?.whiteId,blackId:g.ranked?.blackId,format:g.format,fen:g.chess.fen(),moves:g.chess.history(),result:g.result};}
  function persistResult(g){
    if(!g.ranked||!g.result||g.saved)return;
    try{accounts.finish(snapshot(g));g.saved=true;}catch{g.saved=false;}
  }
  // An unfinished game occupies one active room. A finished registered game
  // with an unsaved result also reserves a slot until the durable transaction
  // succeeds: never discard a pending result just to admit more matches.
  const retainable=g=>!!g.result&&(!g.ranked||g.saved);
  function pendingResult(accountId){return !!accountId&&[...games.values()].some(g=>g.result&&g.ranked&&!g.saved&&(g.ranked.whiteId===accountId||g.ranked.blackId===accountId));}
  function roomsInUse(){let count=0;for(const g of games.values())if(!retainable(g))count++;return count;}
  function evictFinished(g){
    if(!retainable(g))return;
    for(const id of [g.white,g.black]){
      const s=sessions.get(id);
      // A participant may have joined a newer game since this one finished.
      if(s?.gameId===g.id)s.gameId=null;
    }
    games.delete(g.id);
  }
  function trimFinished(){
    const finished=[...games.values()].filter(retainable).sort((a,b)=>a.finishOrder-b.finishOrder);
    while(finished.length>maxRetainedRooms)evictFinished(finished.shift());
  }
  function durableMove(g){if(g.ranked){try{accounts.checkpoint(snapshot(g));}catch{/* final transaction retries complete history */}}}
  function removeSession(id){const s=sessions.get(id);if(s?.accountId&&accountSessions.get(s.accountId)===id)accountSessions.delete(s.accountId);queue.delete(id);sessions.delete(id);}
  const color=(game,id)=>game.white===id?'w':game.black===id?'b':null;
  const complete=(game,reason,winner=null)=>{
    if(game.result)return;
    game.result={reason,winner}; game.finishedAt=now();game.finishOrder=++finishOrder;game.drawOffer=null;game.premoves={w:null,b:null};game.revision++;persistResult(game);trimFinished();
  };
  function settleClock(g,time){
    if(!g.clock||g.result||g.startedAt===null)return;
    const turn=g.chess.turn();g.clock[turn]=Math.max(0,g.clock[turn]-Math.max(0,time-g.turnStartedAt));g.turnStartedAt=time;
    if(g.clock[turn]===0){const winner=other(turn);const hasMatingPiece=g.chess.board().flat().some(p=>p?.color===winner&&p.type!=='k');complete(g,'timeout',hasMatingPiece&&!g.chess.isInsufficientMaterial()?winner:null);}
  }
  function sweep(){
    const time=now();
    try{accounts?.safety.cleanup();}catch{/* moderation storage must not interrupt play */}
    for(const [id,entry] of queue){
      const s=sessions.get(id);
      if(!s||time-entry.joinedAt>=queueMs||time-s.lastSeen>=queueLeaseMs){queue.delete(id);}
    }
    for(const g of games.values()){
      if(!g.result){
        settleClock(g,time);
        const w=sessions.get(g.white), b=sessions.get(g.black);
        const wGone=!w||time-w.lastSeen>=disconnectMs;
        const bGone=!b||time-b.lastSeen>=disconnectMs;
        if(g.startedAt===null){if(time-g.pairedAt>=(g.ranked?.friendly?Math.max(readyMs,60_000):readyMs))complete(g,'not-ready');}
        else if(wGone||bGone)complete(g,'disconnected',wGone&&bGone?null:wGone?'b':'w');
        else if(time-g.startedAt>=gameMs)complete(g,'time-limit');
      }
      if(g.result)persistResult(g);
      if(retainable(g)&&time-g.finishedAt>=retentionMs)evictFinished(g);
    }
    trimFinished();
    for(const [id,s] of sessions){
      if(time-s.lastSeen>=sessionMs&&!s.gameId)removeSession(id);
    }
  }
  function pair(){
    for(const format of Object.keys(FORMATS)){
      for(const registered of [false,true]){
        if(registered&&!accounts)continue;
        const candidates=[...queue].filter(([id,entry])=>entry.format===format&&!!sessions.get(id)?.accountId===registered).map(([id])=>id);
        while(candidates.length>=2&&roomsInUse()<maxRooms){
          const a=candidates.shift(),sa=sessions.get(a);
          if(!sa||sa.gameId){queue.delete(a);continue;}
          // Search past incompatible pairs, retaining their queue entries.
          // A blocked player cannot force a rematch or starve other pairings.
          let index=-1;
          try{index=candidates.findIndex(b=>{const sb=sessions.get(b);return sb&&!sb.gameId&&(!registered||sa.accountId!==sb.accountId&&!accounts.safety.incompatible(sa.accountId,sb.accountId));});}
          catch{break;}
          if(index<0)continue;
          const [b]=candidates.splice(index,1),sb=sessions.get(b);
          if(!sa||!sb||sa.gameId||sb.gameId){queue.delete(a);queue.delete(b);continue;}
          if(registered&&sa.accountId===sb.accountId){queue.delete(b);continue;}
          try{createPairedGame(a,b,format,queueFriendly);}catch{break; /* preserve queue if storage unavailable */}
        }
      }
    }
  }
  function createPairedGame(a,b,format,friendly=false){
    const sa=sessions.get(a),sb=sessions.get(b);
    const id=randomBytes(18).toString('base64url'),[white,black]=chooseWhite()?[a,b]:[b,a];
    const time=now(),control=FORMATS[format],chess=new Chess(),wa=sessions.get(white),ba=sessions.get(black);
    let ranked=null;
    if(sa.accountId){
      if(!control||!sb.accountId)throw new LobbyError('Choose a timed format.');
      ranked={whiteId:wa.accountId,blackId:ba.accountId,white:accounts.getUser(wa.accountId).handle,black:accounts.getUser(ba.accountId).handle,friendly};
      accounts.begin({id,whiteId:ranked.whiteId,blackId:ranked.blackId,format,fen:chess.fen(),friendly});
    }
    queue.delete(a);queue.delete(b);
    games.set(id,{id,white,black,format,chess,revision:0,pairedAt:time,ranked,saved:false,
      startedAt:control?null:time,turnStartedAt:time,ready:new Set(),clock:control?{w:control.baseMs,b:control.baseMs,incrementMs:control.incrementMs}:null,
      result:null,finishedAt:null,lastMove:null,drawOffer:null,chat:ranked?{version:0,messages:[],muted:new Set(),sent:{w:[],b:[]},counts:{w:0,b:0}}:null,premoves:{w:null,b:null},lastOffer:{w:-Infinity,b:-Infinity}});
    sa.gameId=id;sb.gameId=id;return id;
  }
  function friendGame(from,to,format){
    sweep();
    const a=accountSessions.get(from),b=accountSessions.get(to),sa=sessions.get(a),sb=sessions.get(b);
    if(!sa||!sb||from===to||!FORMATS[format]||accounts.safety.incompatible(from,to)||!accounts.social?.sessionLive(from,a)||!accounts.social?.sessionLive(to,b))throw new LobbyError('Your friend is unavailable. Send a new challenge.',409);
    for(const s of [sa,sb]){
      const active=s.gameId&&games.get(s.gameId);
      if(active&&!active.result)throw new LobbyError('A player is already in a game.',409);
    }
    if(pendingResult(from)||pendingResult(to))throw new LobbyError('A previous game is still saving. Try again shortly.',503);
    if(roomsInUse()>=maxRooms)throw new LobbyError('Game lobby is full. Try again shortly.',503);
    return createPairedGame(a,b,format,true);
  }
  function getFriendGame(id){
    sweep();
    const session=sessions.get(accountSessions.get(id)),g=session?.gameId&&games.get(session.gameId);
    return g?.ranked?.friendly&&!g.result?{id:g.id,format:g.format}:null;
  }
  function auth(token){
    if(typeof token!=='string'||!tokenPattern.test(token))throw new LobbyError('Session expired. Start a new game.',401);
    const id=keyOf(token);const s=sessions.get(id);
    if(!s)throw new LobbyError('Session expired. Start a new game.',401);
    s.lastSeen=now(); return {id,s};
  }
  function gameFor(id,s){
    const game=s.gameId?games.get(s.gameId):null;
    if(!game||!color(game,id))throw new LobbyError('No active game.',409);
    return game;
  }
  function commandGame(id,s,body){
    const g=gameFor(id,s);
    // A revision is scoped to a single game, not a session. An old or
    // identifier-less command must never be delivered to a later match.
    if(typeof body?.gameId!=='string')throw new LobbyError('Game ID required. Refresh OrbitChess to continue.',409);
    if(body.gameId!==g.id)throw new LobbyError('The game changed. Refresh the position and retry.',409);
    return g;
  }
  function view(id,s){
    const g=s.gameId?games.get(s.gameId):null, side=g&&color(g,id);
    if(g&&side){settleClock(g,now());persistResult(g);trimFinished();return {state:'game',game:{id:g.id,color:side,fen:g.chess.fen(),turn:g.chess.turn(),revision:g.revision,moves:g.chess.history(),lastMove:g.lastMove,result:g.result,format:g.format,
      ready:g.startedAt!==null||g.ready.has(side),clock:g.clock?{...g.clock,running:g.startedAt!==null&&!g.result}:null,drawOffer:g.drawOffer,premove:g.premoves[side],...(g.ranked?{ranked:true,...(g.ranked.friendly?{friendly:true}:{}),whiteName:g.ranked.white,blackName:g.ranked.black,...(accounts.identity?(()=>{const viewer=s.accountId,w=accounts.identity(g.ranked.whiteId,viewer,g.format),b=accounts.identity(g.ranked.blackId,viewer,g.format);return {whiteCountry:w.country,blackCountry:b.country,whiteAvatar:w.avatar,blackAvatar:b.avatar,whiteTitle:w.title,blackTitle:b.title,whiteElo:w.elo,blackElo:b.elo};})():{}),saved:g.saved,chat:chatView(g,side)}:{} )}};}
    if(queue.has(id))return {state:'waiting',format:queue.get(id).format};
    return {state:'idle'};
  }
  function chatView(g,side){
    if(!g.chat||!accounts?.safety)return undefined;
    const me=side==='w'?g.ranked.whiteId:g.ranked.blackId,opponent=side==='w'?g.ranked.blackId:g.ranked.whiteId;
    try{
      const blocked=accounts.safety.blocked(me,opponent),closed=accounts.safety.incompatible(me,opponent);
      const muted=g.chat.muted.has(side),suspended=accounts.safety.suspended(me),otherSuspended=accounts.safety.suspended(opponent);
      return {version:g.chat.version,messages:g.chat.messages.filter(m=>m.by===side||!muted&&!closed&&!otherSuspended).slice(-20).map(({id,by,text})=>({id,by,text})),
        muted,blocked,reported:accounts.safety.reported(g.id,me),canSend:!g.result&&g.startedAt!==null&&!closed&&!suspended&&!otherSuspended&&g.chat.counts[side]<50,suspended};
    }catch{return {version:g.chat.version,messages:[],muted:false,blocked:false,reported:false,canSend:false,unavailable:true};}
  }
  function chat(token,body){
    sweep();const {id,s}=auth(token),g=gameFor(id,s),side=color(g,id);
    if(!s.accountId||!g.ranked||!g.chat||!accounts?.safety)throw new LobbyError('Chat is for verified ranked players only.',403);
    if(body.gameId!==g.id)throw new LobbyError('The match changed.',409);
    const me=s.accountId,opponent=side==='w'?g.ranked.blackId:g.ranked.whiteId;
    if(body.action==='mute'){
      if(typeof body.muted!=='boolean')throw new LobbyError('Invalid mute setting.');
      if(body.muted)g.chat.muted.add(side);else g.chat.muted.delete(side);
    }else if(body.action==='block'){
      accounts.safety.block(me,opponent);accounts.social?.removeConnections(me,opponent);g.chat.muted.add(side);
    }else if(body.action==='report'){
      const evidence=g.chat.messages.filter(m=>m.by===other(side)).slice(-20).map(({text,id})=>({text,id}));
      accounts.safety.report(g.id,me,opponent,body.reason,evidence);
    }else if(body.action==='send'){
      if(typeof body.messageId!=='string'||!/^[a-zA-Z0-9_-]{16,64}$/.test(body.messageId))throw new LobbyError('Invalid message.');
      if(g.chat.messages.some(m=>m.by===side&&m.id===body.messageId))return view(id,s);
      const text=typeof body.text==='string'?body.text.trim():'';
      if(!text||[...text].length>200||Buffer.byteLength(text)>600||/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(text))throw new LobbyError('Enter 1–200 characters without control characters.');
      if(!chatView(g,side)?.canSend)throw new LobbyError('Chat is unavailable in this match.',409);
      const time=now(),recent=g.chat.sent[side].filter(t=>time-t<10000);
      if(recent.length>=4||recent.length&&time-recent.at(-1)<1000)throw new LobbyError('Slow down before sending another message.',429);
      g.chat.sent[side]=[...recent,time];g.chat.counts[side]++;
      g.chat.messages.push({id:body.messageId,by:side,text});
    }else throw new LobbyError('Invalid chat action.');
    g.chat.version++;return view(id,s);
  }
  function createSession(){
    sweep();
    if(sessions.size>=maxSessions)throw new LobbyError('Online lobby is full. Try again shortly.',503);
    const token=randomBytes(32).toString('base64url'),id=keyOf(token);
    sessions.set(id,{lastSeen:now(),gameId:null,accountId:null});
    return {token};
  }
  function attachAccount(token,accountId){
    sweep();
    if(!accounts||!tokenPattern.test(token)||!accountId)throw new LobbyError('Sign in again.',401);
    const id=keyOf(token),existing=sessions.get(id);
    if(existing){if(existing.accountId!==accountId)throw new LobbyError('Invalid account session.',401);return;}
    const previous=accountSessions.get(accountId),old=previous&&sessions.get(previous);
    if(old){
      // A new valid account login may resume the same game. The old credential
      // has already been revoked by the account store.
      const g=old.gameId&&games.get(old.gameId);
      if(g){if(g.white===previous)g.white=id;if(g.black===previous)g.black=id;}
      const entry=queue.get(previous);if(entry){queue.delete(previous);queue.set(id,entry);}
      sessions.delete(previous);sessions.set(id,old);old.lastSeen=now();
    }else{
      if(sessions.size>=maxSessions)throw new LobbyError('Online lobby is full. Try again shortly.',503);
      sessions.set(id,{lastSeen:now(),gameId:null,accountId});
    }
    accountSessions.set(accountId,id);
  }
  function signOutAccount(token,accountId){
    sweep();
    if(!accountSessions.has(accountId))return;
    attachAccount(token,accountId);
    const id=keyOf(token),s=sessions.get(id),g=s?.gameId&&games.get(s.gameId);
    if(g&&!g.result)throw new LobbyError('Finish or resign your active game before signing out.',409);
    removeSession(id);
  }
  function accountOf(token){return tokenPattern.test(token)?sessions.get(keyOf(token))?.accountId:undefined;}
  function status(token){sweep();const {id,s}=auth(token);pair();return view(id,s);}
  function join(token,body={}){
    sweep();const {id,s}=auth(token);
    const format=body.format??(s.accountId?'rapid':'untimed');if(typeof format!=='string'||!Object.hasOwn(FORMATS,format))throw new LobbyError('Choose a supported time format.');
    if(s.accountId&&format==='untimed')throw new LobbyError('Choose a timed format.');
    if(s.gameId){const g=gameFor(id,s);if(!retainable(g))return view(id,s);s.gameId=null;}
    if(pendingResult(s.accountId))throw new LobbyError('Your previous game is still saving. Try again shortly.',503);
    if(queue.has(id)&&queue.get(id).format!==format)queue.delete(id);
    if(!queue.has(id)){
      if(queue.size>=maxQueue)throw new LobbyError('Online queue is full. Try again shortly.',503);
      queue.set(id,{joinedAt:now(),format});
    }
    pair();return view(id,s);
  }
  function cancel(token){sweep();const {id,s}=auth(token);queue.delete(id);return view(id,s);}
  function ready(token,body){
    sweep();const {id,s}=auth(token);const g=commandGame(id,s,body),side=color(g,id);
    if(g.result||g.startedAt!==null)return view(id,s);
    g.ready.add(side);
    if(g.ready.size===2){g.startedAt=now();g.turnStartedAt=g.startedAt;g.revision++;}
    return view(id,s);
  }
  function move(token,body){
    sweep();const {id,s}=auth(token);const g=commandGame(id,s,body),side=color(g,id);
    if(g.result)throw new LobbyError('This game has ended.',409);
    if(g.startedAt===null)throw new LobbyError('Waiting for both players.',409);
    if(!Number.isInteger(body.revision)||body.revision!==g.revision)throw new LobbyError('Board changed. Refresh the position and retry.',409);
    if(g.chess.turn()!==side)throw new LobbyError('It is not your turn.',409);
    validateSquares(body);
    const legal=validateMove(g,body);
    if(!legal)throw new LobbyError('Illegal move.');
    settleClock(g,now());if(g.result)throw new LobbyError('Your time expired.',409);
    g.premoves[side]=null;
    play(g,side,legal);
    if(!g.result){
      const next=g.chess.turn(),queued=g.premoves[next];
      g.premoves[next]=null;
      if(queued){
        const candidate=validateMove(g,queued);
        // Only run the premove against the actual resulting position. Charge
        // 100ms minimum; never grant an increment on a flag fall.
        if(candidate)playPremove(g,next,candidate);
      }
    }
    return view(id,s);
  }
  function validateSquares(body){
    if(typeof body.from!=='string'||typeof body.to!=='string'||!squarePattern.test(body.from)||!squarePattern.test(body.to)||body.from===body.to||
      (body.promotion!==undefined&&!['q','r','b','n'].includes(body.promotion)))throw new LobbyError('Invalid move.');
  }
  function validateMove(g,body){
    return g.chess.moves({square:body.from,verbose:true}).find(m=>m.to===body.to&&(m.promotion??undefined)===(body.promotion??undefined));
  }
  function play(g,side,legal){
    const played=g.chess.move({from:legal.from,to:legal.to,...(legal.promotion?{promotion:legal.promotion}:{})});
    if(g.clock){g.clock[side]+=g.clock.incrementMs;g.turnStartedAt=now();}
    if(g.drawOffer&&g.drawOffer.by!==side)g.drawOffer=null;
    g.lastMove={from:played.from,to:played.to};g.revision++;durableMove(g);
    if(g.chess.isCheckmate())complete(g,'checkmate',other(g.chess.turn()));
    else if(g.chess.isDraw())complete(g,'draw');
    else if(g.chess.history().length>=400)complete(g,'move-limit');
  }
  function playPremove(g,side,legal){
    settleClock(g,now());
    if(g.clock&&!g.result){
      g.clock[side]=Math.max(0,g.clock[side]-100);
      if(g.clock[side]===0){const winner=other(side);const hasMatingPiece=g.chess.board().flat().some(p=>p?.color===winner&&p.type!=='k');complete(g,'timeout',hasMatingPiece&&!g.chess.isInsufficientMaterial()?winner:null);}
    }
    if(!g.result)play(g,side,legal);
  }
  function premove(token,body){
    sweep();const {id,s}=auth(token);const g=commandGame(id,s,body),side=color(g,id);
    if(g.result||g.startedAt===null)throw new LobbyError('No active game.',409);
    if(body.action==='cancel'){g.premoves[side]=null;return view(id,s);}
    if(body.action!=='queue')throw new LobbyError('Invalid premove action.');
    // Bind the request to a game and actual ply, independent of draw-only
    // revisions. A queue request racing exactly one opponent move may run
    // immediately, but never after multiple moves or in a different game.
    const currentPly=g.chess.history().length,currentTurn=g.chess.turn()===side;
    const modern=Number.isInteger(body.ply)&&body.ply>=0;
    const late=modern&&currentTurn&&body.ply===currentPly-1;
    const queue=modern?!currentTurn&&body.ply===currentPly:!currentTurn&&body.revision===g.revision;
    if(!late&&!queue)throw new LobbyError('The board changed. Play your move normally.',409);
    validateSquares(body);
    const piece=g.chess.get(body.from);
    if(!piece||piece.color!==side)throw new LobbyError('Choose your own piece.');
    const promotes=piece.type==='p'&&body.to[1]===(side==='w'?'8':'1');
    if(promotes!==!!body.promotion)throw new LobbyError('Choose a valid promotion.');
    if(late){
      const candidate=validateMove(g,body);
      if(!candidate)throw new LobbyError('Premove is no longer legal.',409);
      g.premoves[side]=null;playPremove(g,side,candidate);return view(id,s);
    }
    g.premoves[side]={from:body.from,to:body.to,...(body.promotion?{promotion:body.promotion}:{})};
    return view(id,s);
  }
  function draw(token,body){
    sweep();const {id,s}=auth(token);const g=commandGame(id,s,body),side=color(g,id);
    settleClock(g,now());if(g.result||g.startedAt===null)throw new LobbyError('No active game.',409);
    if(body.action==='offer'){
      if(g.drawOffer)throw new LobbyError('A draw offer is already pending.',409);
      if(now()-g.lastOffer[side]<drawCooldownMs)throw new LobbyError('Wait before offering another draw.',429);
      g.lastOffer[side]=now();g.revision++;
      g.drawOffer={by:side,revision:g.revision};
    }else{
      const offer=g.drawOffer;if(!offer||body.offerRevision!==offer.revision)throw new LobbyError('This draw offer is no longer available.',409);
      if(body.action==='accept'&&offer.by!==side){complete(g,'agreement');return view(id,s);}
      if(!((body.action==='decline'&&offer.by!==side)||(body.action==='withdraw'&&offer.by===side)))throw new LobbyError('That draw action is not available.',409);
      g.drawOffer=null;g.revision++;
    }
    return view(id,s);
  }
  function resign(token,body){sweep();const {id,s}=auth(token);const g=commandGame(id,s,body);settleClock(g,now());if(!g.result)complete(g,'resigned',other(color(g,id)));return view(id,s);}
  return {friendGame,getFriendGame,createSession,attachAccount,signOutAccount,accountOf,status,join,cancel,ready,move,premove,draw,resign,chat,sweep,hasSession:token=>tokenPattern.test(token)&&sessions.has(keyOf(token))};
}
module.exports={createLobby,LobbyError,tokenPattern,keyOf,FORMATS};
