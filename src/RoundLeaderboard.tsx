type RoundStats = {
  hiderId: string
  outcome: string
  score: number | null
  guessesUsed?: number
  guessesByPlayer?: Record<string, number>
}

type PlayerStanding = { playerId: string; name: string; rounds: number; total: number }

function timeLabel(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const remainder = Math.round((seconds - minutes * 60) * 10) / 10
  return minutes ? `${minutes}m ${remainder}s` : `${remainder}s`
}

export default function RoundLeaderboard({ players, rounds }: {
  players: PlayerStanding[]
  rounds: RoundStats[]
}) {
  const rankedRounds = rounds.filter(round => round.outcome !== 'void')
  const hasGuessBreakdown = rankedRounds.every(round =>
    round.guessesUsed !== undefined &&
    Object.values(round.guessesByPlayer ?? {}).reduce((sum, count) => sum + count, 0) === round.guessesUsed,
  )
  const rows = players.map(player => {
    const times = rankedRounds
      .filter(round => round.hiderId === player.playerId && round.score !== null)
      .map(round => round.score!)
    return {
      ...player,
      best: times.length ? Math.max(...times) : null,
      guesses: rankedRounds.reduce((sum, round) => sum + (round.guessesByPlayer?.[player.playerId] ?? 0), 0),
    }
  }).sort((a, b) => (b.best ?? -1) - (a.best ?? -1) || a.name.localeCompare(b.name))

  return <section className="round-leaderboard" aria-labelledby="leaderboard-heading">
    <h3 id="leaderboard-heading">Room standings</h3>
    <p>Ranked by longest hiding time in one round. Ties share a rank. Void rounds don’t count.</p>
    <table>
      <thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">Longest hide</th><th scope="col">Total time</th><th scope="col">Guesses</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.playerId}>
        <td>{row.best === null ? '—' : rows.findIndex(other => other.best === row.best) + 1}</td>
        <th scope="row">{row.name}</th>
        <td>{row.best === null ? '—' : timeLabel(row.best)}</td>
        <td>{row.rounds ? timeLabel(row.total) : '—'}</td>
        <td>{hasGuessBreakdown ? row.guesses : '—'}</td>
      </tr>)}</tbody>
    </table>
    {!hasGuessBreakdown && <small>Some earlier rounds didn’t record who made each guess.</small>}
  </section>
}
