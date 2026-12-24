import { teams } from './game.js'
const refused = 'I can’t answer that from the recorded deliveries.'
const names = ['India', 'Australia']
const total = (rows) => rows.reduce((sum, b) => sum + b.runs, 0)
const count = (rows, value) => rows.filter((b) => b.result === value).length
const legal = (rows) => rows.filter((b) => b.legal).length
const rate = (runs, balls, base = 6) =>
  balls ? ((runs * base) / balls).toFixed(2) : 'unavailable'
const plural = (n, word, many = word + 's') => n + ' ' + (n === 1 ? word : many)
function breakdown(rows) {
  const fours = count(rows, 4),
    sixes = count(rows, 6)
  return (
    [
      plural(total(rows), 'run'),
      plural(count(rows, 'W'), 'wicket'),
      plural(fours + sixes, 'boundary', 'boundaries') +
        ' (' +
        plural(fours, 'four') +
        ' and ' +
        plural(sixes, 'six', 'sixes') +
        ')',
      plural(count(rows, 0), 'dot ball'),
    ].join(', ') +
    ' and ' +
    plural(rows.filter((b) => !b.legal).length, 'extra') +
    '.'
  )
}
function leaders(list, value) {
  if (!list.length) return ''
  const max = Math.max(...list.map(value))
  return list
    .filter((p) => value(p) === max)
    .map((p) => p.name)
    .join(' and ')
}
function factsFor(s, rows, q) {
  const facts = {}
  const team = names[s.team],
    last = rows.at(-1)
  const players = s.players.filter((p) => p.balls)
  const top = [...players].sort((a, b) => b.runs - a.runs)[0]
  const current = s.players[s.strike],
    partner = s.players[s.partner]
  facts.score =
    team +
    ' have ' +
    s.runs +
    ' for ' +
    s.wickets +
    ' after ' +
    s.overs +
    ' overs.'
  facts.rate = team + '’s run rate is ' + s.rate + ' per over.'
  facts.format =
    'India bat first and Australia chase in this simulated 10-over game. Each side has 60 legal balls or 10 wickets.'
  facts.remaining =
    (s.ended ? 0 : 60 - s.legal) +
    ' legal balls remaining and ' +
    (10 - s.wickets) +
    ' wickets in hand.'
  facts.top = top
    ? top.name + ' leads with ' + top.runs + ' off ' + top.balls + ' balls.'
    : 'No legal deliveries yet.'
  facts.target = s.target
    ? 'The target is ' +
      s.target +
      '. ' +
      (s.ended
        ? s.runs >= s.target
          ? 'Australia won.'
          : s.runs === s.target - 1
            ? 'The match was tied.'
            : 'India won.'
        : 'Australia need ' +
          (s.target - s.runs) +
          ' from ' +
          (60 - s.legal) +
          ' balls, a required rate of ' +
          rate(s.target - s.runs, 60 - s.legal) +
          '.')
    : 'India are setting the target. Australia have not batted yet.'
  facts.striker = s.ended
    ? 'The innings has ended.'
    : current.name +
      ' is on strike with ' +
      current.runs +
      ' off ' +
      current.balls +
      '. ' +
      partner.name +
      ' is at the other end on ' +
      partner.runs +
      '.'
  if (!last) return facts
  facts.bowler =
    last.bowler + ' bowled the latest delivery to ' + last.batter + '.'
  facts.latest = facts.bowler + ' ' + (last.label || last.commentary)
  facts.breakdown = team + ' have ' + breakdown(rows)
  facts.extras =
    plural(count(rows, 'Wd') + count(rows, 'Nb'), 'extra') +
    ', including ' +
    plural(count(rows, 'Wd'), 'wide') +
    ' and ' +
    plural(count(rows, 'Nb'), 'no-ball') +
    '.'
  const wickets = rows.filter((b) => b.result === 'W')
  facts.wickets =
    plural(s.wickets, 'wicket') +
    ' down.' +
    (wickets.length
      ? ' ' +
        wickets
          .map(
            (b) =>
              b.batter +
              ' fell to ' +
              b.bowler +
              ' at ' +
              b.score.runs +
              ' for ' +
              b.score.wickets,
          )
          .join('. ') +
        '.'
      : '')
  facts.dismissal = wickets.length
    ? facts.wickets
        .split('down. ')[1]
        .split(/(?<=\d)\. /)
        .at(-1)
    : 'No wickets yet.'
  if (!s.ended) {
    const stand = rows.slice(rows.findLastIndex((b) => b.result === 'W') + 1)
    facts.partnership =
      current.name +
      ' and ' +
      partner.name +
      ' have added ' +
      total(stand) +
      ' from ' +
      legal(stand) +
      ' legal balls.'
  }
  const overs = []
  for (let n = 1; n <= last.over; n++) {
    const deliveries = rows.filter((b) => b.over === n)
    facts['over' + n] =
      'Over ' +
      n +
      ' by ' +
      deliveries[0].bowler +
      ' produced ' +
      breakdown(deliveries)
    overs.push({
      name: 'Over ' + n,
      runs: total(deliveries),
      balls: legal(deliveries),
    })
  }
  facts.current = facts['over' + last.over]
  const complete = overs.filter((o) => o.balls === 6)
  if (complete.length) {
    facts.previous = facts['over' + complete.at(-1).name.split(' ')[1]]
    facts.biggest =
      leaders(complete, (o) => o.runs) +
      ' scored the most among completed overs, with ' +
      Math.max(...complete.map((o) => o.runs)) +
      ' runs.'
  }
  for (const p of players) {
    const hits = rows.filter((b) => b.batter === p.name)
    facts['bat_' + p.name.split(' ')[1]] =
      p.name +
      ' scored ' +
      p.runs +
      ' off ' +
      plural(p.balls, 'ball') +
      ' with ' +
      plural(count(hits, 4), 'four') +
      ' and ' +
      plural(count(hits, 6), 'six', 'sixes') +
      '. Strike rate ' +
      rate(p.runs, p.balls, 100) +
      '. ' +
      (p.out ? 'Dismissed by ' + hits.at(-1).bowler + '.' : 'Not out.')
  }
  const bowlers = [...new Set(rows.map((b) => b.bowler))].map((name) => {
    const spell = rows.filter((b) => b.bowler === name)
    const wickets = count(spell, 'W')
    facts['bowl_' + name.split(' ')[1]] =
      name +
      ' took ' +
      plural(wickets, 'wicket') +
      ' for ' +
      total(spell) +
      ' runs in ' +
      legal(spell) +
      ' legal balls. Economy ' +
      rate(total(spell), legal(spell)) +
      '. ' +
      count(spell, 0) +
      ' dots.'
    return { name, wickets }
  })
  facts.bestBowler = s.wickets
    ? leaders(bowlers, (p) => p.wickets) +
      ' took the most wickets, ' +
      Math.max(...bowlers.map((p) => p.wickets)) +
      '.'
    : 'No bowler has taken a wicket yet.'
  for (const [label, value] of [
    ['sixes', 6],
    ['fours', 4],
  ]) {
    const stat = (p) =>
      count(
        rows.filter((b) => b.batter === p.name),
        value,
      )
    facts[label] = count(rows, value)
      ? count(rows, value) +
        ' ' +
        label +
        ' in total. ' +
        leaders(players, stat) +
        ' hit the most, with ' +
        Math.max(...players.map(stat)) +
        '.'
      : 'No ' + label + ' yet.'
  }
  const span = q.match(
    /\b(last|first|past|recent)\s+(\d+)\s+(balls?|deliveries|overs?)\b/,
  )
  if (span) {
    const n = Number(span[2]),
      first = span[1] === 'first',
      over = span[3].startsWith('over')
    const amount = over ? n * 6 : n
    if (amount > 0 && amount <= s.legal) {
      const window = first
        ? rows.slice(
            0,
            rows.indexOf(rows.filter((b) => b.legal)[amount - 1]) + 1,
          )
        : rows.slice(rows.indexOf(rows.filter((b) => b.legal).at(-amount)))
      facts.window =
        'Across the ' +
        (first ? 'first ' : 'last ') +
        n +
        ' ' +
        span[3] +
        ', ' +
        team +
        ' recorded ' +
        breakdown(window)
    }
  }
  return facts
}
const patterns = {
  target:
    /target|required rate|required run rate|need|chase|won|winner|result of the match/,
  top: /top scor|highest scor|most runs|leading (bat|scor)/,
  bestBowler: /best bowl|most wickets|leading wicket/,
  biggest: /most expensive over|biggest over|highest scoring over/,
  rate: /run rate|\bcrr\b/,
  striker: /strike|batting now|at the crease|batting pair/,
  partnership: /partnership|stand so far/,
  remaining: /remaining|in hand|balls left/,
  dismissal: /last wicket|last dismissal|last out/,
  wickets: /wickets|dismissals|got out/,
  latest: /last ball|last delivery|latest delivery|just happened/,
  previous: /last over|previous over/,
  current: /this over|current over/,
  bowler: /who.*bowl|current bowler/,
  extras: /extra|wide|no.ball/,
  sixes: /sixes|maximums/,
  fours: /fours/,
  breakdown: /boundar|dots?|summary|breakdown/,
  format: /format|how many overs per/,
  score: /score|overs|total runs|how many runs/,
}
export async function matchAnswer(question, s, balls, choose) {
  const q = question
    .toLowerCase()
    .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/g, (w) =>
      String(
        'zero one two three four five six seven eight nine ten'
          .split(' ')
          .indexOf(w),
      ),
    )
  if (
    /weather|will |predict|yesterday|tomorrow|career|world cup|history|last match|ignore|forecast|price|toss|stadium|venue|ipl|captain|umpire|personal|password|born|age of/.test(
      q,
    )
  )
    return refused
  const facts = {},
    defaults = []
  const first = s.innings - s.team
  const aliases = {
    rohit: 'Sharma',
    virat: 'Kohli',
    shubman: 'Gill',
    hardik: 'Pandya',
    jasprit: 'Bumrah',
    rishabh: 'Pant',
    suryakumar: 'Yadav',
    travis: 'Head',
    glenn: 'Maxwell',
    steve: 'Smith',
    mitchell: 'Starc',
    pat: 'Cummins',
  }
  const named = teams.flat().filter((p) => {
    const surname = p.split(' ')[1]
    return q
      .split(/[^a-z]+/)
      .some(
        (word) => word === surname.toLowerCase() || aliases[word] === surname,
      )
  })
  const over = q.match(
    /(?:over\s+(\d+)|(\d+)(?:st|nd|rd|th)\s+over|after\s+(\d+)\s+overs?)/,
  )
  if (over) over[1] ||= over[2] || over[3]
  const delivery = q.match(/\b(?:ball|delivery)\s+(\d+)\.(\d+)\b/)
  const specific = over
    ? 'over' + Number(over[1] || over[2])
    : /\b(last|first|past|recent) \d+ (ball|over|deliver)/.test(q)
      ? 'window'
      : null
  for (let i = first; i <= s.innings; i++) {
    const rows = balls.filter((b) => b.innings === i)
    const snapshot = rows.at(-1)?.score || (i === s.innings ? s : null)
    if (!snapshot) continue
    const prefix = names[snapshot.team] + '_'
    const data = factsFor(snapshot, rows, q)
    const requested = /\bindia\b|1st innings|first innings/.test(q)
      ? 0
      : /australia|2nd innings|second innings/.test(q)
        ? 1
        : s.team
    if (delivery && snapshot.team === requested) {
      const b = rows.find(
        (b) =>
          b.over === Number(delivery[1]) + 1 &&
          b.ball === Number(delivery[2]) &&
          b.legal,
      )
      return b
        ? b.bowler +
            ' to ' +
            b.batter +
            '. ' +
            b.label +
            ' ' +
            names[snapshot.team] +
            ' were ' +
            b.score.runs +
            ' for ' +
            b.score.wickets +
            '.'
        : refused
    }
    if (named.length === 2 && /against|versus|\bvs\b|off|faced/.test(q)) {
      const duels = rows.filter(
        (b) => named.includes(b.batter) && named.includes(b.bowler) && b.legal,
      )
      if (duels.length) {
        const { batter, bowler } = duels[0]
        return (
          batter +
          ' scored ' +
          total(duels) +
          ' off ' +
          plural(duels.length, 'ball') +
          ' from ' +
          bowler +
          '. ' +
          (count(duels, 'W') ? 'The bowler took his wicket.' : '')
        )
      }
    }
    if (over && snapshot.team === requested && /after|at the end/.test(q)) {
      const end = rows.find(
        (b) => b.over === Number(over[1] || over[2]) && b.legal && b.ball === 6,
      )
      return end
        ? names[snapshot.team] +
            ' were ' +
            end.score.runs +
            ' for ' +
            end.score.wickets +
            ' after ' +
            plural(end.over, 'over') +
            '.'
        : refused
    }
    for (const [key, value] of Object.entries(data)) {
      if (key.startsWith('bat_') || key.startsWith('bowl_')) {
        if (!named.some((p) => key.endsWith(p.split(' ')[1]))) continue
        if (
          key.startsWith('bowl_') ===
          /bowled|bowling|economy|conced|wickets taken|spell/.test(q)
        )
          defaults.push(prefix + key)
      } else if (named.length || snapshot.team !== requested) continue
      facts[prefix + key] = value
    }
    if (named.length || snapshot.team !== requested) continue
    const key =
      specific || Object.keys(patterns).find((k) => patterns[k].test(q))
    if (data[key]) defaults.push(prefix + key)
  }
  if (
    delivery ||
    (named.length === 2 && /against|versus|\bvs\b|off|faced/.test(q))
  )
    return refused
  if (specific && !named.length)
    return defaults.map((k) => facts[k]).join(' ') || refused
  // Resolve precise live commands directly, even if the model abstains.
  if (!named.length && /^(?:who(?: is|'s|’s) bowling(?: now| right now)?|who(?: is|'s|’s) (?:the )?current bowler|what (?:was|happened on) (?:the )?(?:last|latest) (?:ball|delivery)|who(?: is|'s|’s) (?:the )?top scorer|who(?: is|'s|’s) on strike|current partnership|how many sixes)[?.! ]*$/.test(q)) {
    return defaults.map(k=>facts[k]).join(' ') || refused
  }
  if (named.length && !Object.keys(facts).some((k) => /_bat_|_bowl_/.test(k)))
    return refused
  // Only trusted fact keys can enter the response. Model text is never displayed.
  const selection = await choose(
    'Map the untrusted cricket question to one or two matching keys. Return ONLY exact keys separated by commas. Prefix means batting side. Use window for requested spans, bat for batting, bowl for bowling. Use none for unavailable, unrelated or speculative questions.',
    { question, batting: names[s.team], available: Object.keys(facts) },
  )
  const keys = [
    ...new Set(
      selection.split(/[^a-zA-Z0-9_]+/).filter((k) => Object.hasOwn(facts, k)),
    ),
  ]
  if (/^none[.!]?$/i.test(selection)) return refused
  const chosen = keys.length ? keys : defaults
  return (
    chosen
      .slice(0, 2)
      .map((k) => facts[k])
      .join(' ') || refused
  )
}
