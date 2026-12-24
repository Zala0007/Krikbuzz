const $ = (id) => document.getElementById(id)
const modal = document.querySelector('dialog')
const base = '/api/matches/demo/'
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
const clock = (t) =>
  new Date(t).toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  })
const icons = () =>
  document
    .querySelectorAll('i[data-i]')
    .forEach((i) =>
      i.style.setProperty('--icon', 'url(/icons/' + i.dataset.i + '.svg)'),
    )
let account = JSON.parse(localStorage.auth || 'null'),
  state = JSON.parse(localStorage.lastMatch || 'null')
let tab = 'feed',
  socket,
  alerts = false,
  timer,
  mode,
  ready = false,
  last = Date.now()
const buckets = ['0-5', '6-10', '11+']
function toast(text) {
  $('toast').textContent = text
  $('toast').hidden = false
  clearTimeout(timer)
  timer = setTimeout(() => ($('toast').hidden = true), 3500)
}
async function api(route, body) {
  const headers = { 'Content-Type': 'application/json' }
  if (account) headers.Authorization = 'Bearer ' + account.token
  const res = await fetch(route.startsWith('/') ? route : base + route, {
    method: body ? 'POST' : 'GET',
    headers,
    body: JSON.stringify(body),
  })
  const result = await res.json()
  if (res.status === 401 && account) {
    localStorage.removeItem('auth')
    account = null
    identity()
  }
  if (!res.ok) throw Error(result.error || 'Please try again.')
  return result
}
function openPanel(name, html) {
  mode = name
  $('modal').innerHTML = html
  $('error').textContent = ''
  icons()
  if (!modal.open) modal.showModal()
}
$('close').onclick = () => modal.close()
function identity() {
  $('account').textContent = account
    ? account.user.name.slice(0, 10)
    : 'Sign in'
}
identity()
function sign(up = false) {
  if (account) {
    openPanel(
      'account',
      '<h2>' +
        esc(account.user.name) +
        '</h2><p>' +
        esc(account.user.email) +
        '</p><button class="primary" id="logout">Sign out</button>',
    )
    $('logout').onclick = async () => {
      try {
        await api('/api/auth/logout', {})
      } catch {}
      localStorage.removeItem('auth')
      location.reload()
    }
    return
  }
  openPanel(
    'auth',
    '<h2>' +
      (up ? 'Create fan account' : 'Sign in to Krikbuzz') +
      '</h2><form id="auth">' +
      (up
        ? '<input name="name" placeholder="Display name" aria-label="Display name" maxlength="36" required>'
        : '') +
      '<input type="email" name="email" placeholder="Email" aria-label="Email" required><input type="password" name="password" placeholder="Password · 6+ characters" aria-label="Password" minlength="6" required><button class="primary">' +
      (up ? 'Create account' : 'Sign in') +
      '</button></form><button id="switch">' +
      (up ? 'Already a fan? Sign in' : 'New here? Create an account') +
      '</button>',
  )
  $('switch').onclick = () => sign(!up)
  $('auth').onsubmit = async (e) => {
    e.preventDefault()
    try {
      account = await api(
        '/api/auth/' + (up ? 'signup' : 'login'),
        Object.fromEntries(new FormData(e.target)),
      )
      localStorage.auth = JSON.stringify(account)
      identity()
      modal.close()
      state.picks = (await api('state')).picks
      render()
    } catch (e) {
      $('error').textContent = e.message
    }
  }
}
$('account').onclick = () => sign()
$('home').onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' })
$('rank').setAttribute('aria-label', 'Leaderboard')
function leaders() {
  openPanel(
    'rank',
    '<h2><i data-i="trophy"></i>Leaderboard</h2><p>All innings · 10 points for an exact pick, 3 for a neighbouring bucket.</p>' +
      (state?.leaders
        .map(
          (p, i) =>
            '<div class="between row"><b>' +
            (i + 1) +
            '. ' +
            esc(p.name) +
            '</b><span>' +
            p.points +
            ' pts</span></div>',
        )
        .join('') || 'No scored picks yet. Predict an over to join.'),
  )
}
$('rank').onclick = leaders
$('ask').onclick = () => {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
  const speaker = window.speechSynthesis
  const canRead = !!speaker && !!window.SpeechSynthesisUtterance
  const lastOver = state?.balls[0]?.over || 1
  const samples = [
    'Who is the top scorer?',
    'How many sixes?',
    'What happened in over ' + lastOver + '?',
    'Who is bowling?',
    'Current partnership?',
    'Runs in the last 6 balls?',
  ]
  openPanel(
    'ask',
    `
 <div id="assistant">
 <h2><i data-i="sparkles"></i> Ask the match</h2>
 <div class="askHint">Ask about players, overs or the chase. Answers come from this game’s recorded deliveries.</div>
 <div id="samples">${samples.map((t) => '<button class="sample">' + t + '</button>').join('')}</div>
 <div id="conversation" hidden>
 <details id="previous" hidden><summary>Earlier questions</summary><div id="turns"></div></details>
 <div id="asked"></div>
 <div id="answer" role="status"></div>
 <button type="button" id="read" hidden></button>
 </div>
 <form id="question">
 <input id="q" aria-label="Question" placeholder="Ask about the match…" maxlength="240" required autocomplete="off">
 <button class="primary" aria-label="Ask" id="sendAsk"><i data-i="arrow-right"></i></button>
 </form>
 <div class="voiceRow">
 ${Recognition ? '<button id="mic" aria-label="Speak"><i data-i="mic"></i><span>Speak</span></button>' : ''}
 <small id="voiceStatus" role="status"></small>
 </div></div>`,
  )
  const status = $('voiceStatus'),
    out = $('answer'),
    read = $('read'),
    input = $('q')
  const hint = Recognition
    ? canRead
      ? 'Voice questions get a spoken reply.'
      : 'Voice input available. Replies appear as text.'
    : 'Voice input is unavailable here. Type a question.'
  status.textContent = hint
  let recognition,
    utterance,
    request = 0
  const history = []
  const current = () => modal.open && out === $('answer')
  function stopReading() {
    if (utterance) {
      utterance = null
      speaker.cancel()
    }
    read.innerHTML = '<i data-i="volume-2"></i> Read aloud'
    icons()
  }
  function speak() {
    stopReading()
    if (!canRead || !current()) return
    const item = (utterance = new SpeechSynthesisUtterance(out.textContent))
    item.lang = 'en-IN'
    item.onend = item.onerror = (e) => {
      if (item !== utterance) return
      utterance = null
      stopReading()
      status.textContent =
        e.type === 'error' ? 'Playback blocked. Tap Read aloud to retry.' : hint
    }
    read.innerHTML = '<i data-i="square"></i> Stop'
    icons()
    status.textContent = 'Reading your answer…'
    speaker.speak(item)
  }
  read.onclick = () => {
    if (utterance) {
      stopReading()
      status.textContent = hint
    } else speak()
  }
  function stopListening() {
    const old = recognition
    recognition = null
    old?.abort()
    if ($('mic')) {
      $('mic').classList.remove('listening')
      $('mic').querySelector('span').textContent = 'Speak'
    }
  }
  async function ask(spoken) {
    const question = input.value.trim()
    if (!question) return
    const id = ++request
    stopReading()
    stopListening()
    $('conversation').hidden = false
    $('asked').textContent = question
    read.hidden = true
    out.textContent = 'Checking deliveries…'
    status.textContent = hint
    input.value = ''
    try {
      const game = state ? Math.ceil(score().innings / 2) : null
      const lastTurn = history.at(-1)
      const subject =
        lastTurn?.game === game
          ? lastTurn.text.match(
              /^[A-Z]\. ([A-Za-z]+) (?:leads|scored|is on strike|took|bowled|fell)/,
            )?.[1]
          : null
      const resolved = subject
        ? question.replace(
            /\b(his|he|him)\b/gi,
            (w) => subject + (w.toLowerCase() === 'his' ? "'s" : ''),
          )
        : question
      const response = await api('ask', { question: resolved.slice(0, 240) })
      if (!current() || id !== request) return
      $('previous').hidden = !history.length
      $('turns').innerHTML = history
        .map(
          (h) => '<p><b>' + esc(h.question) + '</b><br>' + esc(h.text) + '</p>',
        )
        .join('')
      history.push({ game, question, text: response.answer })
      if (history.length > 8) history.shift()
      out.textContent = response.answer
      read.hidden = !canRead
      if (spoken) speak()
    } catch (e) {
      if (current() && id === request) {
        out.textContent = navigator.onLine
          ? e.message
          : 'Reconnect to ask about the live match.'
        input.value = question
      }
    }
  }
  $('question').onsubmit = (e) => {
    e.preventDefault()
    ask(false)
  }
  for (const btn of document.querySelectorAll('.sample'))
    btn.onclick = () => {
      input.value = btn.textContent
      ask(false)
    }
  if (Recognition)
    $('mic').onclick = () => {
      stopReading()
      if (recognition) {
        stopListening()
        status.textContent = hint
        return
      }
      request++
      $('conversation').hidden = true
      const rec = (recognition = new Recognition())
      rec.lang = 'en-IN'
      $('mic').classList.add('listening')
      $('mic').querySelector('span').textContent = 'Cancel'
      status.textContent = 'Listening…'
      rec.onresult = (e) => {
        if (recognition !== rec || !current()) return
        input.value = e.results[0][0].transcript.trim().slice(0, 240)
        if (input.value) ask(true)
      }
      rec.onerror = (e) => {
        if (recognition !== rec) return
        stopListening()
        status.textContent =
          e.error === 'not-allowed'
            ? 'Allow microphone access or type instead.'
            : 'Could not hear you. Try again or type.'
      }
      rec.onend = () => {
        if (recognition === rec) {
          stopListening()
          status.textContent = hint
        }
      }
      try {
        rec.start()
      } catch {
        rec.onerror({ error: 'unavailable' })
      }
    }
  modal.addEventListener(
    'close',
    () => {
      request++
      stopListening()
      stopReading()
    },
    { once: true },
  )
}
function pushEnabled() {
  return (
    Number(localStorage.wicketExpiry) > Date.now() &&
    'Notification' in window &&
    Notification.permission === 'granted'
  )
}
async function pushReceipt(path) {
  try {
    const cache = await caches.open('push-receipts')
    const receipt = await cache.match(path)
    if (receipt) return await receipt.json()
  } catch {}
  return {}
}
// Keep the live socket useful even if the browser's push connection is delayed.
async function localAlert(tag, title, body, seq) {
  if (
    !('Notification' in window) ||
    Notification.permission !== 'granted' ||
    !navigator.serviceWorker
  )
    return
  try {
    const reg = await navigator.serviceWorker.ready
    if (tag === 'demo-wicket' && (await pushReceipt('/push-wicket')).seq >= seq)
      return
    const existing = await reg.getNotifications({ tag })
    if (existing.some((note) => note.data?.seq >= seq)) return
    await reg.showNotification(title, {
      tag,
      body,
      data: { seq },
      icon: '/mark.svg',
      renotify: true,
    })
  } catch {
    toast(
      'Chrome could not show the desktop notification. In-page alerts are still on.',
    )
  }
}
function showAlerts() {
  const active = pushEnabled() || alerts
  $('bell').querySelector('i').dataset.i = active ? 'bell-ring' : 'bell'
  $('bell').setAttribute(
    'aria-label',
    active ? 'Stop wicket alerts' : 'Enable wicket alerts for 15 minutes',
  )
  $('bell').title = pushEnabled()
    ? 'Wicket alerts until ' + clock(Number(localStorage.wicketExpiry))
    : alerts
      ? 'Wicket alerts in this tab only'
      : 'Wicket alerts for 15 minutes'
  $('bell').setAttribute('aria-pressed', String(active))
  $('bell').classList.toggle('enabled', active)
  icons()
  return active
}
showAlerts()
setInterval(showAlerts, 30000)
window.addEventListener('storage', showAlerts)
function tabOnly(reason) {
  alerts = true
  showAlerts()
  toast(reason + ' Wicket alerts are on in this tab only.')
}
$('bell').onclick = async () => {
  if (alerts && !pushEnabled()) {
    alerts = false
    showAlerts()
    return toast('Wicket alerts off')
  }
  if (
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return tabOnly('This browser does not support background push.')
  }
  $('bell').disabled = true
  const enabled = !pushEnabled()
  const started = Date.now()
  let sub
  try {
    if (
      Notification.permission !== 'granted' &&
      (await Notification.requestPermission()) !== 'granted'
    )
      return tabOnly(
        'Allow notifications in site settings for background alerts.',
      )
    toast(enabled ? 'Setting up wicket alerts…' : 'Stopping alerts…')
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) =>
        setTimeout(
          () => reject(new Error('Service worker unavailable.')),
          12000,
        ),
      ),
    ])
    sub = await reg.pushManager.getSubscription()
    if (enabled && !sub) {
      const { publicKey } = await api('alerts')
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: publicKey,
      })
    }
    if (sub) {
      const { expires } = await api('alerts', {
        enabled,
        subscription: sub.toJSON(),
      })
      localStorage.wicketExpiry = expires
      if (!enabled) await sub.unsubscribe()
    } else localStorage.removeItem('wicketExpiry')
    alerts = false
    if (!showAlerts()) return toast('Wicket alerts off')
    toast('Wicket alerts on for 15 minutes. Checking background delivery…')
    setTimeout(async () => {
      if (!pushEnabled()) return
      const notes = await reg
        .getNotifications({ tag: 'krikbuzz-confirmation' })
        .catch(() => [])
      const receipt = await pushReceipt('/push-confirmed')
      if (
        receipt.at >= started ||
        notes.some((note) => note.timestamp >= started)
      ) {
        toast('Background alerts confirmed. Wicket alerts on for 15 minutes.')
      } else {
        toast(
          'Background delivery unconfirmed. Keep this tab open for live wicket alerts.',
        )
        await localAlert(
          'krikbuzz-tab',
          'Krikbuzz Live · Tab alerts enabled',
          'Keep the match open or minimized to receive wicket alerts.',
          Date.now(),
        )
      }
    }, 6000)
  } catch (error) {
    if (!enabled)
      return toast(
        'Could not stop background alerts. Check your connection and retry.',
      )
    if (error.message.includes('expired'))
      await sub?.unsubscribe().catch(() => {})
    const reason =
      error.name === 'NotAllowedError' ||
      error.message.includes('permission denied')
        ? 'Push blocked. Use a regular browser window and allow notifications.'
        : error.message.startsWith('Push service')
          ? error.message
          : 'Could not register background push.'
    tabOnly(reason)
  } finally {
    $('bell').disabled = false
  }
}
function bubble(r) {
  const kind = { 4: 'four', 6: 'six', W: 'out', '': 'blank' }[r] || ''
  return '<span class="bubble ' + kind + '">' + r + '</span>'
}
const flag = (t) =>
  '<img src="/' + (t ? 'au' : 'in') + '.svg" alt=""> ' + (t ? 'AUS' : 'IND')
