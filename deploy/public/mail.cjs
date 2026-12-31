'use strict';
const fs=require('node:fs');
const {randomBytes}=require('node:crypto');
const {createTransport}=require('nodemailer');
const MAIL_FILE='/data/mail.json',KEY_FILE='/data/verification.key';
function validConfig(config){
 const host=config?.host,user=config?.user,pass=config?.pass,from=config?.from;
 if(typeof host!=='string'||!/^[a-z0-9.-]{3,253}$/i.test(host)||typeof user!=='string'||!/^[-a-z0-9._+]+@devorbit\.co\.za$/i.test(user)||typeof pass!=='string'||!pass||pass.length>512||!['thapelo@devorbit.co.za','noreply@devorbit.co.za'].includes(String(from).toLowerCase()))throw Error('Invalid SMTP configuration. Use a permitted DevOrbit mailbox and sender.');
 return {host,user,pass,from:String(from).toLowerCase()};
}
function createMailer(config){
 const c=validConfig(config);
 const transport=createTransport({host:c.host,port:587,secure:false,requireTLS:true,auth:{user:c.user,pass:c.pass},tls:{rejectUnauthorized:true,minVersion:'TLSv1.2'},connectionTimeout:6000,greetingTimeout:6000,socketTimeout:9000,disableFileAccess:true,disableUrlAccess:true});
 return {verify:()=>transport.verify(),send:async(email,code)=>{
   const result=await transport.sendMail({from:{name:'OrbitChess',address:c.from},to:email,subject:'Verify your OrbitChess email',text:'Your OrbitChess verification code is '+code+'.\n\nIt expires in 15 minutes. If you did not request this code, ignore this email. Never share your code.\n\nOrbitChess · https://chess.devorbit.co.za'});
   if(!result.accepted?.length)throw Error('Recipient not accepted.');
 },sendReset:async(email,code)=>{
   const result=await transport.sendMail({from:{name:'OrbitChess',address:c.from},to:email,subject:'Reset your OrbitChess password',text:'Your OrbitChess password reset code is:\n\n'+code+'\n\nOpen https://chess.devorbit.co.za/account and select Forgot password to enter this code and choose a new password. The code expires in 15 minutes and can be used only once. Never share it. If this was not you, ignore this message.'});
   if(!result.accepted?.length)throw Error('Recipient not accepted.');
 },sendTitle:async(email,{id,handle,title})=>{
   const result=await transport.sendMail({from:{name:'OrbitChess',address:c.from},to:email,subject:'OrbitChess title review requested',text:'A verified player applied for a chess title.\n\nUsername: '+handle+'\nTitle: '+title+'\nApplication: '+id+'\n\nSign in with your authorized moderator account at https://chess.devorbit.co.za/account?tab=settings and open the title review queue. No action is taken by email.'});
   if(!result.accepted?.length)throw Error('Recipient not accepted.');
 }};
}
function titleNotification(sender,email){
 // This operator-only destination is never supplied by a public request.
 if(typeof email!=='string'||email.length>254||!/^[A-Za-z0-9._+%-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}$/.test(email))return null;
 return payload=>sender.sendTitle(email,payload);
}
function loadMailer(path=MAIL_FILE){
 try{return createMailer(JSON.parse(fs.readFileSync(path,'utf8')));}
 catch(e){if(e.code!=='ENOENT')console.error('OrbitChess SMTP configuration invalid; verification email disabled.');return null;}
}
function loadVerificationKey(path=KEY_FILE){
 try{const key=fs.readFileSync(path);if(key.length!==32)throw Error('Invalid verification key.');return key;}
 catch(e){if(e.code!=='ENOENT')throw e;const key=randomBytes(32);try{fs.writeFileSync(path,key,{flag:'wx',mode:0o600});return key;}catch(err){if(err.code==='EEXIST')return loadVerificationKey(path);throw err;}}
}
module.exports={titleNotification,MAIL_FILE,validConfig,createMailer,loadMailer,loadVerificationKey};
