'use strict';
const {DatabaseSync}=require('node:sqlite');
const {randomBytes,scrypt,timingSafeEqual,createHash}=require('node:crypto');
const {promisify}=require('node:util');
const {LobbyError}=require('./lobby.cjs');
const derive=promisify(scrypt);
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const handlePattern=/^[a-zA-Z0-9_]{3,24}$/;
const digest=token=>createHash('sha256').update(token).digest('hex');
const randomId=()=>randomBytes(18).toString('base64url');
const groupOf=format=>format==='blitz3'||format==='blitz'?'blitz':format;
const groups=['bullet','blitz','rapid','classical'];
const dummySalt=Buffer.alloc(16,42);
const DAY=24*60*60*1000;
/** Server-derived zero-sum provisional Elo; only rated completed registered games. */
function elo(white,black,result){const score=result==='w'?1:result==='b'?0:.5;const expected=1/(1+10**((black-white)/400));const delta=Math.round(32*(score-expected));return {white:white+delta,black:black-delta};}
function openAccounts(filename,{now=Date.now,maxAccounts=5000}={}){
 const db=new DatabaseSync(filename);
 db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE COLLATE NOCASE, salt BLOB NOT NULL, password BLOB NOT NULL, created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS tokens(token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS tokens_account ON tokens(account_id);
 CREATE TABLE IF NOT EXISTS ratings(account_id TEXT NOT NULL REFERENCES accounts(id), category TEXT NOT NULL, elo INTEGER NOT NULL DEFAULT 1200, played INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, losses INTEGER NOT NULL DEFAULT 0, draws INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(account_id,category));
 CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY, white_id TEXT NOT NULL REFERENCES accounts(id), black_id TEXT NOT NULL REFERENCES accounts(id), format TEXT NOT NULL, status TEXT NOT NULL, started INTEGER NOT NULL, ended INTEGER, moves TEXT NOT NULL DEFAULT '[]', fen TEXT NOT NULL, winner TEXT, reason TEXT, white_before INTEGER, white_after INTEGER, black_before INTEGER, black_after INTEGER, CHECK(white_id<>black_id));
 CREATE INDEX IF NOT EXISTS games_white ON games(white_id,ended DESC);
 CREATE INDEX IF NOT EXISTS games_black ON games(black_id,ended DESC);
 `);
 // A process restart voids unfinished rated games. Never manufacture rating
 // changes from partial state. Their last durable move can still be reviewed.
 db.prepare("UPDATE games SET status='aborted',ended=?,reason='server-restart' WHERE status='active'").run(now());
 let hashesInFlight=0;
 async function hash(password,salt){
   // Bound expensive credential work even across different IPs. Use async
   // scrypt (32 MiB max) and at most two concurrent derivations on the home host.
   if(hashesInFlight>=2)throw new LobbyError('Authentication is busy. Try again shortly.',503);
   hashesInFlight++;
   try{return await derive(password,salt,64,{N:16384,r:8,p:1,maxmem:32*1024*1024});}
   finally{hashesInFlight--;}
 }
 function validCredentials(body,registration){
   const handle=typeof body.handle==='string'?body.handle.trim():'',password=body.password;
   if(!handlePattern.test(handle)||typeof password!=='string'||Buffer.byteLength(password,'utf8')>256||password.length<(registration?12:1))
     throw new LobbyError(registration?'Choose a 3–24 character username (letters, digits, underscore) and a password of at least 12 characters.':'Invalid username or password.',registration?400:401);
   return {handle,password};
 }
 function issue(accountId){
   const time=now();db.prepare('DELETE FROM tokens WHERE expires<=?').run(time);
   // One valid browser login per account; a new login revokes the old token.
   db.prepare('DELETE FROM tokens WHERE account_id=?').run(accountId);
   const token=randomBytes(32).toString('base64url');db.prepare('INSERT INTO tokens VALUES(?,?,?)').run(digest(token),accountId,time+7*DAY);
   return {token};
 }
 function transaction(fn){db.exec('BEGIN IMMEDIATE');try{const value=fn();db.exec('COMMIT');return value;}catch(e){db.exec('ROLLBACK');throw e;}}
 async function register(body){
   const {handle,password}=validCredentials(body,true);
   const salt=randomBytes(16),proof=await hash(password,salt);
   return transaction(()=>{
     if(db.prepare('SELECT COUNT(*) AS n FROM accounts').get().n>=maxAccounts)throw new LobbyError('Account beta is full.',503);
     if(db.prepare('SELECT id FROM accounts WHERE handle=?').get(handle))throw new LobbyError('That username is unavailable.',409);
     const id=randomId();db.prepare('INSERT INTO accounts VALUES(?,?,?,?,?)').run(id,handle,salt,proof,now());
     const ins=db.prepare('INSERT INTO ratings(account_id,category) VALUES(?,?)');for(const g of groups)ins.run(id,g);
     return {...issue(id),profile:profile(id)};
   });
 }
 async function login(body){
   const {handle,password}=validCredentials(body,false),row=db.prepare('SELECT id,salt,password FROM accounts WHERE handle=?').get(handle);
   const proof=await hash(password,row?Buffer.from(row.salt):dummySalt);
   if(!row||!timingSafeEqual(Buffer.from(row.password),proof))throw new LobbyError('Invalid username or password.',401);
   return transaction(()=>({...issue(row.id),profile:profile(row.id)}));
 }
 function authenticate(token){
   if(typeof token!=='string'||!tokenPattern.test(token))return null;
   const row=db.prepare('SELECT account_id FROM tokens WHERE token_hash=? AND expires>?').get(digest(token),now());
   return row?.account_id??null;
 }
 function logout(token){if(tokenPattern.test(token))db.prepare('DELETE FROM tokens WHERE token_hash=?').run(digest(token));}
 function getUser(id){return db.prepare('SELECT id,handle,created FROM accounts WHERE id=?').get(id);}
 function profile(id){
   const account=getUser(id);if(!account)throw new LobbyError('Sign in again.',401);
   const rows=db.prepare('SELECT category,elo,played,wins,losses,draws FROM ratings WHERE account_id=?').all(id);
   const ratings=groups.map(g=>rows.find(r=>r.category===g)).filter(Boolean);
   return {handle:account.handle,joinedAt:account.created,ratings};
 }
 function begin(game){
   const {id,whiteId,blackId,format,fen}=game;
   if(!groups.includes(groupOf(format))||whiteId===blackId)throw new Error('Invalid rated match.');
   db.prepare("INSERT INTO games(id,white_id,black_id,format,status,started,fen) VALUES(?,?,?,?,'active',?,?)").run(id,whiteId,blackId,format,now(),fen);
 }
 function checkpoint(game){db.prepare("UPDATE games SET moves=?,fen=? WHERE id=? AND status='active'").run(JSON.stringify(game.moves),game.fen,game.id);}
 function finish(game){
   return transaction(()=>{
     const row=db.prepare('SELECT * FROM games WHERE id=?').get(game.id);
     if(!row||row.status!=='active')return;
     const {winner,reason}=game.result;
     const counted=game.moves.length>=2&&!['not-ready','time-limit','move-limit'].includes(reason)&&!(reason==='disconnected'&&winner===null);
     let w0=null,w1=null,b0=null,b1=null;
     if(counted){
       const category=groupOf(row.format),get=db.prepare('SELECT elo FROM ratings WHERE account_id=? AND category=?');
       w0=get.get(row.white_id,category).elo;b0=get.get(row.black_id,category).elo;
       const changed=elo(w0,b0,winner);w1=changed.white;b1=changed.black;
       const update=db.prepare('UPDATE ratings SET elo=?,played=played+1,wins=wins+?,losses=losses+?,draws=draws+? WHERE account_id=? AND category=?');
       update.run(w1,Number(winner==='w'),Number(winner==='b'),Number(winner===null),row.white_id,category);
       update.run(b1,Number(winner==='b'),Number(winner==='w'),Number(winner===null),row.black_id,category);
     }
     db.prepare("UPDATE games SET status=?,ended=?,moves=?,fen=?,winner=?,reason=?,white_before=?,white_after=?,black_before=?,black_after=? WHERE id=? AND status='active'").run(counted?'rated':'unrated',now(),JSON.stringify(game.moves),game.fen,winner,reason,w0,w1,b0,b1,game.id);
   });
 }
 function viewRow(row,id){
   const white=row.white_id===id,before=white?row.white_before:row.black_before,after=white?row.white_after:row.black_after;
   return {id:row.id,format:row.format,status:row.status,startedAt:row.started,endedAt:row.ended,opponent:white?row.black_handle:row.white_handle,color:white?'w':'b',winner:row.winner,reason:row.reason,plies:JSON.parse(row.moves).length,ratingBefore:before,ratingAfter:after,ratingChange:before===null?null:after-before};
 }
 const select='SELECT g.*,w.handle AS white_handle,b.handle AS black_handle FROM games g JOIN accounts w ON w.id=g.white_id JOIN accounts b ON b.id=g.black_id';
 function history(id,offset=0){if(!Number.isInteger(offset)||offset<0||offset>10000)throw new LobbyError('Invalid page.');
   const rows=db.prepare(select+" WHERE (white_id=? OR black_id=?) AND status<>'active' ORDER BY ended DESC,id DESC LIMIT 21 OFFSET ?").all(id,id,offset);
   return {games:rows.slice(0,20).map(r=>viewRow(r,id)),nextOffset:rows.length>20?offset+20:null};
 }
 function game(id,gameId){if(typeof gameId!=='string'||!/^[A-Za-z0-9_-]{24}$/.test(gameId))throw new LobbyError('Game not found.',404);
   const row=db.prepare(select+" WHERE g.id=? AND (white_id=? OR black_id=?) AND g.status<>'active'").get(gameId,id,id);
   if(!row)throw new LobbyError('Game not found.',404);
   return {...viewRow(row,id),moves:JSON.parse(row.moves),fen:row.fen,white:row.white_handle,black:row.black_handle};
 }
 return {register,login,authenticate,logout,getUser,profile,begin,checkpoint,finish,history,game,close:()=>db.close()};
}
module.exports={openAccounts,elo,groupOf};
