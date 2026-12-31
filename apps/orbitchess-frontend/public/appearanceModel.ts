export const BOARD_THEMES=[
 {id:'orbit',label:'Orbit green',description:'The original board',light:'#eadfc2',dark:'#659273',lightInk:'#5b7659',darkInk:'#e8e1cc',border:'#415e4b'},
 {id:'walnut',label:'Walnut',description:'Warm tournament wood tones',light:'#f1dfbf',dark:'#896343',lightInk:'#49321e',darkInk:'#fff4df',border:'#69472e'},
 {id:'ocean',label:'Ocean',description:'Cool blue and ice',light:'#dcecf4',dark:'#416783',lightInk:'#263c52',darkInk:'#f4fbff',border:'#36536a'},
 {id:'lavender',label:'Lavender',description:'Soft lilac and plum',light:'#eadff5',dark:'#73558e',lightInk:'#48365e',darkInk:'#fff4ff',border:'#57436b'},
 {id:'slate',label:'Slate',description:'Neutral, high-contrast grey',light:'#e1e6e9',dark:'#536875',lightInk:'#293641',darkInk:'#f6fbff',border:'#3e4f5b'},
] as const;
export const PIECE_STYLES=[
 {id:'default',label:'Orbit classic',description:'Current OrbitChess pieces',credit:'Existing Chessroulette artwork'},
 {id:'chessnut',label:'Chessnut',description:'Balanced, bold silhouettes',credit:'Alexis Luengas · Apache 2.0'},
 {id:'fantasy',label:'Fantasy',description:'Ornate, illustrated pieces',credit:'Maurizio Monge · MIT'},
 {id:'spatial',label:'Spatial',description:'Sculpted, modern shapes',credit:'Maurizio Monge · MIT'},
] as const;
export const AVATAR_STYLES=[
 {id:'initials',label:'Initials'},
 {id:'orbit',label:'Orbit'},
 {id:'knight',label:'Knight'},
 {id:'rook',label:'Rook'},
 {id:'crown',label:'Crown'},
 {id:'nova',label:'Nova'},
] as const;
export type BoardThemeId=typeof BOARD_THEMES[number]['id'];
export type PieceStyleId=typeof PIECE_STYLES[number]['id'];
export type AvatarStyleId=typeof AVATAR_STYLES[number]['id'];
export type Appearance={board:BoardThemeId;pieces:PieceStyleId;avatar:AvatarStyleId};
export type AppearanceOwner={handle:string;joinedAt:number};
export const DEFAULT_APPEARANCE:Appearance={board:'orbit',pieces:'default',avatar:'initials'};
export const APPEARANCE_PREFIX='orbit-appearance-v1:';
export function validOwner(value:unknown):value is AppearanceOwner{
 if(!value||typeof value!=='object')return false;
 const x=value as AppearanceOwner;return typeof x.handle==='string'&&/^[a-zA-Z0-9_]{3,24}$/.test(x.handle)&&Number.isSafeInteger(x.joinedAt)&&x.joinedAt>=0;
}
export function ownerKey(owner:AppearanceOwner){return APPEARANCE_PREFIX+owner.handle.toLowerCase()+':'+owner.joinedAt;}
export function sameOwner(a:AppearanceOwner|null,b:AppearanceOwner|null){return a===b||!!a&&!!b&&ownerKey(a)===ownerKey(b);}
export function sanitizeAppearance(raw:unknown):Appearance{
 if(!raw||typeof raw!=='object')return {...DEFAULT_APPEARANCE};const x=raw as Partial<Appearance>;
 return {
  board:BOARD_THEMES.some(t=>t.id===x.board)?x.board!:DEFAULT_APPEARANCE.board,
  pieces:PIECE_STYLES.some(t=>t.id===x.pieces)?x.pieces!:DEFAULT_APPEARANCE.pieces,
  avatar:AVATAR_STYLES.some(t=>t.id===x.avatar)?x.avatar!:DEFAULT_APPEARANCE.avatar,
 };
}
export function decodeAppearance(raw:string|null):Appearance{
 if(!raw||raw.length>1024)return {...DEFAULT_APPEARANCE};try{return sanitizeAppearance(JSON.parse(raw));}catch{return {...DEFAULT_APPEARANCE};}
}
export function readScopedAppearance(owner:AppearanceOwner|null,storage:Pick<Storage,'getItem'>):Appearance{
 if(!owner||!validOwner(owner))return {...DEFAULT_APPEARANCE};try{return decodeAppearance(storage.getItem(ownerKey(owner)));}catch{return {...DEFAULT_APPEARANCE};}
}
export function pieceAssetUrl(style:PieceStyleId,color:string,piece:string){
 const selected=PIECE_STYLES.some(s=>s.id===style)?style:'default',file=/^[wb]$/.test(color)&&/^[pnbrqk]$/i.test(piece)?color+piece.toUpperCase()+'.svg':null;
 if(!file)return undefined;
 return selected==='default'?'/pieces/'+file:'/pieces/themes/'+selected+'/'+file;
}
