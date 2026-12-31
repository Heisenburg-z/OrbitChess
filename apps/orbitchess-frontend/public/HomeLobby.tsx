import React from 'react';
import Link from '../link';
import {timeFormats,type TimeFormat} from './publicClient';
import {DailyPuzzleCard} from './PuzzlesPage';

const formatIcons:Record<TimeFormat,string>={bullet:'ϟ',blitz3:'⚡',blitz:'⚡',rapid:'◷',classical:'♜'};

type Props={format:TimeFormat;onFormat:(format:TimeFormat)=>void;publicAvailable:boolean;publicReady:boolean|null;privateOpen:boolean;onPrivateToggle:(open:boolean)=>void;privateTools:React.ReactNode};
export function HomeLobby({format,onFormat,publicAvailable,publicReady,privateOpen,onPrivateToggle,privateTools}:Props){
 const selected=timeFormats[format];
 return <div className="lobby-home">
   <aside className="lobby-sidebar">
     <a href="/" className="lobby-logo"><img src="/orbitchess-icon.svg" alt=""/><span>OrbitChess<small>DEVORBIT BUILD</small></span></a>
     <nav aria-label="Main navigation">
       <span className="lobby-nav-label">PLAY &amp; IMPROVE</span>
       <a href="/" className="lobby-nav active" aria-current="page"><span aria-hidden="true">▦</span>Lobby</a>
       <Link href="/account" className="lobby-nav"><span aria-hidden="true">♛</span>Ranked chess</Link>
       <Link href="/bots" className="lobby-nav"><span aria-hidden="true">♞</span>Practice bots</Link>
       <Link href="/video" className="lobby-nav"><span aria-hidden="true">◉</span>Video chess</Link>
       <Link href="/arena" className="lobby-nav"><span aria-hidden="true">♘</span>Bot Arena</Link>
       <Link href="/openings" className="lobby-nav"><span aria-hidden="true">♜</span>Opening Lab</Link>
       <Link href="/study" className="lobby-nav"><span aria-hidden="true">✎</span>Study Room</Link>
       <Link href="/puzzles" className="lobby-nav"><span aria-hidden="true">✦</span>Puzzles</Link>
       <a href="#private-testing" className="lobby-nav" onClick={()=>onPrivateToggle(true)}><span aria-hidden="true">⚙</span>Private testing</a>
       <span className="lobby-nav-label">COMMUNITY</span>
       <Link href="/leaderboard" className="lobby-nav"><span aria-hidden="true">♜</span>Leaderboard</Link>
       <Link href="/players" className="lobby-nav"><span aria-hidden="true">♙</span>Players</Link>
       <Link href="/dashboard" className="lobby-nav"><span aria-hidden="true">▤</span>Player dashboard</Link>
       <a className="lobby-nav" href="https://github.com/Heisenburg-z/OrbitChess"><span aria-hidden="true">⌘</span>GitHub</a>
     </nav>
     <div className="lobby-sidebar-bottom"><span className="lobby-pill">OPEN SOURCE</span><p>Built for players.<br/>Built by the community.</p></div>
   </aside>
   <div className="lobby-main">
     <header className="lobby-top">
       <div className="lobby-status" role="status"><span className={'lobby-live '+(publicReady===true?'':'offline')} aria-hidden="true"/>{!publicAvailable?'Public play unavailable here':publicReady===null?'Checking online play…':publicReady?'Online play available':'Public server not confirmed'}</div>
       <Link className="lobby-account" href="/account">Player account <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M3 13 13 3M5 3h8v8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg></Link>
     </header>
     <main className="lobby-body">
       <div className="lobby-intro"><div><div className="lobby-kicker">YOUR CHESS HUB</div><h1>Make your <span>next move.</span></h1><p>Play a quick game, build your rating, or sharpen your skills.</p></div><span className="lobby-pill">BETA · FREE TO PLAY</span></div>
       <div className="lobby-grid">
         <div className="lobby-left">
           <section className="lobby-card lobby-quick" aria-labelledby="quick-play-title">
             <div className="lobby-section-head"><div><span className="lobby-kicker">MULTIPLAYER</span><h2 id="quick-play-title">Quick play</h2></div><span className="lobby-chip">UNRATED</span></div>
             <p>Choose a time control and find an opponent. No account needed.</p>
             <div className="lobby-formats" role="group" aria-label="Time control">
               {(Object.keys(timeFormats) as TimeFormat[]).map(id=><button key={id} type="button" onClick={()=>onFormat(id)} aria-pressed={format===id} className="lobby-format"><span className="lobby-format-icon" aria-hidden="true">{formatIcons[id]}</span><strong>{timeFormats[id].time}</strong><small>{timeFormats[id].label}</small></button>)}
             </div>
             {publicAvailable?<Link className="lobby-primary" href={'/play?format='+format}>Play {selected.label} <span aria-hidden="true">→</span></Link>:<a className="lobby-primary" href="https://chess.devorbit.co.za/">Open OrbitChess online <span aria-hidden="true">→</span></a>}
             <div className="lobby-under">Server-verified moves <span aria-hidden="true">•</span> Reconnect support</div>
           </section>
           <div className="lobby-action-grid">
             <Link href="/account" className="lobby-card lobby-action"><div className="lobby-action-icon gold" aria-hidden="true">♛</div><div><h2>Ranked chess</h2><p>Earn Elo and save your games.</p><span>Player dashboard →</span></div></Link>
             <Link href="/bots" className="lobby-card lobby-action"><div className="lobby-action-icon mint" aria-hidden="true">♞</div><div><h2>Practice bots</h2><p>Five Stockfish difficulty levels.</p><span>Play the computer →</span></div></Link>
             <Link href="/video" className="lobby-card lobby-action"><div className="lobby-action-icon mint" aria-hidden="true">◉</div><div><h2>Video chess</h2><p>Face your opponent in the invited adult pilot.</p><span>Camera &amp; microphone →</span></div></Link>
             <Link href="/openings" className="lobby-card lobby-action"><div className="lobby-action-icon gold" aria-hidden="true">♜</div><div><h2>Opening Lab</h2><p>Explore openings and train your repertoire.</p><span>Learn openings →</span></div></Link>
             <Link href="/study" className="lobby-card lobby-action"><div className="lobby-action-icon mint" aria-hidden="true">✎</div><div><h2>Study Room</h2><p>Import PGN, annotate games and save variations.</p><span>Open your notebook →</span></div></Link>
             <Link href="/arena" className="lobby-card lobby-action lobby-arena-card"><div className="lobby-action-icon mint" aria-hidden="true">♘</div><div><h2>Bot Arena</h2><p>Register your own engine and compete.</p><span>Developer lab →</span></div></Link>
           </div>
         </div>
         <DailyPuzzleCard/>
       </div>
       <section className="lobby-card lobby-project" id="private-testing">
         <div><div className="lobby-kicker">DEVORBIT COMMUNITY</div><h2>Help shape OrbitChess.</h2><p>Open-source chess, built together. Camera and microphone chess is an invited adult pilot; public stranger video remains planned.</p></div>
         <details open={privateOpen} onToggle={e=>onPrivateToggle(e.currentTarget.open)}>
           <summary>Private server access</summary>
           <div className="hosted-access">{privateTools}</div>
         </details>
       </section>
       <footer className="lobby-footer"><span>OrbitChess · <a href="https://build.devorbit.co.za/">DevOrbit Build community</a></span><a href="https://github.com/Heisenburg-z/OrbitChess/blob/main/LICENSE">MIT license · Chessroulette fork</a></footer>
     </main>
   </div>
 </div>;
}
