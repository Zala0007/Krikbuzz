import { test } from 'node:test'
import assert from 'node:assert/strict'
import { start, deliver, next, points } from './game.js'
import { answer, commentary } from './ai.js'
test('wide and no ball add extras and lock over without consuming a ball', () => {
  const s = start()
  for (const x of ['Wd', 'Nb']) deliver(s, x)
  assert.deepEqual(next(s), { innings: 1, over: 2 })
  assert.equal(s.runs, 2)
  assert.equal(s.legal, 0)
  deliver(s, 1)
  assert.equal(s.strike, 1)
  assert.equal(s.rate, '18.00')
  for (let i = 0; i < 5; i++) deliver(s, 0)
  assert.equal(s.overs, '1.0')
  assert.equal(s.strike, 0)
  assert.equal(next(s).over, 2)
  deliver(s, 4)
  assert.equal(s.overRuns, 4)
})
test('all out, chase, loop without sequence reset', () => {
  const s = start()
  for (let i = 0; i < 10; i++) deliver(s, 'W')
  assert.ok(s.ended)
  const chase = deliver(s, 1)
  assert.equal(chase.score.target, 1)
  assert.ok(chase.score.ended)
  const b = deliver(chase.score, 2)
  assert.equal(b.seq, 12)
  assert.equal(b.innings, 3)
  assert.equal(b.score.target, null)
})
test('bucket edges and adjacent picks', () => {
  assert.deepEqual(
    [5, 6, 10, 11].map((n) => points(n, '6-10')),
    [3, 10, 10, 3],
  )
  assert.equal(points(11, '0-5'), 0)
  assert.equal(points(0, '11+'), 0)
})
test('Gemma response adds commentary without changing delivery facts', async () => {
  const env = {
    AI: { run: async () => ({ choices: [{ message: { content: 'What a hit!' } }] }) },
  }
  const b = deliver(start(), 6)
  const before = structuredClone(b.score)
  assert.match(await commentary(env, b), /What a hit! Six! R. Sharma adds 6/)
  assert.deepEqual(b.score, before)
  assert.equal(b.ai, true)
})
test('a full innings ends on the sixtieth legal delivery', () => {
  const s = start()
  for (let i = 0; i < 59; i++) deliver(s, 0)
  deliver(s, 'Wd')
  assert.equal(s.ended, false)
  assert.equal(s.overs, '9.5')
  deliver(s, 4)
  assert.equal(s.ended, true)
  assert.deepEqual(next(s), { innings: 2, over: 1 })
  assert.equal(deliver(s, 1).score.target, 6)
})
test('untrusted generated stats cannot reach readers', async () => {
  const env = {
    AI: { run: async () => ({ response: '999 runs by an alien' }) },
  }
  const b = deliver(start(), 4)
  assert.equal(await commentary(env, b), b.commentary)
  assert.match(
    await answer(env, 'who is the top scorer?', b.score),
    /Sharma.*4 off 1/,
  )
  assert.match(await answer(env, 'what is the weather?', b.score), /can’t/)
})
