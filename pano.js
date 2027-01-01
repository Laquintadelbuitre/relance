// Caméra panoramique fixe : les lignes droites du terrain y sont courbées. On retrouve la caméra à partir de quelques repères,
// puis on passe de l'image au terrain, et inversement, sans homographie.
import { pitchModel } from './core.js';
const NP = 13; // x, y (mètres, y vers le fond depuis la touche proche), hauteur, cap, inclinaison, roulis, focale, centre vertical, étirement, type de projection, correction, longueur, largeur
const rot = (p, t, r) => { const [a, b, c, d, e, f] = [Math.cos(p), Math.sin(p), Math.cos(t), Math.sin(t), Math.cos(r), Math.sin(r)], m = (A, B) => { const o = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(A[i * 3] * B[j] + A[i * 3 + 1] * B[j + 3] + A[i * 3 + 2] * B[j + 6]); return o; }; return m([e, 0, f, 0, 1, 0, -f, 0, e], m([1, 0, 0, 0, c, d, 0, -d, c], [a, b, 0, -b, a, 0, 0, 0, 1])); };
const bend = (q, th) => q[6] * ((q[9] + 1) / (q[9] + Math.cos(th)) * Math.sin(th) + q[10] * th ** 3);
function proj(q, W, M, X, Yn, Z) { const dx = X - q[0], dy = Yn - q[1], dz = Z - q[2], a = M[0] * dx + M[1] * dy + M[2] * dz, b = M[3] * dx + M[4] * dy + M[5] * dz, c = M[6] * dx + M[7] * dy + M[8] * dz, th = Math.atan2(a, b); return [W / 2 + bend(q, th), q[7] - q[8] * q[6] * (q[9] + 1) / (q[9] + Math.cos(th)) * c / Math.hypot(a, b), th]; }

// caméra prête à l'emploi. q : paramètres trouvés ; W : largeur de l'image
const memo = new WeakMap();
export function camera(cal) {
  if (memo.has(cal)) return memo.get(cal); const { q, W } = cal, M = rot(q[3], q[4], q[5]), l = q[12], N = 3000, T = 1.52, U = new Float64Array(N + 1); for (let i = 0; i <= N; i++) U[i] = W / 2 + bend(q, -T + 2 * T * i / N);
  const theta = u => { let a = 0, b = N; if (!(u > U[0]) || !(u < U[N])) return u <= U[0] ? -T : T; while (b - a > 1) { const m = (a + b) >> 1; U[m] <= u ? a = m : b = m; } return -T + 2 * T * (a + (u - U[a]) / (U[b] - U[a] || 1)) / N; };
  // rayon de vue dans le repère de la caméra
  const ray = (u, v) => { const th = theta(u); return [Math.sin(th), Math.cos(th), (q[7] - v) / (q[8] * q[6] * (q[9] + 1) / (q[9] + Math.cos(th)))]; };
  const fromRay = r => { const th = Math.atan2(r[0], r[1]), h = Math.hypot(r[0], r[1]); return Math.abs(th) > T ? null : [W / 2 + bend(q, th), q[7] - q[8] * q[6] * (q[9] + 1) / (q[9] + Math.cos(th)) * r[2] / h]; };
  const to = (X, Y, Z = 0) => { const p = proj(q, W, M, X, l - Y, Z); return Math.abs(p[2]) > T ? [NaN, NaN] : p; };
  const ground = (u, v) => { const r = ray(u, v), d = [0, 1, 2].map(k => M[k] * r[0] + M[3 + k] * r[1] + M[6 + k] * r[2]); if (d[2] > -2e-3) return [NaN, NaN]; const t = -q[2] / d[2]; return [q[0] + d[0] * t, l - (q[1] + d[1] * t)]; };
  const H = [1, 0, 0, 0, 1, 0, 0, 0, 1], G = H.slice(); H.fn = ground; G.fn = to; H.back = G; G.back = H; H.pano = G.pano = { C: [q[0], l - q[1], q[2]], fov: (theta(W) - theta(0)) * 180 / Math.PI, f: q[6], proj: to, P: null, roll: 0 };
  const o = { H, ray, fromRay, to, ground }; memo.set(cal, o); return o;
}

