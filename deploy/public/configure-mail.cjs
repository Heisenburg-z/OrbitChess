'use strict';
const fs=require('node:fs');
const {validConfig,createMailer,MAIL_FILE}=require('./mail.cjs');
(async()=>{
 const chunks=[];
 for await(const chunk of process.stdin)chunks.push(chunk);
 const [host,user,from,pass]=Buffer.concat(chunks).toString('utf8').split('\0');
 const config=validConfig({host,user,from,pass});
 try{
   // Connect and authenticate only. No email is sent by setup.
   await createMailer(config).verify();
   fs.writeFileSync(MAIL_FILE+'.tmp',JSON.stringify(config),{mode:0o600});
   fs.renameSync(MAIL_FILE+'.tmp',MAIL_FILE);
   console.log('SMTP authentication succeeded and configuration saved privately. Restart only the lobby when no games are active.');
 }catch{
   console.error('SMTP authentication or TLS failed. Verify the actual mailbox, password, sender permission and hostname. No existing mail configuration was changed.');
   process.exitCode=1;
 }
})().catch(()=>{console.error('Unable to save SMTP configuration.');process.exitCode=1;});
