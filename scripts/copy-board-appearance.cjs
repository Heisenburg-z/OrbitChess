'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const source=path.resolve(__dirname,'../assets/board-appearance');
/** Copy only the pinned permissively licensed sets, verify exact source bytes,
 * and ship the license notices. No network or dependency is needed. */
module.exports=function copyBoardAppearance(out){
 const manifest=JSON.parse(fs.readFileSync(path.join(source,'manifest.json'),'utf8'));
 for(const style of ['chessnut','fantasy','spatial']){
  const target=path.join(out,'pieces','themes',style);fs.mkdirSync(target,{recursive:true});
  for(const color of ['w','b'])for(const piece of ['P','N','B','R','Q','K']){
   const file=color+piece+'.svg',raw=fs.readFileSync(path.join(source,style,file));
   if(crypto.createHash('sha256').update(raw).digest('hex')!==manifest.sets[style]?.files[file])throw Error('Appearance asset checksum mismatch: '+style+'/'+file);
   fs.writeFileSync(path.join(target,file),raw);
  }
 }
 const licenses=path.join(out,'licenses','board-appearance');fs.mkdirSync(licenses,{recursive:true});
 for(const file of ['NOTICE.txt','manifest.json'])fs.copyFileSync(path.join(source,file),path.join(licenses,file));
 for(const file of ['chessnut-Apache-2.0.txt','chessnut-COPYRIGHT.txt','monge-MIT.txt'])fs.copyFileSync(path.join(source,'licenses',file),path.join(licenses,file));
};
