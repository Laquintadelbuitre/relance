// Vision : détection des joueurs et du ballon, lignes du terrain, mouvement de caméra.
// Toutes les coordonnées renvoyées sont en pixels d'une image ramenée à 1280 de large.
import * as ort from './ort.mjs';
let W = 1280, fixed = false;
let sess, mode, ep, prev = null, cv, cx, cd, cdx, cropH = 0, lastPs = [];

onmessage = async e => {
  const m = e.data;
  try {
    if (m.type === 'init') await init(m);
    else if (m.type === 'reset') { prev = null; cropH = 0; lastPs = []; }
    else if (m.type === 'frame') { if (m.W && m.W !== W) { W = m.W; cv = null; prev = null; cropH = 0; lastPs = []; } fixed = !!m.fixed; const r = await frame(m.bmp, m.skip); r.type = 'frame'; r.i = m.i; postMessage(r, [r.lines.buffer]); }
  } catch (err) { postMessage({ type: 'error', message: String(err && err.message || err) }); }
};

async function init(m) {
  ort.env.wasm.wasmBinary = m.wasm; ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  ort.env.logLevel = 'error';
  mode = m.mode; ep = 'wasm';
  if (m.gpu !== false && navigator.gpu) {
    try {
      const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (a) {
        const s = await ort.InferenceSession.create(m.model.slice(0), { executionProviders: ['webgpu'] });
        const t = new ort.Tensor('float32', new Float32Array(3 * 64 * 64).fill(114), [1, 3, 64, 64]);
        const o = await s.run({ images: t }); const d = await o.output.getData();
        if (d.every(Number.isFinite)) { sess = s; ep = 'webgpu'; }
      }
    } catch (err) { console.warn('GPU indisponible', err); }
  }
  // petite carte graphique : on garde le processeur s'il est plus rapide
  const bench = async s => { const t = new ort.Tensor('float32', new Float32Array(3 * 480 * 960).fill(114), [1, 3, 480, 960]); let b = 1e9; for (let k = 0; k < 2; k++) { const q = performance.now(), o = await s.run({ images: t }); await o.output.getData(); b = performance.now() - q; } return b; };
  if (sess && ort.env.wasm.numThreads > 1) { const g = await bench(sess); if (g > 450) { try { const c = await ort.InferenceSession.create(m.model.slice(0), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }), w = await bench(c); if (w < g * .9) { await sess.release?.(); sess = c; ep = 'wasm'; } else await c.release?.(); } catch { } } }
  if (!sess) sess = await ort.InferenceSession.create(m.model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  postMessage({ type: 'ready', ep });
}

async function frame(bmp, skip) {
  const t0 = performance.now(), H = Math.round(W * bmp.height / bmp.width);
  if (!cv || cv.height !== H) { cv = new OffscreenCanvas(W, H); cx = cv.getContext('2d', { willReadFrequently: true }); }
  cx.drawImage(bmp, 0, 0, W, H);
  const im = cx.getImageData(0, 0, W, H).data;
  const g = grass(im, H);
  const luma = new Float32Array(W * H); for (let i = 0, j = 0; i < luma.length; i++, j += 4) luma[i] = .3 * im[j] + .59 * im[j + 1] + .11 * im[j + 2];
  // la détection part en premier ; le mouvement de caméra se calcule pendant que la carte graphique travaille
  let run = skip ? null : detect(bmp, H, im, g.hull); const mv = fixed ? still(H) : motion(luma, H); if (skip && mv.cut) { skip = false; run = detect(bmp, H, im, g.hull); } const det = skip ? [] : await run;
  let ps = det.filter(d => d[5] === 0), yb = det.filter(d => d[5] === 1);
  if (skip) ps = mv.cut ? [] : lastPs.map(b => { const M = mv.M, x = b[0] + b[2] / 2, y = b[1] + b[3], w = M[6] * x + M[7] * y + M[8]; return [(M[0] * x + M[1] * y + M[2]) / w - b[2] / 2, (M[3] * x + M[4] * y + M[5]) / w - b[3], b[2], b[3], .3, 0]; });
  ps = ps.filter(b => b[3] > 9 && b[3] < H * .7 && b[3] / b[2] > .8 && inHull(g.hull, b[0] + b[2] / 2, b[1] + b[3] - 2));
  lastPs = ps; prev.ps = ps; const hm = heights(ps, H);
  const persons = skip ? [] : ps.map(b => [...b.slice(0, 5).map(v => Math.round(v * 100) / 100), ...jersey(im, g, b, H), ...details(bmp, b)]); bmp.close();
  const balls = ballCandidates(im, luma, g, ps, yb, hm, H);
  const lines = linePoints(luma, g, ps, H);
  return { skip: !!skip, persons, balls, lines, M: mv.M, cut: mv.cut, H, ms: performance.now() - t0 };
}

