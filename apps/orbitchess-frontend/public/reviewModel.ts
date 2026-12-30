import {Chess} from 'chess.js';
import type {Color} from './publicClient';

export type Evaluation={depth:number;kind:'cp'|'mate';score:number;best?:string;bestUci?:string;pv?:string[];pvUci?:string[]};
export type MoveGrade='Brilliant candidate'|'Best'|'Excellent'|'Good'|'Inaccuracy'|'Mistake'|'Blunder';
export type ReviewMove={grade:MoveGrade;symbol:string;loss:number;explanation:string;best?:string};
export type ReviewData={evaluations:Record<number,Evaluation>;grades:Record<number,ReviewMove>};
export const emptyReview=():ReviewData=>({evaluations:{},grades:{}});
export function replay(moves:string[],ply:number){const chess=new Chess();for(const move of moves.slice(0,ply))chess.move(move);return chess;}
/** Start exploration at the final position, or immediately before a terminal move. */
export function initialExplorationPly(moves:string[]){
  return moves.length>0&&replay(moves,moves.length).isGameOver()?moves.length-1:moves.length;
}
export function parseInfo(line:string,turn:Color):Evaluation|null{
  const depth=line.match(/\bdepth (\d+)/),score=line.match(/\bscore (cp|mate) (-?\d+)/);
  if(!depth||!score||/\b(?:lowerbound|upperbound)\b/.test(line))return null;
  const n=Number(score[2]);const pv=line.match(/\bpv ((?:[a-h][1-8][a-h][1-8][qrbn]?(?: |$))+)/);
  return {depth:Number(depth[1]),kind:score[1] as 'cp'|'mate',score:turn==='w'?n:-n,pvUci:pv?.[1].trim().split(/ +/)};
}
export function formatEval(e:Evaluation){return e.kind==='mate'?(e.score>=0?'White':'Black')+(e.depth===0?' wins':' mate in '+Math.abs(e.score)):(e.score>=0?'+':'')+(e.score/100).toFixed(2);}
export function expectedWhite(e:Evaluation){return e.kind==='mate'?(e.score>=0?1:0):1/(1+Math.exp(-e.score/250));}
export function terminalEvaluation(chess:Chess):Evaluation|null{
  if(chess.isCheckmate())return {depth:0,kind:'mate',score:chess.turn()==='w'?-1:1};
  return chess.isDraw()?{depth:0,kind:'cp',score:0}:null;
}
export function toSan(fen:string,uci:string[]){
  const board=new Chess(fen);const result:string[]=[];
  for(const m of uci){try{result.push(board.move({from:m.slice(0,2),to:m.slice(2,4),...(m[4]?{promotion:m[4]}:{})}).san);}catch{break;}}
  return result;
}
const value:Record<string,number>={p:1,n:3,b:3,r:5,q:9,k:0};
/** Transparent, conservative estimate, not a proprietary rating. A candidate
 * requires an engine-best move offering material to the engine's best reply. */
export function classifyMove(before:Evaluation,after:Evaluation,fen:string,playedSan:string):ReviewMove{
  const board=new Chess(fen),side=board.turn(),played=board.move(playedSan);
  const loss=Math.max(0,(expectedWhite(before)-expectedWhite(after))*(side==='w'?1:-1));
  const best=before.bestUci===played.lan;
  const afterReply=after.bestUci;
  let sacrifice=false;
  if(best&&before.depth>=10&&after.depth>=10&&loss<=.015&&afterReply&&afterReply.slice(2,4)===played.to){
    const mover=side==='w'?expectedWhite(after):1-expectedWhite(after);
    try{
      const reply=board.move({from:afterReply.slice(0,2),to:afterReply.slice(2,4),...(afterReply[4]?{promotion:afterReply[4]}:{})});
      sacrifice=!!reply.captured&&reply.captured===played.piece&&value[played.piece]-(played.captured?value[played.captured]:0)>=2&&mover>=.46&&mover<.95;
    }catch{/* not a verified capture */}
  }
  let grade:MoveGrade,symbol:string,explanation:string;
  if(sacrifice){grade='Brilliant candidate';symbol='!!';explanation='Stockfish prefers this move even though its best reply takes offered material. A promising sacrifice; confirm at greater depth.';}
  else if(best&&loss<=.06){grade='Best';symbol='★';explanation='Matches Stockfish’s preferred move at this search depth.';}
  else if(loss<=.025){grade='Excellent';symbol='✓';explanation='Keeps nearly all of the estimated position advantage.';}
  else if(loss<=.07){grade='Good';symbol='·';explanation='A playable move with a small estimated loss.';}
  else if(loss<=.15){grade='Inaccuracy';symbol='?!';explanation='Gives up a noticeable part of the position advantage.';}
  else if(loss<=.30){grade='Mistake';symbol='?';explanation='Concedes a substantial part of the estimated advantage.';}
  else{grade='Blunder';symbol='??';explanation='Causes a major swing against the player who moved.';}
  return {grade,symbol,loss,explanation,best:before.best};
}
export function buildReview(moves:string[],evaluations:Record<number,Evaluation>):ReviewData{
 const grades:Record<number,ReviewMove>={},board=new Chess();
 for(let i=0;i<moves.length;i++){
   if(evaluations[i]&&evaluations[i+1])grades[i+1]=classifyMove(evaluations[i],evaluations[i+1],board.fen(),moves[i]);
   board.move(moves[i]);
 }
 return {evaluations,grades};
}
export function gradeClass(grade:MoveGrade){return grade.toLowerCase().replace(/ /g,'-');}

/** Independent OrbitChess estimates. These describe Stockfish's estimated
 * evaluation retention, not a player's skill, opponent-relative performance,
 * or an official rating. Only pairs of analyzed positions contribute. */
export type SideEstimate={analyzed:number;total:number;accuracy:number|null;performance:number|null};
export function estimateGame(moves:number,evaluations:ReviewData['evaluations']):Record<Color,SideEstimate>{
  const stats={w:{analyzed:0,total:Math.ceil(moves/2),sum:0},b:{analyzed:0,total:Math.floor(moves/2),sum:0}};
  for(let ply=1;ply<=moves;ply++){
    const before=evaluations[ply-1],after=evaluations[ply];
    if(!before||!after||!Number.isFinite(before.score)||!Number.isFinite(after.score))continue;
    const side=ply%2===1?'w':'b';
    const loss=Math.max(0,Math.min(1,(expectedWhite(before)-expectedWhite(after))*(side==='w'?1:-1)));
    stats[side].sum+=100*Math.exp(-3*loss);
    stats[side].analyzed++;
  }
  function summarize(side:Color):SideEstimate{
    const {analyzed,total,sum}=stats[side];
    const mean=analyzed>0?sum/analyzed:null;
    const accuracy=mean===null?null:Math.max(0,Math.min(100,Math.round(mean*10)/10));
    // An illustrative, bounded, deliberately nonlinear rating-like scale.
    // No population calibration exists; do not calculate for a partial review
    // or a tiny sample that would inflate the estimate.
    const performance=mean!==null&&analyzed===total&&analyzed>=5
      ? Math.round((400+2400*Math.pow(mean/100,4))/50)*50:null;
    return {analyzed,total,accuracy,performance};
  }
  return {w:summarize('w'),b:summarize('b')};
}
