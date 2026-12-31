// A static, browser-only Vercel build. The legacy Next.js server and API
// routes are deliberately excluded; local Docker builds are unchanged.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const esbuild = require('esbuild');
const root = path.resolve(__dirname,'..');
process.chdir(root);
const app = path.join(root,'apps/orbitchess-frontend');
const src = path.join(root,'apps/chessroulette-web');
const out = path.join(root,'dist/orbitchess-frontend');
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});
const aliases = {
 'next/navigation':'navigation.tsx',
 'next/link':'link.tsx',
 'next/image':'next-image.tsx',
 'next/dynamic':'dynamic.tsx',
 'nextjs-current-url':'navigation.tsx',
 '@sentry/nextjs':'no-external-services.ts',
 'next-auth/react':'no-external-services.ts',
};
const definitions = Object.fromEntries(Object.entries({
 NEXT_PUBLIC_ENV:'local-dev', NEXT_PUBLIC_CAMERA_ON:'false',
 NEXT_PUBLIC_LOCAL_VIDEO:'true', NEXT_PUBLIC_DEBUG_MODE:'false',
 ORBITCHESS_LOCAL_MATCHMAKING:'true', NEXT_PUBLIC_ORBITCHESS_TEST_HOSTED: process.env.ORBITCHESS_HOSTED_BUILD_TEST==='1' && process.env.VERCEL!=='1'?'true':'false'
}).map(([k,v])=>['process.env.'+k,JSON.stringify(v)]));
definitions['process.env.NODE_ENV']='"production"';
definitions['process.env']='{}';
definitions.global='globalThis';
async function main(){
  const result = await esbuild.build({entryPoints:[path.join(app,'main.tsx')],bundle:true,platform:'browser',jsx:'automatic',target:['es2020'],outdir:out,entryNames:'app',minify:true,metafile:true,tsconfig:path.join(src,'tsconfig.json'),define:definitions,loader:{'.svg':'dataurl','.jpg':'dataurl','.png':'dataurl','.css':'css'},plugins:[{name:'hosted-browser-adapters',setup(build){build.onResolve({filter:/^(next\/|nextjs-current-url$|@sentry\/nextjs$|next-auth\/react$)/},args=>aliases[args.path]?{path:path.join(app,aliases[args.path])}:null);
    // The locked ts-results 3.3.0 uses a TypeScript UMD wrapper that hides literal
    // require calls from esbuild. Unwrap only these four known CommonJS modules.
    build.onLoad({filter:/node_modules[\/]ts-results[\/](index|result|option|utils)\.js$/},args=>{
      const raw=fs.readFileSync(args.path,'utf8'), start='})(function (require, exports) {';
      const at=raw.indexOf(start), end=raw.lastIndexOf('});');
      if(at<0||end<=at) throw Error('Unexpected ts-results module format');
      return {contents:raw.slice(at+start.length,end),loader:'js',resolveDir:path.dirname(args.path)};
    });}}]});
  // Fail closed if a server route, Prisma, or an inherited auth server ends up bundled.
  if(Object.keys(result.metafile.inputs).some(p=>/\/app\/api\/|\/services\/Auth\/auth\.ts|node_modules\/@prisma\//.test(p))) throw new Error('Server-only module in frontend bundle');
  const css = spawnSync(process.execPath,[require.resolve('tailwindcss/lib/cli.js'),'-c',path.join(src,'tailwind.config.js'),'-i',path.join(src,'styles.css'),'-o',path.join(out,'styles.css'),'--minify'],{stdio:'inherit'});
  if(css.status!==0) throw Error('Tailwind failed');
  fs.appendFileSync(path.join(out,'styles.css'),fs.readFileSync(path.join(app,'hosted.css')));
  if (!fs.existsSync(path.join(out,'app.css'))) fs.writeFileSync(path.join(out,'app.css'),'');
  fs.copyFileSync(path.join(src,'public/orbitchess-icon.svg'),path.join(out,'orbitchess-icon.svg'));
  const pieces=path.join(out,'pieces');fs.mkdirSync(pieces);
  for(const color of ['w','b'])for(const piece of ['P','N','B','R','Q','K']){const name=color+piece+'.svg';fs.copyFileSync(path.join(src,'components/Chessboard/assets/pieces',name),path.join(pieces,name));}
  require('./copy-board-appearance.cjs')(out);
  fs.copyFileSync(path.join(root,'LICENSE'),path.join(out,'LICENSE.txt'));
  fs.writeFileSync(path.join(out,'index.html'),'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="description" content="OrbitChess, the open-source DevOrbit Build chess community."><title>OrbitChess | Make your next move</title><link rel="icon" href="/orbitchess-icon.svg"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script defer src="/app.js"></script></body></html>');
  fs.writeFileSync(path.join(out,'opening-data.json'),JSON.stringify(require('./build-opening-data.cjs').buildOpeningData()));
  // The PGN parser is a same-origin, on-demand worker rather than a lobby dependency.
  await esbuild.build({entryPoints:[path.join(app,'public/studyImport.worker.ts')],bundle:true,platform:'browser',target:['es2020'],outfile:path.join(out,'study-import.worker.js'),minify:true});
  const licenses=path.join(out,'licenses');fs.mkdirSync(licenses,{recursive:true});
  fs.copyFileSync(path.join(root,'node_modules/@mliebelt/pgn-parser/LICENSE'),path.join(licenses,'pgn-parser.txt'));
  fs.copyFileSync(path.join(root,'node_modules/@mliebelt/pgn-types/LICENSE'),path.join(licenses,'pgn-types.txt'));
  require('./copy-country-flags.cjs')(out);
  require('./copy-postgame-engine.cjs')(out);
  console.log('OrbitChess static frontend ready: dist/orbitchess-frontend');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