async function detect(bmp, H, im, hull) {
  // seule la bande qui contient la pelouse, avec une marge pour les joueurs du fond, est analysée
  const dw = mode === 'fast' ? W * .75 : W, r = dw / W; let y0 = 0; if (hull) { const t = Math.min(...hull.map(q => q[1])); y0 = Math.max(0, Math.floor(t - H * .12)); }
  const full = Math.ceil(H * r / 32) * 32, need = Math.min(full, Math.ceil((H - y0) * r / 32) * 32); if (need > cropH || need < cropH - 128) cropH = Math.min(full, need + (need < full ? 32 : 0)); const dh = cropH; y0 = Math.max(0, Math.min(y0, Math.ceil(H - dh / r)));
  if (!cd || cd.width !== dw || cd.height !== dh) { cd = new OffscreenCanvas(dw, dh); cdx = cd.getContext('2d', { willReadFrequently: true }); cdx.imageSmoothingQuality = 'medium'; }
  cdx.fillStyle = 'rgb(114,114,114)'; cdx.fillRect(0, 0, dw, dh); if (dw !== W) cdx.drawImage(bmp, 0, -y0 * r, dw, H * r); else cdx.putImageData(new ImageData(im.subarray(y0 * W * 4, Math.min(H, y0 + dh) * W * 4), W), 0, 0);
  const d = cdx.getImageData(0, 0, dw, dh).data, n = dw * dh, a = new Float32Array(3 * n);
  for (let i = 0, j = 0; i < n; i++, j += 4) { a[i] = d[j + 2]; a[i + n] = d[j + 1]; a[i + 2 * n] = d[j]; }
  const t = new ort.Tensor('float32', a, [1, 3, dh, dw]);
  const res = await sess.run({ images: t }); const y = await res.output.getData();
  t.dispose?.(); res.output.dispose?.();
  const out = [[], []]; let k = 0;
  for (const s of [8, 16, 32]) for (let gy = 0; gy < dh / s; gy++) for (let gx = 0; gx < dw / s; gx++, k += 7) {
    const o = y[k + 4]; if (o < .015) continue;
    for (const c of [0, 1]) {
      const sc = o * y[k + 5 + c]; if (sc < (c ? .015 : .22)) continue;
      const w = Math.exp(y[k + 2]) * s / r, h = Math.exp(y[k + 3]) * s / r;
      out[c].push([(y[k] + gx) * s / r - w / 2, (y[k + 1] + gy) * s / r - h / 2 + y0, w, h, sc, c]);
    }
  }
  return [...nms(out[0], .6), ...nms(out[1], .2)];
}
function nms(b, t) {
  b.sort((p, q) => q[4] - p[4]); const o = [];
  for (const x of b) if (!o.some(y => iou(x, y) > t)) o.push(x);
  return o;
}
function iou(a, b) {
  const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]), h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || h <= 0) return 0; const i = w * h; return i / (a[2] * a[3] + b[2] * b[3] - i);
}

