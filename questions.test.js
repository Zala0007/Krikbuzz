import { test } from 'node:test'
import assert from 'node:assert/strict'
import { answer } from './ai.js'
import { start, deliver } from './game.js'

const s = start()
const rows = ['Wd', 4, 6, 0, 0, 0, 0, 'W', 1].map((r) =>
  structuredClone(deliver(s, r)),
)
const ask = (q) => answer({}, q, s, rows)
test('natural over, span and ball questions use stored deliveries', async () => {
  assert.match(
    await ask('What happened in over one?'),
    /11 runs, 0 wickets, 2 boundaries/,
  )
  assert.match(await ask('What was the score after over 1?'), /11 for 0/)
  assert.match(
    await ask('What happened on ball 0.2?'),
    /Six! India were 11 for 0/,
  )
  assert.match(await ask('Runs in the last 2 balls?'), /1 run, 1 wicket/)
  assert.match(await ask('What happened in over 9?'), /can’t/)
})
test('player, partnership, dismissal and matchup answers', async () => {
  assert.match(
    await ask('How many runs did Rohit score?'),
    /Sharma scored 10 off 6/,
  )
  assert.match(await ask('Sharma against Hazlewood'), /10 off 6 balls/)
  assert.match(await ask('Who was the last wicket?'), /Gill fell/)
  assert.match(await ask('Current partnership?'), /added 1/)
  assert.match(await ask('What will the score be?'), /can’t/)
})
test('semantic questions can select computed facts but never model numbers', async () => {
  const env = {
    AI: {
      run: async () => ({ response: 'India_extras and 400 invented runs' }),
    },
  }
  assert.match(
    await answer(env, 'Did the fielding side gift any runs?', s, rows),
    /^1 extras?, including 1 wides? and 0 no-balls\.$/,
  )
})
test('first innings remains available during the chase', async () => {
  const first = start()
  const game = [4, ...Array(10).fill('W')].map((r) =>
    structuredClone(deliver(first, r)),
  )
  const second = deliver(first, 2)
  game.push(second)
  const wrongInnings = {
    AI: {run:async()=>({response:'India_bowler'})}
  }
  assert.match(await answer(wrongInnings,'Who is bowling?',second.score,game),/Siraj/)
  const abstain = {AI:{run:async()=>({response:'none'})}}
  assert.match(await answer(abstain,'What was the last delivery?',second.score,game),/Siraj/)
  assert.match(await answer({},'How many runs did Rohit make?',second.score,game),/Sharma scored 4/)
  assert.match(
    await answer({}, 'India score?', second.score, game),
    /India have 4 for 10/,
  )
  assert.match(
    await answer({}, 'What is the target?', second.score, game),
    /target is 5/,
  )
})
