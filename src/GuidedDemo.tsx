import { ArrowLeft, ArrowRight, RotateCcw, X } from 'lucide-react'
import { useState } from 'react'
import './GuidedDemo.css'

type Step = {
  title: string
  phase: string
  detail: string
  hider: string
  seeker: string
  focus?: string
  candidates?: string[]
  clue?: { text: string; before: number; after: number }
  result?: string
  action?: string
  interaction?: 'guess' | 'capture'
  standings?: { player: string; rounds: string; longest: string; result: string }[]
}

const stationNames: Record<string, string> = {
  '602': '14 St–Union Sq',
  '327': 'Chambers St (1/2/3)',
  '624': 'Chambers St/WTC',
  '628': 'Fulton St',
  '413': 'Wall St (4/5)',
  '329': 'Rector St (1)',
  '333': 'Wall St (2/3)',
  '107': 'Broad St',
  '414': 'Bowling Green',
}

const steps: Step[] = [
  {
    title: 'Start at the same station', phase: 'Round 1 · Start',
    detail: 'Maya and Jordan both tap Ready at Union Square. The host starts one clock for both players.',
    hider: 'Maya · Hider\nTravel to a station and lock it before the hiding deadline.',
    seeker: 'Jordan · Seeker\nTravel now. Questions and guesses open after the hider locks.',
    focus: '602',
    action: 'Start together',
  },
  {
    title: 'Travel, then lock', phase: 'Round 1 · Travel',
    detail: 'A simulated trip takes 30 seconds. Maya arrives and locks privately. Jordan arrives at Bowling Green, ready to ask a question.',
    hider: 'Maya · Private view\nArrived at Wall St (4/5) → Lock station.',
    seeker: 'Jordan · Seeker\nArrived at Bowling Green. The app only says “Hider locked.”',
    focus: '414',
    result: 'The seeker cannot see the hider’s station or movement.',
    action: 'Ask Radar · 500 m',
  },
  {
    title: 'Use a clue to narrow the map', phase: 'Round 1 · Deduction',
    detail: 'Jordan asks a 500 m radar question from Bowling Green. The app answers without sharing the exact distance or hiding station.',
    hider: 'Maya · Hider\nSee the published answer and how many stations still fit.',
    seeker: 'Jordan · Seeker\nChambers St (1/2/3) is ruled out. Seven station zones still fit.',
    focus: '414', candidates: ['624', '628', '413', '329', '333', '107', '414'],
    clue: { text: 'Yes — within 500 m of Bowling Green.', before: 8, after: 7 },
    action: 'Choose a station to guess',
  },
  {
    title: 'Where would you look?', phase: 'Round 1 · Guess',
    detail: 'The radar leaves several stations possible. Pick one to simulate a check-in, then decide whether to spend a guess.',
    hider: 'Maya · Hider\nWaiting for a guess. Her station is still private.',
    seeker: 'Jordan · Seeker\nCheck-in is free. Only submitting a guess spends one.',
    focus: '414', candidates: ['624', '628', '413', '329', '333', '107', '414'],
    interaction: 'guess',
  },
  {
    title: 'Confirm the catch', phase: 'Round 1 · Capture',
    detail: 'Wall St (4/5) was correct. Use the sample code from the hider’s view to send a capture request, then confirm as the hider.',
    hider: 'Maya · Hider\nShare this sample code: 482193.',
    seeker: 'Jordan · Seeker\nA correct guess reveals the station. The round needs mutual confirmation.',
    focus: '413', interaction: 'capture',
  },
  {
    title: 'Swap roles and play again', phase: 'Round 2 · Role swap',
    detail: 'The host starts the next turn in the same room. The players return to Union Square, tap Ready, and start with fresh guesses and clues.',
    hider: 'Jordan · Hider\nTravel to Bowling Green and lock it privately.',
    seeker: 'Maya · Seeker\nCheck in, ask a clue, then guess Bowling Green after arriving.',
    focus: '602', result: 'Roles swapped · same room, fresh round',
    action: 'See Round 2 results',
  },
  {
    title: 'Review the final standings', phase: 'Session complete',
    detail: 'Maya guesses correctly and Jordan confirms the second catch. Hiding time runs from station lock to confirmed capture; travel before locking does not count.',
    hider: 'Jordan · Hider\nConfirmed the second catch.',
    seeker: 'Maya · Seeker\nOne guess used in Round 2.',
    result: 'Two rounds complete',
    standings: [
      { player: 'Maya', rounds: '1', longest: '1m', result: '1 guess' },
      { player: 'Jordan', rounds: '1', longest: '30s', result: '1 guess' },
    ],
  },
]

