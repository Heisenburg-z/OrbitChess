import React from 'react';
import Link from '../link';
import {formatName,type SavedGame} from './publicClient';
import type {PublicMatch} from './socialClient';
import {TitledName} from './TitleBadge';
import {CountryFlag} from './CountryFlag';
import {ProfileAvatar} from './ProfileIdentity';
import './match-history.css';
import {matchPlayers,type Self} from './matchHistoryModel';

export function playerPath(handle:string){return '/players/'+encodeURIComponent(handle);}
export function PlayerName({handle,title,fallback='Player',newTab=false}:{handle?:string;title?:string|null;fallback?:string;newTab?:boolean}){
 return handle&&/^[A-Za-z0-9_]{3,24}$/.test(handle)?<Link className="player-name-link" href={playerPath(handle)} {...(newTab?{target:'_blank',rel:'noopener noreferrer',title:'Open profile in a new tab without leaving your match'}:{})}><TitledName title={title}>{handle}</TitledName></Link>:<TitledName>{fallback}</TitledName>;
}
function MatchPlayer({player,color}:{player:ReturnType<typeof matchPlayers>['white'];color:'White'|'Black'}){
 return <div className="match-player"><span className={'match-color '+color.toLowerCase()} aria-hidden="true"/><CountryFlag country={player.country}/><ProfileAvatar kind="game" avatar={player.avatar} handle={player.handle}/><div className="match-player-details"><strong><PlayerName handle={player.handle} title={player.title} fallback={player.own?'You':'Player'}/></strong><small>{color}{player.elo!=null?' · '+player.elo:''}{player.own?' · You':''}</small></div></div>;
}
function MatchTable({children,label}:{children:React.ReactNode;label:string}){
 return <table className="match-history-table" aria-label={label}><thead><tr><th scope="col">White player</th><th scope="col">Black player</th><th scope="col">Game</th><th scope="col">Result</th><th scope="col">Review</th></tr></thead><tbody>{children}</tbody></table>;
}
function MatchRow({game,self,saved}:{game:PublicMatch|SavedGame;self?:Self;saved?:SavedGame}){
 const p=matchPlayers(game,self);
 const outcome=saved?(saved.status==='aborted'||['not-ready','time-limit','move-limit'].includes(saved.reason)||saved.reason==='disconnected'&&saved.winner===null?'Aborted':saved.winner===null?'Draw':saved.winner===saved.color?'Won':'Lost'):game.winner===null?'Draw':game.winner==='w'?'White won':'Black won';
 const result=outcome==='Aborted'?'—':game.winner===null?'½–½':game.winner==='w'?'1–0':'0–1';
 return <tr><td className="match-white"><MatchPlayer color="White" player={p.white}/></td><td className="match-black"><MatchPlayer color="Black" player={p.black}/></td><td className="match-meta"><strong>{formatName(game.format)}{game.friendly?' · Friendly':''}</strong><small>{game.plies} plies · {new Date(game.endedAt).toLocaleDateString()}</small></td><td className="match-result"><strong className={outcome==='Won'?'win':outcome==='Lost'?'loss':''}>{outcome}</strong><small>{result}{saved?' · '+(saved.ratingChange===null?'Unrated':(saved.ratingChange>=0?'+':'')+saved.ratingChange+' Elo'):''}</small></td><td className="match-review"><Link className="orbit-cta" aria-label={'Review '+(p.white.handle??'White')+' vs '+(p.black.handle??'Black')} href={'/review?'+(saved?'':'public=1&')+'id='+encodeURIComponent(game.id)}>Review</Link></td></tr>;
}
export function PublicMatchTable({games}:{games:PublicMatch[]}){
 return <MatchTable label="Public game history">{games.map(game=><MatchRow key={game.id} game={game}/>)}</MatchTable>;
}
export function SavedMatchTable({games,self}:{games:SavedGame[];self:Self}){
 return <MatchTable label="Saved game history">{games.map(game=><MatchRow key={game.id} game={game} self={self} saved={game}/>)}</MatchTable>;
}
