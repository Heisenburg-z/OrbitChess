import React from 'react';
import type {Square} from 'chess.js';
import type {Color} from './publicClient';
import {gradeVisual,type BoardMark} from './reviewPresentation';
import {BOOK_COLOR} from './openingBookModel';
export type {BoardMark} from './reviewPresentation';

export function squareCenter(square:Square,color:Color){
 const file=square.charCodeAt(0)-97,rank=Number(square[1])-1;
 return color==='w'?{x:file+.5,y:7-rank+.5}:{x:7-file+.5,y:rank+.5};
}
/** Local annotations plus post-game engine suggestions. Manual marks are
 * always amber, while the played move carries its grade's color. */
export function BoardArrows({marks,color}:{marks:BoardMark[];color:Color}){
 return <svg className="board-arrows" viewBox="0 0 8 8" aria-hidden="true">
   {marks.map(({from,to,grade,kind},index)=>{
     const a=squareCenter(from,color),b=squareCenter(to,color),tone=kind==='suggested'?'#a5f579':kind==='book'?BOOK_COLOR:grade?gradeVisual[grade].color:'#efab47';
     const annotation=kind??'manual',id=annotation+from+to+index;
     if(from===to)return <circle key={id} data-arrow-kind={annotation} cx={a.x} cy={a.y} r=".41" fill="none" stroke={tone} strokeWidth=".10" opacity=".88"/>;
     const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy),ux=dx/length,uy=dy/length;
     const endX=b.x-ux*.12,endY=b.y-uy*.12,headX=endX-ux*.37,headY=endY-uy*.37;
     const width=kind==='played'||kind==='book'?'.23':kind==='suggested'?'.18':'.17';
     return <g key={id} data-arrow-kind={annotation} data-arrow-grade={grade} opacity={kind==='played'||kind==='book'?'.76':'.93'} fill={tone} stroke={tone}>
       {kind&&<line x1={a.x} y1={a.y} x2={headX} y2={headY} stroke="#142522" strokeOpacity=".7" strokeWidth={kind==='played'||kind==='book'?'.30':'.24'} strokeLinecap="round"/>}
       <line x1={a.x} y1={a.y} x2={headX} y2={headY} strokeWidth={width} strokeLinecap="round" strokeDasharray={kind==='suggested'?'.26 .12':undefined}/>
       <polygon stroke="none" points={[[endX,endY],[headX-uy*.24,headY+ux*.24],[headX+uy*.24,headY-ux*.24]].map(x=>x.join(',')).join(' ')}/>
     </g>;
   })}
 </svg>;
}
