import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Chess,type Square as ChessSquare} from 'chess.js';
import Link from '../link';
import {useRouter} from '../navigation';
import {command,newSession,readToken,saveToken,PublicError,publicApi,checkPublicHealth,formatName,type TimeFormat,type State,type Game,type Color} from './publicClient';
import {AnalysisPanel,EvaluationBar,replay} from './AnalysisPanel';
import {emptyReview,gradeClass,type ReviewData} from './reviewModel';

const files='abcdefgh',ranks='87654321';
const pieceNames:Record<string,string>={p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen',k:'king'};
const colorName=(c:Color)=>c==='w'?'White':'Black';
function Piece({color,type}:{color:Color;type:string}){return <img className="public-piece" draggable={false} alt="" src={'/pieces/'+color+type.toUpperCase()+'.svg'}/>;}
export function formatClock(ms:number){const t=Math.max(0,ms);if(t<10000){const tenths=Math.ceil(t/100);return '0:'+String(Math.floor(tenths/10)).padStart(2,'0')+'.'+(tenths%10);}const seconds=Math.ceil(t/1000);return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');}
function resultText(game:Game){
  if(!game.result)return '';
  const {reason,winner}=game.result;
  const reasonText:Record<string,string>={checkmate:'Checkmate',draw:'Draw',resigned:'Resignation',disconnected:'Connection timeout','time-limit':'Session time limit','move-limit':'Move limit',timeout:'Time expired',agreement:'Draw agreed','not-ready':'Players not ready'};
  const outcome=winner===null?'Draw':winner===game.color?'You won':'You lost';
  return outcome+' · '+(reasonText[reason]||reason);
}

export function PublicGame({requestedFormat='rapid'}:{requestedFormat?:TimeFormat}){
  const router=useRouter();
  const [state,setState]=useState<State>({state:'idle'}),[phase,setPhase]=useState<'starting'|'ready'|'failed'>('starting');
  const [error,setError]=useState(''),[online,setOnline]=useState(false),[busy,setBusy]=useState(false);
  const [selected,setSelected]=useState<ChessSquare|null>(null),[promotion,setPromotion]=useState<{from:ChessSquare;to:ChessSquare;queued?:boolean}|null>(null);
  const [reviewPly,setReviewPly]=useState<number|null>(null),[clockTick,setClockTick]=useState(0);
  const [reviewData,setReviewData]=useState<ReviewData>(emptyReview);
  const receivedAt=useRef(0);
  const token=useRef(''),running=useRef(false),mounted=useRef(false),epoch=useRef(0),pollTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const latest=useRef<State>({state:'idle'});
  const apply=useCallback((next:State)=>{
    const previous=latest.current;
    if(previous.state==='game'&&next.state==='game'&&previous.game.id===next.game.id&&previous.game.revision>next.game.revision)return;
    receivedAt.current=performance.now();setClockTick(receivedAt.current);
    latest.current=next;setState(next);setOnline(true);
  },[]);
  const report=useCallback((e:unknown)=>{
    setError(e instanceof Error?e.message:'Could not reach the chess server.');
    if(e instanceof PublicError&&e.status===401){token.current='';saveToken('');setPhase('failed');}
    if(e instanceof PublicError&&e.status===0)setOnline(false);
  },[]);
  const connect=useCallback(async()=>{
    if(running.current||!publicApi)return;
    running.current=true;const generation=++epoch.current;setPhase('starting');setError('');
    try{
      if(!await checkPublicHealth(requestedFormat))throw new PublicError('The timed chess server is offline or updating. Please retry shortly.',503);
      let key=readToken()||token.current;
      let current:State={state:'idle'};
      if(key){
        try{current=await command('status',key);}
        catch(e){if(e instanceof PublicError&&e.status===401){key='';saveToken('');}else throw e;}
      }
      if(!key){
        const result=await newSession();key=result.token;
        if(!/^[A-Za-z0-9_-]{43}$/.test(key))throw new Error('Game server returned an invalid session.');
        saveToken(key);
      }
      if(!mounted.current||generation!==epoch.current)return;
      token.current=key;
      if(current.state==='idle'||current.state==='waiting'&&current.format!==requestedFormat)current=await command('join',key,{format:requestedFormat});
      if(mounted.current&&generation===epoch.current){apply(current);setPhase('ready');}
    }catch(e){if(mounted.current&&generation===epoch.current){report(e);setPhase('failed');}}
    finally{running.current=false;}
  },[apply,report,requestedFormat]);
  useEffect(()=>{mounted.current=true;void connect();return()=>{mounted.current=false;if(pollTimer.current)clearTimeout(pollTimer.current);};},[connect]);
  useEffect(()=>{
    if(phase!=='ready')return;
    let stopped=false;
    async function poll(){
      if(stopped)return;
      if(!running.current&&token.current&&(latest.current.state==='waiting'||latest.current.state==='game'&&!latest.current.game.result)){
        const generation=epoch.current;
        try{const current=latest.current;const next=await command(current.state==='game'&&current.game.clock&&!current.game.ready&&!current.game.result?'ready':'status',token.current);if(!stopped&&generation===epoch.current){apply(next);setError('');}}
        catch(e){if(!stopped&&generation===epoch.current)report(e);}
      }
      if(!stopped)pollTimer.current=setTimeout(poll,1500);
    }
    pollTimer.current=setTimeout(poll,1500);
    return()=>{stopped=true;if(pollTimer.current)clearTimeout(pollTimer.current);};
  },[phase,apply,report]);
  async function act(action:'join'|'cancel'|'move'|'resign'|'draw'|'premove',body:object={}){
    if(!token.current||running.current||busy)return;
    running.current=true;setBusy(true);setError('');const generation=++epoch.current;
    try{
      const result=await command(action,token.current,body);
      if(mounted.current&&generation===epoch.current){
        apply(result);setSelected(null);setPromotion(null);if(action==='join')setReviewPly(null);
        if(action==='cancel'&&result.state==='idle')router.push('/');
      }
    }catch(e){if(mounted.current&&generation===epoch.current){report(e);setSelected(null);setPromotion(null);}}
    finally{running.current=false;if(mounted.current)setBusy(false);}
  }
  const game=state.state==='game'?state.game:null;
  const review=!!game?.result&&reviewPly!==null;
  const position=useMemo(()=>game?(review&&reviewPly!==null?replay(game.moves,reviewPly):new Chess(game.fen)):null,[game?.fen,game?.id,reviewPly,review]); // replay only after result
  const legal=useMemo(()=>selected&&position&&!review?position.moves({square:selected,verbose:true}):[],[position,selected,review]);
  const replayedMoves=review&&position?position.history({verbose:true}):[];
  const lastMove=review?replayedMoves[replayedMoves.length-1]??null:game?.lastMove;
  useEffect(()=>{setSelected(null);setPromotion(null);},[game?.id,game?.revision]);
  useEffect(()=>{setReviewPly(null);setReviewData(emptyReview());},[game?.id]);
  const active=!!game&&!game.result&&(!game.clock||game.clock.running);
  const runningClock=game?.clock?.running===true;
  useEffect(()=>{if(!runningClock)return;const id=setInterval(()=>setClockTick(performance.now()),150);return()=>clearInterval(id);},[runningClock]);
  const canMove=!!game&&online&&active&&game.turn===game.color&&!busy;
  const canPremove=!!game&&game.premove!==undefined&&online&&active&&game.turn!==game.color&&!busy;
  const canSelect=canMove||canPremove;
  function clockLabel(side:Color){if(!game?.clock)return null;const clock=game.clock;const ticking=clock.running&&game.turn===side;const remaining=clock[side]-(ticking?Math.max(0,clockTick-receivedAt.current):0);return <span className={'public-clock '+(ticking?'active':'')+(remaining<=10000?' low':'')} aria-label={colorName(side)+' time '+formatClock(remaining)}>{formatClock(remaining)}</span>;}
  const opponent=game?.color==='w'?'b':'w';
  function attempt(from:ChessSquare,to:ChessSquare){
    if(!canSelect||!position||!game)return;
    if(canPremove){
      const piece=position.get(from);
      if(!piece||piece.color!==game.color||from===to){setSelected(null);return;}
      if(piece.type==='p'&&to[1]===(game.color==='w'?'8':'1')){setPromotion({from,to,queued:true});return;}
      void act('premove',{action:'queue',from,to,revision:game.revision});return;
    }
    const moves=position.moves({square:from,verbose:true}).filter(m=>m.to===to);
    if(!moves.length){setSelected(null);return;}
    if(moves.some(m=>m.promotion)){setPromotion({from,to});return;}
    void act('move',{from,to,revision:game.revision});
  }
  function click(square:ChessSquare){
    if(!canSelect||!position||!game)return;
    const piece=position.get(square);
    if(canPremove&&selected&&square!==selected&&piece?.color!==game.color){attempt(selected,square);return;}
    if(selected&&legal.some(move=>move.to===square)){attempt(selected,square);return;}
    setSelected(piece?.color===game.color?(selected===square?null:square):null);
  }
  function quit(){
    if(game&&!game.result){if(window.confirm('Resign this game?'))void act('resign');}
    else if(state.state==='waiting')void act('cancel');
    else router.push('/');
  }
  if(!publicApi)return <main className="public-wait"><h1>Play online on the official website</h1><a className="orbit-cta orbit-cta--primary" href="https://chess.devorbit.co.za/">Open OrbitChess</a></main>;
  return <main className="public-play">
    <header className="public-play-header"><button type="button" onClick={quit} className="public-brand"><img src="/orbitchess-icon.svg" alt=""/><span>OrbitChess</span></button><span className="public-mode"><span className={'public-dot '+(online?'':'offline')}/> {game?formatName(game.format):formatName(requestedFormat)}</span><button type="button" className="orbit-cta" disabled={busy} onClick={quit}>Back</button></header>
    <div className="public-play-content">
      {error&&<p className="public-message public-error" role="alert">{error}</p>}
      {phase==='starting'&&!game&&<section className="public-wait"><div className="public-spinner"/><h1>Connecting to OrbitChess…</h1><p>Connecting to the online game service. No private link required.</p><Link className="orbit-cta" href="/">Back to home</Link></section>}
      {phase==='failed'&&<section className="public-wait"><h1>Online play is unavailable</h1><p>Retry the connection or come back when the server is available.</p><button className="orbit-cta orbit-cta--primary" onClick={connect}>Try again</button><Link className="orbit-cta" href="/">Back to home</Link></section>}
      {phase==='ready'&&state.state==='waiting'&&<section className="public-wait"><div className="public-spinner"/><p className="orbit-eyebrow">AUTOMATIC MATCHMAKING</p><h1>Finding your opponent…</h1><p>{formatName(state.format??requestedFormat)} · We'll start the board when another player chooses the same format.</p><button className="orbit-cta" onClick={()=>void act('cancel')} disabled={busy}>Cancel search</button></section>}
      {phase==='ready'&&state.state==='idle'&&<section className="public-wait"><h1>Ready for a game?</h1><p>Your search ended. Start a new casual match.</p><button className="orbit-cta orbit-cta--primary" onClick={()=>void act('join',{format:requestedFormat})} disabled={busy}>Find an opponent</button></section>}
      {phase==='ready'&&game&&position&&<div className="public-game-grid">
        <section className="public-board-zone">
          <div className="public-player"><span className="public-avatar">♟</span><div><strong>Opponent</strong><small>{colorName(opponent)}</small></div>{clockLabel(opponent)??<span className={'public-turn '+(game.turn!==game.color&&!game.result?'active':'')}>{game.turn!==game.color&&!game.result?'To move':'Guest'}</span>}</div>
          <div className={'public-board-wrap '+(review?'with-evaluation':'')}>{review&&<EvaluationBar evaluation={reviewData.evaluations[reviewPly!]} flipped={game.color==='b'}/>}<div className="public-board" aria-label="Chessboard">
            {(game.color==='w'?ranks:ranks.split('').reverse().join('')).split('').flatMap((rank,row)=>(game.color==='w'?files:files.split('').reverse().join('')).split('').map((file,col)=>{
              const square=(file+rank) as ChessSquare;const piece=position.get(square);const target=canMove&&legal.some(m=>m.to===square);const last=lastMove?.from===square||lastMove?.to===square;
              return <button key={square} type="button" aria-label={square+(piece?' '+colorName(piece.color)+' '+pieceNames[piece.type]:' empty')} aria-pressed={selected===square} className={'public-square '+((row+col)%2===0?'light':'dark')+(selected===square?' selected':'')+(last?' last':'')+(target?' legal':'')+(!review&&(game.premove?.from===square||game.premove?.to===square)?' premove':'')} onClick={()=>click(square)}
                draggable={canSelect&&piece?.color===game.color} onDragStart={e=>{if(!canSelect||piece?.color!==game.color){e.preventDefault();return;}setSelected(square);e.dataTransfer.setData('text/plain',square);}}
                onDragOver={e=>{if(canSelect)e.preventDefault();}} onDrop={e=>{e.preventDefault();const from=e.dataTransfer.getData('text/plain');if(/^[a-h][1-8]$/.test(from))attempt(from as ChessSquare,square);}}>
                {col===0&&<span className="public-coordinate rank">{rank}</span>}{row===7&&<span className="public-coordinate file">{file}</span>}{piece&&<Piece color={piece.color} type={piece.type}/>}
                {review&&lastMove?.to===square&&reviewData.grades[reviewPly!]?<span title={reviewData.grades[reviewPly!].grade} className={'board-grade grade '+gradeClass(reviewData.grades[reviewPly!].grade)}>{reviewData.grades[reviewPly!].symbol}</span>:null}
              </button>;
            }))}
          </div></div>
          <div className="public-player"><span className="public-avatar">♙</span><div><strong>You</strong><small>{colorName(game.color)} · {active&&game.turn===game.color?'Your move':'Guest'}</small></div>{clockLabel(game.color)??<span className={'public-turn '+(game.turn===game.color&&!game.result?'active':'')}>{game.turn===game.color&&!game.result?'Your move':'Guest'}</span>}</div>
          {!game.result&&<div className="public-actions">
            {game.premove&&<button className="orbit-cta premove-cancel" onClick={()=>void act('premove',{action:'cancel'})} disabled={busy}>Cancel {game.premove.from}–{game.premove.to}</button>}
            <button className="orbit-cta public-resign" onClick={quit} disabled={busy}>⚑ Resign</button>
            <button className="orbit-cta" onClick={()=>void act('draw',{action:'offer'})} disabled={busy||!active||!online||!!game.drawOffer}>½ Offer draw</button>
          </div>}
          {!game.result&&game.drawOffer&&<div className="public-draw-offer" role="status">{game.drawOffer.by===game.color?<><span>Draw offered. Waiting for opponent.</span><button className="orbit-cta" disabled={busy} onClick={()=>void act('draw',{action:'withdraw',offerRevision:game.drawOffer!.revision})}>Withdraw</button></>:<><span>Opponent offers a draw.</span><button className="orbit-cta orbit-cta--primary" disabled={busy} onClick={()=>void act('draw',{action:'accept',offerRevision:game.drawOffer!.revision})}>Accept draw</button><button className="orbit-cta" disabled={busy} onClick={()=>void act('draw',{action:'decline',offerRevision:game.drawOffer!.revision})}>Decline</button></>}</div>}
          {review&&<div className="analysis-nav board-review-nav"><button aria-label="First position" onClick={()=>setReviewPly(0)} disabled={reviewPly===0}>|‹</button><button aria-label="Previous position" onClick={()=>setReviewPly(Math.max(0,reviewPly!-1))} disabled={reviewPly===0}>‹</button><span>{reviewPly}/{game.moves.length} plies</span><button aria-label="Next position" onClick={()=>setReviewPly(Math.min(game.moves.length,reviewPly!+1))} disabled={reviewPly===game.moves.length}>›</button><button aria-label="Last position" onClick={()=>setReviewPly(game.moves.length)} disabled={reviewPly===game.moves.length}>›|</button></div>}
          {game.result&&<div className="public-actions"><button className="orbit-cta orbit-cta--primary" onClick={()=>setReviewPly(game.moves.length)}>Review game</button><button className="orbit-cta" onClick={()=>void act('join',{format:requestedFormat})} disabled={busy}>Play again</button></div>}
          {promotion&&<div className="public-promotion"  role="group" aria-label="Choose promotion"><span>Promote to</span>{(['q','r','b','n'] as const).map(piece=><button key={piece} aria-label={'Promote to '+pieceNames[piece]} onClick={()=>void act(promotion.queued?'premove':'move',{...(promotion.queued?{action:'queue'}:{}),from:promotion.from,to:promotion.to,promotion:piece,revision:game.revision})}><Piece color={game.color} type={piece}/></button>)}<button onClick={()=>setPromotion(null)}>Cancel</button></div>}
        </section>
        <aside className="public-game-info"><div className="orbit-eyebrow">{formatName(game.format)} · CASUAL</div><h1 aria-live="polite">{game.result?resultText(game):!online?'Reconnecting…':!active?'Starting clocks…':game.turn===game.color?'Your move':'Opponent’s move'}</h1><p>{game.result?'Review the game or find another opponent when ready.':!online?'The board will sync when the server reconnects.':!active?'Waiting for both players to connect. The clock starts automatically.':game.premove?'Premove queued: '+game.premove.from+'–'+game.premove.to+'. It runs only if legal.':canPremove?'Tap your piece and destination to queue one premove.':'Server-verified moves. Tap a piece and a legal square to play.'}</p><div className="public-history"><h2>Move history</h2>{game.moves.length?<ol>{Array.from({length:Math.ceil(game.moves.length/2)},(_,i)=><li key={i}><span>{i+1}.</span>{game.result?<><button className={reviewPly===i*2+1?'review-move active':'review-move'} onClick={()=>setReviewPly(i*2+1)}>{game.moves[i*2]}{reviewData.grades[i*2+1]&&<span title={reviewData.grades[i*2+1].grade} className={'grade move-grade '+gradeClass(reviewData.grades[i*2+1].grade)}>{reviewData.grades[i*2+1].symbol}</span>}</button>{game.moves[i*2+1]?<button className={reviewPly===i*2+2?'review-move active':'review-move'} onClick={()=>setReviewPly(i*2+2)}>{game.moves[i*2+1]}{reviewData.grades[i*2+2]&&<span title={reviewData.grades[i*2+2].grade} className={'grade move-grade '+gradeClass(reviewData.grades[i*2+2].grade)}>{reviewData.grades[i*2+2].symbol}</span>}</button>:<span>—</span>}</>:<><span>{game.moves[i*2]}</span><span>{game.moves[i*2+1]||'—'}</span></>}</li>)}</ol>:<p>Make the first move.</p>}</div>
          {game.result?(reviewPly!==null?<AnalysisPanel game={game} ply={reviewPly} onPly={setReviewPly} data={reviewData} onData={setReviewData}/>:<p className="public-note">Review the finished match with free Stockfish analysis.</p>):<p className="public-note">No camera, microphone, chat or ranking in this public beta. Guest sessions are temporary; IP addresses are used for rate limiting. Private video play is separate.</p>}
        </aside>
      </div>}
    </div>
  </main>;
}
