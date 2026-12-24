import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 850 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  // Stub the hardware boundaries. Requests still hit the real match server.
  await p.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        setTimeout(
          () =>
            this.onresult({
              results: [[{ transcript: 'What happened in over one?' }]],
            }),
          120,
        )
      }
      abort() {}
    }
    window.spoken = []
    window.speechSynthesis.speak = (item) => window.spoken.push(item.text)
    window.speechSynthesis.cancel = () =>
      (window.stops = (window.stops || 0) + 1)
  })
  await p.goto(process.argv[2] || 'http://127.0.0.1:8787')
  await p.waitForFunction(
    () => document.getElementById('live').textContent === 'LIVE',
  )
  await p.click('#filters button:nth-child(2)')
  assert.ok(
    await p
      .locator('.delivery .bubble')
      .evaluateAll((items) =>
        items.every((el) => ['4', '6'].includes(el.textContent)),
      ),
  )
  await p.click('#ask')
  await p.click('#mic')
  await p.waitForFunction(() => window.spoken.length === 1)
  const answer = await p.innerText('#answer')
  assert.match(answer, /Over 1 by/)
  assert.equal(await p.evaluate(() => window.spoken[0]), answer)
  await p.click('#read')
  await p.click('#read')
  assert.equal(await p.evaluate(() => window.spoken.length), 2)
  await p.screenshot({ path: 'screens/ask.png' })
  await p.keyboard.press('Escape')
  await p.waitForFunction(() => window.stops === 2)
  await p.click('#ask')
  await p.fill('#q', 'How many sixes?')
  await p.click('#sendAsk')
  await p.waitForSelector('#read:visible')
  assert.equal(await p.evaluate(() => window.spoken.length), 2)
  await p.keyboard.press('Escape')
  await p.setViewportSize({ width: 1280, height: 940 })
  await p.evaluate(() => window.scrollTo(0, 0))
  await p.screenshot({ path: 'screens/new.png' })
  assert.deepEqual(errors, [])
  console.log(
    'Voice question, exact automatic response, stop, replay, close, quiet typed question, filters OK',
  )
} finally {
  await browser.close()
}
