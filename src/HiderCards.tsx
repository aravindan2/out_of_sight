import { useState } from 'react'

const description: Record<string, string> = {
  'Signal Jam': 'Pause all seeker questions.',
  'Short Range': 'Limit Radar to 500 m or 1 km for two minutes.',
  'Time Toll': 'Add 30 seconds to the shared question cooldown.',
  'Line Lock': 'Block Transit questions for 90 seconds.',
  'Second Chance': 'Trade this card for two draws and keep one.',
}

export default function HiderCards({ hand, offer, blocked, pending, command }: {
  hand: string[]
  offer?: string[]
  blocked: boolean
  pending: boolean
  command: (type: string, payload: Record<string, unknown>) => Promise<void>
}) {
  const [discard, setDiscard] = useState('')
  const discardNeeded = hand.length >= 3
  return <section className="phase-action" aria-label="Private hider cards">
    <h2>Your cards <small>· {hand.length}/3</small></h2>
    {hand.length === 0 && <p>Earn cards when seekers ask questions.</p>}
    {[...new Set(hand)].map(card => <div key={card}>
      <button className="secondary-button" disabled={pending || (blocked && card !== 'Second Chance')} onClick={() => void command('play-card', { card })}>
        Play {card}{hand.filter(value => value === card).length > 1 && <> ×{hand.filter(value => value === card).length}</>}
      </button>
      <p>{description[card]}</p>
    </div>)}
    {blocked && <p>One curse is active. Wait for it to expire before playing another.</p>}
    {!!offer?.length && <div className="latest-clue">
      <h3>Choose a card to keep</h3>
      {discardNeeded && <label>Discard from your hand <select value={discard} onChange={event=>setDiscard(event.target.value)}>
        <option value="">Choose a card</option>
        {[...new Set(hand)].map(card => <option key={card}>{card}</option>)}
      </select></label>}
      {offer.map((card,index) => <button className="secondary-button" key={index} disabled={pending || (discardNeeded && !hand.includes(discard))} onClick={() => void command('resolve-card-draw', { keep: String(index), ...(discardNeeded ? { discard } : {}) })}>Keep {card}</button>)}
      <button className="text-button" disabled={pending} onClick={() => void command('resolve-card-draw', { keep: 'skip' })}>Pass on this draw</button>
    </div>}
  </section>
}
