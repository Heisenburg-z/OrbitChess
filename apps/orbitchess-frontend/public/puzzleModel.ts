import {Chess} from 'chess.js';
import type {Puzzle,Theme} from './puzzleData';

export type Difficulty='all'|'beginner'|'intermediate'|'advanced';
export type PuzzleSession={line:string[];status:'playing'|'solved'|'revealed';mistakes:number;hints:number};
export type Progress={daily:string[];training:string[]};
export const blankProgress=():Progress=>({daily:[],training:[]});
export const blankSession=():PuzzleSession=>({line:[],status:'playing',mistakes:0,hints:0});
export const themeInfo:Record<Theme,{label:string;description:string}>={
  mateIn1:{label:'Mate in one',description:'Find a move that attacks the king with no legal escape.'},
  mateIn2:{label:'Mate in two',description:'Force a reply, then deliver checkmate.'},
  fork:{label:'Fork',description:'One piece creates two threats at once, often winning material.'},
  pin:{label:'Pin',description:'Exploit a piece that cannot move safely because of what lies behind it.'},
  skewer:{label:'Skewer',description:'Attack a valuable piece so it moves and exposes the piece behind it.'},
  discoveredAttack:{label:'Discovered attack',description:'Move a piece to uncover a threat from another piece.'},
  promotion:{label:'Promotion',description:'Use the threat of a pawn reaching the last rank to gain an advantage.'},
  endgame:{label:'Endgame',description:'Use accurate play in a simplified position to create or convert an advantage.'},
};
export const utcDay=(date:Date=new Date())=>date.toISOString().slice(0,10);
const DAY=86_400_000;
export function dailyPuzzle(pool:readonly Puzzle[],day:string):Puzzle {
  if(!pool.length)throw Error('No puzzles are available.');
  const days=Math.floor(Date.parse(day+'T00:00:00Z')/DAY);
  const index=Number.isFinite(days)?((days%pool.length)+pool.length)%pool.length:0;
  return pool[index];
}
export function difficulty(rating:number):Exclude<Difficulty,'all'>{return rating<1200?'beginner':rating<1700?'intermediate':'advanced';}
export function filteredPuzzles(pool:readonly Puzzle[],theme:Theme|'all',level:Difficulty){
  return pool.filter(p=>(theme==='all'||p.theme===theme)&&(level==='all'||difficulty(p.rating)===level));
}
export function playUci(chess:Chess,uci:string){
  return chess.move({from:uci.slice(0,2),to:uci.slice(2,4),...(uci.length===5?{promotion:uci[4]}:{})});
}
export function puzzlePosition(puzzle:Puzzle,line:readonly string[]=[]){
  const chess=new Chess(puzzle.fen);
  playUci(chess,puzzle.moves[0]);
  for(const move of line)playUci(chess,move);
  return chess;
}
export function solutionSan(puzzle:Puzzle,line:readonly string[]=puzzle.moves.slice(1)){
  const chess=puzzlePosition(puzzle);
  return line.map(move=>playUci(chess,move).san);
}
export function expectedMove(puzzle:Puzzle,state:PuzzleSession):string|null {
  return state.status==='playing'?puzzle.moves[state.line.length+1]??null:null;
}
export function attempt(puzzle:Puzzle,state:PuzzleSession,uci:string):{state:PuzzleSession;result:'correct'|'wrong'|'illegal'|'finished'}{
  if(state.status!=='playing')return {state,result:'finished'};
  if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci))return {state,result:'illegal'};
  const chess=puzzlePosition(puzzle,state.line);
  try{playUci(chess,uci);}catch{return {state,result:'illegal'};}
  // Lichess explicitly allows any legal checkmate for mate-in-one puzzles.
  if(puzzle.theme==='mateIn1'&&chess.isCheckmate())return {state:{...state,line:[...state.line,uci],status:'solved'},result:'correct'};
  if(uci!==expectedMove(puzzle,state))return {state:{...state,mistakes:state.mistakes+1},result:'wrong'};
  const line=[...state.line,uci];
  const reply=puzzle.moves[line.length+1];
  if(reply){playUci(chess,reply);line.push(reply);}
  return {state:{...state,line,status:line.length===puzzle.moves.length-1?'solved':'playing'},result:'correct'};
}
export function reveal(puzzle:Puzzle,state:PuzzleSession):PuzzleSession{
  return state.status==='playing'?{...state,line:puzzle.moves.slice(1),status:'revealed'}:state;
}
const dayPattern=/^\d{4}-\d{2}-\d{2}$/;
const isDay=(s:unknown):s is string=>typeof s==='string'&&dayPattern.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&utcDay(new Date(s+'T00:00:00Z'))===s;
function validId(s:unknown):s is string{return typeof s==='string'&&/^[A-Za-z0-9]{5}$/.test(s);}
export function parseProgress(raw:string|null):Progress {
  try{
    const p=JSON.parse(raw||'null');
    if(!p||typeof p!=='object')return blankProgress();
    return {
      daily:Array.isArray(p.daily)?[...new Set<string>(p.daily.filter(isDay))].sort().slice(-400):[],
      training:Array.isArray(p.training)?[...new Set<string>(p.training.filter(validId))].slice(-1000):[],
    };
  }catch{return blankProgress();}
}
export function recordSolved(progress:Progress,day:string|null,puzzleId:string):Progress{
  return day!==null
    ?{...progress,daily:[...new Set([...progress.daily,day].filter(isDay))].sort().slice(-400)}
    :{...progress,training:[...new Set([...progress.training,puzzleId].filter(validId))].slice(-1000)};
}
export function currentStreak(progress:Progress,day:string):number {
  const dates=new Set(progress.daily);
  let time=Date.parse(day+'T00:00:00Z'),count=0;
  if(!Number.isFinite(time))return 0;
  if(!dates.has(day))time-=DAY;
  while(dates.has(utcDay(new Date(time)))){count++;time-=DAY;}
  return count;
}
export function nextTraining(pool:readonly Puzzle[],current:string|undefined,progress:Progress,avoid?:string):Puzzle|undefined{
  if(!pool.length)return undefined;
  const filtered=pool.filter(p=>p.id!==avoid);
  const candidates=filtered.length?filtered:pool;
  const index=candidates.findIndex(p=>p.id===current);
  const ordered=[...candidates.slice(index+1),...candidates.slice(0,index+1)];
  return ordered.find(p=>p.id!==current&&!progress.training.includes(p.id))
    ??ordered.find(p=>p.id!==current)??ordered[0];
}
