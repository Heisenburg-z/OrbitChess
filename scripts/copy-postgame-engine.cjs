'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..','deploy','analysis');
const pkg=path.join(root,'node_modules','stockfish');
const digest=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
module.exports=function copyEngine(out){
  const version=JSON.parse(fs.readFileSync(path.join(pkg,'package.json'),'utf8')).version;
  if(version!=='19.0.2')throw new Error('Unexpected Stockfish version; update corresponding source and license together.');
  const engine=path.join(out,'engine');fs.mkdirSync(engine,{recursive:true});
  for(const name of ['stockfish-19-lite-single.js','stockfish-19-lite-single.wasm'])fs.copyFileSync(path.join(pkg,'bin',name),path.join(engine,name));
  fs.copyFileSync(path.join(pkg,'Copying.txt'),path.join(engine,'Copying.txt'));
  fs.copyFileSync(path.join(root,'SOURCE.txt'),path.join(engine,'SOURCE.txt'));
  const files={
    'stockfish-19.0.2-source.tar.gz':{hash:'5ac4c607e2e16db3e1a09f1b68c08c5f1f8e9bf0e5ab5a02824bd6d8d947a419',url:'https://codeload.github.com/nmrugg/stockfish.js/tar.gz/6ab3d63f7fe06d609b113f1caff2eac039542843'},
    'nn-61e7af4bb97d.nnue':{hash:'61e7af4bb97d51eeeb25d322916f86513b5cd3a827ce189c98c6e31946f99e5b',url:'https://tests.stockfishchess.org/api/nn/nn-61e7af4bb97d.nnue'},
  };
  for(const [name,{hash,url}] of Object.entries(files)){
    const source=path.join(root,'source',name),dest=path.join(engine,name);
    if(fs.existsSync(source)&&digest(source)===hash)fs.copyFileSync(source,dest);
    else{
      const result=spawnSync('curl',['-fsSL','--retry','2','--max-time','45','--max-filesize','10000000',url,'-o',dest],{stdio:'inherit'});
      if(result.status!==0)throw new Error('Could not supply corresponding Stockfish source: '+name);
    }
    if(digest(dest)!==hash)throw new Error('Stockfish source integrity mismatch: '+name);
  }
};
