import {readLibrary,serializeLibrary,STUDY_STORAGE_KEY,type Study} from './studyModel';

/** Every Study Room writer, including finished-game copies, uses this lock.
 * LocalStorage's individual reads/writes are atomic, but read-modify-write is not. */
export const STUDY_STORAGE_LOCK='orbitchess-study-library-write-v1';
export type StudyMutation=
 | {kind:'add';studies:Study[]}
 | {kind:'replace';expected:Study;study:Study}
 | {kind:'remove';expected:Study};
export function sameStudy(a:Study|undefined,b:Study|undefined){
 if(a===b)return true;
 if(!a||!b||a.id!==b.id||a.title!==b.title||a.fen!==b.fen||Object.keys(a.tags).length!==Object.keys(b.tags).length||a.nodes.length!==b.nodes.length)return false;
 return Object.keys(a.tags).every(key=>a.tags[key]===b.tags[key])&&a.nodes.every((node,i)=>{
  const other=b.nodes[i];return node.parent===other.parent&&node.san===other.san&&node.note===other.note&&JSON.stringify(node.nags)===JSON.stringify(other.nags);
 });
}

export function decodeSavedLibrary(raw:string|null){
 if(raw===null)return [];
 const library=readLibrary(raw);
 let parsed:unknown;
 try{parsed=JSON.parse(raw);}catch{throw Error('Saved study data cannot be read safely. No stored studies were changed.');}
 // The tolerant reader is useful for recovering valid studies, but writing that
 // sanitized result would silently erase unreadable entries and duplicates.
 if(!Array.isArray(parsed)||parsed.length!==library.length)throw Error('Some saved studies cannot be read safely. No stored studies were changed.');
 for(let i=0;i<parsed.length;i++){
  const value=parsed[i] as Study;
  if(!value||!value.tags||!Array.isArray(value.nodes)||Object.keys(value).sort().join(',')!=='fen,id,nodes,tags,title'||value.nodes.some(node=>!node||Object.keys(node).sort().join(',')!=='nags,note,parent,san')||!sameStudy(value,library[i]))
   throw Error('Some saved study changes cannot be read safely. No stored studies were changed.');
 }
 return library;
}
export function applyStudyMutation(library:Study[],mutation:StudyMutation):Study[]{
 if(mutation.kind==='add'){
  const ids=new Set(library.map(study=>study.id));
  for(const study of mutation.studies){if(ids.has(study.id))throw Error('A study with this ID already exists. No stored studies were changed.');ids.add(study.id);}
  return [...library,...mutation.studies];
 }
 const index=library.findIndex(study=>study.id===mutation.expected.id);
 if(index<0)throw Error('This study was removed in another tab. No stored studies were changed.');
 if(!sameStudy(library[index],mutation.expected))throw Error('This study changed in another tab. Your edit did not overwrite the saved version.');
 if(mutation.kind==='remove')return library.filter((_,i)=>i!==index);
 if(mutation.study.id!==mutation.expected.id)throw Error('Cannot change a study ID.');
 return library.map((study,i)=>i===index?mutation.study:study);
}
type Store=Pick<Storage,'getItem'|'setItem'>;
type WriteLock=(work:()=>Study[])=>Promise<Study[]>;

/** The read, conflict check and write must all happen inside the same lock.
 * Fail closed without a lock; an unlocked fallback could lose another tab's work. */
export function commitStudyMutation(getStore:()=>Store,withLock:WriteLock,mutation:StudyMutation){
 return withLock(()=>{
  let storage:Store,library:Study[];
  try{storage=getStore();library=decodeSavedLibrary(storage.getItem(STUDY_STORAGE_KEY));}
  catch(e){throw Error(e instanceof Error&&e.message.includes('No stored studies')?e.message:'Browser storage could not be read. No stored studies were changed.');}
  const updated=applyStudyMutation(library,mutation),encoded=serializeLibrary(updated);
  try{storage.setItem(STUDY_STORAGE_KEY,encoded);}catch{throw Error('Browser storage could not save this change (storage unavailable or full). No stored studies were changed.');}
  return updated;
 });
}
export function readSavedLibrary(){return decodeSavedLibrary(localStorage.getItem(STUDY_STORAGE_KEY));}
export async function writeSavedStudyMutation(mutation:StudyMutation){
 if(typeof navigator==='undefined'||!navigator.locks||typeof navigator.locks.request!=='function')throw Error('This browser does not support safe multi-tab study saving. Export your study as a PGN backup.');
 return commitStudyMutation(()=>localStorage,work=>navigator.locks.request(STUDY_STORAGE_LOCK,{mode:'exclusive'},work),mutation);
}
