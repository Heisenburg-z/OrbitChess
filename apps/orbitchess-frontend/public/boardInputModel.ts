import {Chess,type Square} from 'chess.js';
import type {Game} from './publicClient';
export type BoardMove={from:Square;to:Square;promotion?:'q'|'r'|'b'|'n'};
export type PremoveIntent=BoardMove&{gameId:string;ply:number;revision:number};
export type MovePreview={gameId:string;ply:number;fen:string;san:string;move:BoardMove};

/** Local visual feedback only. All submitted moves still require a server
 * game ID, revision, legal move and clock check. */
export function previewMove(game:Game,move:BoardMove):MovePreview|null{
 if(game.result||game.turn!==game.color||game.clock&&!game.clock.running)return null;
 try{const board=new Chess(game.fen);const played=board.move(move);return {gameId:game.id,ply:game.moves.length+1,fen:board.fen(),san:played.san,move};}catch{return null;}
}
export function moveConfirmed(preview:MovePreview,game:Game){
 return game.id===preview.gameId&&game.moves.length>=preview.ply&&game.moves[preview.ply-1]===preview.san;
}
/** A buffered premove may be sent only while it still refers to the exact
 * observed opponent turn or its immediate completion. Never target a later
 * game or replay a request that was already sent. */
export function canSendBuffered(intent:PremoveIntent,game:Game){
 return !game.result&&game.id===intent.gameId&&game.premove!==undefined&&(!game.clock||game.clock.running)&&
  ((game.turn!==game.color&&game.moves.length===intent.ply)||(game.turn===game.color&&game.moves.length===intent.ply+1));
}
export function livePollDelay(game:Game|null,busy:boolean){
 if(busy)return 250;
 if(!game||game.result)return 1500;
 if(game.format==='bullet'||game.format==='blitz3')return game.turn!==game.color?650:950;
 return game.turn!==game.color?750:1500;
}

/** Touch-generated clicks can have detail=0 on mobile. A physical pointer
 * release already handled that gesture. Keep genuine keyboard/AT activation. */
export function keyboardBoardClick(event:{detail:number;pointerType?:string;clientX:number;clientY:number},last:{x:number;y:number;at:number}|null,now:number){
 const duplicate=!!last&&now-last.at<700&&Math.abs(event.clientX-last.x)<6&&Math.abs(event.clientY-last.y)<6;
 return event.detail===0&&!event.pointerType&&!duplicate;
}

/** A premove can target a currently occupied friendly square if the intended
 * piece could recapture there after the opponent's next move. Do not require
 * present-turn legality (the occupant has not been captured yet); the server
 * alone decides whether the resulting position permits the queued move.
 * Non-matching friendly squares remain available to change selection. */
export function isRecaptureTarget(board:Chess,from:Square,to:Square){
 const mover=board.get(from),target=board.get(to);
 if(!mover||!target||mover.color!==target.color||from===to||target.type==='k')return false;
 const dx=to.charCodeAt(0)-from.charCodeAt(0),dy=Number(to[1])-Number(from[1]),x=Math.abs(dx),y=Math.abs(dy);
 if(mover.type==='p')return x===1&&dy===(mover.color==='w'?1:-1);
 if(mover.type==='n')return x*y===2;
 if(mover.type==='k')return Math.max(x,y)===1;
 const diagonal=x===y&&x>0,straight=(x===0)!==(y===0);
 if(!(mover.type==='b'?diagonal:mover.type==='r'?straight:diagonal||straight))return false;
 // An enemy piece on the line may itself be the capturer, vacating its
 // square. A friendly blocker, or two blockers, cannot both clear on that
 // one opponent move. This is only an input-intent heuristic.
 let opponentBlockers=0;
 for(let i=1;i<Math.max(x,y);i++){
  const square=(String.fromCharCode(from.charCodeAt(0)+Math.sign(dx)*i)+String(Number(from[1])+Math.sign(dy)*i)) as Square;
  const piece=board.get(square);
  if(piece&&(piece.color===mover.color||++opponentBlockers>1))return false;
 }
 return true;
}
