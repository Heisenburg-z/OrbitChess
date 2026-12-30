import React from 'react';
import type {PracticeBot} from './practiceBots';

/** Original vector mascots. Portraits are decorative next to visible bot names.
 * Keeping one component per avatar slot also makes future custom portraits easy. */
export function PracticeBotAvatar({bot,className=''}:{bot:PracticeBot;className?:string}){
 const c=bot.color;
 return <svg className={'practice-bot-avatar '+className} viewBox="0 0 120 120" aria-hidden="true" focusable="false">
  <rect x="3" y="3" width="114" height="114" rx="25" fill={bot.bg}/>
  <circle cx="60" cy="60" r="48" fill="none" stroke={c} strokeOpacity=".16" strokeWidth="1.4" strokeDasharray="3 5"/>
  <circle cx="60" cy="60" r="38" fill={c} fillOpacity=".10"/>
  <path d="M17 30h9M21.5 25.5v9M98 86h8M102 82v8" stroke={c} strokeOpacity=".65" strokeWidth="2" strokeLinecap="round"/>
  {bot.id==='pip'&&<g stroke="#102920" strokeWidth="3" strokeLinejoin="round">
   <path d="M35 95q3-22 25-22t25 22v9H35z" fill="#469c70"/>
   <path d="M60 29v-11" stroke={c} strokeWidth="4" strokeLinecap="round"/><circle cx="60" cy="16" r="7" fill="#ffdb78"/>
   <rect x="31" y="31" width="58" height="48" rx="20" fill={c}/>
   <rect x="37" y="43" width="46" height="25" rx="10" fill="#102920" stroke="none"/>
   <circle cx="49" cy="54" r="4" fill="#e8fff0" stroke="none"/><circle cx="71" cy="54" r="4" fill="#e8fff0" stroke="none"/>
   <path d="M54 64q6 5 12 0" fill="none" stroke="#e8fff0" strokeWidth="2" strokeLinecap="round"/>
   <circle cx="60" cy="91" r="6" fill="#ffdb78"/><path d="M32 58h-5M88 58h5" stroke={c} strokeWidth="5" strokeLinecap="round"/>
  </g>}
  {bot.id==='nova'&&<g stroke="#142d40" strokeWidth="3" strokeLinejoin="round">
   <path d="M31 100q2-23 29-24t29 24v5H31z" fill="#438db1"/>
   <circle cx="60" cy="53" r="33" fill="#a6e8ff"/><path d="M28 49q5-26 32-27t32 27" fill="#d8f7ff"/>
   <rect x="35" y="40" width="50" height="31" rx="13" fill="#152e4a"/>
   <path d="M43 49l9-5M58 45h17" stroke="#70ecff" strokeWidth="3" strokeLinecap="round"/>
   <path d="M39 73q21 12 42 0" stroke="#6ee9ff" strokeWidth="4" fill="none"/>
   <rect x="25" y="48" width="10" height="19" rx="5" fill="#ffb470"/><rect x="85" y="48" width="10" height="19" rx="5" fill="#ffb470"/>
   <path d="M58 84l3 7 8 1-6 5 2 7-7-4-7 4 2-7-6-5 8-1z" fill="#ffdb78" stroke="none"/>
  </g>}
  {bot.id==='rook'&&<g stroke="#392518" strokeWidth="3" strokeLinejoin="round">
   <path d="M28 99V84l11-8h42l11 8v15z" fill="#c17b45"/>
   <path d="M34 30h12v10h10V30h10v10h10V30h12v23l-9 9v18H41V62l-7-9z" fill="#ffbd84"/>
   <rect x="42" y="48" width="36" height="23" rx="5" fill="#38281f"/>
   <path d="M48 58h8m8 0h8" stroke="#ffdb78" strokeWidth="4" strokeLinecap="round"/>
   <path d="M51 67h18" stroke="#eea467" strokeWidth="2" strokeLinecap="round"/>
   <path d="M60 85l12 5v7l-12 8-12-8v-7z" fill="#ffdb78"/><path d="M60 90v9" stroke="#8d592f" strokeWidth="2"/>
   <path d="M27 89l-9 5v8h13M93 89l9 5v8H89" fill="#ffb470"/>
  </g>}
  {bot.id==='vex'&&<g stroke="#211b31" strokeWidth="3" strokeLinejoin="round">
   <path d="M27 101q6-21 33-21t33 21v4H27z" fill="#6d55a1"/>
   <path d="M24 56q3-34 36-36t36 36L83 81l-23 9-23-9z" fill="#8168b9"/>
   <path d="M30 43l30-24 30 24-10 35-20 10-20-10z" fill="#bda3f4"/>
   <path d="M34 49l15-9h22l15 9-5 23-21 10-21-10z" fill="#282039"/>
   <path d="M41 54l14 5-13 5M79 54l-14 5 13 5" fill="none" stroke="#d1b4ff" strokeWidth="3.5" strokeLinecap="round"/>
   <path d="M49 76l11 5 11-5M40 90l20 11 20-11" fill="none" stroke="#e0cdff" strokeWidth="2"/>
   <path d="M85 37l14-14-4 20" fill="#ffb470"/>
  </g>}
  {bot.id==='prime'&&<g stroke="#3c2e1a" strokeWidth="3" strokeLinejoin="round">
   <path d="M29 103l7-22 24-8 24 8 7 22z" fill="#b28a42"/>
   <path d="M30 47l-8-21 21 10 17-19 17 19 21-10-8 21z" fill="#ffda76"/>
   <path d="M35 44h50l6 22-15 18H44L29 66z" fill="#ffebad"/>
   <path d="M37 49h46l3 15-13 12H47L34 64z" fill="#453626"/>
   <path d="M43 58l12 3M77 58l-12 3" stroke="#ffebad" strokeWidth="4" strokeLinecap="round"/>
   <path d="M54 70h12" stroke="#ffdb78" strokeWidth="2" strokeLinecap="round"/>
   <path d="M60 83l11 10-11 10-11-10z" fill="#79ecff" stroke="#492f20"/><circle cx="60" cy="35" r="5" fill="#79ecff" stroke="none"/>
  </g>}
  <rect x="3" y="3" width="114" height="114" rx="25" fill="none" stroke={c} strokeWidth="2" strokeOpacity=".55"/>
 </svg>;
}
