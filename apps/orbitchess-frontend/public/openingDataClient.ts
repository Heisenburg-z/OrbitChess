import {useEffect,useState} from 'react';
import {openingIndex,type OpeningData,type OpeningLine} from './openingModel';
import {decodeOpeningBook,type OpeningBookIndex} from './openingBookModel';

export type LoadedOpenings=OpeningData&{index:Map<string,OpeningLine>;bookIndex:OpeningBookIndex|null};
let pending:Promise<LoadedOpenings>|null=null;
function loadOpenings(){
 if(!pending)pending=fetch('/opening-data.json',{credentials:'omit',redirect:'error',cache:'no-cache'}).then(async response=>{
  if(!response.ok)throw Error('Opening data is not available yet.');
  const data=await response.json() as OpeningData;
  if(!Array.isArray(data.lines)||!data.lines.length||data.lines.length>10000||!data.lines.every(l=>typeof l.id==='string'&&typeof l.name==='string'&&typeof l.fen==='string'&&typeof l.eco==='string'&&Array.isArray(l.moves)))throw Error('Opening data could not be read.');
  return {...data,index:openingIndex(data.lines),bookIndex:decodeOpeningBook(data.book)};
 }).catch(error=>{pending=null;throw error;});
 return pending;
}
export function useOpeningData(enabled=true){
 const [data,setData]=useState<LoadedOpenings|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{let active=true;setError('');if(!enabled){setData(null);return;}loadOpenings().then(result=>{if(active)setData(result);}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Opening data unavailable.');});return()=>{active=false;};},[retry,enabled]);
 return {data:enabled?data:null,error:enabled?error:'',retry:()=>setRetry(r=>r+1)};
}