// Pelouse : teinte dominante, puis enveloppe convexe de la plus grande zone
function grass(im, H) {
  const hist = new Float32Array(36);
  for (let y = H >> 3; y < H; y += 6) for (let x = 0; x < W; x += 6) {
    const j = (y * W + x) * 4, h = hue(im[j], im[j + 1], im[j + 2]); if (h >= 0) hist[(h / 10) | 0]++;
  }
  let best = -1, bv = 0; for (let k = 4; k < 18; k++) { const v = hist[k - 1] + hist[k] * 1.5 + hist[k + 1]; if (v > bv) { bv = v; best = k; } }
  const c = best * 10 + 5, mask = new Uint8Array(W * H);
  if (best < 0 || bv < 900) { mask.fill(1); return { mask, hull: null }; }
  for (let i = 0, j = 0; i < mask.length; i++, j += 4) { const h = hue(im[j], im[j + 1], im[j + 2]); if (h >= 0 && Math.abs(h - c) < 28) mask[i] = 1; }
  const S = 10, gw = W / S | 0, gh = H / S | 0, g = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let n = 0; for (let v = 1; v < S; v += 3) for (let u = 1; u < S; u += 3) n += mask[(y * S + v) * W + x * S + u]; g[y * gw + x] = n >= 6 ? 1 : 0; }
  const lab = new Int32Array(gw * gh); let bl = 0, bn = 0, L = 0; const st = [];
  for (let i = 0; i < g.length; i++) if (g[i] && !lab[i]) {
    L++; let n = 0; st.push(i); lab[i] = L;
    while (st.length) { const p = st.pop(); n++; const x = p % gw; for (const q of [x ? p - 1 : -1, x < gw - 1 ? p + 1 : -1, p - gw, p + gw]) if (q >= 0 && q < g.length && g[q] && !lab[q]) { lab[q] = L; st.push(q); } }
    if (n > bn) { bn = n; bl = L; }
  }
  const pts = [];
  for (let y = 0; y < gh; y++) { let a = -1, b = -1, n = 0; for (let x = 0; x < gw; x++) if (lab[y * gw + x] === bl) { if (a < 0) a = x; b = x; n++; } if (n >= 3) for (const v of [y * S, y * S + S]) pts.push([a * S, v], [b * S + S, v]); }
  return { mask, hull: convex(pts) };
}
function hue(r, g, b) { const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m; if (M < 28 || d < M * .13) return -1; let h = M === r ? ((g - b) / d) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; return h < 0 ? h + 360 : h; }
function convex(p) {
  if (p.length < 3) return null; p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const c = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), f = q => { const h = []; for (const x of q) { while (h.length > 1 && c(h[h.length - 2], h[h.length - 1], x) <= 0) h.pop(); h.push(x); } h.pop(); return h; };
  return [...f(p), ...f(p.slice().reverse())];
}
function inHull(h, x, y) { if (!h) return true; for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length]; if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) < -4 * Math.hypot(b[0] - a[0], b[1] - a[1])) return false; } return true; }

function heights(ps, H) {
  if (ps.length < 5) { const m = ps.length ? ps.map(p => p[3]).sort((a, b) => a - b)[ps.length >> 1] : H * .08; return () => m; }
  let n = 0, sx = 0, sy = 0, xx = 0, xy = 0; for (const p of ps) { const y = p[1] + p[3]; n++; sx += y; sy += p[3]; xx += y * y; xy += y * p[3]; }
  const k = Math.max(0, (n * xy - sx * sy) / (n * xx - sx * sx || 1)), b = (sy - k * sx) / n, m = sy / n;
  return y => Math.min(m * 2, Math.max(m * .45, k * y + b));
}

