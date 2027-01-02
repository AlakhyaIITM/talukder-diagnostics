// Service worker: lets the site open without a connection, and shows phone notifications.
//
// Files: always asked from the network first, so a new version is used as soon as it is published;
// the saved copy is used only when the network can't be reached. Data from Supabase is never kept here.
// Notifications: the send-push Edge Function sends { title, body, url, tag }; tapping one opens that page.
const CACHE = 'td-app-v1';
const SHELL = ['./', 'index.html', 'css/styles.css', 'manifest.webmanifest', 'assets/logo.svg', 'assets/icon-192.png'];
const scope = new URL(self.registration.scope);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

const ours = (url) => url.origin === scope.origin && url.pathname.startsWith(scope.pathname);
const keep = (req, res) => { if (res.ok && res.type === 'basic') caches.open(CACHE).then((c) => c.put(req, res)); };

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (!ours(url) || url.pathname.endsWith('/sw.js')) return;
  if (req.mode === 'navigate') {
    // every page is index.html (the route is in the #hash)
    e.respondWith(fetch(req).then((res) => { keep(new Request(scope.href), res.clone()); return res; })
      .catch(() => caches.match(scope.href).then((r) => r || caches.match('index.html'))));
    return;
  }
  // code is checked with the site every time (the browser's own copy may be hours old); pictures may use it
  const fresh = /\.(js|css|webmanifest)$/.test(url.pathname) ? fetch(req, { cache: 'no-cache' }) : fetch(req);
  e.respondWith(fresh.then((res) => { keep(req, res.clone()); return res; })
    .catch(() => caches.match(req).then((r) => r || Response.error())));
});

// the page tells us which files it loaded before this worker was in charge (the first visit)
self.addEventListener('message', (e) => {
  if (e.data?.type !== 'cache' || !Array.isArray(e.data.urls)) return;
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(e.data.urls.slice(0, 200).map(async (u) => {
    const url = new URL(u, scope);
    if (!ours(url) || url.pathname.endsWith('/sw.js') || await c.match(url.href)) return;
    try { const res = await fetch(url.href); if (res.ok && res.type === 'basic') await c.put(url.href, res); } catch { /* offline: next time */ }
  }))));
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data?.text() || '' }; }
  e.waitUntil(self.registration.showNotification(d.title || "Talukder's Diagnostics", {
    body: d.body || '',
    icon: 'assets/icon-192.png',
    tag: d.tag || undefined,
    data: { url: typeof d.url === 'string' && d.url.startsWith('#/') ? d.url : '#/' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const hash = e.notification.data?.url || '#/';
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = wins.find((w) => ours(new URL(w.url)));
    if (win) { await win.focus(); win.postMessage({ type: 'open', url: hash }); return; }
    await self.clients.openWindow(scope.href + hash);
  })());
});
