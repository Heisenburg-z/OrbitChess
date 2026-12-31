import React,{useMemo} from 'react';
import Link from '../link';
import {useOpeningData,type LoadedOpenings} from './openingDataClient';
import {traceOpeningBook,standardOpeningStart,type OpeningBookTrace} from './openingBookModel';
import {BookMoveBadge} from './BookMoveBadge';
import './opening-book.css';
export {BookMoveBadge} from './BookMoveBadge';

const EMPTY_NAMES=new Map();
export type OpeningBookAnalysis=OpeningBookTrace&{ready:boolean;library:LoadedOpenings|null};
/** A consumer must enable this only on a completed human game, a bot-only
 * spectator, or a local training/study board. Disabled views do not fetch. */
export function useOpeningBook(moves:readonly string[],initialFen?:string,enabled=true):OpeningBookAnalysis{
 const eligible=standardOpeningStart(initialFen),{data}=useOpeningData(enabled&&eligible);
 const trace=useMemo(()=>traceOpeningBook(enabled&&data?moves:[],data?.index??EMPTY_NAMES,data?.bookIndex??null,initialFen),[enabled,data,moves,initialFen]);
 return {...trace,ready:!!(enabled&&eligible&&data?.bookIndex),library:data};
}
export function OpeningBookSummary({moves,ply=moves.length,initialFen,analysis}:{moves:readonly string[];ply?:number;initialFen?:string;analysis?:OpeningBookAnalysis}){
 const fetched=useOpeningBook(moves,initialFen,!analysis),book=analysis??fetched;
 const current=Math.max(0,Math.min(moves.length,Math.floor(ply))),line=book.openingAt(current),isBook=book.bookPlies.has(current);
 if(!book.eligible||(!line&&!isBook))return null;
 return <div className="opening-book-summary" aria-label="Opening and book move">
  {line&&<div className="opening-book-name"><span className="opening-eco">{line.eco}</span><div><small>OPENING PLAYED</small><strong>{line.name}</strong><Link href={'/openings?line='+encodeURIComponent(line.id)}>Explore this line →</Link></div></div>}
  {isBook&&<div className="opening-book-current"><BookMoveBadge size="strip"/><div><strong>Book move · {moves[current-1]}</strong><small>Played continuation in the opening library, not an engine grade.</small></div></div>}
 </div>;
}
