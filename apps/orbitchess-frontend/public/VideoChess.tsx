import React,{useCallback,useEffect,useRef,useState} from 'react';
import Link from '../link';
import {PublicGame} from './PublicGame';
import {readAccountToken,request,timeFormats,type TimeFormat} from './publicClient';
import './video-chess.css';

export type VideoMeta={closed:boolean;relayOnly?:boolean;iceServers?:RTCIceServer[];offer?:string|null;answer?:string|null;connected?:boolean};
export type VideoSession={nonce:string;stream:MediaStream;onExit:(message?:string)=>void;stop:()=>void};
export const stopMedia=(stream:MediaStream|null)=>stream?.getTracks().forEach(track=>track.stop());
export function MediaTile({stream,label,muted=true}:{stream:MediaStream|null;label:string;muted?:boolean}){
 const ref=useRef<HTMLVideoElement>(null),[blocked,setBlocked]=useState(false);
 useEffect(()=>{const el=ref.current;if(!el)return;el.srcObject=stream;setBlocked(false);if(stream)void el.play().catch(()=>setBlocked(true));return()=>{el.srcObject=null;};},[stream]);
 return <figure className="video-tile"><video ref={ref} autoPlay playsInline muted={muted} aria-label={label}/><figcaption>{label}</figcaption>{!stream&&<span className="video-placeholder">Connecting…</span>}{blocked&&stream&&<button className="orbit-cta video-play" onClick={()=>void ref.current?.play().then(()=>setBlocked(false)).catch(()=>setBlocked(true))}>Play media</button>}</figure>;
}
export function VideoChess(){
 const token=readAccountToken(),[available,setAvailable]=useState<boolean|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[adult,setAdult]=useState(false),[consent,setConsent]=useState(false),[stream,setStream]=useState<MediaStream|null>(null),[format,setFormat]=useState<TimeFormat>('blitz3'),[session,setSession]=useState<VideoSession|null>(null);
 const live=useRef<MediaStream|null>(null),mounted=useRef(false),generation=useRef(0);
 const stop=useCallback(()=>{generation.current++;stopMedia(live.current);live.current=null;setStream(null);},[]);
 const exit=useCallback((message?:string)=>{stop();setSession(null);if(message)setError(message);},[stop]);
 useEffect(()=>{mounted.current=true;let alive=true;if(token)void request<{videoPilot?:boolean}>('health').then(async h=>h.videoPilot?request<{available:boolean}>('video/capability',{},token):{available:false}).then(r=>{if(alive)setAvailable(r.available);}).catch(e=>{if(alive){setAvailable(false);setError(e.message);}});else setAvailable(false);
 const hide=()=>{generation.current++;stopMedia(live.current);live.current=null;};
 window.addEventListener('pagehide',hide);return()=>{alive=false;mounted.current=false;hide();window.removeEventListener('pagehide',hide);};},[token]);
 async function preview(){
  if(!available||!adult||!consent||busy)return;
  stop();const epoch=++generation.current;setBusy(true);setError('');
  let next:MediaStream|null=null;
  try{
   if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera and microphone need a supported HTTPS browser.');
   next=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:480},height:{ideal:360},frameRate:{ideal:15,max:24},facingMode:'user'},audio:{echoCancellation:true,noiseSuppression:true}});
   if(!mounted.current||generation.current!==epoch){stopMedia(next);return;}
   if(!next.getVideoTracks().some(t=>t.readyState==='live')||!next.getAudioTracks().some(t=>t.readyState==='live'))throw Error('Both a camera and microphone are required.');
   live.current=next;setStream(next);
   for(const t of next.getTracks())t.addEventListener("ended",()=>{if(live.current===next)exit("A required camera or microphone stopped. Please preview again.");},{once:true});
  }catch(e){stopMedia(next);if(mounted.current&&generation.current===epoch)setError(e instanceof Error?e.message:'Camera and microphone permission was denied.');}
  finally{if(mounted.current)setBusy(false);}
 }
 function start(){
  if(!stream||!adult||!consent||!stream.getTracks().every(t=>t.readyState==='live')||!stream.getVideoTracks().length||!stream.getAudioTracks().length){setError('Preview both devices before joining.');return;}
  setSession({nonce:crypto.randomUUID(),stream,onExit:exit,stop});
 }
 if(session)return <PublicGame key={session.nonce} mode="ranked" requestedFormat={format} videoSession={session}/>;
 return <main className="account-shell video-lobby"><header className="public-play-header"><Link href="/" className="public-brand"><img src="/orbitchess-icon.svg" alt=""/>OrbitChess</Link><Link className="orbit-cta" href="/">Back</Link></header>
 <section className="account-panel video-hero"><p className="orbit-eyebrow">SOCIAL CHESS · INVITED ADULT PILOT</p><h1>Face your opponent.</h1><p>Play a real chess match with both players' cameras and microphones on. Friendly games are unrated. Video is never recorded by OrbitChess; other players may still record their own screen.</p>
 <div className="video-rules"><strong>Private by design</strong><ul><li>Approved verified accounts, ages 18 and over only.</li><li>Preview stays on this device until you explicitly join a match. Media uses a configured relay.</li><li>Leave at any time. Report or block inappropriate behavior; no audio or video is saved with reports.</li><li>Never reveal private details. No harassment, nudity, threats or recording others without permission.</li></ul></div>
 {!token?<><p>Sign in with a verified account to check your pilot access.</p><Link className="orbit-cta orbit-cta--primary" href="/account">Sign in</Link></>:available===null?<p role="status">Checking pilot availability…</p>:!available?<p className="public-message">The invited video pilot isn't available to this account yet. Guest and ranked chess are still available.</p>:<>
 <label className="video-check"><input type="checkbox" checked={adult} onChange={e=>{setAdult(e.target.checked);if(!e.target.checked)stop();}}/> I am 18 or older.</label>
 <label className="video-check"><input type="checkbox" checked={consent} onChange={e=>{setConsent(e.target.checked);if(!e.target.checked)stop();}}/> I consent to live video and audio with another approved player and agree to the conduct rules.</label>
 <div className="video-preview">{stream?<MediaTile stream={stream} label="Your private preview"/>:<div className="video-preview-empty">Camera and microphone are off</div>}</div>
 <div className="video-setup"><label>Time control <select value={format} onChange={e=>setFormat(e.target.value as TimeFormat)}>{Object.entries(timeFormats).map(([id,f])=><option key={id} value={id}>{f.label} · {f.time}</option>)}</select></label><button className="orbit-cta" disabled={busy||!adult||!consent} onClick={()=>void preview()}>{busy?'Requesting permission…':stream?'Preview again':'Preview camera and mic'}</button>{stream&&<button className="orbit-cta" onClick={stop}>Stop preview</button>}<button className="orbit-cta orbit-cta--primary" disabled={!stream||!adult||!consent||busy} onClick={start}>Join video chess</button></div>
 </>}
 {error&&<p role="alert" className="public-message public-error">{error}</p>}
 </section></main>;
}
