/* VINOTH BOOKS — Production Static-Only Service Worker (Vite 8 compatible)
 *
 * Security & Integrity Rules:
 * - NEVER intercept or cache /api/*, /uploads/*, /__/*, SSE, auth, admin, Razorpay, or PDF downloads.
 * - NEVER cache non-GET requests (POST, PUT, PATCH, DELETE).
 * - NEVER intercept cross-origin APIs (Firebase Auth, Firestore, Google OAuth, Razorpay).
 * - ONLY cache versioned static app assets, official icon files, and safe Google Fonts.
 * - Clean up ONLY caches created by this PWA (prefix: "vinoth-books-static-").
 */

const CACHE_PREFIX = 'vinoth-books-static-';
const STATIC_CACHE = `${CACHE_PREFIX}v1`;
const FONT_CACHE = `${CACHE_PREFIX}fonts-v1`;

const PRECACHE_ASSETS = [
  '/offline.html',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/favicon-32x32.png',
  '/apple-touch-icon.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
];

const STATIC_ICON_PATHS = new Set(PRECACHE_ASSETS);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .catch(() => undefined)
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith(CACHE_PREFIX) &&
                key !== STATIC_CACHE &&
                key !== FONT_CACHE
            )
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isSafeFontOrigin(url) {
  return (
    url.origin === 'https://fonts.googleapis.com' ||
    url.origin === 'https://fonts.gstatic.com'
  );
}

function isBypassedSameOriginPath(pathname) {
  return (
    pathname.startsWith('/api/') ||
    pathname === '/api' ||
    pathname.startsWith('/uploads/') ||
    pathname.startsWith('/__/') ||
    pathname.startsWith('/sw.js')
  );
}

function isImmutableBuiltAsset(pathname) {
  // Vite outputs content-hashed bundles under /assets/
  return (
    pathname.startsWith('/assets/') &&
    /\.(?:js|css|woff2?|ttf|png|jpg|jpeg|webp|svg|ico)$/i.test(pathname)
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // 1. Never intercept non-GET requests (login, checkout, publishing, support, webhooks, etc.)
  if (request.method !== 'GET') {
    return;
  }

  // 2. Never intercept SSE streams or authenticated header requests
  const acceptHeader = request.headers.get('accept') || '';
  if (acceptHeader.includes('text/event-stream') || request.headers.has('authorization')) {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return;
  }

  // 3. Cross-origin traffic: NEVER intercept Firebase, Google OAuth, Razorpay, Supabase, etc.
  //    Only cache public Google Fonts stylesheets/font binaries.
  if (url.origin !== self.location.origin) {
    if (!isSafeFontOrigin(url)) {
      return;
    }

    event.respondWith(
      caches.open(FONT_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((response) => {
            if (response && (response.status === 200 || response.type === 'opaque')) {
              cache.put(request, response.clone()).catch(() => undefined);
            }
            return response;
          });
        })
      )
    );
    return;
  }

  // 4. Same-origin sensitive/dynamic routes: NEVER intercept or cache
  if (isBypassedSameOriginPath(url.pathname)) {
    return;
  }

  // 5. Page navigations: Network-only so fresh HTML/auth/admin state is always served;
  //    show honest offline page ONLY when network fails.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cachedOffline = await caches.match('/offline.html');
        if (cachedOffline) return cachedOffline;
        return new Response('You are currently offline. Please reconnect and reload.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      })
    );
    return;
  }

  // 6. Manifest: Network-first so updated app metadata propagates quickly
  if (url.pathname === '/manifest.webmanifest') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches
              .open(STATIC_CACHE)
              .then((cache) => cache.put(request, copy))
              .catch(() => undefined);
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // 7. Content-hashed built assets & precached PWA icon files: Cache-first
  if (isImmutableBuiltAsset(url.pathname) || STATIC_ICON_PATHS.has(url.pathname)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((response) => {
            if (response && response.status === 200 && response.type === 'basic') {
              cache.put(request, response.clone()).catch(() => undefined);
            }
            return response;
          });
        })
      )
    );
  }
});
