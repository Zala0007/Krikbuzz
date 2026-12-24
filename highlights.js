import { infer } from './ai.js'
export async function inningsReport(env, s, rows) {
  const team = s.team ? 'Australia' : 'India'
  const best = [...s.players].sort((a, b) => b.runs - a.runs)[0]
  const boundaries = rows.filter((b) => b.result === 4 || b.result === 6)
  const totals = []
  for (const b of rows) totals[b.over - 1] = (totals[b.over - 1] || 0) + b.runs
  const peak = Math.max(...totals)
  const candidates = [
    best.name + ' scored ' + best.runs + ' from ' + best.balls + ' balls.',
    'Over ' +
      (totals.indexOf(peak) + 1) +
      ' was the most productive with ' +
      peak +
      ' runs.',
    boundaries.length +
      ' boundaries supplied ' +
      boundaries.reduce((n, b) => n + b.runs, 0) +
      ' runs.',
    team + ' scored at ' + s.rate + ' runs per over.',
  ]
  const wicket = rows.find((b) => b.result === 'W')
  if (wicket)
    candidates.push(
      wicket.bowler +
        ' made the first breakthrough, dismissing ' +
        wicket.batter +
        ' at ' +
        wicket.score.runs +
        '.',
    )
  const title =
    team +
    ' finished on ' +
    s.runs +
    ' for ' +
    s.wickets +
    ' in ' +
    s.overs +
    ' overs.'
  const result = s.team
    ? s.runs >= s.target
      ? 'Australia won with ' + (60 - s.legal) + ' balls left.'
      : s.runs === s.target - 1
        ? 'Scores level.'
        : 'India won by ' + (s.target - 1 - s.runs) + ' runs.'
    : 'Australia need ' + (s.runs + 1) + ' to win.'
  const response = await infer(
    env,
    'You are a cricket editor. Pick three different decisive highlights for this innings recap from the supplied facts. Return three zero-based indices in order, separated by commas only.',
    { title, result, candidates },
  )
  const selected = [
    ...new Set(
      [...(response.match(/\d+/g) || []), 0, 1, 2]
        .map(Number)
        .filter((i) => candidates[i]),
    ),
  ].slice(0, 3)
  return {
    type: 'summary',
    innings: s.innings,
    title,
    result,
    highlights: selected.map((i) => candidates[i]),
  }
}
