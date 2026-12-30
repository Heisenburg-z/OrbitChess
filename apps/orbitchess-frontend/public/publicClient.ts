export type Color='w'|'b';
export type Square=string;
export const timeFormats={bullet:{label:'Bullet',time:'1 + 0'},blitz3:{label:'Blitz',time:'3 + 0'},blitz:{label:'Blitz',time:'3 + 2'},rapid:{label:'Rapid',time:'10 + 0'},classical:{label:'Classical',time:'30 + 0'}} as const;
export type TimeFormat=keyof typeof timeFormats;
export const formatName=(format?:TimeFormat|'untimed')=>format&&format!=='untimed'?timeFormats[format].label+' '+timeFormats[format].time:'Untimed';
export const parseFormat=(value:string|null):TimeFormat=>value&&Object.prototype.hasOwnProperty.call(timeFormats,value)?value as TimeFormat:'rapid';
export type Result={reason:'checkmate'|'draw'|'resigned'|'disconnected'|'time-limit'|'move-limit'|'timeout'|'agreement'|'not-ready';winner:Color|null};
export type Clock={w:number;b:number;incrementMs:number;running:boolean};
export type Premove={from:Square;to:Square;promotion?:'q'|'r'|'b'|'n'};
export type Game={id:string;color:Color;fen:string;turn:Color;revision:number;moves:string[];lastMove:{from:Square;to:Square}|null;result:Result|null;format?:TimeFormat|'untimed';ready?:boolean;clock?:Clock|null;drawOffer?:{by:Color;revision:number}|null;premove?:Premove|null};
export type State={state:'idle'}|{state:'waiting';format?:TimeFormat|'untimed'}|{state:'game';game:Game};
const prod='https://chess.devorbit.co.za';
const origin=typeof location==='undefined'?'':location.origin;
export const publicApi=origin===prod?'https://chess-api.devorbit.co.za':
  process.env.NEXT_PUBLIC_ORBITCHESS_TEST_HOSTED==='true'&&origin==='http://127.0.0.1:4300'?'http://127.0.0.1:4290':'';
const tokenKey='orbit-public-session-v1';
export function readToken(){try{return sessionStorage.getItem(tokenKey)||'';}catch{return '';}}
export function saveToken(token:string){try{if(token)sessionStorage.setItem(tokenKey,token);else sessionStorage.removeItem(tokenKey);}catch{/* In-memory session still works. */}}
export class PublicError extends Error { constructor(message:string,readonly status:number){super(message);} }
async function request<T>(path:string,body?:object,token?:string):Promise<T>{
  if(!publicApi)throw new PublicError('Online play is available from chess.devorbit.co.za.',0);
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),9000);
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
export const command=(action:'status'|'join'|'cancel'|'resign'|'move'|'ready'|'draw'|'premove',token:string,body:object={})=>request<State>(action,body,token);
