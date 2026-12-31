import type {MatchIdentity,SavedGame,PlayerProfile} from './publicClient';
export type Self=Pick<PlayerProfile,'handle'|'title'|'country'|'avatar'>;
export function matchPlayers(game:MatchIdentity&Partial<SavedGame>,self?:Self){
 // New payloads have both player identities. Retain support for older lobby builds.
 const side=(color:'w'|'b')=>{
   const white=color==='w',own=game.color===color;
   const handle=(white?game.white:game.black)??(own?self?.handle:game.opponent);
   const title=white?game.whiteTitle:game.blackTitle;
   const country=white?game.whiteCountry:game.blackCountry,avatar=white?game.whiteAvatar:game.blackAvatar;
   return {handle,title:title===undefined?(own?self?.title:game.opponentTitle):title,country:country===undefined&&own?self?.country:country,avatar:avatar===undefined&&own?self?.avatar:avatar,elo:white?game.whiteElo:game.blackElo,own};
 };
 return {white:side('w'),black:side('b')};
}
