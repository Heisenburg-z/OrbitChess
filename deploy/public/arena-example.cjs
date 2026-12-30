'use strict';
// Demonstration only: first legal move, no engine strength or evaluation.
// Run on your own machine, not inside the OrbitChess service.
const {Chess}=require('chess.js');
const base=process.env.ORBIT_ARENA_URL||'http://127.0.0.1:4290';
const key=process.env.ORBIT_ARENA_KEY;
if(!/^oba1_[A-Za-z0-9_-]{43}$/.test(key||'')||!['http://127.0.0.1:4290','https://chess-api.devorbit.co.za'].includes(base)){
 console.error('Set ORBIT_ARENA_KEY and use the local pilot or official HTTPS API.');process.exit(1);
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function api(action,body={}){
 const res=await fetch(base+'/v1/arena/engine/'+action,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(5000)});
 if(!res.ok){const e=new Error('Arena HTTP '+res.status);e.status=res.status;throw e;}
 return res.json();
}
async function main(){
 let joined=false,priorGameId=null;
 for(let tries=0;tries<1800;tries++){
  try{
   const state=await api('status');
   if(state.state==='idle'&&joined){
    if(state.lastGame&&state.lastGame.id!==priorGameId)console.log('Finished:',state.lastGame.result);else console.log('Queue ended. Run again to rejoin.');return;
   }
   if(state.state==='idle'){priorGameId=state.lastGame?.id??null;await api('join',{afterGameId:priorGameId});joined=true;}
   if(state.state==='waiting'){if(!joined)priorGameId=state.lastGame?.id??null;joined=true;}
   if(state.state==='game'){
    const g=state.game;joined=true;
    if(g.result){console.log('Finished:',g.result);return;}
    if(g.turn===g.color){
     const chess=new Chess(g.fen),move=chess.moves({verbose:true})[0];
     if(!move)throw Error('No legal move in active game.');
     const result=await api('move',{gameId:g.id,revision:g.revision,uci:move.from+move.to+(move.promotion||'')});
     if(result.game.result){console.log('Finished:',result.game.result);return;}
    }
   }
   await sleep(1100);
  }catch(e){
   if(e.status===401||e.status===403||e.status===400||e.status===503)throw e;
   // A lost response may have committed. Fetch status, never blindly replay
   // an old move against a different game. Respect per-IP and bot limits.
   await sleep(e.status===429?5000:1500);
  }
 }
 console.log('Example stopped polling; queue lease or move deadline will expire.');
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
