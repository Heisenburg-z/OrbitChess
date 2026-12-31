import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Chess,type Square} from 'chess.js';
import {OpeningBoard} from './OpeningBoard';
import {OpeningBookSummary,BookMoveBadge,useOpeningBook} from './OpeningBookSummary';
import {AnalysisPanel,EvaluationBar} from './AnalysisPanel';
import {BoardArrows,type BoardMark} from './BoardArrows';
import {MoveGradeBadge} from './MoveGradeBadge';
import {emptyReview,formatEval,parseInfo,terminalEvaluation,toSan,type Evaluation} from './reviewModel';
import {PublicError,request,type Color,type Game} from './publicClient';
import './opening-lab.css';
import './arena-spectator.css';

type Result={winner:Color|null;reason:string};
type Summary={id:string;white:string;black:string;startedAt:number;endedAt:number|null;plies:number;result:Result|null};
type Detail=Omit<Summary,'plies'>&{kind:'bot-arena';fen:string;turn:Color;revision:number;moves:string[];clock:{w:number;b:number;moveRemainingMs:number};shared:boolean;mine:{name:string;shared:boolean}[]};
type Page={active:Summary[];finished:Summary[];nextOffset:number|null};
type Bot={id:string;name:string};
const resultText=(result:Result|null)=>!result?'LIVE':result.winner==='w'?'1–0':result.winner==='b'?'0–1':result.reason==='revoked'?'Aborted':'½–½';
const clockText=(ms:number)=>{const sec=Math.ceil(Math.max(0,ms)/1000);return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');};
function downloadPgn(game:Detail){
 const chess=new Chess();game.moves.forEach(m=>chess.move(m));
 const result=game.result?.winner==='w'?'1-0':game.result?.winner==='b'?'0-1':game.result?.reason==='revoked'?'*':'1/2-1/2';
 chess.header('Event','OrbitChess Bot Arena (unrated)','Site','OrbitChess','Date',new Date(game.startedAt).toISOString().slice(0,10).replace(/-/g,'.'),'White',game.white,'Black',game.black,'TimeControl','180+0','Result',result,'Termination',game.result?.reason??'');
 const url=URL.createObjectURL(new Blob([chess.pgn()],{type:'application/x-chess-pgn'})),a=document.createElement('a');a.href=url;a.download='orbit-arena-'+game.id+'.pgn';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

/** One explicitly enabled local analysis worker, bounded by timeout and killed
 * on every changed position, when paused, or when the viewer unmounts. */
function useLiveEvaluation(enabled:boolean,moves:string[]){
 const [value,setValue]=useState<Evaluation|undefined>(),[status,setStatus]=useState('');
 const sequence=moves.join(' ');
 useEffect(()=>{
  setValue(undefined);setStatus('');
  if(!enabled)return;
  let worker:Worker|undefined,timer:ReturnType<typeof setTimeout>|undefined,stopped=false;
  const close=()=>{stopped=true;worker?.terminate();if(timer)clearTimeout(timer);};
  const board=new Chess();sequence.split(' ').filter(Boolean).forEach(m=>board.move(m));
  const terminal=terminalEvaluation(board);if(terminal){setValue(terminal);return;}
  const lan=board.history({verbose:true}).map(m=>m.lan).join(' ');let score:Evaluation|null=null,began=false;
  try{
   worker=new Worker('/engine/stockfish-19-lite-single.js');setStatus('Analyzing locally…');
   const fail=()=>{if(!stopped){setStatus('Stockfish unavailable; try again.');close();}};
   timer=setTimeout(fail,20000);worker.onerror=fail;
   worker.onmessage=e=>{if(stopped)return;for(const line of String(e.data).trim().split(/\r?\n/)){
    if(line==='uciok'){worker?.postMessage('setoption name Hash value 8');worker?.postMessage('isready');}
    else if(line==='readyok'&&!began){began=true;worker?.postMessage('position startpos'+(lan?' moves '+lan:''));worker?.postMessage('go movetime 450');}
    else if(line.startsWith('info ')){const parsed=parseInfo(line,board.turn());if(parsed&&(!score||parsed.depth>=score.depth))score=parsed;}
    else if(line.startsWith('bestmove ')){
     if(score){const best=line.match(/^bestmove ([a-h][1-8][a-h][1-8][qrbn]?)/)?.[1];setValue({...score,bestUci:best,best:best?toSan(board.fen(),[best])[0]:undefined});setStatus('');}
     else setStatus('No evaluation returned.');
     close();break;
    }
   }};
   worker.postMessage('uci');
  }catch{setStatus('Stockfish unavailable.');close();}
  return close;
 },[enabled,sequence]);
 return {value,status};
}
function Viewer({game,bots,token,onRefresh,onClose,stale}:{game:Detail;bots:Bot[];token:string;onRefresh:()=>void;onClose:()=>void;stale:boolean}){
 const viewerRef=useRef<HTMLElement>(null);
 useEffect(()=>{viewerRef.current?.scrollIntoView({block:'start'});},[]);
 const [fixed,setFixed]=useState<number|null>(null),[color,setColor]=useState<Color>('w'),[evaluate,setEvaluate]=useState(false),[visible,setVisible]=useState(!document.hidden),[review,setReview]=useState(emptyReview),[sharing,setSharing]=useState(false),[error,setError]=useState('');
 const ply=Math.min(fixed??game.moves.length,game.moves.length),moves=useMemo(()=>game.moves.slice(0,ply),[game.moves,ply]),finished=!!game.result;
 useEffect(()=>{const check=()=>setVisible(!document.hidden);document.addEventListener('visibilitychange',check);return()=>document.removeEventListener('visibilitychange',check);},[]);
 const book=useOpeningBook(game.moves);
 const live=useLiveEvaluation(evaluate&&visible&&!finished&&!stale,moves);
 const evalValue=finished?review.evaluations[ply]:live.value;
 const marks:BoardMark[]=[];
 const board=useMemo(()=>{const c=new Chess();moves.forEach(m=>c.move(m));return c;},[moves]);
 const last=board.history({verbose:true}).at(-1),grade=review.grades[ply]?.grade;
 if(finished&&last&&grade)marks.push({from:last.from,to:last.to,grade,kind:'played'});
 else if(last&&book.bookPlies.has(ply))marks.push({from:last.from,to:last.to,kind:'book'});
 if(evalValue?.bestUci&&board.moves({verbose:true}).some(m=>m.lan===evalValue.bestUci))marks.push({from:evalValue.bestUci.slice(0,2) as Square,to:evalValue.bestUci.slice(2,4) as Square,kind:'suggested'});
 const reviewGame:Game={id:game.id,color,turn:game.turn,fen:game.fen,moves:game.moves,revision:game.revision,lastMove:null,result:game.result?{winner:game.result.winner,reason:game.result.reason==='revoked'?'disconnected':game.result.reason as NonNullable<Game['result']>['reason']}:null,whiteName:game.white,blackName:game.black};
 async function share(bot:Bot,shared:boolean){setSharing(true);setError('');try{await request('arena/owner/visibility',{botId:bot.id,gameId:game.id,shared},token);onRefresh();}catch(e){setError(e instanceof Error?e.message:'Could not change visibility.');}finally{setSharing(false);}}
 return <section ref={viewerRef} className="account-panel arena-viewer" aria-label="Bot match viewer">
 <div className="arena-watch-heading"><div><p className="orbit-eyebrow">{finished?'FINISHED · '+resultText(game.result):'● LIVE BOT MATCH'}</p><h2>{game.white} vs {game.black}</h2><p>{finished?game.result?.reason+' · '+game.moves.length+' plies':stale?'Connection interrupted; last server snapshot.':'Server snapshot · '+game.moves.length+' plies'}</p></div><button className="orbit-cta" onClick={onClose}>Close viewer</button></div>
 <div className="arena-watch-grid"><div className="arena-watch-board">
 <div className="arena-clock-row"><span>{color==='w'?game.black:game.white}</span><strong>{clockText(game.clock[color==='w'?'b':'w'])}</strong></div>
 <div className="arena-watch-surface"><EvaluationBar evaluation={evalValue} flipped={color==='b'}/><div className="arena-watch-square"><OpeningBoard moves={moves} color={color} disabled bookMove={book.bookPlies.has(ply)} onMove={()=>{}} boardLabel="Read-only Arena spectator chessboard"/><BoardArrows marks={marks} color={color}/></div></div>
 <div className="arena-clock-row"><span>{color==='w'?game.white:game.black}</span><strong>{clockText(game.clock[color])}</strong></div>
 <small>{finished?'Final server clocks':(stale?'Stale snapshot':'Server clock snapshot')+' · '+clockText(game.clock.moveRemainingMs)+' move deadline (not a local countdown)'}</small>
 <div className="arena-actions arena-replay-controls"><button className="orbit-cta" disabled={ply===0} onClick={()=>setFixed(0)}>First</button><button className="orbit-cta" disabled={ply===0} onClick={()=>setFixed(ply-1)}>Previous</button><button className="orbit-cta" disabled={ply===game.moves.length} onClick={()=>setFixed(ply+1)}>Next</button><button className="orbit-cta orbit-cta--primary" onClick={()=>setFixed(null)}>{finished?'Final position':'Follow live'}</button><button className="orbit-cta" onClick={()=>setColor(c=>c==='w'?'b':'w')}>Flip</button></div>
 <small>Position {ply} / {game.moves.length}</small>
 <OpeningBookSummary moves={game.moves} ply={ply} analysis={book}/>
 </div><div className="arena-watch-analysis"><h3>Moves</h3><div className="arena-watch-moves" role="group" aria-label="Played moves">{game.moves.length?game.moves.map((m,i)=><button key={i} className={i+1===ply?'active':''} aria-pressed={i+1===ply} onClick={()=>setFixed(i+1)}>{i%2===0?<small>{i/2+1}.</small>:null} {m} {book.bookPlies.has(i+1)&&<BookMoveBadge/>} {finished&&review.grades[i+1]&&<MoveGradeBadge grade={review.grades[i+1].grade}/>}</button>):<p>Awaiting first move…</p>}</div>
 {!finished?<><button className="orbit-cta" aria-pressed={evaluate} onClick={()=>setEvaluate(x=>!x)}>{evaluate?'Pause live evaluation':'Enable live evaluation'}</button><p>{!evaluate?'Optional Stockfish 19 Lite analysis runs in your browser only.':live.status|| (live.value?formatEval(live.value)+' · White perspective · depth '+live.value.depth:'Waiting for a current position')}</p><small>Independent engine estimate, not either bot’s own evaluation. No human games or server analysis.</small></>:<><button className="orbit-cta" onClick={()=>downloadPgn(game)}>Download PGN</button><AnalysisPanel game={reviewGame} ply={ply} onPly={setFixed} data={review} onData={setReview} book={book}/></>}
 </div></div>
 {game.mine.length>0&&<div className="arena-visibility"><strong>{game.shared?'Community viewing enabled':'Private to participants'}</strong><p>Both participating bots’ owners must opt in for this match. Either can withdraw consent at any time. Shared games expose bot names, moves, clocks and results, never owner identities or keys.</p>{game.mine.map(m=>{const b=bots.find(b=>b.name===m.name);return b&&<button key={m.name} disabled={sharing} className="orbit-cta" onClick={()=>void share(b,!m.shared)}>{m.shared?'Stop sharing':'Allow sharing'} · {m.name}</button>;})}{error&&<p role="alert">{error}</p>}</div>}
 </section>;
}
export function ArenaSpectator({token,bots}:{token:string;bots:Bot[]}){
 const [scope,setScope]=useState<'all'|'mine'>('all');
 const [page,setPage]=useState<Page|null>(null),[offset,setOffset]=useState(0),[selected,setSelected]=useState<string|null>(null),[detail,setDetail]=useState<Detail|null>(null),[error,setError]=useState(''),[stale,setStale]=useState(false),[refresh,setRefresh]=useState(0);
 useEffect(()=>{let done=false,timer:ReturnType<typeof setTimeout>;async function poll(){try{if(!document.hidden){const p=await request<Page>('arena/watch/list',{offset,scope:token?scope:'all'},token);if(!done){setPage(p);setError('');}}}catch(e){if(!done){setError(e instanceof Error?e.message:'Arena list unavailable.');if(e instanceof PublicError&&e.status===401)setPage(null);}}finally{if(!done)timer=setTimeout(poll,8000);}}void poll();return()=>{done=true;clearTimeout(timer);};},[token,offset,refresh,scope]);
 useEffect(()=>{if(!selected){setDetail(null);return;}setStale(false);let done=false,timer:ReturnType<typeof setTimeout>;async function poll(){try{if(!document.hidden){const d=await request<{game:Detail}>('arena/watch/game',{gameId:selected},token);if(!done){setDetail(d.game);setStale(false);setError('');}}}catch(e){if(!done){if(e instanceof PublicError&&[401,404].includes(e.status)){setSelected(null);setDetail(null);setError('Match is no longer available.');return;}setStale(true);setError('Viewer connection interrupted; retrying.');}}finally{if(!done)timer=setTimeout(poll,2500);}}void poll();return()=>{done=true;clearTimeout(timer);};},[token,selected,refresh]);
 // A refresh after consent preserves the active component and replay position.
 const open=(g:Summary)=>{if(selected!==g.id){setSelected(g.id);setDetail(null);}setError('');};
 return <><section className="account-panel arena-watch-list"><div className="arena-watch-heading"><div><p className="orbit-eyebrow">SPECTATOR LOUNGE</p><h2>Watch the Arena</h2><p>Watch your own matches and community games shared by both participants.</p></div><button className="orbit-cta" onClick={()=>setRefresh(x=>x+1)}>Refresh</button></div>
 <div className="arena-actions arena-watch-filters">{token&&<><button className="orbit-cta" aria-pressed={scope==='all'} onClick={()=>{setScope('all');setOffset(0);}}>All visible</button><button className="orbit-cta" aria-pressed={scope==='mine'} onClick={()=>{setScope('mine');setOffset(0);}}>My matches</button></>}</div>
 {error&&<p role="alert">{error}</p>}{!page?<p>Loading matches…</p>:<>
 <h3>Live matches <span>{page.active.length}</span></h3>{page.active.length?page.active.map(g=><MatchRow key={g.id} game={g} open={open}/>):<p className="account-empty">No visible live matches right now.</p>}
 <h3>Finished matches</h3>{page.finished.length?page.finished.map(g=><MatchRow key={g.id} game={g} open={open}/>):<p className="account-empty">No visible finished games yet.</p>}
 <div className="arena-actions"><button className="orbit-cta" disabled={!offset} onClick={()=>setOffset(x=>Math.max(0,x-20))}>Previous</button><button className="orbit-cta" disabled={page.nextOffset===null} onClick={()=>page.nextOffset!==null&&setOffset(page.nextOffset)}>Next</button></div>
 </>}</section>{selected&&!detail&&<p role="status">Loading match…</p>}{detail&&selected===detail.id&&<Viewer key={detail.id} game={detail} bots={bots} token={token} stale={stale} onClose={()=>setSelected(null)} onRefresh={()=>setRefresh(x=>x+1)}/>}</>;
}
function MatchRow({game,open}:{game:Summary;open:(game:Summary)=>void}){return <article className="arena-bot"><div><strong>{game.white} vs {game.black}</strong><small>{resultText(game.result)} · {game.plies} plies{game.result?' · '+game.result.reason:''}</small></div><button className="orbit-cta" onClick={()=>open(game)}>{game.result?'Review':'Watch'}</button></article>;}
