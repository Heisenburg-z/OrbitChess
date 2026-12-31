'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{buildSync}=require('esbuild');
const root=path.resolve(__dirname,'..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'orbit-home-profile-')),out=path.join(temp,'model.cjs');
buildSync({entryPoints:[path.join(root,'apps/orbitchess-frontend/public/homeProfileModel.ts')],bundle:true,platform:'node',format:'cjs',outfile:out});
const {homeProfile,ratingForFormat,memberSince}=require(out);fs.rmSync(temp,{recursive:true,force:true});
const rating={category:'blitz',elo:1424,played:6,wins:4,losses:2,draws:0};
const player={handle:'Test_player',joinedAt:Date.UTC(2025,2,5),country:'ZA',emailVerified:true,ratings:[rating,{category:'rapid',elo:1200,played:0}]};
test('lobby profile exposes only verified safe account fields',()=>{
 const result=homeProfile({...player,email:'private@example.invalid',blockedPlayers:['private'],googleLinked:true,token:'secret'});
 assert.deepEqual(result,{handle:player.handle,joinedAt:player.joinedAt,country:'ZA',ratings:player.ratings});
 assert.equal(homeProfile({...player,avatar:'knight'}).avatar,'knight');assert.equal(homeProfile({...player,avatar:'custom-url'}).avatar,null);
 assert.equal(homeProfile({...player,emailVerified:false}),null);assert.equal(homeProfile({...player,handle:'../evil'}),null);
});
test('rated categories use actual played Elo, both blitz controls share one, no invented unrated ratings',()=>{
 const profile=homeProfile(player);
 assert.deepEqual(ratingForFormat(profile,'blitz3'),rating);assert.deepEqual(ratingForFormat(profile,'blitz'),rating);
 assert.equal(ratingForFormat(profile,'rapid'),null);assert.equal(ratingForFormat(profile,'bullet'),null);
 for(const elo of [NaN,Infinity,-1,'1234'])assert.equal(ratingForFormat({...profile,ratings:[{...rating,elo}]},'blitz'),null);
});
test('joining month is real UTC date; invalid or future data is not shown',()=>{
 assert.equal(memberSince(player.joinedAt),'Mar 2025');assert.equal(memberSince(-1),null);assert.equal(memberSince(Infinity),null);assert.equal(memberSince(Date.now()+86400000),null);
});
test('homepage keeps quick play, all existing sections and uses shared provider only',()=>{
 const p=path.join(root,'apps/orbitchess-frontend/public'),home=fs.readFileSync(path.join(p,'HomeLobby.tsx'),'utf8'),banner=fs.readFileSync(path.join(p,'HomeProfileBanner.tsx'),'utf8'),provider=fs.readFileSync(path.join(p,'Appearance.tsx'),'utf8');
 assert.match(home,/<HomeProfileBanner format=\{format\}/);assert.doesNotMatch(home,/YOUR CHESS HUB|Make your .*next move|Play a quick game, build your rating/);
 for(const section of ['Quick play','Ranked chess','Practice bots','Video chess','Bot Arena','Opening Lab','Study Room','DailyPuzzleCard','Private server access'])assert.ok(home.includes(section),section);
 assert.doesNotMatch(banner,/accountProfile\(|fetch\(/);assert.match(provider,/token!==readAccountToken\(\)/);assert.match(banner,/Sign in \/ create account/);assert.match(banner,/dashboard\?tab=appearance/);
});
