// Hauteur du ballon. Une seule caméra ne donne pas la hauteur, mais un ballon frappé suit la pesanteur :
// entre deux touches, on cherche la trajectoire en mètres qui, revue par la caméra, passe par les positions observées.
import { p3 } from './camera.js';
const G = 9.81;
const project = (ps, x, y, z) => ps.P ? p3(ps.P, x, y, z) : ps.proj(x, y, z);
function at(q, t) { // q : x, y, z, vx, vy, vz au départ ; deux rebonds, puis le ballon roule
  let [x, y, z, a, b, c] = q; z = Math.max(0, z); for (let k = 0; k < 3; k++) { const T = (c + Math.sqrt(c * c + 2 * G * z)) / G; if (t <= T || t < 0) return [x + a * t, y + b * t, Math.max(0, z + c * t - G * t * t / 2)]; x += a * T; y += b * T; z = 0; t -= T; c = (G * T - c) * .5; a *= .72; b *= .72; if (c < 1.2) break; }
  const d = 3.2, v = Math.hypot(a, b) || 1e-6, te = Math.min(t, v / d), s = (v * te - d * te * te / 2) / v; return [x + a * s, y + b * s, 0];
}
function solve(q0, f, free) { // moindres carrés amortis, dérivées numériques
  let q = q0.slice(), r = f(q), e = r.reduce((s, v) => s + v * v, 0), la = .01; const n = free.length;
  for (let it = 0; it < 40; it++) {
    const J = free.map(k => { const d = k < 3 ? .02 : .05, p = q.slice(); p[k] += d; return f(p).map((v, i) => (v - r[i]) / d); }); let ok = false;
    for (let tr = 0; tr < 6; tr++) {
      const A = J.map((a, i) => [...J.map((b, j) => a.reduce((s, v, k) => s + v * b[k], 0) * (i === j ? 1 + la : 1) + (i === j ? 1e-9 : 0)), -a.reduce((s, v, k) => s + v * r[k], 0)]);
      for (let i = 0; i < n; i++) { let m = i; for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[m][i])) m = j; [A[i], A[m]] = [A[m], A[i]]; for (let j = 0; j < n; j++) if (j !== i) { const u = A[j][i] / A[i][i]; for (let k = i; k <= n; k++) A[j][k] -= u * A[i][k]; } }
      const p = q.slice(); free.forEach((k, i) => p[k] += A[i][n] / A[i][i]); if (p.every(Number.isFinite)) { const r2 = f(p), e2 = r2.reduce((s, v) => s + v * v, 0); if (e2 < e) { const gain = e - e2; q = p; r = r2; e = e2; la *= .3; ok = gain > 1e-4 * e + 1e-6; break; } } la *= 5;
    }
    if (!ok) break;
  }
  return { q, e };
}
// renvoie pour chaque image [x, y, z] en mètres, ou null ; L : description des envols retenus
export function heights(P, R, M) {
  const n = P.n, out = R.ballField.map(b => b ? [b[0], b[1], 0] : null), L = []; if (!R.cal) return { ball: out, flights: L, path: R.path }; const fps = P.fps, ps = i => R.cam[i]?.ps, scale = P.W / 1280;
  const dead = i => P.cuts[i] || P.off?.[i] || !ps(i); const T = R.T.filter(t => t.e < n), man = (t, i) => { const f = R.field.get(t.pid); for (let d = 0; d < 4; d++) for (const s of [-d, d]) if (f?.[i + s]) return f[i + s]; return null; };
  for (let k = 0; k < T.length; k++) {
    const A = T[k], B = T[k + 1], s = A.e, pa = man(A, s); if (!pa) continue; let e = B ? B.s : Math.min(n - 1, s + Math.round(fps * 3.5)); for (let i = s + 1; i <= e; i++) if (dead(i)) { e = i - 1; break; }
    let end = B && e === B.s ? man(B, e) : null, ob = []; if (e - s < fps * .35 || e - s > fps * 6) continue; for (let i = s; i <= e; i++) { const b = R.path[i]; if (b && b[2] !== 2) ob.push([i, b[0], b[1]]); }
    let but = null; for (let c = 3; c < ob.length; c++) { const [i, u, v] = ob[c], z = P.nets?.[i]?.find(z => P.inside(z.q, u, v)); if (z && ob.slice(c, c + 3).every(o => P.nets[o[0]]?.some(y => y.g === z.g && P.inside(y.q, o[1], o[2])))) { but = [z.g, (i - s) / fps]; ob.length = c; e = ob[c - 1][0]; end = null; break; } }
    // ballon arrêté en fin de segment (filet, sol, mains du gardien) : le vol s'est terminé avant
    if (!end || e - s > fps * 2) { const f = i => R.ballField[i]; let c = ob.length; while (c > 4) { const a = ob[c - 2], b = ob[c - 1], u = f(a[0]), w = f(b[0]); if (!u || !w || Math.hypot(u[0] - w[0], u[1] - w[1]) / (b[0] - a[0]) * fps > 2.5) break; c--; } if (c < ob.length - 1) { ob.length = c - 1; if (ob.length) { e = ob[ob.length - 1][0]; end = null; } } }
    if (ob.length < 4 || ob.length < (e - s) * .25) continue; const t1 = (e - s) / fps, sg = 3.2 * scale;
    const res = q => { const o = []; for (const [i, u, v] of ob) { const w = at(q, (i - s) / fps), p = project(ps(i), ...w); let a = (p[0] - u) / sg, b = (p[1] - v) / sg; if (!Number.isFinite(a + b)) { a = b = 30; } const h = Math.hypot(a, b), c = h > 4 ? Math.sqrt(8 * h - 16) / h : 1; o.push(a * c, b * c); } // un repérage aberrant pèse peu
      o.push((q[0] - pa[0]) / .9, (q[1] - pa[1]) / .9, (q[2] - .2) / (q[2] > .2 ? .7 : .2)); if (end) { const w = at(q, t1); o.push((w[0] - end[0]) / 1.1, (w[1] - end[1]) / 1.1, Math.max(0, w[2] - 2.2) / .4); } if (but) { let t = (e - s) / fps - .05, w; for (; t < but[1] + .05; t += .04) { w = at(q, t); if ((w[0] - but[0]) * (but[0] ? 1 : -1) >= 0) break; } w = at(q, t); const c = M.l / 2, g = M.d.gh, out = (v, a, b) => Math.max(0, a - v, v - b); o.push((w[0] - but[0]) / .8 * (t >= but[1] ? 1 : 0), out(w[1], c - g, c + g) / .25, out(w[2], 0, M.d.gz) / .2, (t - (e - s) / fps) / .2); } // le ballon est entré : il passe entre les poteaux, sous la barre
      o.push(Math.max(0, Math.hypot(q[3], q[4], q[5]) - 34) / 2); return o; };
    const far = ob[ob.length - 1], tg = end || R.ballField[far[0]] || pa, dt = end ? t1 : Math.max(.3, (far[0] - s) / fps), v0 = [(tg[0] - pa[0]) / dt, (tg[1] - pa[1]) / dt], g0 = solve([pa[0], pa[1], .1, v0[0], v0[1], 0], q => { const p = q.slice(); p[2] = 0; p[5] = 0; return res(p); }, [0, 1, 3, 4]);
    let best = null; for (const vz of [3, 7, 11, 15]) for (const f of end ? [1] : [1, .6]) { const q = solve([pa[0], pa[1], .2, v0[0] * f, v0[1] * f, vz], res, [0, 1, 2, 3, 4, 5]); if (!best || q.e < best.e) best = q; }
    let top = 0; for (let i = s; i <= e; i++) top = Math.max(top, at(best.q, (i - s) / fps)[2]); const v = Math.hypot(...best.q.slice(3)), ok = top > .8 && top < (end || but ? 28 : 6) && v < 38 && best.q[5] > .5 && g0.e - best.e > 9 && (best.e < ob.length * 2.2 + 6 && best.e < g0.e * .6 || best.e < ob.length * 14 && best.e < g0.e * .3);
    L.push({ s, e, pid: A.pid, to: B?.pid, top, v, ground: g0.e, air: best.e, obs: ob.length, ok }); if (!ok) continue; for (let i = s; i <= e; i++) out[i] = at(best.q, (i - s) / fps);
    if (but) for (let i = e + 1; i < n && (i - s) / fps <= but[1]; i++) { const w = at(best.q, (i - s) / fps); if ((w[0] - but[0]) * (but[0] ? 1 : -1) > 1.6) { w[0] = but[0] + (but[0] ? 1.6 : -1.6); w[1] = out[i - 1]?.[1] ?? w[1]; } out[i] = w; }
  }
  // pendant un vol, le ballon non repéré est replacé sur sa trajectoire, à l'image aussi
  const path = R.path.slice(); for (const f of L) if (f.ok) for (let i = f.s + 1; i < f.e; i++) if (!path[i] || path[i][2] === 2) { const p = project(ps(i), ...out[i]); if (Number.isFinite(p[0]) && p[0] > -50 && p[1] > -50 && p[0] < P.W + 50 && p[1] < P.W) path[i] = [p[0], p[1], 2]; }
  return { ball: out, flights: L, path };
}
