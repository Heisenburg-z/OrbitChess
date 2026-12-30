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
function createLobby({accounts=null,now=()=>performance.now(), chooseWhite=()=>randomInt(2)===0, maxSessions=128,maxRooms=48, maxQueue=64, queueMs=120_000, queueLeaseMs=10_000, disconnectMs=90_000, sessionMs=30*60_000, retentionMs=5*60_000, gameMs=2*60*60_000, readyMs=20_000, drawCooldownMs=20_000}={}){
  const sessions=new Map(), games=new Map(), queue=new Map(), accountSessions=new Map();
  function snapshot(g){return {id:g.id,whiteId:g.ranked?.whiteId,blackId:g.ranked?.blackId,format:g.format,fen:g.chess.fen(),moves:g.chess.history(),result:g.result};}
  function persistResult(g){
    if(!g.ranked||!g.result||g.saved)return;
    try{accounts.finish(snapshot(g));g.saved=true;}catch{g.saved=false;}
  }
  function durableMove(g){if(g.ranked){try{accounts.checkpoint(snapshot(g));}catch{/* final transaction retries complete history */}}}
  function removeSession(id){const s=sessions.get(id);if(s?.accountId&&accountSessions.get(s.accountId)===id)accountSessions.delete(s.accountId);queue.delete(id);sessions.delete(id);}
  const color=(game,id)=>game.white===id?'w':game.black===id?'b':null;
  const complete=(game,reason,winner=null)=>{
    if(game.result)return;
    game.result={reason,winner}; game.finishedAt=now();game.drawOffer=null;game.premoves={w:null,b:null};game.revision++;persistResult(game);
  };
  function settleClock(g,time){
    if(!g.clock||g.result||g.startedAt===null)return;
    const turn=g.chess.turn();g.clock[turn]=Math.max(0,g.clock[turn]-Math.max(0,time-g.turnStartedAt));g.turnStartedAt=time;
    if(g.clock[turn]===0){const winner=other(turn);const hasMatingPiece=g.chess.board().flat().some(p=>p?.color===winner&&p.type!=='k');complete(g,'timeout',hasMatingPiece&&!g.chess.isInsufficientMaterial()?winner:null);}
  }
  function sweep(){
    const time=now();
    for(const [id,entry] of queue){
      const s=sessions.get(id);
      if(!s||time-entry.joinedAt>=queueMs||time-s.lastSeen>=queueLeaseMs){queue.delete(id);}
    }
    for(const [id,g] of games){
      if(!g.result){
        settleClock(g,time);
        const w=sessions.get(g.white), b=sessions.get(g.black);
        const wGone=!w||time-w.lastSeen>=disconnectMs;
        const bGone=!b||time-b.lastSeen>=disconnectMs;
        if(g.startedAt===null){if(time-g.pairedAt>=readyMs)complete(g,'not-ready');}
        else if(wGone||bGone)complete(g,'disconnected',wGone&&bGone?null:wGone?'b':'w');
        else if(time-g.startedAt>=gameMs)complete(g,'time-limit');
      }
      if(g.result)persistResult(g);
      if(g.result&&time-g.finishedAt>=retentionMs){
        for(const p of [g.white,g.black]){const s=sessions.get(p);if(s?.gameId===id)s.gameId=null;}
        games.delete(id);
      }
    }
    for(const [id,s] of sessions){
      if(time-s.lastSeen>=sessionMs&&!s.gameId)removeSession(id);
    }
  }
  function pair(){
    for(const format of Object.keys(FORMATS)){
      for(const registered of [false,true]){
        if(registered&&!accounts)continue;
        const candidates=[...queue].filter(([id,entry])=>entry.format===format&&!!sessions.get(id)?.accountId===registered).map(([id])=>id);
        while(candidates.length>=2&&games.size<maxRooms){
          const a=candidates.shift(),b=candidates.shift(),sa=sessions.get(a),sb=sessions.get(b);
          if(!sa||!sb||sa.gameId||sb.gameId){queue.delete(a);queue.delete(b);continue;}
          if(registered&&sa.accountId===sb.accountId){queue.delete(b);continue;}
          const id=randomBytes(18).toString('base64url'),[white,black]=chooseWhite()?[a,b]:[b,a];
          const time=now(),control=FORMATS[format],chess=new Chess();
          const wa=sessions.get(white),ba=sessions.get(black);
          let ranked=null;
          if(registered){
            if(!control){queue.delete(a);queue.delete(b);continue;}
            try{
              ranked={whiteId:wa.accountId,blackId:ba.accountId,white:accounts.getUser(wa.accountId).handle,black:accounts.getUser(ba.accountId).handle};
              accounts.begin({id,whiteId:ranked.whiteId,blackId:ranked.blackId,format,fen:chess.fen()});
            }catch{break; /* storage unavailable: retain queue, never silently rate a guest game */}
          }
          queue.delete(a);queue.delete(b);
          games.set(id,{id,white,black,format,chess,revision:0,pairedAt:time,ranked,saved:false,
            startedAt:control?null:time,turnStartedAt:time,ready:new Set(),clock:control?{w:control.baseMs,b:control.baseMs,incrementMs:control.incrementMs}:null,
            result:null,finishedAt:null,lastMove:null,drawOffer:null,premoves:{w:null,b:null},lastOffer:{w:-Infinity,b:-Infinity}});
          sa.gameId=id;sb.gameId=id;
        }
      }
    }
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
  function view(id,s){
    const g=s.gameId?games.get(s.gameId):null, side=g&&color(g,id);
    if(g&&side){settleClock(g,now());persistResult(g);return {state:'game',game:{id:g.id,color:side,fen:g.chess.fen(),turn:g.chess.turn(),revision:g.revision,moves:g.chess.history(),lastMove:g.lastMove,result:g.result,format:g.format,
      ready:g.startedAt!==null||g.ready.has(side),clock:g.clock?{...g.clock,running:g.startedAt!==null&&!g.result}:null,drawOffer:g.drawOffer,premove:g.premoves[side],...(g.ranked?{ranked:true,whiteName:g.ranked.white,blackName:g.ranked.black,saved:g.saved}:{} )}};}
    if(queue.has(id))return {state:'waiting',format:queue.get(id).format};
    return {state:'idle'};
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
    if(s.gameId){const g=gameFor(id,s);if(!g.result)return view(id,s);s.gameId=null;}
    if(queue.has(id)&&queue.get(id).format!==format)queue.delete(id);
    if(!queue.has(id)){
      if(queue.size>=maxQueue)throw new LobbyError('Online queue is full. Try again shortly.',503);
      queue.set(id,{joinedAt:now(),format});
    }
    pair();return view(id,s);
  }
  function cancel(token){sweep();const {id,s}=auth(token);queue.delete(id);return view(id,s);}
  function ready(token){
    sweep();const {id,s}=auth(token);const g=gameFor(id,s),side=color(g,id);
    if(g.result||g.startedAt!==null)return view(id,s);
    g.ready.add(side);
    if(g.ready.size===2){g.startedAt=now();g.turnStartedAt=g.startedAt;g.revision++;}
    return view(id,s);
  }
  function move(token,body){
    sweep();const {id,s}=auth(token);const g=gameFor(id,s),side=color(g,id);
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
    sweep();const {id,s}=auth(token);const g=gameFor(id,s),side=color(g,id);
    if(g.result||g.startedAt===null)throw new LobbyError('No active game.',409);
    if(body.gameId!==undefined&&body.gameId!==g.id)throw new LobbyError('The game changed. Retry on the current board.',409);
    if(body.action==='cancel'){g.premoves[side]=null;return view(id,s);}
    if(body.action!=='queue')throw new LobbyError('Invalid premove action.');
    // Bind the request to a game and actual ply, independent of draw-only
    // revisions. A queue request racing exactly one opponent move may run
    // immediately, but never after multiple moves or in a different game.
    const currentPly=g.chess.history().length,currentTurn=g.chess.turn()===side;
    const modern=body.gameId===g.id&&Number.isInteger(body.ply)&&body.ply>=0;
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
    sweep();const {id,s}=auth(token);const g=gameFor(id,s),side=color(g,id);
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
  function resign(token){sweep();const {id,s}=auth(token);const g=gameFor(id,s);settleClock(g,now());if(!g.result)complete(g,'resigned',other(color(g,id)));return view(id,s);}
  return {createSession,attachAccount,signOutAccount,accountOf,status,join,cancel,ready,move,premove,draw,resign,sweep,hasSession:token=>tokenPattern.test(token)&&sessions.has(keyOf(token))};
}
module.exports={createLobby,LobbyError,tokenPattern,keyOf,FORMATS};