// pts : [[u, v, identifiant du repère]...]
export function fit(pts, W, pitch, free = true) {
  const fmt = pitch[2], base = [[100, 60], [110, 60], [100, 70]].map(d => new Map(pitchModel(...d, fmt).lm.map(z => [z.id, z]))), C = pts.map(([u, v, id]) => { const [a, b, c] = base.map(m => m.get(id)); return { u, v, x1: (b.x - a.x) / 10, x0: a.x - (b.x - a.x) * 10, y1: (c.y - a.y) / 10, y0: a.y - (c.y - a.y) * 6 }; });
  const k = W / 3840, n = pts.length, dims = free ? .35 : 40, loose = n >= 9 ? 1 : 3;
  const prior = q => [(q[8] - 1) * 40 * loose, (q[9] - .8) * 4 * loose, q[10] * 50 * loose, (q[11] - pitch[0]) * dims, (q[12] - pitch[1]) * dims, q[5] * 40, q[3] * 4];
  const res = q => { const M = rot(q[3], q[4], q[5]), o = []; for (const c of C) { const X = c.x0 + c.x1 * q[11], Y = c.y0 + c.y1 * q[12], p = proj(q, W, M, X, q[12] - Y, 0); o.push((p[0] - c.u) / k, (p[1] - c.v) / k); } return [o, prior(q)]; };
  const S = 5, rob = v => { const r = v / S; return v * Math.sqrt(1 / Math.sqrt(1 + r * r)); }, vec = q => { const [o, p] = res(q); return [...o.map(rob), ...p]; }, cost = v => v.reduce((s, x) => s + x * x, 0), step = [.01, .01, .01, 1e-4, 1e-4, 1e-4, .5 * k, .5 * k, 1e-3, 1e-3, 1e-4, .01, .01], lo = [-20, -60, 1, -1, -1.3, -.4, 200 * k, -1500 * k, .5, .05, -.6, 30, 20], hi = [150, 0, 40, 1, 1.3, .4, 5000 * k, 3000 * k, 2, 30, .6, 130, 95];
  const solve = (A, b) => { const m = A.map((r, i) => [...r, b[i]]), N = b.length; for (let i = 0; i < N; i++) { let p = i; for (let j = i + 1; j < N; j++) if (Math.abs(m[j][i]) > Math.abs(m[p][i])) p = j; [m[i], m[p]] = [m[p], m[i]]; if (Math.abs(m[i][i]) < 1e-14) return null; for (let j = 0; j < N; j++) if (j !== i) { const f = m[j][i] / m[i][i]; for (let c = i; c <= N; c++) m[j][c] -= f * m[i][c]; } } return m.map((r, i) => r[N] / r[i]); };
  const LM = (q, it) => { let v = vec(q), c = cost(v), la = 1e-2; for (let t = 0; t < it; t++) { const J = step.map((s, j) => { const z = q.slice(); z[j] += s; const w = vec(z); return w.map((x, i) => (x - v[i]) / s); }), A = J.map(a => J.map(b => a.reduce((s, x, i) => s + x * b[i], 0))), g = J.map(a => -a.reduce((s, x, i) => s + x * v[i], 0)); let ok = false, rel = 0; for (let r = 0; r < 8; r++) { const d = solve(A.map((a, i) => a.map((x, j) => i === j ? x * (1 + la) + 1e-9 : x)), g); if (!d) { la *= 10; continue; } const z = q.map((x, i) => Math.max(lo[i], Math.min(hi[i], x + d[i]))), w = vec(z), e = cost(w); if (Number.isFinite(e) && e < c) { rel = (c - e) / c; q = z; v = w; c = e; la = Math.max(1e-9, la / 5); ok = true; break; } la *= 6; } if (!ok || rel < 1e-7) break; } return [c, q]; };
  const top = []; for (const f of [700, 1150, 1700]) for (const t of [-.5, -.25, 0]) for (const d of [-3, -8, -18]) for (const h of [4, 9]) top.push(LM([pitch[0] / 2, d, h, 0, t, 0, f * k, 400 * k, 1, .8, 0, pitch[0], pitch[1]], 14)); top.sort((a, b) => a[0] - b[0]);
  const [, q] = top.slice(0, 4).map(z => LM(z[1], 250)).sort((a, b) => a[0] - b[0])[0], cal = { q, W }, cam = camera(cal), err = pts.map(([u, v], i) => { const g = cam.ground(u, v), c = C[i]; return Math.hypot(g[0] - c.x0 - c.x1 * q[11], g[1] - c.y0 - c.y1 * q[12]); });
  return { ...cal, err: err.map(e => Number.isFinite(e) ? +e.toFixed(2) : 99) };
}
