import {Chess} from 'chess.js';

export const STUDY_STORAGE_KEY='orbit-study-library-v1';
export const MAX_STUDIES=24,MAX_NODES=1500,MAX_DEPTH=600,MAX_NOTE=4000,MAX_LIBRARY_CHARS=1_500_000;
export const MAX_IMPORT_CHARS=128_000,MAX_IMPORT_GAMES=12,MAX_VARIATION_LEVELS=32;
export function uniqueStudyId(){return typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function'?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);}
export type StudyNode={parent:number;san:string;note:string;nags:string[]};
export type Study={id:string;title:string;fen:string;tags:Record<string,string>;nodes:StudyNode[]};
const STANDARD_FEN=new Chess().fen();
const results=['*','1-0','0-1','1/2-1/2'];
export const nagSymbols:Record<string,string>={'$1':'!','$2':'?','$3':'!!','$4':'??','$5':'!?','$6':'?!','$10':'=','$14':'⩲','$15':'⩱','$16':'±','$17':'∓','$18':'+−','$19':'−+'};
const tagKeys=['Event','Site','Date','Round','White','Black','Result','WhiteElo','BlackElo','ECO','Opening','Variation','Annotator','Termination','TimeControl','Variant'];
// The PGN parser returns Elo tags as numbers (not strings), and uses zero
// for the standard unknown marker. Keep valid ratings as canonical PGN tags,
// preserve unknown as "-", and never invent a rating from malformed data.
function ratingTag(value:unknown){
 if(typeof value==='string'){
  const text=value.trim();if(text==='-'||text==='?')return '-';
  if(!/^\d+$/.test(text))return '';
  value=Number(text);
 }
 return typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?(value===0?'-':String(value)):'';
}
export function safeTags(tags:Record<string,unknown>){return Object.fromEntries(tagKeys.flatMap(key=>{
 const value=tags[key];
 if(key==='WhiteElo'||key==='BlackElo'){const rating=ratingTag(value);return rating?[[key,rating]]:[];}const plain=typeof value==='string'?value:value&&typeof value==='object'&&'value' in value&&typeof value.value==='string'?value.value:'';
 return plain?[[key,plain.replace(/[\r\n]/g,' ').slice(0,240)]]:[];
 }));}
const root=():StudyNode=>({parent:-1,san:'',note:'',nags:[]});
const titleOf=(tags:Record<string,string>)=>tags.White||tags.Black?(tags.White||'?')+' vs '+(tags.Black||'?'):tags.Event&&tags.Event!=='?'?tags.Event:'Untitled study';
function cleanTitle(title:string){return title.trim().replace(/[\r\n]/g,' ').slice(0,160)||'Untitled study';}
export function cleanNote(note:string){if(note.length>MAX_NOTE)throw Error('A position note is too long (maximum '+MAX_NOTE+' characters).');return note.replace(/[{}]/g,c=>c==='{'?'[':']');}
export function cleanNags(nags:unknown){return Array.isArray(nags)?[...new Set(nags.filter((v):v is string=>typeof v==='string'&&/^\$\d{1,3}$/.test(v)&&Number(v.slice(1))<=255))].slice(0,20):[];}
export function newStudy(id:string,title='Untitled study',fen=STANDARD_FEN,tags:Record<string,unknown>={}):Study{
 const board=new Chess(fen),safe=safeTags(tags);
 if(safe.Variant&&!/^(standard|chess|from position)$/i.test(safe.Variant))throw Error('Only standard chess / standard starting positions are supported.');
 return {id,title:cleanTitle(title),fen:board.fen(),tags:{...safe,Result:results.includes(safe.Result)?safe.Result:'*'},nodes:[root()]};
}
export function studyFromMoves(id:string,moves:readonly string[],tags:Record<string,unknown>):Study{
 const study=newStudy(id,titleOf(safeTags(tags)),STANDARD_FEN,tags);
 if(moves.length>MAX_DEPTH)throw Error('This game exceeds the study move limit.');
 const board=new Chess();
 for(const san of moves)study.nodes.push({parent:study.nodes.length-1,san:board.move(san).san,note:'',nags:[]});
 return study;
}
export function pathTo(study:Study,id:number){
 if(!Number.isInteger(id)||id<0||id>=study.nodes.length)throw Error('Unknown study position.');
 const path:number[]=[];while(id>0){path.push(id);id=study.nodes[id].parent;}return path.reverse();
}
export function boardAt(study:Study,id:number){const board=new Chess(study.fen);for(const i of pathTo(study,id))board.move(study.nodes[i].san);return board;}
export function childrenByParent(study:Study){const map:Record<number,number[]>={};for(let i=1;i<study.nodes.length;i++)(map[study.nodes[i].parent]??=[]).push(i);return map;}
export function endOfLine(study:Study,id=0){const by=childrenByParent(study);while(by[id]?.length)id=by[id][0];return id;}
export function addStudyMove(study:Study,parent:number,san:string){
 const board=boardAt(study,parent),move=board.move(san),existing=study.nodes.findIndex(node=>node.parent===parent&&node.san===move.san);
 if(existing>=0)return {study,id:existing};
 const path=pathTo(study,parent),by=childrenByParent(study);
 if(study.nodes.length>=MAX_NODES||path.length>=MAX_DEPTH)throw Error('Study move limit reached. Start a new study.');
 const variationDepth=path.filter(id=>by[study.nodes[id].parent][0]!==id).length+Number(!!by[parent]?.length);
 if(variationDepth>MAX_VARIATION_LEVELS)throw Error('Variation nesting limit reached. Start a separate study.');
 const wasMainlineEnd=parent===endOfLine(study);
 return {study:{...study,tags:wasMainlineEnd?{...study.tags,Result:'*'}:study.tags,nodes:[...study.nodes,{parent,san:move.san,note:'',nags:[]}]},id:study.nodes.length};
}
export function setStudyNote(study:Study,id:number,note:string,nags:unknown){pathTo(study,id);return {...study,nodes:study.nodes.map((node,i)=>i===id?{...node,note:cleanNote(note),nags:id===0?[]:cleanNags(nags)}:node)};}
export function renameStudy(study:Study,title:string){return {...study,title:cleanTitle(title)};}
function labelAtDepth(study:Study,id:number,depth:number){
 const fields=study.fen.split(' '),half=depth+(fields[1]==='b'?1:0);
 return (Number(fields[5])+Math.floor(half/2))+(half%2?'… ':'. ')+study.nodes[id].san;
}
export function moveLabel(study:Study,id:number){return labelAtDepth(study,id,pathTo(study,id).length-1);}
/** Flat, parent-first storage avoids recursive or cyclic JSON, preserves branch order,
 * and makes validation of all legal moves possible at the trust boundary. */
function validatedStudy(x:unknown):Study{
 if(!x||typeof x!=='object')throw Error('Invalid study.');
 const raw=x as Study;
 if(typeof raw.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(raw.id)||typeof raw.title!=='string'||typeof raw.fen!=='string'||raw.fen.length>120||!raw.tags||typeof raw.tags!=='object'||!Array.isArray(raw.nodes)||raw.nodes.length<1||raw.nodes.length>MAX_NODES)throw Error('Invalid study.');
 const study=newStudy(raw.id,raw.title,raw.fen,raw.tags),fens=[study.fen],depths=[0],levels=[0],childCounts:Record<number,number>={};
 if(raw.nodes[0]?.parent!==-1||raw.nodes[0].san!==''||typeof raw.nodes[0].note!=='string')throw Error('Invalid study start.');
 study.nodes[0].note=cleanNote(raw.nodes[0].note);
 for(let i=1;i<raw.nodes.length;i++){
  const node=raw.nodes[i];if(!node||!Number.isInteger(node.parent)||node.parent<0||node.parent>=i||typeof node.san!=='string'||node.san.length>12||typeof node.note!=='string'||depths[node.parent]>=MAX_DEPTH)throw Error('Invalid study move.');
  const level=levels[node.parent]+Number(!!childCounts[node.parent]);if(level>MAX_VARIATION_LEVELS)throw Error('Study variation nesting exceeded.');
  childCounts[node.parent]=(childCounts[node.parent]??0)+1;levels.push(level);
  const board=new Chess(fens[node.parent]),move=board.move(node.san);fens.push(board.fen());depths.push(depths[node.parent]+1);
  study.nodes.push({parent:node.parent,san:move.san,note:cleanNote(node.note),nags:cleanNags(node.nags)});
 }
 return study;
}
export function readLibrary(raw:string|null):Study[]{
 if(!raw||raw.length>MAX_LIBRARY_CHARS)return [];
 try{const list=JSON.parse(raw);if(!Array.isArray(list))return [];const studies:Study[]=[],ids=new Set<string>();
 for(const x of list.slice(0,MAX_STUDIES)){try{const s=validatedStudy(x);if(!ids.has(s.id)){ids.add(s.id);studies.push(s);}}catch{/* Keep intact studies even if one stored entry is corrupted. */}}
 return studies;}catch{return [];}
}
export function serializeLibrary(studies:Study[]){
 if(studies.length>MAX_STUDIES)throw Error('Your library holds up to '+MAX_STUDIES+' studies. Export and remove one before adding more.');
 const value=JSON.stringify(studies);if(value.length>MAX_LIBRARY_CHARS)throw Error('Local study storage is full. Export and remove a study first.');
 if(studies.some(s=>exportStudy(s).length>MAX_IMPORT_CHARS))throw Error('A study is too large for a portable PGN backup. Split it into smaller studies.');
 return value;
}
/** Export the main line and recursively nested RAVs with human-readable notes;
 * preserve supported standard tags and original starting FEN. */
export function exportStudy(study:Study){
 const tags={...{Event:study.title,Site:'?',Date:'????.??.??',Round:'?',White:'?',Black:'?',Result:'*'},...study.tags};
 const all:Record<string,string>={...tags,...(study.fen!==STANDARD_FEN?{SetUp:'1',FEN:study.fen}:{})};
 const header=Object.entries(all).map(([key,value])=>'['+key+' "'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"]').join('\n');
 const depths=[0];for(let id=1;id<study.nodes.length;id++)depths[id]=depths[study.nodes[id].parent]+1;
 const by=childrenByParent(study),comment=(s:string)=>s?' {'+cleanNote(s)+'}':'',parts:string[]=[];
 function line(start:number,showSiblings:boolean){
  const tokens:string[]=[];let id=start;
  while(id){
   const node=study.nodes[id];tokens.push(labelAtDepth(study,id,depths[id]-1).replace('…','...')+(node.nags.length?' '+node.nags.join(' '):'')+comment(node.note));
   if(showSiblings)for(const alt of (by[node.parent]||[]).slice(1))tokens.push('('+line(alt,false)+')');
   id=by[id]?.[0]??0;showSiblings=true;
  }return tokens.join(' ');
 }
 if(study.nodes[0].note)parts.push(comment(study.nodes[0].note).trim());
 if(by[0]?.length)parts.push(line(by[0][0],true));
 parts.push(tags.Result);return header+'\n\n'+parts.join(' ')+'\n';
}
