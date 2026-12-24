const cacheName = 'krikbuzz-3'
self.addEventListener('push', (event) => {
  const data = event.data?.json()
  if (data?.body)
    event.waitUntil(
      self.registration.showNotification('Wicket! · Krikbuzz Live', {
        body: data.body,
        tag: 'demo-wicket',
        icon: '/mark.svg',
      }),
    )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((list) => list[0]?.focus() || self.clients.openWindow('/')),
  )
})
self.addEventListener('activate', (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('krikbuzz-') && k !== cacheName)
            .map((k) => caches.delete(k)),
        ),
      ),
  ),
)
self.addEventListener('install', (e) =>
  e.waitUntil(
    caches
      .open(cacheName)
      .then((c) =>
        c.addAll([
          '/',
          '/app.js',
          '/style.css',
          '/studio.css',
          '/studio.js',
          '/mark.svg',
          '/in.svg',
          '/au.svg',
          '/ground.svg',
          '/icons/audio-lines.svg',
          '/icons/mic.svg',
          '/icons/volume-2.svg',
          '/icons/square.svg',
          '/icons/arrow-right.svg',
          '/icons/x.svg',
          '/icons/sparkles.svg',
          '/manrope-latin-wght-normal.woff2',
          '/space-grotesk-latin-wght-normal.woff2',
        ]),
      ),
  ),
)
self.addEventListener('fetch', (e) => {
  if (
    e.request.method !== 'GET' ||
    new URL(e.request.url).pathname.startsWith('/api')
  )
    return
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)))
})
