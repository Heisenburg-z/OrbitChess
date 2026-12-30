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
