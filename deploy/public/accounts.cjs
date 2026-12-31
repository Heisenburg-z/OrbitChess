'use strict';
const {DatabaseSync}=require('node:sqlite');
const {randomBytes,randomInt,scrypt,timingSafeEqual,createHash,createHmac}=require('node:crypto');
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
const MINUTE=60_000;
function normalizeEmail(email){if(typeof email!=='string')throw new LobbyError('Enter a valid email address.');const value=email.trim().toLowerCase();if(value.length>254||!/^[-a-z0-9.!#$%&'*+/=?^_`{|}~]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,24}$/i.test(value)||value.includes('..')||value.split('@')[0].length>64||value.split('@')[0].startsWith('.')||value.split('@')[0].endsWith('.'))throw new LobbyError('Enter a valid email address.');return value;}
function maskedEmail(email){if(!email)return null;const [local,domain]=email.split('@');return local.slice(0,1)+'***@'+domain;}
/** Server-derived zero-sum provisional Elo; only rated completed registered games. */
function elo(white,black,result){const score=result==='w'?1:result==='b'?0:.5;const expected=1/(1+10**((black-white)/400));const delta=Math.round(32*(score-expected));return {white:white+delta,black:black-delta};}
function openAccounts(filename,{now=Date.now,maxAccounts=5000,sendVerificationMail=null,sendResetMail=null,google=null,verificationKey=randomBytes(32),botArenaEnabled=false,titleModeratorIds=[],sendTitleNotification=null}={}){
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
 // Add verification fields without dropping existing accounts, ratings or games.
 const columns=table=>db.prepare('PRAGMA table_info('+table+')').all().map(c=>c.name);
 if(!columns('accounts').includes('avatar'))db.exec('ALTER TABLE accounts ADD COLUMN avatar TEXT');
 if(!columns('accounts').includes('country'))db.exec('ALTER TABLE accounts ADD COLUMN country TEXT');
 if(!columns('accounts').includes('email'))db.exec('ALTER TABLE accounts ADD COLUMN email TEXT');
 if(!columns('accounts').includes('verified_at'))db.exec('ALTER TABLE accounts ADD COLUMN verified_at INTEGER');
 if(!columns('games').includes('friendly'))db.exec("ALTER TABLE games ADD COLUMN friendly INTEGER NOT NULL DEFAULT 0");
 if(!columns('tokens').includes('scope'))db.exec("ALTER TABLE tokens ADD COLUMN scope TEXT NOT NULL DEFAULT 'player'");
 db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS verified_email ON accounts(email) WHERE verified_at IS NOT NULL;
 CREATE TABLE IF NOT EXISTS verification(account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,email TEXT NOT NULL,salt BLOB NOT NULL,proof BLOB NOT NULL,expires INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS verification_sends(account_id TEXT NOT NULL REFERENCES accounts(id),email TEXT NOT NULL,sent INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS verification_sends_time ON verification_sends(sent);
 CREATE INDEX IF NOT EXISTS verification_sends_recipient ON verification_sends(email,sent);
 `);
 const safety=require('./moderation.cjs').moderation(db,{now});
 db.prepare('DELETE FROM verification_sends WHERE sent<=?').run(now()-60*MINUTE);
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
 function issue(accountId,scope='player'){
   const time=now();db.prepare('DELETE FROM tokens WHERE expires<=?').run(time);
   db.prepare('DELETE FROM tokens WHERE account_id=?').run(accountId);
   social?.forget(accountId);
   const token=randomBytes(32).toString('base64url');db.prepare('INSERT INTO tokens(token_hash,account_id,expires,scope) VALUES(?,?,?,?)').run(digest(token),accountId,time+(scope==='verify'?30*MINUTE:7*DAY),scope);
   return {token};
 }
 function transaction(fn){db.exec('BEGIN IMMEDIATE');try{const value=fn();db.exec('COMMIT');return value;}catch(e){db.exec('ROLLBACK');throw e;}}
 function pendingReply(id,token,delivery='not-sent'){
   const row=db.prepare('SELECT email FROM accounts WHERE id=?').get(id);
   return {verificationRequired:true,pendingToken:token,email:maskedEmail(row?.email),delivery};
 }
 function codeProof(salt,code){return createHmac('sha256',verificationKey).update(salt).update(code).digest();}
 async function sendCode(accountId,email){
   if(!sendVerificationMail)throw new LobbyError('Email delivery is not configured yet. Try again later.',503);
   const normalized=normalizeEmail(email);
   const code=String(randomInt(0,100_000_000)).padStart(8,'0'),salt=randomBytes(16),proof=codeProof(salt,code),time=now();
   transaction(()=>{
     const user=db.prepare('SELECT verified_at FROM accounts WHERE id=?').get(accountId);
     if(!user||user.verified_at!==null)throw new LobbyError('This account is not awaiting verification.',409);
     db.prepare('DELETE FROM verification_sends WHERE sent<=?').run(time-60*MINUTE);
     const perAccount=db.prepare('SELECT COUNT(*) AS n,MAX(sent) AS last FROM verification_sends WHERE account_id=?').get(accountId);
     const perRecipient=db.prepare('SELECT COUNT(*) AS n FROM verification_sends WHERE email=?').get(normalized).n;
     if((perAccount.last!==null&&time-perAccount.last<MINUTE)||perAccount.n>=3||perRecipient>=3||db.prepare('SELECT COUNT(*) AS n FROM verification_sends').get().n>=60)throw new LobbyError('Verification send limit reached. Wait before requesting another code.',429);
     db.prepare('UPDATE accounts SET email=? WHERE id=? AND verified_at IS NULL').run(normalized,accountId);
     db.prepare('INSERT INTO verification_sends VALUES(?,?,?)').run(accountId,normalized,time);
     db.prepare('INSERT INTO verification(account_id,email,salt,proof,expires,attempts) VALUES(?,?,?,?,?,0) ON CONFLICT(account_id) DO UPDATE SET email=excluded.email,salt=excluded.salt,proof=excluded.proof,expires=excluded.expires,attempts=0').run(accountId,normalized,salt,proof,time+15*MINUTE);
   });
   try{await sendVerificationMail(normalized,code);}
   catch{db.prepare('DELETE FROM verification WHERE account_id=? AND proof=?').run(accountId,proof);throw new LobbyError('We could not send the verification email. Please retry later.',503);}
   return {delivery:'sent',email:maskedEmail(normalized)};
 }
 async function register(body){
   if(!sendVerificationMail)throw new LobbyError('Email delivery is not configured yet. Guest play is still available.',503);
   const {handle,password}=validCredentials(body,true),email=normalizeEmail(body.email);
   const publicProfile=signupPublicProfile(body),identity=profileChoices(body,true);
   const salt=randomBytes(16),proof=await hash(password,salt);
   const created=transaction(()=>{
     if(db.prepare('SELECT COUNT(*) AS n FROM accounts').get().n>=maxAccounts)throw new LobbyError('Account beta is full.',503);
     if(db.prepare('SELECT id FROM accounts WHERE handle=?').get(handle))throw new LobbyError('That username is unavailable.',409);
     const id=randomId();db.prepare('INSERT INTO accounts(id,handle,salt,password,created,email,country,avatar) VALUES(?,?,?,?,?,?,?,?)').run(id,handle,salt,proof,now(),email,identity.country,identity.avatar);
     const ins=db.prepare('INSERT INTO ratings(account_id,category) VALUES(?,?)');for(const g of groups)ins.run(id,g);
     initializeSignupPrivacy(id,publicProfile);
     return {id,...issue(id,'verify')};
   });
   let delivery='sent';
   try{await sendCode(created.id,email);}catch{delivery='failed';}
   return pendingReply(created.id,created.token,delivery);
 }
 async function login(body){
   // Keep the existing handle request field for older clients. For sign-in
   // only, it may contain a verified email instead of a public username.
   const identifier=typeof body.handle==='string'?body.handle.trim():'',password=body.password;
   const invalid=()=>new LobbyError('Invalid username, email or password.',401);
   if(typeof password!=='string'||!password.length||Buffer.byteLength(password,'utf8')>256||identifier.length>254)throw invalid();
   let row;
   if(handlePattern.test(identifier)){
     row=db.prepare('SELECT id,salt,password,verified_at FROM accounts WHERE handle=?').get(identifier);
   }else if(identifier.includes('@')){
     let email;
     try{email=normalizeEmail(identifier);}catch{throw invalid();}
     // Pending accounts can share unverified addresses. Never resolve them
     // by email; the partial unique index guarantees one verified owner.
     row=db.prepare('SELECT id,salt,password,verified_at FROM accounts WHERE email=? AND verified_at IS NOT NULL').get(email);
   }else throw invalid();
   const proof=await hash(password,row?Buffer.from(row.salt):dummySalt);
   if(!row||!timingSafeEqual(Buffer.from(row.password),proof))throw invalid();
   return transaction(()=>{
     // Password may have been reset while the asynchronous hash was running.
     const current=db.prepare('SELECT verified_at,password FROM accounts WHERE id=?').get(row.id);
     if(!current||!timingSafeEqual(Buffer.from(current.password),proof))throw invalid();
     return current.verified_at===null?pendingReply(row.id,issue(row.id,'verify').token):({...issue(row.id),profile:profile(row.id)});
   });
 }
 function authenticate(token){
   if(typeof token!=='string'||!tokenPattern.test(token))return null;
   const row=db.prepare("SELECT t.account_id FROM tokens t JOIN accounts a ON a.id=t.account_id WHERE t.token_hash=? AND t.expires>? AND t.scope='player' AND a.verified_at IS NOT NULL").get(digest(token),now());
   return row?.account_id??null;
 }
 function authenticatePending(token){
   if(typeof token!=='string'||!tokenPattern.test(token))return null;
   const row=db.prepare("SELECT t.account_id FROM tokens t JOIN accounts a ON a.id=t.account_id WHERE t.token_hash=? AND t.expires>? AND t.scope='verify' AND a.verified_at IS NULL").get(digest(token),now());
   return row?.account_id??null;
 }
 async function resend(accountId,body={}){
   const email=body.email===undefined?db.prepare('SELECT email FROM accounts WHERE id=?').get(accountId)?.email:body.email;
   return sendCode(accountId,email);
 }
 function verify(accountId,body={}){
   const code=body.code;
   if(typeof code!=='string'||!/^\d{8}$/.test(code))throw new LobbyError('Enter the eight-digit code from your email.');
   const row=db.prepare('SELECT * FROM verification WHERE account_id=?').get(accountId);
   if(!row||row.expires<=now()||row.attempts>=5)throw new LobbyError('Code expired or too many attempts. Request a new code.',409);
   db.prepare('UPDATE verification SET attempts=attempts+1 WHERE account_id=?').run(accountId);
   if(!timingSafeEqual(Buffer.from(row.proof),codeProof(Buffer.from(row.salt),code)))throw new LobbyError('Incorrect verification code.',400);
   return transaction(()=>{
     if(db.prepare('SELECT id FROM accounts WHERE email=? AND verified_at IS NOT NULL AND id<>?').get(row.email,accountId))throw new LobbyError('This email is already verified for another account. Use a different address.',409);
     const changed=db.prepare('UPDATE accounts SET verified_at=? WHERE id=? AND email=? AND verified_at IS NULL').run(now(),accountId,row.email);
     if(changed.changes!==1)throw new LobbyError('Verification session changed. Sign in again.',409);
     db.prepare('DELETE FROM verification WHERE account_id=?').run(accountId);
     return {...issue(accountId),profile:profile(accountId)};
   });
 }
 function logout(token){if(tokenPattern.test(token))db.prepare('DELETE FROM tokens WHERE token_hash=?').run(digest(token));}
 function getUser(id){return db.prepare('SELECT id,handle,created,verified_at,country,avatar FROM accounts WHERE id=?').get(id);}
 // The new registration UI explicitly discloses its checked-by-default option.
 // Omitted values from legacy clients remain private; no account is exposed
 // before email verification and existing accounts are never backfilled.
 function signupPublicProfile(body){
   if(body.publicProfile!==undefined&&typeof body.publicProfile!=='boolean')throw new LobbyError('Choose valid profile visibility.');
   return body.publicProfile===true;
 }
 function initializeSignupPrivacy(id,publicProfile){
   social.setPrivacy(id,{profile:publicProfile,history:false,presence:false});
 }
 const titles=require('./verified-titles.cjs').openTitles(db,{now,transaction,moderatorIds:titleModeratorIds,notify:sendTitleNotification});
 const authSecurity=require('./account-security.cjs').accountSecurity({db,now,hash,transaction,issue,profile,normalizeEmail,validateCredentials:validCredentials,signupPublicProfile,profileChoices,initializeSignupPrivacy,maxAccounts,sendResetMail,google,onRevoke:id=>social?.forget(id)});
 function profile(id){
   const account=getUser(id);if(!account||account.verified_at===null)throw new LobbyError('Verify your email to access this account.',401);
   const rows=db.prepare('SELECT category,elo,played,wins,losses,draws FROM ratings WHERE account_id=?').all(id);
   const ratings=groups.map(g=>rows.find(r=>r.category===g)).filter(Boolean);
   return {title:titles.badge(id),country:account.country??null,avatar:account.avatar??null,handle:account.handle,joinedAt:account.created,emailVerified:true,googleLinked:authSecurity.googleLinked(id),ratings,blockedPlayers:safety.blocks(id),chatSuspended:safety.suspended(id)};
 }
 // Profile identity is explicit and optional; do not infer from device/provider.
 function profileChoices(body,signup=false){
   const country=body.country===undefined&&signup?null:body.country,avatar=body.avatar===undefined&&signup?null:body.avatar;
   if(country!==null&&(typeof country!=='string'||!Object.hasOwn(require('./countries.json'),country)))throw new LobbyError('Choose a valid country or clear it.');
   if(avatar!==null&&!['initials','orbit','knight','rook','crown','nova'].includes(avatar))throw new LobbyError('Choose a valid profile avatar or clear it.');
   return {country,avatar};
 }
 function setCountry(id,body){
   const {country}=profileChoices({country:body.country,avatar:null});
   db.prepare('UPDATE accounts SET country=? WHERE id=? AND verified_at IS NOT NULL').run(country,id);
   return {country};
 }
 function setIdentity(id,body){
   const choices=profileChoices(body);
   db.prepare('UPDATE accounts SET country=?,avatar=? WHERE id=? AND verified_at IS NOT NULL').run(choices.country,choices.avatar,id);
   return choices;
 }
 function identity(id,viewer,format){
   const user=getUser(id),rating=db.prepare('SELECT elo FROM ratings WHERE account_id=? AND category=?').get(id,groupOf(format));
   const visible=viewer===id||((!viewer||!safety.incompatible(viewer,id))&&social.privacy(id).profile);
   return {title:visible?titles.badge(id):null,country:visible?user?.country??null:null,avatar:visible?user?.avatar??null:null,elo:visible?rating?.elo??null:null};
 }
 function begin(game){
   const {id,whiteId,blackId,format,fen,friendly=false}=game;
   if(!groups.includes(groupOf(format))||whiteId===blackId)throw new Error('Invalid rated match.');
   db.prepare("INSERT INTO games(id,white_id,black_id,format,status,started,fen,friendly) VALUES(?,?,?,?,'active',?,?,?)").run(id,whiteId,blackId,format,now(),fen,+friendly);
 }
 function checkpoint(game){db.prepare("UPDATE games SET moves=?,fen=? WHERE id=? AND status='active'").run(JSON.stringify(game.moves),game.fen,game.id);}
 function finish(game){
   return transaction(()=>{
     const row=db.prepare('SELECT * FROM games WHERE id=?').get(game.id);
     if(!row||row.status!=='active')return;
     const {winner,reason}=game.result;
     const counted=!row.friendly&&game.moves.length>=2&&!['not-ready','time-limit','move-limit'].includes(reason)&&!(reason==='disconnected'&&winner===null);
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
   const w=identity(row.white_id,id,row.format),b=identity(row.black_id,id,row.format);
   return {white:row.white_handle,black:row.black_handle,whiteTitle:w.title,blackTitle:b.title,whiteCountry:w.country,blackCountry:b.country,whiteAvatar:w.avatar,blackAvatar:b.avatar,whiteElo:w.elo===null?null:row.white_before,blackElo:b.elo===null?null:row.black_before,id:row.id,format:row.format,status:row.status,friendly:!!row.friendly,startedAt:row.started,endedAt:row.ended,opponent:white?row.black_handle:row.white_handle,opponentTitle:(white?b:w).title,color:white?'w':'b',winner:row.winner,reason:row.reason,plies:JSON.parse(row.moves).length,ratingBefore:before,ratingAfter:after,ratingChange:before===null?null:after-before};
 }
 const select='SELECT g.*,w.handle AS white_handle,b.handle AS black_handle FROM games g JOIN accounts w ON w.id=g.white_id JOIN accounts b ON b.id=g.black_id';
 function history(id,offset=0){if(!Number.isInteger(offset)||offset<0||offset>10000)throw new LobbyError('Invalid page.');
   const rows=db.prepare(select+" WHERE (white_id=? OR black_id=?) AND status<>'active' ORDER BY ended DESC,id DESC LIMIT 21 OFFSET ?").all(id,id,offset);
   return {games:rows.slice(0,20).map(r=>viewRow(r,id)),nextOffset:rows.length>20?offset+20:null};
 }
 function game(id,gameId){if(typeof gameId!=='string'||!/^[A-Za-z0-9_-]{24}$/.test(gameId))throw new LobbyError('Game not found.',404);
   const row=db.prepare(select+" WHERE g.id=? AND (white_id=? OR black_id=?) AND g.status<>'active'").get(gameId,id,id);
   if(!row)throw new LobbyError('Game not found.',404);
   const white=identity(row.white_id,id,row.format),black=identity(row.black_id,id,row.format);
   return {...viewRow(row,id),moves:JSON.parse(row.moves),fen:row.fen,white:row.white_handle,black:row.black_handle,whiteCountry:white.country,blackCountry:black.country,whiteAvatar:white.avatar,blackAvatar:black.avatar,whiteTitle:white.title,blackTitle:black.title,whiteElo:white.elo,blackElo:black.elo};
 }
 const social=require('./social.cjs').openSocial(db,{now,safety,profile,history,game,titles});
 let botArena=null;
 if(botArenaEnabled){try{botArena=require('./bot-arena.cjs').openBotArena(db,{now});}catch{console.error('Bot Arena unavailable; human account services remain active.');}}
 return {botArena,social,titles,setCountry,setIdentity,identity,register,login,authenticate,authenticatePending,resend,verify,logout,getUser,profile,begin,checkpoint,finish,history,game,safety,authSecurity,mailConfigured:!!sendVerificationMail,close:()=>db.close()};
}
module.exports={openAccounts,elo,groupOf};
