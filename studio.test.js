import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const context = await browser.newContext({ permissions: ['notifications'] })
  const p = await context.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  const origin = process.argv[2] || 'http://127.0.0.1:8790'
  await p.goto(origin)
  await p.waitForSelector('#columns button:enabled')
  assert.equal(await p.locator('#columns button').count(), 10)
  await p.locator('#columns button:enabled').first().click()
  await p.click('#follow')
  await p.click('#cardTab')
  assert.equal(await p.locator('table').count(), 2)
  await p.click('#statsTab')
  await p.waitForSelector('.worm polyline', { state: 'attached' })
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  const cdp = await context.newCDPSession(p)
  const registrations = []
  cdp.on(
    'ServiceWorker.workerRegistrationUpdated',
    ({ registrations: updates }) => registrations.push(...updates),
  )
  await cdp.send('ServiceWorker.enable')
  await p.waitForTimeout(700)
  const registration = registrations.find((r) => r.scopeURL === origin + '/')
  assert.ok(registration)
  // Inject a test event into this isolated browser. No subscription leaves the machine.
  await cdp.send('ServiceWorker.deliverPushMessage', {
    origin,
    registrationId: registration.registrationId,
    data: JSON.stringify({ seq: 1, body: 'Test wicket' }),
  })
  await p.waitForFunction(
    async () => {
      const reg = await navigator.serviceWorker.ready
      const notes = await reg.getNotifications({ tag: 'demo-wicket' })
      return notes.some((n) => n.body === 'Test wicket')
    },
    null,
    { timeout: 9000 },
  )
  await p.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready
    for (const n of await reg.getNotifications()) n.close()
  })
  assert.deepEqual(errors, [])
  console.log(
    'Over selection, live follow, both cards, run chart and service worker push event OK',
  )
} finally {
  await browser.close()
}
