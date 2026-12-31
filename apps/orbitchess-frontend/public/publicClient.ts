import {rememberAppearanceOwner} from './accountAppearanceSession';
export type Color='w'|'b';
export type Square=string;
export const timeFormats={bullet:{label:'Bullet',time:'1 + 0'},blitz3:{label:'Blitz',time:'3 + 0'},blitz:{label:'Blitz',time:'3 + 2'},rapid:{label:'Rapid',time:'10 + 0'},classical:{label:'Classical',time:'30 + 0'}} as const;
export type TimeFormat=keyof typeof timeFormats;
export const formatName=(format?:TimeFormat|'untimed')=>format&&format!=='untimed'?timeFormats[format].label+' '+timeFormats[format].time:'Untimed';
export const parseFormat=(value:string|null):TimeFormat=>value&&Object.prototype.hasOwnProperty.call(timeFormats,value)?value as TimeFormat:'rapid';
export type Result={reason:'server-restart'|'checkmate'|'draw'|'resigned'|'disconnected'|'time-limit'|'move-limit'|'timeout'|'agreement'|'not-ready';winner:Color|null};
export type Clock={w:number;b:number;incrementMs:number;running:boolean};
export type Premove={from:Square;to:Square;promotion?:'q'|'r'|'b'|'n'};
export type ChatMessage={id:string;by:Color;text:string};
export type MatchChat={version:number;messages:ChatMessage[];muted:boolean;blocked:boolean;reported:boolean;canSend:boolean;suspended?:boolean;unavailable?:boolean};
export type Game={video?:import("./VideoChess").VideoMeta;id:string;color:Color;fen:string;turn:Color;revision:number;moves:string[];lastMove:{from:Square;to:Square}|null;result:Result|null;format?:TimeFormat|'untimed';ready?:boolean;clock?:Clock|null;drawOffer?:{by:Color;revision:number}|null;premove?:Premove|null;ranked?:boolean;friendly?:boolean;whiteName?:string;blackName?:string;whiteCountry?:string|null;blackCountry?:string|null;whiteAvatar?:string|null;blackAvatar?:string|null;whiteTitle?:string|null;blackTitle?:string|null;whiteElo?:number|null;blackElo?:number|null;saved?:boolean;chat?:MatchChat};
export type State={state:'idle'}|{state:'waiting';format?:TimeFormat|'untimed'}|{state:'game';game:Game};
const prod='https://chess.devorbit.co.za';
const origin=typeof location==='undefined'?'':location.origin;
export const publicApi=origin===prod?'https://chess-api.devorbit.co.za':
  process.env.NEXT_PUBLIC_ORBITCHESS_TEST_HOSTED==='true'&&origin==='http://127.0.0.1:4300'?'http://127.0.0.1:4290':'';
const tokenKey='orbit-public-session-v1';
export function readToken(){try{return sessionStorage.getItem(tokenKey)||'';}catch{return '';}}
export function saveToken(token:string){try{if(token)sessionStorage.setItem(tokenKey,token);else sessionStorage.removeItem(tokenKey);}catch{/* In-memory session still works. */}}
export class PublicError extends Error { constructor(message:string,readonly status:number){super(message);} }
export async function request<T>(path:string,body?:object,token?:string):Promise<T>{
  if(!publicApi)throw new PublicError('Online play is available from chess.devorbit.co.za.',0);
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),path.startsWith('account/')?25000:9000);
  try{
    const response=await fetch(publicApi+'/v1/'+path,{
      method:body===undefined?'GET':'POST',
      ...(body===undefined?{}:{body:JSON.stringify(body),headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})}}),
      signal:controller.signal,cache:'no-store',credentials:'omit',redirect:'error',
    });
    const result=await response.json();
    if(!response.ok)throw new PublicError(typeof result.error==='string'?result.error:'The game server could not complete this request.',response.status);
    return result as T;
  }catch(e){
    if(e instanceof PublicError)throw e;
    throw new PublicError('Online game server is not reachable. Check your internet and retry.',0);
  }finally{clearTimeout(timer);}
}
export async function checkPublicHealth(format:TimeFormat='rapid'){if(!publicApi)return false;try{const result=await request<{publicPlay:boolean;version:number;formats?:string[]}>('health');return result.publicPlay===true&&result.version===1&&result.formats?.includes(format)===true;}catch{return false;}}
export const newSession=()=>request<{token:string}>('session',{});
export const command=(action:'status'|'join'|'cancel'|'resign'|'move'|'ready'|'draw'|'premove'|'chat',token:string,body:object={})=>request<State>(action,body,token);

