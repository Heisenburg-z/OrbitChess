import React,{useEffect,useMemo,useState} from 'react';
import {Chess,type Square} from 'chess.js';
import {AppearancePiece,appearanceBoardProps,useAppearance} from './Appearance';
import type {Color} from './publicClient';
import {replayOpening} from './openingModel';
import {BookMoveBadge} from './BookMoveBadge';
const names:Record<string,string>={p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen',k:'king'};
type Props={moves:readonly string[];color:Color;onMove:(san:string)=>void;disabled?:boolean;hint?:{from:Square;to:Square};initialFen?:string;boardLabel?:string;analysisMode?:boolean;bookMove?:boolean};
export function OpeningBoard({moves,color,onMove,disabled=false,hint,initialFen,boardLabel='Opening practice chessboard',analysisMode=false,bookMove=false}:Props){
 const {preferences}=useAppearance();
 const board=useMemo(()=>{if(!initialFen)return replayOpening(moves);const position=new Chess(initialFen);for(const move of moves)position.move(move);return position;},[moves,initialFen]),[selected,setSelected]=useState<Square|null>(null),[promotion,setPromotion]=useState<{from:Square;to:Square}|null>(null);
 const sequence=moves.join(' '),history=board.history({verbose:true}),last=history[history.length-1];
 useEffect(()=>{setSelected(null);setPromotion(null);},[sequence,initialFen,color,disabled]);
 const targets=selected&&!disabled?board.moves({square:selected,verbose:true}):[];
 function play(from:Square,to:Square,piece?:'q'|'r'|'b'|'n'){
  const move=board.moves({square:from,verbose:true}).find(m=>m.to===to&&m.promotion===piece);if(!move)return;
  setSelected(null);setPromotion(null);onMove(move.san);
 }
 function click(square:Square){
  if(disabled||(!analysisMode&&board.isGameOver())||promotion)return;const p=board.get(square);
  if(selected&&targets.some(m=>m.to===square)){if(targets.some(m=>m.to===square&&m.promotion)){setPromotion({from:selected,to:square});return;}play(selected,square);return;}
  setSelected(p?.color===board.turn()&&selected!==square?square:null);
 }
 const ranks=color==='w'?'87654321':'12345678',files=color==='w'?'abcdefgh':'hgfedcba';
 return <div className="opening-board-area"><div className="public-board opening-board" {...appearanceBoardProps(preferences.board)} aria-label={boardLabel}>
 {ranks.split('').flatMap((rank,row)=>files.split('').map((file,col)=>{const square=(file+rank) as Square,p=board.get(square),hinted=hint?.from===square||hint?.to===square;
 return <button key={square} type="button" data-opening-square={square} aria-label={square+(p?' '+(p.color==='w'?'White ':'Black ')+names[p.type]:' empty')+(hinted?' hint square':'')+(bookMove&&last?.to===square?' · Book move':'')} aria-pressed={selected===square} className={'public-square '+((row+col)%2?'dark':'light')+(selected===square?' selected':'')+(targets.some(m=>m.to===square)?' legal':'')+(last&&(last.from===square||last.to===square)?' last':'')+(hinted?' opening-hint-square':'')} onClick={()=>click(square)}>
 {col===0&&<span className="public-coordinate rank">{rank}</span>}{row===7&&<span className="public-coordinate file">{file}</span>}{p&&<AppearancePiece className="public-piece" color={p.color} type={p.type}/>}{bookMove&&last?.to===square&&<BookMoveBadge size="board"/>}</button>;}))}
 </div>{promotion&&<div role="group" aria-label="Choose promotion" className="public-promotion"><span>Promote to</span>{(['q','r','b','n'] as const).map(p=><button key={p} type="button" aria-label={'Promote to '+names[p]} onClick={()=>play(promotion.from,promotion.to,p)}><AppearancePiece className="public-piece" color={board.turn()} type={p}/></button>)}<button onClick={()=>setPromotion(null)}>Cancel</button></div>}</div>;
}
