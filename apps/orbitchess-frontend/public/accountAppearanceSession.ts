import {validOwner,type AppearanceOwner} from './appearanceModel';
export const ACCOUNT_TOKEN_KEY='orbit-player-account-v1';
const OWNER_KEY='orbit-appearance-owner-v1';
export const ACCOUNT_APPEARANCE_EVENT='orbit-account-appearance-session';
const notify=()=>{if(typeof window!=='undefined')window.dispatchEvent(new window.Event(ACCOUNT_APPEARANCE_EVENT));};
export function readAccountToken(){try{return sessionStorage.getItem(ACCOUNT_TOKEN_KEY)||'';}catch{return '';}}
/** Bind the verified profile identity to exactly the current tab's existing
 * session token. The binding lives in sessionStorage only, never localStorage.
 * It cannot apply another account's preferences when the token changes. */
export function decodeAppearanceOwner(raw:string|null,token:string):AppearanceOwner|null{
 if(!raw||!token||raw.length>2048)return null;
 try{const value=JSON.parse(raw);return value?.token===token&&validOwner(value.owner)?{handle:value.owner.handle,joinedAt:value.owner.joinedAt}:null;}catch{return null;}
}
export function readAppearanceOwner(){try{return decodeAppearanceOwner(sessionStorage.getItem(OWNER_KEY),readAccountToken());}catch{return null;}}
export function rememberAppearanceOwner(token:string,profile:AppearanceOwner&{emailVerified?:boolean}){
 if(!token||token!==readAccountToken()||!validOwner(profile)||profile.emailVerified!==true)return;
 try{const value=JSON.stringify({token,owner:{handle:profile.handle,joinedAt:profile.joinedAt}});if(sessionStorage.getItem(OWNER_KEY)===value)return;sessionStorage.setItem(OWNER_KEY,value);notify();}catch{/* storage can be unavailable */}
}
export function forgetAppearanceOwner(token:string){if(token&&token===readAccountToken())try{sessionStorage.removeItem(OWNER_KEY);notify();}catch{}}
export function saveAccountToken(token:string,profile?:AppearanceOwner&{emailVerified?:boolean}){
 try{
  const old=readAccountToken();if(old!==token||!token)sessionStorage.removeItem(OWNER_KEY);
  if(token)sessionStorage.setItem(ACCOUNT_TOKEN_KEY,token);else sessionStorage.removeItem(ACCOUNT_TOKEN_KEY);
  if(token&&profile&&validOwner(profile)&&profile.emailVerified===true)sessionStorage.setItem(OWNER_KEY,JSON.stringify({token,owner:{handle:profile.handle,joinedAt:profile.joinedAt}}));
 }catch{/* no persistent browser secret */}
 notify();
}
