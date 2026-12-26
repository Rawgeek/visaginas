const MAP_URL = new URL('/3d-map/', self.location.origin);
const CACHE_PREFIX = 'visaginas-community-';
// Bump for each map shell release and keep the data URLs in sync with index.html.
const CACHE_VERSION = '2026-12-26.2';
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;
const MAP_ASSETS = new Set([
  'gerosios.js',
  'locale.js?v=47b30d69',
  'location.js',
  'vendor/three-0.170.0/three.module.min.js',
  'vendor/three-0.170.0/addons/controls/OrbitControls.js',
  'vendor/three-0.170.0/addons/utils/BufferGeometryUtils.js',
  'data/city.json?v=e61b450c',
  'data/terrain.json?v=b740b901',
  'data/courtyards.json?v=d0d431cb',
  'data/house_overrides.json?v=72fe2fca',
  'data/canopy.json?v=3653a396',
].map((path) => new URL(path, MAP_URL).href));

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const existed = await caches.has(CACHE_NAME);
    const cache = await caches.open(CACHE_NAME);
    const requests = [MAP_URL.href, ...MAP_ASSETS].map((url) => new Request(url, {
      cache: 'reload',
      redirect: 'error',
    }));
    try {
      await cache.addAll(requests);
    } catch (error) {
      // A rollback can reinstall the version still serving open tabs.
      if (!existed) await caches.delete(CACHE_NAME);
      throw error;
    }
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Updates wait for old tabs to close before retiring their cached shell.
    const names = await caches.keys();
    const oldNames = names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME);
    await Promise.all(oldNames.map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function mapPage(request) {
  try {
    // Use the origin online and the current worker's shell on a network failure.
    return await fetch(request, { cache: 'no-store' });
  } catch (error) {
    // Keep the HTML from install paired with its precached assets.
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(MAP_URL.href);
    if (cached) return cached;
    throw error;
  }
}

async function mapAsset(request) {
  const cache = await caches.open(CACHE_NAME);
  return await cache.match(request.url) || fetch(request);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  // Presets live in the fragment. Keep the exact path and query allowlist.
  if (request.mode === 'navigate' && request.url.split('#', 1)[0] === MAP_URL.href) {
    event.respondWith(mapPage(request));
  } else if (MAP_ASSETS.has(request.url)) {
    event.respondWith(mapAsset(request));
  }
});
