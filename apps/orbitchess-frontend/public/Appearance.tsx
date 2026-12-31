import React,{createContext,useContext,useEffect,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {accountProfile,PublicError,publicApi} from './publicClient';
import {ACCOUNT_APPEARANCE_EVENT,ACCOUNT_TOKEN_KEY,forgetAppearanceOwner,readAccountToken,readAppearanceOwner} from './accountAppearanceSession';
import {BOARD_THEMES,DEFAULT_APPEARANCE,ownerKey,pieceAssetUrl,readScopedAppearance,sameOwner,sanitizeAppearance,type Appearance,type AppearanceOwner,AVATAR_STYLES,type AvatarStyleId,type BoardThemeId} from './appearanceModel';
import './board-appearance.css';
import {usePathname} from '../navigation';
import {homeProfile,type HomeProfileState} from './homeProfileModel';

type Snapshot={token:string;owner:AppearanceOwner|null;preferences:Appearance};
function snapshot():Snapshot{
 const token=readAccountToken(),owner=readAppearanceOwner();let preferences={...DEFAULT_APPEARANCE};
 try{if(owner)preferences=readScopedAppearance(owner,localStorage);}catch{/* Default if storage is blocked. */}
 return {token,owner,preferences};
}
const equal=(a:Snapshot,b:Snapshot)=>a.token===b.token&&sameOwner(a.owner,b.owner)&&a.preferences.board===b.preferences.board&&a.preferences.pieces===b.preferences.pieces&&a.preferences.avatar===b.preferences.avatar;
type Context={owner:AppearanceOwner|null;preferences:Appearance;homeIdentity:HomeProfileState;save:(next:Appearance,expected:AppearanceOwner)=>void};
const AppearanceContext=createContext<Context>({owner:null,preferences:DEFAULT_APPEARANCE,homeIdentity:{status:'guest'},save:()=>{throw Error('Sign in to save your appearance.');}});
export function AppearanceProvider({children}:{children:ReactNode}){
 // Initialize synchronously from a verified session binding before any board
 // mounts, so returning to an account does not flash another account's style.
 const [state,setState]=useState(snapshot);
 const home=usePathname()==='/',previousToken=useRef<string|null>(null);
 const [homeRecord,setHomeRecord]=useState<{token:string;identity:HomeProfileState}|null>(null);
 function refresh(){const next=snapshot();setState(previous=>equal(previous,next)?previous:next);}
 useEffect(()=>{
  const changed=(event:StorageEvent)=>{const owner=readAppearanceOwner();if(event.key===null||event.key===ACCOUNT_TOKEN_KEY||owner&&event.key===ownerKey(owner))refresh();};
  window.addEventListener(ACCOUNT_APPEARANCE_EVENT,refresh);window.addEventListener('storage',changed);refresh();
  return()=>{window.removeEventListener(ACCOUNT_APPEARANCE_EVENT,refresh);window.removeEventListener('storage',changed);};
 },[]);
 useEffect(()=>{
  const token=state.token,changedToken=previousToken.current!==token;previousToken.current=token;
  setHomeRecord(null);
  if(!token||!publicApi||(!home&&!changedToken))return;
  let active=true;
  // Use the existing verified-profile request, refreshing once on return to
  // the lobby so the country/rating reflects changes made since the last visit.
  // No request for guests, no polling or profile requests on format changes.
  void accountProfile(token).then(profile=>{
   if(!active||token!==readAccountToken()||!home)return;
   const safe=homeProfile(profile);setHomeRecord({token,identity:safe?{status:'ready',profile:safe}:{status:'unavailable'}});
  }).catch(error=>{
   if(!active||token!==readAccountToken())return;
   if(error instanceof PublicError&&error.status===401)forgetAppearanceOwner(token);
   if(home)setHomeRecord({token,identity:{status:'unavailable'}});
  });
  return()=>{active=false;};
 },[state.token,home]);
 const homeIdentity:HomeProfileState=!state.token?{status:'guest'}:!publicApi?{status:'unavailable'}:homeRecord?.token===state.token?homeRecord.identity:{status:'loading'};
 function save(next:Appearance,expected:AppearanceOwner){
  const owner=readAppearanceOwner();
  if(!owner||!sameOwner(owner,expected)||!state.owner||!sameOwner(owner,state.owner))throw Error('Your account changed. Sign in again before saving.');
  try{localStorage.setItem(ownerKey(owner),JSON.stringify(sanitizeAppearance(next)));}catch{throw Error('Browser storage is unavailable or full. Your previous appearance was not changed.');}
  refresh();
 }
 return <AppearanceContext.Provider value={{owner:state.owner,preferences:state.preferences,homeIdentity,save}}>{children}</AppearanceContext.Provider>;
}
export const useAppearance=()=>useContext(AppearanceContext);
export function appearanceBoardProps(id:BoardThemeId){
 const theme=BOARD_THEMES.find(t=>t.id===id)??BOARD_THEMES[0];
 return {'data-board-theme':theme.id,style:theme.id==='orbit'?undefined:({
  '--appearance-light':theme.light,'--appearance-dark':theme.dark,'--appearance-light-ink':theme.lightInk,
  '--appearance-dark-ink':theme.darkInk,'--appearance-border':theme.border,
  '--appearance-target':'#223347a8','--appearance-capture':'#23364a'
 } as CSSProperties)};
}
export function AppearancePiece({color,type,className}:{color:string;type:string;className?:string}){
 const {preferences}=useAppearance();
 return <img className={className} draggable={false} alt="" src={pieceAssetUrl(preferences.pieces,color,type)}/>;
}
/** Original closed-catalogue artwork reused by optional public profile identity.
 * Browser-local appearance preferences never publish an avatar. */
export function AvatarArtwork({avatar,initials='OC'}:{avatar:AvatarStyleId;initials?:string}){
 if(avatar==='initials')return <span className="appearance-initials">{initials.slice(0,2).toUpperCase()}</span>;
 const colors={orbit:['#214c74','#9ee5f6'],knight:['#46316b','#e8caff'],rook:['#75452b','#ffe0a0'],crown:['#74571e','#ffdf8a'],nova:['#1f5c50','#b9ffda']} as const;
 const [bg,ink]=colors[avatar]??colors.orbit;
 return <svg className="appearance-avatar-svg" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
  <rect x="1" y="1" width="62" height="62" rx="16" fill={bg}/><circle cx="32" cy="32" r="24" fill="#ffffff" opacity=".08"/><circle cx="51" cy="13" r="2.2" fill={ink}/><circle cx="13" cy="47" r="1.7" fill={ink} opacity=".75"/>
  {avatar==='orbit'?<g fill="none" stroke={ink} strokeWidth="3.4" strokeLinecap="round"><circle cx="32" cy="31" r="13" fill={ink} fillOpacity=".22"/><ellipse cx="32" cy="31" rx="24" ry="9" transform="rotate(-28 32 31)"/><path d="M28 21c-5 3-8 7-7 13" stroke="#fff" strokeOpacity=".65"/></g>
   :avatar==='knight'?<g fill={ink} stroke="#251c3f" strokeWidth="1.7" strokeLinejoin="round"><path d="M17 49h31v5H17zM20 47c3-9 8-13 18-16l-8-2-6 5-8-4 6-8 3-10 7 5c10-2 18 7 18 18v12Z"/><circle cx="33" cy="22" r="1.9" fill="#251c3f" stroke="none"/></g>
   :avatar==='rook'?<g fill={ink} stroke="#432c20" strokeWidth="1.5" strokeLinejoin="round"><path d="M15 14h9v9h5v-9h7v9h5v-9h8v17l-7 6 4 13H18l4-13-7-6z"/><path d="M15 51h34v4H15z"/><path d="M23 31h19M23 39h19" fill="none" stroke="#a36f3c" strokeWidth="2.5"/></g>
   :avatar==='crown'?<g fill={ink} stroke="#4e3916" strokeWidth="1.8" strokeLinejoin="round"><path d="m14 20 9 8 9-15 9 15 9-8-5 25H19zM18 48h28v5H18z"/><circle cx="14" cy="19" r="3"/><circle cx="32" cy="12" r="3.5"/><circle cx="50" cy="19" r="3"/><path d="m32 32 4 4-4 5-4-5z" fill="#fff4d0"/></g>
   :<g fill="none" stroke={ink} strokeWidth="2.4" strokeLinejoin="round"><path d="m32 9 5.5 16.5L54 32l-16.5 5.5L32 54l-5.5-16.5L10 32l16.5-6.5Z" fill={ink} fillOpacity=".9"/><path d="M13 13l8 8m30 30-8-8m0-22 8-8M13 51l8-8" strokeLinecap="round"/></g>}
 </svg>;
}
export function PersonalAvatar({handle,kind='account',fallback,allowUnidentified=false,profileAvatar}:{handle?:string;kind?:'account'|'game';fallback?:string;allowUnidentified?:boolean;profileAvatar?:string|null}){
 const {owner,preferences}=useAppearance(),own=!!owner&&(handle?owner.handle.toLowerCase()===handle.toLowerCase():allowUnidentified),avatar=own&&preferences.avatar!=='initials'?preferences.avatar:AVATAR_STYLES.find(s=>s.id===profileAvatar)?.id??'initials';
 const hasArtwork=avatar!=='initials';
 return <span className={(kind==='account'?'account-avatar':'public-avatar')+(hasArtwork?' personal-avatar-art':'')} data-self-avatar={own?avatar:undefined} aria-hidden="true">
  {hasArtwork?<AvatarArtwork avatar={avatar}/>:fallback??(handle?handle.slice(0,2).toUpperCase():'♙')}
 </span>;
}
