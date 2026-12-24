import { buildPushPayload } from '@block65/webcrypto-web-push'

const origins = [
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
  'wns.windows.com',
]
export function validSubscription(sub) {
  try {
    const url = new URL(sub.endpoint)
    return (
      url.protocol === 'https:' &&
      !url.port &&
      !url.username &&
      !url.password &&
      origins.some(
        (domain) =>
          url.hostname === domain || url.hostname.endsWith('.' + domain),
      ) &&
      /^[A-Za-z0-9_-]{87}$/.test(sub.keys.p256dh) &&
      /^[A-Za-z0-9_-]{22}$/.test(sub.keys.auth)
    )
  } catch {
    return false
  }
}
export async function keys(store) {
  const found = await store.get('vapid')
  if (found) return found
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  )
  const key = await crypto.subtle.exportKey('jwk', pair.privateKey)
  const raw = await crypto.subtle.exportKey('raw', pair.publicKey)
  const publicKey = btoa(String.fromCharCode(...new Uint8Array(raw)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
  const vapid = {
    subject: 'https://github.com/Zala0007/Krikbuzz',
    privateKey: key.d,
    publicKey,
  }
  await store.put('vapid', vapid)
  return vapid
}
export async function wicketPush(query, store, b) {
  query('DELETE FROM alerts WHERE expires<=?', Date.now())
  const subs = query('SELECT * FROM alerts')
  if (!subs.length) return
  const vapid = await keys(store)
  const data = JSON.stringify({
    seq: b.seq,
    body:
      b.batter +
      ' is out! ' +
      b.score.runs +
      ' for ' +
      b.score.wickets +
      ' after ' +
      b.score.overs +
      ' overs.',
  })
  for (let i = 0; i < subs.length; i += 5) {
    await Promise.allSettled(
      subs.slice(i, i + 5).map(async (row) => {
        const options = await buildPushPayload(
          { data, options: { ttl: 40 } },
          JSON.parse(row.data),
          vapid,
        )
        const r = await fetch(row.endpoint, {
          ...options,
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
        })
        if ([404, 410].includes(r.status))
          query('DELETE FROM alerts WHERE endpoint=?', row.endpoint)
        await r.body?.cancel()
      }),
    )
  }
}
