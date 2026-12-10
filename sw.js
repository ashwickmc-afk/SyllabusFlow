/* SyllabusFlow service worker — hand-written, no build-time framework.
 * Placeholders are replaced by vite.config.ts after the production build.
 */
'use strict';

const CACHE_VERSION = '0.1.0-1796893957685';
const CACHE_PREFIX = 'syllabusflow-';
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;
const PRECACHE_URLS = ["./","./index.html","./manifest.webmanifest","./favicon.svg","./icons/icon-192.svg","./icons/icon-512.svg","./icons/icon-maskable-192.svg","./icons/icon-maskable-512.svg","./assets/index-BmCQWp8o.js","./assets/style-B_LViaGe.css"];
const NAVIGATION_FALLBACK = './index.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

/** Cache-first for static, same-origin assets. */
async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, { ignoreSearch: false });
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type === 'basic') {
    cache.put(request, response.clone());
  }
  return response;
}

/**
 * Network-first for navigations so a new deployment is picked up when online,
 * with the precached app shell as the offline fallback.
 */
async function navigationResponse(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response.ok) {
      await cache.put(NAVIGATION_FALLBACK, response.clone());
    }
    return response;
  } catch (error) {
    const fallback = await cache.match(NAVIGATION_FALLBACK);
    if (fallback) return fallback;
    const shell = await cache.match('./');
    if (shell) return shell;
    return new Response('SyllabusFlow is offline and the app shell is not cached yet.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(navigationResponse(request));
    return;
  }

  if (request.destination === 'script' || request.destination === 'style') {
    event.respondWith(cacheFirst(request));
    return;
  }

  if (request.destination === 'image' || request.destination === 'font') {
    event.respondWith(cacheFirst(request));
  }
});
