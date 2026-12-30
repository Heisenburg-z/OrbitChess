const test=require('node:test'),assert=require('node:assert/strict');
const {Chess}=require('chess.js');
const {parseInfo,expectedWhite,formatEval,terminalEvaluation,toSan,classifyMove,buildReview}=require('../apps/orbitchess-frontend/public/reviewModel.ts');
const cp=(score,bestUci,best)=>({depth:16,kind:'cp',score,bestUci,best});
test('scores and PV use white perspective; bounded scores are ignored',()=>{
 const e=parseInfo('info depth 16 score cp 120 nodes 100 pv e7e5 g1f3','b');
 assert.equal(e.score,-120);assert.deepEqual(e.pvUci,['e7e5','g1f3']);assert.equal(formatEval(e),'-1.20');assert.ok(expectedWhite(e)<0.5);
 assert.equal(parseInfo('info depth 9 score cp 80 upperbound','w'),null);
 assert.equal(expectedWhite(parseInfo('info depth 15 score mate -2 pv f1e2','b')),1);
});
test('review grades each player from mover perspective and only if adjacent evaluations exist',()=>{
 const r=buildReview(['e4','e5','Nf3'],{0:cp(10,'e2e4','e4'),1:cp(10,'e7e5','e5'),2:cp(450,'g1f3','Nf3')});
 assert.equal(r.grades[1].grade,'Best');assert.equal(r.grades[2].grade,'Blunder');assert.equal(r.grades[3],undefined);
});
test('terminal mate and draw adjudication and SAN line are exact',()=>{
 const c=new Chess();['f3','e5','g4','Qh4#'].forEach(x=>c.move(x));
 assert.equal(expectedWhite(terminalEvaluation(c)),0);
 const d=new Chess('8/8/8/8/8/8/4k3/7K w - - 0 1');assert.equal(terminalEvaluation(d).score,0);
 assert.deepEqual(toSan(new Chess().fen(),['e2e4','e7e5','g1f3']),['e4','e5','Nf3']);
});
test('brilliant candidate requires depth, material offered and best reply capture',()=>{
 const board=new Chess('4k3/8/8/8/3q4/8/3R4/4K3 w - - 0 1');
 // Synthetic evaluator: rooks are offered for free; grade is only a candidate.
 const before=cp(30,'d2d3','Rd3'),after=cp(30,'d4d3','Qxd3');
 assert.equal(classifyMove(before,after,board.fen(),'Rd3').grade,'Brilliant candidate');
 assert.notEqual(classifyMove({...before,depth:5},after,board.fen(),'Rd3').grade,'Brilliant candidate');
 assert.notEqual(classifyMove(before,{...after,bestUci:'d4c4'},board.fen(),'Rd3').grade,'Brilliant candidate');
});
