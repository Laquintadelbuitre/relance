// Change ce numéro à chaque mise à jour du moteur ou des modèles.
const V = 'relance-8', LOURD = /\.(bin|onnx|mp4|woff2|mjs)$/;
// l'interface est gardée dès l'installation ; le moteur et les modèles le sont à leur premier usage
const LEGER = ['./', 'app.js', 'match.js', 'ident.js', 'numw.js', 'core.js', 'pano.js', 'serveur.js', 'nuage.js', 'air.js', 'notes.js', 'export.js', 'mediabunny.js','h264.js', 'camera.js', 'actions.js', 'scene.js', 'calw.js', 'phases.js', 'worker.js', 'ort.mjs', 'manifest.webmanifest'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(V).then(c => c.addAll(LEGER.map(u => new Request(u, { cache: 'reload' })))).catch(() => { })); });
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
