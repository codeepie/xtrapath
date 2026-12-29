const CACHE_NAME = 'xtraanim-v187'; // Increment version to force update
const urlsToCache = [
  '/', // Root path serves index.html
  '/views/explore.html',
  '/views/reels.html',
  '/views/community.html',
  '/views/profile.html',
  '/views/dashboard.html',
  '/views/settings.html',
  '/views/xtraTools.html',
  '/views/xtraAnim.html',
  '/views/perfectStickman.html',
  '/views/movieStudio.html',
  '/views/xtragraph.html',
  '/xtragraph/',
  '/views/xtraBook.html',
  '/views/xtraCourse.html',
  '/views/xtraArticle.html',
  '/views/researchLab.html',
  '/views/researchLabEditor.html',
  '/views/courseView.html',
  '/views/bookView.html',
  '/views/articleView.html',
  '/views/explainView.html',
  '/views/lineage.html',
  '/views/courseGraph.html',
  '/views/store.html',
  '/views/admin.html',
  '/styles/style.css',
  '/viewmodel/notification_manager.js',
  '/viewmodel/explanation_engine.js',
  '/viewmodel/research_manager.js',
  // Cache versioned scripts to ensure offline reliability with the correct versions
  '/viewmodel/script.js?v=67',
  '/viewmodel/dashboard_script.js?v=42',
  '/viewmodel/xtraTools_script.js?v=23',
  '/viewmodel/store_script.js?v=49',
  '/viewmodel/course_script.js?v=20',
  '/viewmodel/course_view_script.js?v=23',
  '/viewmodel/book_view_script.js?v=57',
  '/viewmodel/book_script.js?v=57',
  '/viewmodel/article_script.js?v=58',
  '/viewmodel/graph_script.js?v=20',
  '/viewmodel/mermaid_handler.js?v=23',
  '/viewmodel/katex_handler.js?v=23',
  '/viewmodel/jsxgraph_handler.js?v=23',
  '/viewmodel/zdog_handler.js?v=23',
  '/viewmodel/anime_handler.js?v=1',
  '/viewmodel/rough_handler.js?v=1',
  '/viewmodel/two_handler.js?v=1',
  '/viewmodel/cartoon_handler.js?v=1',
  '/viewmodel/sound_handler.js?v=1',
  '/viewmodel/engine_manager.js?v=1',
  '/viewmodel/payment_manager.js?v=1',
  '/viewmodel/social_manager.js?v=2',
  '/viewmodel/tools_manager.js?v=1',
  '/viewmodel/admin_manager.js?v=2',
  '/viewmodel/story_manager.js?v=1',
  '/manifest.json'
];

self.addEventListener('install', event => {
  self.skipWaiting(); // Force activation immediately
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(urlsToCache))
  );
});

self.addEventListener('activate', event => {
  // This cleanup process ensures that your PWA uses only the latest assets.
  const cacheWhitelist = [CACHE_NAME];
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (cacheWhitelist.indexOf(cacheName) === -1) {
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim()) // Take control of all clients immediately
  );
});

self.addEventListener('fetch', event => {
  // 1. Ignore API calls (POST requests or specific endpoints)
  if (event.request.method !== 'GET' ||
    event.request.url.includes('/render') ||
    event.request.url.includes('/status') ||
    event.request.url.includes('/upload')) {
    return;
  }

  // 2. Network First, Fallback to Cache.
  // This is a robust strategy that ensures users get the latest updates as soon
  // as they are available, while still providing offline access if the network fails.
  event.respondWith(
    fetch(event.request).catch(() => {
      // If the network request fails (e.g., offline),
      // try to serve the response from the cache.
      return caches.match(event.request);
    })
  );
});