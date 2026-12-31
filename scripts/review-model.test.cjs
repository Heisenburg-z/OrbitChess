const test=require('node:test'),assert=require('node:assert/strict');
const {Chess}=require('chess.js');
const {parseInfo,expectedWhite,formatEval,terminalEvaluation,toSan,classifyMove,buildReview,estimateGame,initialExplorationPly}=require('../apps/orbitchess-frontend/public/reviewModel.ts');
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

test('estimated accuracy separates both sides and does not imply an official rating',()=>{
 const e={0:cp(0),1:cp(-400),2:cp(0),3:cp(0)};
 const result=estimateGame(3,e);
 assert.equal(result.w.total,2);assert.equal(result.b.total,1);
 assert.ok(result.w.accuracy<100);assert.ok(result.b.accuracy<100);
 assert.equal(result.w.performance,null);
 assert.equal(estimateGame(0,{}).w.accuracy,null);
 const perfect=Object.fromEntries(Array.from({length:11},(_,i)=>[i,cp(0)]));
 const full=estimateGame(10,perfect);
 assert.equal(full.w.accuracy,100);assert.equal(full.b.accuracy,100);
 assert.equal(full.w.performance,2800);assert.equal(full.b.performance,2800);
});
test('estimated accuracy only includes adjacent positions and hides performance until full coverage',()=>{
 const evaluations=Object.fromEntries(Array.from({length:25},(_,i)=>[i,cp(i%2?-100:0)]));
 delete evaluations[8];
 const partial=estimateGame(24,evaluations);
 assert.equal(partial.w.analyzed,11);assert.equal(partial.b.analyzed,11);
 assert.equal(partial.w.performance,null);assert.equal(partial.b.performance,null);
 evaluations[8]=cp(0);
 const full=estimateGame(24,evaluations);
 assert.equal(full.w.analyzed,12);assert.equal(full.b.analyzed,12);
 assert.ok(full.w.performance>=400&&full.w.performance<=2800);
 assert.ok(full.w.accuracy<100&&full.b.accuracy<100);
 const onlyWhite=estimateGame(1,{0:cp(0),1:cp(500)});
 assert.equal(onlyWhite.w.accuracy,100);assert.equal(onlyWhite.b.accuracy,null);
});
test('mate swings stay within the bounded accuracy scale and are mover-relative',()=>{
 const result=estimateGame(2,{0:cp(0),1:{kind:'mate',score:-1,depth:16},2:{kind:'mate',score:-1,depth:0}});
 assert.ok(result.w.accuracy<30);assert.equal(result.b.accuracy,100);
});

test('completed game opens at an explorable position, preserving original moves',()=>{
 const mate=['f3','e5','g4','Qh4#'];assert.equal(initialExplorationPly(mate),3);assert.deepEqual(mate,['f3','e5','g4','Qh4#']);
 assert.equal(initialExplorationPly(['e4','e5']),2);assert.equal(initialExplorationPly([]),0);
});

