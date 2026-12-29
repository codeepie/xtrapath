const CACHE_NAME = 'xtrapath-v184';
const urlsToCache = [
  '/',
  '/manifest.json',
  '/styles/style.css',
  '/styles/pwa.css?v=1',
  '/views/explore.html',
  '/views/reels.html',
  '/views/community.html',
  '/views/profile.html',
  '/views/dashboard.html',
  '/views/settings.html',
  '/views/xtraTools.html',
  '/views/xtraAnim.html',
  '/views/movieStudio.html',
  '/views/xtraBook.html',
  '/views/xtragraph.html',
  '/views/xtraCourse.html',
  '/views/xtraArticle.html',
  '/views/bookView.html',
  '/views/courseView.html',
  '/views/articleView.html',
  '/views/store.html',
  '/views/waitlist.html',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(urlsToCache.map((url) => cache.add(url)))
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = req.url || '';
  // Never cache or serve stale API, auth, render, or upload traffic.
  if (
    url.includes('/api/') ||
    url.includes('/render') ||
    url.includes('/status') ||
    url.includes('/upload') ||
    url.includes('/webhook')
  ) {
    return;
  }

  // Network-first with offline cache fallback.
  event.respondWith(
    fetch(req).catch(() => caches.match(req))
  );
});
