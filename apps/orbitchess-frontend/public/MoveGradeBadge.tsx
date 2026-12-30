import React from 'react';
import type {MoveGrade} from './reviewModel';
import {gradeVisual} from './reviewPresentation';
import './review-polish.css';

export function MoveGradeBadge({grade,size='inline'}:{grade:MoveGrade;size?:'inline'|'board'|'hero'|'count'}){
 const v=gradeVisual[grade];
 return <span className={'move-grade-badge move-grade-'+size+' '+v.tone} data-grade={grade} title={grade} role="img" aria-label={grade} aria-hidden={size==='hero'||size==='count'?true:undefined}><span aria-hidden="true">{v.symbol}</span></span>;
}
