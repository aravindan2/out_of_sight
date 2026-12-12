import type { FormEvent } from 'react'
import HostedAuth from './HostedAuth'
import LocationOptIn from './LocationOptIn'
import { hostedMode } from './api'

type Membership = { code: string; phase: string; role: string; host: boolean }

type Props = {
  name: string
  setName: (name: string) => void
  code: string
  setCode: (code: string) => void
  rooms: Membership[]
  notice: string
  sessionToken: string
  onCreate: () => void
  onJoin: () => void
  onRejoin: (code: string) => void
  onSignOut: () => void
  onPractice: () => void
}

export default function GuestHome(props: Props) {
  const submitCreate = (event: FormEvent) => { event.preventDefault(); props.onCreate() }
  const submitJoin = (event: FormEvent) => { event.preventDefault(); props.onJoin() }

  return <main className="app-shell">
    <header className="topbar"><a className="brand"><span className="brand-mark">◉</span>OUT OF <b>SIGHT</b></a><span className="room-pill">{hostedMode?'HOSTED · GUEST SESSION':'LOCAL · GUEST SESSION'}</span>{!hostedMode&&<button type="button" className="text-button" onClick={props.onSignOut}>SIGN OUT</button>}</header>
    <section className="home-layout">
      <section className="lobby">
        <div className="eyebrow">A CITYWIDE DEDUCTION GAME</div><h1>Play together.<br/>Stay out of sight.</h1>
        <p>{hostedMode?'Continue as a hosted guest, or optionally link a Google identity.':'Continue as a local guest. Your browser stores a durable session key so you can return to rooms on this server.'}</p>
        <form onSubmit={submitCreate}>
          <label htmlFor="guest-name">Guest name<input id="guest-name" value={props.name} onChange={event=>props.setName(event.target.value)} maxLength={24} required autoComplete="nickname"/></label>
          <button className="primary-button" disabled={!props.sessionToken}>CREATE ROOM</button>
        </form>
        <form className="join-row" onSubmit={submitJoin}>
          <input aria-label="Room code" placeholder="6-character room code" value={props.code} onChange={event=>props.setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6))} maxLength={6} pattern="[A-Z0-9]{6}" required autoCapitalize="characters"/>
          <button className="secondary-button" disabled={!props.sessionToken||props.code.length!==6}>JOIN</button>
        </form>
        <button type="button" className="secondary-button" onClick={props.onPractice}>GUIDED PRACTICE</button>
        {props.notice&&<p role="alert">{props.notice}</p>}
        <small>{hostedMode?'Guest access uses a Supabase anonymous session.':'No cloud account · room and guest session data stays on this server'}</small>
      </section>
      <section className="home-rooms">{hostedMode&&<HostedAuth roomCount={props.rooms.length} onSignOut={props.onSignOut}/>}<LocationOptIn/><div className="eyebrow">YOUR ROOMS</div><h2>Rejoin a game</h2>
        {props.rooms.length?props.rooms.map(room=><article className="home-room" key={room.code}><div><b>ROOM {room.code}</b><small>{room.phase} · {room.role}{room.host?' · host':''}</small></div><button type="button" className="secondary-button" onClick={()=>props.onRejoin(room.code)}>REJOIN</button></article>):<p>No saved rooms yet. Create a room or join with a code.</p>}
      </section>
    </section>
  </main>
}
