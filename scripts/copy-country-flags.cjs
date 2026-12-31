'use strict';
const fs=require('node:fs'),path=require('node:path');
const countries=require('../deploy/public/countries.json');
module.exports=function copyCountryFlags(out){
 const source=path.dirname(require.resolve('flag-icons/package.json'));
 const dest=path.join(out,'assets','flags');fs.mkdirSync(dest,{recursive:true});
 for(const code of Object.keys(countries)){
  const file=code.toLowerCase()+'.svg';
  fs.copyFileSync(path.join(source,'flags','4x3',file),path.join(dest,file));
 }
 fs.copyFileSync(path.join(source,'LICENSE'),path.join(dest,'LICENSE.txt'));
};
