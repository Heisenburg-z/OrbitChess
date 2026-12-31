import type {PlayerProfile,Rating,TimeFormat} from './publicClient';
import {AVATAR_STYLES,validOwner} from './appearanceModel';

export type HomeProfile=Pick<PlayerProfile,'handle'|'joinedAt'|'country'|'ratings'|'avatar'|'title'>;
export type HomeProfileState={status:'guest'|'loading'|'unavailable'}|{status:'ready';profile:HomeProfile};

/** Expose only the verified player fields that the home banner needs; never
 * store this snapshot in browser storage or include account/security details. */
export function homeProfile(value:PlayerProfile):HomeProfile|null{
 if(value.emailVerified!==true||!validOwner(value))return null;
 return {handle:value.handle,joinedAt:value.joinedAt,country:value.country,...(value.title!==undefined?{title:value.title}:{}),...(value.avatar!==undefined?{avatar:AVATAR_STYLES.some(s=>s.id===value.avatar)?value.avatar:null}:{}),ratings:Array.isArray(value.ratings)?value.ratings.filter(r=>r&&typeof r==='object'):[]};
}
export function ratingForFormat(profile:HomeProfile,format:TimeFormat):Rating|null{
 const category=format==='blitz3'?'blitz':format;
 const rating=profile.ratings.find(r=>r.category===category);
 return rating&&Number.isSafeInteger(rating.played)&&rating.played>0&&Number.isSafeInteger(rating.elo)&&rating.elo>=0?rating:null;
}
export function memberSince(joinedAt:number):string|null{
 const date=new Date(joinedAt);
 if(!Number.isFinite(date.getTime())||joinedAt<=0||joinedAt>Date.now())return null;
 return new Intl.DateTimeFormat('en',{month:'short',year:'numeric',timeZone:'UTC'}).format(date);
}
