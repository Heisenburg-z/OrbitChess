'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildOpeningData,SOURCE}=require('./build-opening-data.cjs');
const {positionKey,replayOpening,openingIndex,identifyOpening,searchOpenings,continuations,repertoireEntry,readRepertoire,saveRepertoireEntry,completePractice,trainingStart,trainingAdvance,playerMoveCount,MAX_REPERTOIRE}=require('../apps/orbitchess-frontend/public/openingModel.ts');
const data=buildOpeningData(),lines=data.lines,index=openingIndex(lines);
test('all 3,865 pinned CC0 lines build as unique legal positions with valid ECO codes',()=>{
 assert.equal(data.source,SOURCE);assert.equal(lines.length,3865);
 assert.equal(new Set(lines.map(l=>l.id)).size,3865);
 assert.ok(lines.every(l=>/^[A-E][0-9]{2}$/.test(l.eco)&&l.moves.length>0&&l.moves.length<=48&&l.fen.split(' ').length===4));
 const italian=lines.find(l=>l.name==='Italian Game');assert.ok(italian);
 assert.equal(positionKey(replayOpening(italian.moves).fen()),italian.fen);
 assert.equal(identifyOpening([...italian.moves,'Bc5'],index).name,'Italian Game: Giuoco Piano');
});
test('position matching recognizes alternate move orders independently of clock/fullmove fields',()=>{
 const path=['Nf3','d5','d4','Nf6'],transposed=['d4','Nf6','Nf3','d5'];
 assert.equal(positionKey(replayOpening(path).fen()),positionKey(replayOpening(transposed).fen()));
 const line={id:'synthetic',eco:'D00',name:'Transposition',moves:path,fen:positionKey(replayOpening(path).fen())};
 assert.equal(identifyOpening(transposed,openingIndex([line])).id,'synthetic');
 assert.equal(identifyOpening([...transposed,'invalid'],openingIndex([line])).id,'synthetic');
});
test('search and exact continuation counts are deterministic and not game frequency',()=>{
 const italian=searchOpenings(lines,'c50 italian','C');assert.ok(italian.some(l=>l.name==='Italian Game'));
 assert.equal(searchOpenings(lines,'c50 italian','A').length,0);
 assert.ok(searchOpenings(lines,'sicilian','all').length>0);
 assert.equal(searchOpenings(lines,'nonsense-zzzz','all').length,0);
 const sample=[{id:'1',moves:['e4','e5','Nf3']},{id:'2',moves:['e4','e5','Bc4']},{id:'3',moves:['e4','c5']}];
 assert.deepEqual(continuations(sample,['e4']).map(x=>[x.san,x.count]),[['e5',2],['c5',1]]);
});
test('repertoire is local, deduplicated, bounded, and corrupted records discarded',()=>{
 const e=repertoireEntry(['e4','e5','Nf3'],'w','Italian','C50'),b=repertoireEntry(['e4','c5'],'b','Sicilian','B20');
 assert.notEqual(e.id,b.id);assert.throws(()=>repertoireEntry(['e4'],'b','Invalid'),/practice color/);
 assert.throws(()=>repertoireEntry(['e5'],'w','Invalid'));
 const saved=saveRepertoireEntry(saveRepertoireEntry([e],b),e);assert.equal(saved.length,2);
 assert.throws(()=>saveRepertoireEntry(Array.from({length:MAX_REPERTOIRE},(_,i)=>({...e,id:String(i)})),b),/full/);
 assert.equal(readRepertoire('invalid').length,0);
 assert.deepEqual(readRepertoire(JSON.stringify([e,{moves:['bad'],color:'w',name:'bad'},e,b])).map(x=>x.id),[e.id,b.id]);
 const completed=completePractice(saved,e.id,true,10);const again=completePractice(completed,e.id,false,20);
 assert.equal(again[0].completed,2);assert.equal(again[0].perfect,1);assert.equal(again[0].lastPracticed,20);assert.equal(again[1].completed,0);
 assert.equal(saved[0].completed,0);
});
test('White and Black drills advance only on the memorized move and autoplay one reply',()=>{
 const white=repertoireEntry(['e4','e5','Nf3','Nc6','Bc4'],'w','Italian'),black=repertoireEntry(white.moves,'b','Italian');
 assert.equal(trainingStart(white),0);assert.equal(playerMoveCount(white),3);
 assert.equal(trainingStart(black),1);assert.equal(playerMoveCount(black),2);
 assert.deepEqual(trainingAdvance(white,0,'d4'),{correct:false,ply:0,done:false});
 assert.deepEqual(trainingAdvance(white,0,'e4'),{correct:true,ply:2,done:false});
 assert.deepEqual(trainingAdvance(white,4,'Bc4'),{correct:true,ply:5,done:true});
 assert.deepEqual(trainingAdvance(black,1,'e5'),{correct:true,ply:3,done:false});
 assert.deepEqual(trainingAdvance(black,3,'Nc6'),{correct:true,ply:5,done:true});
 assert.equal(trainingAdvance(black,0,'e4').correct,false);
});
test('hosted opening lab has exact static SPA rewrite',()=>{
 assert.deepEqual(require('../vercel.json').rewrites.filter(r=>r.source==='/openings'),[{source:'/openings',destination:'/index.html'}]);
});

