import React from 'react';
import type {Square} from 'chess.js';
import type {Color} from './publicClient';

export type BoardMark={from:Square;to:Square};
export function squareCenter(square:Square,color:Color){
 const file=square.charCodeAt(0)-97,rank=Number(square[1])-1;
 return color==='w'?{x:file+.5,y:7-rank+.5}:{x:7-file+.5,y:rank+.5};
}
/** Local visual annotations; no moves or data are sent to the opponent. */
export function BoardArrows({marks,color}:{marks:BoardMark[];color:Color}){
 return <svg className="board-arrows" viewBox="0 0 8 8" aria-hidden="true">
   {marks.map(({from,to})=>{
     const a=squareCenter(from,color),b=squareCenter(to,color);
     if(from===to)return <circle key={from+to} cx={a.x} cy={a.y} r=".41" fill="none" stroke="#efab47" strokeWidth=".10" opacity=".88"/>;
     const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy),ux=dx/length,uy=dy/length;
     const endX=b.x-ux*.11,endY=b.y-uy*.11,headX=endX-ux*.34,headY=endY-uy*.34;
     return <g key={from+to} opacity=".86" fill="#efab47" stroke="#efab47">
       <line x1={a.x} y1={a.y} x2={headX} y2={headY} strokeWidth=".17" strokeLinecap="round"/>
       <polygon stroke="none" points={[[endX,endY],[headX-uy*.22,headY+ux*.22],[headX+uy*.22,headY-ux*.22]].map(x=>x.join(',')).join(' ')}/>
     </g>;
   })}
 </svg>;
}
