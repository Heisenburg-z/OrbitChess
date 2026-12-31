'use strict';
const {randomBytes}=require('node:crypto');
const {LobbyError,FORMATS}=require('./lobby.cjs');
const HANDLE=/^[a-zA-Z0-9_]{3,24}$/;
const ID=/^[a-zA-Z0-9_-]{24}$/;
const MINUTE=60_000;
const unavailable=()=>new LobbyError('Player or game not found.',404);
const pair=(a,b)=>a<b?[a,b]:[b,a];
const categories=['bullet','blitz','rapid','classical'];
function openSocial(db,{now=Date.now,safety,profile,history,game,titles}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS player_privacy(account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      profile INTEGER NOT NULL DEFAULT 0 CHECK(profile IN (0,1)),
      history INTEGER NOT NULL DEFAULT 0 CHECK(history IN (0,1)),
      presence INTEGER NOT NULL DEFAULT 0 CHECK(presence IN (0,1)));
    CREATE TABLE IF NOT EXISTS player_friends(a TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      b TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      sender TEXT NOT NULL REFERENCES accounts(id), created INTEGER NOT NULL, accepted INTEGER,
      PRIMARY KEY(a,b),CHECK(a<b),CHECK(sender=a OR sender=b));
    CREATE INDEX IF NOT EXISTS player_friends_b ON player_friends(b);
  `);
  const active=new Map(),challenges=new Map(),recent=new Map();
  const privacy=id=>{const r=db.prepare('SELECT profile,history,presence FROM player_privacy WHERE account_id=?').get(id);return {profile:!!r?.profile,history:!!r?.history,presence:!!r?.presence};};
  const publicPlayer=(id)=>db.prepare('SELECT id,handle,created,country,avatar FROM accounts WHERE id=? AND verified_at IS NOT NULL').get(id);
  const lookup=(handle)=>typeof handle==='string'&&HANDLE.test(handle)?db.prepare('SELECT id,handle,created,country,avatar FROM accounts WHERE handle=? AND verified_at IS NOT NULL').get(handle):null;
  const compatible=(a,b)=>!a||a===b||!safety.incompatible(a,b);
  const relationship=(a,b)=>a&&b&&a!==b?db.prepare('SELECT sender,accepted FROM player_friends WHERE a=? AND b=?').get(...pair(a,b)):undefined;
  const relation=(me,id)=>{if(!me||me===id)return null;const r=relationship(me,id);return !r?null:r.accepted!==null?'friend':r.sender===me?'sent':'received';};
  const seen=id=>active.has(id)&&now()-active.get(id)<45_000;
  function touch(id){if(!id)return;for(const [key,time] of active)if(now()-time>=45_000)active.delete(key);active.set(id,now());}
  function forget(id){active.delete(id);for(const [key,c] of challenges)if(c.from===id||c.to===id)challenges.delete(key);}
  function rate(id,kind,limit,window=MINUTE){
    const time=now();for(const [k,v] of recent)if(v.until<=time)recent.delete(k);
    const key=id+':'+kind;let row=recent.get(key);
    if(!row){if(recent.size>=10000)throw new LobbyError('Social service is busy. Try again later.',429);row={until:time+window,n:0};recent.set(key,row);}
    if(row.n>=limit)throw new LobbyError('Too many social actions. Please wait.',429);row.n++;
  }
  function page(offset){if(!Number.isInteger(offset)||offset<0||offset>5000)throw new LobbyError('Invalid page.');return offset;}
  function presence(me,id,p){return p.presence&&(me===id||relation(me,id)==='friend'||p.profile)?seen(id):null;}
  function playerSummary(me,row,p=privacy(row.id)){
    const rows=db.prepare('SELECT category,elo,played,wins,losses,draws FROM ratings WHERE account_id=?').all(row.id);
    return {title:titles.badge(row.id),country:row.country??null,avatar:row.avatar??null,handle:row.handle,joinedAt:row.created,self:me===row.id,online:presence(me,row.id,p),ratings:categories.map(c=>rows.find(r=>r.category===c)).filter(Boolean),relationship:relation(me,row.id),historyShared:p.history&&p.profile};
  }
  function setPrivacy(id,body){
    if(['profile','history','presence'].some(k=>typeof body[k]!=='boolean')||body.history&&!body.profile)throw new LobbyError('Choose valid privacy settings. Public history requires a public profile.');
    db.prepare(`INSERT INTO player_privacy(account_id,profile,history,presence) VALUES(?,?,?,?)
      ON CONFLICT(account_id) DO UPDATE SET profile=excluded.profile,history=excluded.history,presence=excluded.presence`).run(id,+body.profile,+body.history,+body.presence);
    return privacy(id);
  }
  function search(me,{query='',offset=0}={}){
    page(offset);if(typeof query!=='string'||query.length>24||!/^[a-zA-Z0-9_]*$/.test(query))throw new LobbyError('Search using a username.');
    // Substring match (literal underscores), stable ordered pagination after block filtering.
    const rows=db.prepare(`SELECT a.id,a.handle,a.created,a.country,a.avatar FROM accounts a JOIN player_privacy p ON p.account_id=a.id
      WHERE a.verified_at IS NOT NULL AND p.profile=1 AND instr(lower(a.handle),lower(?))>0
      AND NOT EXISTS(SELECT 1 FROM player_blocks b WHERE (b.blocker=? AND b.blocked=a.id) OR (b.blocked=? AND b.blocker=a.id))
      ORDER BY a.handle COLLATE NOCASE LIMIT 21 OFFSET ?`).all(query,me,me,offset);
    return {players:rows.slice(0,20).map(r=>playerSummary(me,r)),nextOffset:rows.length>20?offset+20:null};
  }
  function leaderboard(me,{category='rapid',offset=0}={}){
    page(offset);
    if(!categories.includes(category))throw new LobbyError('Choose a rating category.');
    // A public profile already authorizes publication of its username and
    // ratings. Never include verified-but-private or pending accounts.
    // Rank over eligible public players first, then hide blocked users for
    // signed-in viewers. Ties share a competition rank; unplayed are unranked.
    const eligibility=`FROM ratings r JOIN accounts a ON a.id=r.account_id
      JOIN player_privacy p ON p.account_id=a.id WHERE r.category=? AND a.verified_at IS NOT NULL AND p.profile=1`;
    const visible=`NOT EXISTS(SELECT 1 FROM player_blocks b WHERE
      (b.blocker=? AND b.blocked=id) OR (b.blocked=? AND b.blocker=id))`;
    const ranked=`WITH ranked AS (SELECT a.id,a.handle,a.country,a.avatar,r.elo,r.played,r.wins,r.losses,r.draws,
      CASE WHEN r.played>0 THEN RANK() OVER (ORDER BY (r.played>0) DESC,r.elo DESC) ELSE NULL END AS rank
      ${eligibility})`;
    const rows=db.prepare(ranked+` SELECT * FROM ranked WHERE ${visible}
      ORDER BY rank IS NULL,rank,handle COLLATE NOCASE LIMIT 21 OFFSET ?`).all(category,me,me,offset);
    const counts=db.prepare(ranked+` SELECT COUNT(*) AS total,COUNT(rank) AS rankedCount FROM ranked WHERE ${visible}`).get(category,me,me);
    const mine=me?db.prepare('SELECT elo,played FROM ratings WHERE account_id=? AND category=?').get(me,category):null;
    let my=null;
    if(mine){
      const publicProfile=privacy(me).profile;
      const rank=publicProfile&&mine.played>0?db.prepare('SELECT COUNT(*)+1 AS rank '+eligibility+' AND r.played>0 AND r.elo>?').get(category,mine.elo).rank:null;
      my={elo:mine.elo,played:mine.played,rank,publicProfile};
    }
    return {category,entries:rows.slice(0,20).map(r=>({title:titles.badge(r.id),country:r.country??null,avatar:r.avatar??null,handle:r.handle,elo:r.elo,played:r.played,wins:r.wins,losses:r.losses,draws:r.draws,rank:r.rank,self:r.id===me})),...counts,my,nextOffset:rows.length>20?offset+20:null};
  }
  const gameSelect=`SELECT g.id,g.format,g.started,g.ended,g.reason,g.winner,g.moves,g.fen,g.friendly,g.white_before,g.black_before,g.white_id,g.black_id,w.handle AS white,b.handle AS black,w.country AS whiteCountry,b.country AS blackCountry,w.avatar AS whiteAvatar,b.avatar AS blackAvatar
    FROM games g JOIN accounts w ON w.id=g.white_id JOIN accounts b ON b.id=g.black_id
    JOIN player_privacy wp ON wp.account_id=w.id JOIN player_privacy bp ON bp.account_id=b.id
    WHERE g.status IN ('rated','unrated') AND g.ended IS NOT NULL
    AND g.reason NOT IN ('not-ready','time-limit','move-limit') AND NOT(g.reason='disconnected' AND g.winner IS NULL) AND json_array_length(g.moves)>=2 AND w.verified_at IS NOT NULL AND b.verified_at IS NOT NULL
    AND wp.profile=1 AND wp.history=1 AND bp.profile=1 AND bp.history=1
    AND NOT EXISTS(SELECT 1 FROM player_blocks bl WHERE (bl.blocker=? AND (bl.blocked=w.id OR bl.blocked=b.id)) OR (bl.blocked=? AND (bl.blocker=w.id OR bl.blocker=b.id)))`;
  function gameSummary(r){return {id:r.id,format:r.format,friendly:!!r.friendly,startedAt:r.started,endedAt:r.ended,reason:r.reason,winner:r.winner,white:r.white,black:r.black,whiteCountry:r.whiteCountry??null,blackCountry:r.blackCountry??null,whiteAvatar:r.whiteAvatar??null,blackAvatar:r.blackAvatar??null,whiteTitle:titles.badge(r.white_id),blackTitle:titles.badge(r.black_id),whiteElo:r.white_before,blackElo:r.black_before,plies:JSON.parse(r.moves).length};}
  function viewProfile(me,{handle,offset=0}={}){
    page(offset);const row=lookup(handle);if(!row||!compatible(me,row.id)||(!privacy(row.id).profile&&me!==row.id))throw unavailable();
    const p=privacy(row.id),out=playerSummary(me,row,p);
    const rows=p.profile&&p.history?db.prepare(gameSelect+' AND (g.white_id=? OR g.black_id=?) ORDER BY g.ended DESC,g.id DESC LIMIT 21 OFFSET ?').all(me,me,row.id,row.id,offset):[];
    return {...out,games:rows.slice(0,20).map(gameSummary),nextOffset:rows.length>20?offset+20:null};
  }
  // Shared head-to-head data follows exactly the public archive rules. Never
  // count private matches or use participant-only history to build these totals.
  function headToHead(me,{handle,against,offset=0}={}){
    page(offset);
    const first=lookup(handle),second=against===undefined?(me?publicPlayer(me):null):lookup(against);
    const unavailablePair={available:false,players:null,stats:null,games:[],nextOffset:null};
    if(!first||!second||first.id===second.id||!compatible(me,first.id)||!compatible(me,second.id))return unavailablePair;
    for(const row of [first,second]){const p=privacy(row.id);if(!p.profile||!p.history)return unavailablePair;}
    const pairCondition=' AND ((g.white_id=? AND g.black_id=?) OR (g.white_id=? AND g.black_id=?))';
    const args=[me,me,first.id,second.id,second.id,first.id];
    const rows=db.prepare(gameSelect+pairCondition+' ORDER BY g.ended DESC,g.id DESC LIMIT 21 OFFSET ?').all(...args,offset);
    const stats=db.prepare(`SELECT COUNT(*) AS played,
      COALESCE(SUM(CASE WHEN (white_id=? AND winner='w') OR (black_id=? AND winner='b') THEN 1 ELSE 0 END),0) AS wins,
      COALESCE(SUM(CASE WHEN (white_id=? AND winner='b') OR (black_id=? AND winner='w') THEN 1 ELSE 0 END),0) AS losses,
      COALESCE(SUM(CASE WHEN winner IS NULL THEN 1 ELSE 0 END),0) AS draws
      FROM (${gameSelect+pairCondition})`).get(first.id,first.id,first.id,first.id,...args);
    return {available:true,players:[first.handle,second.handle],playerTitles:[titles.badge(first.id),titles.badge(second.id)],stats:{...stats},games:rows.slice(0,20).map(gameSummary),nextOffset:rows.length>20?offset+20:null};
  }
  function publicGame(me,{id}={}){
    if(typeof id!=='string'||!ID.test(id))throw unavailable();
    if(me){
      try{const saved=game(me,id);return {id:saved.id,format:saved.format,friendly:!!saved.friendly,startedAt:saved.startedAt,endedAt:saved.endedAt,reason:saved.reason,winner:saved.winner,moves:saved.moves,fen:saved.fen,white:saved.white,black:saved.black,whiteCountry:saved.whiteCountry,blackCountry:saved.blackCountry,whiteAvatar:saved.whiteAvatar,blackAvatar:saved.blackAvatar,whiteTitle:saved.whiteTitle,blackTitle:saved.blackTitle,whiteElo:saved.whiteElo,blackElo:saved.blackElo,plies:saved.plies};}
      catch(e){if(e.status!==404)throw e;}
    }
    const r=db.prepare(gameSelect+' AND g.id=?').get(me,me,id);if(!r)throw unavailable();
    const category=r.format==='blitz3'?'blitz':r.format,get=db.prepare('SELECT elo FROM ratings WHERE account_id=? AND category=?');
    return {...gameSummary(r),whiteElo:get.get(r.white_id,category)?.elo??null,blackElo:get.get(r.black_id,category)?.elo??null,moves:JSON.parse(r.moves),fen:r.fen};
  }
  function friends(id){
    const rows=db.prepare(`SELECT f.sender,f.accepted,f.created,u.id,u.handle FROM player_friends f
      JOIN accounts u ON u.id=CASE WHEN f.a=? THEN f.b ELSE f.a END
      WHERE (f.a=? OR f.b=?) AND u.verified_at IS NOT NULL ORDER BY f.accepted IS NULL DESC,f.created DESC LIMIT 100`).all(id,id,id);
    return rows.filter(r=>compatible(id,r.id)).map(r=>({handle:r.handle,relationship:relation(id,r.id),
      online:r.accepted!==null?presence(id,r.id,privacy(r.id)):null,profileShared:privacy(r.id).profile,title:privacy(r.id).profile?titles.badge(r.id):null}));
  }
  function removeConnections(a,b){
    db.prepare('DELETE FROM player_friends WHERE a=? AND b=?').run(...pair(a,b));
    for(const [key,c] of challenges)if((c.from===a&&c.to===b)||(c.from===b&&c.to===a))challenges.delete(key);
  }
  function friend(id,body){
    rate(id,'friend',12);const row=lookup(body.handle);
    if(!row||row.id===id||!compatible(id,row.id))throw unavailable();
    const [a,b]=pair(id,row.id),r=relationship(id,row.id);
    if(body.action!=='request'&&!r)throw unavailable();
    if(body.action==='request'){
      if(r){if(r.sender===id&&r.accepted===null)return friends(id);throw new LobbyError('This player already has a connection with you.',409);}
      if(!privacy(row.id).profile)throw unavailable();
      const count=db.prepare('SELECT COUNT(*) n FROM player_friends WHERE a=? OR b=?');
      if(count.get(id,id).n>=100||count.get(row.id,row.id).n>=100)throw new LobbyError('Friend list is full.',409);
      db.prepare('INSERT INTO player_friends(a,b,sender,created) VALUES(?,?,?,?)').run(a,b,id,now());
    }else if(body.action==='accept'){
      if(!r||r.sender===id||r.accepted!==null)throw new LobbyError('Friend request no longer available.',409);
      db.prepare('UPDATE player_friends SET accepted=? WHERE a=? AND b=?').run(now(),a,b);
    }else if(body.action==='remove'){
      removeConnections(id,row.id);
    }else throw new LobbyError('Invalid friend action.');
    return friends(id);
  }
  function cleanChallenges(){
    for(const [key,c] of challenges)if(c.expiresAt<=now()||!compatible(c.from,c.to)||relation(c.from,c.to)!=='friend')challenges.delete(key);
  }
  function challengeList(id){
    cleanChallenges();return [...challenges.values()].filter(c=>c.to===id||c.from===id).map(c=>{const other=c.to===id?c.from:c.to;return {id:c.id,handle:publicPlayer(other).handle,title:privacy(other).profile?titles.badge(other):null,incoming:c.to===id,format:c.format,expiresAt:c.expiresAt};});
  }
  function challenge(id,body,startGame){
    rate(id,'challenge',10);cleanChallenges();
    if(body.action==='send'){
      const row=lookup(body.handle);if(!row||!compatible(id,row.id)||relation(id,row.id)!=='friend')throw new LobbyError('Challenges require an accepted friend.',403);
      if(typeof body.format!=='string'||!Object.hasOwn(FORMATS,body.format)||!FORMATS[body.format])throw new LobbyError('Choose a timed format.');
      const current=[...challenges.values()].filter(c=>c.from===id||c.to===id||c.from===row.id||c.to===row.id);
      if(current.length>=10||current.some(c=>(c.from===id&&c.to===row.id)||(c.to===id&&c.from===row.id)))throw new LobbyError('A challenge is already pending or too many requests are open.',409);
      if(challenges.size>=500)throw new LobbyError('Challenge service is busy.',503);
      const k=randomBytes(18).toString('base64url');challenges.set(k,{id:k,from:id,to:row.id,format:body.format,expiresAt:now()+2*MINUTE});
      return {challenges:challengeList(id)};
    }
    const c=typeof body.id==='string'&&ID.test(body.id)?challenges.get(body.id):null;
    if(!c||!(c.from===id||c.to===id))throw unavailable();
    if(body.action==='accept'){
      if(c.to!==id)throw new LobbyError('Only the recipient can accept.',403);
      const gameId=startGame(c.from,c.to,c.format);
      for(const [key,x] of challenges)if([x.from,x.to].some(k=>k===c.from||k===c.to))challenges.delete(key);
      return {challenges:challengeList(id),gameId};
    }
    if(body.action==='decline'&&c.to===id||body.action==='cancel'&&c.from===id){challenges.delete(c.id);return {challenges:challengeList(id)};}
    throw new LobbyError('Invalid challenge action.');
  }
  function dashboard(id){
    const progress={};
    for(const c of categories){
      const sqlCategory=c==='blitz'?"('blitz','blitz3')":`('${c}')`; // fixed internal enum, never user input
      const rows=db.prepare(`SELECT id,ended,CASE WHEN white_id=? THEN white_before ELSE black_before END AS before,
        CASE WHEN white_id=? THEN white_after ELSE black_after END AS after FROM games WHERE (white_id=? OR black_id=?)
        AND status='rated' AND format IN ${sqlCategory} ORDER BY ended DESC,id DESC LIMIT 50`).all(id,id,id,id).reverse();
      progress[c]=rows.length?[{at:rows[0].ended,rating:rows[0].before},...rows.map(r=>({at:r.ended,rating:r.after}))]:[];
    }
    return {profile:profile(id),privacy:privacy(id),friends:friends(id),challenges:challengeList(id),progress,recent:history(id,0).games.slice(0,8)};
  }
  function sessionLive(id,key){
    return !!db.prepare(`SELECT 1 FROM tokens t JOIN accounts a ON a.id=t.account_id
      WHERE t.account_id=? AND t.token_hash=? AND t.expires>? AND t.scope='player' AND a.verified_at IS NOT NULL`).get(id,key,now());
  }
  return {sessionLive,touch,forget,privacy,setPrivacy,search,leaderboard,viewProfile,headToHead,publicGame,dashboard,friend,challenge,removeConnections};
}
module.exports={openSocial};
