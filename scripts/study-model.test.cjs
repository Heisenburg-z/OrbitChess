const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{buildSync}=require('esbuild');
const root=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'orbitchess-study-test-')),bundle=path.join(dir,'study.cjs');
try{buildSync({stdin:{contents:"export * from './apps/orbitchess-frontend/public/studyModel';export * from './apps/orbitchess-frontend/public/studyImport';export * from './apps/orbitchess-frontend/public/studyStorage';export * from './apps/orbitchess-frontend/navigationController';",resolveDir:root,loader:'ts'},bundle:true,platform:'node',format:'cjs',outfile:bundle});}
catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e;}
const {importPgn,newStudy,studyFromMoves,addStudyMove,boardAt,pathTo,childrenByParent,endOfLine,moveLabel,setStudyNote,renameStudy,readLibrary,serializeLibrary,exportStudy,MAX_IMPORT_CHARS,MAX_STUDIES,MAX_NOTE,MAX_DEPTH,applyStudyMutation,decodeSavedLibrary,commitStudyMutation,STUDY_STORAGE_KEY,sameStudy,createNavigationController}=require(bundle);
fs.rmSync(dir,{recursive:true,force:true});
const nested='[Event "Round 1"]\n[White "Alice"]\n[Black "Bob"]\n[Result "1-0"]\n\n{Initial note} 1. e4! {Idea A} {Second note} (1. d4 d5 (1... Nf6 $2 {Alternate}) 2. c4) e5 $3 2. Nf3 {[%clk 0:05:00] Prepare castle} Nc6 1-0';

