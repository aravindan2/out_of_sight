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
  canUseRooms: boolean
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
    <header className="topbar"><a className="brand"><span className="brand-mark">◉</span>OUT OF <b>SIGHT</b></a><span className="room-pill">{hostedMode?'ONLINE PLAY':'LOCAL · GUEST SESSION'}</span>{!hostedMode&&<button type="button" className="text-button" onClick={props.onSignOut}>SIGN OUT</button>}</header>
    <section className="home-layout">
      <section className="lobby">
        <div className="eyebrow">VIRTUAL NYC SUBWAY HIDE-AND-SEEK</div><h1>Play together.<br/>Stay out of sight.</h1>
        <p>Create a room for friends, or enter the six-character code from an invite. No location access is needed.</p>
        <form onSubmit={submitCreate}>
          <label htmlFor="guest-name">Guest name<input id="guest-name" value={props.name} onChange={event=>props.setName(event.target.value)} maxLength={24} required autoComplete="nickname"/></label>
          <button className="primary-button" disabled={!props.canUseRooms}>CREATE ROOM</button>
        </form>
        <form className="home-join" onSubmit={submitJoin}>
          <label htmlFor="home-room-code">Have an invite code?</label>
          <div className="join-row">
            <input id="home-room-code" aria-label="Room code" placeholder="6-character code" value={props.code} onChange={event=>props.setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6))} maxLength={6} pattern="[A-Z0-9]{6}" required autoCapitalize="characters" spellCheck={false}/>
            <button className="secondary-button join-button" disabled={!props.canUseRooms||props.code.length!==6}>JOIN</button>
          </div>
        </form>
        {props.notice&&<p role="alert">{props.notice}</p>}
        <div className="home-practice"><h2>New to the game?</h2><p>Try a short guided round on your own.</p><button type="button" className="secondary-button" onClick={props.onPractice}>GUIDED PRACTICE</button></div>
      </section>
      <section className="home-rooms"><div className="eyebrow">YOUR ROOMS</div><h2>Rejoin a game</h2>
        {props.rooms.length?props.rooms.map(room=><article className="home-room" key={room.code}><div><b>ROOM {room.code}</b><small>{room.phase} · {room.role}{room.host?' · host':''}</small></div><button type="button" className="secondary-button" onClick={()=>props.onRejoin(room.code)}>REJOIN</button></article>):<p>No saved rooms yet. Create a room or join with a code.</p>}
        {hostedMode&&<HostedAuth roomCount={props.rooms.length} onSignOut={props.onSignOut}/>}
        <details className="home-location"><summary>Location settings</summary><LocationOptIn/></details>
      </section>
    </section>
  </main>
}