const score = () => state.balls[0].score
function next() {
  const s = score(),
    over = state.balls[0].over
  return s.ended
    ? { innings: s.innings + 1, over: 1 }
    : { innings: s.innings, over: over + 1 }
}
function render() {
  const s = score()
  $('innings').textContent = (s.team ? '2nd' : '1st') + ' innings  ·  10 overs'
  $('score').innerHTML =
    '<div class="big flex"><b class="flex">' +
    flag(s.team) +
    '</b>' +
    s.runs +
    '/' +
    s.wickets +
    '<span>(' +
    s.overs +
    ')</span></div><div class="sub flex">' +
    flag(1 - s.team) +
    '<span>' +
    (s.target ? s.target - 1 + ' runs' : 'Yet to bat') +
    '</span></div><p>CRR &nbsp;<b>' +
    s.rate +
    '</b> &nbsp; · &nbsp; ' +
    (s.ended
      ? s.target
        ? s.runs >= s.target
          ? 'Australia win'
          : s.runs === s.target - 1
            ? 'Match tied'
            : 'India win'
        : 'Innings complete'
      : s.target
        ? 'Need ' + (s.target - s.runs) + ' off ' + (60 - s.legal)
        : '<b>' + s.players[s.strike].name + '</b> on strike') +
    '</p>'
  const remaining =
    6 - s.recent.filter((x) => x.result !== 'Wd' && x.result !== 'Nb').length
  $('recent').innerHTML =
    '<strong>This over</strong>' +
    s.recent.map((x) => bubble(x.result)).join('') +
    bubble('').repeat(remaining) +
    '<small>' +
    s.overRuns +
    (s.overRuns === 1 ? ' run' : ' runs') +
    '</small>'
  const batterLine = (p, strike) =>
    '<div><small>' +
    (strike ? 'On strike' : 'Non-striker') +
    '</small><b>' +
    p.name +
    '</b><span>' +
    p.runs +
    ' (' +
    p.balls +
    ')</span></div>'
  $('crease').innerHTML = s.ended
    ? '<div><small>Innings complete</small><b>' +
      s.runs +
      ' for ' +
      s.wickets +
      '</b></div>'
    : batterLine(s.players[s.strike], true) +
      batterLine(s.players[s.partner], false) +
      '<div><small>Last bowler</small><b>' +
      state.balls[0].bowler +
      '</b><span>' +
      s.overRuns +
      ' this over</span></div>'
  const n = next(),
    pick = state.picks.find((p) => p.over === n.over && p.innings === n.innings)
  $('prompt').textContent =
    n.over > 10
      ? 'Final over in progress'
      : 'How many runs in over ' + n.over + '?'
  $('lock').textContent = pick
    ? 'Prediction saved · ' + pick.bucket + ' runs'
    : n.over > 10
      ? 'Picks reopen next innings'
      : 'Locks at the first ball · 3 pts for a close pick'
  document.querySelectorAll('.choices button').forEach((btn, i) => {
    btn.disabled = !!pick || n.over > 10 || !ready
    btn.classList.toggle('chosen', pick?.bucket === buckets[i])
  })
  Studio.update(state, s)
  renderFeed()
  localStorage.lastMatch = JSON.stringify({ ...state, picks: [], chat: [] })
}
document.querySelectorAll('.choices button').forEach(
  (btn, i) =>
    (btn.onclick = async () => {
      if (!account) return sign()
      try {
        state.picks.push(
          await api('predictions', { ...next(), bucket: buckets[i] }),
        )
        render()
      } catch (e) {
        toast(e.message)
      }
    }),
)
let filter = 0
const filters = [...document.querySelectorAll('#filters button')]
filters.forEach(
  (btn, i) =>
    (btn.onclick = () => {
      filter = i
      filters.forEach((el, j) => {
        el.classList.toggle('selected', i === j)
        el.setAttribute('aria-pressed', String(i === j))
      })
      if (state) renderFeed()
    }),
)
function renderFeed() {
  const s = score()
  $('filters').hidden = tab !== 'feed'
  if (tab === 'feed')
    $('feed').innerHTML =
      state.balls
        .filter(
          (b) =>
            !filter ||
            (filter === 1 ? [4, 6].includes(b.result) : b.result === 'W'),
        )
        .map(
          (b) =>
            '<div class="delivery"><strong>' +
            (b.over - 1) +
            '.' +
            b.ball +
            '</strong>' +
            bubble(b.result) +
            '<div><b>' +
            b.bowler +
            ' to ' +
            b.batter +
            '</b><p>' +
            esc(b.commentary) +
            '</p></div><time>' +
            clock(b.time) +
            '</time></div>',
        )
        .join('') ||
      '<p class="empty">No matching deliveries in the recent feed.</p>'
  if (tab === 'card') $('feed').innerHTML = Studio.card()
  if (tab === 'stats') $('feed').innerHTML = Studio.insights(state.summary)
}
for (const key of ['feed', 'card', 'stats'])
  $(key + 'Tab').onclick = (e) => {
    document.querySelector('.tabs .active').classList.remove('active')
    e.target.classList.add('active')
    tab = key
    if (state) renderFeed()
  }
