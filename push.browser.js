// Run explicitly. Uses a disposable regular Chrome profile and real push delivery.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const origin = process.argv[2] || 'http://127.0.0.1:8790'
const ctx = await chromium.launchPersistentContext('', {
  channel: 'chrome',
  permissions: ['notifications'],
  ignoreDefaultArgs: ['--disable-background-networking'],
})
const page = ctx.pages()[0]
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function receipt(path) {
  return page.evaluate(async (path) => {
    const hit = await (await caches.open('push-receipts')).match(path)
    return hit ? await hit.json() : null
  }, path)
}
try {
  await page.goto(origin)
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.click('#bell')
  await page.waitForFunction(
    () => !document.getElementById('bell').disabled,
    null,
    { timeout: 65000 },
  )
  const enabled = await page.evaluate(
    () => Number(localStorage.wicketExpiry) > Date.now(),
  )
  assert.ok(enabled, await page.innerText('#toast'))
  for (let i = 0; i < 20 && !(await receipt('/push-confirmed')); i++)
    await wait(1000)
  assert.ok(await receipt('/push-confirmed'), 'No push confirmation received')
  console.log('Confirmation displayed by service worker')
  await page.goto('about:blank')
  const root = origin + '/api/matches/demo/'
  let seq = (await (await fetch(root + 'state')).json()).balls[0].seq
  let wicket
  for (let i = 0; i < 72 && !wicket; i++) {
    await wait(3000)
    const { balls } = await (await fetch(root + 'balls?since=' + seq)).json()
    wicket = balls.find((b) => b.result === 'W')
    seq = balls.at(-1)?.seq ?? seq
  }
  assert.ok(wicket, 'No wicket during test window')
  await wait(9000)
  const reopen = Date.now()
  await page.goto(origin)
  const delivered = await receipt('/push-wicket')
  assert.ok(
    delivered?.seq >= wicket.seq && delivered.at <= reopen,
    'Missing background wicket receipt',
  )
  console.log(
    'Wicket delivered with no match page open. Sequence',
    delivered.seq,
  )
} finally {
  try {
    if (page.url() === 'about:blank') await page.goto(origin)
    await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.getSubscription()
      if (sub) {
        await fetch('/api/matches/demo/alerts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription: sub.toJSON(), enabled: false }),
        })
        await sub.unsubscribe()
      }
      for (const n of await reg.getNotifications()) n.close()
    })
  } finally {
    await ctx.close()
  }
}
