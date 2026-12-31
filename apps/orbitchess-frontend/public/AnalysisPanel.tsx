import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Chess} from 'chess.js';
import type {Game} from './publicClient';
import {replay,parseInfo,formatEval,expectedWhite,estimateGame,terminalEvaluation,toSan,classifyMove,type Evaluation,type ReviewData,type MoveGrade} from './reviewModel';
export {replay} from './reviewModel';
import {MoveGradeBadge} from './MoveGradeBadge';
import {BookMoveBadge,type OpeningBookAnalysis} from './OpeningBookSummary';
import {gradeVisual} from './reviewPresentation';

export function exportPgn(game:Game){
  const chess=replay(game.moves,game.moves.length),result=game.result&&(['server-restart','not-ready','time-limit','move-limit'].includes(game.result.reason)||game.result.reason==='disconnected'&&game.result.winner===null)?'*':game.result?.winner==='w'?'1-0':game.result?.winner==='b'?'0-1':game.result?'1/2-1/2':'*';
  chess.header('Event',game.ranked?'OrbitChess ranked beta':'OrbitChess casual','Site','chess.devorbit.co.za','Result',result,'White',game.whiteName??'Guest','Black',game.blackName??'Guest');
  const pgn=chess.pgn({maxWidth:80});
  return /(?:1-0|0-1|1\/2-1\/2|\*)\s*$/.test(pgn)?pgn:pgn+' '+result;
}
export function download(game:Game){
 const blob=new Blob([exportPgn(game)],{type:'application/x-chess-pgn;charset=utf-8'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='OrbitChess-game.pgn';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const labels:MoveGrade[]=['Brilliant candidate','Best','Excellent','Good','Inaccuracy','Mistake','Blunder'];
export function EvaluationBar({evaluation,flipped}:{evaluation?:Evaluation;flipped:boolean}){
 const white=evaluation?expectedWhite(evaluation)*100:50;
 return <div className={'evaluation-bar '+(flipped?'flipped':'')} role="meter" aria-label={evaluation?'White estimated advantage: '+formatEval(evaluation):'Position evaluation not yet analyzed'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={white} title={evaluation?formatEval(evaluation):'Not analyzed'}><div className="evaluation-white" style={{height:white+'%'}}/><span className={'evaluation-label '+(white>50?'light':'')}>{evaluation?evaluation.kind==='mate'?(evaluation.depth===0?'M':'M'+Math.abs(evaluation.score)):formatEval(evaluation):'—'}</span></div>;
}
export function AnalysisPanel({game,ply,onPly,data,onData,book,autoStart=false}:{game:Game;ply:number;onPly:(next:number)=>void;data:ReviewData;onData:(next:ReviewData)=>void;book?:OpeningBookAnalysis;autoStart?:boolean}){
 const autoStarted=useRef('');
 const [status,setStatus]=useState<'idle'|'loading'|'analyzing'|'done'|'error'>('idle'),[error,setError]=useState(''),[progress,setProgress]=useState('');
 const workerRef=useRef<Worker|null>(null),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),generation=useRef(0);
 const chess=useMemo(()=>replay(game.moves,ply),[game.moves,ply]);
 const busy=status==='loading'||status==='analyzing';
 function stop(){generation.current++;workerRef.current?.terminate();workerRef.current=null;if(timer.current)clearTimeout(timer.current);}
 useEffect(()=>{stop();setStatus('idle');setError('');return stop;},[game.id]);
 function analyze(all:boolean){
   if(!game.result||busy)return;
   stop();const id=generation.current;
   setStatus('loading');setError('');
   const results={...data.evaluations},grades={...data.grades},changed=new Set<number>(),positions:{fen:string;turn:'w'|'b';sequence:string;terminal:Evaluation|null}[]=[];
   const board=new Chess(),sequence:string[]=[];
   for(let i=0;i<=game.moves.length;i++){
     positions.push({fen:board.fen(),turn:board.turn(),sequence:sequence.join(' '),terminal:terminalEvaluation(board)});
     if(i<game.moves.length)sequence.push(board.move(game.moves[i]).lan);
   }
   const targets=all?positions.map((_,i)=>i).filter(i=>!results[i]):[ply];
   const publish=()=>{
     for(const i of changed){for(const n of [i,i+1])if(n>0&&n<=game.moves.length&&results[n-1]&&results[n])grades[n]=classifyMove(results[n-1],results[n],positions[n-1].fen,game.moves[n-1]);}
     changed.clear();onData({evaluations:{...results},grades:{...grades}});
   };
   const finish=(reason?:string)=>{if(id!==generation.current)return;stop();publish();if(reason){setError(reason);setStatus('error');}else{setStatus('done');}};
   let current:Evaluation|null=null,index=-1,started=false;
   function armTimeout(){if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>finish('Stockfish did not respond. Retry to continue, or download the PGN.'),20_000);}
   try{
     const worker=new Worker('/engine/stockfish-19-lite-single.js');workerRef.current=worker;
     function next(){
       if(id!==generation.current)return;
       if(timer.current)clearTimeout(timer.current);
       // Terminal positions are exact and need no engine.
       while(targets.length&&positions[targets[0]].terminal){const i=targets.shift()!;results[i]=positions[i].terminal!;changed.add(i);}
       if(!targets.length){finish();return;}
       index=targets.shift()!;current=null;
       setProgress(all?Object.keys(results).length+'/'+positions.length+' positions':'Deeper position search');
       setStatus('analyzing');armTimeout();
       const p=positions[index];
       worker.postMessage('position startpos'+(p.sequence?' moves '+p.sequence:''));
       worker.postMessage('go movetime '+(all?350:1500));
     }
     armTimeout();
     worker.onerror=()=>finish('Stockfish could not load in this browser. Retry or use PGN export.');
     worker.onmessage=(event:MessageEvent)=>{
       if(id!==generation.current)return;
       for(const line of String(event.data).trim().split(/\r?\n/)){
         if(line==='uciok'){worker.postMessage('setoption name Hash value 16');worker.postMessage('isready');}
         else if(line==='readyok'&&!started){started=true;next();}
         else if(line.startsWith('info ')&&index>=0){const score=parseInfo(line,positions[index].turn);if(score&&(!current||score.depth>=current.depth))current=score;}
         else if(line.startsWith('bestmove ')&&index>=0){
           const best=line.match(/^bestmove ([a-h][1-8][a-h][1-8][qrbn]?)/)?.[1];
           if(!current){finish('No evaluation returned. Retry to continue.');return;}
           const p=positions[index],pv=toSan(p.fen,current.pvUci??[]);
           const bestSan=best?toSan(p.fen,[best])[0]:undefined;
           results[index]={...current,best:bestSan,bestUci:best,pv};changed.add(index);publish();next();
         }
       }
     };
     worker.postMessage('uci');
   }catch{finish('Stockfish is unavailable in this browser. PGN export still works.');}
 }
 useEffect(()=>{if(autoStart&&game.result&&autoStarted.current!==game.id&&Object.keys(data.evaluations).length<game.moves.length+1){autoStarted.current=game.id;analyze(true);}},[autoStart,game.id,game.result]);
 if(!game.result)return null;
 const evaluation=data.evaluations[ply],grade=data.grades[ply],total=game.moves.length+1,done=Object.keys(data.evaluations).length;
 const estimates=estimateGame(game.moves.length,data.evaluations);
 const estimateLabel=(side:'w'|'b')=>estimates[side].accuracy===null?'—':estimates[side].accuracy!.toFixed(1)+'%';
 const ratingLabel=(side:'w'|'b')=>estimates[side].performance===null?'—':String(estimates[side].performance);
 const counts=(side:number,label:MoveGrade)=>Object.entries(data.grades).filter(([i,g])=>Number(i)%2===side&&g.grade===label).length;
 const keyMoves=Object.entries(data.grades).filter(([,g])=>['Inaccuracy','Mistake','Blunder','Brilliant candidate'].includes(g.grade)).map(([i])=>Number(i)).sort((a,b)=>a-b);
 const bookCount=(side:number)=>book?.ready?[...book.bookPlies].filter(p=>p%2===side).length:0;
 const points=Object.entries(data.evaluations).sort(([a],[b])=>+a-+b).map(([i,e])=>[Number(i)/Math.max(1,total-1)*280,58-expectedWhite(e)*56]);
 return <div className="public-analysis">
   <h2>Game review</h2><p>Stockfish 19 Lite runs locally. Full-game review grades moves using approximate evaluation changes, with an independent, transparent grading scale.</p>
   <div className="analysis-buttons"><button className="orbit-cta orbit-cta--primary" disabled={busy||done===total} onClick={()=>analyze(true)}>{done===total?'Game analyzed':done?'Continue review':'Analyze full game'}</button>{busy&&<button className="orbit-cta" onClick={()=>{stop();setStatus('idle');}}>Stop</button>}</div>
   <div className="review-progress"><progress value={done} max={total} aria-label="Positions analyzed"/><small>{busy?(status==='loading'?'Loading Stockfish…':progress):done+' / '+total+' positions analyzed'}</small></div>
   {grade&&<div className={'review-spotlight '+gradeVisual[grade.grade].tone}><MoveGradeBadge grade={grade.grade} size="hero"/><div className="review-spotlight-heading"><small>Move {Math.ceil(ply/2)} · {ply%2?'White':'Black'}</small><strong>{grade.grade} · {game.moves[ply-1]}</strong></div><p>{grade.explanation}{grade.best&&grade.grade!=='Best'&&grade.grade!=='Brilliant candidate'?' Engine preferred '+grade.best+'.':''}</p><small>Estimated advantage lost: {Math.round(grade.loss*100)} percentage points</small></div>}
   <div className="analysis-score" aria-live="polite"><span>{evaluation?formatEval(evaluation):'—'}</span><div><strong>{evaluation?.best?'Best move: '+evaluation.best:chess.isGameOver()?'Final position':'Local evaluation'}</strong><small>{evaluation?(evaluation.depth?'White perspective · depth '+evaluation.depth:'Exact terminal result'):'Position not analyzed yet'}</small></div></div>
   {evaluation?.pv?.length?<p className="review-line">Suggested line: {evaluation.pv.slice(0,6).join(' ')}</p>:null}
   {!!keyMoves.length&&<div className="analysis-buttons"><button className="orbit-cta" disabled={!keyMoves.some(i=>i<ply)} onClick={()=>onPly(keyMoves.filter(i=>i<ply).slice(-1)[0]!)}>Previous key move</button><button className="orbit-cta" disabled={!keyMoves.some(i=>i>ply)} onClick={()=>onPly(keyMoves.find(i=>i>ply)!)}>Next key move</button></div>}
   {points.length>1&&<svg className="review-graph" viewBox="0 0 280 60" role="img" aria-label="Estimated evaluation history"><path d="M0 30 H280" stroke="#72867b" strokeDasharray="3 4" fill="none"/><polyline points={points.map(p=>p.join(',')).join(' ')} fill="none" stroke="#8be6b6" strokeWidth="2"/><path d={'M'+ply/Math.max(1,total-1)*280+' 0 V60'} stroke="#e7c783" strokeWidth="1.5"/></svg>}
   <section aria-label="Estimated game performance">
     <h3>Estimated game performance</h3>
     <small>Stockfish-based estimates only. Performance is not your official Elo. Book membership does not change accuracy or performance.</small>
     <div className="review-counts">
       <div className="review-count-head"><span>Game estimate</span><span>White</span><span>Black</span></div>
       <div><span>Accuracy</span><strong>{estimateLabel('w')}</strong><strong>{estimateLabel('b')}</strong></div>
       <div><span>Game performance rating</span><strong>{ratingLabel('w')}</strong><strong>{ratingLabel('b')}</strong></div>
       <div><span>Moves analyzed</span><strong>{estimates.w.analyzed}/{estimates.w.total}</strong><strong>{estimates.b.analyzed}/{estimates.b.total}</strong></div>
     </div>
     {Object.values(estimates).some(e=>e.analyzed<e.total)&&<small>Partial accuracy estimates are based only on analyzed moves. Continue the review for full-game statistics.</small>}
     {Object.values(estimates).some(e=>e.analyzed===e.total&&e.total<5)&&<small>Game performance rating requires at least five analyzed moves per player.</small>}
     <details className="review-explanation">
       <summary>How estimates are calculated</summary>
       <p>These are OrbitChess estimates, not official Elo or a calibrated player-strength measure. Stockfish’s white-perspective evaluation is mapped to estimated winning chances. Accuracy is the average of 100 × exp(−3 × estimated chance lost) for each player’s analyzed moves. The illustrative performance rating maps that average to 400–2800 using a fourth-power curve, rounded to the nearest 50. It is shown only for a fully reviewed side with at least five moves. Forced moves, game length and engine depth can strongly affect these values; they are not directly comparable with Chess.com or Lichess accuracy or ratings and do not change account Elo.</p>
     </details>
   </section>
   {book?.ready&&<section aria-label="Opening library book moves"><h3>Opening library</h3><div className="review-counts"><div className="review-count-head"><span>Library match</span><span>White</span><span>Black</span></div><div><span className="review-grade-label"><BookMoveBadge size="count"/><span>Book moves</span></span><strong>{bookCount(1)}</strong><strong>{bookCount(0)}</strong></div></div><small>Separate from engine move quality. A book move may also receive any Stockfish grade.</small></section>}{Object.keys(data.grades).length>0&&<div className="review-counts"><div className="review-count-head"><span>Move quality</span><span>White</span><span>Black</span></div>{labels.map(label=><div key={label}><span className="review-grade-label"><MoveGradeBadge grade={label} size="count"/><span>{label}</span></span><strong>{counts(1,label)}</strong><strong>{counts(0,label)}</strong></div>)}</div>}
   {error&&<p role="alert">{error}</p>}
   <div className="analysis-buttons"><button className="orbit-cta" disabled={busy||chess.isGameOver()} onClick={()=>analyze(false)}>Analyze position deeper</button></div>
   <small>Move grades are estimates at limited depth. Brilliant candidates flag promising material sacrifices, not a guaranteed tactical judgment.</small>
   <div className="analysis-attribution"><a href="/engine/Copying.txt" target="_blank" rel="noreferrer">Stockfish GPLv3</a> · <a href="/engine/SOURCE.txt" target="_blank" rel="noreferrer">Corresponding source</a></div>
 </div>;
}
