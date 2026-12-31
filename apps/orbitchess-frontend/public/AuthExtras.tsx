import React,{useState} from 'react';
import {accountGoogleStart,accountGoogleFinish,accountResetRequest,accountResetPassword,type VerifiedAccount} from './publicClient';

const stateKey='orbit-google-flow-v1';
type GoogleIntent='login'|'register'|'link';
type Flow={state:string;binding:string;intent:GoogleIntent};
function readFlow():Flow|null{
 try{const value=JSON.parse(sessionStorage.getItem(stateKey)||'null');return value&&/^[A-Za-z0-9_-]{43}$/.test(value.state)&&/^[A-Za-z0-9_-]{43}$/.test(value.binding)&&['login','register','link'].includes(value.intent)?value:null;}catch{return null;}
}
export async function completeGoogleCallback(token:string):Promise<VerifiedAccount|null>{
 const query=new URLSearchParams(location.search);
 if(!query.has('code')&&!query.has('error')&&!query.has('state'))return null;
 const flow=readFlow(),state=query.get('state'),code=query.get('code');
 // Remove authorization parameters immediately, including on errors.
 history.replaceState(history.state,'','/account');
 try{sessionStorage.removeItem(stateKey);}catch{}
 if(!flow||state!==flow.state||query.has('error')||!code)throw Error('Google sign-in was cancelled or expired. Try again.');
 return accountGoogleFinish(state,flow.binding,code,flow.intent==='link'?token:undefined);
}
export function GoogleAction({intent,token,handle,publicProfile,identity,disabled,onError}:{intent:GoogleIntent;token?:string;handle?:string;publicProfile?:boolean;identity?:{country:string|null;avatar:string|null};disabled?:boolean;onError:(e:unknown)=>void}){
 const [busy,setBusy]=useState(false),[password,setPassword]=useState('');
 async function start(){
  if(busy)return;
  setBusy(true);
  try{
   const result=await accountGoogleStart(intent,{handle,password:intent==='link'?password:undefined,publicProfile:intent==='register'?publicProfile:undefined,...(intent==='register'?identity:undefined)},token);
   const target=new URL(result.url);
   if(target.origin!=='https://accounts.google.com'||target.pathname!=='/o/oauth2/v2/auth')throw Error('Invalid Google sign-in destination.');
   sessionStorage.setItem(stateKey,JSON.stringify({state:result.state,binding:result.binding,intent}));
   location.assign(target.toString());
  }catch(e){onError(e);setBusy(false);}
  finally{setPassword('');}
 }
 return <div className="account-form">
  {intent==='link'&&<><label htmlFor="google-current-password">Confirm your current password to link Google</label><input id="google-current-password" type="password" autoComplete="current-password" maxLength={256} value={password} onChange={e=>setPassword(e.target.value)}/></>}
  {intent==='register'&&<p className="account-hint">Choose a username above. Google can create a new account with a verified Gmail or Workspace address.</p>}
  <button type="button" className="orbit-cta" onClick={()=>void start()} disabled={disabled||busy||intent==='link'&&!password||intent==='register'&&!/^[A-Za-z0-9_]{3,24}$/.test(handle?.trim()||'')}>{busy?'Opening Google…':intent==='link'?'Link Google account':intent==='register'?'Create account with Google':'Sign in with Google'}</button>
 </div>;
}
export function PasswordRecovery({onBack}:{onBack:()=>void}){
 const [email,setEmail]=useState(''),[code,setCode]=useState(''),[password,setPassword]=useState(''),[confirmation,setConfirmation]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[done,setDone]=useState(false);
 async function send(e:React.FormEvent){
  e.preventDefault();if(busy)return;setBusy(true);setError('');
  try{setMessage((await accountResetRequest(email)).message);}catch(e){setError(e instanceof Error?e.message:'Could not request password reset.');}finally{setBusy(false);}
 }
 async function reset(e:React.FormEvent){
  e.preventDefault();if(busy)return;setError('');
  if(password!==confirmation){setError('The passwords do not match.');return;}
  setBusy(true);
  try{await accountResetPassword(code.trim(),password);setDone(true);setMessage('Password updated. Sign in with your new password. Other sessions have been signed out.');setCode('');setPassword('');setConfirmation('');}catch(e){setError(e instanceof Error?e.message:'Could not reset password.');}finally{setBusy(false);}
 }
 return <section className="account-auth">
  <div><p className="orbit-eyebrow">ACCOUNT RECOVERY</p><h1>Reset your password</h1><p>Use the private email previously verified for your account. A reset code expires after 15 minutes and can be used only once.</p></div>
  {error&&<p className="public-message public-error" role="alert">{error}</p>}
  {message&&<p className="account-success" role="status">{message}</p>}
  {!done&&<><form className="account-form" onSubmit={send}><label htmlFor="reset-email">Verified email</label><input id="reset-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/><button className="orbit-cta" type="submit" disabled={busy}>Send reset code</button></form>
  <form className="account-form" onSubmit={reset}><label htmlFor="reset-code">Reset code from email</label><input id="reset-code" autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} required maxLength={43} value={code} onChange={e=>setCode(e.target.value)}/><label htmlFor="new-password">New password (at least 12 characters)</label><input id="new-password" type="password" autoComplete="new-password" required minLength={12} maxLength={256} value={password} onChange={e=>setPassword(e.target.value)}/><label htmlFor="confirm-new-password">Confirm new password</label><input id="confirm-new-password" type="password" autoComplete="new-password" required minLength={12} maxLength={256} value={confirmation} onChange={e=>setConfirmation(e.target.value)}/><button className="orbit-cta orbit-cta--primary" type="submit" disabled={busy}>Reset password</button></form></>}
  <button type="button" className="account-switch" disabled={busy} onClick={onBack}>Back to sign in</button>
 </section>;
}
