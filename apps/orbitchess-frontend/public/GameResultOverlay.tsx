import React,{useEffect,useRef,useState} from 'react';
import {accountGame,formatName,type Game,type SavedGameDetail} from './publicClient';
import {gameResult,savedRating} from './gameResultModel';
import {TitledName} from './TitleBadge';
import {ProfileAvatar} from './ProfileIdentity';
import {CountryFlag} from './CountryFlag';
import './game-result.css';

export function GameResultOverlay({game,token,onChoose}:{game:Game;token:string;onChoose:(choice:'analysis'|'review')=>void}){
 const dialog=useRef<HTMLDialogElement>(null),analysis=useRef<HTMLButtonElement>(null);
 const [record,setRecord]=useState<SavedGameDetail|null>(null),[failed,setFailed]=useState(false);
 const result=gameResult(game),rating=savedRating(game.id,record),ratedGame=!!game.ranked&&!game.friendly&&result.tone!=='neutral';
 useEffect(()=>{
  const el=dialog.current;if(!el)return;
  // Native dialog traps focus, keeps the background inert, and supports Escape.
  el.showModal();analysis.current?.focus();
  return()=>{if(el.open)el.close();};
 },[]);
 useEffect(()=>{
  setRecord(null);setFailed(false);
  if(!ratedGame||!game.saved||!token)return;
  let current=true;
  void accountGame(token,game.id).then(saved=>{if(current&&saved.id===game.id)setRecord(saved);}).catch(()=>{if(current)setFailed(true);});
  return()=>{current=false;};
 },[ratedGame,game.id,game.saved,token]);
 function person(side:'w'|'b'){
  const white=side==='w',handle=white?game.whiteName:game.blackName;
  const title=white?game.whiteTitle:game.blackTitle,avatar=white?game.whiteAvatar:game.blackAvatar,country=white?game.whiteCountry:game.blackCountry;
  return <div className={'finish-player '+(game.result?.winner===side?'finish-winner':'')}><ProfileAvatar kind="game" avatar={avatar} handle={handle} fallback={white?'♙':'♟'}/><div><span className="finish-color">{white?'White':'Black'}{side===game.color?' · You':''}</span><strong><CountryFlag country={country}/><TitledName title={title}>{handle??(side===game.color?'You':'Opponent')}</TitledName></strong></div></div>;
 }
 const change=rating?.change??0,ratingTone=change>0?'gain':change<0?'loss':'neutral';
 return <dialog ref={dialog} className={'finish-overlay '+result.tone} aria-labelledby="finish-title" onCancel={event=>{event.preventDefault();onChoose('analysis');}}>
  <div className="finish-inner">
   <button type="button" className="finish-dismiss" aria-label="Close result and continue analyzing" onClick={()=>onChoose('analysis')}>×</button>
   <div className="finish-eyebrow"><img src="/orbitchess-icon.svg" alt=""/> GAME COMPLETE · {formatName(game.format)}</div>
   <div className="finish-medallion" aria-hidden="true">{result.tone==='win'?'♛':result.tone==='loss'?'♚':result.tone==='draw'?'½':'♞'}</div>
   <h1 id="finish-title">{result.heading}</h1><p className="finish-reason">{result.reason} · {game.moves.length} plies</p>
   <div className="finish-matchup">{person('w')}<div className="finish-score" aria-label={'Final score '+result.score}>{result.score}</div>{person('b')}</div>
   <div className={'finish-rating '+ratingTone} role="status" aria-live="polite">
    {rating?<><div><small>Your {game.format==='blitz3'?'Blitz':(game.format??'chess')[0].toUpperCase()+(game.format??'chess').slice(1)} Elo</small><strong>{rating.before} <span aria-hidden="true">→</span> {rating.after}</strong></div><b>{change>0?'+':''}{change}<small> ELO</small></b></>:<><div><small>{ratedGame?'Your rating':'Unrated result'}</small><strong>{!ratedGame?'No Elo change':record&&record.status!=='rated'?'No rated result':failed||record?'Rating unavailable':game.saved?'Loading saved rating…':'Saving result…'}</strong></div><span aria-hidden="true">—</span></>}
   </div>
   <div className="finish-actions"><button ref={analysis} className="orbit-cta orbit-cta--primary" onClick={()=>onChoose('analysis')}><span aria-hidden="true">♘</span> Continue analysing <span aria-hidden="true">→</span></button><button className="orbit-cta finish-review" onClick={()=>onChoose('review')}><span aria-hidden="true">▤</span> Full game review <span aria-hidden="true">→</span></button></div>
   <p className="finish-footnote">Review with Stockfish or explore your own variations. The original result stays unchanged.</p>
  </div>
 </dialog>;
}
