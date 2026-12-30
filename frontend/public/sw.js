// The service worker of the installed Nestnbest app.
// It does one thing: when a page cannot be loaded because there is no internet, it shows a
// friendly "no internet" page instead of the browser's error. It keeps no copies of pages,
// listings or API answers, so nobody ever sees old prices or an old version of the site.
const CACHE = 'nestnbest-offline-v1'
const OFFLINE_FILES = ['/offline.html', '/offline.css', '/icon-192.png']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(OFFLINE_FILES)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  // Remove what an older version of this file stored
  event.waitUntil(
    caches.keys().then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name)))).then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  // Opening or reloading a page: use the network; without it, show the offline page
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/offline.html')))
    return
  }
  // The few files the offline page itself needs
  if (OFFLINE_FILES.includes(url.pathname)) {
    event.respondWith(fetch(request).catch(() => caches.match(url.pathname)))
  }
  // Everything else goes to the network as usual
})
