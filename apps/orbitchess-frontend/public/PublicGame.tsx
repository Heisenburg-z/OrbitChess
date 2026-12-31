
import {ProfileAvatar} from './ProfileIdentity';
import {CountryFlag} from './CountryFlag';
import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Chess,type Square as ChessSquare} from 'chess.js';
import Link from '../link';
import {AppearancePiece,PersonalAvatar,appearanceBoardProps,useAppearance} from './Appearance';
import {PlayerName,playerPath} from './PlayerLinks';
import {useRouter} from '../navigation';
import {command as chessCommand,newSession,readToken,saveToken,readAccountToken,saveAccountToken,accountGame,accountCapability,request,PublicError,publicApi,checkPublicHealth,formatName,type TimeFormat,type State,type Game,type Color} from './publicClient';
import {AnalysisPanel,EvaluationBar,replay,download} from './AnalysisPanel';
import {StudySaveButton} from './StudySaveButton';
import {emptyReview,initialExplorationPly,type ReviewData,type Evaluation} from './reviewModel';
import {VariationPanel} from './VariationPanel';
import {BoardArrows,type BoardMark} from './BoardArrows';
import {MoveGradeBadge} from './MoveGradeBadge';
import {BookMoveBadge,OpeningBookSummary,useOpeningBook} from './OpeningBookSummary';
import {BOOK_COLOR} from './openingBookModel';
import {gradeVisual,reviewMarks} from './reviewPresentation';
import {MatchChat} from './MatchChat';
import {VideoPeer} from './VideoPeer';
import type {VideoSession} from './VideoChess';
import {preparePractice} from './practicePosition';
import type {SavedGameDetail} from './publicClient';
import {GameResultOverlay} from './GameResultOverlay';
import {ChessSoundToggle,useChessSounds} from './ChessSounds';
import {previewMove,moveConfirmed,canSendBuffered,livePollDelay,keyboardBoardClick,isRecaptureTarget,type BoardMove,type MovePreview,type PremoveIntent} from './boardInputModel';
type PublicSavedGame=Pick<SavedGameDetail,'id'|'format'|'reason'|'winner'|'moves'|'fen'|'white'|'black'|'plies'|'whiteCountry'|'blackCountry'|'whiteAvatar'|'blackAvatar'|'whiteTitle'|'blackTitle'|'whiteElo'|'blackElo'> & {friendly?:boolean;status?:SavedGameDetail['status'];color?:Color};

