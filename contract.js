import assert from 'node:assert/strict'
import WebSocket from 'ws'
import { once } from 'node:events'
const host = process.argv[2] || 'http://127.0.0.1:8787'
const root = host + '/api/matches/demo/'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const timeout = setTimeout(() => {
  console.error('Timed out')
  process.exit(1)
}, 75000)
let token
async function api(path, body, status = 200) {
  const res = await fetch(path.startsWith('/') ? host + path : root + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(body),
  })
  const data = await res.json()
  assert.equal(
    res.status,
    status,
    path + ' ' + res.status + ' ' + (data.error || ''),
  )
  return data
}
assert.deepEqual(await api('/api/health'), { status: 'ok' })
const user = {
  email: crypto.randomUUID() + '@example.org',
  name: 'Replay tester',
  password: crypto.randomUUID(),
  role: 'admin',
}
assert.equal((await api('/api/auth/signup', user)).user.role, 'fan')
token = (await api('/api/auth/login', user)).token
await api('simulate', {}, 403)
console.log('health, auth, roles OK')
const match = (await api('/api/matches')).matches[0]
const seq = match.seq
const samples = []
for (let i = 0; i < 5; i++) {
  const t = Date.now(),
    { serverTime } = await api('state'),
    finish = Date.now()
  samples.push({ rtt: finish - t, offset: serverTime - (finish + t) / 2 })
}
const { rtt, offset } = samples.sort((a, b) => a.rtt - b.rtt)[0]
const url = host.replace(/^http/, 'ws') + '/ws?matchId=demo&since='
const sockets = []
async function listen(cursor) {
  const ws = new WebSocket(url + cursor)
  const balls = []
  ws.on('message', (raw) => {
    const b = JSON.parse(raw)
    if (b.type === 'ball') balls.push({ ...b, at: Date.now() })
  })
  sockets.push(ws)
  await once(ws, 'open')
  return balls
}
const fans = await Promise.all(Array.from({ length: 50 }, () => listen(seq)))
const start = Date.now()
while (!fans.every((a) => a.filter((b) => b.at > start).length >= 3))
  await sleep(100)
const end = Math.min(...fans.map((a) => a.at(-1).seq))
for (const a of fans)
  assert.deepEqual(
    a.slice(0, end - seq).map((b) => b.seq),
    Array.from({ length: end - seq }, (_, i) => seq + i + 1),
  )
const delays = fans.flatMap((a) =>
  a
    .filter((b) => b.seq <= end && b.seq > end - 2)
    .map((b) => b.at + offset - b.time),
)
console.log(
  '50 clients contiguous through',
  end,
  'max estimated delay ms',
  Math.max(...delays),
  'clock uncertainty ±',
  rtt / 2,
)
assert.ok(Math.max(...delays) < 1000)
for (const ws of sockets) ws.close()
const missed = (await api('balls?since=' + (end - 3))).balls
const replay = await listen(end - 3)
while (replay.length <= missed.length) await sleep(100)
assert.deepEqual(
  replay.slice(0, missed.length).map((b) => b.seq),
  missed.map((b) => b.seq),
)
assert.equal(replay[missed.length].seq, missed.at(-1).seq + 1)
sockets.at(-1).close()
console.log('REST and WS replay then live OK')
await api('chat', { text: 'You idiot' }, 422)
if (host.includes('127.0.0.1')) {
  const result = await Promise.all(
    Array.from({ length: 5 }, async () => {
      const r = await fetch(root + 'chat', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: '🏏' }),
      })
      return r.status
    }),
  )
  assert.deepEqual(result.sort(), [200, 200, 200, 200, 429])
  console.log('moderation and limit OK')
}
console.log(await api('ask', { question: 'Who is the top scorer?' }))
let b
do {
  b = (await api('state')).balls[0]
  if (b.over >= 10 || b.score.ended || b.ball >= 5) await sleep(1800)
} while (b.over >= 10 || b.score.ended || b.ball >= 5)
const pick = { innings: b.innings, over: b.over + 1, bucket: '6-10' }
await api('predictions', { ...pick, over: b.over }, 409)
await api('predictions', pick)
await api('predictions', pick, 409)
console.log('locks and duplicate prevention OK')
clearTimeout(timeout)