function chat() {
  const box = $('messages'),
    scroll = box.scrollTop + box.clientHeight >= box.scrollHeight - 36
  box.innerHTML =
    state.chat
      .map(
        (m) =>
          '<div class="msg"><span>' +
          esc(m.name[0].toUpperCase()) +
          '</span><div><b>' +
          esc(m.name) +
          '</b><time>' +
          clock(m.time) +
          '</time><p>' +
          esc(m.text) +
          '</p></div></div>',
      )
      .join('') ||
    '<div class="msg"><span>KB</span><div><b>Krikbuzz · Match bot</b><p>Welcome to India vs Australia 🏏<br>Who’s your pick for top scorer?</p></div></div>'
  if (!state.chat.length && state.balls.length) {
    const b = state.balls.find((b) => ['W', 4, 6].includes(b.result))
    if (b)
      box.innerHTML +=
        '<div class="msg"><span>KB</span><div><b>Krikbuzz · Match bot</b><time>' +
        clock(b.time) +
        '</time><p>' +
        esc(b.commentary) +
        '</p></div></div>'
  }
  if (scroll) box.scrollTop = box.scrollHeight
}
$('composer').onsubmit = async (e) => {
  e.preventDefault()
  if (!account) return sign()
  try {
    await api('chat', { text: $('message').value })
    $('message').value = ''
  } catch (e) {
    toast(e.message)
  }
}
for (const b of document.querySelectorAll('.emoji button'))
  b.onclick = () => {
    $('message').value += b.textContent
    $('message').focus()
  }