// Couleurs qui distinguent deux coéquipiers quand ils se croisent : cheveux, haut et bas du maillot, short, haut et bas des chaussettes, chaussures. Ni visage, ni peau.
const DETAILS = [[0, .06], [.18, .30], [.30, .45], [.48, .62], [.70, .79], [.79, .88], [.92, 1]]; let dc = null, dx = null;
function details(bmp, b) {
  const sc = bmp.width / W; if (b[3] * sc < 24) return []; if (!dc) { dc = new OffscreenCanvas(36, 90); dx = dc.getContext('2d', { willReadFrequently: true }); dx.imageSmoothingQuality = 'high'; }
  dx.fillStyle = '#000'; dx.fillRect(0, 0, 36, 90); dx.drawImage(bmp, b[0] * sc, b[1] * sc, b[2] * sc, b[3] * sc, 0, 0, 36, 90); const d = dx.getImageData(0, 0, 36, 90).data, L = Array(3240); for (let i = 0; i < 3240; i++) L[i] = lab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  const med = v => v.sort((a, b) => a - b)[v.length >> 1], e = []; for (let y = 9; y < 81; y++) for (const x of [0, 1, 34, 35]) e.push(L[y * 36 + x]); const f = [0, 1, 2].map(k => med(e.map(q => q[k]))), o = [];
  for (const [a, c] of DETAILS) { const z = [], y0 = Math.floor(a * 90); for (let y = y0; y < Math.max(y0 + 1, Math.floor(c * 90)); y++) for (let x = 5; x < 31; x++) { const q = L[y * 36 + x]; if (((q[0] - f[0]) * .6) ** 2 + (q[1] - f[1]) ** 2 + (q[2] - f[2]) ** 2 > 196) z.push(q); } for (let k = 0; k < 3; k++) o.push(z.length > 4 ? Math.round(med(z.map(q => q[k]))) : null); }
  return o;
}

