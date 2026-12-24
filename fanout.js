// Read-only. Set HOST with argv[2], socket count with argv[3], and sample size with argv[4].
import WebSocket from 'ws'
import { once } from 'node:events'
import assert from 'node:assert/strict'
const host = process.argv[2] || 'http://127.0.0.1:8787'
const count = Number(process.argv[3] || 50),
  size = Number(process.argv[4] || 8)
const url = host + '/api/matches/demo/state'
async function sample() {
  const before = Date.now()
  const res = await fetch(url)
  assert.equal(res.status, 200)
  const { serverTime, balls } = await res.json()
  const after = Date.now()
  return {
    offset: serverTime - (after + before) / 2,
    rtt: after - before,
    seq: balls[0].seq,
  }
}
const timeout = setTimeout(() => {
  console.error('Waited too long for complete delivery')
  process.exit(1)
}, 90000)
const { seq } = await sample()
const since = Math.max(0, seq - 4)
const fans = []
try {
  await Promise.all(
    Array.from({ length: count }, async () => {
      const ws = new WebSocket(
        host.replace(/^http/, 'ws') + '/ws?matchId=demo&since=' + since,
        { handshakeTimeout: 20000 },
      )
      const balls = []
      fans.push({ ws, balls })
      ws.on('message', (raw) => {
        const at = Date.now(),
          b = JSON.parse(raw)
        if (b.type === 'ball')
          balls.push({ seq: b.seq, at, time: b.time, bytes: raw.length })
      })
      await once(ws, 'open')
    }),
  )
  const samples = []
  for (let i = 0; i < 5; i++) samples.push(await sample())
  const first = samples.at(-1).seq + 1
  const { offset, rtt } = samples.sort((a, b) => a.rtt - b.rtt)[0]
  while (fans.some((f) => f.balls.length < first + size - 1 - since))
    await new Promise((r) => setTimeout(r, 50))
  const delays = []
  let bytes = 0
  for (const { balls } of fans) {
    balls.forEach((b, i) => assert.equal(b.seq, since + i + 1))
    for (const b of balls.filter(
      (b) => b.seq >= first && b.seq < first + size,
    )) {
      delays.push(b.at + offset - b.time)
      bytes += b.bytes
    }
  }
  assert.equal(delays.length, count * size)
  delays.sort((a, b) => a - b)
  console.log({
    sockets: count,
    deliveries: delays.length,
    first,
    last: first + size - 1,
    replayedPerSocket: seq - since,
    meanBytes: Math.round(bytes / delays.length),
    p50: delays[Math.ceil(delays.length * 0.5) - 1],
    p95: delays[Math.ceil(delays.length * 0.95) - 1],
    max: delays.at(-1),
    clockErrorMs: rtt / 2,
    overLimit: delays.filter((n) => n >= 1000).length,
  })
  assert.ok(delays.at(-1) < 1000, 'At least one delivery exceeded 1 second')
} finally {
  clearTimeout(timeout)
  for (const { ws } of fans) ws.close()
}
