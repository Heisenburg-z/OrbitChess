'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{buildSync}=require('esbuild');
const {TITLES}=require('../deploy/public/verified-titles.cjs');
const root=path.join(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'orbit-title-badge-')),bundle=path.join(dir,'badge.cjs');
try{
 buildSync({entryPoints:[path.join(root,'apps/orbitchess-frontend/public/TitleBadge.tsx')],bundle:true,platform:'node',format:'cjs',outfile:bundle,jsx:'automatic',loader:{'.css':'empty'}});
 const {TITLE_NAMES,isChessTitle,TitleBadge,TitledName}=require(bundle);
 test('verified badge accepts exactly the server allowlist with accessible white/red badge styles',()=>{
  assert.deepEqual(Object.keys(TITLE_NAMES),TITLES);
  for(const title of TITLES){assert.equal(isChessTitle(title),true);const rendered=TitleBadge({title});assert.match(rendered.props['aria-label'],/^Verified /);assert.equal(rendered.props.children,title);assert.equal(rendered.props.className,'verified-title-badge');}
  for(const title of ['<svg>','XYZ','__proto__','constructor','gm',null,undefined,{},''])assert.equal(TitleBadge({title}),null);
  const styles=fs.readFileSync(path.join(root,'apps/orbitchess-frontend/public/verified-titles.css'),'utf8');assert.match(styles,/background:#dc2626;color:#fff/);
 });
 test('identity surfaces use only approved title payloads, and review stays in authenticated account settings',()=>{
  for(const file of ['AccountPage','PlayerDashboardExtras','PlayerDirectory','LeaderboardPage','PublicGame','HomeProfileBanner','PlayerLinks','PlayerHub','HeadToHeadPanel','AppearancePanel','MatchChat']){
   const src=fs.readFileSync(path.join(root,'apps/orbitchess-frontend/public',file+'.tsx'),'utf8');assert.match(src,/<(?:TitledName|PlayerHandle|PlayerName) [^>]*title=|<TitledName title=/,file==="MatchChat"?"chat":file);
  }
  const panel=fs.readFileSync(path.join(root,'apps/orbitchess-frontend/public/TitlePanel.tsx'),'utf8');
  assert.doesNotMatch(panel,/dangerouslySetInnerHTML/);assert.match(panel,/own\?\.canReview/);assert.match(panel,/social\/title-decision/);
 });
 const historyBundle=path.join(dir,'match-history.cjs');
 buildSync({entryPoints:[path.join(root,'apps/orbitchess-frontend/public/matchHistoryModel.ts')],bundle:true,platform:'node',format:'cjs',outfile:historyBundle});
 const {matchPlayers}=require(historyBundle);
 test('both identities follow actual White/Black orientation and old API responses retain own label',()=>{
  const self={handle:'my_handle',title:'GM',country:'ZA',avatar:'orbit'};
  const legacy=matchPlayers({color:'b',opponent:'rival',opponentTitle:'IM'},self);
  assert.equal(legacy.white.handle,'rival');assert.equal(legacy.white.title,'IM');assert.equal(legacy.black.handle,'my_handle');assert.equal(legacy.black.title,'GM');assert.equal(legacy.black.own,true);
  const current=matchPlayers({color:'w',white:'my_handle',black:'rival',whiteTitle:'GM',blackTitle:null,opponentTitle:'IM',whiteElo:1200,blackElo:null},self);
  assert.equal(current.white.elo,1200);assert.equal(current.black.title,null);assert.equal(current.black.elo,null);
  const mark=TitledName({title:'WGM',children:'long_player'});assert.equal(mark.props.className,'titled-name');
  assert.equal(mark.props.children[0].props.title,'WGM');assert.equal(mark.props.children[1].props.children,'long_player');
 });
 const panelBundle=path.join(dir,'title-panel.cjs');
 buildSync({entryPoints:[path.join(root,'apps/orbitchess-frontend/public/TitlePanel.tsx')],bundle:true,platform:'node',format:'cjs',outfile:panelBundle,jsx:'automatic',loader:{'.css':'empty'}});
 const {safeReference}=require(panelBundle);
 test('moderator link only permits exact official MUIR, FIDE or legacy MSA profiles',()=>{
  for(const ref of ['https://ratings.uschess.org/player/12345678','https://msa.uschess.org/MbrDtlMain.php?12345678','https://ratings.fide.com/profile/12345678'])assert.equal(safeReference(ref),true);
  for(const ref of ['http://ratings.uschess.org/player/12345678','https://ratings.uschess.org.evil.test/player/12345678','https://ratings.uschess.org@evil.test/player/12345678','https://ratings.uschess.org/player/12345678?redirect=x','https://ratings.uschess.org/player/12345678/stats','https://ratings.uschess.org/player/12345678#x','https://msa.uschess.org/MbrDtlMain.php?12345678&redirect=x'])assert.equal(safeReference(ref),false);
 });
}finally{fs.rmSync(dir,{recursive:true,force:true});}
