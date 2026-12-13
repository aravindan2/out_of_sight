import './RouteRehearsal.css'

export type RouteMode = 'virtual' | 'lower-manhattan' | 'physical'

type RouteHostModePickerProps = {
  value: RouteMode
  onChange: (mode: RouteMode) => void
  disabled?: boolean
}

/** Host setup choice; selecting the rehearsal does not imply a vetted physical route. */
export function RouteHostModePicker({ value, onChange, disabled = false }: RouteHostModePickerProps) {
  return (
    <fieldset className="route-rehearsal route-mode-picker" disabled={disabled}>
      <legend>Choose a game format</legend>
      <label className={`route-mode-option${value === 'virtual' ? ' is-selected' : ''}`}>
        <input
          type="radio"
          name="route-mode"
          value="virtual"
          checked={value === 'virtual'}
          onChange={() => onChange('virtual')}
        />
        <span className="route-mode-copy">
          <strong>Virtual room</strong>
          <small>Keep the current station-map game and room settings.</small>
        </span>
      </label>
      <label className={`route-mode-option${value === 'lower-manhattan' ? ' is-selected' : ''}`}>
        <input
          type="radio"
          name="route-mode"
          value="lower-manhattan"
          checked={value === 'lower-manhattan'}
          onChange={() => onChange('lower-manhattan')}
        />
        <span className="route-mode-copy">
          <strong>Lower Manhattan route rehearsal</strong>
          <small>Union Square start · one direct-play round · simulated check-ins.</small>
        </span>
      </label>
      <label className={`route-mode-option${value === 'physical' ? ' is-selected' : ''}`}>
        <input
          type="radio"
          name="route-mode"
          value="physical"
          checked={value === 'physical'}
          onChange={() => onChange('physical')}
        />
        <span className="route-mode-copy">
          <strong>Physical demo · simulated</strong>
          <small>Two players · station-to-station movement · no GPS.</small>
        </span>
      </label>
      {value === 'physical' && (
        <p className="route-rehearsal-notice" role="note">
          SIMULATION ONLY. This demo does not use GPS, verify a real location, or provide navigation.
        </p>
      )}
      {value === 'lower-manhattan' && (
        <p className="route-rehearsal-notice" role="note">
          Rehearsal/simulated only. No physical waypoint or meetup point has been vetted.
          Do not use this as real-world navigation.
        </p>
      )}
    </fieldset>
  )
}

export type RouteCluePreview = {
  id: string
  text: string
  candidateStations: readonly string[]
}

type RouteHiderClueChoiceProps = {
  options: readonly [RouteCluePreview, RouteCluePreview] | readonly RouteCluePreview[]
  selectedId: string
  onSelect: (id: string) => void
  onPublish: () => void
  secondsRemaining?: number
  disabled?: boolean
  pending?: boolean
}

/** Private hider decision UI. Candidate previews are never passed to the seeker component. */
export function RouteHiderClueChoice({
  options,
  selectedId,
  onSelect,
  onPublish,
  secondsRemaining,
  disabled = false,
  pending = false,
}: RouteHiderClueChoiceProps) {
  return (
    <section className="route-rehearsal route-clue-choice" aria-labelledby="route-clue-choice-title">
      <div className="route-panel-eyebrow">PRIVATE · HIDING</div>
      <h2 id="route-clue-choice-title">Choose the first clue</h2>
      <p>Both clues are truthful. Review how each one narrows the station board, then publish one.</p>
      {secondsRemaining !== undefined && (
        <p className="route-choice-timer" role="timer" aria-label={`${secondsRemaining} seconds to choose`}>
          Default clue publishes in <strong>{Math.max(0, secondsRemaining)}s</strong>
        </p>
      )}
      <div className="route-clue-options">
        {options.map((option, index) => (
          <label className={`route-clue-option${selectedId === option.id ? ' is-selected' : ''}`} key={option.id}>
            <input
              type="radio"
              name="route-clue-choice"
              value={option.id}
              checked={selectedId === option.id}
              disabled={disabled || pending}
              onChange={() => onSelect(option.id)}
            />
            <span className="route-clue-copy">
              <strong>{option.text}</strong>
              <small>{option.candidateStations.length} stations remain</small>
            </span>
            <span className="route-preview-label">PREVIEW {index + 1}</span>
            <ul className="route-preview-stations" aria-label={`Stations remaining with clue ${index + 1}`}>
              {option.candidateStations.map(station => <li key={station}>{station}</li>)}
            </ul>
          </label>
        ))}
      </div>
      <button
        type="button"
        className="primary-button route-publish-button"
        disabled={disabled || pending || !options.some(option => option.id === selectedId)}
        onClick={onPublish}
      >
        {pending ? 'PUBLISHING…' : 'PUBLISH SELECTED CLUE'}
      </button>
    </section>
  )
}

type RouteSeekerCluePanelProps =
  | { status: 'waiting'; clue?: never; remainingStations?: never }
  | { status: 'published'; clue: string; remainingStations: readonly string[] }

/** Public seeker panel. It accepts only the released clue and its candidate list. */
export function RouteSeekerCluePanel(props: RouteSeekerCluePanelProps) {
  if (props.status === 'waiting') {
    return (
      <section className="route-rehearsal route-seeker-clue" aria-labelledby="route-seeker-title" aria-live="polite">
        <div className="route-panel-eyebrow">LOWER MANHATTAN · SEEKER</div>
        <h2 id="route-seeker-title">Waiting for the first clue</h2>
        <p>The hider is choosing between two truthful clues. Their previews stay private until one is published.</p>
      </section>
    )
  }

  return (
    <section className="route-rehearsal route-seeker-clue" aria-labelledby="route-seeker-title" aria-live="polite">
      <div className="route-panel-eyebrow">PUBLISHED CLUE · LOWER MANHATTAN</div>
      <h2 id="route-seeker-title">{props.clue}</h2>
      <p>{props.remainingStations.length} stations remain. Check in and make a station guess whenever you’re ready.</p>
      <ul className="route-seeker-stations">
        {props.remainingStations.map(station => <li key={station}>{station}</li>)}
      </ul>
    </section>
  )
}
