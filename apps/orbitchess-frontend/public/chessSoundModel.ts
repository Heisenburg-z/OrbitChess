export type ChessCue='move'|'capture'|'check'|'checkmate';
export function cueForSan(san:string):ChessCue{
 return san.includes('#')?'checkmate':san.includes('+')?'check':san.includes('x')?'capture':'move';
}
export type SoundCursor={id:string;moves:string[]}|null;
/** Do not replay old history on reload/review and do not replay sounds for
 * repeated status responses. If a reconnect catches up, play only the final
 * two confirmed moves to avoid a burst of stale sounds. */
export function nextChessCues(previous:SoundCursor,id:string|null,moves:readonly string[],live:boolean){
 const cursor=id&&live?{id,moves:[...moves]}:null;
 if(!cursor||!previous||previous.id!==id||moves.length<=previous.moves.length||previous.moves.some((m,i)=>m!==moves[i]))return {cursor,cues:[] as ChessCue[]};
 return {cursor,cues:moves.slice(Math.max(previous.moves.length,moves.length-2)).map(cueForSan)};
}
