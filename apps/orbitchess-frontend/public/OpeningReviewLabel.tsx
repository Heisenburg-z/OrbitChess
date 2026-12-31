import React from 'react';
import {OpeningBookSummary} from './OpeningBookSummary';

/** Backward-compatible completed-game opening display. */
export function OpeningReviewLabel({moves}:{moves:readonly string[]}){
 return <OpeningBookSummary moves={moves}/>;
}
