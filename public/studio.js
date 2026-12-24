// Render only the active innings. Older snapshots remain available offline.
const Studio = (() => {
  const el = (id) => document.getElementById(id)
  const sum = (balls) => balls.reduce((n, b) => n + b.runs, 0)
  const count = (balls, result) =>
    balls.filter((b) => b.result === result).length
  const legal = (balls) => balls.filter((b) => b.legal).length
  const ratio = (runs, balls, base) =>
    balls ? ((runs * base) / balls).toFixed(2) : '–'
  const overs = (n) => Math.floor(n / 6) + '.' + (n % 6)
  const dot = (b) =>
    b.result === 'W' ? 'w' : b.result === 4 || b.result === 6 ? 'hit' : ''
  let chosen,
    innings,
    rows = [],
    s
  const current = () => rows.filter((b) => b.innings === s.innings)
  function update(state, score) {
    s = score
    rows = (
      state.game?.length
        ? state.game
        : state.balls.map((b) => ({
            ...b,
            total: b.score.runs,
            down: b.score.wickets,
          }))
    )
      .slice()
      .reverse()
    if (innings !== s.innings) {
      chosen = 0
      innings = s.innings
    }
    const balls = current(),
      last = balls.at(-1)
    if (!last) return
    const groups = Array.from({ length: 10 }, (_, i) =>
      balls.filter((b) => b.over === i + 1),
    )
    const peak = Math.max(12, ...groups.map(sum))
    const focused = document.activeElement?.dataset?.over
    el('columns').innerHTML = groups
      .map((g, i) => {
        const value = sum(g),
          w = count(g, 'W')
        return (
          '<button data-over="' +
          (i + 1) +
          '" aria-label="Over ' +
          (i + 1) +
          ', ' +
          value +
          ' runs, ' +
          w +
          ' wickets" aria-pressed="' +
          ((chosen || last.over) === i + 1) +
          '" ' +
          (!g.length ? 'disabled' : '') +
          '><span class="bar" style="height:' +
          Math.max(4, Math.round((value / peak) * 54)) +
          'px"><b>' +
          (g.length ? value : '') +
          '</b>' +
          (w ? '<em>' + '•'.repeat(w) + '</em>' : '') +
          '</span><span>' +
          (i + 1) +
          '</span></button>'
        )
      })
      .join('')
    if (focused)
      el('columns')
        .querySelector('[data-over="' + focused + '"]')
        ?.focus({ preventScroll: true })
    const over = chosen || last.over,
      group = groups[over - 1]
    el('overDetail').innerHTML =
      '<b>Over ' +
      over +
      '</b> · ' +
      group[0].bowler +
      ' <span>' +
      group
        .map((b) => '<i class="' + dot(b) + '">' + b.result + '</i>')
        .join('') +
      '</span>'
    el('follow').hidden = !chosen
    el('pulseLabel').textContent =
      (s.team ? 'Australia' : 'India') + ' · ' + s.overs + ' ov'
    const stand = balls.slice(balls.findLastIndex((b) => b.result === 'W') + 1)
    el('metric').innerHTML = s.ended
      ? '<strong>' + s.runs + '/' + s.wickets + '</strong>Innings complete'
      : s.target
        ? '<strong>' +
          ratio(s.target - s.runs, 60 - s.legal, 6) +
          '</strong>Required rate'
        : '<strong>' +
          sum(stand) +
          ' <small>(' +
          legal(stand) +
          ')</small></strong>Partnership'
    el('progress').style.width = Math.min(100, (s.legal / 60) * 100) + '%'
    const locked = state.picks.find(
      (p) => p.innings === s.innings && p.over === last.over,
    )
    const ended = state.picks.find((p) => Number.isInteger(p.points))
    el('myPick').textContent =
      locked && locked.points == null
        ? 'Your pick for over ' + last.over + ' · ' + locked.bucket + ' runs'
        : ended
          ? 'Last pick · Over ' +
            ended.over +
            ' · ' +
            ended.bucket +
            ' runs · +' +
            ended.points +
            ' pts'
          : ''
  }
  el('columns').onclick = (e) => {
    const btn = e.target.closest('button')
    if (btn) {
      chosen = Number(btn.dataset.over)
      update(state, score())
    }
  }
  el('follow').onclick = () => {
    chosen = 0
    update(state, score())
  }
  function table(title, heads, lines) {
    return (
      '<h3>' +
      title +
      '</h3><table><thead><tr>' +
      heads.map((h) => '<th scope="col">' + h + '</th>').join('') +
      '</tr></thead><tbody>' +
      lines
        .map(
          (cols) =>
            '<tr class="row">' +
            cols.map((c) => '<td>' + c + '</td>').join('') +
            '</tr>',
        )
        .join('') +
      '</tbody></table>'
    )
  }
  function card() {
    const balls = current()
    const batting = s.players.map((p, i) => {
      const played = balls.filter((b) => b.batter === p.name)
      const stage = p.out
        ? 'out'
        : s.ended
          ? p.balls
            ? 'not out'
            : 'did not bat'
          : i === s.strike
            ? 'on strike'
            : i === s.partner
              ? 'batting'
              : 'yet to bat'
      return [
        p.name + '<small>' + stage + '</small>',
        p.runs,
        p.balls,
        count(played, 4),
        count(played, 6),
        ratio(p.runs, p.balls, 100),
      ]
    })
    const bowling = [...new Set(balls.map((b) => b.bowler))].map((name) => {
      const spell = balls.filter((b) => b.bowler === name)
      return [
        name,
        overs(legal(spell)),
        sum(spell),
        count(spell, 'W'),
        ratio(sum(spell), legal(spell), 6),
      ]
    })
    return (
      table('Batting', ['Batter', 'R', 'B', '4s', '6s', 'SR'], batting) +
      '<p class="total">Extras ' +
      (s.runs - s.players.reduce((a, p) => a + p.runs, 0)) +
      ' · ' +
      s.runs +
      '/' +
      s.wickets +
      ' (' +
      s.overs +
      ' ov)</p>' +
      table('Bowling', ['Bowler', 'O', 'R', 'W', 'Econ'], bowling)
    )
  }
  function insights(summary) {
    const balls = current(),
      wickets = balls.filter((b) => b.result === 'W')
    const lines = [...new Set(rows.map((b) => b.innings))].map((n) =>
      rows.filter((b) => b.innings === n),
    )
    const max = Math.max(10, ...lines.map((g) => g.at(-1).total))
    const points = (g) => {
      let n = 0
      return g.map((b) => {
        if (b.legal) n++
        return { x: 8 + (584 * n) / 60, y: 148 - (132 * b.total) / max, b }
      })
    }
    const chart =
      '<svg class="worm" role="img" aria-label="Cumulative team runs by legal delivery" viewBox="0 0 600 162">' +
      lines
        .map((g) => {
          const path = points(g),
            color = g[0].innings % 2 ? '#684bff' : '#dc931c'
          return (
            '<polyline fill="none" stroke="' +
            color +
            '" stroke-width="4" stroke-linejoin="round" points="8,148 ' +
            path.map((p) => p.x + ',' + p.y).join(' ') +
            '"/>' +
            path
              .filter((p) => p.b.result === 'W')
              .map(
                (p) =>
                  '<circle r="5" fill="#fc486d" cx="' +
                  p.x +
                  '" cy="' +
                  p.y +
                  '"/>',
              )
              .join('')
          )
        })
        .join('') +
      '</svg>'
    const stats = [
      ['Fours', count(balls, 4)],
      ['Sixes', count(balls, 6)],
      ['Dots', count(balls, 0)],
      ['Extras', balls.length - legal(balls)],
    ]
    return (
      '<h3>Run chase</h3><div class="legend">' +
      lines
        .map(
          (g) =>
            '<b>' +
            (g[0].innings % 2 ? 'India' : 'Australia') +
            ' · ' +
            g.at(-1).total +
            '</b>',
        )
        .join('') +
      '</div>' +
      chart +
      '<div class="between axis"><small>Start</small><small>5 overs</small><small>10 overs</small></div><div class="miniStats">' +
      stats
        .map(([k, v]) => '<div><strong>' + v + '</strong>' + k + '</div>')
        .join('') +
      '</div><h3>Fall of wickets</h3>' +
      (wickets
        .map(
          (b) =>
            '<div class="row between"><b>' +
            b.total +
            '/' +
            b.down +
            '</b><span>' +
            b.batter +
            ' · ' +
            b.bowler +
            '</span><small>' +
            (b.over - 1) +
            '.' +
            b.ball +
            '</small></div>',
        )
        .join('') || '<p>No wickets this innings.</p>') +
      (summary
        ? '<div class="recap"><h3>Innings recap</h3><p>' +
          (summary.title || '') +
          ' ' +
          (summary.result || '') +
          '</p>' +
          summary.highlights.map((h) => '<p>• ' + h + '</p>').join('') +
          '</div>'
        : '')
    )
  }
  return { update, card, insights }
})()