// Bundle the shared TypeScript helper (its runtime imports are intentionally
// extensionless for the hosted browser build).
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{buildSync}=require('esbuild'),{Chess}=require('chess.js');
const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'orbit-book-test-')),bundle=path.join(temporary,'book.cjs');
try{buildSync({entryPoints:[path.resolve(__dirname,'../apps/orbitchess-frontend/public/openingBookModel.ts')],bundle:true,format:'cjs',platform:'node',outfile:bundle});}catch(error){fs.rmSync(temporary,{recursive:true,force:true});throw error;}
const {decodeOpeningBook,bookPositionKey,traceOpeningBook,standardOpeningStart,markStudyBookNodes}=require(bundle);fs.rmSync(temporary,{recursive:true,force:true});
const book=decodeOpeningBook(data.book);
const start=new Chess().fen();
test('book index contains exactly the legal witnessed continuation edges in all 3,865 lines',()=>{
 assert.ok(book);const expected=new Map();
 for(const line of lines){const board=new Chess();for(const [i,san] of line.moves.entries()){
  const key=bookPositionKey(board.fen(),i+1),move=board.move(san);assert.ok(book.get(key)?.has(move.san),line.name+' '+san);
  const set=expected.get(key)||new Set();set.add(move.san);expected.set(key,set);
 }}
 assert.equal(book.size,expected.size);for(const [key,moves] of expected)assert.deepEqual(book.get(key),moves);
});
test('legal book moves and named opening are available independently of any engine evaluation',()=>{
 const moves=['e4','e5','Nf3','Nc6','Bc4'],trace=traceOpeningBook(moves,index,book);
 assert.deepEqual([...trace.bookPlies],[1,2,3,4,5]);assert.equal(trace.openingAt(5).name,'Italian Game');assert.equal(trace.openingAt(0),undefined);
 const board=replayOpening(moves),outside=board.moves().find(san=>!book.get(bookPositionKey(board.fen(),6))?.has(san));assert.ok(outside);
 const off=traceOpeningBook([...moves,outside],index,book);assert.ok(!off.bookPlies.has(6));assert.equal(off.openingAt(6).name,'Italian Game');
});
test('transposition may identify a named position without making the entering move book; next witnessed edge qualifies',()=>{
 const original=['Nf3','d5','d4','Nf6','c4'],alternate=['d4','Nf6','Nf3','d5','c4'],board=new Chess(),entries=[];
 for(const [i,san] of original.entries()){entries.push([bookPositionKey(board.fen(),i+1),[san]]);board.move(san);}
 const named={id:'synthetic-transposition',eco:'D00',name:'Synthetic transposition',moves:original.slice(0,4),fen:positionKey(replayOpening(original.slice(0,4)).fen())};
 const trace=traceOpeningBook(alternate,openingIndex([named]),decodeOpeningBook(entries));
 assert.equal(trace.openingAt(4).id,named.id);assert.ok(!trace.bookPlies.has(4));assert.ok(trace.bookPlies.has(5));assert.equal(trace.openingAt(3),undefined);
});
test('repeating the initial position does not turn a later identical move into an opening book move',()=>{
 const sample=decodeOpeningBook([[bookPositionKey(start,1),['e4']]]);
 assert.ok(traceOpeningBook(['e4'],new Map(),sample).bookPlies.has(1));
 assert.equal(traceOpeningBook(['Nf3','Nf6','Ng1','Ng8','e4'],new Map(),sample).bookPlies.size,0);
});
test('custom FEN studies and invalid/nonstandard initial positions never earn opening book labels',()=>{
 const custom=replayOpening(['e4']).fen();
 assert.equal(standardOpeningStart(start),true);assert.equal(standardOpeningStart(custom),false);assert.equal(standardOpeningStart('invalid'),false);
 const trace=traceOpeningBook(['e5','Nf3'],index,book,custom);assert.equal(trace.eligible,false);assert.equal(trace.bookPlies.size,0);assert.equal(trace.openingAt(5),undefined);
 const malformed=traceOpeningBook(['e4','illegal','e5'],index,book);assert.deepEqual([...malformed.bookPlies],[1]);assert.equal(malformed.bookPlies.has(3),false);
});
test('book annotations in a parent-first Study Room tree include legal alternative branches and never custom FENs',()=>{
 const nodes=[{parent:-1,san:''},{parent:0,san:'e4'},{parent:1,san:'e5'},{parent:1,san:'c5'},{parent:2,san:'Nf3'},{parent:0,san:'d4'},{parent:4,san:'illegal'}];
 assert.deepEqual([...markStudyBookNodes(nodes,start,book)],[1,2,3,4,5]);assert.equal(markStudyBookNodes(nodes,replayOpening(['e4']).fen(),book).size,0);
});
test('missing or invalid book asset retains named opening recognition without claiming book status',()=>{
 assert.equal(decodeOpeningBook(undefined),null);assert.equal(decodeOpeningBook([[bookPositionKey(start,1),['e4']],[bookPositionKey(start,1),['d4']]]),null);
 const trace=traceOpeningBook(['e4','e5','Nf3','Nc6','Bc4'],index,null);assert.equal(trace.bookPlies.size,0);assert.equal(trace.openingAt(5).name,'Italian Game');
});
test('unfinished human public games disable opening-data loading and render no book summary',()=>{
 const game=fs.readFileSync(path.join(__dirname,'../apps/orbitchess-frontend/public/PublicGame.tsx'),'utf8');
 assert.match(game,/useOpeningBook\(game\?\.result\?game\.moves:EMPTY_BOOK_MOVES,undefined,!!game\?\.result\)/);
 assert.match(game,/game\.result&&<OpeningBookSummary/);
 assert.match(game,/displayedBook=!!game\?\.result&&/);
 const client=fs.readFileSync(path.join(__dirname,'../apps/orbitchess-frontend/public/openingDataClient.ts'),'utf8');assert.match(client,/if\(!enabled\)\{setData\(null\);return;\}loadOpenings/);
});
