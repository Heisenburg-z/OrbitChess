import React,{useEffect,useRef,useState} from 'react';
import {MediaTile,type VideoMeta} from './VideoChess';

function gather(pc:RTCPeerConnection):Promise<string>{
 return new Promise((resolve,reject)=>{
  let timer:ReturnType<typeof setTimeout>;
  const done=()=>{if(pc.iceGatheringState!=='complete')return;cleanup();const sdp=pc.localDescription?.sdp;if(sdp&&sdp.includes('a=candidate:'))resolve(sdp);else reject(Error('No usable media relay was found.'));};
  const cleanup=()=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',done);};
  timer=setTimeout(()=>{cleanup();reject(Error('Video relay took too long to connect.'));},18000);
  pc.addEventListener('icegatheringstatechange',done);done();
 });
}
export function VideoPeer({gameId,color,meta,stream,onSignal,onReady,onLeave,onSafety}:{gameId:string;color:'w'|'b';meta:VideoMeta;stream:MediaStream;onSignal:(type:'offer'|'answer',sdp:string)=>Promise<void>;onReady:(ready:boolean)=>void;onLeave:(reason?:string)=>void;onSafety:(action:'report'|'block',reason?:string)=>void}){
 const pc=useRef<RTCPeerConnection|null>(null),alive=useRef(false),started=useRef(false),remoteApplied=useRef(false),connected=useRef(false),callbacks=useRef({onSignal,onReady,onLeave});
 callbacks.current={onSignal,onReady,onLeave};
 const [remote,setRemote]=useState<MediaStream|null>(null),[status,setStatus]=useState('Connecting through media relay…'),[muted,setMuted]=useState(false),[reason,setReason]=useState('');
 useEffect(()=>{
  let active=true;alive.current=true;started.current=false;remoteApplied.current=false;connected.current=false;
  let connection:RTCPeerConnection|undefined,timer:ReturnType<typeof setTimeout>|undefined;
  const received=new MediaStream();
  const fail=(message:string)=>{if(!active)return;active=false;alive.current=false;connection?.close();callbacks.current.onReady(false);callbacks.current.onLeave(message);};
  const check=()=>{
   if(!active||!connection)return;
   const ok=connection.connectionState==='connected'||['connected','completed'].includes(connection.iceConnectionState);
   const both=received.getVideoTracks().some(t=>t.readyState==='live'&&!t.muted)&&received.getAudioTracks().some(t=>t.readyState==='live'&&!t.muted);
   if(ok&&both&&!connected.current){connected.current=true;clearTimeout(timer);setStatus('Camera and microphone connected');callbacks.current.onReady(true);}
   if(connected.current&&(['failed','disconnected','closed'].includes(connection.connectionState)||['failed','disconnected','closed'].includes(connection.iceConnectionState)))fail('Video connection ended. Your devices are now off.');
  };
  const ended=()=>fail('A required camera or microphone stopped.');
  try{
   connection=new RTCPeerConnection({iceServers:meta.iceServers??[],iceTransportPolicy:meta.relayOnly?'relay':'all',bundlePolicy:'max-bundle'});
   pc.current=connection;
   for(const t of stream.getTracks()){connection.addTrack(t,stream);t.addEventListener('ended',ended);}
   connection.ontrack=e=>{if(!active)return;received.addTrack(e.track);e.track.addEventListener('unmute',check);e.track.addEventListener('ended',ended);e.track.addEventListener('mute',()=>{if(connected.current)fail('The other player stopped a required media track.');});setRemote(received);check();};
   connection.onconnectionstatechange=check;connection.oniceconnectionstatechange=check;
   timer=setTimeout(()=>fail('Both media connections could not be established. Try again.'),45000);
   if(color==='w'){
    started.current=true;
    void connection.createOffer().then(o=>connection!.setLocalDescription(o)).then(()=>gather(connection!)).then(sdp=>{if(active)return callbacks.current.onSignal('offer',sdp);}).catch(e=>fail(e.message));
   }
  }catch(e){fail(e instanceof Error?e.message:'WebRTC unavailable.');}
  return()=>{active=false;alive.current=false;clearTimeout(timer);stream.getTracks().forEach(t=>t.removeEventListener('ended',ended));connection?.close();pc.current=null;callbacks.current.onReady(false);};
 },[gameId,stream,color]);
 useEffect(()=>{
  const conn=pc.current;if(!conn||!alive.current)return;
  if(color==='b'&&meta.offer&&!started.current){
   started.current=true;
   void conn.setRemoteDescription({type:'offer',sdp:meta.offer}).then(()=>conn.createAnswer()).then(a=>conn.setLocalDescription(a)).then(()=>gather(conn)).then(sdp=>{if(alive.current)return callbacks.current.onSignal('answer',sdp);}).catch(e=>{if(alive.current)callbacks.current.onLeave(e.message);});
  }else if(color==='w'&&meta.answer&&!remoteApplied.current){
   remoteApplied.current=true;void conn.setRemoteDescription({type:'answer',sdp:meta.answer}).catch(e=>{if(alive.current)callbacks.current.onLeave(e.message);});
  }
 },[color,meta.offer,meta.answer,gameId]);
 return <section className="video-match" aria-label="Live camera chess"><div className="video-pair"><MediaTile stream={remote} label="Opponent" muted={muted}/><MediaTile stream={stream} label="You" muted/></div><div className="video-status" role="status">{status}</div><div className="video-controls"><button className="orbit-cta" onClick={()=>setMuted(v=>!v)}>{muted?'Unmute opponent':'Mute opponent'}</button><button className="orbit-cta video-exit" onClick={()=>onLeave()}>Stop camera &amp; leave</button></div><details className="video-safety"><summary>Report or block</summary><label>Reason <select value={reason} onChange={e=>setReason(e.target.value)}><option value="">Select reason</option><option value="harassment">Harassment or threats</option><option value="hate">Hateful conduct</option><option value="sexual-content">Sexual content</option><option value="spam">Spam or scams</option><option value="other">Other misconduct</option></select></label><div className="video-controls"><button className="orbit-cta video-exit" disabled={!reason} onClick={()=>onSafety('report',reason)}>Report &amp; leave</button><button className="orbit-cta video-exit" onClick={()=>onSafety('block')}>Block &amp; leave</button></div><small>Only match identifiers and recent chat text are retained for moderation; no recording.</small></details></section>;
}
