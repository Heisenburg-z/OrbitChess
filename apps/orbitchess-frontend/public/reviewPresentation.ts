import type {Square,Chess} from 'chess.js';
import type {Evaluation,MoveGrade} from './reviewModel';

export const gradeVisual={
 'Brilliant candidate':{symbol:'!!',color:'#67f4ff',tone:'brilliant-candidate'},
 Best:{symbol:'★',color:'#a5f579',tone:'best'},
 Excellent:{symbol:'✓',color:'#73edb6',tone:'excellent'},
 Good:{symbol:'·',color:'#b5d1c0',tone:'good'},
 Inaccuracy:{symbol:'?!',color:'#ffe36c',tone:'inaccuracy'},
 Mistake:{symbol:'?',color:'#ffad63',tone:'mistake'},
 Blunder:{symbol:'??',color:'#ff576d',tone:'blunder'},
} as const satisfies Record<MoveGrade,{symbol:string;color:string;tone:string}>;

export type BoardMark={from:Square;to:Square;grade?:MoveGrade;kind?:'played'|'suggested'|'book'};
// A suggestion must be legal for the board currently displayed; stale or
// malformed engine output never becomes a misleading arrow.
export function suggestedMark(position:Chess|null,evaluation?:Evaluation):BoardMark|null{
 const uci=evaluation?.bestUci;
 if(!position||position.isGameOver()||!uci||! /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci))return null;
 const legal=position.moves({verbose:true}).find(m=>m.from+m.to+(m.promotion??'')===uci);
 return legal?{from:legal.from,to:legal.to,kind:'suggested'}:null;
}
export function reviewMarks(review:boolean,exploring:boolean,last:{from:Square;to:Square}|null|undefined,grade:MoveGrade|undefined,position:Chess|null,evaluation?:Evaluation,book=false):BoardMark[]{
 if(!review)return [];
 const played=!exploring&&last&&grade?{from:last.from,to:last.to,kind:'played' as const,grade}:book&&last?{from:last.from,to:last.to,kind:'book' as const}:null;
 const suggested=suggestedMark(position,evaluation);
 return [...(played?[played]:[]),...(suggested?[suggested]:[])];
}
