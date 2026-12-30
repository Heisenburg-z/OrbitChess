import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Chess} from 'chess.js';
import type {Game} from './publicClient';

export function replay(moves:string[],ply:number){const chess=new Chess();for(const move of moves.slice(0,ply))chess.move(move);return chess;}
export function exportPgn(game:Game){
  const chess=replay(game.moves,game.moves.length),result=game.result?.winner==='w'?'1-0':game.result?.winner==='b'?'0-1':game.result?'1/2-1/2':'*';
  chess.header('Event','OrbitChess casual','Site','chess.devorbit.co.za','Result',result,'White','Guest','Black','Guest');
  const pgn=chess.pgn({maxWidth:80});
  return /(?:1-0|0-1|1\/2-1\/2|\*)\s*$/.test(pgn)?pgn:pgn+' '+result;
}
function download(game:Game){
  const blob=new Blob([exportPgn(game)],{type:'application/x-chess-pgn;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='OrbitChess-game.pgn';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
type Eval={depth:number;kind:'cp'|'mate';score:number;best?:string};
export function parseInfo(line:string,turn:'w'|'b'):Eval|null{
  const depth=line.match(/\bdepth (\d+)/),score=line.match(/\bscore (cp|mate) (-?\d+)/);
  if(!depth||!score||/\b(?:lowerbound|upperbound)\b/.test(line))return null;
  const n=Number(score[2]);return {depth:Number(depth[1]),kind:score[1] as 'cp'|'mate',score:turn==='w'?n:-n};
}
export function formatEval(e:Eval){return e.kind==='mate'?(e.score>=0?'White':'Black')+' mate in '+Math.abs(e.score):(e.score>=0?'+':'')+(e.score/100).toFixed(2);}
export function AnalysisPanel({game,ply,onPly}:{game:Game;ply:number;onPly:(next:number)=>void}){
 const [status,setStatus]=useState<'idle'|'loading'|'analyzing'|'done'|'error'>('idle'),[evaluation,setEvaluation]=useState<Eval|null>(null),[error,setError]=useState('');
 const workerRef=useRef<Worker|null>(null),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),generation=useRef(0);
 const chess=useMemo(()=>replay(game.moves,ply),[game.moves,ply]);
 function stop(){generation.current++;workerRef.current?.terminate();workerRef.current=null;if(timer.current)clearTimeout(timer.current);}
 useEffect(()=>{stop();setStatus('idle');setEvaluation(null);setError('');return stop;},[game.id,ply]);
 function analyze(){
   if(!game.result||chess.isGameOver())return;
   stop();const id=generation.current;
   setStatus('loading');setError('');setEvaluation(null);
   try{
     const worker=new Worker('/engine/stockfish-19-lite-single.js');workerRef.current=worker;
     const position=replay(game.moves,ply),turn=position.turn();
     let current:Eval|null=null,started=false;
     const finish=(reason?:string)=>{if(id!==generation.current)return;stop();if(reason){setError(reason);setStatus('error');}else{setStatus('done');}};
     timer.current=setTimeout(()=>finish('Engine did not respond. Retry or use the PGN export.'),20_000);
     worker.onerror=()=>finish('Stockfish could not load in this browser. Use the PGN export or retry.');
     worker.onmessage=(event:MessageEvent)=>{
       if(id!==generation.current)return;
       const text=String(event.data).trim();
       for(const line of text.split(/\r?\n/)){
         if(line==='uciok'){worker.postMessage('setoption name Hash value 16');worker.postMessage('isready');}
         else if(line==='readyok'&&!started){started=true;setStatus('analyzing');const sequence=position.history({verbose:true}).map(m=>m.lan).join(' ');worker.postMessage('position startpos'+(sequence?' moves '+sequence:''));worker.postMessage('go movetime 1000');}
         else if(line.startsWith('info ')){
           const score=parseInfo(line,turn);
           if(score){current=score;setEvaluation(score);}
         }else if(line.startsWith('bestmove ')&&started){
           const move=line.match(/^bestmove ([a-h][1-8])([a-h][1-8])([qrbn])?/);
           if(current&&move){try{const best=position.move({from:move[1],to:move[2],...(move[3]?{promotion:move[3]}:{})});setEvaluation({...current,best:best.san});}catch{/* leave score */}}
           finish(current?undefined:'Stockfish returned no evaluation for this position.');
         }
       }
     };
     worker.postMessage('uci');
   }catch{setError('Stockfish is unavailable in this browser. PGN export still works.');setStatus('error');}
 }
 if(!game.result)return null;
 const terminal=chess.isGameOver();
 return <div className="public-analysis">
   <h2>Game review</h2><p>Explore any move after the game. Stockfish runs on your device, not your Ubuntu server.</p>
   <div className="analysis-nav"><button aria-label="First position" onClick={()=>onPly(0)} disabled={ply===0}>|‹</button><button aria-label="Previous position" onClick={()=>onPly(Math.max(0,ply-1))} disabled={ply===0}>‹</button><span>{ply}/{game.moves.length} plies</span><button aria-label="Next position" onClick={()=>onPly(Math.min(game.moves.length,ply+1))} disabled={ply===game.moves.length}>›</button><button aria-label="Last position" onClick={()=>onPly(game.moves.length)} disabled={ply===game.moves.length}>›|</button></div>
   <div className="analysis-score" aria-live="polite"><span>{evaluation?formatEval(evaluation):'—'}</span><div><strong>{evaluation?.best?'Best move: '+evaluation.best:status==='loading'?'Loading Stockfish…':status==='analyzing'?'Analyzing…':terminal?'Final position':'Local evaluation'}</strong><small>{evaluation?'White perspective · depth '+evaluation.depth:'Stockfish 19 Lite · approximate engine evaluation'}</small></div></div>
   {error&&<p role="alert">{error}</p>}
   <div className="analysis-buttons"><button className="orbit-cta orbit-cta--primary" disabled={terminal||status==='loading'||status==='analyzing'} onClick={analyze}>Analyze position</button><button className="orbit-cta" onClick={()=>download(game)}>Download PGN</button></div>
   {terminal&&<small>Choose an earlier position to evaluate.</small>}
   <div className="analysis-attribution"><a href="/engine/Copying.txt" target="_blank" rel="noreferrer">Stockfish GPLv3</a> · <a href="/engine/SOURCE.txt" target="_blank" rel="noreferrer">Corresponding source</a></div>
 </div>;
}