export {readAccountToken,saveAccountToken} from './accountAppearanceSession';
export type Rating={category:'bullet'|'blitz'|'rapid'|'classical';elo:number;played:number;wins:number;losses:number;draws:number};
export type PlayerProfile={title?:string|null;country?:string|null;avatar?:string|null;handle:string;joinedAt:number;emailVerified:boolean;ratings:Rating[];blockedPlayers?:string[];chatSuspended?:boolean;googleLinked?:boolean};
export type MatchIdentity={white?:string;black?:string;whiteTitle?:string|null;blackTitle?:string|null;whiteCountry?:string|null;blackCountry?:string|null;whiteAvatar?:string|null;blackAvatar?:string|null;whiteElo?:number|null;blackElo?:number|null};
export type SavedGame=MatchIdentity&{friendly?:boolean;id:string;format:TimeFormat;status:'rated'|'unrated'|'aborted';startedAt:number;endedAt:number;opponent:string;opponentTitle?:string|null;color:Color;winner:Color|null;reason:Result['reason'];plies:number;ratingBefore:number|null;ratingAfter:number|null;ratingChange:number|null};
export type SavedGameDetail=SavedGame&{moves:string[];fen:string;white:string;black:string;whiteCountry?:string|null;blackCountry?:string|null;whiteAvatar?:string|null;blackAvatar?:string|null;whiteTitle?:string|null;blackTitle?:string|null;whiteElo?:number|null;blackElo?:number|null};
export type PendingVerification={verificationRequired:true;pendingToken:string;email:string|null;delivery:'sent'|'failed'|'not-sent'};
export type VerifiedAccount={token:string;profile:PlayerProfile};
export type LoginResult=PendingVerification|VerifiedAccount;
export function readPendingVerification():PendingVerification|null{try{const p=JSON.parse(sessionStorage.getItem('orbit-account-verification')||'null');return p?.verificationRequired===true&&/^[A-Za-z0-9_-]{43}$/.test(p.pendingToken)?p:null;}catch{return null;}}
export function savePendingVerification(p:PendingVerification|null){try{if(p)sessionStorage.setItem('orbit-account-verification',JSON.stringify(p));else sessionStorage.removeItem('orbit-account-verification');}catch{}}
export const accountRegister=(handle:string,password:string,email:string,publicProfile?:boolean,identity?:{country:string|null;avatar:string|null})=>request<PendingVerification>('account/register',{handle,password,email,publicProfile,...identity});
export const accountLogin=(handle:string,password:string)=>request<LoginResult>('account/login',{handle,password});
export const accountVerify=(token:string,code:string)=>request<VerifiedAccount>('account/verify',{code},token);
export const accountResend=(token:string,email?:string)=>request<{delivery:'sent';email:string}>('account/resend',email?{email}:{},token);
export const accountProfile=async(token:string)=>{const profile=await request<PlayerProfile>('account/profile',{},token);rememberAppearanceOwner(token,profile);return profile;};
export const accountHistory=(token:string,offset=0)=>request<{games:SavedGame[];nextOffset:number|null}>('account/history',{offset},token);
export const accountGame=(token:string,id:string)=>request<SavedGameDetail>('account/game',{id},token);
export const accountUnblock=(token:string,handle:string)=>request<{blockedPlayers:string[]}>('account/unblock',{handle},token);
export const accountLogout=(token:string)=>request<{signedOut:boolean}>('account/logout',{},token);
export async function accountCapability(){try{const h=await request<{accounts?:boolean;emailVerification?:boolean;mailConfigured?:boolean;passwordRecovery?:boolean;googleSignIn?:boolean;signupPublicProfiles?:boolean;profilePersonalization?:boolean}>('health');return {available:h.accounts===true&&h.emailVerification===true,mailConfigured:h.mailConfigured===true,passwordRecovery:h.passwordRecovery===true,googleSignIn:h.googleSignIn===true,signupPublicProfiles:h.signupPublicProfiles===true,profilePersonalization:h.profilePersonalization===true};}catch{return {available:false,mailConfigured:false,passwordRecovery:false,googleSignIn:false,signupPublicProfiles:false,profilePersonalization:false};}}

export const accountResetRequest=(email:string)=>request<{message:string}>('account/reset-request',{email});
export const accountResetPassword=(code:string,password:string)=>request<{reset:boolean}>('account/reset-password',{code,password});
export const accountGoogleStart=(intent:'login'|'register'|'link',body:{handle?:string;password?:string;publicProfile?:boolean;country?:string|null;avatar?:string|null},token?:string)=>request<{url:string;state:string;binding:string}>('account/google-start',{intent,...body},token);
export const accountGoogleFinish=(state:string,binding:string,code:string,token?:string)=>request<VerifiedAccount>('account/google-finish',{state,binding,code},token);
