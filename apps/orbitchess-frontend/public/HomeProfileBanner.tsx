import React from 'react';
import Link from '../link';
import {PersonalAvatar,useAppearance} from './Appearance';
import {TitledName} from './TitleBadge';
import {CountryFlag} from './CountryFlag';
import {timeFormats,type TimeFormat} from './publicClient';
import {ratingForFormat,memberSince} from './homeProfileModel';
import './home-profile-banner.css';

export function HomeProfileBanner({format}:{format:TimeFormat}){
 const {homeIdentity}=useAppearance();
 if(homeIdentity.status!=='ready'){
  const loading=homeIdentity.status==='loading',unavailable=homeIdentity.status==='unavailable';
  return <section className="home-profile-banner home-profile-guest" aria-labelledby="home-profile-title" aria-busy={loading}>
   <div className="home-profile-emblem" aria-hidden="true">♘</div>
   <div className="home-profile-identity"><span className="lobby-kicker">PLAYER ACCOUNT</span>
    <h1 id="home-profile-title">{loading?'Checking your account…':unavailable?'Your player profile':'Play as a guest'}</h1>
    <p>{loading?'Quick play is ready below.':unavailable?'Your profile could not be loaded. Sign in to view your account.':'Create a free account to earn ratings, save games and personalize your board.'}</p>
   </div>
   {!loading&&<Link className="home-profile-button primary" href="/account">Sign in / create account <span aria-hidden="true">→</span></Link>}
  </section>;
 }
 const profile=homeIdentity.profile,rating=ratingForFormat(profile,format),since=memberSince(profile.joinedAt);
 return <section className="home-profile-banner" aria-labelledby="home-profile-title">
   <div className="home-profile-person"><PersonalAvatar handle={profile.handle} profileAvatar={profile.avatar}/><div className="home-profile-identity">
    <span className="lobby-kicker">YOUR PLAYER PROFILE</span>
    <h1 id="home-profile-title"><CountryFlag country={profile.country}/><span><TitledName title={profile.title}>{profile.handle}</TitledName></span></h1>
    <p>{since?'Member since '+since:'Verified player account'}</p>
   </div></div>
   <div className="home-profile-rating" aria-live="polite">
    <span>{timeFormats[format].label} rating</span>
    <strong>{rating?rating.elo:'Unrated'}</strong>
    <small>{rating?rating.played+' rated '+(rating.played===1?'game':'games'):'Play a ranked match'}</small>
   </div>
   <nav className="home-profile-actions" aria-label="Your profile shortcuts">
    <Link className="home-profile-button primary" href="/dashboard">My dashboard <span aria-hidden="true">→</span></Link>
    <Link className="home-profile-button" href="/dashboard?tab=appearance">Appearance <span aria-hidden="true">✦</span></Link>
   </nav>
 </section>;
}