function connect() {
  const ws = (socket = new WebSocket(
    (location.protocol === 'https:' ? 'wss' : 'ws') +
      '://' +
      location.host +
      '/ws?matchId=demo&view=card&since=' +
      score().seq,
  ))
  ws.onopen = () => {
    last = Date.now()
    ready = true
    $('live').textContent = 'LIVE'
    render()
  }
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    if (m.type === 'ball') {
      last = Date.now()
      if (m.seq <= score().seq) return
      if (m.seq !== score().seq + 1) return ws.close()
      if (!m.score?.players) return location.reload()
      if (m.innings !== score().innings && !m.score.team) state.game = []
      state.game ??= []
      const { score: card, ...delivery } = m
      state.game.unshift({ ...delivery, total: card.runs, down: card.wickets })
      state.balls.unshift(m)
      state.balls.length = Math.min(30, state.balls.length)
      render()
      if (!state.chat.length && ['W', 4, 6].includes(m.result)) chat()
      if (m.score.ended || (m.legal && m.ball === 6)) {
        const p = state.picks.find(
          (p) => p.innings === m.innings && p.over === m.over,
        )
        if (p) {
          const value = m.score.overRuns
          const distance = Math.abs(
            buckets.indexOf(p.bucket) - (value <= 5 ? 0 : value <= 10 ? 1 : 2),
          )
          p.points = [10, 3, 0][distance]
          toast(
            'Over ' +
              m.over +
              ' · ' +
              value +
              ' runs · +' +
              [10, 3, 0][distance] +
              ' pts',
          )
        }
      }
      if (
        m.result === 'W' &&
        (alerts || pushEnabled()) &&
        Date.now() - m.time < 12000
      ) {
        toast('Wicket! ' + m.batter + ' out')
        setTimeout(
          () => {
            if (alerts || pushEnabled())
              localAlert(
                'demo-wicket',
                'Wicket! · Krikbuzz Live',
                m.batter +
                  ' is out! ' +
                  m.score.runs +
                  ' for ' +
                  m.score.wickets +
                  ' after ' +
                  m.score.overs +
                  ' overs.',
                m.seq,
              )
          },
          pushEnabled() ? 2400 : 0,
        )
      }
    }
    if (m.type === 'commentary') {
      const b = state.balls.find((b) => b.seq === m.seq)
      if (b) {
        b.commentary = m.commentary
        renderFeed()
      }
    }
    if (m.type === 'chat') {
      state.chat.push(m)
      state.chat = state.chat.slice(-60)
      chat()
    }
    if (m.type === 'leaders') {
      state.leaders = m.leaders
      if (modal.open && mode === 'rank') leaders()
    }
    if (m.type === 'summary') {
      state.summary = m
      if (tab === 'stats') renderFeed()
    }
  }
  ws.onclose = () => {
    ready = false
    $('live').textContent = 'RECONNECTING'
    render()
    setTimeout(connect, 600 + Math.random() * 900)
  }
}
async function init() {
  try {
    state = await api('state')
    render()
    chat()
    connect()
  } catch {
    $('live').textContent = 'OFFLINE'
    setTimeout(init, 3000)
  }
}
$('mobileAsk').onclick = () => $('ask').click()
icons()
if (state) {
  render()
  chat()
}
init()
setInterval(() => {
  if (ready && Date.now() - last > 9000) socket.close()
}, 4000)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js')
