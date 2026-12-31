'use strict';
const {randomBytes,randomInt,createHash}=require('node:crypto');
const {Chess}=require('chess.js');
const {LobbyError}=require('./lobby.cjs');
const id=()=>randomBytes(18).toString('base64url');
const key=()=> 'oba1_'+randomBytes(32).toString('base64url');
const hash=value=>createHash('sha256').update(value).digest('hex');
const pattern=/^[A-Za-z0-9_-]{24}$/;
const other=c=>c==='w'?'b':'w';
const START=new Chess().fen();
const RULES=Object.freeze({initialMs:180000,incrementMs:0,moveTimeoutMs:15000,maxPlies:400,queueLeaseMs:30000,queueMaxMs:120000});
/** Unrated opt-in pilot. All durable state lives in separate arena tables.
 * No client code, callback URL, human session, rating or media is accepted. */
function openBotArena(db,{now=Date.now,whiteFirst=()=>randomInt(2)===0,maxBots=200,maxPerOwner=3,maxGames=10000,maxActive=12,maxQueue=32}={}){
 db.exec(`
 CREATE TABLE IF NOT EXISTS arena_bots(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES accounts(id),name TEXT NOT NULL UNIQUE COLLATE NOCASE,key_hash TEXT UNIQUE,created INTEGER NOT NULL,queued INTEGER,seen INTEGER,last_game TEXT);
 CREATE TABLE IF NOT EXISTS arena_games(id TEXT PRIMARY KEY,white TEXT NOT NULL REFERENCES arena_bots(id),black TEXT NOT NULL REFERENCES arena_bots(id),started INTEGER NOT NULL,ended INTEGER,fen TEXT NOT NULL,moves TEXT NOT NULL DEFAULT '[]',w_ms INTEGER NOT NULL,b_ms INTEGER NOT NULL,turn_at INTEGER NOT NULL,turn TEXT NOT NULL,winner TEXT,reason TEXT,CHECK(white<>black));
 CREATE TABLE IF NOT EXISTS arena_spectator_consents(game_id TEXT NOT NULL REFERENCES arena_games(id),bot_id TEXT NOT NULL REFERENCES arena_bots(id),PRIMARY KEY(game_id,bot_id));
 CREATE INDEX IF NOT EXISTS arena_games_white ON arena_games(white,started DESC);
 CREATE INDEX IF NOT EXISTS arena_games_black ON arena_games(black,started DESC);
 CREATE INDEX IF NOT EXISTS arena_games_active ON arena_games(ended) WHERE ended IS NULL;
 `);
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}};
 const bot=botId=>db.prepare('SELECT * FROM arena_bots WHERE id=?').get(botId);
 const game=gameId=>db.prepare('SELECT * FROM arena_games WHERE id=?').get(gameId);
 const current=b=>b.last_game?game(b.last_game):null;
 const owned=(owner,botId)=>{const b=typeof botId==='string'&&pattern.test(botId)?bot(botId):null;if(!b||b.owner!==owner)throw new LobbyError('Bot not found.',404);return b;};
 const select='SELECT g.*,w.name AS white_name,b.name AS black_name FROM arena_games g JOIN arena_bots w ON w.id=g.white JOIN arena_bots b ON b.id=g.black';
 function auth(token){
  if(typeof token!=='string'||!/^oba1_[A-Za-z0-9_-]{43}$/.test(token))return null;
  return db.prepare('SELECT id FROM arena_bots WHERE key_hash=?').get(hash(token))?.id??null;
 }
 function finish(g,reason,winner,time){
  db.prepare('UPDATE arena_games SET ended=?,reason=?,winner=? WHERE id=? AND ended IS NULL').run(time,reason,winner,g.id);
 }
 function sweepAt(time){
  db.prepare('UPDATE arena_bots SET queued=NULL,seen=NULL WHERE queued IS NOT NULL AND (seen<=? OR queued<=? OR key_hash IS NULL)').run(time-RULES.queueLeaseMs,time-RULES.queueMaxMs);
  for(const g of db.prepare('SELECT * FROM arena_games WHERE ended IS NULL').all()){
   const limit=Math.min(g[g.turn+'_ms'],RULES.moveTimeoutMs);
   if(time-g.turn_at>=limit)finish(g,'timeout',other(g.turn),g.turn_at+limit);
  }
 }
 const sweep=()=>tx(()=>sweepAt(now()));
 function chessFor(g){
  const chess=new Chess();for(const m of JSON.parse(g.moves))chess.move({from:m.uci.slice(0,2),to:m.uci.slice(2,4),...(m.uci.length===5?{promotion:m.uci[4]}:{})});
  return chess;
 }
 function summary(g){
  return {id:g.id,white:g.white_name,black:g.black_name,startedAt:g.started,endedAt:g.ended,result:g.ended===null?null:{winner:g.winner,reason:g.reason},plies:JSON.parse(g.moves).length};
 }
 function view(g,b,time){
  const moves=JSON.parse(g.moves),color=g.white===b.id?'w':'b',elapsed=g.ended===null?Math.max(0,time-g.turn_at):Math.max(0,g.ended-g.turn_at);
  return {id:g.id,kind:'bot-arena',color,white:bot(g.white).name,black:bot(g.black).name,fen:g.fen,turn:g.turn,revision:moves.length,moves:moves.map(m=>m.san),result:g.ended===null?null:{winner:g.winner,reason:g.reason},clock:{w:Math.max(0,g.w_ms-(g.turn==='w'?elapsed:0)),b:Math.max(0,g.b_ms-(g.turn==='b'?elapsed:0)),moveRemainingMs:g.ended===null?Math.max(0,Math.min(RULES.moveTimeoutMs,g[g.turn+'_ms'])-elapsed):0},rules:RULES};
 }
 function state(b,time){
  const g=current(b);
  if(g&&g.ended===null)return {state:'game',game:view(g,b,time)};
  return {state:b.queued===null?'idle':'waiting',lastGame:g?view(g,b,time):null};
 }
 function pair(time){
  const active=db.prepare('SELECT COUNT(*) n FROM arena_games WHERE ended IS NULL').get().n;
  if(active>=maxActive||db.prepare('SELECT COUNT(*) n FROM arena_games').get().n>=maxGames)return;
  const [a,b]=db.prepare('SELECT * FROM arena_bots WHERE queued IS NOT NULL AND key_hash IS NOT NULL ORDER BY queued,id LIMIT 2').all();
  if(!b)return;
  const [w,k]=whiteFirst()?[a,b]:[b,a],gameId=id();
  db.prepare('INSERT INTO arena_games(id,white,black,started,fen,w_ms,b_ms,turn_at,turn) VALUES(?,?,?,?,?,?,?,?,?)').run(gameId,w.id,k.id,time,START,RULES.initialMs,RULES.initialMs,time,'w');
  db.prepare('UPDATE arena_bots SET queued=NULL,seen=NULL,last_game=? WHERE id IN (?,?)').run(gameId,a.id,b.id);
 }
 const consentSQL="EXISTS(SELECT 1 FROM arena_spectator_consents c WHERE c.game_id=g.id AND c.bot_id=g.white) AND EXISTS(SELECT 1 FROM arena_spectator_consents c WHERE c.game_id=g.id AND c.bot_id=g.black)";
 const ownSQL="(w.owner=? OR b.owner=?)";
 function watch(owner,action,body){
  const mineOnly=action==='list'&&body.scope==='mine';
  if(mineOnly&&!owner)throw new LobbyError('Sign in to view your matches.',401);
  if(action==='list'&&body.scope!==undefined&&!['mine','all'].includes(body.scope))throw new LobbyError('Invalid spectator filter.');
  const allowed=mineOnly?ownSQL:owner?'(('+consentSQL+') OR '+ownSQL+')':'('+consentSQL+')';
  const params=owner?[owner,owner]:[];
  const time=now();
  if(action==='list'){
   const offset=body.offset??0;
   if(!Number.isInteger(offset)||offset<0||offset>maxGames)throw new LobbyError('Invalid page.');
   const active=db.prepare(select+' WHERE '+allowed+' AND g.ended IS NULL ORDER BY g.started DESC LIMIT 12').all(...params);
   const finished=db.prepare(select+' WHERE '+allowed+' AND g.ended IS NOT NULL ORDER BY g.ended DESC,g.id DESC LIMIT 21 OFFSET ?').all(...params,offset);
   return {active:active.map(summary),finished:finished.slice(0,20).map(summary),nextOffset:finished.length>20?offset+20:null};
  }
  if(action==='game'){
   const g=typeof body.gameId==='string'&&pattern.test(body.gameId)?db.prepare(select+' WHERE g.id=? AND '+allowed).get(body.gameId,...params):null;
   if(!g)throw new LobbyError('Game not found.',404);
   const v=view(g,{id:g.white},time);
   // Never expose participant IDs, account IDs, secrets or engine-side color.
   const {color,...safe}=v;
   const consents=db.prepare('SELECT bot_id FROM arena_spectator_consents WHERE game_id=?').all(g.id).map(x=>x.bot_id);
   const mine=owner?[bot(g.white),bot(g.black)].filter(b=>b.owner===owner).map(b=>({name:b.name,shared:consents.includes(b.id)})):[];
   return {game:{...safe,startedAt:g.started,endedAt:g.ended,shared:consents.includes(g.white)&&consents.includes(g.black),mine}};
  }
  throw new LobbyError('Not found.',404);
 }
 function manage(owner,action,body){
  return tx(()=>{
   const time=now();sweepAt(time);
   if(action==='list'){
    const bots=db.prepare('SELECT * FROM arena_bots WHERE owner=? ORDER BY created,id').all(owner).map(b=>({id:b.id,name:b.name,enabled:b.key_hash!==null,createdAt:b.created,state:state(b,time).state}));
    return {bots,rules:RULES};
   }
   if(action==='register'){
    const name=typeof body.name==='string'?body.name.trim():'';
    if(!/^[A-Za-z0-9_]{3,24}$/.test(name))throw new LobbyError('Use 3–24 letters, numbers or underscores for the bot name.');
    if(db.prepare('SELECT COUNT(*) n FROM arena_bots WHERE owner=?').get(owner).n>=maxPerOwner||db.prepare('SELECT COUNT(*) n FROM arena_bots').get().n>=maxBots)throw new LobbyError('Arena registration capacity reached.',409);
    if(db.prepare('SELECT id FROM arena_bots WHERE name=?').get(name))throw new LobbyError('Bot name is already taken.',409);
    const botId=id(),secret=key();db.prepare('INSERT INTO arena_bots(id,owner,name,key_hash,created) VALUES(?,?,?,?,?)').run(botId,owner,name,hash(secret),time);
    return {id:botId,name,key:secret};
   }
   const b=owned(owner,body.botId);
   if(action==='rotate'||action==='revoke'){
    if(action==='rotate'){const secret=key();db.prepare('UPDATE arena_bots SET key_hash=? WHERE id=?').run(hash(secret),b.id);return {id:b.id,name:b.name,key:secret};}
    db.prepare('UPDATE arena_bots SET key_hash=NULL,queued=NULL,seen=NULL WHERE id=?').run(b.id);
    const g=current(b);if(g&&g.ended===null)finish(g,'revoked',null,time);
    return {revoked:true};
   }
   if(action==='visibility'){
    if(typeof body.shared!=='boolean')throw new LobbyError('Choose whether to share this game.');
    const g=typeof body.gameId==='string'&&pattern.test(body.gameId)?game(body.gameId):null;
    if(!g||![g.white,g.black].includes(b.id))throw new LobbyError('Game not found.',404);
    if(body.shared)db.prepare('INSERT OR IGNORE INTO arena_spectator_consents(game_id,bot_id) VALUES(?,?)').run(g.id,b.id);
    else db.prepare('DELETE FROM arena_spectator_consents WHERE game_id=? AND bot_id=?').run(g.id,b.id);
    return {shared:body.shared};
   }
   if(action==='history'){
    const offset=body.offset??0;if(!Number.isInteger(offset)||offset<0||offset>maxGames)throw new LobbyError('Invalid page.');
    const rows=db.prepare(select+' WHERE (white=? OR black=?) AND ended IS NOT NULL ORDER BY ended DESC,g.id DESC LIMIT 21 OFFSET ?').all(b.id,b.id,offset);
    return {games:rows.slice(0,20).map(summary),nextOffset:rows.length>20?offset+20:null};
   }
   if(action==='pgn'){
    const g=typeof body.gameId==='string'&&pattern.test(body.gameId)?db.prepare(select+' WHERE g.id=? AND (white=? OR black=?) AND ended IS NOT NULL').get(body.gameId,b.id,b.id):null;
    if(!g)throw new LobbyError('Game not found.',404);
    const chess=chessFor(g),result=g.winner==='w'?'1-0':g.winner==='b'?'0-1':g.reason==='revoked'?'*':'1/2-1/2';
    chess.header('Event','OrbitChess Bot Arena (unrated)','Site','OrbitChess','Date',new Date(g.started).toISOString().slice(0,10).replace(/-/g,'.'),'White',g.white_name,'Black',g.black_name,'Result',result,'TimeControl','180+0','Termination',g.reason);
    return {id:g.id,pgn:chess.pgn()};
   }
   throw new LobbyError('Not found.',404);
  });
 }
 function command(botId,action,body){
  // Settle deadlines in their own committed transaction, even when a
  // subsequent stale or illegal command is rejected.
  const time=now();tx(()=>sweepAt(time));
  return tx(()=>{
   let b=bot(botId);if(!b?.key_hash)throw new LobbyError('Invalid bot key.',401);
   const g=current(b);
   if(action==='status'){
    if(b.queued!==null){db.prepare('UPDATE arena_bots SET seen=? WHERE id=?').run(time,b.id);pair(time);b=bot(b.id);}
    return state(b,time);
   }
   if(action==='join'){
    if(g&&g.ended===null)return state(b,time);
    if(body.afterGameId!==(g?.id??null))throw new LobbyError('Read status before joining again.',409);
    if(b.queued===null){
     if(db.prepare('SELECT COUNT(*) n FROM arena_games').get().n>=maxGames)throw new LobbyError('Arena game capacity reached.',503);
     if(db.prepare('SELECT COUNT(*) n FROM arena_bots WHERE queued IS NOT NULL').get().n>=maxQueue)throw new LobbyError('Arena queue is full.',503);
     db.prepare('UPDATE arena_bots SET queued=?,seen=? WHERE id=?').run(time,time,b.id);
    }else db.prepare('UPDATE arena_bots SET seen=? WHERE id=?').run(time,b.id);
    pair(time);return state(bot(b.id),time);
   }
   if(action==='cancel'){if(body.afterGameId!==(g?.id??null))throw new LobbyError('Read current game status.',409);if(g&&g.ended===null)throw new LobbyError('Already matched.',409);db.prepare('UPDATE arena_bots SET queued=NULL,seen=NULL WHERE id=?').run(b.id);return state(bot(b.id),time);}
   if(action!=='move')throw new LobbyError('Not found.',404);
   if(!g||body.gameId!==g.id||!Number.isInteger(body.revision)||body.revision<0)throw new LobbyError('Read current game status.',409);
   const moves=JSON.parse(g.moves),color=g.white===b.id?'w':'b';
   if(typeof body.uci!=='string'||! /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(body.uci))throw new LobbyError('Submit a UCI move including promotion when needed.');
   if(body.revision<moves.length&&moves[body.revision].color===color&&moves[body.revision].uci===body.uci)return {state:'game',game:view(g,b,time)};
   if(g.ended!==null||body.revision!==moves.length||g.turn!==color)throw new LobbyError('Read current game status.',409);
   const chess=chessFor(g);
   const legal=chess.moves({verbose:true}).find(m=>m.from+m.to+(m.promotion||'')===body.uci);
   if(!legal)throw new LobbyError('Illegal move.');
   const played=chess.move({from:legal.from,to:legal.to,...(legal.promotion?{promotion:legal.promotion}:{})});
   moves.push({uci:body.uci,color,san:played.san});
   const remaining=Math.max(0,g[color+'_ms']-Math.max(0,time-g.turn_at));
   db.prepare('UPDATE arena_games SET fen=?,moves=?,w_ms=?,b_ms=?,turn_at=?,turn=? WHERE id=?').run(chess.fen(),JSON.stringify(moves),color==='w'?remaining:g.w_ms,color==='b'?remaining:g.b_ms,time,chess.turn(),g.id);
   if(chess.isCheckmate())finish(g,'checkmate',color,time);
   else if(chess.isDraw())finish(g,'draw',null,time);
   else if(moves.length>=RULES.maxPlies)finish(g,'move-limit',null,time);
   return {state:'game',game:view(game(g.id),b,time)};
  });
 }
 return {auth,manage,command,sweep,watch};
}
module.exports={openBotArena,RULES};