const EMPTY_BOOK_MOVES:readonly string[]=[];
const files='abcdefgh',ranks='87654321';
const pieceNames:Record<string,string>={p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen',k:'king'};
const colorName=(c:Color)=>c==='w'?'White':'Black';
function Piece({color,type}:{color:Color;type:string}){return <AppearancePiece className="public-piece" color={color} type={type}/>;}
export function formatClock(ms:number){const t=Math.max(0,ms);if(t<10000){const tenths=Math.ceil(t/100);return '0:'+String(Math.floor(tenths/10)).padStart(2,'0')+'.'+(tenths%10);}const seconds=Math.ceil(t/1000);return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');}
function resultText(game:Game,spectator=false){
  if(!game.result)return '';
  const {reason,winner}=game.result;
  if(reason==='server-restart')return 'Game aborted · Server restarted';
  if(reason==='not-ready')return 'Game aborted · Players not ready';
  if(reason==='time-limit'||reason==='move-limit'||reason==='disconnected'&&winner===null)return 'Game ended · No rated result';
  const reasonText:Record<string,string>={checkmate:'Checkmate',draw:'Draw',resigned:'Resignation',disconnected:'Connection timeout','time-limit':'Session time limit','move-limit':'Move limit',timeout:'Time expired',agreement:'Draw agreed','not-ready':'Players not ready'};
  const outcome=winner===null?'Draw':spectator?colorName(winner)+' won':winner===game.color?'You won':'You lost';
  return outcome+' · '+(reasonText[reason]||reason);
}

export function PublicGame({requestedFormat='rapid',mode='guest',archiveId,publicArchive=false,attachChallenge=false,videoSession}:{requestedFormat?:TimeFormat;mode?:'guest'|'ranked';archiveId?:string;publicArchive?:boolean;attachChallenge?:boolean;videoSession?:VideoSession}){
  const {preferences}=useAppearance();
  const router=useRouter();
  const ranked=mode==='ranked',video=!!videoSession,backPath=video?'/video':publicArchive?'/players':attachChallenge?'/dashboard':ranked?'/account':'/';
  const videoReady=useRef(''),videoStopped=useRef(false),[mediaReady,setMediaReady]=useState(false),[mediaStopped,setMediaStopped]=useState(false);
  const command=useCallback((action:'status'|'join'|'cancel'|'resign'|'move'|'ready'|'draw'|'premove'|'chat'|'signal'|'leave',key:string,body:object={})=>videoSession?request<State>('video/'+action,{...body,nonce:videoSession.nonce,...(action==='join'?{consent:true,adult:true,preview:true}:{}),...(action==='ready'?{connected:true}:{})},key):chessCommand(action as Parameters<typeof chessCommand>[0],key,body),[videoSession]);
  const stopVideo=useCallback(()=>{if(!videoSession)return;videoStopped.current=true;videoReady.current='';setMediaReady(false);setMediaStopped(true);videoSession.stop();},[videoSession]);
  const [state,setState]=useState<State>({state:'idle'}),[phase,setPhase]=useState<'starting'|'ready'|'failed'>('starting');
  const [error,setError]=useState(''),[online,setOnline]=useState(false),[busy,setBusy]=useState(false);
  const connectionError=useRef(false);
  const [selected,updateSelected]=useState<ChessSquare|null>(null),selectedRef=useRef<ChessSquare|null>(null);
  const setSelected=useCallback((square:ChessSquare|null)=>{selectedRef.current=square;updateSelected(square);},[]);
  const [promotion,setPromotion]=useState<{from:ChessSquare;to:ChessSquare;queued?:{gameId:string;ply:number;revision:number};observed?:{gameId:string;revision:number};local?:boolean}|null>(null);
  const [reviewPly,setReviewPly]=useState<number|null>(null),[clockTick,setClockTick]=useState(0);
  const [dismissedResult,setDismissedResult]=useState(''),[autoReviewGame,setAutoReviewGame]=useState('');
  const [reviewData,setReviewData]=useState<ReviewData>(emptyReview);
  const [exploring,setExploring]=useState(false),[branch,setBranch]=useState<string[]>([]);
  const [variationEval,setVariationEval]=useState<Evaluation|undefined>();
  const [marks,setMarks]=useState<BoardMark[]>([]),[previewMark,setPreviewMark]=useState<BoardMark|null>(null);
  const [showReviewArrows,setShowReviewArrows]=useState(true);
  const pointerStart=useRef<{square:ChessSquare;button:number;pointerId:number;drag:boolean;gameId:string}|null>(null);
  const lastPointerRelease=useRef<{x:number;y:number;at:number}|null>(null);
  const [pendingPremove,setPendingPremove]=useState<{from:ChessSquare;to:ChessSquare}|null>(null);
  const [optimistic,setOptimistic]=useState<MovePreview|null>(null),[boardFlight,setBoardFlight]=useState<'move'|'premove'|null>(null);
  const buffered=useRef<PremoveIntent|null>(null),flight=useRef<'move'|'premove'|null>(null),preview=useRef<MovePreview|null>(null);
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
    connectionError.current=e instanceof PublicError&&e.status===0;
    setError(e instanceof Error?e.message:'Could not reach the chess server.');
    if(e instanceof PublicError&&e.status===401&&!publicArchive){token.current='';(ranked?saveAccountToken:saveToken)('');setPhase('failed');}
    if(e instanceof PublicError&&e.status===0)setOnline(false);
    if(videoSession&&e instanceof PublicError&&[0,401,403].includes(e.status))stopVideo();
  },[ranked,publicArchive,videoSession,stopVideo]);
  const connect=useCallback(async()=>{
    if(running.current||!publicApi)return;
    running.current=true;const generation=++epoch.current;setPhase('starting');setError('');
    try{
      if(ranked&&!publicArchive&&!(await accountCapability()).available)throw new PublicError('The verified account service is updating. Guest play remains available.',503);
      if(archiveId){
        const key=readAccountToken();if(!publicArchive&&!key)throw new PublicError('Sign in to review saved games.',401);
        const saved=publicArchive?await request<PublicSavedGame>('players/game',{id:archiveId},key||undefined):await accountGame(key,archiveId);
        const chess=replay(saved.moves,saved.moves.length),played=chess.history({verbose:true}),last=played[played.length-1];
        if(mounted.current&&generation===epoch.current){apply({state:'game',game:{id:saved.id,color:publicArchive?'w':saved.color??'w',fen:chess.fen(),turn:chess.turn(),revision:0,moves:saved.moves,lastMove:last?{from:last.from,to:last.to}:null,result:{reason:saved.reason,winner:saved.winner},format:saved.format,clock:null,ranked:true,friendly:saved.friendly===true,whiteName:saved.white,blackName:saved.black,whiteCountry:saved.whiteCountry,blackCountry:saved.blackCountry,whiteAvatar:saved.whiteAvatar,blackAvatar:saved.blackAvatar,whiteTitle:saved.whiteTitle,blackTitle:saved.blackTitle,whiteElo:saved.whiteElo,blackElo:saved.blackElo,saved:true}});setPhase('ready');}
        return;
      }
      if(!await checkPublicHealth(requestedFormat))throw new PublicError('The timed chess server is offline or updating. Please retry shortly.',503);
      let key=(ranked?readAccountToken():readToken())||token.current;
      if(ranked&&!key)throw new PublicError('Sign in to play ranked chess.',401);
      let current:State={state:'idle'};
      if(key&&!videoSession){
        try{current=await command('status',key);}
        catch(e){if(!ranked&&e instanceof PublicError&&e.status===401){key='';saveToken('');}else throw e;}
      }
      if(videoSession&&(videoStopped.current||!videoSession.stream.getTracks().every(t=>t.readyState==='live')))throw new PublicError('Start a new camera preview to join.',409);
      if(!key){
        const result=await newSession();key=result.token;
        if(!/^[A-Za-z0-9_-]{43}$/.test(key))throw new Error('Game server returned an invalid session.');
        saveToken(key);
      }
      if(!mounted.current||generation!==epoch.current)return;
      token.current=key;
      if(!attachChallenge&&(current.state==='idle'||current.state==='waiting'&&current.format!==requestedFormat||ranked&&current.state==='game'&&!!current.game.result))current=await command('join',key,{format:requestedFormat});
      if(mounted.current&&generation===epoch.current){apply(current);setPhase('ready');}
    }catch(e){if(mounted.current&&generation===epoch.current){if(videoSession)stopVideo();report(e);setPhase('failed');}}
    finally{running.current=false;}
  },[apply,report,requestedFormat,ranked,archiveId,publicArchive,attachChallenge,command,videoSession,stopVideo]);
  useEffect(()=>{mounted.current=true;void connect();return()=>{mounted.current=false;if(pollTimer.current)clearTimeout(pollTimer.current);};},[connect]);
  useEffect(()=>{
    if(phase!=='ready'||archiveId)return;
    let stopped=false;
    async function poll(){
      if(stopped||videoStopped.current)return;
      if(!running.current&&token.current&&(latest.current.state==='waiting'||latest.current.state==='game'&&(!latest.current.game.result||latest.current.game.ranked&&!latest.current.game.saved))){
        const generation=epoch.current;
        const current=latest.current;
        const ready=current.state==='game'&&current.game.clock&&!current.game.ready&&!current.game.result&&(!videoSession||videoReady.current===current.game.id);
        try{
          const next=ready&&current.state==='game'?await command('ready',token.current,{gameId:current.game.id}):await command('status',token.current);
          if(!stopped&&generation===epoch.current){apply(next);if(connectionError.current){connectionError.current=false;setError('');}}
        }catch(e){
          // A different tab may have entered a new room. Resync via status,
          // never retry the ready command against another game's identity.
          if(ready&&e instanceof PublicError&&e.status===409&&!stopped&&generation===epoch.current){
            try{const latestState=await command('status',token.current);if(!stopped&&generation===epoch.current){apply(latestState);if(connectionError.current){connectionError.current=false;setError('');}}}
            catch(error){if(!stopped&&generation===epoch.current)report(error);}
          }else if(!stopped&&generation===epoch.current)report(e);
        }
      }
      if(!stopped){const current=latest.current;pollTimer.current=setTimeout(poll,livePollDelay(current.state==='game'?current.game:null,running.current));}
    }
    pollTimer.current=setTimeout(poll,livePollDelay(latest.current.state==='game'?latest.current.game:null,running.current));
    return()=>{stopped=true;if(pollTimer.current)clearTimeout(pollTimer.current);};
  },[phase,apply,report,archiveId,command,videoSession]);
  async function act(action:'join'|'cancel'|'move'|'resign'|'draw'|'premove',body:object={}){
    if(!token.current||running.current)return;
    const isBoard=action==='move'||action==='premove';
    const current=latest.current;
    // Project a legal local move immediately, but never commit it to the
    // authoritative game or clock before the server accepts it.
    let projected:MovePreview|null=null;
    if(action==='move'){
      if(current.state!=='game'||(body as {gameId?:string}).gameId!==current.game.id)return;
      projected=previewMove(current.game,body as BoardMove);
      if(!projected){setSelected(null);setPromotion(null);return;}
      preview.current=projected;setOptimistic(projected);
    }
    if(isBoard){flight.current=action as 'move'|'premove';setBoardFlight(flight.current);setSelected(null);setPromotion(null);}
    running.current=true;setBusy(true);connectionError.current=false;setError('');const generation=++epoch.current;
    let nextPremove:PremoveIntent|null=null;
    try{
      const result=await command(action,token.current,body);
      if(mounted.current&&generation===epoch.current){
        apply(result);
        if(!isBoard){setSelected(null);setPromotion(null);}
        if(action==='join')setReviewPly(null);
        if(action==='cancel'&&result.state==='idle'){if(videoSession)videoSession.onExit();else router.push(backPath);}
        const intent=buffered.current;
        if(intent&&result.state==='game'&&(!projected||moveConfirmed(projected,result.game))&&canSendBuffered(intent,result.game))nextPremove=intent;
      }
    }catch(e){
      if(mounted.current&&generation===epoch.current){
        report(e);setSelected(null);setPromotion(null);
        if(e instanceof PublicError&&e.status===409){
          try{const latestState=await command('status',token.current);if(mounted.current&&generation===epoch.current)apply(latestState);}
          catch(error){if(mounted.current&&generation===epoch.current)report(error);}
        }
      }
    }
    finally{
      running.current=false;flight.current=null;preview.current=null;buffered.current=null;
      if(mounted.current){setBusy(false);setBoardFlight(null);setOptimistic(null);setPendingPremove(null);}
    }
    // Only the unsent, explicitly selected follow-up intent is eligible.
    // Never retry a rejected or ambiguous request. The server checks game,
    // ply, legal move and clock, including a single opponent-move race.
    if(nextPremove&&mounted.current&&generation===epoch.current){
      setPendingPremove({from:nextPremove.from,to:nextPremove.to});
      void act('premove',{action:'queue',...nextPremove});
    }
  }
  useEffect(()=>{if(videoSession&&phase==='ready'&&state.state==='idle')stopVideo();},[videoSession,phase,state.state,stopVideo]);
  const game=state.state==='game'?state.game:null;
  const sound=useChessSounds(game?.id??null,game?.moves??EMPTY_BOOK_MOVES,!archiveId);
  const showResult=!!game?.result&&!archiveId&&dismissedResult!==game.id;
  const review=!!game?.result&&reviewPly!==null;
  const reviewMoves=useMemo(()=>review&&game&&reviewPly!==null?[...game.moves.slice(0,reviewPly),...branch]:[],[review,game?.id,reviewPly,branch]);
  // Disable the data fetch and the analysis itself in every unfinished
  // public human game, including guest, ranked, friendly and video play.
  const originalBook=useOpeningBook(game?.result?game.moves:EMPTY_BOOK_MOVES,undefined,!!game?.result);
  const variationBook=useOpeningBook(review&&exploring?reviewMoves:EMPTY_BOOK_MOVES,undefined,review&&exploring);
  const shownBook=review&&exploring?variationBook:originalBook,shownBookMoves=review&&exploring?reviewMoves:game?.moves??EMPTY_BOOK_MOVES;
  const bookPly=review&&exploring?reviewMoves.length:reviewPly??shownBookMoves.length,displayedBook=!!game?.result&&shownBook.bookPlies.has(bookPly);
  const position=useMemo(()=>game?(review?replay(reviewMoves,reviewMoves.length):new Chess(optimistic?.gameId===game.id?optimistic.fen:game.fen)):null,[game?.fen,game?.id,reviewMoves,review,optimistic]);
  const legal=useMemo(()=>selected&&position?position.moves({square:selected,verbose:true}):[],[position,selected]);
  const replayedMoves=review&&position?position.history({verbose:true}):[];
  const lastMove=review?replayedMoves[replayedMoves.length-1]??null:optimistic?.gameId===game?.id?optimistic?.move:game?.lastMove;
  const displayedGrade=review&&!exploring&&reviewPly!==null?reviewData.grades[reviewPly]?.grade:undefined;
  const automaticMarks=reviewMarks(review,exploring,replayedMoves[replayedMoves.length-1],displayedGrade,position,reviewPly===null?undefined:exploring?variationEval:reviewData.evaluations[reviewPly],displayedBook);
  const drawnMarks=[...(showReviewArrows?automaticMarks:[]),...marks,...(previewMark?[previewMark]:[])];
  useEffect(()=>{pointerStart.current=null;buffered.current=null;setSelected(null);setPromotion(null);setReviewPly(null);setReviewData(emptyReview());setBranch([]);setExploring(false);setVariationEval(undefined);setMarks([]);setPreviewMark(null);},[game?.id]);
  const finished=!!game?.result;
  useEffect(()=>{if(video&&finished)stopVideo();},[video,finished,stopVideo]);
  useEffect(()=>{if(!videoSession)return;return()=>{videoSession.stop();const current=latest.current;if(token.current&&!videoStopped.current){const action=current.state==='game'&&!current.game.result?'leave':current.state==='waiting'?'cancel':null;if(action)void command(action,token.current,current.state==='game'?{gameId:current.game.id}:{}).catch(()=>{});}};},[videoSession,command]);
  const connected=useCallback((ready:boolean)=>{videoReady.current=ready&&latest.current.state==='game'?latest.current.game.id:'';setMediaReady(ready);},[]);
  const leaveVideo=useCallback((message?:string,safety?:{action:'report'|'block';reason?:string})=>{
    if(!videoSession)return;stopVideo();
    const current=latest.current,key=token.current;
    // Stop devices first, independent of network success.
    if(!key||current.state==='idle'){videoSession.onExit(message);return;}
    const leave=()=>command(current.state==='game'?'leave':'cancel',key,current.state==='game'?{gameId:current.game.id}:{});
    void (safety&&current.state==='game'?command('chat',key,{gameId:current.game.id,...safety}):leave()).then(result=>{if(mounted.current)apply(result);videoSession.onExit(message??(safety?.action==='report'?'Report received. Your camera and mic are off.':safety?.action==='block'?'Player blocked. Your camera and mic are off.':undefined));}).catch(e=>{if(safety)void leave().catch(()=>{});if(mounted.current)setError((message?message+' ':'')+(safety?'Could not confirm report or block. ':'')+(e instanceof Error?e.message:'Video session ended.'));});
  },[videoSession,stopVideo,command,apply]);
  const signal=useCallback(async(type:'offer'|'answer',sdp:string)=>{const current=latest.current;if(!videoSession||videoStopped.current||current.state!=='game')throw Error('Video session ended.');await command('signal',token.current,{gameId:current.game.id,type,sdp});},[videoSession,command]);

  useEffect(()=>{
    if(!game||!finished)return;
    // Open the hypothetical board immediately. If checkmate/stalemate makes
    // the final board immutable, begin one ply earlier to explore alternatives.
    setReviewPly(initialExplorationPly(game.moves));setExploring(true);setBranch([]);setVariationEval(undefined);setSelected(null);setPromotion(null);setMarks([]);setPreviewMark(null);
  },[game?.id,finished]);
  useEffect(()=>{
    if(!game){setSelected(null);setPromotion(null);return;}
    if(game.result)return;
    // Polling or a draw offer must not erase a user's in-progress drag/click.
    if(selectedRef.current&&position?.get(selectedRef.current)?.color!==game.color&&!preview.current)setSelected(null);
  },[game?.revision,game?.result,game?.id]);
  const active=!!game&&!game.result&&(!game.clock||game.clock.running)&&(!video||mediaReady&&!mediaStopped);
  const runningClock=game?.clock?.running===true;
  useEffect(()=>{if(!runningClock)return;const id=setInterval(()=>setClockTick(performance.now()),150);return()=>clearInterval(id);},[runningClock]);
  const canMove=!!game&&online&&active&&game.turn===game.color&&!busy;
  const canPremove=!!game&&game.premove!==undefined&&online&&active&&((optimistic?.gameId===game.id&&boardFlight==='move')||(game.turn!==game.color&&(!busy||boardFlight==='premove')));
  const canExplore=review&&!!position&&!position.isGameOver();
  const canSelect=canMove||canPremove||canExplore;
  const selectColor=review?position?.turn():game?.color;
  const displayedPremove=pendingPremove??game?.premove;
  const navigateReview=useCallback((ply:number)=>{
    setReviewPly(ply);setBranch([]);setVariationEval(undefined);setSelected(null);setPromotion(null);setMarks([]);setPreviewMark(null);
  },[]);
  useEffect(()=>{
    if(!review||reviewPly===null||showResult)return;
    const max=game!.moves.length;
    function key(e:KeyboardEvent){
      const element=e.target as HTMLElement|null;
      if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||element?.matches('input,textarea,select,[contenteditable="true"]'))return;
      const next=e.key==='ArrowUp'?0:e.key==='ArrowDown'?max:e.key==='ArrowLeft'?Math.max(0,reviewPly!-1):e.key==='ArrowRight'?Math.min(max,reviewPly!+1):null;
      if(next===null)return;e.preventDefault();navigateReview(next);
    }
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
  },[review,reviewPly,game?.moves.length,navigateReview,showResult]);
  function clockLabel(side:Color){if(!game?.clock)return null;const clock=game.clock;const ticking=clock.running&&game.turn===side;const remaining=clock[side]-(ticking?Math.max(0,clockTick-receivedAt.current):0);return <span className={'public-clock '+(ticking?'active':'')+(remaining<=10000?' low':'')} aria-label={colorName(side)+' time '+formatClock(remaining)}>{formatClock(remaining)}</span>;}
  const opponent=game?.color==='w'?'b':'w';
  function showGameReview(ply:number){navigateReview(ply);setExploring(false);}
  function chooseResult(choice:'analysis'|'review'){if(!game?.result)return;setDismissedResult(game.id);if(choice==='review'){setAutoReviewGame(game.id);showGameReview(game.moves.length);}else{setAutoReviewGame('');navigateReview(initialExplorationPly(game.moves));setExploring(true);}}
  function addVariation(from:ChessSquare,to:ChessSquare,piece?:'q'|'r'|'b'|'n'){
    if(!review||!position||position.isGameOver())return;
    const next=replay(reviewMoves,reviewMoves.length);
    try{
      const move=next.move({from,to,...(piece?{promotion:piece}:{})});
      setExploring(true);setBranch(old=>[...old,move.san]);setVariationEval(undefined);setSelected(null);setPromotion(null);setMarks([]);
    }catch{setSelected(null);setPromotion(null);}
  }
  function queuePremove(from:ChessSquare,to:ChessSquare,observed:{gameId:string;ply:number;revision:number},piece?:'q'|'r'|'b'|'n'){
    const intent={from,to,...observed,...(piece?{promotion:piece}:{})};
    setSelected(null);setPromotion(null);
    if(running.current){if(!flight.current)return;buffered.current=intent;setPendingPremove({from,to});return;}
    const current=latest.current;if(current.state!=='game'||!canSendBuffered(intent,current.game))return;
    setPendingPremove({from,to});void act('premove',{action:'queue',...intent});
  }
  function attempt(from:ChessSquare,to:ChessSquare){
    if(!canSelect||!position||!game)return;
    if(canPremove){
      const piece=position.get(from);
      if(!piece||piece.color!==game.color||from===to){setSelected(null);return;}
      const observed={gameId:game.id,ply:preview.current?.gameId===game.id?preview.current.ply:game.moves.length,revision:game.revision};
      if(piece.type==='p'&&to[1]===(game.color==='w'?'8':'1')){setPromotion({from,to,queued:observed});return;}
      queuePremove(from,to,observed);return;
    }
    const moves=position.moves({square:from,verbose:true}).filter(m=>m.to===to);
    if(!moves.length){setSelected(null);return;}
    if(moves.some(m=>m.promotion)){setPromotion({from,to,local:review,observed:{gameId:game.id,revision:game.revision}});return;}
    if(review){addVariation(from,to);return;}
    void act('move',{gameId:game.id,from,to,revision:game.revision});
  }
  function click(square:ChessSquare){
    if(!canSelect||!position||!game)return;
    if(!connectionError.current)setError('');
    const currentSelection=selectedRef.current,piece=position.get(square);
    if(canPremove&&currentSelection&&square!==currentSelection&&(piece?.color!==selectColor||isRecaptureTarget(position,currentSelection,square))){attempt(currentSelection,square);return;}
    if(currentSelection&&position.moves({square:currentSelection,verbose:true}).some(move=>move.to===square)){attempt(currentSelection,square);return;}
    setSelected(piece?.color===selectColor?(currentSelection===square?null:square):null);
  }
  function squareAt(e:React.PointerEvent):ChessSquare|null{
    const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-square]');
    const square=target?.getAttribute('data-square');return target&&e.currentTarget.contains(target)&&square&&/^[a-h][1-8]$/.test(square)?square as ChessSquare:null;
  }
  function pointerDown(e:React.PointerEvent<HTMLDivElement>){
    if(!e.isPrimary||!game||e.button!==0&&e.button!==2)return;
    const square=squareAt(e);if(!square)return;
    if(e.button===2&&e.pointerType!=='mouse')return;
    e.preventDefault();
    try{e.currentTarget.setPointerCapture(e.pointerId);}catch{/* Pointer may have ended. */}
    if(e.button===0){setMarks([]);setPreviewMark(null);}
    pointerStart.current={square,button:e.button,pointerId:e.pointerId,drag:canSelect&&position?.get(square)?.color===selectColor,gameId:game.id};
  }
  function pointerMove(e:React.PointerEvent){
    const start=pointerStart.current;if(start?.pointerId===e.pointerId&&start.button===2&&(e.buttons & 2)){const square=squareAt(e);if(square)setPreviewMark({from:start.square,to:square});}
  }
  function pointerUp(e:React.PointerEvent<HTMLDivElement>){
    const start=pointerStart.current;if(!start||start.pointerId!==e.pointerId)return;
    pointerStart.current=null;setPreviewMark(null);
    if(!game||start.gameId!==game.id)return;
    const square=squareAt(e);if(!square)return;
    if(start.button===2){
      e.preventDefault();const mark={from:start.square,to:square};
      setMarks(old=>old.some(a=>a.from===mark.from&&a.to===mark.to)?old.filter(a=>a.from!==mark.from||a.to!==mark.to):[...old.slice(-31),mark]);return;
    }
    // All physical pointer input is handled on release for touch, pen and
    // mouse. The click handler below is reserved for keyboard/AT activation.
    e.preventDefault();lastPointerRelease.current={x:e.clientX,y:e.clientY,at:performance.now()};
    if(start.square===square)click(square);
    else if(start.drag)attempt(start.square,square);
  }
  function choosePromotion(piece:'q'|'r'|'b'|'n'){
    if(!promotion||!game||busy&&!promotion.queued)return;
    if(promotion.local){addVariation(promotion.from,promotion.to,piece);return;}
    if(promotion.queued){queuePremove(promotion.from,promotion.to,promotion.queued,piece);return;}
    if(!promotion.observed||promotion.observed.gameId!==game.id){setPromotion(null);return;}
    void act('move',{...promotion.observed,from:promotion.from,to:promotion.to,promotion:piece});
  }
  function quit(){
    if(videoSession){if(game?.result||mediaStopped)videoSession.onExit();else leaveVideo();return;}
    if(game&&!game.result){if(window.confirm('Resign this game?'))void act('resign',{gameId:game.id});}
    else if(state.state==='waiting')void act('cancel');
    else router.push(backPath);
  }
  if(!publicApi)return <main className="public-wait"><h1>Play online on the official website</h1><a className="orbit-cta orbit-cta--primary" href="https://chess.devorbit.co.za/">Open OrbitChess</a></main>;
  return <main className={'public-play'+(video?' video-game':'')}>
    <header className="public-play-header"><button type="button" onClick={quit} className="public-brand"><img src="/orbitchess-icon.svg" alt=""/><span>OrbitChess</span></button><span className="public-mode"><span className={'public-dot '+(online?'':'offline')}/> {video?'Video · Unrated':publicArchive?'Public replay':archiveId?'Saved game':game?.friendly?'Friendly · Unrated':game?.ranked?'Ranked':ranked?'Ranked':'Guest'} · {game?formatName(game.format):formatName(requestedFormat)}</span><button type="button" className="orbit-cta" disabled={!video&&busy} onClick={quit}>Back</button></header>
    {showResult&&game&&<GameResultOverlay game={game} token={token.current} onChoose={chooseResult}/>}
    <div className="public-play-content">
      {error&&(!game||phase!=='ready')&&<p className="public-message public-error" role="alert">{error}</p>}
      {phase==='starting'&&!game&&<section className="public-wait"><div className="public-spinner"/><h1>Connecting to OrbitChess…</h1><p>Connecting to the online game service. No private link required.</p><Link className="orbit-cta" href={backPath}>{publicArchive?'Player directory':ranked?'Player dashboard':'Back to home'}</Link></section>}
      {phase==='failed'&&<section className="public-wait"><h1>{archiveId?'Replay unavailable':'Online play is unavailable'}</h1><p>{archiveId?'This completed game may be private, unavailable, or no longer shared.':'Retry the connection or come back when the server is available.'}</p><button className="orbit-cta orbit-cta--primary" onClick={videoSession?()=>videoSession.onExit():connect}>{videoSession?'Start a new preview':'Try again'}</button><Link className="orbit-cta" href={backPath}>{publicArchive?'Player directory':ranked?'Player dashboard':'Back to home'}</Link></section>}
      {phase==='ready'&&state.state==='waiting'&&<section className="public-wait"><div className="public-spinner"/><p className="orbit-eyebrow">AUTOMATIC MATCHMAKING</p><h1>Finding your opponent…</h1><p>{formatName(state.format??requestedFormat)} · We'll start the board when another player chooses the same format.</p><button className="orbit-cta" onClick={()=>videoSession?leaveVideo():void act('cancel')} disabled={!video&&busy}>Cancel search</button></section>}
      {phase==='ready'&&state.state==='idle'&&attachChallenge&&<section className="public-wait"><h1>No active friendly game</h1><p>Accept a friend challenge from your dashboard first.</p><Link className="orbit-cta orbit-cta--primary" href="/dashboard">Player dashboard</Link></section>}
      {phase==='ready'&&state.state==='idle'&&!attachChallenge&&<section className="public-wait"><h1>Ready for a game?</h1><p>Your search ended. Start a new {ranked?'ranked':'casual'} match.</p><button className="orbit-cta orbit-cta--primary" onClick={()=>videoSession?videoSession.onExit():void act('join',{format:requestedFormat})} disabled={busy}>{videoSession?'Start new preview':'Find an opponent'}</button></section>}
      {phase==='ready'&&game&&position&&<div className="public-game-grid">
        <section className="public-board-zone">
          {videoSession&&game.video&&!game.video.closed&&!game.result&&!mediaStopped&&<VideoPeer key={game.id} gameId={game.id} color={game.color} meta={game.video} stream={videoSession.stream} onSignal={signal} onReady={connected} onLeave={leaveVideo} onSafety={(action,reason)=>leaveVideo(undefined,{action,reason})}/>}
          {video&&mediaStopped&&!game.result&&<p role="status" className="public-message">Your camera and microphone are off. Return to the preview to start another match.</p>}
          <div className="public-player"><CountryFlag country={opponent==='w'?game.whiteCountry:game.blackCountry}/><ProfileAvatar kind="game" avatar={opponent==='w'?game.whiteAvatar:game.blackAvatar} handle={opponent==='w'?game.whiteName:game.blackName} fallback="♟"/><div><strong>{game.ranked?<PlayerName handle={game.color==='w'?game.blackName:game.whiteName} fallback="Opponent" title={opponent==='w'?game.whiteTitle:game.blackTitle} newTab={!game.result}/>: 'Opponent'}{(opponent==='w'?game.whiteElo:game.blackElo)!=null&&' · '+(opponent==='w'?game.whiteElo:game.blackElo)}</strong><small>{colorName(opponent)}</small></div>{clockLabel(opponent)??<span className={'public-turn '+(game.turn!==game.color&&!game.result?'active':'')}>{game.turn!==game.color&&!game.result?'To move':game.result?'Finished':game.ranked?'Player':'Guest'}</span>}</div>
          <div className={'public-board-wrap '+(review?'with-evaluation':'')}>{review&&<EvaluationBar evaluation={exploring?variationEval:reviewData.evaluations[reviewPly!]} flipped={game.color==='b'}/>}<div className="public-board-surface" onContextMenu={e=>e.preventDefault()} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={e=>{if(pointerStart.current?.pointerId===e.pointerId){pointerStart.current=null;setPreviewMark(null);}}} onLostPointerCapture={e=>{if(pointerStart.current?.pointerId===e.pointerId){pointerStart.current=null;setPreviewMark(null);}}}><div className="public-board" {...appearanceBoardProps(preferences.board)} aria-label="Chessboard">
            {(game.color==='w'?ranks:ranks.split('').reverse().join('')).split('').flatMap((rank,row)=>(game.color==='w'?files:files.split('').reverse().join('')).split('').map((file,col)=>{
              const square=(file+rank) as ChessSquare;const piece=position.get(square);const target=(canMove||canExplore)&&legal.some(m=>m.to===square);const last=lastMove?.from===square||lastMove?.to===square;
              return <button key={square} data-square={square} type="button" aria-label={square+(piece?' '+colorName(piece.color)+' '+pieceNames[piece.type]:' empty')+(displayedGrade&&lastMove?.to===square?' · '+displayedGrade:'')+(displayedBook&&lastMove?.to===square?' · Book move':'')} aria-pressed={selected===square} className={'public-square '+((row+col)%2===0?'light':'dark')+(selected===square?' selected':'')+(last?' last':'')+(target?' legal':'')+(!review&&(displayedPremove?.from===square||displayedPremove?.to===square)?' premove':'')} onClick={e=>{if(keyboardBoardClick({detail:e.detail,pointerType:(e.nativeEvent as PointerEvent).pointerType,clientX:e.clientX,clientY:e.clientY},lastPointerRelease.current,performance.now()))click(square);}}
                draggable={false}>
                {col===0&&<span className="public-coordinate rank">{rank}</span>}{row===7&&<span className="public-coordinate file">{file}</span>}{piece&&<Piece color={piece.color} type={piece.type}/>}
                {displayedGrade&&lastMove?.to===square?<MoveGradeBadge grade={displayedGrade} size="board"/>:null}{displayedBook&&lastMove?.to===square&&<BookMoveBadge size="board"/>}
              </button>;
            }))}
          </div><BoardArrows marks={drawnMarks} color={game.color}/></div></div>
          <div className="public-player"><CountryFlag country={game.color==='w'?game.whiteCountry:game.blackCountry}/><PersonalAvatar kind="game" profileAvatar={game.color==='w'?game.whiteAvatar:game.blackAvatar} handle={game.ranked?(game.color==='w'?game.whiteName:game.blackName):undefined} allowUnidentified={!game.ranked&&!publicArchive} fallback="♙"/><div><strong>{game.ranked?<PlayerName handle={game.color==='w'?game.whiteName:game.blackName} fallback="You" title={game.color==='w'?game.whiteTitle:game.blackTitle} newTab={!game.result}/>: 'You'}{(game.color==='w'?game.whiteElo:game.blackElo)!=null&&' · '+(game.color==='w'?game.whiteElo:game.blackElo)}</strong><small>{colorName(game.color)} · {active&&game.turn===game.color?'Your move':game.ranked?'Player':'Guest'}</small></div>{clockLabel(game.color)??<span className={'public-turn '+(game.turn===game.color&&!game.result?'active':'')}>{game.turn===game.color&&!game.result?'Your move':game.result?'Finished':game.ranked?'Player':'Guest'}</span>}</div>
          {!game.result&&<div className="public-actions">
            {displayedPremove&&<button className="orbit-cta premove-cancel" onClick={()=>{if(buffered.current){buffered.current=null;setPendingPremove(null);}else void act('premove',{action:'cancel',gameId:game.id});}} disabled={busy&&!buffered.current}>{pendingPremove?'Queuing…':'Cancel '+displayedPremove.from+'–'+displayedPremove.to}</button>}
            <button className="orbit-cta public-resign" onClick={quit} disabled={!video&&busy}>{video?'Leave video game':'⚑ Resign'}</button>
            <button className="orbit-cta" onClick={()=>void act('draw',{gameId:game.id,action:'offer'})} disabled={busy||!active||!online||!!game.drawOffer}>½ Offer draw</button><ChessSoundToggle {...sound}/>
          </div>}
          {error&&<p className="public-message public-error" role="alert">{error}</p>}
          {!game.result&&game.drawOffer&&<div className="public-draw-offer" role="status">{game.drawOffer.by===game.color?<><span>Draw offered. Waiting for opponent.</span><button className="orbit-cta" disabled={busy} onClick={()=>void act('draw',{gameId:game.id,action:'withdraw',offerRevision:game.drawOffer!.revision})}>Withdraw</button></>:<><span>Opponent offers a draw.</span><button className="orbit-cta orbit-cta--primary" disabled={busy} onClick={()=>void act('draw',{gameId:game.id,action:'accept',offerRevision:game.drawOffer!.revision})}>Accept draw</button><button className="orbit-cta" disabled={busy} onClick={()=>void act('draw',{gameId:game.id,action:'decline',offerRevision:game.drawOffer!.revision})}>Decline</button></>}</div>}
          {displayedGrade&&reviewPly!==null&&<div className="review-grade-strip" style={{'--grade-accent':gradeVisual[displayedGrade].color} as React.CSSProperties}><MoveGradeBadge grade={displayedGrade}/><strong>{displayedGrade} · {game.moves[reviewPly-1]}</strong><small>Move {Math.ceil(reviewPly/2)}</small></div>}
          {review&&<div className="review-arrow-controls"><label><input type="checkbox" checked={showReviewArrows} onChange={e=>setShowReviewArrows(e.target.checked)}/>Review arrows</label>{showReviewArrows&&automaticMarks.some(m=>m.kind==='played')&&displayedGrade&&<span className="review-arrow-key"><i style={{'--arrow-key':gradeVisual[displayedGrade].color} as React.CSSProperties}/>Played: {displayedGrade}</span>}{showReviewArrows&&automaticMarks.some(m=>m.kind==='book')&&<span className="review-arrow-key"><i style={{'--arrow-key':BOOK_COLOR} as React.CSSProperties}/>Played: Book move</span>}{showReviewArrows&&automaticMarks.some(m=>m.kind==='suggested')&&<span className="review-arrow-key"><i style={{'--arrow-key':'#a5f579'} as React.CSSProperties}/>Best next move</span>}{(marks.length>0||previewMark)&&<span className="review-arrow-key"><i style={{'--arrow-key':'#efab47'} as React.CSSProperties}/>Your annotation</span>}</div>}
          {review&&<div className="analysis-nav board-review-nav"><button aria-label="First position" onClick={()=>navigateReview(0)} disabled={reviewPly===0}>|‹</button><button aria-label="Previous position" onClick={()=>navigateReview(Math.max(0,reviewPly!-1))} disabled={reviewPly===0}>‹</button><span>{reviewPly}/{game.moves.length} plies{exploring?' · variation':''}</span><button aria-label="Next position" onClick={()=>navigateReview(Math.min(game.moves.length,reviewPly!+1))} disabled={reviewPly===game.moves.length}>›</button><button aria-label="Last position" onClick={()=>navigateReview(game.moves.length)} disabled={reviewPly===game.moves.length}>›|</button></div>}
          {game.result&&<div className="public-actions"><button className="orbit-cta orbit-cta--primary" onClick={()=>showGameReview(game.moves.length)}>Review game</button><button className="orbit-cta" onClick={()=>download(game)}>Download PGN</button><StudySaveButton game={game}/>{!archiveId&&<><button className="orbit-cta" onClick={()=>setDismissedResult('')}>Match result</button><ChessSoundToggle {...sound}/></>}{game.ranked&&game.whiteName&&game.blackName&&<Link className="orbit-cta" href={playerPath(game.color==='w'?game.blackName:game.whiteName)+'?vs='+encodeURIComponent(game.color==='w'?game.whiteName:game.blackName)}>Head-to-head</Link>}{review&&!position.isGameOver()&&<button className="orbit-cta" onClick={()=>{preparePractice(reviewMoves,archiveId?'/review?id='+encodeURIComponent(archiveId)+(publicArchive?'&public=1':''):game.saved?'/review?id='+encodeURIComponent(game.id):ranked?'/dashboard':'/play?format='+requestedFormat);router.push('/bots?position=review');}}>Play from this position</button>}{!publicArchive&&<button className="orbit-cta" onClick={()=>videoSession?videoSession.onExit():game.friendly?router.push('/dashboard'):archiveId?router.push('/play?mode=ranked&format='+game.format):void act('join',{format:requestedFormat})} disabled={busy}>{video?'New video preview':game.friendly?'Back to friends':'Play again'}</button>}</div>}
          {promotion&&<div className="public-promotion"  role="group" aria-label="Choose promotion"><span>Promote to</span>{(['q','r','b','n'] as const).map(piece=><button key={piece} aria-label={'Promote to '+pieceNames[piece]} onClick={()=>choosePromotion(piece)}><Piece color={selectColor??game.color} type={piece}/></button>)}<button onClick={()=>setPromotion(null)}>Cancel</button></div>}
        </section>
        <aside className="public-game-info"><div className="orbit-eyebrow">{formatName(game.format)} · {game.friendly?'FRIENDLY · UNRATED':game.ranked?'RANKED BETA':'CASUAL'}</div><h1 aria-live="polite">{game.result?resultText(game,publicArchive):!online?'Reconnecting…':!active?(video?'Connecting cameras…':'Starting clocks…'):optimistic?'Confirming move…':game.turn===game.color?'Your move':'Opponent’s move'}</h1><p>{game.result?(publicArchive?'Completed public game. Explore the moves without changing the original record.':game.ranked?(game.saved?'Saved to your game history. You can return to your dashboard.':'Game finished. Save the PGN if history is not yet available.'):'Review the game or find another opponent when ready.'):!online?'The board will sync when the server reconnects.':!active?(video?'The clock starts when both players have live camera and microphone connections.':'Waiting for both players to connect. The clock starts automatically.'):displayedPremove?'Premove '+(buffered.current?'waiting for confirmation':pendingPremove?'sending':'queued')+': '+displayedPremove.from+'–'+displayedPremove.to+'. It runs only if legal.':optimistic?'Confirming your move…':canPremove?'Tap or drag to queue one premove, including a recapture on your own piece.':'Server-verified moves. Tap a piece and a legal square to play.'}</p>{game.result&&<OpeningBookSummary moves={shownBookMoves} ply={bookPly} analysis={shownBook}/>}<div className="public-history"><h2>Move history</h2>{game.moves.length?<ol>{Array.from({length:Math.ceil(game.moves.length/2)},(_,i)=><li key={i}><span>{i+1}.</span>{game.result?<><button className={reviewPly===i*2+1?'review-move active':'review-move'} onClick={()=>navigateReview(i*2+1)}>{game.moves[i*2]}<span className="book-move-list">{originalBook.bookPlies.has(i*2+1)&&<BookMoveBadge/>}{reviewData.grades[i*2+1]&&<MoveGradeBadge grade={reviewData.grades[i*2+1].grade}/>}</span></button>{game.moves[i*2+1]?<button className={reviewPly===i*2+2?'review-move active':'review-move'} onClick={()=>navigateReview(i*2+2)}>{game.moves[i*2+1]}<span className="book-move-list">{originalBook.bookPlies.has(i*2+2)&&<BookMoveBadge/>}{reviewData.grades[i*2+2]&&<MoveGradeBadge grade={reviewData.grades[i*2+2].grade}/>}</span></button>:<span>—</span>}</>:<><span>{game.moves[i*2]}</span><span>{game.moves[i*2+1]||'—'}</span></>}</li>)}</ol>:<p>Make the first move.</p>}</div>
          {!archiveId&&game.ranked&&game.chat&&<MatchChat key={game.id} gameId={game.id} chat={game.chat} color={game.color} opponent={(game.color==='w'?game.blackName:game.whiteName)||'Opponent'} opponentTitle={game.color==='w'?game.blackTitle:game.whiteTitle} token={token.current} online={online} finished={!!game.result} {...(video?{sendCommand:async(action,key,body)=>{const result=await command(action,key,body);if(mounted.current)apply(result);return result;},onSafety:stopVideo,video:true}: {})}/>}
          {game.result?(showResult?null:reviewPly!==null?(exploring?<VariationPanel moves={game.moves} basePly={reviewPly} branch={branch} onEvaluation={setVariationEval} onEngineMove={uci=>addVariation(uci.slice(0,2) as ChessSquare,uci.slice(2,4) as ChessSquare,uci[4] as 'q'|'r'|'b'|'n'|undefined)} onUndo={()=>{setBranch(old=>old.slice(0,-1));setVariationEval(undefined);setSelected(null);setPromotion(null);setMarks([]);}} onClear={()=>{setBranch([]);setVariationEval(undefined);setSelected(null);setPromotion(null);setMarks([]);}} onExit={()=>showGameReview(reviewPly)}/>:<><button className="orbit-cta variation-start" onClick={()=>{setExploring(true);setBranch([]);setVariationEval(undefined);}}>Explore alternative moves</button><small className="review-shortcuts">Move either side to explore. Right-drag draws arrows; ↑ start · ↓ end · ← previous · → next.</small><AnalysisPanel game={game} ply={reviewPly} onPly={navigateReview} data={reviewData} onData={setReviewData} book={originalBook} autoStart={autoReviewGame===game.id}/></>):<p className="public-note">Review the finished match or download the PGN to save moves before leaving.</p>):<p className="public-note">{game.friendly?'Friendly game. Results are saved, but do not change Elo.':game.ranked?'Ranked beta. Games and provisional Elo are saved for registered accounts. Camera and microphone are not enabled.':'No camera, microphone, chat or ranking in this guest beta. Guest sessions are temporary; IP addresses are used for rate limiting. Private video play is separate.'}</p>}
        </aside>
      </div>}
    </div>
  </main>;
}
