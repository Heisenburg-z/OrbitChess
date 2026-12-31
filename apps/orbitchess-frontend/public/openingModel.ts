import {Chess} from 'chess.js';
import type {Color} from './publicClient';

export type OpeningLine={id:string;eco:string;name:string;moves:string[];fen:string};
export type OpeningBookEntry=[string,string[]];
export type OpeningData={source:string;lines:OpeningLine[];book?:OpeningBookEntry[]};
export type RepertoireEntry={id:string;name:string;eco?:string;color:Color;moves:string[];completed:number;perfect:number;lastPracticed?:number};
export const MAX_OPENING_PLIES=48;
export const MAX_REPERTOIRE=64;
export const positionKey=(fen:string)=>fen.split(' ').slice(0,4).join(' ');
export function replayOpening(moves:readonly string[]){const board=new Chess();for(const san of moves)board.move(san);return board;}
export function openingIndex(lines:OpeningLine[]){
 const index=new Map<string,OpeningLine>();
 for(const line of lines){const existing=index.get(line.fen);if(!existing||line.moves.length<existing.moves.length||line.moves.length===existing.moves.length&&line.name<existing.name)index.set(line.fen,line);}
 return index;
}
/** Match board positions rather than raw SAN prefixes so common transpositions
 * identify correctly. The most recent named position in a played game wins. */
export function identifyOpening(moves:readonly string[],index:Map<string,OpeningLine>):OpeningLine|undefined{
 const board=new Chess();let match:OpeningLine|undefined;
 try{for(const move of moves){board.move(move);const line=index.get(positionKey(board.fen()));if(line)match=line;}}
 catch{/* A malformed input must not crash review. */}return match;
}
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function searchOpenings(lines:OpeningLine[],query:string,volume:string){
 const terms=normalize(query.trim()).split(/\s+/).filter(Boolean);
 return lines.filter(line=>(volume==='all'||line.eco.startsWith(volume))&&terms.every(term=>normalize(line.eco+' '+line.name+' '+line.moves.join(' ')).includes(term)));
}
/** Counts named lines sharing this exact sequence, not played-game frequency. */
export function continuations(lines:OpeningLine[],moves:readonly string[]){
 const result=new Map<string,{san:string;count:number;line:OpeningLine}>();
 for(const line of lines){
  if(line.moves.length<=moves.length||!moves.every((m,i)=>line.moves[i]===m))continue;
  const san=line.moves[moves.length],old=result.get(san);if(old){old.count++;if(line.moves.length<old.line.moves.length)old.line=line;}else result.set(san,{san,count:1,line});
 }
 return [...result.values()].sort((a,b)=>b.count-a.count||a.san.localeCompare(b.san));
}
export function repertoireEntry(moves:readonly string[],color:Color,name:string,eco?:string):RepertoireEntry{
 if(!['w','b'].includes(color)||moves.length<(color==='w'?1:2)||moves.length>MAX_OPENING_PLIES)throw Error('Choose a line with a move for your practice color.');
 if(moves.some(m=>typeof m!=='string'||m.length>12))throw Error('Invalid opening move.');
 replayOpening(moves);
 const clean=name.trim().slice(0,180)||'Custom line';
 return {id:color+':'+moves.join(' '),color,name:clean,eco:eco&&/^[A-E][0-9]{2}$/.test(eco)?eco:undefined,moves:[...moves],completed:0,perfect:0};
}
export function readRepertoire(raw:string|null):RepertoireEntry[]{
 if(!raw||raw.length>100_000)return [];
 try{
  const parsed=JSON.parse(raw);if(!Array.isArray(parsed))return [];
  const result:RepertoireEntry[]=[],ids=new Set<string>();
  for(const value of parsed.slice(0,MAX_REPERTOIRE)){
   try{
    if(!value||!Array.isArray(value.moves)||typeof value.name!=='string')continue;
    const entry=repertoireEntry(value.moves,value.color,value.name,value.eco);if(ids.has(entry.id))continue;ids.add(entry.id);
    const completed=Number.isSafeInteger(value.completed)&&value.completed>=0?Math.min(value.completed,1_000_000):0;
    const perfect=Number.isSafeInteger(value.perfect)&&value.perfect>=0?Math.min(value.perfect,completed):0;
    result.push({...entry,completed,perfect,lastPracticed:Number.isFinite(value.lastPracticed)&&value.lastPracticed>0?value.lastPracticed:undefined});
   }catch{/* Drop corrupt entries individually. */}
  }return result;
 }catch{return [];}
}
export function saveRepertoireEntry(entries:RepertoireEntry[],entry:RepertoireEntry){
 if(entries.some(e=>e.id===entry.id))return entries;
 if(entries.length>=MAX_REPERTOIRE)throw Error('Repertoire is full. Remove a line before saving another.');
 return [...entries,entry];
}
export function completePractice(entries:RepertoireEntry[],id:string,perfect:boolean,now=Date.now()){
 return entries.map(e=>e.id===id?{...e,completed:Math.min(e.completed+1,1_000_000),perfect:Math.min(e.perfect+Number(perfect),1_000_000),lastPracticed:now}:e);
}
export const trainingStart=(entry:RepertoireEntry)=>entry.color==='w'?0:1;
export const playerMoveCount=(entry:RepertoireEntry)=>entry.color==='w'?Math.ceil(entry.moves.length/2):Math.floor(entry.moves.length/2);
export function trainingAdvance(entry:RepertoireEntry,ply:number,san:string){
 if(ply<0||ply>=entry.moves.length||ply%2!==(entry.color==='w'?0:1)||san!==entry.moves[ply])return {correct:false,ply,done:false};
 const next=Math.min(entry.moves.length,ply+2);return {correct:true,ply:next,done:next===entry.moves.length};
}
