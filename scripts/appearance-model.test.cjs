'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{buildSync}=require('esbuild'),{JSDOM}=require('jsdom');
const root=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'orbit-appearance-test-')),bundle=path.join(dir,'appearance.cjs');
try{buildSync({stdin:{contents:"export * from './apps/orbitchess-frontend/public/appearanceModel';export * from './apps/orbitchess-frontend/public/accountAppearanceSession';",resolveDir:root,loader:'ts'},bundle:true,platform:'node',format:'cjs',outfile:bundle});}catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e;}
const {BOARD_THEMES,PIECE_STYLES,AVATAR_STYLES,DEFAULT_APPEARANCE,APPEARANCE_PREFIX,ownerKey,sameOwner,sanitizeAppearance,decodeAppearance,readScopedAppearance,pieceAssetUrl,decodeAppearanceOwner,rememberAppearanceOwner,readAppearanceOwner,readAccountToken,saveAccountToken,ACCOUNT_TOKEN_KEY,ACCOUNT_APPEARANCE_EVENT}=require(bundle);
fs.rmSync(dir,{recursive:true,force:true});
const a={handle:'Player_A',joinedAt:1000,emailVerified:true},b={handle:'Player_B',joinedAt:2000,emailVerified:true};
const chosen={board:'ocean',pieces:'fantasy',avatar:'nova'};
test('appearance uses closed ids and unchanged default; malformed or path-injection values fall back',()=>{
 assert.deepEqual(DEFAULT_APPEARANCE,{board:'orbit',pieces:'default',avatar:'initials'});assert.equal(BOARD_THEMES.length,5);assert.equal(PIECE_STYLES.length,4);assert.equal(AVATAR_STYLES.length,6);
 assert.deepEqual(decodeAppearance(JSON.stringify(chosen)),chosen);assert.deepEqual(sanitizeAppearance({board:'url(evil)',pieces:'../evil',avatar:'<svg>'}),DEFAULT_APPEARANCE);assert.deepEqual(decodeAppearance('{bad'),DEFAULT_APPEARANCE);
 assert.equal(pieceAssetUrl('default','w','n'),'/pieces/wN.svg');assert.equal(pieceAssetUrl('fantasy','b','k'),'/pieces/themes/fantasy/bK.svg');
 assert.equal(pieceAssetUrl('../evil','w','q'),'/pieces/wQ.svg');assert.equal(pieceAssetUrl('fantasy','../../','k'),undefined);
});
test('local preference keys are separate per account, same casefolded identity and creation time, guest defaults',()=>{
 const prefs=new Map([[ownerKey(a),JSON.stringify(chosen)],[ownerKey(b),JSON.stringify({board:'walnut',pieces:'spatial',avatar:'crown'})]]);
 const storage={getItem:key=>prefs.get(key)??null};
 assert.equal(ownerKey(a),APPEARANCE_PREFIX+'player_a:1000');assert.ok(sameOwner(a,{handle:'PLAYER_A',joinedAt:1000}));assert.notEqual(ownerKey(a),ownerKey({...a,joinedAt:1001}));
 assert.deepEqual(readScopedAppearance(a,storage),chosen);assert.equal(readScopedAppearance(b,storage).board,'walnut');
 assert.deepEqual(readScopedAppearance(null,{getItem(){assert.fail('Guest preferences must not be read');}}),DEFAULT_APPEARANCE);
 assert.deepEqual(readScopedAppearance(a,{getItem(){throw Error('blocked');}}),DEFAULT_APPEARANCE);
});
test('verified identity binding matches exact current tab session token and ignores malformed cache',()=>{
 const raw=JSON.stringify({token:'test-A',owner:a});
 assert.deepEqual(decodeAppearanceOwner(raw,'test-A'),{handle:a.handle,joinedAt:a.joinedAt});
 assert.equal(decodeAppearanceOwner(raw,'test-B'),null);assert.equal(decodeAppearanceOwner(raw,''),null);assert.equal(decodeAppearanceOwner('bad','test-A'),null);
 assert.equal(decodeAppearanceOwner(JSON.stringify({token:'test-A',owner:{handle:'../../../',joinedAt:100}}),'test-A'),null);
});
test('sign-in, account switch, late old profile result, verified reload and logout cannot apply another owner',()=>{
 const dom=new JSDOM('',{url:'https://example.invalid/'}),saved={window:global.window,sessionStorage:global.sessionStorage};
 global.window=dom.window;global.sessionStorage=dom.window.sessionStorage;
 try{let changes=0;dom.window.addEventListener(ACCOUNT_APPEARANCE_EVENT,()=>changes++);
  saveAccountToken('test-A',a);assert.equal(readAccountToken(),'test-A');assert.equal(readAppearanceOwner().handle,a.handle);
  saveAccountToken('test-B');assert.equal(readAppearanceOwner(),null);rememberAppearanceOwner('test-A',a);assert.equal(readAppearanceOwner(),null);
  rememberAppearanceOwner('test-B',{...b,emailVerified:false});assert.equal(readAppearanceOwner(),null);
  rememberAppearanceOwner('test-B',b);assert.equal(readAppearanceOwner().handle,b.handle);
  dom.window.sessionStorage.setItem(ACCOUNT_TOKEN_KEY,'token-other');assert.equal(readAppearanceOwner(),null);
  saveAccountToken('');assert.equal(readAccountToken(),'');assert.equal(readAppearanceOwner(),null);assert.ok(changes>=4);
 }finally{dom.window.close();global.window=saved.window;global.sessionStorage=saved.sessionStorage;}
});
test('all 36 licensed asset bytes match pinned checksums, allowed paths and exact static distribution notices',()=>{
 const source=path.join(root,'assets/board-appearance'),manifest=JSON.parse(fs.readFileSync(path.join(source,'manifest.json'),'utf8')),out=fs.mkdtempSync(path.join(os.tmpdir(),'appearance-copy-'));
 try{assert.deepEqual(Object.keys(manifest.sets),['chessnut','fantasy','spatial']);assert.equal(manifest.sets.chessnut.license,'Apache-2.0');assert.equal(manifest.sets.fantasy.license,'MIT');assert.equal(manifest.sets.spatial.license,'MIT');
  require('./copy-board-appearance.cjs')(out);
  for(const [style,entry] of Object.entries(manifest.sets)){
   assert.equal(Object.keys(entry.files).length,12);assert.match(entry.vendoredSource,/0ae6317dfcbfb24cf66c759088482dcf055d08bc/);
   for(const [file,sha] of Object.entries(entry.files)){
    const raw=fs.readFileSync(path.join(source,style,file));assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),sha);
    assert.deepEqual(fs.readFileSync(path.join(out,'pieces/themes',style,file)),raw);assert.doesNotMatch(raw.toString(),/<(?:script|foreignObject)|<!DOCTYPE|\bon[a-z]+\s*=|@import|(?:xlink:)?href="(?!#)/i);
   }
  }
  for(const file of ['NOTICE.txt','manifest.json','chessnut-Apache-2.0.txt','chessnut-COPYRIGHT.txt','monge-MIT.txt'])assert.ok(fs.existsSync(path.join(out,'licenses/board-appearance',file)));
 }finally{fs.rmSync(out,{recursive:true,force:true});}
});
test('every hosted board renderer uses shared appearance, root provider, and local avatar is self-only while public identity uses the closed catalogue',()=>{
 for(const name of ['PublicGame','BotGame','OpeningBoard','PuzzleBoard']){
  const source=fs.readFileSync(path.join(root,'apps/orbitchess-frontend/public',name+'.tsx'),'utf8');assert.match(source,/appearanceBoardProps\(preferences.board\)/,name);assert.match(source,/<AppearancePiece/,name);assert.doesNotMatch(source,/src=\{'\/pieces\//,name);
 }
 const arena=fs.readFileSync(path.join(root,'apps/orbitchess-frontend/public/ArenaSpectator.tsx'),'utf8');assert.match(arena,/<OpeningBoard/);
 const main=fs.readFileSync(path.join(root,'apps/orbitchess-frontend/main.tsx'),'utf8');assert.match(main,/<AppearanceProvider><App \/><\/AppearanceProvider>/);
 const dashboard=fs.readFileSync(path.join(root,'apps/orbitchess-frontend/public/PlayerDashboardExtras.tsx'),'utf8');assert.match(dashboard,/id:'appearance'/);assert.match(dashboard,/<AppearancePanel profile=\{data.profile\}/);
 const game=fs.readFileSync(path.join(root,'apps/orbitchess-frontend/public/PublicGame.tsx'),'utf8');assert.match(game,/<ProfileAvatar kind="game" avatar=/);assert.match(game,/<PersonalAvatar kind="game"/);
 const directory=fs.readFileSync(path.join(root,'apps/orbitchess-frontend/public/PlayerDirectory.tsx'),'utf8');assert.doesNotMatch(directory,/PersonalAvatar|AvatarArtwork/);assert.match(directory,/<ProfileAvatar/);
 const server=fs.readFileSync(path.join(root,"deploy/public/accounts.cjs"),"utf8");assert.ok(server.includes("["+AVATAR_STYLES.map(s=>"'"+s.id+"'").join(",")+"]"));
});
