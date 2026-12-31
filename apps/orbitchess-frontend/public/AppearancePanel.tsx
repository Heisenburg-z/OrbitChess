import {TitledName} from './TitleBadge';
import React,{useEffect,useState} from 'react';
import {AppearanceOwner,Appearance,AVATAR_STYLES,BOARD_THEMES,DEFAULT_APPEARANCE,PIECE_STYLES,ownerKey,pieceAssetUrl,sameOwner} from './appearanceModel';
import {appearanceBoardProps,AvatarArtwork,useAppearance} from './Appearance';
import './board-appearance.css';

const preview=['rnbqkbnr','pppp.ppp','........','....p...','....P...','........','PPPP.PPP','RNBQKBNR'];
function BoardPreview({draft}:{draft:Appearance}){
 return <div className="appearance-preview" id="appearance-board-preview"><div className="appearance-preview-label"><strong>Board preview</strong><small>Visual only · no game moves</small></div><div className="public-board appearance-preview-board" {...appearanceBoardProps(draft.board)} role="img" aria-label={'Preview of '+BOARD_THEMES.find(t=>t.id===draft.board)?.label+' board with '+PIECE_STYLES.find(t=>t.id===draft.pieces)?.label+' pieces'}>
  {preview.flatMap((rank,row)=>rank.split('').map((piece,col)=>{
   const square='abcdefgh'[col]+(8-row),last=square==='e5'||square==='e7',color=piece===piece.toUpperCase()?'w':'b';
   return <span key={square} className={'public-square '+((row+col)%2?'dark':'light')+(last?' last':'')+(square==='g1'?' selected':'')} aria-hidden="true">{col===0&&<span className="public-coordinate rank">{8-row}</span>}{row===7&&<span className="public-coordinate file">{'abcdefgh'[col]}</span>}{piece!=='.'&&<img className="public-piece" draggable={false} alt="" src={pieceAssetUrl(draft.pieces,color,piece)}/>}</span>;
  }))}
 </div><small className="appearance-preview-hint">Selected and last-move highlights stay clearly visible.</small></div>;
}
export function AppearancePanel({profile}:{profile:AppearanceOwner&{title?:string|null}}){
 const {owner,preferences,save}=useAppearance(),[draft,setDraft]=useState<Appearance>(preferences),[status,setStatus]=useState(''),[error,setError]=useState('');
 const enabled=!!owner&&sameOwner(owner,profile),identity=owner?ownerKey(owner):'';
 useEffect(()=>{setDraft(preferences);},[identity,preferences.board,preferences.pieces,preferences.avatar]);
 useEffect(()=>{setStatus('');setError('');},[identity]);
 const changed=draft.board!==preferences.board||draft.pieces!==preferences.pieces||draft.avatar!==preferences.avatar;
 function choose<K extends keyof Appearance>(key:K,value:Appearance[K]){setDraft(old=>({...old,[key]:value}));setStatus('');setError('');}
 function commit(){setStatus('');setError('');try{save(draft,profile);setStatus('Appearance saved for your account on this browser.');}catch(e){setError(e instanceof Error?e.message:'Appearance could not be saved.');}}
 return <section className="account-panel appearance-panel" aria-labelledby="appearance-title">
 <div className="appearance-heading"><div><p className="orbit-eyebrow">YOUR CHESS, YOUR STYLE</p><h2 id="appearance-title">Appearance studio</h2><p>Choose the board, pieces and personal avatar you enjoy. Preview changes below, then apply them.</p></div><span className="appearance-local-tag">THIS BROWSER</span></div>
 <div className="appearance-workspace"><div className="appearance-options">
 <fieldset><legend>Board theme</legend><div className="appearance-theme-grid">{BOARD_THEMES.map(theme=><label key={theme.id} className="appearance-option">
 <input type="radio" name="board-theme" value={theme.id} checked={draft.board===theme.id} onChange={()=>choose('board',theme.id)}/>
 <span className="appearance-swatch" aria-hidden="true" style={{background:theme.light}}><i style={{background:theme.dark}}/><i style={{background:theme.dark}}/></span><div><strong>{theme.label}</strong><small>{theme.description}</small></div><span className="appearance-option-check" aria-hidden="true">✓</span></label>)}</div></fieldset>
 <fieldset><legend>Piece style</legend><div className="appearance-piece-grid">{PIECE_STYLES.map(piece=><label key={piece.id} className="appearance-option appearance-piece-option">
 <input type="radio" name="piece-style" value={piece.id} checked={draft.pieces===piece.id} onChange={()=>choose('pieces',piece.id)}/>
 <span className="appearance-piece-sample" aria-hidden="true"><img alt="" src={pieceAssetUrl(piece.id,'w','n')}/><img alt="" src={pieceAssetUrl(piece.id,'b','k')}/></span><div><strong>{piece.label}</strong><small>{piece.description}</small><small>{piece.credit}</small></div><span className="appearance-option-check" aria-hidden="true">✓</span></label>)}</div></fieldset>
 <fieldset><legend>Personal avatar</legend><p className="appearance-avatar-disclosure">This browser-only avatar can override your account avatar in your personal view. Initials uses your saved profile avatar when available. To change the avatar shown to others, use Account → Settings.</p><div className="appearance-avatar-grid">{AVATAR_STYLES.map(avatar=><label key={avatar.id} className="appearance-option appearance-avatar-option">
 <input type="radio" name="avatar-style" value={avatar.id} checked={draft.avatar===avatar.id} onChange={()=>choose('avatar',avatar.id)}/><span className="appearance-avatar-sample"><AvatarArtwork avatar={avatar.id} initials={profile.handle}/></span><strong>{avatar.label}</strong><span className="appearance-option-check" aria-hidden="true">✓</span></label>)}</div></fieldset>
 </div><div className="appearance-preview-column"><BoardPreview draft={draft}/><div className="appearance-avatar-preview"><span className="appearance-avatar-sample"><AvatarArtwork avatar={draft.avatar} initials={profile.handle}/></span><div><strong><TitledName title={profile.title}>{profile.handle}</TitledName></strong><small>Personal avatar preview</small></div></div></div></div>
 {!enabled&&<p className="appearance-warning" role="status">Your verified account is not available for saving yet. Sign in again if needed. You can still preview the styles.</p>}
 {error&&<p className="appearance-warning" role="alert">{error}</p>}{status&&<p className="account-success" role="status">{status}</p>}
 <div className="appearance-actions"><a className="orbit-cta appearance-preview-jump" href="#appearance-board-preview">View preview ↑</a><button className="orbit-cta orbit-cta--primary" type="button" onClick={commit} disabled={!enabled||!changed}>Apply appearance</button><button className="orbit-cta" type="button" onClick={()=>{setDraft({...DEFAULT_APPEARANCE});setStatus('');setError('');}}>Reset preview to default</button>{changed&&<small>Unsaved preview</small>}</div>
 <p className="appearance-disclosure">Board and piece choices apply to hosted live play, reviews, practice, puzzles, Study Room, Opening Lab and Bot Arena when signed in. Preferences are saved only in this browser, separately per account. Guests use the original defaults. No external artwork requests or game-rule changes. <a href="/licenses/board-appearance/NOTICE.txt" target="_blank" rel="noreferrer">Artwork credits and licenses</a>.</p>
 </section>;
}
