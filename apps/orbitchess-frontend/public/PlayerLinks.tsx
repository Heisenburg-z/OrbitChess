import {TitleBadge} from './TitleBadge';
import React from 'react';
import Link from '../link';
import {formatName,type SavedGame} from './publicClient';
import type {PublicMatch} from './socialClient';

export function playerPath(handle:string){return '/players/'+encodeURIComponent(handle);}
export function PlayerName({handle,fallback='Player',newTab=false}:{handle?:string;fallback?:string;newTab?:boolean}){
 return handle&&/^[A-Za-z0-9_]{3,24}$/.test(handle)?<Link className="player-name-link" href={playerPath(handle)} {...(newTab?{target:'_blank',rel:'noopener noreferrer',title:'Open profile in a new tab without leaving your match'}:{})}>{handle}</Link>:<span>{fallback}</span>;
}
export function PublicMatchRow({game}:{game:PublicMatch}){
 return <article className="account-game public-match-row">
   <span><strong><TitleBadge title={game.whiteTitle}/><PlayerName handle={game.white}/> vs <TitleBadge title={game.blackTitle}/><PlayerName handle={game.black}/></strong><small>{formatName(game.format)}{game.friendly?' · Friendly':''} · {game.plies} plies · {new Date(game.endedAt).toLocaleDateString()}</small></span>
   <span><strong>{game.winner===null?'Draw':game.winner==='w'?'White won':'Black won'}</strong></span>
   <Link className="orbit-cta social-public-game" href={'/review?public=1&id='+encodeURIComponent(game.id)}>Review</Link>
 </article>;
}

export function SavedMatchRow({game}:{game:SavedGame}){
 const outcome=game.status==='aborted'||['not-ready','time-limit','move-limit'].includes(game.reason)||game.reason==='disconnected'&&game.winner===null?'Aborted':game.winner===null?'Draw':game.winner===game.color?'Won':'Lost';
 return <article className="account-game public-match-row"><span><strong><TitleBadge title={game.opponentTitle}/><PlayerName handle={game.opponent} fallback={game.opponent}/></strong><small>{formatName(game.format)}{game.friendly?' · Friendly':''} · {game.plies} plies · {new Date(game.endedAt).toLocaleDateString()}</small></span><span><strong className={outcome==='Won'?'win':outcome==='Lost'?'loss':''}>{outcome}</strong><small>{game.ratingChange===null?'Unrated':(game.ratingChange>=0?'+':'')+game.ratingChange+' Elo'}</small></span><Link className="orbit-cta" href={'/review?id='+encodeURIComponent(game.id)}>Review</Link></article>;
}