const nodes = [
  { id: '602', x: 32, y: 96 },
  { id: '327', x: 160, y: 42 },
  { id: '624', x: 160, y: 145 },
  { id: '628', x: 290, y: 96 },
  { id: '413', x: 420, y: 42 },
  { id: '329', x: 420, y: 145 },
  { id: '333', x: 545, y: 42 },
  { id: '107', x: 545, y: 145 },
  { id: '414', x: 660, y: 96 },
]
const edges = [['602', '624'], ['602', '628'], ['602', '413'], ['602', '414'], ['327', '624'], ['327', '628'], ['327', '329'], ['327', '333'], ['624', '628'], ['624', '333'], ['628', '413'], ['628', '333'], ['628', '107'], ['628', '414'], ['413', '414']]

function StationDiagram({ focus, candidates = [] }: { focus?: string; candidates?: string[] }) {
  const byId = new Map(nodes.map(node => [node.id, node]))
  const possible = new Set(candidates)
  return <div className="guided-diagram-wrap">
    <svg className="guided-diagram" viewBox="0 0 700 190" role="img" aria-label="Schematic demo station board; not a navigation map">
      {edges.map(([from, to]) => {
        const a = byId.get(from)!, b = byId.get(to)!
        return <line key={`${from}-${to}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
      })}
      {nodes.map(node => <g key={node.id} className={`${node.id === focus ? 'is-focused' : ''} ${possible.has(node.id) ? 'is-candidate' : ''} ${candidates.length && node.id !== '602' && !possible.has(node.id) ? 'is-excluded' : ''}`}>
        <circle cx={node.x} cy={node.y} r={node.id === focus ? 10 : 7} />
        <text x={node.x} y={node.y + 26} textAnchor="middle">{stationNames[node.id]}</text>
      </g>)}
    </svg>
    <small>{focus && <>Highlighted: {stationNames[focus]} · </>}Simulated map</small>
  </div>
}

export default function GuidedDemo({ onExit }: { onExit: () => void }) {
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState('')
  const [checkedIn, setCheckedIn] = useState('')
  const [wrongGuesses, setWrongGuesses] = useState(0)
  const [guessPaused, setGuessPaused] = useState(false)
  const [code, setCode] = useState('')
  const [captureRequested, setCaptureRequested] = useState(false)
  const step = steps[index]
  const advance = () => setIndex(value => Math.min(steps.length - 1, value + 1))
  const restart = () => {
    setIndex(0); setSelected(''); setCheckedIn(''); setWrongGuesses(0)
    setGuessPaused(false); setCode(''); setCaptureRequested(false)
  }
  const submitGuess = () => {
    if (!selected || checkedIn !== selected || guessPaused || wrongGuesses >= 3) return
    if (selected === '413') advance()
    else { setWrongGuesses(value => value + 1); setGuessPaused(true) }
  }
  return <main className="guided-demo app-shell">
    <header className="topbar">
      <button type="button" className="brand" onClick={onExit}><span className="brand-mark">◉</span>OUT OF <b>SIGHT</b></button>
      <span className="guided-demo-badge">SIMULATION · NO SIGN-IN</span>
      <button type="button" className="secondary-button" onClick={onExit}><X size={14}/> HOME</button>
    </header>
    <section className="guided-demo-shell" aria-labelledby="guided-title">
      <div className="guided-demo-head">
        <div>
          <div className="guided-phase">{step.phase}</div>
          <h1 id="guided-title" aria-live="polite">{step.title}</h1>
          <p>{step.detail}</p>
        </div>
        <div className="guided-progress" role="status" aria-live="polite">
          <b>STEP {index + 1} / {steps.length}</b>
          <progress value={index + 1} max={steps.length} aria-label={`Step ${index + 1} of ${steps.length}`} />
        </div>
      </div>
       {step.focus && <StationDiagram focus={step.interaction === 'guess' ? selected || step.focus : step.focus} candidates={step.candidates}/>}
      {step.clue && <section className="guided-clue" aria-label="Published example clue">
        <div className="eyebrow">PUBLISHED RADAR CLUE</div>
        <p>“{step.clue.text}”</p>
        <b>{step.clue.before} candidates <span aria-hidden="true">→</span> {step.clue.after} candidates</b>
        {step.candidates && <ul aria-label="Remaining candidate stations">{step.candidates.map(id => <li key={id}>{stationNames[id]}</li>)}</ul>}
      </section>}
      <div className="guided-views">
        <article className="guided-player-view hider-view">
          <div className="eyebrow">HIDER VIEW</div>
          <p>{step.hider}</p>
        </article>
        <article className="guided-player-view seeker-view">
          <div className="eyebrow">SEEKER VIEW</div>
          <p>{step.seeker}</p>
        </article>
      </div>
       {step.result && <div className="guided-result" role="status">{step.result}</div>}
       {step.interaction === 'guess' && <section className="phase-action guided-interaction" aria-labelledby="demo-guess-title">
         <h2 id="demo-guess-title">Guess a station · {3 - wrongGuesses}/3 left</h2>
         {wrongGuesses === 3 ? <p role="status">All three guesses used. Restart the demo to try a different station.</p> : <>
           <label htmlFor="demo-station">Station</label>
           <select id="demo-station" value={selected} onChange={event=>setSelected(event.target.value)}>
             <option value="">Choose a station</option>
             {step.candidates?.map(id=><option key={id} value={id}>{stationNames[id]}</option>)}
           </select>
           <button className="secondary-button" disabled={!selected || checkedIn === selected} onClick={()=>setCheckedIn(selected)}>Check in</button>
           {checkedIn === selected && selected && <p role="status">Checked in at {stationNames[selected]}.</p>}
           {guessPaused ? <><p role="status">Not the hiding station. Live play pauses guesses for 15 seconds.</p>
             <button className="secondary-button" onClick={()=>setGuessPaused(false)}>Skip demo wait</button></>
             : <button className="primary-button" disabled={!selected || checkedIn !== selected} onClick={submitGuess}>Submit guess</button>}
         </>}
       </section>}
       {step.interaction === 'capture' && <section className="phase-action guided-interaction" aria-label="Sample capture">
         {!captureRequested ? <>
           <label htmlFor="demo-capture-code">Capture code</label>
           <input id="demo-capture-code" inputMode="numeric" maxLength={6} value={code} onChange={event=>setCode(event.target.value.replace(/\D/g,''))}/>
           <button className="primary-button" disabled={code !== '482193'} onClick={()=>setCaptureRequested(true)}>Request capture</button>
         </> : <>
           <p role="status">Capture requested. Switch to the hider’s action to finish.</p>
           <button className="primary-button" onClick={advance}>Confirm as hider</button>
         </>}
       </section>}
      {step.standings && <table className="guided-standings">
        <caption>Sample standings</caption>
        <thead><tr><th>Player</th><th>Hiding turns</th><th>Longest hide</th><th>Guesses made</th></tr></thead>
        <tbody>{step.standings.map(row=><tr key={row.player}><th scope="row">{row.player}</th><td>{row.rounds}</td><td>{row.longest}</td><td>{row.player==='Jordan'&&wrongGuesses?`${wrongGuesses+1} guesses`:row.result}</td></tr>)}</tbody>
      </table>}
      <p className="guided-disclaimer">Example only. No room is created.</p>
      <nav className="guided-controls" aria-label="Guided demo controls">
        <button type="button" className="secondary-button" disabled={index === 0} onClick={() => setIndex(value => Math.max(0, value - 1))}>
          <ArrowLeft size={15}/> BACK
        </button>
         <button type="button" className="text-button" onClick={restart}><RotateCcw size={14}/> RESTART</button>
         {step.action && <button type="button" className="primary-button" onClick={advance}>
           {step.action} <ArrowRight size={15}/>
         </button>}
      </nav>
    </section>
  </main>
}
