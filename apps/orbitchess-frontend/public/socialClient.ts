import {request,type PlayerProfile,type Rating,type SavedGame,type MatchIdentity,type TimeFormat,type Color,type Result} from './publicClient';
export type Privacy={profile:boolean;history:boolean;presence:boolean};
export type Relationship='friend'|'sent'|'received'|null;
export type PublicPlayer={title?:string|null;country?:string|null;avatar?:string|null;handle:string;joinedAt:number;self:boolean;online:boolean|null;ratings:Rating[];relationship:Relationship;historyShared:boolean};
export type PublicMatch=MatchIdentity&{id:string;format:TimeFormat;friendly:boolean;startedAt:number;endedAt:number;reason:Result['reason'];winner:Color|null;white:string;black:string;whiteTitle?:string|null;blackTitle?:string|null;plies:number};
export type DirectoryProfile=PublicPlayer&{games:PublicMatch[];nextOffset:number|null};
export type Friend={handle:string;title?:string|null;relationship:Exclude<Relationship,null>;online:boolean|null;profileShared:boolean};
export type Challenge={id:string;handle:string;title?:string|null;incoming:boolean;format:TimeFormat;expiresAt:number};
export type RatingPoint={at:number;rating:number};
export type Dashboard={profile:PlayerProfile;privacy:Privacy;friends:Friend[];challenges:Challenge[];progress:Record<Rating['category'],RatingPoint[]>;recent:SavedGame[];friendlyGame:{id:string;format:TimeFormat}|null};
export const directorySearch=(query:string,offset:number,token:string)=>request<{players:PublicPlayer[];nextOffset:number|null}>('players/search',{query,offset},token);
export const directoryProfile=(handle:string,offset:number,token:string)=>request<DirectoryProfile>('players/profile',{handle,offset},token);
export const playerDashboard=(token:string)=>request<Dashboard>('social/dashboard',{},token);
export const privacySave=(token:string,privacy:Privacy)=>request<Privacy>('social/privacy',privacy,token);
export const friendAction=(token:string,handle:string,action:'request'|'accept'|'remove')=>request<Friend[]>('social/friend',{handle,action},token);
export const challengeAction=(token:string,body:{action:'send';handle:string;format:TimeFormat}|{action:'accept'|'decline'|'cancel';id:string})=>request<{challenges:Challenge[];gameId?:string}>('social/challenge',body,token);

export type LeaderboardEntry=Omit<Rating,'category'>&{rank:number|null;handle:string;self:boolean;title?:string|null;country?:string|null;avatar?:string|null};
export type Leaderboard={category:Rating['category'];entries:LeaderboardEntry[];total:number;rankedCount:number;my:{elo:number;played:number;rank:number|null;publicProfile:boolean}|null;nextOffset:number|null};
export const playerLeaderboard=(category:Rating['category'],offset:number,token:string)=>request<Leaderboard>('players/leaderboard',{category,offset},token);

export type HeadToHead={available:false;players:null;stats:null;games:PublicMatch[];nextOffset:null}|{available:true;players:[string,string];playerTitles?:[string|null,string|null];stats:{played:number;wins:number;losses:number;draws:number};games:PublicMatch[];nextOffset:number|null};
export const playerHeadToHead=(handle:string,against:string|undefined,offset:number,token:string)=>request<HeadToHead>('players/head-to-head',{handle,against,offset},token);
