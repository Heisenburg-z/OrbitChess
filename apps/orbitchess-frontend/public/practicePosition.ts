import { Chess } from 'chess.js';

/** A position handoff is ephemeral and never writes a game or rating. */
type PracticePosition={moves:string[];back:string};
let pending:PracticePosition|null=null;
export function preparePractice(moves:readonly string[],back:string){
  const copy=[...moves];
  const chess=new Chess();for(const move of copy)chess.move(move);
  if(chess.isGameOver())return false;
  pending={moves:copy,back};
  return true;
}
export function readPractice():PracticePosition|null{
  return pending?{moves:[...pending.moves],back:pending.back}:null;
}
export function clearPractice(){pending=null;}
