// Twinly service worker: serves thumbnails made by the page, and adds cross-origin isolation headers
// so the on-device AI model can use several CPU threads.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

async function thumb(event, url) {
  let client = event.clientId ? await self.clients.get(event.clientId) : null;
  if (!client) { const all = await self.clients.matchAll({ type: 'window' }); client = all[0]; }
  if (!client) return new Response(null, { status: 404 });
  const ch = new MessageChannel();
  const got = new Promise((res) => { ch.port1.onmessage = (m) => res(m.data); setTimeout(() => res(null), 60000); });
  client.postMessage({ type: 'thumb', p: url.searchParams.get('p'), w: Number(url.searchParams.get('w')) || 320 }, [ch.port2]);
  const blob = await got;
  return blob ? new Response(blob, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'no-store' } }) : new Response(null, { status: 404 });
}

function isolate(res) {
  if (!res || res.status === 0 || res.type === 'opaque') return res;
  const h = new Headers(res.headers);
  h.set('Cross-Origin-Embedder-Policy', 'credentialless');
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/__thumb')) { event.respondWith(thumb(event, url)); return; }
  if (event.request.cache === 'only-if-cached' && event.request.mode !== 'same-origin') return;
  event.respondWith(fetch(event.request).then(isolate).catch(() => fetch(event.request)));
});
