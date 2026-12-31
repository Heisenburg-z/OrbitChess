'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const countries=require('../deploy/public/countries.json');
test('all 249 whitelisted ISO codes have pinned same-origin SVGs and license',()=>{
 const pkg=require('flag-icons/package.json');assert.equal(pkg.version,'7.9.0');assert.equal(pkg.license,'MIT');
 const upstream=require('flag-icons/country.json').filter(c=>c.iso).map(c=>c.code.toUpperCase()).sort();
 const keys=Object.keys(countries).sort();assert.equal(keys.length,249);assert.deepEqual(keys,upstream);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'country-assets-'));
 try{require('./copy-country-flags.cjs')(dir);const flags=path.join(dir,'assets','flags');
 assert.equal(fs.readdirSync(flags).length,250);for(const code of keys)assert.match(fs.readFileSync(path.join(flags,code.toLowerCase()+'.svg'),'utf8'),/<svg\b/);
 assert.match(fs.readFileSync(path.join(flags,'LICENSE.txt'),'utf8'),/MIT License/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
