import React from 'react';
import './opening-book.css';

export function BookMoveBadge({size='inline'}:{size?:'inline'|'board'|'strip'|'count'}){
 return <span className={'book-move-badge book-move-'+size} data-book-move="true" title="Book move · played opening-library continuation" role="img" aria-label="Book move"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v15M12 5C9.4 3 6.4 3 2.5 4.5v14C6 17 9.4 17 12 20c2.6-3 6-3 9.5-1.5v-14C17.6 3 14.6 3 12 5Z" stroke="currentColor" strokeWidth="2.15" strokeLinecap="round" strokeLinejoin="round"/><path d="M6 8.5h2.5M15.5 8.5H18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg></span>;
}
