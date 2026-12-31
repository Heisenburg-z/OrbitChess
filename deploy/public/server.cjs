'use strict';
const http=require('node:http');
const net=require('node:net');
const {createLobby,LobbyError,tokenPattern,keyOf,FORMATS}=require('./lobby.cjs');
const prodOrigin='https://chess.devorbit.co.za';
const prodHost='chess-api.devorbit.co.za';
const routes=new Set(['/v1/health','/v1/session','/v1/status','/v1/join','/v1/cancel','/v1/move','/v1/resign','/v1/ready','/v1/draw','/v1/premove','/v1/account/register','/v1/account/login','/v1/account/logout','/v1/account/profile','/v1/account/history','/v1/account/game','/v1/account/verify','/v1/account/resend','/v1/chat','/v1/account/unblock','/v1/account/reset-request','/v1/account/reset-password','/v1/account/google-start','/v1/account/google-finish','/v1/players/search','/v1/players/leaderboard','/v1/players/head-to-head','/v1/players/profile','/v1/players/game','/v1/social/dashboard','/v1/social/privacy','/v1/social/country','/v1/social/identity','/v1/social/titles','/v1/social/title-apply','/v1/social/title-withdraw','/v1/social/title-queue','/v1/social/title-decision','/v1/social/friend','/v1/social/challenge']);
const videoRoutes=new Set(['capability','join','status','cancel','leave','ready','move','draw','premove','resign','signal','chat'].map(a=>'/v1/video/'+a));
const botOwnerRoutes=new Set(['list','register','rotate','revoke','history','pgn','visibility'].map(action=>'/v1/arena/owner/'+action));
const botWatchRoutes=new Set(['list','game'].map(action=>'/v1/arena/watch/'+action));
const botEngineRoutes=new Set(['status','join','cancel','move'].map(action=>'/v1/arena/engine/'+action));
function limiter(windowMs,limit,maxKeys=2048,now=Date.now){
  const map=new Map();
  return key=>{
    const time=now();
    for(const [k,v] of map)if(v.until<=time)map.delete(k);
    let v=map.get(key);
    if(!v){if(map.size>=maxKeys)return false;v={until:time+windowMs,count:0};map.set(key,v);}
    if(v.count>=limit)return false;v.count++;return true;
  };
}
function makeServer({origin=prodOrigin,edge='local',accounts=null,lobby=createLobby({accounts}),videoPilot=null,now=Date.now}={}){
  if(![prodOrigin,'http://127.0.0.1:4300'].includes(origin))throw new Error('Invalid frontend origin.');
  if(!['local','cloudflare'].includes(edge))throw new Error('Invalid public ingress mode.');
  if(edge==='cloudflare'&&origin!==prodOrigin)throw new Error('Public ingress requires the production website.');
  const ipRate=limiter(60_000,360,2048,now);
  const videoIpRate=limiter(60_000,360,2048,now),videoAccountRate=limiter(60_000,180,64,now);
  const preflightRate=limiter(60_000,420,2048,now);
  const sessionRate=limiter(60_000,150,512,now);
  // Credential lookup is deliberately before admission to any shared Arena
  // bucket. Exhausting the anonymous or non-game budget must not forfeit a
  // legitimate bot's timed game. Every lane has its own bounded rate map.
  const arenaWatchIpRate=limiter(60_000,150,2048,now),arenaWatchGlobalRate=limiter(60_000,3000,1,now);
  const arenaAnonymousIpRate=limiter(60_000,360,2048,now),arenaAnonymousGlobalRate=limiter(60_000,3000,1,now);
  const arenaPreflightIpRate=limiter(60_000,420,2048,now),arenaPreflightGlobalRate=limiter(60_000,3000,1,now);
  const arenaControlIpRate=limiter(60_000,360,2048,now),arenaControlGlobalRate=limiter(60_000,3000,1,now);
  const arenaOwnerRate=limiter(60_000,120,512,now),arenaCreationRate=limiter(60_000,8,2048,now);
  const arenaBotControlRate=limiter(60_000,30,512,now);
  const arenaBotStatusRate=limiter(60_000,120,512,now),arenaBotMoveRate=limiter(60_000,240,512,now);
  const arenaAnonymousAllowed=ip=>arenaAnonymousIpRate(ip)&&arenaAnonymousGlobalRate('anonymous');
  const arenaControlAllowed=ip=>arenaControlIpRate(ip)&&arenaControlGlobalRate('control');
  const creationRate=limiter(60_000,8,2048,now);
  const credentialRate=limiter(60_000,8,2048,now),handleRate=limiter(60_000,8,2048,now);
  function ipOf(req,host){
    if(host===prodHost){
      // Only use this header behind a Cloudflare Tunnel to the loopback-only
      // listener. Never trust client-supplied X-Forwarded-For.
      if(edge!=='cloudflare')return null;
      const ip=req.headers['cf-connecting-ip'];
      return typeof ip==='string'&&net.isIP(ip)?ip:null;
    }
    if(!['127.0.0.1:4290','localhost:4290'].includes(host))return null;
    return req.socket.remoteAddress||'local';
  }
  const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Max-Age':'600','Vary':'Origin'};
  function json(res,status,value,allow=false){
    if(res.headersSent)return;
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(allow?cors:{})});
    res.end(JSON.stringify(value));
  }
  async function parse(req,limit=1024){
    if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new LobbyError('JSON required.',415);
    if(Number(req.headers['content-length']||0)>limit)throw new LobbyError('Request too large.',413);
    let size=0;const chunks=[];
    for await(const chunk of req){size+=chunk.length;if(size>limit)throw new LobbyError('Request too large.',413);chunks.push(chunk);}
    try{const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value;}
    catch{throw new LobbyError('Invalid request.');}
  }
  const server=http.createServer(async(req,res)=>{
    const allow=req.headers.origin===origin;
    const host=req.headers.host||'';
    const ip=ipOf(req,host);
    if(!ip){json(res,403,{error:'Unknown ingress.'},allow);return;}
    const route=req.url;
    if(!routes.has(route)&&!botOwnerRoutes.has(route)&&!botEngineRoutes.has(route)&&!botWatchRoutes.has(route)&&!videoRoutes.has(route)){json(res,404,{error:'Not found.'},allow);return;}
    // Local no-Origin health is for the operator's loopback curl only.
    const health=route==='/v1/health'&&req.method==='GET';
    const localHealth=health&&!req.headers.origin&&host!==prodHost;
    const watch=botWatchRoutes.has(route),engine=botEngineRoutes.has(route),arenaRoute=engine||botOwnerRoutes.has(route);
    // Only machine endpoints accept no Origin. Human endpoints retain the exact
    // existing origin restriction. Engine keys cannot be used as human tokens.
    if(engine&&req.headers.origin!==undefined){json(res,403,{error:'Use a server-side bot client.'});return;}
    if(!allow&&!localHealth&&!engine){json(res,403,{error:'This website is not allowed.'});return;}
    // Arena POST admission occurs after authentication below. OPTIONS and
    // incorrect methods cannot borrow any authenticated or human capacity.
    const withinRate=watch?arenaWatchIpRate(ip)&&arenaWatchGlobalRate('watch'):arenaRoute?(req.method==='POST'||(req.method==='OPTIONS'&&!engine?arenaPreflightIpRate(ip)&&arenaPreflightGlobalRate('preflight'):arenaAnonymousAllowed(ip))):videoRoutes.has(route)?videoIpRate(ip):(req.method==='OPTIONS'?preflightRate:ipRate)(ip);
    if(!withinRate){json(res,429,{error:'Too many requests. Try again shortly.'},allow);return;}
    if(req.method==='OPTIONS'&&!engine){res.writeHead(204,cors);res.end();return;}
    if(health){json(res,200,{publicPlay:true,version:1,formats:Object.keys(FORMATS).filter(f=>f!=='untimed'),draw:true,premove:true,premoveRaceSafe:true,gameIdRequired:true,accounts:!!accounts,ranked:!!accounts,social:false,videoPilot:!!videoPilot,rankedChat:!!accounts?.safety,playerDirectory:!!accounts?.social,leaderboards:!!accounts?.social,headToHead:!!accounts?.social,botArena:!!accounts?.botArena,botArenaSpectators:!!accounts?.botArena?.watch,playerFriends:!!accounts?.social,emailVerification:true,mailConfigured:!!accounts?.mailConfigured,passwordRecovery:!!accounts?.authSecurity?.passwordRecovery,emailLogin:!!accounts,signupPublicProfiles:!!accounts,profilePersonalization:!!accounts?.setIdentity,verifiedTitles:!!accounts?.titles?.enabled,matchHistoryIdentities:!!accounts,googleSignIn:!!accounts?.authSecurity?.googleConfigured},allow);return;}
    if(req.method!=='POST'){json(res,405,{error:'Method not allowed.'},allow);return;}
    try{
      if(route==='/v1/health')throw new LobbyError('Method not allowed.',405);
      if(route==='/v1/session'){
        if(!creationRate(ip))throw new LobbyError('Too many new sessions. Wait a minute.',429);
        await parse(req);json(res,200,lobby.createSession(),allow);return;
      }
      const header=req.headers.authorization||'',token=header.startsWith('Bearer ')?header.slice(7):'';
      if(videoRoutes.has(route)){
        if(!videoPilot||!accounts)throw new LobbyError('The video chess pilot is not enabled.',503);
        const accountId=accounts.authenticate(token);
        if(!accountId)throw new LobbyError('Sign in to a verified account.',401);
        const action=route.split('/').pop();
        if(action!=='capability'&&!videoPilot.eligible(accountId))throw new LobbyError('Video chess is restricted to approved verified adult testers.',403);
        if(videoPilot.eligible(accountId)&&!videoAccountRate(accountId))throw new LobbyError('Video request limit reached.',429);
        const body=await parse(req,action==='signal'?20000:1024);
        if(accounts.authenticate(token)!==accountId)throw new LobbyError('Sign in again.',401);
        json(res,200,videoPilot.command(accountId,token,action,body),allow);return;
      }
      if(watch){
        if(!accounts?.botArena)throw new LobbyError('Bot Arena pilot is not enabled.',503);
        const identity=token?accounts.authenticate(token):null;
        if(token&&!identity)throw new LobbyError('Sign in again.',401);
        const body=await parse(req,1024);
        if(token&&accounts.authenticate(token)!==identity)throw new LobbyError('Credential expired.',401);
        res.setHeader('Cache-Control','no-store');
        json(res,200,accounts.botArena.watch(identity,route.split('/').pop(),body),allow);return;
      }
      if(arenaRoute){
        const arena=accounts?.botArena;
        if(!arena){
          if(!arenaAnonymousAllowed(ip))throw new LobbyError('Arena request limit reached.',429);
          throw new LobbyError('Bot Arena pilot is not enabled.',503);
        }
        const action=route.split('/').pop();
        const identity=engine?arena.auth(token):accounts.authenticate(token);
        if(!identity){
          if(!arenaAnonymousAllowed(ip))throw new LobbyError('Arena request limit reached.',429);
          throw new LobbyError(engine?'Invalid bot key.':'Sign in again.',401);
        }
        // Move and status traffic have separate per-bot budgets, with no
        // shared IP/global gate: another bot, an owner, or even this bot's
        // polling cannot use its reserved move capacity. Authentication and
        // the normal body/game/turn/legal-move checks still apply.
        const admitted=engine&&action==='move'?arenaBotMoveRate(identity):
          engine&&action==='status'?arenaBotStatusRate(identity):
          arenaControlAllowed(ip)&&(engine?arenaBotControlRate(identity):arenaOwnerRate(identity));
        if(!admitted)throw new LobbyError('Arena request limit reached.',429);
        if(!engine&&['register','rotate','revoke'].includes(action)&&!arenaCreationRate(ip))throw new LobbyError('Try again in a minute.',429);
        const body=await parse(req);
        // A key can be rotated while an HTTP body is arriving.
        if((engine?arena.auth(token):accounts.authenticate(token))!==identity)throw new LobbyError('Credential expired.',401);
        json(res,200,engine?arena.command(identity,action,body):arena.manage(identity,action,body),allow);return;
      }
      if(route.startsWith('/v1/players/')||route.startsWith('/v1/social/')){
        if(!accounts?.social)throw new LobbyError('Player services are still updating.',503);
        const accountId=token?accounts.authenticate(token):null;
        if(token&&!accountId)throw new LobbyError('Sign in again.',401);
        if(route.startsWith('/v1/social/')&&!accountId)throw new LobbyError('Sign in again.',401);
        if(accountId&&!sessionRate(keyOf(token)))throw new LobbyError('Too many requests. Try again shortly.',429);
        const body=await parse(req),social=accounts.social;
        if(accountId&&accounts.authenticate(token)!==accountId)throw new LobbyError('Sign in again.',401);
        if(accountId)social.touch(accountId);
        let value;
        if(route==='/v1/players/search')value=social.search(accountId,body);
        else if(route==='/v1/players/leaderboard')value=social.leaderboard(accountId,body);
        else if(route==='/v1/players/head-to-head')value=social.headToHead(accountId,body);
        else if(route==='/v1/players/profile')value=social.viewProfile(accountId,body);
        else if(route==='/v1/players/game')value=social.publicGame(accountId,body);
        else if(route==='/v1/social/dashboard')value={...social.dashboard(accountId),friendlyGame:lobby.getFriendGame(accountId)};
        else if(route==='/v1/social/privacy')value=social.setPrivacy(accountId,body);
        else if(route==='/v1/social/country')value=accounts.setCountry(accountId,body);
        else if(route==='/v1/social/identity')value=accounts.setIdentity(accountId,body);
        else if(route==='/v1/social/titles')value=accounts.titles.own(accountId);
        else if(route==='/v1/social/title-apply')value=accounts.titles.apply(accountId,body);
        else if(route==='/v1/social/title-withdraw')value=accounts.titles.withdraw(accountId,body);
        else if(route==='/v1/social/title-queue')value=accounts.titles.queue(accountId,body);
        else if(route==='/v1/social/title-decision')value=accounts.titles.decide(accountId,body);
        else if(route==='/v1/social/friend')value=social.friend(accountId,body);
        else if(route==='/v1/social/challenge'){
          if(body.action==='send'||body.action==='accept')lobby.attachAccount(token,accountId);
          value=social.challenge(accountId,body,(from,to,format)=>lobby.friendGame(from,to,format));
        }
        json(res,200,value,allow);return;
      }
      if(route.startsWith('/v1/account/')){
        if(!accounts)throw new LobbyError('Player accounts are not available yet. Guest play is still available.',503);
        const action=route.slice('/v1/account/'.length);
        if(['reset-request','reset-password','google-start','google-finish'].includes(action)){
          if(!accounts.authSecurity)throw new LobbyError('Account security upgrade is not available yet.',503);
          if(!credentialRate(ip))throw new LobbyError('Too many account security requests. Wait a minute.',429);
          const body=await parse(req,action==='google-finish'?4096:1024);
          const id=accounts.authenticate(token);
          let result;
          if(action==='reset-request')result=accounts.authSecurity.requestReset(body);
          else if(action==='reset-password')result=await accounts.authSecurity.resetPassword(body);
          else if(action==='google-start')result=await accounts.authSecurity.startGoogle(body,id,token);
          else result=await accounts.authSecurity.finishGoogle(body,id,token);
          json(res,200,result,allow);return;
        }
        if(action==='register'||action==='login'){
          if(!credentialRate(ip))throw new LobbyError('Too many sign-in attempts. Wait a minute.',429);
          const body=await parse(req),handle=typeof body.handle==='string'?body.handle.trim().toLowerCase().slice(0,action==='login'?254:24):'';
          if(!handleRate(handle))throw new LobbyError('Too many sign-in attempts. Wait a minute.',429);
          json(res,200,await accounts[action](body),allow);return;
        }
        if(action==='verify'||action==='resend'){
          const pending=accounts.authenticatePending(token);
          if(!pending)throw new LobbyError('Verification session expired. Sign in again.',401);
          if(!sessionRate(keyOf(token)))throw new LobbyError('Too many verification attempts. Try again shortly.',429);
          const body=await parse(req);
          json(res,200,action==='verify'?accounts.verify(pending,body):await accounts.resend(pending,body),allow);
          return;
        }
        const accountId=accounts.authenticate(token);
        if(!accountId)throw new LobbyError('Sign in again.',401);
        if(!sessionRate(keyOf(token)))throw new LobbyError('Too many requests. Try again shortly.',429);
        accounts.social?.touch(accountId);
        const body=await parse(req);
        if(action==='profile')json(res,200,accounts.profile(accountId),allow);
        else if(action==='history')json(res,200,accounts.history(accountId,body.offset??0),allow);
        else if(action==='game')json(res,200,accounts.game(accountId,body.id),allow);
        else if(action==='unblock')json(res,200,accounts.safety.unblock(accountId,body.handle),allow);
        else if(action==='logout'){
          lobby.signOutAccount(token,accountId);videoPilot?.stopAccount(accountId);accounts.social?.forget(accountId);accounts.logout(token);json(res,200,{signedOut:true},allow);
        }
        return;
      }
      if(!tokenPattern.test(token))throw new LobbyError('Session expired. Start a new game.',401);
      const kind=lobby.accountOf(token);
      if(kind!==null){
        const accountId=accounts?.authenticate(token);
        if(!accountId)throw new LobbyError('Session expired. Sign in or start a guest game.',401);
        accounts.social?.touch(accountId);
        lobby.attachAccount(token,accountId);
      }else if(!lobby.hasSession(token))throw new LobbyError('Session expired. Start a new game.',401);
      if(!sessionRate(keyOf(token)))throw new LobbyError('Too many requests. Try again shortly.',429);
      const body=await parse(req);
      const action=route.slice('/v1/'.length);
      if(action==='chat'&&!accounts?.authenticate(token))throw new LobbyError('Chat is for verified ranked players only.',403);
      json(res,200,lobby[action](token,body),allow);
    }catch(e){
      if(e instanceof LobbyError)json(res,e.status,{error:e.message},allow);
      else json(res,500,{error:'The game server had a problem. Please retry.'},allow);
    }
  });
  server.requestTimeout=10_000;server.headersTimeout=5_000;server.keepAliveTimeout=4_000;server.maxHeadersCount=30;server.maxConnections=192;
  const timer=setInterval(()=>{lobby.sweep();try{accounts?.botArena?.sweep();}catch{/* arena storage must not interrupt human play */}try{videoPilot?.sweep();}catch{/* video pilot must not interrupt human play */}},5000);timer.unref();
  server.on('close',()=>clearInterval(timer));
  return server;
}
if(require.main===module){
  const origin=process.env.ORBIT_PUBLIC_FRONTEND_ORIGIN||prodOrigin;
  const edge=process.env.ORBIT_PUBLIC_EDGE||'local';
  // Container is unprivileged. Compose publishes only to the host loopback.
  let accounts=null;
  if(process.env.ORBIT_ACCOUNTS_DB){
    try{process.umask(0o077);const mail=require('./mail.cjs'),sender=mail.loadMailer();accounts=require('./accounts.cjs').openAccounts(process.env.ORBIT_ACCOUNTS_DB,{sendVerificationMail:sender?sender.send:null,sendResetMail:sender?sender.sendReset:null,google:require('./google-auth.cjs').loadGoogle(),verificationKey:mail.loadVerificationKey(),botArenaEnabled:process.env.ORBIT_BOT_ARENA==='1',titleModeratorIds:require('./verified-titles.cjs').parseModerators(process.env.ORBIT_TITLE_MODERATOR_IDS),sendTitleNotification:sender?mail.titleNotification(sender,process.env.ORBIT_TITLE_REVIEWER_EMAIL):null});}
    catch(e){console.error('OrbitChess accounts unavailable; guest lobby remains active.',e.message);}
  }
  const video=require('./video.cjs');const videoPilot=video.createVideoPilot({accounts,config:video.loadVideoConfig()});
  const server=makeServer({origin,edge,accounts,videoPilot});if(accounts)server.on('close',()=>accounts.close());server.listen(4290,'0.0.0.0',()=>console.log('OrbitChess public casual game service listening on port 4290; host publication must stay loopback.'));
}
module.exports={makeServer,limiter};
