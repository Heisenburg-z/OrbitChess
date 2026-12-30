'use strict';
const {randomBytes}=require('node:crypto');
const {LobbyError}=require('./lobby.cjs');
const DAY=86400000, RETENTION=30*DAY;
const reasons=['harassment','hate','sexual-content','spam','other'];
function moderation(db,{now=Date.now}={}){
 db.exec(`
 CREATE TABLE IF NOT EXISTS player_blocks(blocker TEXT NOT NULL REFERENCES accounts(id), blocked TEXT NOT NULL REFERENCES accounts(id), created INTEGER NOT NULL, PRIMARY KEY(blocker,blocked),CHECK(blocker<>blocked));
 CREATE TABLE IF NOT EXISTS chat_reports(id TEXT PRIMARY KEY, game_id TEXT NOT NULL REFERENCES games(id), reporter TEXT NOT NULL REFERENCES accounts(id), accused TEXT NOT NULL REFERENCES accounts(id), reason TEXT NOT NULL, evidence TEXT NOT NULL, created INTEGER NOT NULL, resolved INTEGER, UNIQUE(game_id,reporter));
 CREATE INDEX IF NOT EXISTS chat_reports_created ON chat_reports(created);
 CREATE INDEX IF NOT EXISTS chat_reports_reporter ON chat_reports(reporter,created);
 CREATE TABLE IF NOT EXISTS chat_suspensions(account_id TEXT PRIMARY KEY REFERENCES accounts(id), until INTEGER NOT NULL);
 `);
 const blocked=(a,b)=>!!db.prepare('SELECT 1 FROM player_blocks WHERE blocker=? AND blocked=?').get(a,b);
 const incompatible=(a,b)=>blocked(a,b)||blocked(b,a);
 const blocks=id=>db.prepare('SELECT a.handle FROM player_blocks b JOIN accounts a ON a.id=b.blocked WHERE b.blocker=? ORDER BY b.created DESC,a.handle LIMIT 100').all(id).map(r=>r.handle);
 function block(a,b){
   if(a===b)throw new LobbyError('Invalid opponent.');
   if(blocked(a,b))return;
   if(db.prepare('SELECT COUNT(*) n FROM player_blocks WHERE blocker=?').get(a).n>=100)throw new LobbyError('Block list is full. Manage blocked players in your dashboard.',409);
   db.prepare('INSERT INTO player_blocks VALUES(?,?,?)').run(a,b,now());
 }
 function unblock(id,handle){
   if(typeof handle!=='string'||!/^[a-zA-Z0-9_]{3,24}$/.test(handle))throw new LobbyError('Invalid username.');
   db.prepare('DELETE FROM player_blocks WHERE blocker=? AND blocked=(SELECT id FROM accounts WHERE handle=?)').run(id,handle);
   return {blockedPlayers:blocks(id)};
 }
 const suspended=id=>!!db.prepare('SELECT 1 FROM chat_suspensions WHERE account_id=? AND until>?').get(id,now());
 const reported=(game,id)=>!!db.prepare('SELECT 1 FROM chat_reports WHERE game_id=? AND reporter=?').get(game,id);
 let lastClean=-Infinity;
 function cleanup(force=false){
   const t=now();if(!force&&t-lastClean<60*60*1000)return;
   db.prepare('DELETE FROM chat_reports WHERE created<=?').run(t-RETENTION);
   db.prepare('DELETE FROM chat_suspensions WHERE until<=?').run(t);
   lastClean=t;
 }
 cleanup(true);
 function report(game,reporter,accused,reason,evidence){
   if(!reasons.includes(reason))throw new LobbyError('Choose a report reason.');
   cleanup();
   if(reported(game,reporter))return;
   const row=db.prepare('SELECT white_id,black_id FROM games WHERE id=?').get(game);
   if(!row||!((row.white_id===reporter&&row.black_id===accused)||(row.black_id===reporter&&row.white_id===accused)))throw new LobbyError('No active match.',409);
   if(db.prepare('SELECT COUNT(*) n FROM chat_reports WHERE reporter=? AND created>?').get(reporter,now()-DAY).n>=5)throw new LobbyError('Daily report limit reached. You can still mute or block.',429);
   if(db.prepare('SELECT COUNT(*) n FROM chat_reports').get().n>=5000)throw new LobbyError('Report queue is full. You can still mute or block.',503);
   // Evidence is assembled by the lobby, never supplied by a client.
   db.prepare('INSERT INTO chat_reports(id,game_id,reporter,accused,reason,evidence,created) VALUES(?,?,?,?,?,?,?)').run(randomBytes(18).toString('base64url'),game,reporter,accused,reason,JSON.stringify(evidence.slice(-20)),now());
 }
 return {blocked,incompatible,blocks,block,unblock,suspended,reported,report,cleanup};
}
module.exports={moderation,reasons,RETENTION};
