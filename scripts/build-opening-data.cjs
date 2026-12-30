'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {Chess}=require('chess.js');
const SOURCE='468fab651fdf9d85683f1536b60a90c069b45c32';
const root=path.resolve(__dirname,'../data/openings');
/** Build the static browser asset deterministically from the vendored CC0 TSVs.
 * Never fetch data or depend on a third-party API at deployment time. */
function buildOpeningData(){
 const lines=[],ids=new Set();
 for(const file of ['a','b','c','d','e']){
  const [header,...rows]=fs.readFileSync(path.join(root,file+'.tsv'),'utf8').trimEnd().split(/\r?\n/);
  if(header!=='eco\tname\tpgn')throw Error('Invalid opening TSV header: '+file);
  for(const row of rows){
   const [eco,name,pgn,...extra]=row.split('\t');
   if(extra.length||!new RegExp('^'+file.toUpperCase()+'[0-9]{2}$').test(eco)||!name||!pgn)throw Error('Invalid opening row '+row);
   const chess=new Chess();chess.loadPgn(pgn);
   const moves=chess.history(),fen=chess.fen().split(' ').slice(0,4).join(' ');
   const id=eco+'-'+crypto.createHash('sha256').update(name+'\0'+moves.join(' ')).digest('hex').slice(0,12);
   if(!moves.length||ids.has(id))throw Error('Missing or duplicate opening line '+id);
   ids.add(id);lines.push({id,eco,name,moves,fen});
  }
 }
 return {source:SOURCE,lines};
}
if(require.main===module){
 const output=process.argv[2];if(!output)throw Error('Pass output JSON path.');
 fs.writeFileSync(output,JSON.stringify(buildOpeningData()));
}
module.exports={buildOpeningData,SOURCE};
