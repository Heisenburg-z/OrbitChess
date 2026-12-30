'use strict';
const fs=require('node:fs');
const {file,validGoogleConfig}=require('./google-auth.cjs');
(async()=>{
 const chunks=[];
 for await(const c of process.stdin)chunks.push(c);
 const [clientId,clientSecret]=Buffer.concat(chunks).toString('utf8').split('\0');
 const cfg=validGoogleConfig({clientId,clientSecret});
 fs.writeFileSync(file+'.tmp',JSON.stringify(cfg),{mode:0o600});
 fs.renameSync(file+'.tmp',file);
 console.log('Google OAuth settings saved privately. Restart the lobby when no games are active.');
})().catch(()=>{console.error('Unable to save Google OAuth configuration. Check the Web application credentials.');process.exitCode=1;});
