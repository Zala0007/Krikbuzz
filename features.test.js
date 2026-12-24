import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildPushPayload } from '@block65/webcrypto-web-push'
import { keys, validSubscription, deliverPush } from './push.js'
import { history, packet } from './stream.js'
import { start, deliver } from './game.js'
import { inningsReport } from './highlights.js'
import { Match } from './server.js'
import { commentary } from './ai.js'
test('match enrichment stores and broadcasts the finished innings', async () => {
  const ball = deliver(start(2, 60, 1), 1)
  const events = []
  let record
  await Match.prototype.enrich.call(
    {
      env: {},
      gameRows: () => [ball],
      query: (_, id, data) => {
        record = { id, data }
      },
      send: (m) => events.push(m),
    },
    ball,
  )
  assert.equal(record.id, 2)
  assert.equal(events[0].type, 'summary')
  assert.deepEqual(JSON.parse(record.data), events[0])
})
test('only a validated reaction for the same outcome can be reused', async () => {
  const cache = new Map()
  await commentary(
    { AI: { run: async () => ({ response: 'What a hit!' }) } },
    deliver(start(), 6),
    cache,
  )
  const b = deliver(start(), 6)
  assert.match(await commentary({}, b, cache), /What a hit!/)
  assert.equal(b.reactionSource, 'cached')
  const dot = deliver(start(), 0)
  assert.equal(await commentary({}, dot, cache), dot.commentary)
})
test('push signs an encrypted browser payload without exposing keys', async () => {
  const data = new Map()
  const store = { get: (k) => data.get(k), put: (k, v) => data.set(k, v) }
  const vapid = await keys(store)
  assert.deepEqual(await keys(store), vapid)
  const browser = await keys({ get: () => null, put: () => {} })
  const sub = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/test',
    keys: {
      p256dh: browser.publicKey,
      auth: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString(
        'base64url',
      ),
    },
  }
  assert.ok(validSubscription(sub))
  assert.equal(
    validSubscription({ ...sub, endpoint: 'https://unrelated.example/' }),
    false,
  )
  const req = await buildPushPayload(
    { data: 'wicket', options: { ttl: 40 } },
    sub,
    vapid,
  )
  assert.equal(req.method.toUpperCase(), 'POST')
  assert.ok(new Headers(req.headers).get('Authorization').startsWith('vapid '))
  assert.ok(req.body.byteLength > 6)
  let request
  const status = await deliverPush(
    sub,
    vapid,
    { body: 'test' },
    async (_, options) => {
      request = options
      return new Response(null, { status: 201 })
    },
  )
  assert.equal(status, 201)
  assert.equal(request.redirect, 'manual')
  assert.equal(new Headers(request.headers).get('urgency'), 'high')
})
test('REST replay streams multiple pages with a fixed cutoff and valid empty history', async () => {
  const db = {
    sql: {
      exec: (_, since, n) => ({
        toArray: () =>
          Array.from({ length: n }, (_, i) => ({
            seq: since + 1 + i,
            data: JSON.stringify({ seq: since + 1 + i }),
          })),
      }),
    },
  }
  const read = async (cursor) =>
    (await new Response(history(db, cursor, 312)).json()).balls
  assert.deepEqual(await read(312), [])
  assert.deepEqual(await read(400), [])
  assert.deepEqual(
    (await read(9)).map((b) => b.seq),
    Array.from({ length: 303 }, (_, i) => i + 10),
  )
})
test('wire formats keep score and sequence identical', () => {
  const ball = deliver(start(), 6)
  const compact = JSON.parse(packet(ball))
  assert.deepEqual(JSON.parse(packet(ball, true)), ball)
  assert.equal(compact.score.runs, 6)
  assert.equal(compact.seq, ball.seq)
  assert.ok(packet(ball).length < packet(ball, true).length * 0.65)
})
test('recap picks three highlights and computes result even for invalid model text', async () => {
  const s = start(2, 65, 4)
  const rows = [deliver(s, 4)]
  const report = await inningsReport(
    { AI: { run: async () => ({ response: '42 42 100' }) } },
    s,
    rows,
  )
  assert.equal(report.highlights.length, 3)
  assert.equal(new Set(report.highlights).size, 3)
  assert.match(report.result, /Australia won with 59 balls left/)
  assert.doesNotMatch(JSON.stringify(report), /42|100/)
})
