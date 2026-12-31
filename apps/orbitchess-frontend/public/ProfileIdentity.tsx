import React,{useState,useEffect} from 'react';
import countries from '../../../deploy/public/countries.json';
import {AvatarArtwork} from './Appearance';
import {AVATAR_STYLES} from './appearanceModel';
import {CountryFlag} from './CountryFlag';
import {request} from './publicClient';
import './profile-identity.css';

const names:Record<string,string>=countries;
const options=Object.entries(names).sort((a,b)=>a[1].localeCompare(b[1]));
export type IdentityChoice={country:string|null;avatar:string|null};
export const emptyIdentity:IdentityChoice={country:null,avatar:null};

export function ProfileAvatar({avatar,handle,kind='account',fallback}:{avatar?:string|null;handle?:string;kind?:'account'|'game'|'directory'|'leader';fallback?:string}){
 const preset=AVATAR_STYLES.find(s=>s.id===avatar),art=!!preset&&preset.id!=='initials';
 const css={account:'account-avatar',game:'public-avatar',directory:'social-avatar',leader:'leader-avatar'}[kind];
 return <span className={css+(art?' personal-avatar-art':'')} data-profile-avatar={preset?.id??'unset'} aria-hidden="true">{art?<AvatarArtwork avatar={preset.id}/>:fallback??handle?.slice(0,2).toUpperCase()??'♙'}</span>;
}
export function IdentityPicker({value,onChange,disabled,prefix,handle}:{value:IdentityChoice;onChange:(v:IdentityChoice)=>void;disabled?:boolean;prefix:string;handle:string}){
 return <div className="profile-identity-picker">
 <label htmlFor={prefix+'-country'}>Country or region (optional)</label>
 <div className="country-choice"><CountryFlag country={value.country}/><select disabled={disabled} id={prefix+'-country'} value={value.country??''} onChange={e=>onChange({...value,country:e.target.value||null})}><option value="">No flag</option>{options.map(([code,name])=><option key={code} value={code}>{name} ({code})</option>)}</select></div>
 <fieldset disabled={disabled}><legend>Profile avatar (optional)</legend><div className="identity-avatar-grid">
 {[{id:null,label:'No avatar'},...AVATAR_STYLES].map(a=><label key={a.id??'none'} className={'identity-avatar-option'+(value.avatar===a.id?' selected':'')}>
 <input type="radio" name={prefix+'-avatar'} value={a.id??''} checked={value.avatar===a.id} onChange={()=>onChange({...value,avatar:a.id})}/>
 <span className="appearance-avatar-sample">{a.id?<AvatarArtwork avatar={a.id} initials={handle}/>:<span aria-hidden="true">—</span>}</span><small>{a.label}</small>
 </label>)}
 </div></fieldset>
 <p>These choices are optional. Your country is self-declared; neither choice is shown to other players unless your profile is public and your account is verified. You can change or clear them in Account settings.</p>
 </div>;
}
export function ProfileIdentitySetting({country,avatar,handle,token,onSaved}:{country?:string|null;avatar?:string|null;handle:string;token:string;onSaved:(v:IdentityChoice)=>void}){
 const [draft,setDraft]=useState<IdentityChoice>({country:country??null,avatar:avatar??null}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 useEffect(()=>setDraft({country:country??null,avatar:avatar??null}),[country,avatar]);
 if(avatar===undefined)return null;
 return <section className="account-panel"><h2>Profile identity</h2><form className="country-form" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setNotice('');setError('');try{const saved=await request<IdentityChoice>('social/identity',draft,token);onSaved(saved);setNotice('Profile identity saved.');}catch(e){setError(e instanceof Error?e.message:'Could not save profile identity.');}finally{setBusy(false);}}}>
 <IdentityPicker prefix="profile" value={draft} onChange={setDraft} disabled={busy} handle={handle}/><button className="orbit-cta orbit-cta--primary" type="submit" disabled={busy||draft.country===(country??null)&&draft.avatar===(avatar??null)}>Save profile identity</button>
 </form>{notice&&<p role="status">{notice}</p>}{error&&<p role="alert" className="public-error">{error}</p>}</section>;
}
