import React,{useEffect,useMemo,useRef,useState} from 'react';
import {useRouter,useSearchParams} from '../navigation';
import {PlayerHubHeader} from './PlayerHub';
import {OpeningBoard} from './OpeningBoard';
import {boardAt,childrenByParent,pathTo,moveLabel,endOfLine,newStudy,addStudyMove,setStudyNote,renameStudy,readLibrary,serializeLibrary,exportStudy,uniqueStudyId,nagSymbols,STUDY_STORAGE_KEY,MAX_STUDIES,MAX_NODES,MAX_DEPTH,MAX_NOTE,MAX_IMPORT_CHARS,type Study} from './studyModel';
import type {Color} from './publicClient';
import './opening-lab.css';
import './study-room.css';

const example='[Event "Study example"]\n[White "Training White"]\n[Black "Training Black"]\n\n{Explore two opening ideas.} 1. e4 e5 (1... c5 $5 {The Sicilian Defense.}) 2. Nf3 Nc6 3. Bc4 {Aim at f7.} *';
function restore(){try{return readLibrary(localStorage.getItem(STUDY_STORAGE_KEY));}catch{return [];}}
function download(s:Study){
 const url=URL.createObjectURL(new Blob([exportStudy(s)],{type:'application/x-chess-pgn;charset=utf-8'})),a=document.createElement('a');
 a.href=url;a.download=(s.title.replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,64)||'OrbitChess-study')+'.pgn';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function treeRows(study:Study){
 const by=childrenByParent(study),rows:{id:number;level:number}[]=[];
 function walk(parent:number,level:number){const list=by[parent]??[];if(!list.length)return;
  rows.push({id:list[0],level});for(const alternative of list.slice(1)){rows.push({id:alternative,level:level+1});walk(alternative,level+1);}
  walk(list[0],level);
 }walk(0,0);return rows;
}
const fmtNag=(nags:string[])=>nags.map(n=>nagSymbols[n]??n).join(' ');
export function StudyRoom(){
 const router=useRouter(),params=useSearchParams(),requested=params.get('study');
 const [library,setLibrary]=useState(restore),libraryRef=useRef(library),[id,setId]=useState(()=>library.find(s=>s.id===requested)?.id??library[0]?.id??''),[position,setPosition]=useState(0),[color,setColor]=useState<Color>('w');
 const [importText,setImportText]=useState(''),[busy,setBusy]=useState(false),[showImport,setShowImport]=useState(!library.length),[message,setMessage]=useState(''),[error,setError]=useState(''),[storageError,setStorageError]=useState(false),[deleteConfirm,setDeleteConfirm]=useState(false),[titleDraft,setTitleDraft]=useState('');
 const workerRef=useRef<Worker|null>(null),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),importGeneration=useRef(0);
 const study=library.find(s=>s.id===id);
 const current=study?Math.min(position,study.nodes.length-1):0,node=study?.nodes[current];
 const path=useMemo(()=>study?pathTo(study,current):[],[study,current]),moves=useMemo(()=>study?path.map(i=>study.nodes[i].san):[],[study,path]);
 const board=useMemo(()=>study?boardAt(study,current):null,[study,current]),by=useMemo(()=>study?childrenByParent(study):{},[study]),rows=useMemo(()=>study?treeRows(study):[],[study]);
 const next=by[current]??[],parent=current>0?node!.parent:0;
 function stopImport(){importGeneration.current++;workerRef.current?.terminate();workerRef.current=null;if(timer.current)clearTimeout(timer.current);}
 useEffect(()=>()=>stopImport(),[]);
 useEffect(()=>{if(requested&&libraryRef.current.some(s=>s.id===requested)){setId(requested);setPosition(0);setDeleteConfirm(false);}},[requested]);
 useEffect(()=>{setTitleDraft(study?.title??'');},[study?.id,study?.title]);
 function persist(list:Study[]){
  let encoded:string;try{encoded=serializeLibrary(list);}catch(e){setError(e instanceof Error?e.message:'Unable to save study.');return false;}
  libraryRef.current=list;setLibrary(list);
  try{localStorage.setItem(STUDY_STORAGE_KEY,encoded);setStorageError(false);}catch{setStorageError(true);}
  setError('');return true;
 }
 function select(s:Study){setId(s.id);setPosition(0);setDeleteConfirm(false);setColor('w');router.replace('/study?study='+encodeURIComponent(s.id));}
 function create(){const s=newStudy(uniqueStudyId(),'New study');if(persist([...libraryRef.current,s])){select(s);setShowImport(false);setMessage('New study created. Make a move to begin.');}}
 function update(s:Study){return persist(libraryRef.current.map(v=>v.id===s.id?s:v));}
 function makeMove(san:string){if(!study)return;try{const result=addStudyMove(study,current,san);if(result.study===study||update(result.study)){setPosition(result.id);setMessage('');}}catch(e){setError(e instanceof Error?e.message:'Invalid move.');}}
 function remove(){if(!study)return;const remaining=libraryRef.current.filter(s=>s.id!==study.id);if(!persist(remaining))return;setDeleteConfirm(false);if(remaining.length)select(remaining[0]);else{setId('');setPosition(0);router.replace('/study');setShowImport(true);}setMessage('Study removed.');}
 function completeImport(text:string){
  if(busy)return;setMessage('');setError('');if(!text.trim()||text.length>MAX_IMPORT_CHARS){setError('Paste or choose a PGN between 1 and '+MAX_IMPORT_CHARS.toLocaleString()+' characters.');return;}
  stopImport();const generation=importGeneration.current;setBusy(true);
  function finish(reason:string){if(generation!==importGeneration.current)return;stopImport();setBusy(false);setError(reason);}
  try{
   const worker=new Worker('/study-import.worker.js');workerRef.current=worker;
   timer.current=setTimeout(()=>finish('Import timed out. Try a smaller PGN file.'),8000);
   worker.onerror=()=>finish('PGN importer could not load. Retry or use a smaller file.');
   worker.onmessage=(event:MessageEvent<{error?:string;studies?:Study[]}>)=>{
    if(generation!==importGeneration.current)return;
    if(event.data.error||!event.data.studies?.length){finish(event.data.error||'No games found.');return;}
    const incoming=event.data.studies.map(s=>({...s,id:uniqueStudyId()}));stopImport();setBusy(false);
    if(!persist([...libraryRef.current,...incoming]))return;
    select(incoming[0]);setImportText('');setShowImport(false);setMessage(incoming.length+' '+(incoming.length===1?'game imported':'games imported')+' to your library.');
   };
   worker.postMessage(text);
  }catch{finish('This browser cannot start the PGN importer.');}
 }
 async function loadFile(file:File|undefined){
  if(!file)return;if(file.size>MAX_IMPORT_CHARS*4){setError('PGN file is too large. Split it into smaller files.');return;}
  try{const text=await file.text();if(text.length>MAX_IMPORT_CHARS){setError('PGN file is too large. Split it into smaller files.');return;}setImportText(text);setError('');}
  catch{setError('The selected file could not be read.');}
 }
 function saveAnnotation(note:string,nags:string[]){if(study)try{update(setStudyNote(study,current,note,nags));}catch(e){setError(e instanceof Error?e.message:'Cannot save note.');}}
 return <main className="account-shell social-shell study-room"><PlayerHubHeader/>
  <section className="opening-hero study-hero"><div><p className="orbit-eyebrow">DEVORBIT · CHESS ACADEMY</p><h1>Study Room</h1><p>Your private chess notebook. Import games, annotate critical moves, and build variations at your own pace.</p></div><span className="study-emblem" aria-hidden="true">♟︎<span>✎</span></span></section>
  <div className="study-toolbar account-panel">
   <div><p className="orbit-eyebrow">LOCAL LIBRARY · {library.length}/{MAX_STUDIES}</p><label htmlFor="study-select">Choose a study</label><select id="study-select" value={id} onChange={e=>{const s=library.find(v=>v.id===e.target.value);if(s)select(s);}} disabled={!library.length}>{!library.length?<option value="">No studies saved</option>:library.map(s=><option key={s.id} value={s.id}>{s.title} ({s.nodes.length-1} moves)</option>)}</select></div>
   <div className="study-actions"><button className="orbit-cta orbit-cta--primary" onClick={create} disabled={library.length>=MAX_STUDIES}>+ New study</button><button className="orbit-cta" aria-expanded={showImport} aria-controls="study-import" onClick={()=>setShowImport(v=>!v)}>Import PGN</button>{study&&<button className="orbit-cta" onClick={()=>download(study)}>Export PGN ↓</button>}</div>
  </div>
  {storageError&&<p className="study-warning" role="alert">Browser storage is unavailable. Your current changes last only until you leave this page. Export your PGN to keep them.</p>}
  {error&&<p className="study-warning" role="alert">{error}</p>}{message&&<p className="opening-notice" role="status">{message}</p>}
  {showImport&&<section className="account-panel study-import" id="study-import"><div className="study-panel-head"><div><p className="orbit-eyebrow">PORTABLE GAME NOTATION</p><h2>Import games</h2><p>Paste PGN or select a .pgn file exported by OrbitChess, Lichess, Chess.com, or another standard chess application. Import stays entirely on this device.</p></div><button className="orbit-cta" onClick={()=>{setImportText(example);setError('');}} disabled={busy}>Try example</button></div>
   <label htmlFor="study-file">Choose a PGN file</label><input type="file" id="study-file" accept=".pgn,.txt,application/x-chess-pgn,text/plain" disabled={busy} onChange={e=>{void loadFile(e.target.files?.[0]);e.target.value='';}}/>
   <label htmlFor="study-pgn">PGN text</label><textarea id="study-pgn" rows={6} placeholder={'[Event "My game"]\n\n1. e4 e5 2. Nf3 Nc6 *'} value={importText} maxLength={MAX_IMPORT_CHARS} disabled={busy} onChange={e=>setImportText(e.target.value)}/>
   <small>Up to 12 standard chess games per import · text notes, NAGs, nested variations and custom starting FEN supported.</small>
   <div className="study-actions"><button className="orbit-cta orbit-cta--primary" onClick={()=>completeImport(importText)} disabled={busy||!importText.trim()} aria-busy={busy}>{busy?'Importing…':'Add games to library'}</button>{busy&&<button className="orbit-cta" onClick={()=>{stopImport();setBusy(false);setMessage('Import cancelled.');}}>Cancel import</button>}</div>
  </section>}
  {study&&board&&node?<div className="study-workspace">
   <section className="account-panel study-board-panel" id="study-board-panel" aria-label="Study chess board">
    <div className="study-panel-head"><div><p className="orbit-eyebrow">POSITION {path.length} · {board.turn()==='w'?'WHITE':'BLACK'} TO MOVE</p><h2>{study.title}</h2><p>{study.tags.Event&&study.tags.Event!=='?'?study.tags.Event+' · ':''}Result: {study.tags.Result==='*'?'Unfinished / study':study.tags.Result}</p></div><button className="orbit-cta" onClick={()=>setColor(c=>c==='w'?'b':'w')}>Flip board</button></div>
    <OpeningBoard key={study.id} moves={moves} initialFen={study.fen} boardLabel="Study chessboard" color={color} onMove={makeMove} analysisMode disabled={study.nodes.length>=MAX_NODES||path.length>=MAX_DEPTH}/>
    <div className="opening-nav study-nav"><button className="orbit-cta" aria-label="First position" disabled={!current} onClick={()=>setPosition(0)}>|‹</button><button className="orbit-cta" aria-label="Previous move" disabled={!current} onClick={()=>setPosition(parent)}>‹</button><span>{current?moveLabel(study,current):'Start position'}</span><button className="orbit-cta" aria-label="Next move" disabled={!next.length} onClick={()=>setPosition(next[0])}>›</button><button className="orbit-cta" aria-label="End of this line" disabled={!next.length} onClick={()=>setPosition(endOfLine(study,current))}>›|</button></div>
    {board.isCheckmate()?<p className="opening-notice">Checkmate.</p>:board.isStalemate()?<p className="opening-notice">Stalemate.</p>:<small>Tap a piece and a legal square to make a move. Play an alternative at any position to add a new branch without deleting the original move.</small>}
    <a className="orbit-cta study-mobile-jump" href="#study-notebook-panel">Move tree and notes ↓</a><div className="study-branch"><h3>From this position</h3>{next.length?<div className="study-actions">{next.map((child,i)=><button className="orbit-cta" key={child} onClick={()=>setPosition(child)}>{moveLabel(study,child)} {i===0?<small>Main</small>:<small>Variation {i}</small>}</button>)}</div>:<p>No next move yet. Play a move on the board to continue.</p>}</div>
   </section>
   <section className="account-panel study-notebook" id="study-notebook-panel"><a className="orbit-cta study-mobile-jump" href="#study-board-panel">Back to board ↑</a>
    <div className="study-panel-head"><div><p className="orbit-eyebrow">MOVE TREE · {study.nodes.length-1} MOVES</p><h2>Variations</h2><p>Choose any move to revisit its position.</p></div><button className="orbit-cta" onClick={()=>setPosition(0)}>Start</button></div>
    <div className="study-tree" aria-label="Study move tree">{rows.length?rows.map(row=><button type="button" key={row.id} className={'study-tree-move '+(row.level?'branch':'')} style={{paddingLeft:(.55+Math.min(row.level,4)*.7)+'rem'}} aria-current={current===row.id?'step':undefined} onClick={()=>setPosition(row.id)}><span>{row.level?'↳ ':''}{moveLabel(study,row.id)} <strong>{fmtNag(study.nodes[row.id].nags)}</strong></span>{study.nodes[row.id].note&&<small title="Annotated position">✎ Note</small>}</button>):<p>No moves yet.</p>}</div>
    <section className="study-annotation" aria-label="Position annotation"><h2>Notes · {current?moveLabel(study,current):'Start position'}</h2><label htmlFor="study-note">Position annotation (autosaved)</label><textarea key={study.id+':'+current} id="study-note" rows={5} maxLength={MAX_NOTE} value={node.note} placeholder="What is the idea here? Add a reminder, plan, or analysis." onChange={e=>saveAnnotation(e.target.value,node.nags)}/>
     {current!==0&&<><label>Move assessment</label><div className="study-nags" role="group" aria-label="Move assessment">{['$1','$2','$3','$4','$5','$6'].map(nag=><button key={nag} type="button" className="orbit-cta" aria-pressed={node.nags.includes(nag)} aria-label={'Annotation '+nagSymbols[nag]} onClick={()=>saveAnnotation(node.note,node.nags.includes(nag)?node.nags.filter(n=>n!==nag):[...node.nags.filter(n=>!['$1','$2','$3','$4','$5','$6'].includes(n)),nag])}>{nagSymbols[nag]}</button>)}</div></>}
    </section>
    <section className="study-manage"><label htmlFor="study-title">Study name</label><form className="study-rename" onSubmit={e=>{e.preventDefault();update(renameStudy(study,titleDraft));}}><input id="study-title" value={titleDraft} maxLength={160} onChange={e=>setTitleDraft(e.target.value)}/><button className="orbit-cta" type="submit">Rename</button></form>
     {deleteConfirm?<div className="study-delete"><p>Remove this study and its notes from this browser?</p><div className="study-actions"><button className="orbit-cta" onClick={remove}>Confirm remove</button><button className="orbit-cta" onClick={()=>setDeleteConfirm(false)}>Keep study</button></div></div>:<button className="orbit-cta study-remove" onClick={()=>setDeleteConfirm(true)}>Remove study</button>}
    </section>
   </section>
  </div>:<section className="account-panel study-empty"><h2>Start your first study</h2><p>Build your own analysis from the starting position or import an existing game above. No account required.</p></section>}
  <p className="opening-credit">PGN parsing by <a href="/licenses/pgn-parser.txt" target="_blank" rel="noreferrer">@mliebelt/pgn-parser (Apache 2.0)</a>. Your study library is local to this browser, not synced to an account. Export a PGN backup before clearing browser data. Intended for study after games, not assistance during live matches.</p>
 </main>;
}