test('parser retains main line, nested PGN variations, human notes, result and NAGs',()=>{
 const [s]=importPgn(nested),by=childrenByParent(s);
 assert.equal(s.title,'Alice vs Bob');assert.equal(s.tags.Result,'1-0');assert.equal(s.nodes[0].note,'Initial note');
 assert.deepEqual(by[0].map(i=>s.nodes[i].san),['e4','d4']);
 const [e4,d4]=by[0],d5=by[d4][0],nf6=by[d4][1];assert.deepEqual(s.nodes[e4].nags,['$1']);assert.match(s.nodes[e4].note,/Idea A\nSecond note/);
 assert.equal(s.nodes[d5].san,'d5');assert.equal(s.nodes[nf6].san,'Nf6');assert.equal(s.nodes[nf6].note,'Alternate');
 assert.deepEqual(pathTo(s,endOfLine(s)).map(i=>s.nodes[i].san),['e4','e5','Nf3','Nc6']);
 assert.match(s.nodes.find(n=>n.san==='Nf3').note,/Prepare castle.*\[%clk 0:05:00\]/);
 assert.equal(boardAt(s,nf6).get('f6').type,'n');
});
test('all imported games are separate; malformed game in batch is not silently skipped',()=>{
 assert.equal(importPgn('1. e4 e5 *\n\n1. d4 d5 *').length,2);
 assert.throws(()=>importPgn('1. e4 *\n\n1. e5 *'),/Game 2:.*Illegal/);
});
test('FEN black-to-move study supports promotion, fullmove numbering, exact start and PGN export',()=>{
 const [s]=importPgn('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/6p1/4K3 b - - 0 16"]\n\n16...g1=Q+ *');
 assert.equal(moveLabel(s,1),'16… g1=Q+');assert.equal(boardAt(s,0).turn(),'b');assert.equal(boardAt(s,1).get('g1').type,'q');
 assert.match(exportStudy(s),/\[SetUp "1"\]/);assert.match(exportStudy(s),/16\.\.\. g1=Q\+/);assert.equal(importPgn(exportStudy(s))[0].fen,s.fen);
 const [pos]=importPgn('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/6p1/4K3 b - - 0 16"]\n\n*');assert.equal(pos.nodes.length,1);
});
test('chess.js legal replay accepts castling and en passant from standard chess',()=>{
 const [castle]=importPgn('1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.O-O *');assert.equal(boardAt(castle,endOfLine(castle)).get('g1').type,'k');
 const [ep]=importPgn('1.e4 a6 2.e5 d5 3.exd6 *');const b=boardAt(ep,endOfLine(ep));assert.equal(b.get('d6').type,'p');assert.ok(!b.get('d5'));
});
test('malformed, illegal and variant PGNs are rejected before any save',()=>{
 assert.throws(()=>importPgn('1.e5 *'),/Illegal/);
 assert.throws(()=>importPgn('1.e4 (1.d5) e5 *'),/Illegal/);
 assert.throws(()=>importPgn('1.e4 (1.d4 e5 *'),/unclosed/i);
 assert.throws(()=>importPgn('1.e4 {missing end *'),/unclosed/i);
 assert.throws(()=>importPgn('[Variant "Chess960"]\n\n1.e4 *'),/Only standard/);
 assert.throws(()=>importPgn('[SetUp "1"]\n\n1.e4 *'),/requires a valid FEN/);
 assert.throws(()=>importPgn('[SetUp "1"]\n[FEN "invalid"]\n\n*'),/FEN/i);
});
test('import input, nesting and game counts are bounded; parentheses in notes do not count',()=>{
 assert.throws(()=>importPgn('x'.repeat(MAX_IMPORT_CHARS+1)),/too large/);
 assert.throws(()=>importPgn('1.e4 '+'('.repeat(33)+'1.d4'+')'.repeat(33)+' *'),/nesting/);
 assert.doesNotThrow(()=>importPgn('1.e4 {'+'('.repeat(40)+'} *'));
 assert.throws(()=>importPgn(Array(13).fill('1.e4 *').join('\n\n')),/12 games/);
});
test('new moves preserve existing variations and identical move navigates rather than duplicates',()=>{
 let s=studyFromMoves('study-one',['e4','e5','Nf3'],{White:'White',Black:'Black',Result:'1-0'});
 const same=addStudyMove(s,1,'e5');assert.equal(same.study,s);assert.equal(same.id,2);
 const alt=addStudyMove(s,1,'c5');assert.equal(alt.study.nodes.length,5);assert.equal(alt.study.nodes[alt.id].parent,1);assert.equal(alt.study.tags.Result,'1-0');
 const extended=addStudyMove(alt.study,3,'Nc6');assert.equal(extended.study.tags.Result,'*');
 assert.equal(s.nodes.length,4);assert.throws(()=>addStudyMove(s,1,'e4'));
 assert.deepEqual(pathTo(extended.study,endOfLine(extended.study)).map(i=>extended.study.nodes[i].san),['e4','e5','Nf3','Nc6']);
});
test('notes, NAGs, tags and rename stay plain text with bounded validated storage',()=>{
 let s=newStudy('sample','Old');s=addStudyMove(s,0,'e4').study;s=renameStudy(s,'New name');
 s=setStudyNote(s,1,'<script>not html</script> {idea}',['$1','$1','$255','$999','evil']);
 assert.equal(s.nodes[1].note,'<script>not html</script> [idea]');assert.deepEqual(s.nodes[1].nags,['$1','$255']);
 assert.deepEqual(readLibrary(serializeLibrary([s])),[s]);assert.throws(()=>setStudyNote(s,1,'a'.repeat(MAX_NOTE+1),[]),/too long/);
 assert.throws(()=>serializeLibrary(Array(MAX_STUDIES+1).fill(s)),/holds up to/);
});
test('corrupt or cyclic local entries are dropped without affecting other legal studies',()=>{
 const good=studyFromMoves('good',['e4','e5'],{}),bad={...good,id:'bad',nodes:[...good.nodes.slice(0,2),{...good.nodes[2],parent:2}]};
 const illegal={...good,id:'illegal',nodes:[...good.nodes.slice(0,2),{...good.nodes[2],san:'e4'}]};
 assert.deepEqual(readLibrary(JSON.stringify([bad,good,illegal,good])),[good]);assert.deepEqual(readLibrary('{broken'),[]);
});
test('export roundtrip preserves main and nested variation boards and annotations',()=>{
 const [original]=importPgn(nested),[reparsed]=importPgn(exportStudy(original));
 assert.deepEqual(reparsed.nodes,original.nodes);assert.deepEqual({...reparsed.tags,Site:undefined,Date:undefined,Round:undefined},{...original.tags,Site:undefined,Date:undefined,Round:undefined});
 assert.equal(reparsed.fen,original.fen);
});
test('finished-game button and study path are tied to postgame only and exact static route',()=>{
 const manifest=require('../vercel.json');assert.ok(manifest.rewrites.some(r=>r.source==='/study'&&r.destination==='/index.html'));
 const main=fs.readFileSync(path.join(root,'apps/orbitchess-frontend/main.tsx'),'utf8');assert.match(main,/import \{ StudyRoom \}/);assert.match(main,/path==='\/study'\)return <StudyRoom\/>/);
 const game=fs.readFileSync(path.join(root,'apps/orbitchess-frontend/public/PublicGame.tsx'),'utf8');assert.match(game,/\{game\.result&&<div className="public-actions">[^\n]+<StudySaveButton game=\{game\}\/>/);
 const save=fs.readFileSync(path.join(root,'apps/orbitchess-frontend/public/StudySaveButton.tsx'),'utf8');assert.match(save,/if\(!game\.result\)return null/);
 const build=fs.readFileSync(path.join(root,'scripts/build-hosted-frontend.cjs'),'utf8');assert.match(build,/study-import\.worker\.js/);assert.match(build,/pgn-parser\.txt/);
});

