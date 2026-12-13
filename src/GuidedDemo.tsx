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
    title: 'Both players start together',
    phase: 'READY · SHARED START',
    detail: 'Maya and Jordan are ready at Union Square. The host starts the same room and the same round clock for both players.',
    hider: 'Maya · HIDER\nReady at 14 St–Union Sq',
    seeker: 'Jordan · SEEKER\nReady at 14 St–Union Sq',
    focus: '602',
  },
  {
    title: 'The hider makes a timed move',
    phase: 'ROUND 1 · HIDING',
    detail: 'Maya moves along the demo station graph. Each simulated connection takes 30 seconds; this schematic is not a real route or navigation aid.',
    hider: 'Maya · HIDING\nMoving toward Chambers St',
    seeker: 'Jordan · SEEKER\nStill at the shared start. No hider location feed.',
    focus: '327',
  },
  {
    title: 'Maya locks her station privately',
    phase: 'ROUND 1 · HIDING STATION LOCKED',
    detail: 'Maya locks Chambers St (1/2/3). The hider sees the lock; the seeker sees only that the hider is hidden.',
    hider: 'PRIVATE HIDING VIEW\nLocked at Chambers St (1/2/3)',
    seeker: 'HIDER LOCKED IN\nTarget and hider position remain hidden.',
    focus: '327',
  },
  {
    title: 'A truthful radar clue narrows the board',
    phase: 'ROUND 1 · SEEKING',
    detail: 'Jordan asks the server for a 500 m radar clue from Chambers St. The example answer is true for this sample target and leaves it among six candidates.',
    hider: 'Maya · HIDING\nThe seeker received one clue. No live seeker location.',
    seeker: 'Jordan · SEEKER\n“Within 0.5 km of Chambers St (1/2/3).”',
    focus: '327',
    candidates: ['327', '624', '628', '413', '329', '333'],
    clue: { text: 'Yes — within 0.5 km of Chambers St (1/2/3).', before: 8, after: 6 },
  },
  {
    title: 'The seeker arrives and checks in',
    phase: 'ROUND 1 · SIMULATED ARRIVAL',
    detail: 'Jordan travels to Chambers St and arrives after the demo countdown. This is a simulated player check-in, not GPS verification.',
    hider: 'Maya · HIDING\nHer station stays private.',
    seeker: 'Jordan · SEEKER\nArrived at Chambers St (1/2/3) · check-in confirmed',
    focus: '327',
    candidates: ['327', '624', '628', '413', '329', '333'],
    clue: { text: 'Yes — within 0.5 km of Chambers St (1/2/3).', before: 8, after: 6 },
  },
  {
    title: 'Guess, meet, and confirm together',
    phase: 'ROUND 1 · CAPTURE',
    detail: 'Jordan guesses Chambers St. The hider shares a short-lived code in person; both players confirm the meetup to complete the capture.',
    hider: 'Maya · HIDING\nConfirms the capture only after the meetup.',
    seeker: 'Jordan · SEEKER\nCorrect station guess · capture request sent',
    focus: '327',
    result: 'CAPTURE CONFIRMED · ROUND 1 COMPLETE',
  },
  {
    title: 'Review Round 1 and rotate roles',
    phase: 'ROUND 1 · RESULTS',
    detail: 'The host starts Round 2 in the same room. Maya and Jordan swap roles; the next round begins from the shared Union Square start.',
    hider: 'Maya · SEEKER\nRound 1 hider becomes seeker.',
    seeker: 'Jordan · HIDER\nRound 1 seeker becomes hider.',
    focus: '602',
    result: 'SAME ROOM · ROLES SWAPPED',
  },
  {
    title: 'Round 2 starts at the same station',
    phase: 'ROUND 2 · READY',
    detail: 'Both players confirm readiness again. Jordan is now the hider and Maya is the seeker.',
    hider: 'Jordan · HIDER\nReady at 14 St–Union Sq',
    seeker: 'Maya · SEEKER\nReady at 14 St–Union Sq',
    focus: '602',
  },
  {
    title: 'Round 2 ends with a second capture',
    phase: 'ROUND 2 · CAPTURE',
    detail: 'Jordan makes a simulated move to Bowling Green and locks privately. Maya arrives, checks in, guesses correctly, and both players confirm the capture.',
    hider: 'Jordan · HIDING\nShares the code after the correct guess.',
    seeker: 'Maya · SEEKER\nSimulated arrival · correct guess · mutual confirmation',
    focus: '414',
    result: 'CAPTURE CONFIRMED · ROUND 2 COMPLETE',
  },
  {
    title: 'The host sees the room standings',
    phase: 'SESSION · COMPLETE',
    detail: 'Both rounds are complete. The leaderboard shows each player’s results; this guided walkthrough is read-only and does not create a room or record scores.',
    hider: 'Maya\n1 round as hider · capture confirmed',
    seeker: 'Jordan\n1 round as hider · capture confirmed',
    focus: '414',
    standings: [
      { player: 'Maya', rounds: '1 as hider', longest: '60s', result: 'Capture confirmed' },
      { player: 'Jordan', rounds: '1 as hider', longest: '30s', result: 'Capture confirmed' },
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
      {nodes.map(node => <g key={node.id} className={`${node.id === focus ? 'is-focused' : ''} ${possible.has(node.id) ? 'is-candidate' : ''}`}>
        <circle cx={node.x} cy={node.y} r={node.id === focus ? 10 : 7} />
        <text x={node.x} y={node.y + 26} textAnchor="middle">{stationNames[node.id]}</text>
      </g>)}
    </svg>
    <small>Schematic demo board · simulated connections only · not for navigation</small>
  </div>
}

export default function GuidedDemo({ onExit }: { onExit: () => void }) {
  const [index, setIndex] = useState(0)
  const step = steps[index]
  return <main className="guided-demo app-shell">
    <header className="topbar">
      <button type="button" className="brand" onClick={onExit}><span className="brand-mark">◉</span>OUT OF <b>SIGHT</b></button>
      <span className="guided-demo-badge">READ-ONLY · NO ROOM OR SIGN-IN REQUIRED</span>
      <button type="button" className="secondary-button" onClick={onExit}><X size={14}/> HOME</button>
    </header>
    <section className="guided-demo-shell" aria-labelledby="guided-title">
      <div className="guided-demo-head">
        <div>
          <div className="eyebrow">GUIDED PHYSICAL DEMO · SIMULATION ONLY</div>
          <h1 id="guided-title" aria-live="polite">{step.title}</h1>
          <p>{step.detail}</p>
        </div>
        <div className="guided-progress" role="status" aria-live="polite">
          <b>STEP {index + 1} / {steps.length}</b>
          <progress value={index + 1} max={steps.length} aria-label={`Step ${index + 1} of ${steps.length}`} />
        </div>
      </div>
      <div className="guided-phase">{step.phase}</div>
      <StationDiagram focus={step.focus} candidates={step.candidates}/>
      {step.clue && <section className="guided-clue" aria-label="Published example clue">
        <div className="eyebrow">PUBLISHED RADAR CLUE</div>
        <p>“{step.clue.text}”</p>
        <b>{step.clue.before} candidates <span aria-hidden="true">→</span> {step.clue.after} candidates</b>
        {step.candidates && <ul aria-label="Remaining candidate stations">{step.candidates.map(id => <li key={id}>{stationNames[id]}</li>)}</ul>}
      </section>}
      <div className="guided-views">
        <article className="guided-player-view hider-view">
          <div className="eyebrow">HIDER VIEW · PRIVATE TO THIS ROLE</div>
          <p>{step.hider}</p>
        </article>
        <article className="guided-player-view seeker-view">
          <div className="eyebrow">SEEKER VIEW · TARGET STAYS HIDDEN</div>
          <p>{step.seeker}</p>
        </article>
      </div>
      {step.result && <div className="guided-result" role="status">{step.result}</div>}
      {step.standings && <table className="guided-standings">
        <caption>Sample standings · two simulated captures</caption>
        <thead><tr><th>Player</th><th>Hiding turns</th><th>Longest hide</th><th>Result</th></tr></thead>
        <tbody>{step.standings.map(row=><tr key={row.player}><th scope="row">{row.player}</th><td>{row.rounds}</td><td>{row.longest}</td><td>{row.result}</td></tr>)}</tbody>
      </table>}
      <p className="guided-disclaimer">Every position and check-in here is simulated. No GPS, real-world route, payment, or multiplayer room is used.</p>
      <nav className="guided-controls" aria-label="Guided demo controls">
        <button type="button" className="secondary-button" disabled={index === 0} onClick={() => setIndex(value => Math.max(0, value - 1))}>
          <ArrowLeft size={15}/> BACK
        </button>
        <button type="button" className="text-button" onClick={() => setIndex(0)}><RotateCcw size={14}/> RESTART</button>
        <button type="button" className="primary-button" disabled={index === steps.length - 1} onClick={() => setIndex(value => Math.min(steps.length - 1, value + 1))}>
          {index === steps.length - 1 ? 'FINISHED' : 'NEXT'} <ArrowRight size={15}/>
        </button>
      </nav>
    </section>
  </main>
}
