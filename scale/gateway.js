// Stateless WebSocket replica. Route /api and assets to MATCH_ORIGIN.
import { createClient } from '@redis/client'
import { WebSocketServer } from 'ws'
import { packet } from '../stream.js'
const source = process.env.MATCH_ORIGIN || 'http://127.0.0.1:8790'
const subscriber = createClient({ url: process.env.REDIS_URL })
const sessions = new Map()
subscriber.on('error', (e) => console.error(e.message))
subscriber.on('reconnecting', () => {
  for (const ws of sessions.keys()) ws.close(1012, 'Resume on reconnect')
})
await subscriber.connect()
function send(ws, s, event) {
  if (ws.readyState !== 1) return
  if (event.type === 'ball') {
    if (event.seq <= s.seq) return
    if (event.seq !== s.seq + 1) return ws.close(1012, 'Sequence gap')
    s.seq = event.seq
  }
  if (ws.bufferedAmount > 4 * 1024 * 1024) return ws.close(1013, 'Slow reader')
  ws.send(packet(event, s.full))
}
await subscriber.subscribe('krikbuzz:demo', (raw) => {
  const event = JSON.parse(raw)
  for (const [ws, s] of sessions) {
    if (s.queue) s.queue.push(event)
    else send(ws, s, event)
  }
})
const server = new WebSocketServer({
  port: Number(process.env.PORT || 8801),
  host: process.env.HOST || '127.0.0.1',
  path: '/ws',
  maxPayload: 1024,
})
server.on('connection', async (ws, req) => {
  ws.on('error', () => ws.terminate())
  const q = new URL(req.url, 'http://localhost').searchParams
  const seq = Number(q.get('since') || 0)
  if (q.get('matchId') !== 'demo' || !Number.isSafeInteger(seq) || seq < 0)
    return ws.close(1008)
  const s = { seq, queue: [], full: q.get('view') === 'card' }
  sessions.set(ws, s)
  ws.once('close', () => sessions.delete(ws))
  try {
    // Buffer published events before fetching replay. Discard any overlap by sequence.
    const res = await fetch(source + '/api/matches/demo/balls?since=' + seq, {
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) throw Error('Replay unavailable')
    const { balls } = await res.json()
    for (const ball of balls) send(ws, s, ball)
    for (const event of s.queue) send(ws, s, event)
    s.queue = null
  } catch {
    ws.close(1011, 'Replay failed')
  }
})
console.log('Listening on', process.env.PORT || 8801)
