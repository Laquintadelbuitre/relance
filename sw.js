// Change ce numéro à chaque mise à jour du moteur ou des modèles.
const V = 'relance-1', LOURD = /\.(bin|onnx|mp4|woff2|mjs)$/;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('relance-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
// en-têtes nécessaires au calcul sur plusieurs cœurs, que GitHub Pages ne permet pas de régler
const iso = r => { if (!r || r.type === 'opaque' || r.status === 0) return r; const h = new Headers(r.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin'); return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h }); };
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url); if (q.method !== 'GET' || u.origin !== location.origin || q.headers.has('range')) return;
  e.respondWith((async () => {
    const c = await caches.open(V), old = await c.match(q, { ignoreSearch: true }); if (old && LOURD.test(u.pathname)) return iso(old);
    try { const r = await fetch(q); if (r.ok) c.put(q, r.clone()).catch(() => {}); return iso(r); } catch (err) { if (old) return iso(old); throw err; }
  })());
});