// Couleur moyenne du maillot et du short, hors pelouse, en CIE Lab
function jersey(im, g, b, H) {
  const part = (y0, y1) => {
    let r = 0, v = 0, u = 0, n = 0;
    for (const strict of [true, false]) {
      for (let y = Math.max(0, b[1] + b[3] * y0 | 0); y < Math.min(H, b[1] + b[3] * y1); y++) for (let x = Math.max(0, b[0] + b[2] * .25 | 0); x < Math.min(W, b[0] + b[2] * .75); x++) {
        const i = y * W + x; if (strict && g.mask[i]) continue; r += im[i * 4]; v += im[i * 4 + 1]; u += im[i * 4 + 2]; n++;
      }
      if (n >= 6) break;
    }
    return n ? lab(r / n, v / n, u / n) : [50, 0, 0];
  };
  return [...part(.16, .48), ...part(.5, .68)].map(v => Math.round(v));
}
function lab(r, g, b) {
  const f = v => { v /= 255; return v > .04045 ? ((v + .055) / 1.055) ** 2.4 : v / 12.92; }, R = f(r), G = f(g), B = f(b), h = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const x = h((.4124 * R + .3576 * G + .1805 * B) / .9505), y = h(.2126 * R + .7152 * G + .0722 * B), z = h((.0193 * R + .1192 * G + .9505 * B) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

// Petites taches claires, compactes et entourées de pelouse + détections « ballon » du modèle
function ballCandidates(im, L, g, ps, yb, hm, H) {
  const out = [], S = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) { let s = 0; for (let x = 0; x < W; x++) { s += L[y * W + x]; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + s; } }
  const mean = (x, y, r) => { const a = Math.max(0, x - r), b = Math.min(W, x + r + 1), c = Math.max(0, y - r), d = Math.min(H, y + r + 1); return (S[d * (W + 1) + b] - S[c * (W + 1) + b] - S[d * (W + 1) + a] + S[c * (W + 1) + a]) / ((b - a) * (d - c)); };
  const inP = (x, y) => ps.some(p => x > p[0] - 1 && x < p[0] + p[2] + 1 && y > p[1] - 1 && y < p[1] + p[3] + 1);
  const seen = new Uint8Array(W * H), st = [];
  for (let y = 4; y < H - 4; y++) for (let x = 4; x < W - 4; x++) {
    const i = y * W + x; if (seen[i] || g.mask[i] && L[i] < 150 || L[i] < 85) continue;
    const m0 = mean(x, y, 10), thr = m0 + 26; if (L[i] < thr) { continue; }
    let n = 0, x0 = x, x1 = x, y0 = y, y1 = y, sx = 0, sy = 0, pk = 0; st.length = 0; st.push(i); seen[i] = 1;
    while (st.length) {
      const p = st.pop(), px = p % W, py = p / W | 0; n++; sx += px; sy += py; if (L[p] > pk) pk = L[p]; if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
      if (n > 700) continue;
      for (const q of [p - 1, p + 1, p - W, p + W]) if (q >= 0 && q < seen.length && !seen[q] && L[q] > thr) { seen[q] = 1; st.push(q); }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1, bx = sx / n, by = sy / n, ph = hm(by), d = ph * .13;
    if (n < 3 || n > 700 || Math.max(w, h) > Math.max(6, d * 2.6) || Math.max(w, h) / Math.min(w, h) > 2.6 || n / (w * h) < .45 || !inHull(g.hull, bx, by)) continue;
    let gr = 0, tot = 0; const X0 = Math.max(0, x0 - 3), X1 = Math.min(W - 1, x1 + 3), Y0 = Math.max(0, y0 - 3), Y1 = Math.min(H - 1, y1 + 3);
    for (let u = X0; u <= X1; u++) { gr += g.mask[Y0 * W + u] + g.mask[Y1 * W + u]; tot += 2; } for (let v = Y0; v <= Y1; v++) { gr += g.mask[v * W + X0] + g.mask[v * W + X1]; tot += 2; }
    const ring = gr / tot; if (ring < .55) continue;
    const fit = Math.exp(-Math.abs(Math.log(Math.max(w, h) / Math.max(3, d * 1.2)))), con = Math.min(1, (pk - m0) / 80);
    let s = .15 + .4 * fit * con * ring; if (inP(bx, by)) s *= .55;
    out.push([bx, by, s, 0]);
  }
  // un ballon est peu coloré : un maillot vif, une chaussette ou un joueur au sol ne l'est pas
  const chroma = (x, y) => { let r = 0, v = 0, b = 0, n = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = (Math.min(H - 1, Math.max(0, Math.round(y) + j)) * W + Math.min(W - 1, Math.max(0, Math.round(x) + i))) * 4; r += im[q]; v += im[q + 1]; b += im[q + 2]; n++; } const c = lab(r / n, v / n, b / n); return Math.hypot(c[1], c[2]); };
  for (const o of out) if (chroma(o[0], o[1]) > 38) o[2] *= .4;
  out.sort((a, b) => b[2] - a[2]); out.length = Math.min(out.length, 10);
  const max = Math.max(24, H * .06);
  for (const b of yb.slice(0, 5)) {
    const x = b[0] + b[2] / 2, y = b[1] + b[3] / 2; if (!inHull(g.hull, x, y) || b[2] > max || Math.max(b[2], b[3]) > Math.max(9, hm(y) * .34)) continue;
    const s = (.5 + .5 * Math.min(1, b[4] / .35)) * (chroma(x, y) > 38 ? .4 : 1), near = out.find(o => Math.hypot(o[0] - x, o[1] - y) < 7);
    if (near) { near[2] = Math.min(1, s + near[2] * .4); near[3] = 1; } else out.push([x, y, s, 1]);
  }
  const air = []; if (g.hull) {
    const top = Math.min(...g.hull.map(q => q[1])), yA = Math.max(6, top - H * .13 | 0), vis = new Uint8Array(W * H), edge = new Float32Array(W).fill(1e9); g.hull.forEach((a, k) => { const b = g.hull[(k + 1) % g.hull.length], x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]); for (let x = Math.max(0, x0 | 0); x <= Math.min(W - 1, x1); x++) { const y = x1 - x0 < 1 ? Math.min(a[1], b[1]) : a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); if (y < edge[x]) edge[x] = y; } });
    for (let y = yA; y < H - 6; y++) for (let x = 6; x < W - 6; x++) {
      const i = y * W + x; if (vis[i] || L[i] < 125) continue; if (L[i] < L[i - 1] || L[i] < L[i + 1] || L[i] < L[i - W] || L[i] < L[i + W]) continue;
      const ph = Math.max(hm(y), 24); if (y < edge[x] - Math.max(hm(edge[x]), 24) * .9) continue; const r = Math.max(3, Math.round(ph * .1)), m0 = mean(x, y, r * 3), thr = (L[i] + m0) / 2; if (L[i] - m0 < 24) continue;
      // demi-largeurs dans quatre directions : un ballon est rond et isolé
      const ext = (dx, dy) => { let k = 1; while (k <= r * 2 + 2 && L[i + (dx + dy * W) * k] > thr) k++; return k; }, e = [ext(1, 0) + ext(-1, 0), ext(0, 1) + ext(0, -1), (ext(1, 1) + ext(-1, -1)) * 1.3, (ext(1, -1) + ext(-1, 1)) * 1.3], mx = Math.max(...e), mn = Math.min(...e);
      if (mx > Math.max(7, ph * .3) || mx / mn > 2.3 || chroma(x, y) > 30) continue; for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) vis[i + v * W + u] = 1;
      if (inP(x, y) || out.some(o => Math.hypot(o[0] - x, o[1] - y) < 8)) continue; air.push([x, y, Math.min(1, (L[i] - m0) / 100), 2]);
    }
    air.sort((a, b) => b[2] - a[2]); air.length = Math.min(air.length, 40); }
  return out.concat(air).map(o => [Math.round(o[0] * 10) / 10, Math.round(o[1] * 10) / 10, Math.round(o[2] * 100) / 100, o[3]]);
}

