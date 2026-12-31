import React,{useRef} from 'react';
import Link from '../link';
import {usePathname,useRouter,useSearchParams} from '../navigation';
import './player-hub.css';
import {TitledName} from './TitleBadge';

const destinations=[
 {href:'/dashboard',label:'Dashboard',icon:'▤'},
 {href:'/account',label:'Account',icon:'♙'},
 {href:'/players',label:'Players',icon:'♟︎'},
 {href:'/leaderboard',label:'Leaderboard',icon:'♛'},
 {href:'/bots',label:'Bots',icon:'♞'},
 {href:'/puzzles',label:'Puzzles',icon:'✦'},
] as const;

/** Shared navigation for all public player pages. No links are hidden at
 * mobile breakpoints; the grid wraps into equally sized, touchable cards. */
export function PlayerHubHeader({onSignOut,busy=false}:{onSignOut?:()=>void;busy?:boolean}){
 const path=usePathname().replace(/\/$/,'')||'/';
 const selected=(href:string)=>path===href||href==='/players'&&path.startsWith('/players/');
 return <header className="player-hub-header">
  <div className="player-hub-top">
   <Link className="public-brand player-hub-brand" href="/" aria-label="OrbitChess lobby, guest chess"><img src="/orbitchess-icon.svg" alt=""/><span>OrbitChess<small>← Lobby · Guest chess</small></span></Link>
   {onSignOut&&<button type="button" className="orbit-cta player-hub-signout" disabled={busy} onClick={onSignOut}>Sign out</button>}
  </div>
  <nav className="player-hub-nav" aria-label="Player navigation">
    {destinations.map(d=><Link key={d.href} href={d.href} aria-current={selected(d.href)?'page':undefined} className="player-hub-link"><span aria-hidden="true">{d.icon}</span><strong>{d.label}</strong></Link>)}
  </nav>
 </header>;
}

export function PlayerHandle({handle,title}:{handle:string;title?:string|null}){
 return <h1><TitledName title={title}>{handle.split('_').map((part,index)=><React.Fragment key={index}>{index>0&&<>_<wbr/></>}{part}</React.Fragment>)}</TitledName></h1>;
}

export type HubTab<T extends string>={id:T;label:string;badge?:number};
export function useHubSection<T extends string>(path:string,tabs:readonly HubTab<T>[],fallback:T){
 const params=useSearchParams(),router=useRouter();
 const requested=params.get('tab');
 const active=tabs.find(t=>t.id===requested)?.id??fallback;
 function select(id:T){
  if(id===active)return;
  router.push(path+'?tab='+encodeURIComponent(id));
 }
 return {active,select};
}
/** All tabs are keyboard accessible. The current tab alone is in the tab
 * order; arrows and Home/End move focus and activate preloaded panels. */
export function HubTabs<T extends string>({tabs,active,onSelect,prefix,label}:{tabs:readonly HubTab<T>[];active:T;onSelect:(id:T)=>void;prefix:string;label:string}){
 const list=useRef<HTMLDivElement>(null);
 return <div ref={list} className="player-section-tabs" role="tablist" aria-label={label}>
  {tabs.map((tab,index)=><button key={tab.id} id={prefix+'-tab-'+tab.id} type="button" role="tab" data-hub-tab={tab.id} aria-selected={active===tab.id} aria-controls={prefix+'-panel-'+tab.id} tabIndex={active===tab.id?0:-1}
   onClick={()=>onSelect(tab.id)}
   onKeyDown={e=>{
    let next:number;if(e.key==='ArrowRight'||e.key==='ArrowDown')next=(index+1)%tabs.length;else if(e.key==='ArrowLeft'||e.key==='ArrowUp')next=(index-1+tabs.length)%tabs.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=tabs.length-1;else return;
    e.preventDefault();onSelect(tabs[next].id);list.current?.querySelectorAll<HTMLButtonElement>('button[role="tab"]')[next]?.focus();
   }}><span>{tab.label}</span>{!!tab.badge&&<span className="player-tab-badge" aria-label={tab.badge+' pending'}>{Math.min(tab.badge,99)}{tab.badge>99?'+':''}</span>}</button>)}
 </div>;
}
export function HubPanel({prefix,id,active,children}:{prefix:string;id:string;active:string;children:React.ReactNode}){
 return <section id={prefix+'-panel-'+id} role="tabpanel" aria-labelledby={prefix+'-tab-'+id} hidden={active!==id} tabIndex={active===id?0:-1} className="player-section-content">{children}</section>;
}
