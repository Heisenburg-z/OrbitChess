import type {Game,SavedGameDetail} from './publicClient';
export type ResultTone='win'|'loss'|'draw'|'neutral';
export function gameResult(game:Game):{tone:ResultTone;heading:string;reason:string;score:string}{
 const r=game.result;
 if(!r)return {tone:'neutral',heading:'Game in progress',reason:'',score:'—'};
 if(['server-restart','not-ready','time-limit','move-limit'].includes(r.reason)||r.reason==='disconnected'&&r.winner===null)return {tone:'neutral',heading:'Game ended',reason:r.reason==='server-restart'?'Server restarted':r.reason==='not-ready'?'Players not ready':'No rated result',score:'—'};
 const reason={checkmate:'Checkmate',draw:'Draw',resigned:'Resignation',disconnected:'Connection timeout',timeout:'Time expired',agreement:'Draw agreed'}[r.reason as 'checkmate'|'draw'|'resigned'|'disconnected'|'timeout'|'agreement']??'Game completed';
 return {tone:r.winner===null?'draw':r.winner===game.color?'win':'loss',heading:r.winner===null?'Draw':r.winner===game.color?'Victory!':'Defeat',reason,score:r.winner===null?'½ – ½':r.winner==='w'?'1 – 0':'0 – 1'};
}
/** Only persisted participant history supplies official rating changes. Never
 * estimate from live/current Elo, result color, or a spectator's profile. */
export function savedRating(gameId:string,record:SavedGameDetail|null){
 if(!record||record.id!==gameId||record.status!=='rated')return null;
 const {ratingBefore:before,ratingAfter:after,ratingChange:change}=record;
 if(before===null||after===null||change===null||![before,after,change].every(Number.isSafeInteger)||after-before!==change)return null;
 return {before,after,change};
}
