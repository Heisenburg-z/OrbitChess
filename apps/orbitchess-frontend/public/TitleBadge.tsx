import React from 'react';
import './verified-titles.css';
export const TITLE_NAMES={GM:'Grandmaster',IM:'International Master',FM:'FIDE Master',CM:'Candidate Master',WGM:'Woman Grandmaster',WIM:'Woman International Master',WFM:'Woman FIDE Master',WCM:'Woman Candidate Master',NM:'US Chess National Master'} as const;
export type ChessTitle=keyof typeof TITLE_NAMES;
export function isChessTitle(title:unknown):title is ChessTitle{return typeof title==='string'&&Object.prototype.hasOwnProperty.call(TITLE_NAMES,title);}
export function TitleBadge({title}:{title?:string|null}){
 if(!isChessTitle(title))return null;
 return <span className="verified-title-badge" title={'Verified '+TITLE_NAMES[title]} aria-label={'Verified '+TITLE_NAMES[title]}>{title}</span>;
}

export function TitledName({title,children}:{title?:string|null;children:React.ReactNode}){
 return <span className="titled-name"><TitleBadge title={title}/><span className="titled-name-text">{children}</span></span>;
}
