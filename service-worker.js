'use strict';

// Bump the revision whenever the app shell changes. Updates wait for open tabs to close.
const CACHE_PREFIX = 'aisbp-shell-' + self.registration.scope + '::';
const CACHE_NAME = CACHE_PREFIX + 'v1';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'assets/favicon.svg', 'assets/favicon-dark.svg', 'assets/app-icon-192.png', 'assets/app-icon-512.png',
  'js/config.js',
  'js/core/util.js', 'js/core/catalog.js', 'js/core/tags.js', 'js/core/annotations.js',
  'js/core/model.js', 'js/core/naming.js', 'js/core/layout.js', 'js/core/azure.js',
  'js/core/store.js', 'js/core/storage.js',
  'js/render/svg.js', 'js/render/icons.js',
  'js/export/package.js', 'js/export/infrastructure.js', 'js/export/embedded.js',
  'js/export/zip.js', 'js/export/drawio.js', 'js/export/archimate.js', 'js/export/mermaid.js', 'js/export/raster.js',
  'js/azure/arm.js', 'js/azure/auth.js',
  'js/ui/theme.js', 'js/ui/dom.js', 'js/ui/annotation-editor.js', 'js/ui/palette.js',
  'js/ui/explorer.js', 'js/ui/properties.js', 'js/ui/canvas.js', 'js/ui/dialogs.js',
  'js/ui/exporter.js', 'js/ui/azure.js', 'js/ui/pwa.js', 'js/app.js'
].map((path) => new URL(path, self.registration.scope).href);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys
    .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
    .map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  // Never cache API calls, Azure authentication, remote icons or arbitrary user URLs.
  if (request.method !== 'GET' || request.headers.has('Authorization') ||
      request.headers.has('X-API-Key') || url.search || !SHELL.includes(url.href)) return;
  event.respondWith(caches.open(CACHE_NAME).then(async (cache) => {
    const cached = await cache.match(request);
    return cached || fetch(request);
  }));
});
