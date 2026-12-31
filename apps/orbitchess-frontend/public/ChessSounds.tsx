import React,{useEffect,useRef,useState} from 'react';
import {nextChessCues,type ChessCue,type SoundCursor} from './chessSoundModel';
import './game-result.css';
const KEY='orbit-chess-sounds-v1';
type AudioState={context:AudioContext;master:GainNode;noise:AudioBuffer};
type AudioConstructor=typeof AudioContext;
const readEnabled=()=>{try{return localStorage.getItem(KEY)!=='off';}catch{return true;}};

/** Original synthesized board effects: a short wooden tap, brighter capture,
 * two sharp check pulses, and a lower terminal impact for checkmate.
 * No sampled audio, dependencies, network requests, or music. */
export function synthesizeCue(audio:AudioState,cue:ChessCue,at:number){
 const {context:ctx,master,noise}=audio;
 function tone(offset:number,from:number,to:number,duration:number,level:number){
  const start=at+offset,osc=ctx.createOscillator(),gain=ctx.createGain();
  osc.type='triangle';osc.frequency.setValueAtTime(from,start);osc.frequency.exponentialRampToValueAtTime(to,start+duration);
  gain.gain.setValueAtTime(.001,start);gain.gain.linearRampToValueAtTime(level,start+.007);gain.gain.exponentialRampToValueAtTime(.001,start+duration);
  osc.connect(gain);gain.connect(master);osc.start(start);osc.stop(start+duration+.008);
  osc.onended=()=>{osc.disconnect();gain.disconnect();};
 }
 function knock(offset:number,duration:number,frequency:number,level:number){
  const start=at+offset,source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
  source.buffer=noise;filter.type='bandpass';filter.frequency.value=frequency;filter.Q.value=.85;
  gain.gain.setValueAtTime(level,start);gain.gain.exponentialRampToValueAtTime(.001,start+duration);
  source.connect(filter);filter.connect(gain);gain.connect(master);source.start(start);source.stop(start+duration+.005);
  source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();};
 }
 if(cue==='move'){knock(0,.045,1150,.45);tone(0,225,120,.065,.28);}
 else if(cue==='capture'){knock(0,.07,2300,.6);tone(0,315,115,.085,.43);}
 else if(cue==='check'){knock(0,.04,1500,.36);tone(.012,900,620,.055,.36);tone(.085,1150,710,.07,.34);}
 else {knock(0,.11,1700,.6);tone(0,320,110,.16,.6);tone(.105,510,210,.11,.3);}
}

export function useChessSounds(id:string|null,moves:readonly string[],live=true){
 const [enabled,setEnabled]=useState(readEnabled),enabledRef=useRef(enabled),state=useRef<AudioState|null>(null),cursor=useRef<SoundCursor>(null);
 function unlock(){
  if(!enabledRef.current)return;
  try{
   const Ctor=window.AudioContext??(window as typeof window&{webkitAudioContext?:AudioConstructor}).webkitAudioContext;
   if(!Ctor)return;
   if(!state.current){
    const context=new Ctor(),master=context.createGain(),noise=context.createBuffer(1,Math.ceil(context.sampleRate*.17),context.sampleRate);
    const samples=noise.getChannelData(0);for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
    master.gain.value=.18;master.connect(context.destination);state.current={context,master,noise};
   }
   if(state.current.context.state!=='running')void state.current.context.resume().catch(()=>{});
  }catch{/* Audio unavailable or blocked; no effect on gameplay. */}
 }
 useEffect(()=>{
  const open=()=>unlock();
  window.addEventListener('pointerup',open,true);window.addEventListener('keydown',open,true);window.addEventListener('click',open,true);
  return()=>{window.removeEventListener('pointerup',open,true);window.removeEventListener('keydown',open,true);window.removeEventListener('click',open,true);const a=state.current;state.current=null;if(a&&a.context.state!=='closed')void a.context.close().catch(()=>{});};
 },[]);
 useEffect(()=>{
  const next=nextChessCues(cursor.current,id,moves,live);cursor.current=next.cursor;
  const audio=state.current;
  if(!enabledRef.current||!audio||audio.context.state!=='running'||document.visibilityState==='hidden')return;
  try{next.cues.forEach((cue,i)=>synthesizeCue(audio,cue,audio.context.currentTime+i*.12));}catch{/* Sound cannot interrupt a game. */}
 },[id,moves,live]);
 function toggle(){
  const next=!enabledRef.current;enabledRef.current=next;setEnabled(next);
  try{localStorage.setItem(KEY,next?'on':'off');}catch{}
  const audio=state.current;if(audio)audio.master.gain.setValueAtTime(next ? .18 : 0,audio.context.currentTime);
  if(next)unlock();
 }
 return {enabled,toggle};
}
export function ChessSoundToggle({enabled,toggle}:{enabled:boolean;toggle:()=>void}){
 return <button type="button" className="orbit-cta chess-sound-toggle" aria-pressed={enabled} aria-label={enabled?'Mute chess sounds':'Enable chess sounds'} onClick={toggle}><span aria-hidden="true">{enabled?'🔊':'🔇'}</span>{enabled?'Sound on':'Sound off'}</button>;
}