/** A deterministic exclusive lock and storage fake model two tabs. The production
 * adapter supplies the browser's origin-wide Web Locks API. */
function fixtureStorage(studies){
 let raw=serializeLibrary(studies),tail=Promise.resolve(),writes=0;
 const store={getItem:key=>{assert.equal(key,STUDY_STORAGE_KEY);return raw;},setItem:(key,value)=>{assert.equal(key,STUDY_STORAGE_KEY);raw=value;writes++;}};
 const lock=work=>{const p=tail.then(work);tail=p.catch(()=>{});return p;};
 return {store,lock,read:()=>decodeSavedLibrary(raw),raw:()=>raw,writes:()=>writes};
}
test('a stale tab editing its study preserves a completed game appended by another tab',async()=>{
 const a=newStudy('a'),b=studyFromMoves('b',['e4','e5'],{White:'Completed',Black:'Game'}),f=fixtureStorage([a]);
 await commitStudyMutation(()=>f.store,f.lock,{kind:'add',studies:[b]});
 const changed=setStudyNote(a,0,'Tab A note',[]);
 await commitStudyMutation(()=>f.store,f.lock,{kind:'replace',expected:a,study:changed});
 assert.deepEqual(f.read(),[changed,b]);
});
test('simultaneous unrelated edits and finished-game appends are serialized against fresh storage',async()=>{
 const a=newStudy('a'),b=newStudy('b'),c=newStudy('c'),f=fixtureStorage([a,b]);
 const editedA=setStudyNote(a,0,'A',[]),editedB=addStudyMove(b,0,'d4').study;
 await Promise.all([
  commitStudyMutation(()=>f.store,f.lock,{kind:'replace',expected:a,study:editedA}),
  commitStudyMutation(()=>f.store,f.lock,{kind:'replace',expected:b,study:editedB}),
  commitStudyMutation(()=>f.store,f.lock,{kind:'add',studies:[c]})
 ]);
 assert.deepEqual(f.read(),[editedA,editedB,c]);
});
test('same-study simultaneous notes and moves conflict instead of overwriting the first edit',async()=>{
 const a=newStudy('a'),f=fixtureStorage([a]),first=setStudyNote(a,0,'First note',[]),other=addStudyMove(a,0,'e4').study;
 const outcomes=await Promise.allSettled([
  commitStudyMutation(()=>f.store,f.lock,{kind:'replace',expected:a,study:first}),
  commitStudyMutation(()=>f.store,f.lock,{kind:'replace',expected:a,study:other})
 ]);
 assert.equal(outcomes[0].status,'fulfilled');assert.equal(outcomes[1].status,'rejected');assert.match(outcomes[1].reason.message,/changed in another tab/);
 assert.deepEqual(f.read(),[first]);assert.equal(f.writes(),1);
 // The rejected local version is still usable as an independently named copy.
 const copy={...other,id:'copy'};
 await commitStudyMutation(()=>f.store,f.lock,{kind:'add',studies:[copy]});assert.deepEqual(f.read(),[first,copy]);
});
test('stale delete cannot remove newer notes; an edit cannot resurrect a removed study',async()=>{
 const a=newStudy('a'),f=fixtureStorage([a]),changed=setStudyNote(a,0,'Saved',[]);
 await commitStudyMutation(()=>f.store,f.lock,{kind:'replace',expected:a,study:changed});
 await assert.rejects(commitStudyMutation(()=>f.store,f.lock,{kind:'remove',expected:a}),/changed in another tab/);
 await commitStudyMutation(()=>f.store,f.lock,{kind:'remove',expected:changed});
 await assert.rejects(commitStudyMutation(()=>f.store,f.lock,{kind:'replace',expected:changed,study:renameStudy(changed,'Stale rename')}),/removed in another tab/);
 assert.deepEqual(f.read(),[]);
});
test('unreadable, partial or duplicate library data is never silently overwritten',async()=>{
 const a=newStudy('a'),b=newStudy('b');
 for(const raw of ['{bad JSON',JSON.stringify([a,{id:'invalid'}]),JSON.stringify([a,a]),JSON.stringify([{...a,unknown:'field'}])]){
  let writes=0;const store={getItem:()=>raw,setItem:()=>{writes++;}};
  await assert.rejects(commitStudyMutation(()=>store,work=>Promise.resolve().then(work),{kind:'add',studies:[b]}),/cannot be read safely/);
  assert.equal(writes,0);
 }
});
test('storage read/quota failures leave original library intact; duplicate IDs are rejected',async()=>{
 const a=newStudy('a'),b=newStudy('b'),f=fixtureStorage([a]),raw=f.raw();
 await assert.rejects(commitStudyMutation(()=>({getItem(){throw Error('blocked');},setItem(){assert.fail('must not write');}}),f.lock,{kind:'add',studies:[b]}),/could not be read/);
 await assert.rejects(commitStudyMutation(()=>({getItem:f.store.getItem,setItem(){throw Error('quota');}}),f.lock,{kind:'add',studies:[b]}),/could not save/);
 assert.equal(f.raw(),raw);assert.throws(()=>applyStudyMutation([a],{kind:'add',studies:[a]}),/already exists/);
});
test('study comparisons ignore tag key insertion order but detect actual node differences',()=>{
 const a=studyFromMoves('a',['e4'],{White:'W',Black:'B',WhiteElo:'1500'}),restored=decodeSavedLibrary(serializeLibrary([a]))[0];
 assert.ok(sameStudy(a,restored));assert.ok(!sameStudy(a,setStudyNote(a,1,'different',[])));
});

