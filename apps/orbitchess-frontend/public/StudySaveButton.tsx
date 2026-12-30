import React,{useState} from 'react';
import {useRouter} from '../navigation';
import type {Game} from './publicClient';
import {readLibrary,serializeLibrary,studyFromMoves,STUDY_STORAGE_KEY,uniqueStudyId} from './studyModel';

/** Only accessible on finished games. The original server game is never changed. */
export function StudySaveButton({game}:{game:Game}){
 const router=useRouter(),[error,setError]=useState('');
 if(!game.result)return null;
 function save(){
  if(!game.result)return;
  try{
   const result=game.result&&(['server-restart','not-ready','time-limit','move-limit'].includes(game.result.reason)||game.result.reason==='disconnected'&&game.result.winner===null)?'*':game.result.winner==='w'?'1-0':game.result.winner==='b'?'0-1':'1/2-1/2';
   const study=studyFromMoves(uniqueStudyId(),game.moves,{Event:'OrbitChess completed game',Site:'chess.devorbit.co.za',White:game.whiteName??'Guest',Black:game.blackName??'Guest',Result:result});
   const saved=readLibrary(localStorage.getItem(STUDY_STORAGE_KEY));localStorage.setItem(STUDY_STORAGE_KEY,serializeLibrary([...saved,study]));router.push('/study?study='+study.id);
  }catch(e){setError(e instanceof Error&&e.message?e.message:'Could not save study to this browser. Download PGN instead.');}
 }
 return <><button className="orbit-cta" onClick={save}>Save to Study Room</button>{error&&<p role="alert" className="public-message">{error}</p>}</>;
}
