'use strict';
const fs=require('node:fs');
const {OAuth2Client}=require('google-auth-library');
const file='/data/google.json';
const redirect='https://chess.devorbit.co.za/account';
function validGoogleConfig(config){
 const {clientId,clientSecret}=config||{};
 if(typeof clientId!=='string'||!/^[-a-zA-Z0-9]+\.apps\.googleusercontent\.com$/.test(clientId)||clientId.length>256||typeof clientSecret!=='string'||!/^[-_a-zA-Z0-9]{16,256}$/.test(clientSecret))throw Error('Invalid Google OAuth client configuration.');
 return {clientId,clientSecret};
}
function createGoogleProvider(config){
 const {clientId,clientSecret}=validGoogleConfig(config);
 const client=new OAuth2Client({clientId,clientSecret,redirectUri:redirect});
 return {
  authorise({state,nonce,challenge}){
   return client.generateAuthUrl({scope:['openid','email'],access_type:'online',prompt:'select_account',state,nonce,code_challenge:challenge,code_challenge_method:'S256'});
  },
  async exchange(code,verifier,nonce){
   // The official verifier checks Google signature, issuer, audience and expiry.
   // Verify nonce and verified-email status independently in the account store.
   const {tokens}=await client.getToken({code,codeVerifier:verifier,redirect_uri:redirect});
   if(!tokens.id_token)throw Error('Missing ID token.');
   const ticket=await client.verifyIdToken({idToken:tokens.id_token,audience:clientId});
   const claims=ticket.getPayload();
   if(!claims||claims.nonce!==nonce||claims.email_verified!==true||typeof claims.sub!=='string')throw Error('Invalid Google identity.');
   return {subject:claims.sub,email:claims.email,emailVerified:claims.email_verified,hostedDomain:claims.hd};
  }
 };
}
function loadGoogle(path=file){
 try{return createGoogleProvider(JSON.parse(fs.readFileSync(path,'utf8')));}
 catch(e){if(e.code!=='ENOENT')console.error('OrbitChess Google configuration invalid; Google sign-in disabled.');return null;}
}
module.exports={validGoogleConfig,createGoogleProvider,loadGoogle,file,redirect};
