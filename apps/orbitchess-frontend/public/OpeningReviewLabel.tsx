import React,{useMemo} from 'react';
import Link from '../link';
import {useOpeningData} from './openingDataClient';
import {identifyOpening} from './openingModel';
import './opening-lab.css';

/** Only mounted inside completed-game review. Fetches a same-origin static
 * dataset and never sends the game to an opening service. */
export function OpeningReviewLabel({moves}:{moves:readonly string[]}){
 const {data}=useOpeningData(),line=useMemo(()=>data?identifyOpening(moves,data.index):undefined,[data,moves]);
 if(!line)return null;
 return <div className="opening-review-label"><span>{line.eco}</span><div><small>OPENING PLAYED</small><strong>{line.name}</strong><Link href={'/openings?line='+encodeURIComponent(line.id)}>Explore this line →</Link></div></div>;
}