// Points situés sur les lignes blanches, répartis sur toute l'image
function linePoints(L, g, ps, H) {
  const C = 8, cells = new Map(), M = g.mask;
  for (let y = 9; y < H - 9; y += 2) for (let x = 9; x < W - 9; x++) {
    const i = y * W + x, v = L[i]; if (v < 70) continue; let s = 0;
    for (const o of [1, W]) for (const k of [4, 7]) { const a = i - k * o, b = i + k * o; if (M[a] && M[b]) { const c = v - Math.max(L[a], L[b]); if (c > s && Math.abs(L[a] - L[b]) < 30 && v >= L[i - o] && v >= L[i + o]) s = c; } }
    if (s < 14 || !inHull(g.hull, x, y)) continue;
    const key = (y / C | 0) * 1000 + (x / C | 0), o = cells.get(key); if (!o || o[2] < s) cells.set(key, [x, y, s]);
  }
  let p = [...cells.values()].filter(q => !ps.some(b => q[0] > b[0] - 3 && q[0] < b[0] + b[2] + 3 && q[1] > b[1] - 3 && q[1] < b[1] + b[3] + 3));
  // un point de ligne a des voisins ; un reflet isolé n'en a pas
  const has = new Set(p.map(q => (q[1] / C | 0) * 1000 + (q[0] / C | 0)));
  p = p.filter(q => { const a = q[1] / C | 0, b = q[0] / C | 0; let n = 0; for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) if ((u || v) && has.has((a + v) * 1000 + b + u)) n++; return n >= 1 && n <= 5; });
  const step = Math.max(1, p.length / 360), out = []; for (let i = 0; i < p.length; i += step) { const q = p[i | 0]; out.push(q[0], q[1]); }
  return new Int16Array(out);
}

