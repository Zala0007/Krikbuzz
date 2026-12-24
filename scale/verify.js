import WebSocket from 'ws'
import assert from 'node:assert/strict'
const source = process.env.MATCH_ORIGIN || 'http://127.0.0.1:8790'
const read = async () =>
  (await (await fetch(source + '/api/matches')).json()).matches[0].seq
await read()
while ((await read()) < 4) await new Promise((r) => setTimeout(r, 1000))
const cursor = (await read()) - 3
const timeout = setTimeout(() => {
  console.error('Gateway test timed out')
  process.exit(1)
}, 30000)
async function collect(port) {
  const socket = new WebSocket(
    'ws://127.0.0.1:' + port + '/ws?matchId=demo&since=' + cursor,
  )
  return new Promise((resolve, reject) => {
    const events = []
    socket.on('error', reject)
    socket.on('message', (raw) => {
      const b = JSON.parse(raw)
      if (b.type === 'ball') events.push(b.seq)
      if (events.length === 9) {
        socket.close()
        resolve(events)
      }
    })
  })
}
const results = await Promise.all(
  Array.from({ length: 50 }, (_, i) => collect(8801 + (i % 2))),
)
for (const seqs of results)
  assert.deepEqual(
    seqs,
    Array.from({ length: 9 }, (_, i) => cursor + i + 1),
  )
clearTimeout(timeout)
console.log(
  'Two Redis subscribers, 25 clients each, ordered replay and live delivery verified.',
)
