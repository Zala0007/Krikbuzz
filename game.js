export const buckets = ['0-5', '6-10', '11+']
export const teams = [
  [
    'R. Sharma',
    'S. Gill',
    'V. Kohli',
    'S. Yadav',
    'H. Pandya',
    'R. Pant',
    'R. Jadeja',
    'A. Patel',
    'K. Yadav',
    'J. Bumrah',
    'M. Siraj',
  ],
  [
    'T. Head',
    'M. Marsh',
    'S. Smith',
    'G. Maxwell',
    'J. Inglis',
    'T. David',
    'M. Stoinis',
    'P. Cummins',
    'M. Starc',
    'A. Zampa',
    'J. Hazlewood',
  ],
]
export function start(innings = 1, seq = 0, target = null) {
  return {
    innings,
    seq,
    target,
    team: (innings - 1) % 2,
    runs: 0,
    wickets: 0,
    legal: 0,
    rate: '0.00',
    overs: '0.0',
    strike: 0,
    partner: 1,
    players: teams[(innings - 1) % 2].map((name) => ({
      name,
      runs: 0,
      balls: 0,
    })),
    recent: [],
    overRuns: 0,
    ended: false,
  }
}
export function next(s) {
  return s.ended
    ? { innings: s.innings + 1, over: 1 }
    : { innings: s.innings, over: (s.recent.at(-1)?.over || 0) + 1 }
}
export function points(total, bucket) {
  const distance = Math.abs(
    (total <= 5 ? 0 : total <= 10 ? 1 : 2) - buckets.indexOf(bucket),
  )
  return [10, 3, 0][distance]
}
const outcomes = [
  0,
  0,
  0,
  0,
  0,
  1,
  1,
  1,
  1,
  1,
  1,
  2,
  2,
  3,
  4,
  4,
  4,
  6,
  'W',
  'Wd',
  'Nb',
]
export function deliver(
  s,
  result = outcomes[Math.floor(Math.random() * outcomes.length)],
) {
  if (s.ended) s = start(s.innings + 1, s.seq, s.team ? null : s.runs + 1)
  const over = Math.floor(s.legal / 6) + 1,
    ball = (s.legal % 6) + 1
  const batter = s.players[s.strike],
    bowler = teams[1 - s.team][10 - ((over - 1) % 4)]
  const legal = !['Wd', 'Nb'].includes(result),
    runs = legal ? Number(result) || 0 : 1
  if (ball === 1 && s.recent.at(-1)?.over !== over) {
    s.recent = []
    s.overRuns = 0
  }
  s.seq++
  s.runs += runs
  s.overRuns += runs
  s.recent.push({ result, over })
  if (legal) {
    s.legal++
    batter.balls++
    batter.runs += runs
    if (result === 'W') {
      batter.out = true
      s.wickets++
      if (s.wickets < 10) s.strike = s.wickets + 1
    }
    if ((runs % 2 === 1) !== (ball === 6))
      [s.strike, s.partner] = [s.partner, s.strike]
  }
  s.overs = Math.floor(s.legal / 6) + '.' + (s.legal % 6)
  s.rate = s.legal ? ((6 * s.runs) / s.legal).toFixed(2) : '0.00'
  s.ended =
    s.legal === 60 || s.wickets === 10 || !!(s.target && s.runs >= s.target)
  const label =
    {
      W: 'Out!',
      Wd: 'Wide, one extra.',
      Nb: 'No ball, one extra.',
      0: 'Dot ball.',
      4: 'Four!',
      6: 'Six!',
    }[result] || runs + ' run' + (runs === 1 ? '.' : 's.')
  const detail = {
    0: 'No change to the score.',
    1: 'The batters cross.',
    2: 'A pair for ' + batter.name + '.',
    3: 'Three added to the total.',
    4: 'A boundary for ' + batter.name + '.',
    6: 'All the way for six.',
    W: batter.name + ' has to go.',
    Wd: 'Another delivery to come.',
    Nb: 'Another delivery to come.',
  }[result]
  return {
    type: 'ball',
    seq: s.seq,
    innings: s.innings,
    over,
    ball,
    result,
    runs,
    legal,
    batter: batter.name,
    bowler,
    label,
    commentary: label + ' ' + detail,
    score: s,
    time: Date.now(),
  }
}
