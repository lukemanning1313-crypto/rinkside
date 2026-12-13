// Offline support for the bench: on first install, save the whole app. After that the saved copy always wins a slow race,
// because rink Wi-Fi is often connected and going nowhere.
// One rule holds it together: a page is only saved once every script and style it needs is saved too, so the copy
// used with no signal is always complete. If the signal dies halfway, the old copy stays.
const CACHE = 'rinkside-v4';
const PATIENCE = 2500;

async function keep(res) {
  const cache = await caches.open(CACHE);
  const html = await res.clone().text();
  const assets = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => new URL(m[1], self.registration.scope).href);
  const needed = assets.filter((a) => /\.(js|css)$/.test(a));
  // a rink's Wi-Fi sign-in page is not the app
  if (!res.ok || !needed.some((a) => a.endsWith('.js'))) throw new Error('not the app');
  await Promise.all(needed.map(async (a) => { if (!(await cache.match(a))) await cache.add(a); }));
  await cache.put('./', res);
  // icons and fonts are nice to have: without them the app still runs
  const extra = assets.filter((a) => !needed.includes(a));
  for (const css of needed.filter((a) => a.endsWith('.css'))) {
    const text = await (await cache.match(css)).text();
    extra.push(...[...text.matchAll(/url\(([^)]+)\)/g)].map((m) => new URL(m[1].replace(/["']/g, ''), css).href).filter((u) => u.endsWith('.woff2')));
  }
  await Promise.all(extra.map(async (u) => { if (!(await cache.match(u))) await cache.add(u).catch(() => {}); }));
}

// If this fails, the browser keeps the version that works and tries again next time.
self.addEventListener('install', (e) => { e.waitUntil(fetch('./', { cache: 'no-store' }).then(keep).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function answer(e) {
  const req = e.request;
  const cache = await caches.open(CACHE);
  const page = req.mode === 'navigate';
  const saved = (await cache.match(req, { ignoreSearch: true })) ?? (page ? await cache.match('./') : undefined);
  // built files carry a hash in their name, so a saved one is never out of date
  if (saved && new URL(req.url).pathname.includes('/assets/')) return saved;
  const net = fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); later(page ? keep(copy) : cache.put(req, copy)); }
    return res;
  });
  if (!saved) return net;
  const wait = new Promise((r) => setTimeout(() => r(saved), PATIENCE));
  return Promise.race([net.catch(() => saved), wait]);

  function later(work) { const quiet = work.catch(() => {}); try { e.waitUntil(quiet); } catch { /* already answered; it still finishes if it can */ } }
}
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(answer(e));
});
