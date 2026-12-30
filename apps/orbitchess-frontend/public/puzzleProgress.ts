import {useEffect,useState} from 'react';
import {blankProgress,parseProgress,recordSolved,utcDay,type Progress} from './puzzleModel';
const STORAGE='orbit-puzzles-v1';
function readLocal():Progress{
  try{return parseProgress(localStorage.getItem(STORAGE));}catch{return blankProgress();}
}
export function usePuzzleProgress(){
  const [progress,setProgress]=useState(readLocal);
  useEffect(()=>{
    const refresh=()=>setProgress(readLocal());
    window.addEventListener('storage',refresh);
    window.addEventListener('focus',refresh);
    return()=>{window.removeEventListener('storage',refresh);window.removeEventListener('focus',refresh);};
  },[]);
  function complete(day:string|null,id:string){
    // Re-read before writing so a puzzle completed in another tab isn't discarded.
    const latest=readLocal();
    const merged={daily:[...new Set([...progress.daily,...latest.daily])],training:[...new Set([...progress.training,...latest.training])]};
    const next=recordSolved(merged,day,id);
    try{localStorage.setItem(STORAGE,JSON.stringify(next));}catch{/* session remains usable */}
    setProgress(next);
  }
  return {progress,complete};
}
export function usePuzzleDay(){
  const [day,setDay]=useState(()=>utcDay());
  useEffect(()=>{
    const tick=()=>setDay(utcDay());
    const timer=setInterval(tick,30_000);
    window.addEventListener('focus',tick);
    return()=>{clearInterval(timer);window.removeEventListener('focus',tick);};
  },[]);
  return day;
}
