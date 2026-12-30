import React,{useEffect,useMemo,useState} from 'react';
import {replay,parseInfo,toSan,formatEval,terminalEvaluation,type Evaluation} from './reviewModel';

/** Separate post-game hypothetical line. Never mounted in an unfinished game. */
export function VariationPanel({moves,basePly,branch,onEvaluation,onEngineMove,onUndo,onClear,onExit}:{
 moves:string[];basePly:number;branch:string[];onEvaluation:(e:Evaluation|undefined)=>void;
 onEngineMove:(uci:string)=>void;onUndo:()=>void;onClear:()=>void;onExit:()=>void;
}){
 const fullMoves=useMemo(()=>[...moves.slice(0,basePly),...branch],[moves,basePly,branch]);
 const chess=useMemo(()=>replay(fullMoves,fullMoves.length),[fullMoves]);
 const [rawEvaluation,setEvaluation]=useState<Evaluation|undefined>(),[evaluatedPosition,setEvaluatedPosition]=useState(''),[loading,setBusy]=useState(true),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const sequence=chess.history({verbose:true}).map(m=>m.lan).join(' '),fen=chess.fen(),turn=chess.turn(),terminal=terminalEvaluation(chess);
 const positionKey=fen+' '+sequence,evaluation=evaluatedPosition===positionKey?rawEvaluation:undefined,busy=loading||evaluatedPosition!==positionKey;
 useEffect(()=>{
   let alive=true,worker:Worker|undefined,timer:ReturnType<typeof setTimeout>|undefined,current:Evaluation|null=null,started=false;
   setEvaluation(undefined);setEvaluatedPosition(positionKey);onEvaluation(undefined);setError('');
   if(terminal){setEvaluation(terminal);onEvaluation(terminal);setBusy(false);return;}
   setBusy(true);
   const finish=(message?:string)=>{if(!alive)return;if(timer)clearTimeout(timer);worker?.terminate();if(message)setError(message);setBusy(false);};
   try{
     worker=new Worker('/engine/stockfish-19-lite-single.js');
     const send=(s:string)=>worker?.postMessage(s);
     timer=setTimeout(()=>finish('Stockfish did not respond. Please retry.'),20_000);
     worker.onerror=()=>finish('Stockfish could not load in this browser.');
     worker.onmessage=(event:MessageEvent)=>{
       if(!alive)return;
       for(const line of String(event.data).trim().split(/\r?\n/)){
         if(line==='uciok'){send('setoption name Hash value 16');send('isready');}
         else if(line==='readyok'&&!started){started=true;send('position startpos'+(sequence?' moves '+sequence:''));send('go movetime 1200');}
         else if(line.startsWith('info ')){const e=parseInfo(line,turn);if(e&&(!current||e.depth>=current.depth))current=e;}
         else if(line.startsWith('bestmove ')&&started){
           const best=line.match(/^bestmove ([a-h][1-8][a-h][1-8][qrbn]?)/)?.[1];
           if(!current){finish('No engine evaluation was returned.');return;}
           const result={...current,bestUci:best,best:best?toSan(fen,[best])[0]:undefined,pv:toSan(fen,current.pvUci??[])};
           setEvaluation(result);onEvaluation(result);finish();
         }
       }
     };
     send('uci');
   }catch{finish('Stockfish is unavailable in this browser.');}
   return()=>{alive=false;worker?.terminate();if(timer)clearTimeout(timer);};
   // FEN/sequence are stable across unrelated UI updates; terminal derived from them.
 },[fen,sequence,turn,retry,onEvaluation]);
 return <div className="public-analysis variation-panel">
   <div className="variation-title"><div><div className="orbit-eyebrow">ANALYSIS BOARD</div><h2>Explore a variation</h2></div><button className="orbit-cta" onClick={onExit}>Return to game</button></div>
   <p>Play either side, or ask Stockfish to play its best move. This line is hypothetical; it never changes the original game.</p>
   <div className="variation-line"><strong>From ply {basePly}</strong><span>{branch.length?branch.join(' '):'Choose a move on the board'}</span></div>
   <div className="analysis-score" role="status"><span>{busy?'…':evaluation?formatEval(evaluation):'—'}</span><div><strong>{busy?'Stockfish analyzing…':evaluation?.best?'Best move: '+evaluation.best:terminal?'End of variation':'Engine unavailable'}</strong><small>{evaluation?.depth?'White perspective · depth '+evaluation.depth:'Local Stockfish 19 Lite'}</small></div></div>
   {evaluation?.pv?.length?<p className="review-line">Suggested line: {evaluation.pv.slice(0,8).join(' ')}</p>:null}
   {error&&<p role="alert">{error}</p>}
   <div className="analysis-buttons"><button className="orbit-cta orbit-cta--primary" disabled={busy||!evaluation?.bestUci||!!terminal} onClick={()=>onEngineMove(evaluation!.bestUci!)}>Play engine move</button><button className="orbit-cta" disabled={!branch.length} onClick={onUndo}>Undo variation move</button></div>
   <div className="analysis-buttons"><button className="orbit-cta" disabled={!branch.length} onClick={onClear}>Reset variation</button><button className="orbit-cta" disabled={busy||!!terminal} onClick={()=>setRetry(i=>i+1)}>Analyze again</button></div>
   <small>Desktop arrows navigate the original game; use Undo to step back in this variation.</small>
 </div>;
}
