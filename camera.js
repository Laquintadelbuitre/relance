// Caméra réelle : position, angle et zoom déduits des lignes ; calage automatique ; recalage après un changement de plan.
import { inv, mul, ap, snap, pitchModel } from './core.js';
const DM = new WeakMap(), S = 4, B = 10;
const segd = (x, y, [a, b, c, d]) => { const u = c - a, v = d - b, t = Math.max(0, Math.min(1, ((x - a) * u + (y - b) * v) / (u * u + v * v))); return Math.hypot(x - a - t * u, y - b - t * v); };
export function distMap(M) { // distance au tracé, tous les 25 cm
  let m = DM.get(M); if (m) return m; const w = Math.round((M.L + 2 * B) * S), h = Math.round((M.l + 2 * B) * S), a = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = i / S - B, y = j / S - B; let d = 9; for (const s of M.seg) { if (x < Math.min(s[0], s[2]) - d || x > Math.max(s[0], s[2]) + d || y < Math.min(s[1], s[3]) - d || y > Math.max(s[1], s[3]) + d) continue; const v = segd(x, y, s); if (v < d) d = v; } for (const [cx, cy, s, e] of M.arc) { const dx = x - cx, dy = y - cy, r = Math.abs(Math.hypot(dx, dy) - 9.15); if (r < d && (e - s > 6 || ((Math.atan2(dy, dx) - s) % 6.2832 + 6.2832) % 6.2832 <= e - s)) d = r; } a[j * w + i] = d; }
  m = { w, h, a }; DM.set(M, m); return m;
}
const model = new WeakMap(); function modelPts(M) { let p = model.get(M); if (p) return p; p = []; for (const [a, b, c, d] of M.seg) { const n = Math.ceil(Math.hypot(c - a, d - b) / 1.5); for (let k = 0; k <= n; k++) p.push([a + (c - a) * k / n, b + (d - b) * k / n]); } for (const [x, y, s, e] of M.arc) { const n = Math.ceil((e - s) * 6); for (let k = 0; k <= n; k++) p.push([x + 9.15 * Math.cos(s + (e - s) * k / n), y + 9.15 * Math.sin(s + (e - s) * k / n)]); } model.set(M, p); return p; }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nrm = a => { const n = Math.hypot(...a) || 1; return a.map(v => v / n); };
// matrice 3x4 d'une caméra en C (z vers le haut) visant T, focale f en pixels
export function lookAt(C, T, f, cx, cy, roll = 0) {
  const F = nrm([T[0] - C[0], T[1] - C[1], T[2] - C[2]]); let R = cross(F, [0, 0, 1]); R = Math.hypot(...R) < 1e-6 ? [1, 0, 0] : nrm(R); R = R.map(v => -v); let D = cross(F, R); if (D[2] > 0) D = D.map(v => -v);
  if (roll) { const c = Math.cos(roll), s = Math.sin(roll), r = R; R = r.map((v, i) => c * v + s * D[i]); D = D.map((v, i) => c * v - s * r[i]); }
  const row = (a, k, o) => [k * a[0] + o * F[0], k * a[1] + o * F[1], k * a[2] + o * F[2]], a = row(R, f, cx), b = row(D, f, cy), t = r => -(r[0] * C[0] + r[1] * C[1] + r[2] * C[2]);
  return [...a, t(a), ...b, t(b), ...F, t(F)];
}
export const p3 = (P, x, y, z) => { const w = P[8] * x + P[9] * y + P[10] * z + P[11]; return [(P[0] * x + P[1] * y + P[2] * z + P[3]) / w, (P[4] * x + P[5] * y + P[6] * z + P[7]) / w, w]; };
const ground = P => [P[0], P[1], P[3], P[4], P[5], P[7], P[8], P[9], P[11]];
// décompose une homographie image -> terrain : focale, position, matrice 3x4
export function pose(H, W, Hh) {
  if (H.pano) return H.pano;
  let G = inv(H); const cx = W / 2, cy = Hh / 2; if (G[6] * 52 + G[7] * 34 + G[8] < 0) G = G.map(v => -v);
  const a = [G[0] - cx * G[6], G[3] - cy * G[6], G[6]], b = [G[1] - cx * G[7], G[4] - cy * G[7], G[7]], t = [G[2] - cx * G[8], G[5] - cy * G[8], G[8]];
  const a1 = a[0] * b[0] + a[1] * b[1], b1 = a[2] * b[2], a2 = a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2, b2 = a[2] ** 2 - b[2] ** 2, g = -(a1 * b1 + a2 * b2) / (a1 * a1 + a2 * a2); if (!(g > 0)) return null; const f = 1 / Math.sqrt(g); if (f < 200 || f > 30000) return null;
  const k = v => [v[0] / f, v[1] / f, v[2]], A = k(a), Bv = k(b), Tt = k(t), l = 2 / (Math.hypot(...A) + Math.hypot(...Bv)), r1 = A.map(v => v * l), r2 = Bv.map(v => v * l), tt = Tt.map(v => v * l);
  let up = cross(r1, r2).map(v => -v); // terrain : x à droite, y vers le bas, donc z vers le haut = -(x × y)
  const C = [0, 1, 2].map(i => -([r1, r2, up][i][0] * tt[0] + [r1, r2, up][i][1] * tt[1] + [r1, r2, up][i][2] * tt[2])); if (C[2] < 1) return null;
  const P = []; for (let r = 0; r < 3; r++) for (const v of [r1, r2, up, tt]) P.push(r === 0 ? f * v[0] + cx * v[2] : r === 1 ? f * v[1] + cy * v[2] : v[2]);
  const roll = Math.atan2(-up[0], -up[1]); return { f, C, P, roll, fov: 2 * Math.atan(W / 2 / f) * 180 / Math.PI };
}
function occ(pts, W, Hh) { const c = 10, w = Math.ceil(W / c) + 2, h = Math.ceil(Hh / c) + 2, o = new Uint8Array(w * h); for (let k = 0; k < pts.length; k += 2) { const x = pts[k] / c | 0, y = pts[k + 1] / c | 0; for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) if (x + u >= 0 && y + v >= 0 && x + u < w && y + v < h) o[(y + v) * w + x + u] = 1; } return { c, w, o }; }
function fwd(G, p, D, M, s) { const H = inv(G), k = 1 / (s * s); let q = 0, n = 0; const z0 = G[8] * 0 + 1; for (let i = 0; i < p.length; i += 2) { const w = H[6] * p[i] + H[7] * p[i + 1] + H[8]; n++; const x = (H[0] * p[i] + H[1] * p[i + 1] + H[2]) / w, y = (H[3] * p[i] + H[4] * p[i + 1] + H[5]) / w; if (!(x > -2 && y > -2 && x < M.L + 2 && y < M.l + 2) || G[6] * x + G[7] * y + G[8] <= 0) continue; const d = D.a[Math.round((y + B) * S) * D.w + Math.round((x + B) * S)]; q += Math.exp(-d * d * k); } return q / n; }
function rev(G, M, O, W, Hh) { let n = 0, h = 0; for (const [x, y] of modelPts(M)) { const w = G[6] * x + G[7] * y + G[8]; if (w <= 0) continue; const u = (G[0] * x + G[1] * y + G[2]) / w, v = (G[3] * x + G[4] * y + G[5]) / w; if (u < 12 || v < 12 || u > W - 12 || v > Hh - 12) continue; n++; h += O.o[(v / O.c | 0) * O.w + (u / O.c | 0)]; } return n < 12 ? 0 : h / n; }
export function quality(H, pts, M, W, Hh) { const G0 = inv(H), G = G0[6] * 52 + G0[7] * 34 + G0[8] < 0 ? G0.map(v => -v) : G0; const a = fwd(G, pts, distMap(M), M, .35), b = rev(G, M, occ(pts, W, Hh), W, Hh); return { a, b, q: a * b }; }
// cherche visée et focale pour des positions de caméra données
export function search(pts, M, W, Hh, cams, fr, opt = {}) {
  if (!pts || pts.length < 110) return null; const D = distMap(M), O = occ(pts, W, Hh), st = Math.max(1, Math.round(pts.length / 2 / 110)), p = []; for (let k = 0; k < pts.length / 2; k += st) p.push(pts[k * 2], pts[k * 2 + 1]);
  const mk = c => ground(lookAt(c.C, [c.x, c.y, 0], c.f, W / 2, Hh / 2, c.roll || 0)), top = [], sc = (c, s) => { c.s = fwd(mk(c), p, D, M, s); return c; };
  for (const C of cams) { const loc = []; for (let f = fr[0]; f <= fr[1]; f *= 1.16) for (let x = 2; x < M.L; x += 4) for (let y = 4; y < M.l; y += 6) { const c = sc({ C, x, y, f, roll: opt.roll || 0 }, 1.1); if (c.s > .3) loc.push(c); } loc.sort((a, b) => b.s - a.s); for (const c of loc.slice(0, 60)) { c.r = rev(mk(c), M, O, W, Hh); c.k = c.s * (.25 + c.r); } loc.splice(60); loc.sort((a, b) => b.k - a.k); top.push(...loc.slice(0, cams.length > 4 ? 7 : 24)); }
  top.sort((a, b) => b.k - a.k); const out = [];
  for (let c of top.slice(0, 44)) {
    for (const [d, s] of [[2, .9], [1, .7], [.5, .5], [.25, .4]]) for (let it = 0; it < 3; it++) { let b = sc({ ...c }, s), m = false; const vs = [[d, 0, 1], [-d, 0, 1], [0, d, 1], [0, -d, 1], [0, 0, 1 + d * .03], [0, 0, 1 - d * .03]]; for (const [u, v, k] of vs) { const e = sc({ ...c, x: c.x + u, y: c.y + v, f: c.f * k }, s); if (e.s > b.s) { b = e; m = true; } } if (opt.moveC) for (const [u, v, z] of [[d, 0, 0], [-d, 0, 0], [0, d, 0], [0, -d, 0], [0, 0, d / 2], [0, 0, -d / 2]]) { const e = sc({ ...c, C: [c.C[0] + u * 1.5, c.C[1] + v * 1.5, Math.max(2.5, c.C[2] + z)] }, s); if (e.s > b.s) { b = e; m = true; } } c = b; if (!m) break; }
    let H = inv(mk(c)); H = H.map(v => v / H[8]); const q = quality(H, pts, M, W, Hh); if (q.q > .12) out.push({ H, ...q });
  }
  out.sort((a, b) => b.q - a.q); const fin = [];
  for (const o of out.slice(0, 10)) { let H = o.H; for (let k = 0; k < 3; k++) H = snap(H, pts, M, W, Hh, true).H; const q = quality(H, pts, M, W, Hh), ps = pose(H, W, Hh); if (ps && Math.abs(ps.roll) < .16) fin.push({ H, ...q, pose: ps }); }
  fin.sort((a, b) => b.q - a.q); return fin[0] || null;
}
export const PRIOR = M => { const o = []; for (const [d, h] of [[3, 5], [6, 7], [10, 5], [10, 10], [18, 9], [18, 15], [28, 14], [28, 22], [42, 20], [42, 30], [60, 26], [75, 40]]) for (const x of [.5, .36, .64]) { if (x !== .5 && d > 30) continue; o.push([M.L * x, M.l + d, h]); } for (const [d, h] of [[8, 9], [16, 14], [22, 24], [34, 28], [36, 42], [50, 30], [65, 38]]) o.push([-d, M.l / 2, h], [M.L + d, M.l / 2, h]); return o; };
export function autoCal(lines, M, W, Hh, tick) { // essaie les images où l'on voit le plus de lignes
  const n = lines.length, id = [...Array(n).keys()].filter(i => lines[i].length > 160), pick = []; const step = Math.max(1, Math.floor(id.length / 7)); for (let k = 0; k < id.length && pick.length < 8; k += step) pick.push(id[k]); let best = null;
  for (const i of pick) { const r = search(lines[i], M, W, Hh, PRIOR(M), [500, 5200], { moveC: true }); if (r && (!best || r.q > best.q)) best = { i, ...r }; if (best && best.q > .72) break; }
  return best;
}
export const OK_AUTO = .5, OK_RELOC = .45;
// complète un calage : plans suivants filmés par la même caméra, et passages où le suivi a décroché
export function complete(P, Hs, M, W, Hh, propagate) {
  const { n, cuts, lines } = P, good = []; for (let i = 0; i < n; i++) if (Hs[i]) { const p = pose(Hs[i], W, Hh); if (p) good.push(p); } if (!good.length) return Hs;
  const md = f => { const s = good.map(f).sort((a, b) => a - b); return s[s.length >> 1]; }, C = [0, 1, 2].map(k => md(p => p.C[k])), roll = md(p => p.roll), fs = good.map(p => p.f).sort((a, b) => a - b), fr = [Math.max(350, fs[0] * .55), Math.min(12000, fs[fs.length - 1] * 2)];
  const Q = i => Hs[i] ? quality(Hs[i], lines[i], M, W, Hh).q : 0; let a = 0;
  while (a < n) { let b = a + 1; while (b < n && !cuts[b]) b++; let i0 = -1; for (let i = a; i < b; i++) if (Hs[i]) { i0 = i; break; }
    if (i0 < 0 && b - a > 4) { let r = null; for (const u of [.5, .2, .8]) { const i = Math.floor(a + (b - a - 1) * u); const c = search(lines[i], M, W, Hh, [C], fr, { roll }); if (c && c.q > OK_RELOC && (!r || c.q > r.q)) r = { i, ...c }; } if (r) propagate(r.i, r.H, Hs); }
    a = b; }
  return Hs;
}

// contour, dans l'image, du volume de chaque but (cadre et filet)
export function goals(H, M, W, Hh) {
  const p = H && pose(H, W, Hh); if (!p) return []; const c = M.l / 2;
  return [[0, -1], [M.L, 1]].flatMap(([x, d]) => { const q = []; for (const y of [c - M.d.gh, c + M.d.gh]) for (const [u, z] of [[0, 0], [0, M.d.gz], [2, 0], [1.4, M.d.gz]]) { const a = p.P ? p3(p.P, x + u * d, y, z) : [...p.proj(x + u * d, y, z).slice(0, 2), 2]; if (a[2] <= 1 || !Number.isFinite(a[0])) return []; q.push([a[0], a[1]]); } if (q.every(a => a[0] < 0 || a[0] > W)) return []; return [{ g: x, q: hull(q) }]; });
}
function hull(p) { p.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const c = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), f = q => { const h = []; for (const x of q) { while (h.length > 1 && c(h[h.length - 2], h[h.length - 1], x) <= 0) h.pop(); h.push(x); } h.pop(); return h; }; return [...f(p), ...f(p.slice().reverse())]; }
export const inside = (h, x, y) => h.every((a, i) => { const b = h[(i + 1) % h.length]; return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0; });
