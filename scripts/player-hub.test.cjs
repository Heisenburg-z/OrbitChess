'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const React=require('react'),{renderToStaticMarkup}=require('react-dom/server'),ts=require('typescript');
const source=fs.readFileSync(path.join(__dirname,'../apps/orbitchess-frontend/public/PlayerHub.tsx'),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true},reportDiagnostics:true});
assert.equal(compiled.diagnostics.filter(x=>x.category===ts.DiagnosticCategory.Error).length,0);
let pathname='/dashboard',query='',pushed=[];
const navigation={usePathname:()=>pathname,useSearchParams:()=>new URLSearchParams(query),useRouter:()=>({push:url=>pushed.push(url)})};
const mod={exports:{}};
new Function('require','module','exports',compiled.outputText)(name=>{
  if(name==='../link')return {default:({href,children,...props})=>React.createElement('a',{href,...props},children),__esModule:true};
  if(name==='../navigation')return navigation;
  if(name==='./TitleBadge')return {TitledName:({title,children})=>React.createElement('span',null,title?title+' ':null,children)};
  if(name.endsWith('.css'))return {};
  return require(name);
},mod,mod.exports);
const {PlayerHubHeader,HubTabs,HubPanel,useHubSection}=mod.exports;
const html=(Component,props)=>renderToStaticMarkup(React.createElement(Component,props));
test('every player destination is rendered and exactly one destination is current',()=>{
 pathname='/dashboard';const markup=html(PlayerHubHeader,{});
 for(const route of ['/dashboard','/account','/players','/leaderboard','/bots','/puzzles'])assert.ok(markup.includes('href="'+route+'"'),route);
 assert.equal((markup.match(/aria-current="page"/g)||[]).length,1);
 assert.match(markup,/href="\/dashboard" aria-current="page"/);
 assert.match(markup,/aria-label="Player navigation"/);
 pathname='/players/long_player';assert.match(html(PlayerHubHeader,{}),/href="\/players" aria-current="page"/);
 const signed=html(PlayerHubHeader,{onSignOut:()=>{},busy:true});assert.match(signed,/disabled=""[^>]*>Sign out/);
});
test('section tabs expose all panels and use a single keyboard tab stop',()=>{
 const tabs=[{id:'overview',label:'Overview'},{id:'games',label:'Matches'},{id:'friends',label:'Friends',badge:2},{id:'privacy',label:'Privacy'}];
 const markup=html(HubTabs,{tabs,active:'friends',prefix:'dashboard',label:'Dashboard sections',onSelect:()=>{}});
 assert.equal((markup.match(/role="tab"/g)||[]).length,4);
 assert.equal((markup.match(/aria-selected="true"/g)||[]).length,1);
 assert.equal((markup.match(/tabindex="0"/gi)||[]).length,1);
 for(const t of tabs)assert.ok(markup.includes('aria-controls="dashboard-panel-'+t.id+'"'));
 assert.match(markup,/aria-label="2 pending"/);
 const active=html(HubPanel,{prefix:'dashboard',id:'friends',active:'friends',children:'Active'});
 const hidden=html(HubPanel,{prefix:'dashboard',id:'privacy',active:'friends',children:'Hidden'});
 assert.match(active,/role="tabpanel"/);assert.match(active,/aria-labelledby="dashboard-tab-friends"/);
 assert.doesNotMatch(active,/hidden=""/);assert.match(hidden,/hidden=""/);
});
test('section query survives direct links, invalid values fall back, and navigation preserves other sections',()=>{
 const tabs=[{id:'overview',label:'Overview'},{id:'privacy',label:'Privacy'}];
 query='tab=privacy';pushed=[];
 let state=useHubSection('/dashboard',tabs,'overview');assert.equal(state.active,'privacy');
 state.select('privacy');assert.deepEqual(pushed,[]);
 state.select('overview');assert.deepEqual(pushed,['/dashboard?tab=overview']);
 query='tab=unknown';state=useHubSection('/dashboard',tabs,'overview');assert.equal(state.active,'overview');
});
test('privacy links on profile, empty directory and head-to-head open the Privacy section',()=>{
 const expected={
  'PlayerDirectory.tsx':['Manage privacy settings','Dashboard → Privacy settings'],
  'HeadToHeadPanel.tsx':['Privacy settings'],
 };
 for(const [file,labels] of Object.entries(expected)){
  const src=fs.readFileSync(path.join(__dirname,'../apps/orbitchess-frontend/public',file),'utf8');
  const ast=ts.createSourceFile(file,src,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),found=new Map();
  const walk=node=>{
   if(ts.isJsxElement(node)&&node.openingElement.tagName.getText(ast)==='Link'){
    const label=node.children.filter(ts.isJsxText).map(child=>child.getText(ast)).join('').trim();
    const href=node.openingElement.attributes.properties.find(attr=>ts.isJsxAttribute(attr)&&attr.name.getText(ast)==='href');
    if(href&&href.initializer&&ts.isStringLiteral(href.initializer))found.set(label,href.initializer.text);
   }
   ts.forEachChild(node,walk);
  };
  walk(ast);
  for(const label of labels)assert.equal(found.get(label),'/dashboard?tab=privacy',file+': '+label);
  if(file==='PlayerDirectory.tsx')assert.equal(found.get('Open dashboard'),'/dashboard');
 }
});