test('numeric WhiteElo and BlackElo survive PGN import, durable storage, export and re-import',()=>{
 const pgn='[White "Alice"]\n[Black "Bob"]\n[WhiteElo "1725"]\n[BlackElo "2034"]\n\n1.e4 e5 *';
 const [s]=importPgn(pgn);assert.equal(s.tags.WhiteElo,'1725');assert.equal(s.tags.BlackElo,'2034');
 const [stored]=decodeSavedLibrary(serializeLibrary([s])),exported=exportStudy(stored);
 assert.match(exported,/\[WhiteElo "1725"\]/);assert.match(exported,/\[BlackElo "2034"\]/);
 const [reimported]=importPgn(exported);assert.equal(reimported.tags.WhiteElo,'1725');assert.equal(reimported.tags.BlackElo,'2034');
 assert.deepEqual(reimported.nodes,s.nodes);
});
test('Elo import handles missing, malformed, unsafe and unknown ratings without inventing values',()=>{
 const [missing]=importPgn('1.e4 *');assert.equal(missing.tags.WhiteElo,undefined);assert.equal(missing.tags.BlackElo,undefined);
 for(const bad of ['n/a','123.5','-42','999999999999999999999','1900xyz','Infinity']){
  const [s]=importPgn('[WhiteElo "'+bad+'"]\n[BlackElo "1950"]\n\n1.d4 *');
  assert.equal(s.tags.WhiteElo,undefined,bad);assert.equal(s.tags.BlackElo,'1950');
  const exported=exportStudy(s);assert.doesNotMatch(exported,/WhiteElo/);assert.match(exported,/\[BlackElo "1950"\]/);
 }
 const [unknown]=importPgn('[WhiteElo "?"]\n[BlackElo "-"]\n\n1.e4 *');
 assert.equal(unknown.tags.WhiteElo,'-');assert.equal(unknown.tags.BlackElo,'-');
 const [roundtrip]=importPgn(exportStudy(unknown));assert.equal(roundtrip.tags.WhiteElo,'-');assert.equal(roundtrip.tags.BlackElo,'-');
 assert.equal(studyFromMoves('rated',['e4'],{WhiteElo:1800,BlackElo:'1900'}).tags.WhiteElo,'1800');
});
const {JSDOM}=require('jsdom');
async function until(predicate){for(let i=0;i<200;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,5));}assert.fail('History traversal did not settle');}
test('SPA Back cancellation keeps accepted route mounted and restores the same history entry; confirmed Back leaves',async()=>{
 const dom=new JSDOM('',{url:'https://example.invalid/'}),browser=dom.window,nav=createNavigationController(browser);
 try{
  const observed=[];nav.subscribe(()=>observed.push(nav.getLocation()));
  nav.change('/study');nav.change('/study?study=local-draft',true);
  const length=browser.history.length;let allow=false,calls=0;
  nav.registerGuard((next,current)=>{assert.equal(current,'/study?study=local-draft');assert.equal(next,'/');calls++;return allow;});
  browser.history.back();
  await until(()=>calls===1&&browser.location.pathname==='/study'&&browser.location.search==='?study=local-draft');
  assert.equal(nav.getLocation(),'/study?study=local-draft');assert.equal(browser.history.length,length);assert.ok(!observed.includes('/'));
  allow=true;browser.history.back();await until(()=>calls===2&&nav.getLocation()==='/');
  assert.equal(browser.history.length,length);assert.equal(observed.at(-1),'/');
 }finally{nav.dispose();dom.window.close();}
});
test('guard applies to programmatic pushes and Forward, while in-room selection remains allowed',async()=>{
 const dom=new JSDOM('',{url:'https://example.invalid/'}),browser=dom.window,nav=createNavigationController(browser);
 try{
  nav.change('/study');nav.change('/account');browser.history.back();await until(()=>nav.getLocation()==='/study');
  let allow=false,calls=0;nav.registerGuard(next=>{if(next.startsWith('/study'))return true;calls++;return allow;});
  nav.change('/study?study=from-draft',true);assert.equal(calls,0);
  nav.change('/dashboard');assert.equal(nav.getLocation(),'/study?study=from-draft');assert.equal(calls,1);
  browser.history.forward();await until(()=>calls===2&&browser.location.pathname==='/study');
  assert.equal(nav.getLocation(),'/study?study=from-draft');
  allow=true;browser.history.forward();await until(()=>calls===3&&nav.getLocation()==='/account');
 }finally{nav.dispose();dom.window.close();}
});
test('canceled Back to an old unmarked history entry preserves the visible draft and a later Back can leave',async()=>{
 const dom=new JSDOM('',{url:'https://example.invalid/'}),browser=dom.window;
 browser.history.pushState({},'','/study?study=old-entry');
 const nav=createNavigationController(browser);
 try{
  let allow=false,calls=0;nav.registerGuard(()=>{calls++;return allow;});
  browser.history.back();await until(()=>calls===1&&browser.location.pathname==='/study');
  assert.equal(nav.getLocation(),'/study?study=old-entry');
  allow=true;browser.history.back();await until(()=>calls===2&&nav.getLocation()==='/');
 }finally{nav.dispose();dom.window.close();}
});
