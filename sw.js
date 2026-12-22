// Blora offline cache. Bump VERSION whenever a file in SHELL changes.
// Shell files are cached at install; everything else is cached the first time it is used
// (network first for pages so updates arrive quickly, cache first for the big static files).
const VERSION = 'roptr-v70';
const SHELL = ['./', './index.html', './manifest.webmanifest', './core/brand.css', './core/profile.js', './core/i18n.js', './core/controls.js', './core/pay.js', './core/filter.js', './core/avatar.js', './core/voice.js', './pass/', './help/', './core/lang/en.js', './core/lang/tr.js', './core/logo.js', './locker/', './locker/index.html', './friends/', './friends/index.html', './player/', './player/index.html', './core/ui.css',
  './engine/parts.js', './lib/three.module.min.js', './lib/addons/RoundedBoxGeometry.js',
  './icons/icon-192.png', './icons/icon-512.png', './worlds/', './worlds/index.html', './build/', './build/index.html', './core/worldcode.js', './core/report.js',
  './games/war/', './games/war/index.html', './games/war/game.js', './games/war/voxel.js', './games/war/maps.js', './games/war/audio.js', './games/war/weapons.js', './core/catalog.js',
  './games/fun/shell.js', './games/fun/fun.css', './games/obby/', './games/obby/index.html', './games/obby/obby.js', './assets/thumbs/obby.png', './games/fun/nav.js', './games/fun/net.js', './games/hide/', './games/hide/index.html', './games/hide/hide.js', './assets/thumbs/hide.png', './games/defend/', './games/defend/index.html', './games/defend/defend.js', './assets/thumbs/defend.png', './games/factory/', './games/factory/index.html', './games/factory/factory.js', './assets/thumbs/factory.png', './games/city/', './games/city/index.html', './games/city/city.js', './assets/thumbs/city.png',
  './assets/thumbs/war-dock.png', './assets/thumbs/war-towers.png', './assets/thumbs/war-valley.png', './assets/thumbs/war-resort.png', './assets/thumbs/war-refinery.png', './assets/thumbs/war-airfield.png', './assets/thumbs/war-souk.png', './assets/thumbs/war-station.png', './assets/thumbs/war-farm.png', './assets/thumbs/war-site.png', './assets/thumbs/war-quarry.png', './assets/thumbs/war-stadium.png',
  './assets/fonts/cairo-arabic-700-normal.woff2', './assets/fonts/cairo-arabic-900-normal.woff2',
  './assets/fonts/cairo-latin-700-normal.woff2', './assets/fonts/cairo-latin-900-normal.woff2',
  './assets/fonts/lilita-one-latin-400-normal.woff2', './assets/fonts/lilita-one-latin-ext-400-normal.woff2'];
const STATIC = /\.(js|woff2|png|jpg|webp|css)$/;
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/')) return;   // game server, login etc. never cached
  e.respondWith((async () => {
    const c = await caches.open(VERSION), hit = await c.match(e.request);
    if (hit && STATIC.test(u.pathname)) return hit;
    try { const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r; }
    catch (err) { return hit || c.match('./index.html'); }
  })());
});
