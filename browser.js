import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(process.argv[2] || 'http://127.0.0.1:8787')
  await page.waitForFunction(
    () => document.getElementById('live').textContent === 'LIVE',
  )
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 860 })
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
  }
  await page.click('#ask')
  await page.locator('.sample').first().click()
  await page.waitForFunction(
    () =>
      document.getElementById('answer').textContent.includes('off') ||
      document.getElementById('answer').textContent.includes('legal'),
  )
  await page.keyboard.press('Escape')
  await page.click('#rank')
  await page.keyboard.press('Escape')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await context.setOffline(true)
  await page.reload()
  await page.click('#cardTab')
  await page.waitForSelector('#feed .row')
  assert.deepEqual(errors, [])
  console.log(
    'Fresh session, layout, Q&A, leaderboard and offline scorecard OK',
  )
} finally {
  await browser.close()
}
