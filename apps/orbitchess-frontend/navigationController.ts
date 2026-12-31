export type NavigationGuard=(nextPath:string,currentPath:string)=>boolean;
type Entry={session:string;index:number};
const markKey='orbitNavigationEntryV1';

/** A popstate is already a history traversal, not a cancelable navigation.
 * Keep the last accepted route visible until a canceled traversal has been
 * reversed. All entries created by this router carry an ordered marker. */
export function createNavigationController(browser:Window){
 const {history,location}=browser,listeners=new Set<()=>void>(),guards=new Set<NavigationGuard>();
 const fullPath=()=>location.pathname+location.search+location.hash;
 const route=(path:string)=>path.split('#')[0];
 const notify=()=>listeners.forEach(fn=>fn());
 function marker(state:unknown):Entry|null{
  if(!state||typeof state!=='object')return null;
  const entry=(state as Record<string,unknown>)[markKey] as Entry|undefined;
  return entry&&typeof entry.session==='string'&&Number.isSafeInteger(entry.index)?entry:null;
 }
 function fresh():Entry{return {session:typeof browser.crypto?.randomUUID==='function'?browser.crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),index:0};}
 function stateWith(state:unknown,entry:Entry){return {...(state&&typeof state==='object'?state:{}),[markKey]:entry};}
 let accepted=fullPath(),acceptedState:unknown=history.state,entry=marker(acceptedState)??fresh(),restoring=false;
 if(!marker(acceptedState)){acceptedState=stateWith(acceptedState,entry);history.replaceState(acceptedState,'',accepted);}
 const allowed=(next:string,from:string)=>route(next)===route(from)||[...guards].every(guard=>guard(route(next),route(from)));
 function adopt(url:string,state:unknown){
  const existing=marker(state);
  entry=existing??fresh();accepted=url;acceptedState=existing?state:stateWith(state,entry);
  if(!existing)history.replaceState(acceptedState,'',accepted);
 }
 function restore(target:Entry|null){
  if(target&&target.session===entry.session&&target.index!==entry.index){
   // Never publish the rejected destination. The restoration's popstate
   // returns to the same accepted entry without adding a history entry.
   restoring=true;history.go(entry.index-target.index);return;
  }
  // Native fragment entries or old history may not carry our marker. Their
  // exact history distance is unknowable; restore the view via a new entry
  // rather than unmounting the guarded draft. The next Back can still leave.
  entry=fresh();acceptedState=stateWith(acceptedState,entry);
  history.pushState(acceptedState,'',accepted);restoring=false;notify();
 }
 function onPop(event:PopStateEvent){
  const next=fullPath(),target=marker(event.state);
  if(restoring){
   if(next===accepted&&target?.session===entry.session&&target.index===entry.index){restoring=false;notify();}
   else restore(target);
   return;
  }
  if(!allowed(next,accepted)){restore(target);return;}
  adopt(next,event.state);notify();
 }
 browser.addEventListener('popstate',onPop);
 return {
  subscribe(fn:()=>void){listeners.add(fn);return ()=>{listeners.delete(fn);};},
  // During an asynchronous restoration, location already points to the
  // rejected destination. Return the accepted route so React cannot unmount it.
  getLocation:()=>restoring?route(accepted):location.pathname+location.search,
  registerGuard(guard:NavigationGuard){
   // Native replaceState (e.g. callback URL cleanup) may have changed the
   // displayed URL without a router notification.
   if(!restoring)adopt(fullPath(),history.state);
   guards.add(guard);return ()=>{guards.delete(guard);};
  },
  change(href:string,replace=false){
   if(restoring)return;
   const url=new URL(href,location.href);
   if(url.origin!==location.origin)return;
   const next=url.pathname+url.search+url.hash,from=fullPath();
   if(route(next)===route(from))return;
   adopt(from,history.state);
   if(!allowed(next,from))return;
   entry=replace?entry:{session:entry.session,index:entry.index+1};
   acceptedState=stateWith(replace?acceptedState:{},entry);
   history[replace?'replaceState':'pushState'](acceptedState,'',next);
   accepted=next;notify();
  },
  back(){if(!restoring)history.back();},
  refresh(){location.reload();},
  // Used by isolated regression tests when destroying the browser fixture.
  dispose(){browser.removeEventListener('popstate',onPop);listeners.clear();guards.clear();}
 };
}
