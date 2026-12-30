import React,{useState} from 'react';
import Link from '../link';
import {puzzles,type Theme} from './puzzleData';
import {currentStreak,dailyPuzzle,filteredPuzzles,nextTraining,themeInfo,type Difficulty} from './puzzleModel';
import {usePuzzleDay,usePuzzleProgress} from './puzzleProgress';
import {PuzzleBoard} from './PuzzleBoard';

export function DailyPuzzleCard(){
  const day=usePuzzleDay(),{progress,complete}=usePuzzleProgress(),puzzle=dailyPuzzle(puzzles,day);
  return <section className="lobby-card lobby-spotlight" aria-labelledby="daily-puzzle-title">
    <div className="lobby-section-head"><div><span className="lobby-kicker">TACTICAL TRAINING</span><h2 id="daily-puzzle-title">Daily puzzle</h2></div><span className="lobby-chip">🔥 {currentStreak(progress,day)} DAY{currentStreak(progress,day)===1?'':'S'}</span></div>
    <PuzzleBoard key={day} puzzle={puzzle} compact alreadySolved={progress.daily.includes(day)} onSolved={()=>complete(day,puzzle.id)}/>
    <Link href="/puzzles" className="lobby-secondary">Explore tactical training <span aria-hidden="true">→</span></Link>
  </section>;
}

export function PuzzlesPage(){
  const day=usePuzzleDay(),{progress,complete}=usePuzzleProgress();
  const daily=dailyPuzzle(puzzles,day);
  const [mode,setMode]=useState<'daily'|'training'>('daily');
  const [theme,setTheme]=useState<Theme|'all'>('all'),[level,setLevel]=useState<Difficulty>('all');
  const [trainingId,setTrainingId]=useState<string|undefined>(()=>nextTraining(puzzles,undefined,progress,daily.id)?.id);
  const pool=filteredPuzzles(puzzles,theme,level);
  const training=pool.find(p=>p.id===trainingId)??pool[0];
  const chosen=mode==='daily'?daily:training;
  const streak=currentStreak(progress,day),trained=progress.training.filter(id=>puzzles.some(p=>p.id===id)).length;
  function changeFilters(nextTheme:Theme|'all',nextLevel:Difficulty){
    setTheme(nextTheme);setLevel(nextLevel);setTrainingId(nextTraining(filteredPuzzles(puzzles,nextTheme,nextLevel),undefined,progress,daily.id)?.id);
  }
  function next(){
    if(!training)return;
    const candidate=nextTraining(pool,training.id,progress,daily.id);
    if(candidate)setTrainingId(candidate.id);
  }
  return <main className="puzzles-page">
    <header className="public-play-header"><Link href="/" className="public-brand"><img src="/orbitchess-icon.svg" alt=""/>OrbitChess</Link><span className="public-mode">TACTICAL TRAINING</span><Link href="/" className="orbit-cta">Lobby</Link></header>
    <div className="puzzles-content">
      <div className="puzzles-intro"><div><div className="orbit-eyebrow">LEARN ONE MOVE AT A TIME</div><h1>Sharpen your tactics.</h1><p>Play the same daily challenge as everyone else, or practice a theme at your own pace.</p></div><div className="puzzle-score"><strong>🔥 {streak}</strong><small>Daily streak</small></div><div className="puzzle-score"><strong>{trained}/{puzzles.length}</strong><small>Training solved</small></div></div>
      <div className="puzzle-tabs" role="group" aria-label="Puzzle mode">
        <button type="button" aria-pressed={mode==='daily'} className="orbit-cta" onClick={()=>setMode('daily')}>Daily puzzle</button>
        <button type="button" aria-pressed={mode==='training'} className="orbit-cta" onClick={()=>setMode('training')}>Theme training</button>
      </div>
      <div className="puzzles-grid">
        <section className="puzzle-card">
          <div className="puzzle-heading"><div><span className="orbit-eyebrow">{mode==='daily'?'TODAY · '+day:'UNRATED PRACTICE'}</span><h2>{mode==='daily'?'Daily challenge':'Tactical challenge'}</h2></div><span className="puzzle-difficulty">{mode==='daily'?'UTC DAILY':'LOCAL'}</span></div>
          {chosen?<PuzzleBoard key={mode+':'+(mode==='daily'?day:chosen.id)} puzzle={chosen} alreadySolved={mode==='daily'?progress.daily.includes(day):progress.training.includes(chosen.id)} onSolved={()=>complete(mode==='daily'?day:null,chosen.id)}/>:<p role="status">No puzzles match those filters. Pick another theme or difficulty.</p>}
        </section>
        <aside className="puzzle-card puzzle-side">
          <div className="orbit-eyebrow">YOUR TRAINING PLAN</div>
          <h2>{mode==='daily'?'A puzzle every day':'Choose a theme'}</h2>
          {mode==='daily'?<><p>A new challenge is selected at midnight UTC. Solving it, even with a hint, adds one day to your streak. Revealing the solution alone does not count.</p><button type="button" className="orbit-cta orbit-cta--primary" onClick={()=>setMode('training')}>Practice more puzzles</button></>:<>
            <label htmlFor="puzzle-theme">Tactical theme</label><select id="puzzle-theme" value={theme} onChange={e=>changeFilters(e.target.value as Theme|'all',level)}><option value="all">All themes</option>{(Object.keys(themeInfo) as Theme[]).map(t=><option key={t} value={t}>{themeInfo[t].label}</option>)}</select>
            <label htmlFor="puzzle-level">Difficulty</label><select id="puzzle-level" value={level} onChange={e=>changeFilters(theme,e.target.value as Difficulty)}><option value="all">All levels</option><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select>
            <p>{pool.length} matching puzzles. Unsolved challenges are prioritized.</p><button type="button" className="orbit-cta orbit-cta--primary" onClick={next} disabled={!training||pool.length<2}>Next puzzle →</button>
          </>}
          <div className="puzzle-privacy"><strong>Your progress stays here.</strong><p>No account or live service required. Puzzle results are saved only in this browser and never affect your Elo.</p></div>
          <small>Curated from the <a href="https://database.lichess.org/#puzzles">Lichess open puzzle database</a> (CC0). Difficulty is based on the source puzzle rating, not a personal rating.</small>
        </aside>
      </div>
    </div>
  </main>;
}
