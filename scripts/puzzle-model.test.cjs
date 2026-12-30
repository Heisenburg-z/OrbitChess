const test=require('node:test');
const assert=require('node:assert/strict');
const {Chess}=require('chess.js');
const {puzzles}=require('../apps/orbitchess-frontend/public/puzzleData.ts');
const {dailyPuzzle,utcDay,difficulty,filteredPuzzles,puzzlePosition,playUci,solutionSan,attempt,blankSession,expectedMove,reveal,blankProgress,parseProgress,recordSolved,currentStreak,nextTraining}=require('../apps/orbitchess-frontend/public/puzzleModel.ts');

test('all 96 puzzles have unique IDs, valid setup and legal full solutions',()=>{
 assert.equal(puzzles.length,96);
 assert.equal(new Set(puzzles.map(p=>p.id)).size,puzzles.length);
 for(const p of puzzles){
   assert.equal(p.moves.length%2,0,p.id);
   const board=puzzlePosition(p);
   assert.equal(board.turn(),new Chess(p.fen).turn()==='w'?'b':'w');
   let state=blankSession();
   while(state.status==='playing'){
     const move=expectedMove(p,state);
     assert.ok(move,p.id);
     const next=attempt(p,state,move);
     assert.equal(next.result,'correct',p.id);
     assert.ok(next.state.line.length>state.line.length,p.id);
     state=next.state;
   }
   assert.equal(state.status,'solved',p.id);
   assert.equal(solutionSan(p,state.line).length,p.moves.length-1);
   if(p.theme.startsWith('mate'))assert.equal(puzzlePosition(p,state.line).isCheckmate(),true,p.id);
 }
});
test('UTC daily rotation is stable, changes by day and spans the entire pack',()=>{
 assert.equal(utcDay(new Date('2026-12-30T23:59:59.999Z')),'2026-12-30');
 const now=Date.parse('2026-12-30T00:00:00Z');
 const ids=Array.from({length:puzzles.length},(_,i)=>dailyPuzzle(puzzles,utcDay(new Date(now+i*86400000))).id);
 assert.equal(new Set(ids).size,puzzles.length);
 assert.equal(dailyPuzzle(puzzles,'2026-12-30').id,ids[0]);
 assert.notEqual(ids[0],ids[1]);
});
test('wrong or illegal move does not advance, correct move auto-plays the reply',()=>{
 const p=puzzles.find(p=>p.moves.length>=4&&p.theme!=='mateIn1');
 const state=blankSession(),board=puzzlePosition(p);
 const incorrect=board.moves({verbose:true}).find(m=>m.lan!==p.moves[1]&&!m.san.endsWith('#')).lan;
 const bad=attempt(p,state,incorrect);
 assert.equal(bad.result,'wrong');assert.equal(bad.state.mistakes,1);assert.deepEqual(bad.state.line,[]);
 assert.equal(attempt(p,state,'a1a1').result,'illegal');
 const first=attempt(p,bad.state,p.moves[1]);
 assert.deepEqual(first.state.line,[p.moves[1],p.moves[2]]);assert.equal(first.state.status,'playing');
 assert.deepEqual(state,blankSession());
});
test('alternate mate in one wins, even if it is not the corpus move',()=>{
 const p={id:'test1',fen:'7k/8/5KQ1/8/8/8/8/8 b - - 0 1',moves:['h8h7','g6g7'],rating:800,theme:'mateIn1'};
 // Use an actual corpus position with more than one valid mate-in-one.
 const multi=puzzles.find(q=>q.theme==='mateIn1'&&puzzlePosition(q).moves({verbose:true}).filter(m=>m.san.endsWith('#')).length>1);
 if(!multi){
   // Synthetic position after an innocuous black move leaves several queen mates.
   const candidate={...p,fen:'7k/8/5KQ1/8/8/8/p7/8 b - - 0 1',moves:['a2a1n','g6g7']};
   const moves=puzzlePosition(candidate).moves({verbose:true}).filter(m=>m.san.endsWith('#'));
   assert.ok(moves.length>=2);
   assert.equal(attempt(candidate,blankSession(),moves.find(m=>m.lan!==candidate.moves[1]).lan).state.status,'solved');
 }else{
   const alternate=puzzlePosition(multi).moves({verbose:true}).find(m=>m.san.endsWith('#')&&m.lan!==multi.moves[1]);
   assert.equal(attempt(multi,blankSession(),alternate.lan).state.status,'solved');
 }
});
test('reveal is not a solve, and completed puzzles reject further moves',()=>{
 const p=puzzles[0],state=reveal(p,blankSession());
 assert.equal(state.status,'revealed');assert.deepEqual(state.line,p.moves.slice(1));
 assert.equal(attempt(p,state,p.moves[1]).result,'finished');
});
test('filters cover every theme and difficulty, and next prefers unsolved without repeating the daily',()=>{
 for(const theme of ['mateIn1','mateIn2','fork','pin','skewer','discoveredAttack','promotion','endgame'])
 for(const level of ['beginner','intermediate','advanced']){
   const shown=filteredPuzzles(puzzles,theme,level);
   assert.equal(shown.length,4);assert.ok(shown.every(p=>difficulty(p.rating)===level));
 }
 const pool=puzzles.slice(0,4),progress={...blankProgress(),training:[pool[1].id]};
 assert.equal(nextTraining(pool,undefined,progress,pool[0].id).id,pool[2].id);
 assert.notEqual(nextTraining(pool,pool[2].id,progress,pool[0].id).id,pool[2].id);
});
test('progress parses defensively, is de-duplicated, and streak uses UTC consecutive days',()=>{
 assert.deepEqual(parseProgress('broken'),blankProgress());
 const p=parseProgress(JSON.stringify({daily:['2026-12-28','bad','2026-12-29','2026-12-29','2026-02-30'],training:['00008','00008',null]}));
 assert.deepEqual(p,{daily:['2026-12-28','2026-12-29'],training:['00008']});
 assert.equal(currentStreak(p,'2026-12-30'),2);
 assert.equal(currentStreak(p,'2026-12-31'),0);
 const q=recordSolved(p,'2026-12-30','00008');
 assert.equal(currentStreak(q,'2026-12-30'),3);
 assert.deepEqual(recordSolved(q,'2026-12-30','00008'),q);
 assert.deepEqual(recordSolved(q,null,'00008'),q);
});
