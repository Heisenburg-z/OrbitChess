'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{buildSync}=require('esbuild');
const {TITLES}=require('../deploy/public/verified-titles.cjs');
const root=path.join(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'orbit-title-badge-')),bundle=path.join(dir,'badge.cjs');
try{
 buildSync({entryPoints:[path.join(root,'apps/orbitchess-frontend/public/TitleBadge.tsx')],bundle:true,platform:'node',format:'cjs',outfile:bundle,jsx:'automatic',loader:{'.css':'empty'}});
 const {TITLE_NAMES,isChessTitle,TitleBadge}=require(bundle);
 test('verified badge accepts exactly the server allowlist with accessible white/red badge styles',()=>{
  assert.deepEqual(Object.keys(TITLE_NAMES),TITLES);
  for(const title of TITLES){assert.equal(isChessTitle(title),true);const rendered=TitleBadge({title});assert.match(rendered.props['aria-label'],/^Verified /);assert.equal(rendered.props.children,title);assert.equal(rendered.props.className,'verified-title-badge');}
  for(const title of ['<svg>','XYZ','__proto__','constructor','gm',null,undefined,{},''])assert.equal(TitleBadge({title}),null);
  const styles=fs.readFileSync(path.join(root,'apps/orbitchess-frontend/public/verified-titles.css'),'utf8');assert.match(styles,/background:#a61d29;color:#fff/);
 });
 test('identity surfaces use only approved title payloads, and review stays in authenticated account settings',()=>{
  for(const file of ['AccountPage','PlayerDashboardExtras','PlayerDirectory','LeaderboardPage','PublicGame','HomeProfileBanner','PlayerLinks']){
   const src=fs.readFileSync(path.join(root,'apps/orbitchess-frontend/public',file+'.tsx'),'utf8');assert.match(src,/<TitleBadge/,file);
  }
  const panel=fs.readFileSync(path.join(root,'apps/orbitchess-frontend/public/TitlePanel.tsx'),'utf8');
  assert.doesNotMatch(panel,/dangerouslySetInnerHTML/);assert.match(panel,/own\?\.canReview/);assert.match(panel,/social\/title-decision/);
 });
}finally{fs.rmSync(dir,{recursive:true,force:true});}
