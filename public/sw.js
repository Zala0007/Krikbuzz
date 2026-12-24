const cacheName = 'krikbuzz-2'
self.addEventListener('install', (e) =>
  e.waitUntil(
    caches
      .open(cacheName)
      .then((c) =>
        c.addAll([
          '/',
          '/app.js',
          '/style.css',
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
