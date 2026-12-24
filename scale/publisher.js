// One bridge per match. The Durable Object remains the only sequencer.
import { createClient } from '@redis/client'
import WebSocket from 'ws'
import { once } from 'node:events'
const redis = createClient({ url: process.env.REDIS_URL })
redis.on('error', (e) => console.error(e.message))
await redis.connect()
const source = process.env.MATCH_ORIGIN || 'http://127.0.0.1:8790'
let cursor
while (true) {
  try {
    if (cursor === undefined) {
      const snapshot = await (await fetch(source + '/api/matches')).json()
      cursor = snapshot.matches[0].seq
    }
    const ws = new WebSocket(
      source.replace(/^http/, 'ws') +
        '/ws?matchId=demo&view=card&since=' +
        cursor,
    )
    let pending = Promise.resolve()
    ws.on('message', (raw) => {
      pending = pending
        .then(async () => {
          const event = JSON.parse(raw)
          await redis.publish('krikbuzz:demo', String(raw))
          if (event.type === 'ball') cursor = event.seq
        })
        .catch(() => {
          ws.terminate()
          cursor = undefined
        })
    })
    await once(ws, 'close')
    await pending
  } catch (e) {
    console.error(e.message)
  }
  await new Promise((r) => setTimeout(r, 800))
}
