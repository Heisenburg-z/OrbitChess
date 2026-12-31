'use strict';
const {randomBytes}=require('node:crypto');
const {LobbyError}=require('./lobby.cjs');
const TITLES=['GM','IM','FM','CM','WGM','WIM','WFM','WCM','NM'];
const ID=/^[A-Za-z0-9_-]{24}$/;
const DAY=86400000;
function parseModerators(raw){
 if(typeof raw!=='string'||!raw.trim())return [];
 const ids=raw.split(',').map(s=>s.trim());return ids.length<=20&&ids.every(s=>ID.test(s))?[...new Set(ids)]:[];
}
function parseEvidence(title,value){
 if(!TITLES.includes(title)||typeof value!=='string'||value.length>160)throw new LobbyError('Choose a supported title and its official registry reference.');
 const text=value.trim();let match;
 if(title==='NM'){
   match=text.match(/^(?:(?:https:\/\/ratings\.uschess\.org\/player\/)|(?:https:\/\/msa\.uschess\.org\/MbrDtlMain\.php\?))?([1-9][0-9]{7})$/);
   if(!match)throw new LobbyError('For NM, enter an eight-digit US Chess ID or its official MUIR or legacy MSA player profile URL.');
   return {key:'uschess:'+match[1],url:'https://ratings.uschess.org/player/'+match[1]};
 }
 match=text.match(/^(?:https:\/\/ratings\.fide\.com\/profile\/)?([1-9][0-9]{3,10})\/?$/);
 if(!match)throw new LobbyError('Enter a FIDE player ID or an exact official FIDE profile URL.');
 return {key:'fide:'+match[1],url:'https://ratings.fide.com/profile/'+match[1]};
}
function openTitles(db,{now,transaction,moderatorIds=[],notify=null}){
 const moderators=new Set(Array.isArray(moderatorIds)&&moderatorIds.length<=20&&moderatorIds.every(id=>ID.test(id))?moderatorIds:[]);
 let notifications=0;
 db.exec(`
 CREATE TABLE IF NOT EXISTS title_applications(
 id TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 title TEXT NOT NULL CHECK(title IN ('GM','IM','FM','CM','WGM','WIM','WFM','WCM','NM')),
 registry_key TEXT NOT NULL,evidence_url TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','withdrawn','revoked')),
 submitted INTEGER NOT NULL,decided INTEGER,note TEXT,notification TEXT NOT NULL DEFAULT 'queued'
 CHECK(notification IN ('queued','sent','failed','unavailable')));
 CREATE UNIQUE INDEX IF NOT EXISTS title_one_pending ON title_applications(account_id) WHERE status='pending';
 CREATE UNIQUE INDEX IF NOT EXISTS title_one_approved ON title_applications(account_id) WHERE status='approved';
 CREATE UNIQUE INDEX IF NOT EXISTS title_registry_claim ON title_applications(registry_key) WHERE status='approved';
 CREATE INDEX IF NOT EXISTS title_application_queue ON title_applications(status,submitted,id);
 CREATE INDEX IF NOT EXISTS title_application_account ON title_applications(account_id,submitted);
 CREATE TABLE IF NOT EXISTS title_audit(id INTEGER PRIMARY KEY,application_id TEXT NOT NULL REFERENCES title_applications(id),
 actor_id TEXT NOT NULL REFERENCES accounts(id),action TEXT NOT NULL,at INTEGER NOT NULL,note TEXT);
 `);
 // A crash may interrupt mail delivery. The review queue is authoritative; never resend automatically.
 db.prepare("UPDATE title_applications SET notification='failed' WHERE notification='queued'").run();
 const verified=id=>!!db.prepare('SELECT id FROM accounts WHERE id=? AND verified_at IS NOT NULL').get(id);
 const enabled=()=>[...moderators].some(verified);
 const canReview=id=>moderators.has(id)&&verified(id);
 const badge=id=>db.prepare("SELECT title FROM title_applications WHERE account_id=? AND status='approved'").get(id)?.title??null;
 const requirePlayer=id=>{if(!verified(id))throw new LobbyError('Sign in with a verified account.',401);};
 const requireEnabled=()=>{if(!enabled())throw new LobbyError('Title applications are not enabled yet.',503);};
 const requireReviewer=id=>{if(!canReview(id))throw new LobbyError('Title review is restricted to authorized moderators.',403);};
 function view(row){
   // Canonicalize previously stored legacy MSA references without altering private records.
   const uschess=row.title==='NM'&&/^uschess:[1-9][0-9]{7}$/.test(row.registry_key);
   const reference=uschess?'https://ratings.uschess.org/player/'+row.registry_key.slice(8):row.evidence_url;
   return {id:row.id,title:row.title,status:row.status,reference,submittedAt:row.submitted,decidedAt:row.decided,note:row.note};
 }
 function own(id){
   requirePlayer(id);
   const rows=db.prepare('SELECT * FROM title_applications WHERE account_id=? ORDER BY submitted DESC,id DESC LIMIT 10').all(id);
   const latest=rows[0];
   return {enabled:enabled(),canReview:canReview(id),title:badge(id),applications:rows.map(view),nextApplyAt:latest?latest.submitted+DAY:0};
 }
 function event(id,actor,action,note=null){db.prepare('INSERT INTO title_audit(application_id,actor_id,action,at,note) VALUES(?,?,?,?,?)').run(id,actor,action,now(),note);}
 function notifyReviewer(id,handle,title){
   const set=state=>db.prepare('UPDATE title_applications SET notification=? WHERE id=?').run(state,id);
   if(!notify){set('unavailable');return;}
   if(notifications>=3){set('failed');return;}
   notifications++;
   // No evidence, account email, tokens or reviewer addresses enter the application notification.
   void Promise.resolve().then(()=>notify({id,handle,title})).then(()=>{try{set('sent');}catch{/* closing */}},()=>{try{set('failed');}catch{/* closing */}}).finally(()=>{notifications--;});
 }
 function apply(id,body){
   requirePlayer(id);requireEnabled();
   if(body.consent!==true)throw new LobbyError('Confirm consent to title verification.');
   const evidence=parseEvidence(body.title,body.reference),title=body.title,time=now();
   const application=transaction(()=>{
     if(db.prepare("SELECT 1 FROM title_applications WHERE account_id=? AND status='pending'").get(id))throw new LobbyError('You already have a pending title application.',409);
     const stats=db.prepare('SELECT COUNT(*) n,MAX(submitted) last FROM title_applications WHERE account_id=?').get(id);
     if(stats.n>=10)throw new LobbyError('Application limit reached; contact the operator for manual review.',429);
     if(stats.last!==null&&time-stats.last<DAY)throw new LobbyError('Wait 24 hours before applying again.',429);
     if(db.prepare("SELECT COUNT(*) n FROM title_applications WHERE status='pending'").get().n>=200||db.prepare('SELECT COUNT(*) n FROM title_applications').get().n>=10000)throw new LobbyError('Title review queue is full. Try again later.',503);
     const key=randomBytes(18).toString('base64url');
     db.prepare("INSERT INTO title_applications(id,account_id,title,registry_key,evidence_url,status,submitted) VALUES(?,?,?,?,?,'pending',?)").run(key,id,title,evidence.key,evidence.url,time);
     event(key,id,'applied');
     return key;
   });
   const handle=db.prepare('SELECT handle FROM accounts WHERE id=?').get(id).handle;
   notifyReviewer(application,handle,title);
   return own(id);
 }
 function withdraw(id,{id:application}){
   requirePlayer(id);if(typeof application!=='string'||!ID.test(application))throw new LobbyError('Application not found.',404);
   transaction(()=>{
     const changed=db.prepare("UPDATE title_applications SET status='withdrawn',decided=? WHERE id=? AND account_id=? AND status='pending'").run(now(),application,id);
     if(changed.changes!==1)throw new LobbyError('Pending application not found.',404);event(application,id,'withdrawn');
   });return own(id);
 }
 function queue(id,{status='pending',offset=0}={}){
   requireReviewer(id);
   if(!['pending','approved','all'].includes(status)||!Number.isInteger(offset)||offset<0||offset>10000)throw new LobbyError('Invalid title review page.');
   const rows=db.prepare("SELECT t.*,a.handle FROM title_applications t JOIN accounts a ON a.id=t.account_id WHERE (?='all' OR t.status=?) ORDER BY t.submitted DESC,t.id DESC LIMIT 21 OFFSET ?").all(status,status,offset);
   return {applications:rows.slice(0,20).map(r=>({...view(r),handle:r.handle,notification:r.notification,self:r.account_id===id})),nextOffset:rows.length>20?offset+20:null};
 }
 function decide(id,body){
   requireReviewer(id);
   if(typeof body.id!=='string'||!ID.test(body.id)||!['approve','reject','revoke'].includes(body.action))throw new LobbyError('Choose a valid review decision.');
   const note=typeof body.note==='string'?body.note.trim():'';
   if(note.length<3||note.length>500||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(note))throw new LobbyError('Add a short review note (3–500 characters).');
   if(body.action==='approve'&&body.confirm!==true)throw new LobbyError('Confirm the official title and ownership of the player identity.');
   transaction(()=>{
     const row=db.prepare('SELECT * FROM title_applications WHERE id=?').get(body.id);
     if(!row||!verified(row.account_id))throw new LobbyError('Application not found.',404);
     if(row.account_id===id)throw new LobbyError('Another moderator must review your own application.',403);
     const status=body.action==='revoke'?'approved':'pending';
     if(row.status!==status)throw new LobbyError('Application status changed. Refresh and review again.',409);
     if(body.action==='approve'){
       if(db.prepare("SELECT 1 FROM title_applications WHERE registry_key=? AND status='approved' AND account_id<>?").get(row.registry_key,row.account_id))throw new LobbyError('This federation identity is already claimed; resolve the conflict first.',409);
       const prior=db.prepare("SELECT id FROM title_applications WHERE account_id=? AND status='approved'").get(row.account_id);
       if(prior){db.prepare("UPDATE title_applications SET status='revoked',decided=?,note=? WHERE id=?").run(now(),'Superseded by a newly verified title.',prior.id);event(prior.id,id,'superseded','Superseded by a newly verified title.');}
     }
     const next={approve:'approved',reject:'rejected',revoke:'revoked'}[body.action];
     db.prepare('UPDATE title_applications SET status=?,decided=?,note=? WHERE id=?').run(next,now(),note,row.id);
     event(row.id,id,next,note);
   });
   return {ok:true};
 }
 return {get enabled(){return enabled();},canReview,badge,own,apply,withdraw,queue,decide};
}
module.exports={openTitles,parseModerators,parseEvidence,TITLES};