test('practice characters retain all five existing Stockfish presets and unique visual identities',()=>{
 const {PRACTICE_BOTS}=require('../apps/orbitchess-frontend/public/practiceBots.ts');
 assert.deepEqual(PRACTICE_BOTS.map(b=>[b.label,b.skill,b.ms]),[['Beginner',0,250],['Easy',5,350],['Intermediate',10,500],['Advanced',15,750],['Expert',20,1200]]);
 assert.equal(new Set(PRACTICE_BOTS.map(b=>b.id)).size,5);
 assert.equal(new Set(PRACTICE_BOTS.map(b=>b.color)).size,5);
 assert.ok(PRACTICE_BOTS.every(b=>b.name&&b.description&&b.greeting));
});
test('review arrows are grade-colored, position-legal and never supplied to unfinished games',()=>{
 const {gradeVisual,reviewMarks,suggestedMark}=require('../apps/orbitchess-frontend/public/reviewPresentation.ts');
 assert.deepEqual(Object.values(gradeVisual).map(g=>g.symbol),['!!','★','✓','·','?!','?','??']);
 assert.equal(new Set(Object.values(gradeVisual).map(g=>g.color)).size,7);
 const c=new Chess();c.move('e4');const last={from:'e2',to:'e4'},evalNow=cp(0,'e7e5','e5');
 assert.deepEqual(reviewMarks(false,false,last,'Brilliant candidate',c,evalNow),[]);
 assert.deepEqual(reviewMarks(true,false,last,'Blunder',c,evalNow),[{...last,kind:'played',grade:'Blunder'},{from:'e7',to:'e5',kind:'suggested'}]);
 assert.deepEqual(reviewMarks(true,true,last,'Blunder',c,evalNow),[{from:'e7',to:'e5',kind:'suggested'}]);
 assert.equal(suggestedMark(c,cp(0,'e2e4','e4')),null);
 assert.equal(suggestedMark(c,cp(0,'invalid','bad')),null);
 const terminal=new Chess();['f3','e5','g4','Qh4#'].forEach(m=>terminal.move(m));
 assert.equal(suggestedMark(terminal,evalNow),null);
 const promote=new Chess('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
 assert.equal(suggestedMark(promote,cp(0,'a7a8','a8')),null);
 assert.deepEqual(suggestedMark(promote,cp(0,'a7a8n','a8=N')),{from:'a7',to:'a8',kind:'suggested'});
});

test('book played-arrow is retrospective, independent of engine grade, and yields to vivid grade arrows',()=>{
 const {reviewMarks}=require('../apps/orbitchess-frontend/public/reviewPresentation.ts'),board=new Chess();board.move('e4');const last={from:'e2',to:'e4'},evaluation={kind:'cp',score:0,depth:16,bestUci:'e7e5'};
 assert.deepEqual(reviewMarks(false,false,last,undefined,board,evaluation,true),[]);
 assert.deepEqual(reviewMarks(true,false,last,undefined,board,evaluation,true),[{...last,kind:'book'},{from:'e7',to:'e5',kind:'suggested'}]);
 assert.deepEqual(reviewMarks(true,false,last,'Blunder',board,evaluation,true),[{...last,kind:'played',grade:'Blunder'},{from:'e7',to:'e5',kind:'suggested'}]);
 assert.deepEqual(reviewMarks(true,true,last,undefined,board,undefined,true),[{...last,kind:'book'}]);
});

const {previewMove,moveConfirmed,canSendBuffered,livePollDelay,keyboardBoardClick,isRecaptureTarget}=require('../apps/orbitchess-frontend/public/boardInputModel.ts');
function inputGame(moves=[],extra={}){
 const chess=new Chess();moves.forEach(m=>chess.move(m));
 return {id:'test-game',fen:chess.fen(),moves,turn:chess.turn(),color:'w',revision:moves.length,clock:{w:60000,b:60000,running:true,incrementMs:0},format:'bullet',premove:null,result:null,...extra};
}
test('optimistic preview moves only a legal owned piece and never changes server state',()=>{
 const before=inputGame(),original=before.fen,p=previewMove(before,{from:'e2',to:'e4'});
 assert.ok(p);assert.equal(p.san,'e4');assert.equal(p.ply,1);assert.equal(new Chess(p.fen).get('e4').type,'p');assert.equal(before.fen,original);assert.deepEqual(before.moves,[]);
 assert.equal(previewMove(before,{from:'e2',to:'e5'}),null);assert.equal(previewMove(inputGame(['e4']),{from:'g1',to:'f3'}),null);
 assert.equal(previewMove(inputGame([],{clock:{running:false}}),{from:'e2',to:'e4'}),null);
 assert.equal(moveConfirmed(p,inputGame(['e4','e5'])),true);assert.equal(moveConfirmed(p,inputGame(['d4'])),false);assert.equal(moveConfirmed(p,inputGame(['e4'],{id:'different-game'})),false);
});
test('buffered premove only applies at the observed opponent ply or its one-move race',()=>{
 const intent={gameId:'test-game',ply:1,revision:1,from:'g1',to:'f3'};
 assert.equal(canSendBuffered(intent,inputGame(['e4'])),true);
 assert.equal(canSendBuffered(intent,inputGame(['e4','e5'])),true);
 for(const g of [inputGame(),inputGame(['e4','e5','Nf3']),inputGame(['e4'],{id:'other'}),inputGame(['e4'],{result:{winner:'w'}}),inputGame(['e4'],{premove:undefined}),inputGame(['e4'],{clock:{running:false}})])assert.equal(canSendBuffered(intent,g),false);
});
test('bullet polling stays within the existing budget and rechecks promptly after a command',()=>{
 assert.equal(livePollDelay(inputGame(['e4']),false),650);assert.equal(livePollDelay(inputGame(),false),950);assert.equal(livePollDelay(inputGame(),true),250);
 assert.ok(60000/livePollDelay(inputGame(['e4']),false)<150);
});

test('touch click with detail zero is not a second move; keyboard and assistive activation remain',()=>{
 const physical={x:100,y:200,at:1000};
 assert.equal(keyboardBoardClick({detail:0,pointerType:'touch',clientX:100,clientY:200},physical,1020),false);
 assert.equal(keyboardBoardClick({detail:0,clientX:101,clientY:201},physical,1020),false);
 assert.equal(keyboardBoardClick({detail:1,clientX:100,clientY:200},physical,1020),false);
 assert.equal(keyboardBoardClick({detail:0,clientX:0,clientY:0},physical,1020),true);
 assert.equal(keyboardBoardClick({detail:0,clientX:100,clientY:200},physical,1800),true);
});

test('recapture premove can select own occupied destination before opponent captures it',()=>{
 const black=new Chess();['e4','d5'].forEach(m=>black.move(m));
 assert.equal(isRecaptureTarget(black,'d8','d5'),true);
 assert.equal(isRecaptureTarget(black,'d8','g8'),false); // friendly blockers
 assert.equal(isRecaptureTarget(black,'g8','f6'),false); // empty target uses ordinary premove
 assert.equal(isRecaptureTarget(black,'d8','d8'),false);
 black.move('exd5');assert.equal(black.move({from:'d8',to:'d5'}).san,'Qxd5');
 const white=new Chess();['d4','d5','c4','e6','Nc3','Nf6','cxd5'].forEach(m=>white.move(m));
 assert.equal(isRecaptureTarget(white,'c3','d5'),true);
 assert.equal(isRecaptureTarget(white,'c3','e2'),true);
 assert.equal(isRecaptureTarget(white,'c3','d4'),false);
 white.move('exd5');assert.equal(white.move({from:'c3',to:'d5'}).san,'Nxd5');
});
test('recapture intent supports white/black pawn captures but not pawn pushes, kings or blocked slider paths',()=>{
 const w=new Chess('4k3/8/8/8/3B4/2P1P3/8/4K3 b - - 0 1');
 assert.equal(isRecaptureTarget(w,'c3','d4'),true);
 const b=new Chess('4k3/8/2p5/3n4/8/8/8/4K3 w - - 0 1');
 assert.equal(isRecaptureTarget(b,'c6','d5'),true);
 const push=new Chess('4k3/8/8/8/2N5/2P5/8/4K3 b - - 0 1');
 assert.equal(isRecaptureTarget(push,'c3','c4'),false);
 const king=new Chess('4k3/8/8/8/8/8/3Q4/4K3 b - - 0 1');
 assert.equal(isRecaptureTarget(king,'d2','e1'),false);
 const blocked=new Chess('4k3/8/8/8/R1P1N3/8/8/4K3 b - - 0 1');
 assert.equal(isRecaptureTarget(blocked,'a4','e4'),false);
 const possible=new Chess('4k3/8/8/8/R1r1N3/8/8/4K3 b - - 0 1');
 assert.equal(isRecaptureTarget(possible,'a4','e4'),true);
});

const {gameResult,savedRating}=require('../apps/orbitchess-frontend/public/gameResultModel.ts');
const {cueForSan,nextChessCues}=require('../apps/orbitchess-frontend/public/chessSoundModel.ts');
test('result presentation distinguishes victory, defeat, draw and aborted games',()=>{
 const base=inputGame(['e4','e5'],{result:{winner:'w',reason:'timeout'}});
 assert.deepEqual(gameResult(base),{tone:'win',heading:'Victory!',reason:'Time expired',score:'1 – 0'});
 assert.equal(gameResult({...base,color:'b'}).tone,'loss');
 assert.equal(gameResult({...base,result:{winner:null,reason:'agreement'}}).tone,'draw');
 assert.equal(gameResult({...base,result:{winner:null,reason:'not-ready'}}).tone,'neutral');
 assert.equal(gameResult({...base,result:{winner:null,reason:'disconnected'}}).tone,'neutral');
});
test('rating chip uses persisted game-specific changes and rejects missing or inconsistent data',()=>{
 const record={id:'test-game',status:'rated',ratingBefore:1200,ratingAfter:1216,ratingChange:16};
 assert.deepEqual(savedRating('test-game',record),{before:1200,after:1216,change:16});
 assert.deepEqual(savedRating('test-game',{...record,ratingAfter:1184,ratingChange:-16}),{before:1200,after:1184,change:-16});
 assert.deepEqual(savedRating('test-game',{...record,ratingAfter:1200,ratingChange:0}),{before:1200,after:1200,change:0});
 for(const invalid of [null,{...record,id:'other'},{...record,status:'unrated'},{...record,ratingBefore:null},{...record,ratingChange:1}])assert.equal(savedRating('test-game',invalid),null);
});
test('move sounds distinguish captures, check and mate and never replay old moves on polls or reconnects',()=>{
 assert.deepEqual(['e4','exd5','Qxf7+','Qh4#'].map(cueForSan),['move','capture','check','checkmate']);
 let s=nextChessCues(null,'one',['e4'],true);assert.deepEqual(s.cues,[]);
 s=nextChessCues(s.cursor,'one',['e4','d5','exd5'],true);assert.deepEqual(s.cues,['move','capture']);
 s=nextChessCues(s.cursor,'one',['e4','d5','exd5'],true);assert.deepEqual(s.cues,[]);
 s=nextChessCues(s.cursor,'two',['e4','e5'],true);assert.deepEqual(s.cues,[]);
 s=nextChessCues(s.cursor,'two',['e4','e5','Nc3','Nc6','Nf3','Nf6'],true);assert.deepEqual(s.cues,['move','move']);
 assert.deepEqual(nextChessCues(s.cursor,'two',['e4','e5','Nc3','Nc6','Nf3','Nf6','Qe2'],false).cues,[]);
});
