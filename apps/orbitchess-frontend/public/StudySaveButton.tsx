import React,{useState} from 'react';
import {useRouter} from '../navigation';
import type {Game} from './publicClient';
import {studyFromMoves,uniqueStudyId} from './studyModel';
import {writeSavedStudyMutation} from './studyStorage';

/** Only accessible on finished games. The original server game is never changed. */
export function StudySaveButton({game}:{game:Game}){
 const router=useRouter(),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 if(!game.result)return null;
 async function save(){
  if(!game.result||busy)return;setBusy(true);setError('');
  try{
   const result=game.result&&(['server-restart','not-ready','time-limit','move-limit'].includes(game.result.reason)||game.result.reason==='disconnected'&&game.result.winner===null)?'*':game.result.winner==='w'?'1-0':game.result.winner==='b'?'0-1':'1/2-1/2';
   const study=studyFromMoves(uniqueStudyId(),game.moves,{Event:'OrbitChess completed game',Site:'chess.devorbit.co.za',White:game.whiteName??'Guest',Black:game.blackName??'Guest',Result:result});
   await writeSavedStudyMutation({kind:'add',studies:[study]});router.push('/study?study='+study.id);
  }catch(e){setError(e instanceof Error&&e.message?e.message:'Could not save study to this browser.');}finally{setBusy(false);}
 }
 return <><button className="orbit-cta" onClick={()=>void save()} disabled={busy}>{busy?'Saving study…':'Save to Study Room'}</button>{error&&<p role="alert" className="public-message">{error} Download PGN to keep your game.</p>}</>;
}
