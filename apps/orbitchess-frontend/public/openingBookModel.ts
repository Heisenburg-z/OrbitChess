import {Chess} from 'chess.js';
import {positionKey,MAX_OPENING_PLIES,type OpeningLine} from './openingModel';

export type OpeningBookIndex=ReadonlyMap<string,ReadonlySet<string>>;
export const BOOK_COLOR='#c8a9ff';
const startFen=new Chess().fen();
const noBook:ReadonlySet<number>=new Set<number>();
export function standardOpeningStart(initialFen?:string){
 if(initialFen===undefined)return true;
 try{return new Chess(initialFen).fen()===startFen;}catch{return false;}
}
/** The generated index includes the move number (1-based ply). This prevents
 * returning to the starting position after a repetition from earning a book
 * badge later in the game. Typical equal-depth transpositions still match. */
export const bookPositionKey=(fen:string,ply:number)=>positionKey(fen)+' '+ply;
export function decodeOpeningBook(raw:unknown):OpeningBookIndex|null{
 if(!Array.isArray(raw)||!raw.length||raw.length>100_000)return null;
 const index=new Map<string,ReadonlySet<string>>();
 for(const entry of raw){
  if(!Array.isArray(entry)||entry.length!==2||typeof entry[0]!=='string'||entry[0].length>120||entry[0].split(' ').length!==5||!Array.isArray(entry[1])||!entry[1].length||entry[1].length>256||entry[1].some((san:unknown)=>typeof san!=='string'||!san||san.length>12)||index.has(entry[0]))return null;
  index.set(entry[0],new Set(entry[1]));
 }
 return index;
}
export type OpeningBookTrace={bookPlies:ReadonlySet<number>;openingAt:(ply:number)=>OpeningLine|undefined;eligible:boolean};
export function traceOpeningBook(moves:readonly string[],named:ReadonlyMap<string,OpeningLine>,book:OpeningBookIndex|null,initialFen?:string):OpeningBookTrace{
 const eligible=standardOpeningStart(initialFen);
 if(!eligible)return {bookPlies:noBook,openingAt:()=>undefined,eligible:false};
 const board=new Chess(),bookPlies=new Set<number>(),openings:(OpeningLine|undefined)[]=[undefined];let latest:OpeningLine|undefined;
 for(let i=0;i<Math.min(moves.length,MAX_OPENING_PLIES);i++){
  try{
   const key=bookPositionKey(board.fen(),i+1),move=board.move(moves[i]);
   if(book?.get(key)?.has(move.san))bookPlies.add(i+1);
   latest=named.get(positionKey(board.fen()))??latest;openings.push(latest);
  }catch{break;}
 }
 return {bookPlies,openingAt:ply=>Number.isInteger(ply)&&ply>=0?openings[Math.min(ply,openings.length-1)]:undefined,eligible:true};
}
/** Mark all parent-first study nodes, including alternatives, in one bounded
 * traversal. Only their actual played legal edges are considered. */
export function markStudyBookNodes(nodes:readonly {parent:number;san:string}[],initialFen:string,book:OpeningBookIndex|null):ReadonlySet<number>{
 if(!book||!standardOpeningStart(initialFen))return noBook;
 const marked=new Set<number>(),depths=[0],fens:(string|undefined)[]=[startFen];
 for(let id=1;id<nodes.length;id++){
  const node=nodes[id],parent=node.parent,fen=fens[parent],depth=(depths[parent]??MAX_OPENING_PLIES)+1;
  depths[id]=depth;if(!fen||parent<0||parent>=id||depth>MAX_OPENING_PLIES)continue;
  try{const board=new Chess(fen),move=board.move(node.san);if(book.get(bookPositionKey(fen,depth))?.has(move.san))marked.add(id);fens[id]=board.fen();}catch{/* Malformed branch never earns a badge. */}
 }
 return marked;
}
