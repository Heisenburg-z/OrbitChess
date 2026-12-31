import {AppearancePiece,appearanceBoardProps,useAppearance} from './Appearance';
import React,{useMemo,useRef,useState} from 'react';
import type {Square} from 'chess.js';
import type {Puzzle} from './puzzleData';
import {attempt,blankSession,difficulty,expectedMove,puzzlePosition,reveal,solutionSan,themeInfo,type PuzzleSession} from './puzzleModel';

const names:Record<string,string>={p:'pawn',r:'rook',n:'knight',b:'bishop',q:'queen',k:'king'};
const colorName=(side:'w'|'b')=>side==='w'?'White':'Black';
const titleCase=(value:string)=>value.charAt(0).toUpperCase()+value.slice(1);
type Promotion='q'|'r'|'b'|'n';
type Props={puzzle:Puzzle;onSolved:()=>void;compact?:boolean;alreadySolved?:boolean};

export function PuzzleBoard({puzzle,onSolved,compact=false,alreadySolved=false}:Props){
  const {preferences}=useAppearance();
  const [state,setState]=useState<PuzzleSession>(blankSession);
  const current=useRef(state);
  const [selected,setSelected]=useState<Square|null>(null);
  const [promotion,setPromotion]=useState<{from:Square;to:Square}|null>(null);
  const [hint,setHint]=useState<Square|null>(null);
  const [message,setMessage]=useState('');
  const [focusIndex,setFocusIndex]=useState(0);
  const drag=useRef<Square|null>(null);
  const first=puzzlePosition(puzzle),side=first.turn();
  const position=useMemo(()=>puzzlePosition(puzzle,state.line),[puzzle,state.line]);
  const legal=selected&&state.status==='playing'?position.moves({square:selected,verbose:true}):[];
  const last=state.line[state.line.length-1]??puzzle.moves[0];
  const displayLine=state.status==='playing'?[]:solutionSan(puzzle,state.line);
  const info=themeInfo[puzzle.theme];
  function update(next:PuzzleSession){
    current.current=next;setState(next);
  }
  function submit(from:Square,to:Square,piece?:Promotion){
    const result=attempt(puzzle,current.current,from+to+(piece??''));
    setPromotion(null);setSelected(null);setHint(null);drag.current=null;
    update(result.state);
    if(result.result==='wrong')setMessage('Not quite. Look for a stronger move and try again.');
    else if(result.result==='illegal')setMessage('That move is not legal in this position.');
    else if(result.result==='correct'&&result.state.status==='solved'){setMessage('Puzzle solved! Well played.');onSolved();}
    else if(result.result==='correct')setMessage('Correct! The opponent replies. Find the next move.');
  }
  function chooseMove(from:Square,to:Square){
    if(current.current.status!=='playing'||promotion)return;
    const candidates=position.moves({square:from,verbose:true}).filter(m=>m.to===to);
    if(!candidates.length){setMessage('That move is not legal in this position.');return;}
    if(candidates.some(m=>m.promotion)){setPromotion({from,to});return;}
    submit(from,to);
  }
  function click(square:Square){
    if(current.current.status!=='playing'||promotion)return;
    if(selected===square){setSelected(null);return;}
    if(position.get(square)?.color===side){setSelected(square);setMessage('');return;}
    if(selected)chooseMove(selected,square);
  }
  function showHint(){
    const move=expectedMove(puzzle,current.current);if(!move||promotion)return;
    setHint(move.slice(0,2) as Square);setSelected(null);update({...current.current,hints:current.current.hints+1});
    setMessage('Hint: look at the highlighted piece on '+move.slice(0,2)+'.');
  }
  function reset(){
    update(blankSession());setSelected(null);setPromotion(null);setHint(null);setMessage('');drag.current=null;
  }
  function showSolution(){
    update(reveal(puzzle,current.current));setSelected(null);setPromotion(null);setHint(null);
    setMessage('Solution revealed. Try it again to solve the puzzle yourself.');
  }
  const ranks=side==='w'?'87654321':'12345678',files=side==='w'?'abcdefgh':'hgfedcba';
  return <div className={'puzzle-widget'+(compact?' compact':'')}>
    <div className="puzzle-meta"><span className="puzzle-turn"><span className={'puzzle-color '+side} aria-hidden="true"/>{colorName(side)} to move</span><span className="puzzle-difficulty">{titleCase(difficulty(puzzle.rating))}</span></div>
    {alreadySolved&&<p className="puzzle-solved-banner">✓ Already solved{compact?' today':''}. You can play it again.</p>}
    <div className="puzzle-board" {...appearanceBoardProps(preferences.board)} aria-label={colorName(side)+' puzzle board'}>
      {ranks.split('').flatMap((rank,row)=>files.split('').map((file,col)=>{
        const square=(file+rank) as Square,piece=position.get(square),index=row*8+col;
        const isLast=last.slice(0,2)===square||last.slice(2,4)===square;
        const target=legal.some(m=>m.to===square);
        return <button type="button" key={square} data-square={square} tabIndex={index===focusIndex?0:-1} aria-label={square+(piece?' '+colorName(piece.color)+' '+names[piece.type]:' empty')} aria-pressed={selected===square} aria-disabled={state.status!=='playing'} className={'puzzle-square '+((row+col)%2?'dark':'light')+(isLast?' last':'')+(selected===square?' selected':'')+(hint===square?' hint':'')+(target?' target':'')} onClick={()=>click(square)} onFocus={()=>setFocusIndex(index)}
          onKeyDown={event=>{
            const delta:Record<string,number>={ArrowUp:-8,ArrowDown:8,ArrowLeft:-1,ArrowRight:1};
            if(!(event.key in delta))return;
            event.preventDefault();const next=index+delta[event.key];
            if(next<0||next>63||event.key==='ArrowLeft'&&col===0||event.key==='ArrowRight'&&col===7)return;
            const buttons=event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button[data-square]');buttons?.[next]?.focus();
          }}
          draggable={state.status==='playing'&&!promotion&&piece?.color===side}
          onDragStart={e=>{if(current.current.status!=='playing'||promotion||piece?.color!==side){e.preventDefault();return;}drag.current=square;setSelected(square);e.dataTransfer.setData('text/plain',square);e.dataTransfer.effectAllowed='move';}}
          onDragOver={e=>{if(drag.current)e.preventDefault();}}
          onDrop={e=>{e.preventDefault();const from=drag.current;drag.current=null;if(from&&!promotion)chooseMove(from,square);}}
          onDragEnd={()=>{drag.current=null;}}>
          {col===0&&<small className="puzzle-rank" aria-hidden="true">{rank}</small>}
          {row===7&&<small className="puzzle-file" aria-hidden="true">{file}</small>}
          {piece&&<AppearancePiece color={piece.color} type={piece.type}/>}
        </button>;
      }))}
    </div>
    {promotion&&<div className="puzzle-promotion" role="group" aria-label="Choose promotion"><span>Promote to</span>{(['q','r','b','n'] as Promotion[]).map(p=><button type="button" key={p} onClick={()=>submit(promotion.from,promotion.to,p)} aria-label={'Promote to '+names[p]}><AppearancePiece color={side} type={p}/></button>)}<button type="button" onClick={()=>setPromotion(null)}>Cancel</button></div>}
    <div className={'puzzle-feedback '+(state.status==='solved'?'success':'')} role="status" aria-live="polite">
      <strong>{state.status==='solved'?'✓ Solved':state.status==='revealed'?'Solution shown':puzzle.theme==='mateIn1'?'Find checkmate in one':puzzle.theme==='mateIn2'?'Find checkmate in two':'Find the best move'}</strong>
      <span>{message||'Select a piece and its destination.'}</span>
    </div>
    {state.status!=='playing'&&<div className="puzzle-explanation"><strong>{info.label}</strong><p>{info.description}</p><p className="puzzle-line"><b>{state.status==='solved'?'Your solution':'Solution line'}:</b> {displayLine.join(' · ')}</p><small>{state.mistakes} {state.mistakes===1?'mistake':'mistakes'} · {state.hints} {state.hints===1?'hint':'hints'}</small></div>}
    <div className="puzzle-controls">
      {state.status==='playing'?<><button type="button" className="orbit-cta" onClick={showHint} disabled={!!promotion}>Hint</button><button type="button" className="orbit-cta" onClick={showSolution} disabled={!!promotion}>Show solution</button></>:<button type="button" className="orbit-cta" onClick={reset}>Try again</button>}
    </div>
  </div>;
}
