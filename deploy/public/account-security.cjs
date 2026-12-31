'use strict';
const {randomBytes,createHash,timingSafeEqual}=require('node:crypto');
const {LobbyError}=require('./lobby.cjs');
const MIN=60_000;
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const randomToken=()=>randomBytes(32).toString('base64url');
const digest=s=>createHash('sha256').update(s).digest('hex');
const challenge=s=>createHash('sha256').update(s).digest('base64url');
const generic={message:'If this email is registered and verified, we will send a password reset code.'};
const invalidReset=()=>new LobbyError('Invalid or expired reset code. Request a new one.',400);
function accountSecurity({db,now,hash,transaction,issue,profile,normalizeEmail,validateCredentials,signupPublicProfile,profileChoices,initializeSignupPrivacy,maxAccounts,sendResetMail,google,onRevoke=()=>{}}){
 db.exec(`CREATE TABLE IF NOT EXISTS password_resets(account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE, token_hash TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS reset_requests(recipient_hash TEXT NOT NULL, sent INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS reset_requests_time ON reset_requests(sent);
 CREATE INDEX IF NOT EXISTS reset_requests_recipient ON reset_requests(recipient_hash,sent);
 CREATE TABLE IF NOT EXISTS account_google(account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE, subject TEXT UNIQUE NOT NULL, linked_at INTEGER NOT NULL);`);
 const states=new Map();
 let sends=0,exchanges=0;
 function cleanup(){
  db.prepare('DELETE FROM reset_requests WHERE sent<=?').run(now()-60*MIN);
  db.prepare('DELETE FROM password_resets WHERE expires<=?').run(now());
  for(const [key,row] of states)if(row.expires<=now())states.delete(key);
 }
 function requestReset(body){
  if(!sendResetMail)throw new LobbyError('Password recovery email is not available yet.',503);
  let email;try{email=normalizeEmail(body.email);}catch{return generic;}
  const time=now(),recipient=digest(email);
  const reset=transaction(()=>{
   cleanup();
   const count=db.prepare('SELECT COUNT(*) AS n,MAX(sent) AS last FROM reset_requests WHERE recipient_hash=?').get(recipient);
   if(count.n>=3||(count.last!==null&&time-count.last<MIN)||db.prepare('SELECT COUNT(*) AS n FROM reset_requests').get().n>=120)return null;
   db.prepare('INSERT INTO reset_requests VALUES(?,?)').run(recipient,time);
   const row=db.prepare('SELECT id FROM accounts WHERE email=? AND verified_at IS NOT NULL').get(email);
   if(!row||sends>=4)return null;
   const code=randomToken(),proof=digest(code);
   db.prepare('INSERT INTO password_resets VALUES(?,?,?) ON CONFLICT(account_id) DO UPDATE SET token_hash=excluded.token_hash,expires=excluded.expires').run(row.id,proof,time+15*MIN);
   return {id:row.id,code,proof};
  });
  // Do not await SMTP: the HTTP success response does not disclose account existence or delivery.
  if(reset){
   sends++;
   void Promise.resolve().then(()=>sendResetMail(email,reset.code)).catch(()=>{try{db.prepare('DELETE FROM password_resets WHERE account_id=? AND token_hash=?').run(reset.id,reset.proof);}catch{}}).finally(()=>{sends--;});
  }
  return generic;
 }
 async function resetPassword(body){
  const code=body.code,password=body.password;
  if(typeof code!=='string'||!tokenPattern.test(code))throw invalidReset();
  validateCredentials({handle:'valid_reset',password},true);
  const proof=digest(code),row=db.prepare('SELECT account_id FROM password_resets WHERE token_hash=? AND expires>?').get(proof,now());
  if(!row)throw invalidReset();
  const salt=randomBytes(16),hashed=await hash(password,salt);
  transaction(()=>{
   const consumed=db.prepare('DELETE FROM password_resets WHERE account_id=? AND token_hash=? AND expires>?').run(row.account_id,proof,now());
   if(consumed.changes!==1)throw invalidReset();
   db.prepare('UPDATE accounts SET salt=?,password=? WHERE id=? AND verified_at IS NOT NULL').run(salt,hashed,row.account_id);
   db.prepare('DELETE FROM tokens WHERE account_id=?').run(row.account_id);
   // Invalidate unfinished Google-link operations from before password recovery.
   for(const [k,s] of states)if(s.accountId===row.account_id)states.delete(k);
  });
  onRevoke(row.account_id);
  return {reset:true};
 }
 async function startGoogle(body,accountId,sessionToken){
  if(!google)throw new LobbyError('Google sign-in is not configured yet.',503);
  cleanup();
  if(states.size>=256)throw new LobbyError('Google sign-in is busy. Try again later.',503);
  const intent=body.intent;
  if(!['login','register','link'].includes(intent))throw new LobbyError('Invalid Google sign-in request.');
  let handle=null,linkHash=null,publicProfile=false,choices={country:null,avatar:null};
  if(intent==='link'){
   if(!accountId||!sessionToken)throw new LobbyError('Sign in with your OrbitChess password first.',401);
   const row=db.prepare('SELECT salt,password FROM accounts WHERE id=? AND verified_at IS NOT NULL').get(accountId);
   if(!row||typeof body.password!=='string'||!body.password||Buffer.byteLength(body.password,'utf8')>256)throw new LobbyError('Enter your current OrbitChess password.',400);
   const candidate=await hash(body.password,Buffer.from(row.salt));
   if(!timingSafeEqual(Buffer.from(row.password),candidate))throw new LobbyError('Incorrect current password.',400);
   if(db.prepare('SELECT subject FROM account_google WHERE account_id=?').get(accountId))throw new LobbyError('A Google account is already linked.',409);
   // Bind the reauthentication to the exact password hash as well as the exact token.
   linkHash=Buffer.from(row.password).toString('hex');
  }else if(intent==='register'){
   handle=typeof body.handle==='string'?body.handle.trim():'';
   validateCredentials({handle,password:'unused-google-random-password'},true);
   publicProfile=signupPublicProfile(body);choices=profileChoices(body,true);
  }
  if(states.size>=256)throw new LobbyError('Google sign-in is busy. Try again later.',503);
  const state=randomToken(),nonce=randomToken(),verifier=randomToken(),binding=randomToken();
  states.set(state,{intent,handle,publicProfile,choices,accountId,sessionHash:sessionToken?digest(sessionToken):null,linkHash,nonce,verifier,bindingHash:digest(binding),expires:now()+5*MIN});
  return {url:google.authorise({state,nonce,challenge:challenge(verifier)}),state,binding};
 }
 async function finishGoogle(body,accountId,sessionToken){
  if(!google)throw new LobbyError('Google sign-in is not configured yet.',503);
  const {state,binding,code}=body;
  const failed=()=>new LobbyError('Google sign-in expired or could not be verified. Try again.',400);
  if(typeof state!=='string'||!tokenPattern.test(state)||typeof binding!=='string'||!tokenPattern.test(binding)||typeof code!=='string'||code.length<1||code.length>2048)throw failed();
  const s=states.get(state);
  if(!s||s.expires<=now()||s.bindingHash!==digest(binding)||(s.intent==='link'&&(!accountId||s.accountId!==accountId||!sessionToken||s.sessionHash!==digest(sessionToken))))throw failed();
  if(exchanges>=4)throw new LobbyError('Google sign-in is busy. Try again later.',503);
  states.delete(state);exchanges++;
  let identity;
  try{identity=await google.exchange(code,s.verifier,s.nonce);}catch{throw failed();}finally{exchanges--;}
  if(!identity||identity.emailVerified!==true||typeof identity.subject!=='string'||!/^[a-zA-Z0-9_-]{1,255}$/.test(identity.subject))throw failed();
  let email;try{email=normalizeEmail(identity.email);}catch{throw failed();}
  if(s.intent==='link'){
   return transaction(()=>{
    const user=db.prepare('SELECT email,password FROM accounts WHERE id=? AND verified_at IS NOT NULL').get(accountId);
    // Check token still valid after asynchronous exchange (password reset/login may revoke it).
    const active=db.prepare("SELECT 1 FROM tokens WHERE token_hash=? AND account_id=? AND expires>? AND scope='player'").get(s.sessionHash,accountId,now());
    if(!user||!active||user.email!==email||Buffer.from(user.password).toString('hex')!==s.linkHash)throw new LobbyError('Use the same verified email and sign in again before linking.',409);
    if(db.prepare('SELECT 1 FROM account_google WHERE subject=? OR account_id=?').get(identity.subject,accountId))throw new LobbyError('That Google account or player account is already linked.',409);
    db.prepare('INSERT INTO account_google VALUES(?,?,?)').run(accountId,identity.subject,now());
    return {token:sessionToken,profile:profile(accountId)};
   });
  }
  const linked=db.prepare('SELECT account_id FROM account_google WHERE subject=?').get(identity.subject);
  if(linked)return transaction(()=>({...issue(linked.account_id),profile:profile(linked.account_id)}));
  // Never merge accounts by email. A verified email collision always requires local-password login and explicit linking.
  if(db.prepare('SELECT id FROM accounts WHERE email=? AND verified_at IS NOT NULL').get(email))throw new LobbyError('Sign in with your existing OrbitChess username and password, then link your Google account.',409);
  if(s.intent!=='register')throw new LobbyError('No linked player account found. Create a new account with Google or sign in with your existing username and password.',409);
  // Google is authoritative for Gmail and hosted Workspace addresses only. Other Google
  // accounts must register with OrbitChess email verification, then link explicitly.
  if(!email.endsWith('@gmail.com')&&!(typeof identity.hostedDomain==='string'&&identity.hostedDomain.toLowerCase()===email.split('@')[1]))throw new LobbyError('Create an OrbitChess password account and verify your email, then link Google.',409);
  const salt=randomBytes(16),password=await hash(randomToken(),salt);
  return transaction(()=>{
   if(db.prepare('SELECT COUNT(*) AS n FROM accounts').get().n>=maxAccounts)throw new LobbyError('Account beta is full.',503);
   if(db.prepare('SELECT 1 FROM accounts WHERE handle=? OR (email=? AND verified_at IS NOT NULL)').get(s.handle,email)||db.prepare('SELECT 1 FROM account_google WHERE subject=?').get(identity.subject))throw new LobbyError('Username or Google account unavailable. Sign in or choose another username.',409);
   const id=randomBytes(18).toString('base64url');
   db.prepare('INSERT INTO accounts(id,handle,salt,password,created,email,verified_at,country,avatar) VALUES(?,?,?,?,?,?,?,?,?)').run(id,s.handle,salt,password,now(),email,now(),s.choices.country,s.choices.avatar);
   for(const group of ['bullet','blitz','rapid','classical'])db.prepare('INSERT INTO ratings(account_id,category) VALUES(?,?)').run(id,group);
   db.prepare('INSERT INTO account_google VALUES(?,?,?)').run(id,identity.subject,now());
   initializeSignupPrivacy(id,s.publicProfile);
   return {...issue(id),profile:profile(id)};
  });
 }
 return {requestReset,resetPassword,startGoogle,finishGoogle,googleLinked:id=>!!db.prepare('SELECT 1 FROM account_google WHERE account_id=?').get(id),passwordRecovery:!!sendResetMail,googleConfigured:!!google};
}
module.exports={accountSecurity};
