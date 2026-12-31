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
