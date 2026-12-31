import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Chess, type Square} from 'chess.js';
import Link from '../link';
import {AppearancePiece,PersonalAvatar,appearanceBoardProps,useAppearance} from './Appearance';
import {PRACTICE_BOTS as LEVELS} from './practiceBots';
import {PracticeBotAvatar} from './PracticeBotAvatar';
import {BookMoveBadge,OpeningBookSummary,useOpeningBook} from './OpeningBookSummary';
import './practice-bots.css';
import {ChessSoundToggle,useChessSounds} from './ChessSounds';

const EMPTY_MOVES:string[]=[];
type Color = 'w'|'b';
type Promotion = 'q'|'r'|'b'|'n';
type Game = {id:number;color:Color;level:number;moves:string[];resigned:boolean};
const names:Record<string,string>={p:'pawn',r:'rook',n:'knight',b:'bishop',q:'queen',k:'king'};
const colorName=(c:Color)=>c==='w'?'White':'Black';
const reverse=(str:string)=>str.split('').reverse().join('');
function replay(moves:string[]){const chess=new Chess();for(const move of moves)chess.move(move);return chess;}
function Piece({color,type}:{color:Color;type:string}){return <AppearancePiece className="public-piece" color={color} type={type}/>;}

export function BotGame({initialMoves=EMPTY_MOVES,back='/'}:{initialMoves?:string[];back?:string}){
  const {preferences}=useAppearance();
  const initialPosition=useMemo(()=>replay(initialMoves),[initialMoves]);
  const [level,setLevel]=useState(0),[color,setColor]=useState<Color>(()=>initialPosition.turn());
  const [game,setGame]=useState<Game|null>(null),[selected,setSelected]=useState<Square|null>(null);
  const [promotion,setPromotion]=useState<{from:Square;to:Square}|null>(null);
  const [status,setStatus]=useState<'idle'|'loading'|'thinking'|'error'>('idle');
  const [error,setError]=useState(''),[retry,setRetry]=useState(0);
  const sequence=useRef(0),drag=useRef<Square|null>(null),current=useRef<Game|null>(null);
  const chess=useMemo(()=>replay(game?.moves??[]),[game?.moves]);
  const sound=useChessSounds(game?String(game.id):null,game?.moves??EMPTY_MOVES);
  const book=useOpeningBook(game?.moves??EMPTY_MOVES,undefined,!!game);
  const displayedBook=!!game&&book.bookPlies.has(game.moves.length);
  const ended=!!game&&(game.resigned||chess.isGameOver());
  const humanTurn=!!game&&!ended&&chess.turn()===game.color;
  const history=chess.history({verbose:true});
  const last=history[history.length-1];
  const legal=selected&&humanTurn?chess.moves({square:selected,verbose:true}):[];

  function replace(next:Game|null){current.current=next;setGame(next);setSelected(null);setPromotion(null);drag.current=null;}
  function start(nextLevel=level,nextColor=color){setError('');setStatus('idle');replace({id:++sequence.current,color:nextColor,level:nextLevel,moves:[...initialMoves],resigned:false});}
  function append(snapshot:Game,from:Square,to:Square,piece?:Promotion){
    if(current.current!==snapshot||snapshot.resigned)return false;
    const position=replay(snapshot.moves);
    try{
      const move=position.move({from,to,...(piece?{promotion:piece}:{})});
      replace({...snapshot,moves:[...snapshot.moves,move.san]});return true;
    }catch{return false;}
  }
  useEffect(()=>{
    if(!game||ended||humanTurn){setStatus('idle');return;}
    const snapshot=game, strength=LEVELS[game.level];
    let closed=false,worker:Worker|null=null,ready=false,timer:ReturnType<typeof setTimeout>|undefined;
    function stop(){if(timer)clearTimeout(timer);worker?.terminate();worker=null;closed=true;}
    function fail(reason:string){if(closed)return;stop();if(current.current===snapshot){setError(reason);setStatus('error');}}
    setError('');setStatus('loading');
    try{
      worker=new Worker('/engine/stockfish-19-lite-single.js');
      timer=setTimeout(()=>fail('Stockfish did not respond. Retry the engine or restart the game.'),20000);
      const send=(line:string)=>worker?.postMessage(line);
      worker.onerror=()=>fail('Stockfish could not load in this browser. Retry or choose another browser.');
      worker.onmessage=(event:MessageEvent)=>{
        if(closed||current.current!==snapshot)return;
        for(const line of String(event.data).trim().split(/\r?\n/)){
          if(line==='uciok'){send('setoption name Hash value 16');send('setoption name Skill Level value '+strength.skill);send('isready');}
          else if(line==='readyok'&&!ready){
            ready=true;setStatus('thinking');
            const moves=replay(snapshot.moves).history({verbose:true}).map(move=>move.lan);
            send('position startpos'+(moves.length?' moves '+moves.join(' '):''));
            send('go movetime '+strength.ms);
          }else if(line.startsWith('bestmove ')&&ready){
            const m=line.match(/^bestmove ([a-h][1-8][a-h][1-8][qrbn]?)(?:\s|$)/)?.[1];
            if(!m||!append(snapshot,m.slice(0,2) as Square,m.slice(2,4) as Square,m[4] as Promotion|undefined)){fail('Stockfish returned no legal move. Retry the engine.');return;}
            stop();setStatus('idle');return;
          }
        }
      };
      send('uci');
    }catch{fail('Stockfish is unavailable in this browser.');}
    return stop;
  },[game,ended,humanTurn,retry]);

  function tryMove(from:Square,to:Square){
    const snapshot=current.current;
    if(!snapshot||snapshot.resigned)return;
    const position=replay(snapshot.moves);
    if(position.isGameOver()||position.turn()!==snapshot.color)return;
    const candidates=position.moves({square:from,verbose:true}).filter(m=>m.to===to);
    if(!candidates.length)return;
    if(candidates.some(m=>m.promotion)){setSelected(from);setPromotion({from,to});return;}
    append(snapshot,from,to);
  }
  function click(square:Square){
    if(!humanTurn||promotion)return;
    const piece=chess.get(square);
    if(selected===square){setSelected(null);return;}
    if(piece?.color===game?.color){setSelected(square);return;}
    if(selected)tryMove(selected,square);
  }
  function result(){
    if(!game)return '';
    if(game.resigned)return 'You resigned · '+LEVELS[game.level].name+' wins';
    if(chess.isCheckmate())return chess.turn()===game.color?'Checkmate · '+LEVELS[game.level].name+' wins':'Checkmate · You win!';
    if(chess.isDraw())return chess.isStalemate()?'Draw · Stalemate':chess.isThreefoldRepetition()?'Draw · Threefold repetition':chess.isInsufficientMaterial()?'Draw · Insufficient material':'Draw';
    return '';
  }
  function download(){
    if(!game)return;
    const position=replay(game.moves);
    const score=game.resigned?(game.color==='w'?'0-1':'1-0'):position.isCheckmate()?(position.turn()==='w'?'0-1':'1-0'):position.isDraw()?'1/2-1/2':'*';
    const exportBoard=initialMoves.length?new Chess(initialPosition.fen()):new Chess();
    for(const move of game.moves.slice(initialMoves.length))exportBoard.move(move);
    exportBoard.header('Event','OrbitChess unrated practice','White',game.color==='w'?'You':'Stockfish ('+LEVELS[game.level].name+')','Black',game.color==='b'?'You':'Stockfish ('+LEVELS[game.level].name+')','Result',score);
    const pgn=exportBoard.pgn({maxWidth:80});
    const url=URL.createObjectURL(new Blob([pgn],{type:'application/x-chess-pgn'}));
    const anchor=document.createElement('a');anchor.href=url;anchor.download='OrbitChess-practice.pgn';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const setup=<><label>Difficulty <select value={level} onChange={e=>setLevel(Number(e.target.value))}>{LEVELS.map((l,i)=><option key={l.skill} value={i}>{l.name} · {l.label}</option>)}</select></label><label>Play as <select value={color} onChange={e=>setColor(e.target.value as Color)}><option value="w">White</option><option value="b">Black</option></select></label></>;
  const resultLabel=result(),chosen=LEVELS[level],opponent=game?LEVELS[game.level]:chosen;
  const botLine=ended?'Good game. Shall we play again?':game?.moves.length===initialMoves.length&&humanTurn?opponent.greeting:humanTurn?opponent.reply:opponent.thinking;
  return <main className="public-play">
    <header className="public-play-header"><a href="/" className="public-brand"><img src="/orbitchess-icon.svg" alt=""/><span>OrbitChess</span></a><span className="public-mode">Unrated practice</span><Link className="orbit-cta" href={back}>Back</Link></header>
    <div className="public-play-content">
    {!game?<section className="bot-lab">
      <div className="bot-lab-title"><div><div className="orbit-eyebrow">ORBITCHESS · PRACTICE LAB</div><h1>{initialMoves.length?'Practice from this position':'Choose your rival.'}</h1><p>{initialMoves.length?'Choose a character and continue from the selected position. Your original game stays unchanged.':'Five personalities. Five levels. Train at your own pace against local Stockfish.'}</p></div><span className="bot-lab-chip">LOCAL · UNRATED</span></div>
      <fieldset className="bot-roster"><legend>Choose a practice bot</legend><div className="bot-roster-grid">{LEVELS.map((bot,i)=><label className={'bot-roster-card '+(level===i?'is-selected':'')} key={bot.id} style={{'--bot-accent':bot.color,'--bot-bg':bot.bg} as React.CSSProperties}><input type="radio" name="practice-bot" value={i} checked={level===i} onChange={()=>setLevel(i)}/><PracticeBotAvatar bot={bot}/><div className="bot-card-text"><span className="bot-level-tag">{bot.label}</span><strong>{bot.name}</strong><small>{bot.title}</small><p>{bot.description}</p></div><span className="bot-card-check" aria-hidden="true">{level===i?'✓':'+'}</span></label>)}</div></fieldset>
      <div className="bot-launch" style={{'--bot-accent':chosen.color,'--bot-bg':chosen.bg} as React.CSSProperties}><PracticeBotAvatar bot={chosen}/><div className="bot-launch-copy"><small>YOUR OPPONENT · {chosen.label.toUpperCase()}</small><h2>{chosen.name}</h2><p>“{chosen.greeting}”</p></div><div className="bot-launch-actions"><label>Play as <select value={color} onChange={e=>setColor(e.target.value as Color)}><option value="w">White</option><option value="b">Black</option></select></label><button className="orbit-cta orbit-cta--primary" onClick={()=>start()}>Start practice <span aria-hidden="true">→</span></button></div></div>
      <p className="bot-lab-note">Fictional personas use the original Stockfish 19 Lite difficulty presets. No official Elo, account or server required.{!initialMoves.length&&<> · <Link href="/arena">Build your own engine in Bot Arena →</Link></>}</p>
    </section>:
      <div className="public-game-grid">
        <section className="public-board-zone">
          <div className="public-player bot-opponent-row"><PracticeBotAvatar bot={opponent}/><div><strong>{opponent.name}</strong><small>{opponent.label} · Stockfish</small></div><span className={'public-turn '+(!ended&&!humanTurn?'active':'')}>{ended?'Finished':!humanTurn?'To move':'Computer'}</span></div>
          <div className="public-board-wrap"><div className="public-board-surface"><div className="public-board" {...appearanceBoardProps(preferences.board)} aria-label="Practice chessboard">
            {(game.color==='w'?'87654321':reverse('87654321')).split('').flatMap((rank,row)=>(game.color==='w'?'abcdefgh':reverse('abcdefgh')).split('').map((file,col)=>{
              const square=(file+rank) as Square,piece=chess.get(square),target=legal.some(m=>m.to===square),recent=last?.from===square||last?.to===square;
              return <button key={square} data-square={square} type="button" aria-label={square+(piece?' '+colorName(piece.color)+' '+names[piece.type]:' empty')+(displayedBook&&last?.to===square?' · Book move':'')} aria-pressed={selected===square}
                className={'public-square '+((row+col)%2?'dark':'light')+(selected===square?' selected':'')+(target?' legal':'')+(recent?' last':'')} onClick={()=>click(square)}
                draggable={humanTurn&&!promotion&&piece?.color===game.color}
                onDragStart={e=>{if(!humanTurn||promotion||piece?.color!==game.color){e.preventDefault();return;}drag.current=square;setSelected(square);e.dataTransfer.setData('text/plain',square);e.dataTransfer.effectAllowed='move';}}
                onDragOver={e=>{if(drag.current)e.preventDefault();}}
                onDrop={e=>{e.preventDefault();const from=drag.current;drag.current=null;if(from&&!promotion)tryMove(from,square);}}
                onDragEnd={()=>{drag.current=null;}}>
                {col===0&&<span className="public-coordinate rank">{rank}</span>}{row===7&&<span className="public-coordinate file">{file}</span>}{piece&&<Piece color={piece.color} type={piece.type}/>}{displayedBook&&last?.to===square&&<BookMoveBadge size="board"/>}
              </button>;
            }))}
          </div></div></div>
          <div className="public-player"><PersonalAvatar kind="game" allowUnidentified fallback="♙"/><div><strong>You</strong><small>{colorName(game.color)}</small></div><span className={'public-turn '+(humanTurn?'active':'')}>{ended?'Finished':humanTurn?'Your move':'Waiting'}</span></div>
          {promotion&&<div className="public-promotion" role="group" aria-label="Choose promotion"><span>Promote to</span>{(['q','r','b','n'] as const).map(p=><button key={p} aria-label={'Promote to '+names[p]} onClick={()=>{const snapshot=current.current;if(snapshot)append(snapshot,promotion.from,promotion.to,p);}}><Piece color={game.color} type={p}/></button>)}<button onClick={()=>setPromotion(null)}>Cancel</button></div>}
          <div className="public-actions">
            {!ended&&<button className="orbit-cta public-resign" onClick={()=>{const snapshot=current.current;if(snapshot)replace({...snapshot,resigned:true});}}>Resign</button>}
            <button className="orbit-cta" onClick={()=>start(game.level,game.color)}>Restart</button>
            <button className="orbit-cta" onClick={download}>Download PGN</button><ChessSoundToggle {...sound}/>
          </div>
        </section>
        <aside className="public-game-info"><div className="bot-active-profile" style={{'--bot-accent':opponent.color,'--bot-bg':opponent.bg} as React.CSSProperties}><PracticeBotAvatar bot={opponent}/><div><small>{opponent.label.toUpperCase()} · STOCKFISH</small><strong>{opponent.name}</strong><p>{opponent.title}</p></div></div><div className="orbit-eyebrow">LOCAL · UNRATED</div><h1 aria-live="polite">{resultLabel|| (humanTurn?'Your move':status==='error'?'Engine unavailable':status==='loading'?'Loading Stockfish…':opponent.name+' is thinking…')}</h1>
          {status!=='error'&&<p className="bot-speech" style={{'--bot-accent':opponent.color} as React.CSSProperties}>“{botLine}”</p>}
          {error&&status==='error'&&<><p role="alert">{error}</p><button className="orbit-cta" onClick={()=>setRetry(r=>r+1)}>Retry engine</button></>}
          <OpeningBookSummary moves={game.moves} analysis={book}/><div className="public-history"><h2>Move history</h2>{game.moves.length?<ol>{Array.from({length:Math.ceil(game.moves.length/2)},(_,i)=><li key={i}><span>{i+1}.</span><span className="book-move-list">{game.moves[i*2]}{book.bookPlies.has(i*2+1)&&<BookMoveBadge/>}</span><span className="book-move-list">{game.moves[i*2+1]||'—'}{book.bookPlies.has(i*2+2)&&<BookMoveBadge/>}</span></li>)}</ol>:<p>Make the first move.</p>}</div>
          <p className="public-note">Untimed local practice. No game, rating or moves are sent to the online service. Difficulty changes apply to the next game.</p>
          <div className="bot-settings">{setup}</div><button className="orbit-cta orbit-cta--primary" onClick={()=>start()}>New practice game</button><button className="orbit-cta" onClick={()=>{if(!ended&&!window.confirm('Leave this practice game?'))return;replace(null);setError('');setStatus('idle');}}>Choose a different character</button>
          <small><a href="/engine/Copying.txt" target="_blank" rel="noreferrer">Stockfish GPLv3</a> · <a href="/engine/SOURCE.txt" target="_blank" rel="noreferrer">Source</a></small>
        </aside>
      </div>}
    </div>
  </main>;
}
