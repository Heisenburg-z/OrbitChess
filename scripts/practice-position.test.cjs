const test=require('node:test'),assert=require('node:assert/strict');
const {preparePractice,readPractice,clearPractice}=require('../apps/orbitchess-frontend/public/practicePosition.ts');
const {replay}=require('../apps/orbitchess-frontend/public/reviewModel.ts');
test('practice position copies game history, works for either side, and never changes original',()=>{
 const original=['e4','e5','Nf3'];
 assert.equal(preparePractice(original,'/review?id=demo&public=1'),true);
 const start=readPractice();
 assert.equal(replay(start.moves,start.moves.length).turn(),'b');
 start.moves.push('Nc6');original.push('d6');
 assert.deepEqual(readPractice().moves,['e4','e5','Nf3']);
 assert.equal(readPractice().back,'/review?id=demo&public=1');
 clearPractice();assert.equal(readPractice(),null);
});
test('a finished checkmate cannot be selected for practice',()=>{
 clearPractice();
 assert.equal(preparePractice(['f3','e5','g4','Qh4#'],'/'),false);
 assert.equal(readPractice(),null);
});