// Mouvement de caméra entre deux images : suivi de points (Lucas-Kanade) puis homographie robuste
function pyr(L, H) {
  let w = W / 2, h = H >> 1, a = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * 2 * W + x * 2; a[y * w + x] = (L[i] + L[i + 1] + L[i + W] + L[i + W + 1]) / 4; }
  const p = [{ w, h, a }];
  for (let k = 0; k < 3; k++) { const q = p[k], nw = q.w >> 1, nh = q.h >> 1, b = new Float32Array(nw * nh); for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) { const i = y * 2 * q.w + x * 2; b[y * nw + x] = (q.a[i] + q.a[i + 1] + q.a[i + q.w] + q.a[i + q.w + 1]) / 4; } p.push({ w: nw, h: nh, a: b }); }
  return p;
}
const bil = (I, x, y) => { if (x < 0 || y < 0 || x >= I.w - 1 || y >= I.h - 1) return NaN; const a = x | 0, b = y | 0, u = x - a, v = y - b, i = b * I.w + a, q = I.a; return (q[i] * (1 - u) + q[i + 1] * u) * (1 - v) + (q[i + I.w] * (1 - u) + q[i + I.w + 1] * u) * v; };
function still(H) { prev = { P: null, ps: [], H }; return { M: [1, 0, 0, 0, 1, 0, 0, 0, 1], cut: false }; }
function motion(L, H) {
  const P = pyr(L, H), old = prev; prev = { P, ps: [], H }; const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  if (!old || old.H !== H) return { M: I3, cut: !!old };
  // translation globale à basse résolution
  const A = old.P[3], B = P[3]; let bs = 1e9, tx = 0, ty = 0, s0 = 0;
  for (let dy = -7; dy <= 7; dy++) for (let dx = -20; dx <= 20; dx++) {
    let s = 0, n = 0; for (let y = Math.max(0, -dy); y < Math.min(A.h, A.h - dy); y += 2) for (let x = Math.max(0, -dx); x < Math.min(A.w, A.w - dx); x += 2) { s += Math.abs(A.a[y * A.w + x] - B.a[(y + dy) * A.w + x + dx]); n++; }
    s = s / n + .02 * (Math.abs(dx) + Math.abs(dy)); if (!dx && !dy) s0 = s; if (s < bs) { bs = s; tx = dx; ty = dy; }
  }
  if (bs > 34) return { M: I3, cut: true };
  const F = old.P[0], cw = 32, pts = [];
  for (let gy = 0; gy + cw <= F.h; gy += cw) for (let gx = 0; gx + cw <= F.w; gx += cw) {
    let bv = 0, bp = null;
    for (let y = Math.max(8, gy); y < Math.min(F.h - 8, gy + cw); y += 3) for (let x = Math.max(8, gx); x < Math.min(F.w - 8, gx + cw); x += 3) {
      let a = 0, b = 0, c = 0; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const i = (y + v) * F.w + x + u, ix = F.a[i + 1] - F.a[i - 1], iy = F.a[i + F.w] - F.a[i - F.w]; a += ix * ix; b += ix * iy; c += iy * iy; }
      const e = (a + c - Math.sqrt((a - c) ** 2 + 4 * b * b)) / 2; if (e > bv) { bv = e; bp = [x, y]; }
    }
    if (bv > 250 && !old.ps.some(p => bp[0] * 2 > p[0] - 8 && bp[0] * 2 < p[0] + p[2] + 8 && bp[1] * 2 > p[1] - 8 && bp[1] * 2 < p[1] + p[3] + 8)) pts.push(bp);
  }
  const pr = [];
  for (const p of pts) {
    let dx = tx, dy = ty, ok = true, err = 0;
    for (let l = 3; l >= 0 && ok; l--) {
      const I = old.P[l], J = P[l], x = p[0] / 2 ** l, y = p[1] / 2 ** l, R = 5; if (l < 3) { dx *= 2; dy *= 2; }
      const gx = [], gy = [], v0 = []; let a = 0, b = 0, c = 0;
      for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const ix = (bil(I, x + u + 1, y + v) - bil(I, x + u - 1, y + v)) / 2, iy = (bil(I, x + u, y + v + 1) - bil(I, x + u, y + v - 1)) / 2, q = bil(I, x + u, y + v); if (ix !== ix || iy !== iy) { gx.push(0); gy.push(0); v0.push(NaN); continue; } gx.push(ix); gy.push(iy); v0.push(q); a += ix * ix; b += ix * iy; c += iy * iy; }
      const D = a * c - b * b; if (D < 1) { if (!l) ok = false; continue; }
      for (let it = 0; it < 8; it++) {
        let e = 0, f = 0, k = 0, n = 0; err = 0; for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++, k++) { const q = bil(J, x + u + dx, y + v + dy); if (q !== q || v0[k] !== v0[k]) continue; const d = v0[k] - q; e += d * gx[k]; f += d * gy[k]; err += Math.abs(d); n++; }
        if (n < 60) { if (!l) ok = false; break; } err /= n; const ux = (c * e - b * f) / D, uy = (a * f - b * e) / D; dx += ux; dy += uy; if (Math.hypot(ux, uy) < .02) break;
      }
    }
    if (ok && err < 14) pr.push([p[0], p[1], p[0] + dx, p[1] + dy]);
  }
  if (pr.length < 10) return { M: [1, 0, tx * 16, 0, 1, ty * 16, 0, 0, 1], cut: false, weak: true };
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; let best = null, bn = 0;
  const inl = (M, t) => pr.filter(q => { const w = M[6] * q[0] + M[7] * q[1] + M[8]; return Math.hypot((M[0] * q[0] + M[1] * q[1] + M[2]) / w - q[2], (M[3] * q[0] + M[4] * q[1] + M[5]) / w - q[3]) < t; });
  for (let k = 0; k < 260; k++) {
    const s = []; while (s.length < 4) { const q = pr[rnd() * pr.length | 0]; if (!s.includes(q)) s.push(q); }
    const M = homo(s); if (!M || M[0] < .6 || M[0] > 1.6 || M[4] < .6 || M[4] > 1.6 || Math.abs(M[6]) > .002 || Math.abs(M[7]) > .002) continue; const n = inl(M, 1.3).length; if (n > bn) { bn = n; best = M; }
  }
  if (bn < Math.max(8, pr.length * .3)) {
    // repli : translation médiane
    const med = k => pr.map(q => q[k + 2] - q[k]).sort((a, b) => a - b)[pr.length >> 1];
    return { M: [1, 0, med(0) * 2, 0, 1, med(1) * 2, 0, 0, 1], cut: false, weak: true };
  }
  for (let k = 0; k < 3; k++) { const s = inl(best, 1), M = s.length >= 8 && homo(s); if (M) best = M; }
  const S = inl(best, 1), mv = S.map(q => Math.hypot(q[2] - q[0], q[3] - q[1])).sort((a, b) => a - b)[S.length * .8 | 0];
  if (mv < .12) return { M: I3, cut: false };
  const M = best; return { M: [M[0], M[1], M[2] * 2, M[3], M[4], M[5] * 2, M[6] / 2, M[7] / 2, 1], cut: false };
}
function homo(p) {
  const N = 8, A = Array.from({ length: 8 }, () => new Float64Array(9)), c = 320, s = 1 / 320;
  for (const q of p) { const x = (q[0] - c) * s, y = (q[1] - c) * s, u = (q[2] - c) * s, v = (q[3] - c) * s; for (const [r, t] of [[[x, y, 1, 0, 0, 0, -u * x, -u * y], u], [[0, 0, 0, x, y, 1, -v * x, -v * y], v]]) for (let i = 0; i < N; i++) { for (let j = 0; j < N; j++) A[i][j] += r[i] * r[j]; A[i][8] += r[i] * t; } }
  for (let i = 0; i < N; i++) { let k = i; for (let j = i + 1; j < N; j++) if (Math.abs(A[j][i]) > Math.abs(A[k][i])) k = j; if (Math.abs(A[k][i]) < 1e-10) return null; [A[i], A[k]] = [A[k], A[i]]; for (let j = 0; j < N; j++) if (j !== i) { const f = A[j][i] / A[i][i]; for (let m = i; m < 9; m++) A[j][m] -= f * A[i][m]; } }
  const h = A.map((r, i) => r[8] / r[i]), G = [...h, 1], T = [s, 0, -c * s, 0, s, -c * s, 0, 0, 1], U = [1 / s, 0, c, 0, 1 / s, c, 0, 0, 1], m = (a, b) => { const o = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[j + 3] + a[i * 3 + 2] * b[j + 6]); return o; };
  const R = m(U, m(G, T)); return R.map(v => v / R[8]);
}
