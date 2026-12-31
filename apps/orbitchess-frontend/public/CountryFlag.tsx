import React,{useEffect,useState} from 'react';
import countries from '../../../deploy/public/countries.json';
import {request} from './publicClient';
import './country-flags.css';

const names:Record<string,string>=countries;
const options=Object.entries(names).sort((a,b)=>a[1].localeCompare(b[1]));
export function CountryFlag({country}:{country?:string|null}){
 const [failed,setFailed]=useState(false);
 useEffect(()=>setFailed(false),[country]);
 if(!country||!Object.prototype.hasOwnProperty.call(names,country))return null;
 const flag=String.fromCodePoint(...Array.from(country,c=>0x1f1e6+c.charCodeAt(0)-65));
 return <span className="country-flag" role="img" aria-label={names[country]+' (self-selected country or region)'} title={names[country]}>{failed?<><span aria-hidden="true">{flag}</span><small aria-hidden="true">{country}</small></>:<img src={'/assets/flags/'+country.toLowerCase()+'.svg'} alt="" aria-hidden="true" width="24" height="18" onError={()=>setFailed(true)}/>}</span>;
}
export function CountrySetting({country,token,onSaved}:{country?:string|null;token:string;onSaved:(country:string|null)=>void}){
 const [selected,setSelected]=useState(country??''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 useEffect(()=>setSelected(country??''),[country]);
 if(country===undefined)return null; // older API does not advertise this field
 return <section className="account-panel"><h2>Country or region</h2><p>Choose a flag to represent you, or leave it unset. This is optional, self-declared and shown to others only when your profile is public.</p>
 <form className="country-form" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setError('');setNotice('');try{const saved=await request<{country:string|null}>('social/country',{country:selected||null},token);onSaved(saved.country);setNotice('Country preference saved.');}catch(e){setError(e instanceof Error?e.message:'Could not save country.');}finally{setBusy(false);}}}>
 <label htmlFor="profile-country">Choose country or region</label><div className="country-choice"><CountryFlag country={selected}/><select id="profile-country" value={selected} disabled={busy} onChange={e=>setSelected(e.target.value)}><option value="">No flag</option>{options.map(([code,name])=><option key={code} value={code}>{name} ({code})</option>)}</select><button className="orbit-cta orbit-cta--primary" type="submit" disabled={busy||selected===(country??'')}>Save country</button></div></form>{notice&&<p role="status">{notice}</p>}{error&&<p className="public-error" role="alert">{error}</p>}</section>;
}
