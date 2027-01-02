// Calculs purs : suivi, équipes, trajectoire du ballon, calage du terrain, possession, statistiques.
export const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const mul = (a, b) => { const o = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[j + 3] + a[i * 3 + 2] * b[j + 6]); return o; };
export const inv = m => { if (m.back) return m.back; const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C || 1e-12; return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(v => v / D); };
export const ap = (m, x, y) => { if (m.fn) return m.fn(x, y); const w = m[6] * x + m[7] * y + m[8]; return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w]; };
export const foot = b => [b[0] + b[2] / 2, b[1] + b[3]];
const isI = m => m === I3 || (m[0] === 1 && m[2] === 0 && m[5] === 0 && m[4] === 1);
export function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) { let k = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[k][i])) k = j; if (Math.abs(M[k][i]) < 1e-12) return null; [M[i], M[k]] = [M[k], M[i]]; for (let j = 0; j < n; j++) if (j !== i) { const f = M[j][i] / M[i][i]; if (f) for (let m = i; m <= n; m++) M[j][m] -= f * M[i][m]; } }
  return M.map((r, i) => r[n] / r[i]);
}
export function fitH(p) { // [[x,y,X,Y,w?]] -> H image vers terrain
  const T = [1 / 640, 0, -1, 0, 1 / 640, -.56, 0, 0, 1], U = [50, 0, 52.5, 0, 50, 34, 0, 0, 1], V = inv(U), A = Array.from({ length: 8 }, () => Array(8).fill(0)), b = Array(8).fill(0);
  for (const q of p) { const [x, y] = ap(T, q[0], q[1]), [u, v] = ap(V, q[2], q[3]), w = q[4] ?? 1; for (const [r, t] of [[[x, y, 1, 0, 0, 0, -u * x, -u * y], u], [[0, 0, 0, x, y, 1, -v * x, -v * y], v]]) for (let i = 0; i < 8; i++) { for (let j = 0; j < 8; j++) A[i][j] += w * r[i] * r[j]; b[i] += w * r[i] * t; } }
  const h = solve(A, b); if (!h || h.some(v => !isFinite(v))) return null; const R = mul(U, mul([...h, 1], T)); return R.map(v => v / R[8]);
}
// déplace un cadre de l'image i vers l'image j en suivant la caméra
export function warp(cam, i, j, x, y) { if (j > i) for (let k = i + 1; k <= j; k++) { if (!isI(cam[k])) [x, y] = ap(cam[k], x, y); } else for (let k = i; k > j; k--) if (!isI(cam[k])) [x, y] = ap(cinv(cam, k), x, y); return [x, y]; }
const IC = new WeakMap(); function cinv(cam, k) { let c = IC.get(cam); if (!c) IC.set(cam, c = []); return c[k] ||= inv(cam[k]); }

function hungarian(C) { // coûts, lignes <= colonnes
  const n = C.length, m = C[0].length, u = Array(n + 1).fill(0), v = Array(m + 1).fill(0), p = Array(m + 1).fill(0), way = Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) { p[0] = i; let j0 = 0; const mi = Array(m + 1).fill(Infinity), us = Array(m + 1).fill(false); do { us[j0] = true; const i0 = p[j0]; let d = Infinity, j1 = 0; for (let j = 1; j <= m; j++) if (!us[j]) { const c = C[i0 - 1][j - 1] - u[i0] - v[j]; if (c < mi[j]) { mi[j] = c; way[j] = j0; } if (mi[j] < d) { d = mi[j]; j1 = j; } } for (let j = 0; j <= m; j++) if (us[j]) { u[p[j]] += d; v[j] -= d; } else mi[j] -= d; j0 = j1; } while (p[j0]); do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0); }
  const r = Array(n).fill(-1); for (let j = 1; j <= m; j++) if (p[j]) r[p[j] - 1] = j - 1; return r;
}
function assign(rows, cols, cost, max) {
  if (!rows.length || !cols.length) return []; const BIG = 1e4, N = Math.max(rows.length, cols.length), C = Array.from({ length: rows.length }, (_, i) => Array.from({ length: Math.max(N, cols.length) + rows.length }, (_, j) => j < cols.length ? Math.min(cost(rows[i], cols[j]), BIG) : max));
  return hungarian(C).flatMap((j, i) => j >= 0 && j < cols.length && C[i][j] < max ? [[rows[i], cols[j]]] : []);
}
export const dE = (a, b) => Math.sqrt(.35 * (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 + .12 * ((a[3] - b[3]) ** 2 + (a[4] - b[4]) ** 2 + (a[5] - b[5]) ** 2));
const med = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const colOf = bs => { const v = bs.filter(Boolean); return [5, 6, 7, 8, 9, 10].map(k => med(v.map(b => b[k]))); };

export function track(dets, cam, cuts, fps) {
  const act = [], done = [], dt = 1 / fps;
  for (let i = 0; i < dets.length; i++) {
    if (cuts[i]) { done.push(...act.splice(0)); }
    for (const t of act) { const [x, y] = i ? ap(cam[i], t.x, t.y) : [t.x, t.y]; t.x = x + t.vx; t.y = y + t.vy; }
    const D = dets[i].map((d, k) => ({ d, k, f: foot(d) }));
    const cost = (t, o) => { const h = (t.h + o.d[3]) / 2, m = Math.hypot(o.f[0] - t.x, (o.f[1] - t.y) * 1.4) / h, g = .45 + 6 * dt / 1.8 + .22 * t.miss; if (m > g || o.d[3] / t.h > 1.6 || o.d[3] / t.h < .6) return 1e4; return m + Math.min(1.2, dE(t.c, o.d.slice(5)) / 45) * .7 + Math.abs(Math.log(o.d[3] / t.h)) * .5; };
    const used = new Set(), hit = new Set(), up = (t, o) => {
      const rx = o.f[0] - t.x, ry = o.f[1] - t.y, n = t.miss + 1; t.x += rx * .8; t.y += ry * .8; const k = t.n < 3 ? .5 : .3; t.vx += k * rx / n; t.vy += k * ry / n; const vm = t.h * 9.5 * dt / 1.8, v = Math.hypot(t.vx, t.vy); if (v > vm) { t.vx *= vm / v; t.vy *= vm / v; }
      t.h += (o.d[3] - t.h) * .25; for (let q = 0; q < 6; q++) t.c[q] += (o.d[5 + q] - t.c[q]) * .12; while (t.b.length < i - t.s) t.b.push(null); t.b.push(o.d); t.n++; t.miss = 0; used.add(o.k); hit.add(t);
    };
    const hi = D.filter(o => o.d[4] >= .45), lo = D.filter(o => o.d[4] < .45);
    for (const [t, o] of assign(act.filter(t => t.miss < 3), hi, cost, 1.7)) up(t, o);
    for (const [t, o] of assign(act.filter(t => !hit.has(t)), [...hi.filter(o => !used.has(o.k)), ...lo], cost, 1.5)) up(t, o);
    for (let k = act.length - 1; k >= 0; k--) { const t = act[k]; if (!hit.has(t)) { t.miss++; t.vx *= .85; t.vy *= .85; if (t.miss > Math.max(4, fps * 1.2)) { done.push(t); act.splice(k, 1); } } }
    for (const o of D) if (!used.has(o.k) && o.d[4] >= .4) act.push({ s: i, b: [o.d], x: o.f[0], y: o.f[1], vx: 0, vy: 0, h: o.d[3], c: o.d.slice(5), n: 1, miss: 0 });
  }
  return [...done, ...act].filter(t => t.n >= 3).map(t => ({ s: t.s, b: t.b, c: colOf(t.b) }));
}
const cnt = t => t.b.reduce((n, b) => n + !!b, 0);

export function clusterTeams(tr) {
  let cl = tr.map(t => ({ c: t.c, w: cnt(t) })).filter(c => c.w > 4).sort((a, b) => b.w - a.w).slice(0, 260);
  // regroupe les couleurs proches, puis retient les deux groupes à la fois nombreux et bien distincts (et non un gardien isolé)
  for (; ;) { let b = 15, p = null; for (let i = 0; i < cl.length; i++) for (let j = i + 1; j < cl.length; j++) { const d = dE(cl[i].c, cl[j].c); if (d < b) { b = d; p = [i, j]; } } if (!p) break; const [i, j] = p, x = cl[i], y = cl[j], w = x.w + y.w; cl[i] = { w, c: x.c.map((v, k) => (v * x.w + y.c[k] * y.w) / w) }; cl.splice(j, 1); }
  cl.sort((a, b) => b.w - a.w); if (cl.length < 2) cl.push({ c: [50, 0, 0, 50, 0, 0], w: 0 });
  let best = [cl[0], cl[1]], bs = -1; const top = cl.slice(0, 8), tot = cl.reduce((q, c) => q + c.w, 0); for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) { const A = top[i], B = top[j], d = dE(A.c, B.c); if (d < 14) continue; const near = cl.reduce((q, c) => { const m = Math.min(dE(c.c, A.c), dE(c.c, B.c)); return q + (m < Math.min(22, d * .55) ? c.w : 0); }, 0) / tot; const q = Math.sqrt(A.w * B.w) / tot * Math.min(1, d / 30) * (.4 + near); if (q > bs) { bs = q; best = [A, B]; } }
  best.sort((a, b) => b.w - a.w); return [best[0].c, best[1].c];
}
export function teamOf(c, cen) { const a = dE(c, cen[0]), b = dE(c, cen[1]), D = dE(cen[0], cen[1]); const k = a < b ? 0 : 1; return Math.min(a, b) > Math.max(18, Math.min(24, D * .55)) ? 2 : k; }

// ---------- Détails visuels : cheveux, haut et bas du maillot, short, haut et bas des chaussettes, chaussures (7 zones de 3 valeurs) ----------
// b[11..31] d'une détection. Mesurés seulement quand le joueur n'est caché par personne.
const NF = 21, FAR = 1e9;
export function looks(tr, fps) {
  const at = new Map(); for (const t of tr) t.b.forEach((b, j) => { if (b) { const i = t.s + j; at.has(i) || at.set(i, []); at.get(i).push(b); } });
  const clean = new WeakSet(); for (const l of at.values()) for (const b of l) { if (b.length < 11 + NF) continue; let ok = true; for (const c of l) if (c !== b && Math.max(0, Math.min(b[0] + b[2], c[0] + c[2]) - Math.max(b[0], c[0])) * Math.max(0, Math.min(b[1] + b[3], c[1] + c[3]) - Math.max(b[1], c[1])) > .1 * b[2] * b[3]) { ok = false; break; } if (ok) clean.add(b); }
  // médiane de chaque détail sur les images nettes les plus proches de i, vers le passé (d = -1) ou l'avenir (d = 1), sans dépasser lim
  const win = (t, i, d, lim = d * FAR, max = Math.round(fps * 2.5)) => { const v = []; for (let j = i - t.s; j >= 0 && j < t.b.length && (t.s + j - lim) * d <= 0 && v.length < max; j += d) if (t.b[j] && clean.has(t.b[j])) v.push(t.b[j]); if (v.length < 3) return null; const o = new Float32Array(NF); for (let k = 0; k < NF; k++) { const z = v.map(b => b[11 + k]).filter(x => x !== null && x === x).sort((a, b) => a - b); o[k] = z.length >= 3 ? z[z.length >> 1] : NaN; } o.n = v.length; return o; };
  // variation normale de chaque détail chez un même joueur, dans cette vidéo
  const df = Array.from({ length: NF }, () => []); for (const t of tr) for (let i = t.s + fps; i < t.s + t.b.length - fps; i += Math.round(fps * 1.2)) { const a = win(t, i, -1, i - fps * 2), b = win(t, i + Math.round(fps * .6), 1, i + fps * 3); if (a && b) for (let k = 0; k < NF; k++) { const d = Math.abs(a[k] - b[k]); if (d === d) df[k].push(d); } }
  if (df[3].length < 25) return null; const sd = df.map(l => l.length > 10 ? l.sort((a, b) => a - b)[l.length >> 1] * 1.48 + .8 : 6);
  // écart entre deux apparences : environ 1 pour un même joueur
  const dist = (a, b) => { if (!a || !b) return NaN; let s = 0, n = 0; for (let k = 0; k < NF; k++) { const z = (a[k] - b[k]) / sd[k]; if (z === z) { s += Math.min(9, z * z); n++; } } return n >= 9 ? s / n * (1 + .0 * n) : NaN; };
  return { win, dist };
}
// deux coéquipiers se croisent ou se cachent : on compare leurs détails avant et après, et on échange la suite des pistes si elles se sont inversées
function uncross(out, L, cam, cuts, fps, log) {
  const ov = (b, c) => Math.max(0, Math.min(b[0] + b[2], c[0] + c[2]) - Math.max(b[0], c[0])) * Math.max(0, Math.min(b[1] + b[3], c[1] + c[3]) - Math.max(b[1], c[1])) / Math.min(b[2] * b[3], c[2] * c[3]), pad = Math.round(fps * .5), ev = [];
  const B = (t, i) => t.b[i - t.s];
  for (let x = 0; x < out.length; x++) for (let y = x + 1; y < out.length; y++) {
    const a = out[x], b = out[y]; if (a.team !== b.team) continue; let s = -1, e = -1, m = 0; const end = () => { if (s >= 0) ev.push({ s, e, m, a, b }); s = -1; m = 0; }; let la = null, lb = null;
    for (let i = Math.max(a.s, b.s); i < Math.min(a.s + a.b.length, b.s + b.b.length); i++) { const p = B(a, i), q = B(b, i); if (cuts[i]) { end(); la = lb = null; } if (p) la = p; if (q) lb = q; if (!la || !lb) continue; let o = ov(p || la, q || lb); if (!p || !q) { const h = la[3], d = Math.hypot(foot(la)[0] - foot(lb)[0], (foot(la)[1] - foot(lb)[1]) * 1.4) / h; o = d < 1.1 ? 1 : 0; } if (o > .12) { if (s < 0) s = i; e = i; m = Math.max(m, o); } else if (s >= 0 && i - e > pad) end(); } end();
  }
  ev.sort((a, b) => a.s - b.s);
  // prochaine rencontre de la même piste avec un coéquipier : la fenêtre « après » s'y arrête
  for (const v of ev) { let lim = FAR, lo = -FAR; for (const w of ev) if (w !== v && (w.a === v.a || w.b === v.a || w.a === v.b || w.b === v.b)) { if (w.s > v.e + 2 && w.s < lim) lim = w.s; if (w.e < v.s - 2 && w.e > lo) lo = w.e; }
    let a0 = L.win(v.a, v.s - 1, -1, lo), b0 = L.win(v.b, v.s - 1, -1, lo); a0 ||= L.win(v.a, v.s - 1, -1); b0 ||= L.win(v.b, v.s - 1, -1); const a1 = L.win(v.a, v.e + 1, 1, lim), b1 = L.win(v.b, v.e + 1, 1, lim); const keep = L.dist(a0, a1) + L.dist(b0, b1), swap = L.dist(a0, b1) + L.dist(b0, a1); if (!(keep === keep && swap === swap)) continue;
    const need = v.m > .35 ? 1.1 : 2.2; log?.push({ s: v.s, e: v.e, m: +v.m.toFixed(2), keep: +keep.toFixed(2), swap: +swap.toFixed(2), a: v.a, b: v.b, done: keep - swap > need && swap < keep * .6 }); if (!(keep - swap > need && swap < keep * .6)) continue;
    // inversion au milieu de la rencontre
    const c = Math.round((v.s + v.e) / 2) + 1, cut = t => { const k = c - t.s, r = t.b.splice(k); return r; }, ra = cut(v.a), rb = cut(v.b), put = (t, r) => { t.b.push(...Array(Math.max(0, c - t.s - t.b.length)).fill(null), ...r); while (t.b.length && !t.b[t.b.length - 1]) t.b.pop(); }; put(v.a, rb); put(v.b, ra);
    for (const w of ev) if (w.s >= c) { const f = t => t === v.a ? v.b : t === v.b ? v.a : t; if (w !== v) { w.a = f(w.a); w.b = f(w.b); } }
    v.a.c = colOf(v.a.b); v.b.c = colOf(v.b.b);
  }
}

// une piste qui change d'apparence au contact d'un autre joueur, alors que le premier réapparaît ailleurs (ou que le second vient de disparaître) : on rend à chacun sa suite
function swapOne(out, L, cam, cuts, cen, fps, log) {
  const far = (i, j, p, q, h) => { const w = j >= i ? warp(cam, i, j, ...p) : warp(cam, i, j, ...p), d = Math.hypot(w[0] - q[0], (w[1] - q[1]) * 2.2) / h * 1.8; return d > 2.2 + Math.abs(j - i) / fps * 2.5; }, cc = [0]; for (let i = 1; i < cam.length; i++) cc[i] = cc[i - 1] + (cuts[i] ? 1 : 0);
  for (let turn = 0; turn < 20; turn++) {
    let best = null; for (const a of out) { if (a.team > 1 || cnt(a) < fps * 2) continue;
      for (let i = a.s + 5; i < a.s + a.b.length - 5; i += 2) { const A = L.win(a, i, -1), Z = L.win(a, i + 1, 1); if (!A || !Z || A.n < 5 || Z.n < 5) continue; const w = L.dist(A, Z); if (!(w > 2.6)) continue; const bi = a.b[i - a.s] || a.b[i - a.s - 1] || a.b[i - a.s + 1]; if (!bi) continue;
        for (const c of out) { if (c === a || c.team !== a.team) continue; const e = c.s + c.b.length - 1;
          // c commence après le changement : c'est la vraie suite de a
          if (Math.abs(c.s - i) <= fps * 1.5 && cc[c.s] === cc[i] && !far(i, c.s, foot(bi), foot(c.b[0]), bi[3])) { const d = L.dist(A, L.win(c, c.s, 1)); if (d < 2 && w - d > 1.5 && (!best || w - d > best.g)) best = { g: w - d, a, c, i: Math.min(i, c.s - 1), w, d, birth: true }; }
          if (Math.abs(e - i) <= fps * 1.5 && cc[e] === cc[i] && !far(e, i, foot(c.b[c.b.length - 1]), foot(bi), bi[3])) { const d = L.dist(L.win(c, e, -1), Z); if (d < 2 && w - d > 1.5 && (!best || w - d > best.g)) best = { g: w - d, a, c, i: Math.max(i, e), w, d, birth: false }; } } } }
    if (!best) return; const { a, c, i, birth } = best, r = a.b.splice(i - a.s + 1); let z = 0; while (z < r.length && !r[z]) z++; while (a.b.length && !a.b[a.b.length - 1]) a.b.pop(); const rest = { s: i + 1 + z, b: r.slice(z), c: colOf(r), team: a.team }; if (!rest.b.length || !a.b.length) return;
    log?.push({ one: 1, s: i, w: best.w, d: best.d, a, birth });
    if (birth) { while (a.b.length < c.s - a.s) a.b.push(null); a.b.push(...c.b); a.c = colOf(a.b); out.splice(out.indexOf(c), 1, rest); } else { while (c.b.length < rest.s - c.s) c.b.push(null); c.b.push(...rest.b); c.c = colOf(c.b); }
  }
}

// coupe une piste qui passe d'un maillot à l'autre, puis recolle les morceaux compatibles
export function refine(tr, cen, cam, cuts, fps, log) {
  const out = [];
  for (const t of tr) {
    const L = t.b.map(b => b ? (dE(b.slice(5), cen[0]) < dE(b.slice(5), cen[1]) ? 0 : 1) : -1), w = Math.max(3, Math.round(fps * .6)); let cur = null, st = 0; const at = i => { let n = [0, 0]; for (let k = Math.max(0, i - w); k <= Math.min(L.length - 1, i + w); k++) if (L[k] >= 0) n[L[k]]++; const s = n[0] + n[1]; return s ? (n[0] / s > .72 ? 0 : n[1] / s > .72 ? 1 : -1) : -1; };
    const cuts2 = []; for (let i = 0; i < L.length; i++) { const a = at(i); if (a < 0) continue; if (cur === null) cur = a; else if (a !== cur) { cuts2.push(i); cur = a; } }
    if (!cuts2.length || teamOf(t.c, cen) === 2) { out.push(t); continue; }
    for (const e of [...cuts2, L.length]) { const b = t.b.slice(st, e); let a = 0; while (a < b.length && !b[a]) a++; const v = b.slice(a); while (v.length && !v[v.length - 1]) v.pop(); if (v.filter(Boolean).length > 2) out.push({ s: t.s + st + a, b: v, c: colOf(v) }); st = e; }
  }
  for (const t of out) t.team = teamOf(t.c, cen);
  const L = looks(out, fps); if (L) uncross(out, L, cam, cuts, fps, log);
  const LK = new Map(), lk = (t, d) => { const k = t.b.length * 2 + (d > 0); let m = LK.get(t); if (!m) LK.set(t, m = new Map()); if (!m.has(k)) m.set(k, L.win(t, d > 0 ? t.s : t.s + t.b.length - 1, d)); return m.get(k); }, same = (a, b) => L ? L.dist(lk(a, -1), lk(b, 1)) : NaN;
  const cc = [0]; for (let i = 1; i < cam.length; i++) cc[i] = cc[i - 1] + (cuts[i] ? 1 : 0);
  const vel = (t, end) => { const v = []; t.b.forEach((b, k) => b && v.push(k)); const p = end ? v.slice(-Math.ceil(fps * .6)) : v.slice(0, Math.ceil(fps * .6)); if (p.length < 2) return [0, 0]; const a = t.s + p[0], z = t.s + p[p.length - 1], f = foot(t.b[p[0]]), g = foot(t.b[p[p.length - 1]]); const q = end ? warp(cam, a, z, ...f) : f, r = end ? g : warp(cam, z, a, ...g); return [(r[0] - q[0]) / (z - a), (r[1] - q[1]) / (z - a)]; };
  for (; ;) {
    const P = [];
    for (const a of out) for (const b of out) {
      if (a === b) continue; const e = a.s + a.b.length - 1, g = b.s - e; if (g < 1 || g > fps * 3.5 || cc[e] !== cc[b.s]) continue; if (a.team !== b.team && cnt(a) > 6 && cnt(b) > 6) continue;
      const col = dE(a.c, b.c); if (col > 30) continue; const h = (a.b[a.b.length - 1][3] + b.b[0][3]) / 2, v = vel(a, 1), u = vel(b, 0), k = Math.min(g, fps * .8) / 2, p = warp(cam, e, b.s, ...foot(a.b[a.b.length - 1])), q = foot(b.b[0]);
      const d = Math.hypot(p[0] + (v[0] + u[0]) * k - q[0], (p[1] + (v[1] + u[1]) * k - q[1]) * 1.4) / h; if (d < .7 + g / fps * 1.1) { const w = same(a, b); if (w > 3.6) continue; P.push([d + col / 40 + g / fps * .25 + (w === w ? Math.min(3, w) * .35 - .4 : 0), a, b]); }
    }
    if (!P.length) break; P.sort((x, y) => x[0] - y[0]); const used = new Set(); let any = false;
    for (const [, a, b] of P) { if (used.has(a) || used.has(b)) continue; used.add(a); used.add(b); while (a.b.length < b.s - a.s) a.b.push(null); a.b.push(...b.b); a.c = colOf(a.b); a.team = teamOf(a.c, cen); out.splice(out.indexOf(b), 1); any = true; }
    if (!any) break;
  }
  if (L) {
    uncross(out, L, cam, cuts, fps, log);
    swapOne(out, L, cam, cuts, cen, fps, log);
    // joueur perdu plus longtemps : on le retrouve s'il est le seul à avoir ces détails, et s'il a pu parcourir la distance
    for (; ;) {
      const P = []; for (const a of out) for (const b of out) { if (a === b || a.team !== b.team) continue; const e = a.s + a.b.length - 1, g = b.s - e; if (g < 1 || g > fps * 12 || cc[e] !== cc[b.s]) continue; const h = (a.b[a.b.length - 1][3] + b.b[0][3]) / 2, p = warp(cam, e, b.s, ...foot(a.b[a.b.length - 1])), q = foot(b.b[0]), d = Math.hypot(p[0] - q[0], (p[1] - q[1]) * 2.2) / h * 1.8; if (d > 2.5 + g / fps * 5.5) continue; const w = same(a, b); if (w === w) P.push([w, a, b]); }
      P.sort((x, y) => x[0] - y[0]); const c = P.find(([w, a, b]) => w < 1.5 && !P.some(([v, x, y]) => (x === a) !== (y === b) && v < w + .9)); if (!c) break; const [, a, b] = c; while (a.b.length < b.s - a.s) a.b.push(null); a.b.push(...b.b); a.c = colOf(a.b); out.splice(out.indexOf(b), 1); log?.push({ join: 1, s: b.s, w: c[0], a });
    }
  }
  return out.sort((a, b) => cnt(b) - cnt(a));
}

// position de chaque joueur à chaque image : union de ses pistes + interpolation des trous courts
export function positions(P) {
  const { n, cam, cuts, fps } = P, out = new Map(), gap = Math.round(fps * 1.6);
  for (const p of P.players) out.set(p.id, { b: Array(n).fill(null), k: new Uint8Array(n) });
  for (const t of P.tracks) { const o = out.get(t.pid); if (!o) continue; t.b.forEach((b, j) => { if (b && t.s + j < n && (!o.b[t.s + j] || b[4] >= o.b[t.s + j][4])) { o.b[t.s + j] = b; o.k[t.s + j] = 1; } }); }
  for (const [id, m] of Object.entries(P.manual || {})) { const o = out.get(+id); if (o) for (const [i, b] of Object.entries(m)) { o.b[i] = b; o.k[i] = b ? 3 : 0; } }
  for (const o of out.values()) {
    let a = -1; for (let i = 0; i < n; i++) if (o.k[i]) {
      const g = i - a, long = a >= 0 && (o.k[a] === 3 || o.k[i] === 3) ? gap * 3 : gap; if (a >= 0 && g > 1 && g <= long && !cuts.slice(a + 1, i + 1).some(Boolean)) {
        const A = o.b[a], B = o.b[i], f = foot(A), q = foot(B); for (let k = a + 1; k < i; k++) { const u = (k - a) / g, x = warp(cam, a, k, ...f), y = warp(cam, i, k, ...q), w = A[2] * (1 - u) + B[2] * u, h = A[3] * (1 - u) + B[3] * u, X = x[0] * (1 - u) + y[0] * u, Y = x[1] * (1 - u) + y[1] * u; o.b[k] = [X - w / 2, Y - h, w, h, .3]; o.k[k] = 2; }
      } a = i;
    }
  }
  return out;
}

const SC = new WeakMap(), FL = new WeakMap();
// cherche, avant et après chaque candidat, une suite de candidats à vitesse constante : signature d'un ballon qui file
function flight(P) {
  const { n, cam, cuts, fps, cand, hAt } = P, step = (i, c, d) => i + d >= 0 && i + d < n && !cuts.slice(Math.min(i, i + d) + 1, Math.max(i, i + d) + 1).some(Boolean) ? warp(cam, i, i + d, c[0], c[1]) : null, out = cand.map(l => l.map(() => 0));
  const ids = cand.map(l => l.map(() => 0)); let id = 0;
  // lettres des panneaux, filet, public : ils restent en place quand on compense la caméra
  const still = cand.map((l, i) => l.map(c => { if (c[3] !== 2) return false; let h = 0; for (const d of [-3, -2, -1, 1, 2, 3]) { const w = step(i, c, d); if (w && cand[i + d].some(e => Math.hypot(e[0] - w[0], e[1] - w[1]) < 3.5)) h++; } return h >= 2; }));
  for (let i = 0; i < n - 1; i++) { const h = hAt(i), vmax = 40 / 1.8 * h / fps, vmin = 9 / 1.8 * h / fps; cand[i].forEach((c, a) => { const w = !still[i][a] && step(i, c, 1); if (!w) return; cand[i + 1].forEach((d, b) => { if (still[i + 1][b]) return; const vx = d[0] - w[0], vy = d[1] - w[1], v = Math.hypot(vx, vy); if (v > vmax || v < vmin) return;
    // prolonge la droite, une absence tolérée
    const chain = [[i, a], [i + 1, b]]; let q = d, ux = vx, uy = vy, j = i + 1, miss = 0; const tol = Math.max(5, h * .13); while (j < n - 1 && miss < 2) { const z = warp(cam, j, j + 1, q[0], q[1]); if (cuts[j + 1]) break; const X = z[0] + ux, Y = z[1] + uy; let m = tol + v * .12, k = -1; cand[j + 1].forEach((e, t) => { if (still[j + 1][t]) return; const r = Math.hypot(e[0] - X, e[1] - Y); if (r < m) { m = r; k = t; } }); j++; if (k < 0) { miss++; q = [X, Y]; continue; } const e = cand[j][k]; ux = ux * .4 + (e[0] - z[0]) * .6; uy = uy * .4 + (e[1] - z[1]) * .6; q = e; miss = 0; chain.push([j, k]); }
    const L = chain.length, hits = chain.filter(([t, k]) => cand[t][k][3] !== 2).length; if (hits > 1 && L >= 4) { id++; for (const [t, k] of chain) if (L > out[t][k]) { out[t][k] = L; ids[t][k] = id; } } }); }); }
  out.still = still; out.ids = ids; return out;
}
// marques au sol : point de penalty, point central, ou toute tache claire qui reste au même endroit du terrain sans joueur à côté
function marks(P) {
  const { n, fps, cand } = P, G = cand.map((l, i) => P.Hs?.[i] ? l.map(c => c[3] === 2 ? null : ap(P.Hs[i], c[0], c[1])) : null), F = P.Hs ? P.dets.map((d, i) => P.Hs[i] ? d.map(b => ap(P.Hs[i], ...foot(b))) : []) : [], st = Math.max(1, Math.round(fps / 3)), out = cand.map(l => new Float32Array(l.length));
  for (let i = 0; i < n; i++) if (G[i]) G[i].forEach((q, a) => { if (!q || !Number.isFinite(q[0])) return; const c = cand[i][a]; const near = F[i].some(f => Math.hypot(f[0] - q[0], f[1] - q[1]) < 2.2);
    if (!near && P.spots?.some(z => Math.hypot(z[0] - q[0], z[1] - q[1]) < 1.3)) { out[i][a] = c[3] === 1 && c[2] > .6 ? .5 : 1.6; return; }
    let hit = 0, tot = 0; for (let k = -12; k <= 12; k++) { const j = i + k * st; if (!k || j < 0 || j >= n || !G[j]) continue; tot++; if (G[j].some(e => e && Math.hypot(e[0] - q[0], e[1] - q[1]) < .8)) hit++; } if (tot > 8 && hit / tot > .4) out[i][a] = c[3] === 1 && c[2] > .6 ? near ? 0 : .3 : near ? .6 : 1.6; // un vrai ballon posé (coup franc, corner) est reconnu par le détecteur
  });
  return out;
}
export function ballPath(P) { // [x,y,type,porteur] : 1 détecté, 2 estimé, 3 placé à la main
  const { n, cam, cuts, fps, hAt } = P, keys = P.ballKeys || {}, fl = FL.get(P.cand) || FL.set(P.cand, flight(P)).get(P.cand), S = Math.max(1, Math.round(fps / 3)), nodes = [], mk = marks(P);
  for (let i = 0; i < n; i++) {
    if (i in keys) { nodes.push(keys[i] ? [{ x: keys[i][0], y: keys[i][1], c: -8, t: 3 }] : []); continue; }
    nodes.push(P.cand[i].map((c, ci) => {
      if (!SC.has(c)) { // immobile pendant la seconde qui entoure : marque au sol, chaussure d'un joueur arrêté
        let hit = 0, tot = 0, h1 = 0, t1 = 0; if (c[3] !== 2) for (let k = -10; k <= 10; k++) for (const [st, near] of [[S, 0], [Math.max(1, Math.round(fps / 10)), 1]]) { const j = i + k * st; if (!k || j < 0 || j >= n || cuts.slice(Math.min(i, j) + 1, Math.max(i, j) + 1).some(Boolean)) continue; const q = warp(cam, i, j, c[0], c[1]); if (q[0] < 5 || q[1] < 5 || q[0] > (P.W || 1280) - 5) continue; const ok = P.cand[j].some(d => Math.hypot(d[0] - q[0], d[1] - q[1]) < 5); if (near) { t1++; h1 += ok; } else { tot++; hit += ok; } }
        const st = tot > 7 ? hit / tot : 0, s1 = t1 > 7 ? h1 / t1 : 0, by = P.dets[i].some(b => c[0] > b[0] - b[2] * .25 && c[0] < b[0] + b[2] * 1.25 && c[1] > b[1] && c[1] < b[1] + b[3] * 1.12); SC.set(c, (st > .45 ? (st - .3) * 2.2 : 0) + (c[3] === 0 && s1 > .65 ? (by ? .7 : .3) : 0));
      }
      const f = fl[i][ci], pen = SC.get(c); let sp = 0; if (P.Hs?.[i]) { const q = ap(P.Hs[i], c[0], c[1]); if (P.spots.some(z => Math.hypot(z[0] - q[0], z[1] - q[1]) < .8)) sp = .5; }
      const net = P.nets?.[i]?.some(z => P.inside(z.q, c[0], c[1])) && !fl.still[i][ci]; const ev = c[3] === 2 && net ? (f ? .5 : .28) : c[3] === 2 ? (f ? .3 + Math.min(.4, f * .05) : -9) : c[2] + (f ? Math.min(.4, f * .06) : 0); const shoe = (c[3] === 0 || c[3] === 1 && c[2] < .6) && !f && P.dets[i].some(b => c[0] > b[0] - b[2] * .12 && c[0] < b[0] + b[2] * 1.12 && c[1] > b[1] + b[3] * .5 && c[1] < b[1] + b[3] * 1.05); // dans les jambes d'un joueur, une tache claire peut être une chaussure : pas plus sûre qu'un ballon supposé
      const co = 1 - Math.min(1.1, ev) + sp + (c[3] === 1 && c[2] > .6 && P.pos ? pen * .2 : pen) + mk[i][ci]; const alone = P.pos && c[3] !== 2 && !shoe && !mk[i][ci] && pen < .2 && !sp && !P.dets[i].some(b => c[0] > b[0] - b[2] * .2 && c[0] < b[0] + b[2] * 1.2 && c[1] > b[1] - b[3] * .1 && c[1] < b[1] + b[3] * 1.1), free = alone ? c[3] === 1 && c[2] >= .4 ? .5 : c[2] >= .42 ? .3 : 0 : 0; /* ballon vu seul sur la pelouse */ return { x: c[0], y: c[1], c: shoe ? Math.max(.9, co) : co - free - (f >= 4 && c[3] !== 2 && c[2] >= .4 && !mk[i][ci] ? .8 : 0), t: 1, shoe, since: 0, f: f ? fl.ids[i][ci] : 0 };
    }).filter(a => a.c < 3));
  }
  const MISS = .95, G = Math.round(fps * 2.5), cum = [0]; for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + (cuts[i] ? 1 : 0);
  let bestEnd = null, be = Infinity; const forced = i => i in keys && keys[i], pm = [0]; for (let i = 0; i < n; i++) pm[i + 1] = pm[i] + (i in keys && !keys[i] ? 0 : MISS);
  // ballon caché par son porteur : il entre dans cet état quand on le voit à ses pieds, le suit, et en sort là où on le revoit
  const carr = [], U = P.pos ? P.players.filter(p => p.team < 2 && P.pos.get(p.id)).map(p => [p.id, P.pos.get(p.id).b]) : [], back = Math.round(fps * .8), hide = g => g < fps * 2 ? .86 : g < fps * 5 ? .86 + .3 * (g - fps * 2) / (fps * 3) : 1.3;
  const tired = (a, b, g) => a.shoe ? Math.max(0, hide((b.since || 0) + g) - .86) : 0; // des chaussures ne prouvent pas que le ballon est toujours là
  let gb = null; // meilleur nœud antérieur, pour repartir après une longue absence
  for (let i = 0; i < n; i++) {
    const h = hAt(i);
    for (const a of nodes[i]) {
      a.v = gb ? gb.v + pm[i] - pm[gb.i + 1] + 5 : pm[i]; a.p = gb ? gb : null; a.i = i;
      let X = [a.x, a.y];
      for (let j = i - 1; j >= Math.max(0, i - G); j--) {
        if (cum[j] !== cum[i]) break; X = warp(cam, j + 1, j, X[0], X[1]); const g = i - j;
        for (const b of nodes[j]) { const v = Math.hypot(b.x - X[0], (b.y - X[1]) * 1.2) / h * 1.8 * fps / g; if (v > 42 && !(a.t === 3 && b.t === 3)) continue; const c = b.v + pm[i] - pm[j + 1] + (v / 22) ** 2 * (a.f && b.f === a.f ? .2 : .9) * Math.min(g, 3) / (g > 1 ? 1.3 : 1) + (g > 1 ? .15 : 0) + tired(a, b, g); if (c < a.v) { a.v = c; a.p = b; } }
        if (i - j <= back) for (const b of carr[j]) { const v = Math.hypot(b.x - X[0], (b.y - X[1]) * 1.2) / b.h * 1.8, sp = Math.max(0, v - .9) * fps / g; if (sp > 34) continue; const c = b.v + pm[i] - pm[j + 1] + (sp / 22) ** 2 * .9 * Math.min(g, 3) / (g > 1 ? 1.3 : 1) + .1 + (g > 1 ? .15 : 0) + tired(a, b, g); if (c < a.v) { a.v = c; a.p = b; } }
        if (forced(j)) break;
      }
      a.v += a.c; if (a.shoe) a.since = a.p ? (a.p.since || 0) + i - a.p.i : 0;
    }
    const cr = []; if (i && !(i in keys)) for (let u = 0; u < U.length; u++) { const box = U[u][1][i]; if (!box) continue; const [fx, fy] = foot(box), H = box[3]; let bst = null, bv = Infinity, since = 0;
      const pr = carr[i - 1].find(c => c.u === u); if (pr && !cuts[i]) { bv = pr.v + hide(pr.since + 1); bst = pr; since = pr.since + 1; }
      for (let j = i - 1; j >= Math.max(0, i - 3); j--) { if (cum[j] !== cum[i]) break; for (const b of nodes[j]) { const q = warp(cam, j, i, b.x, b.y), dx = Math.max(0, Math.abs(q[0] - fx) - box[2] * .15), dy = q[1] > fy ? (q[1] - fy) * 2 : (fy - q[1]) * .9, d = Math.hypot(dx, dy) / H * 1.8; if (d > 1.1) continue; const c = b.v + pm[i - 1] - pm[j + 1] + hide((b.since || 0) + 1) + .4 + d * d * .5; if (c < bv) { bv = c; bst = b; since = (b.since || 0) + i - j; } } if (forced(j)) break; }
      if (bst) cr.push({ x: fx, y: fy - H * .05, h: H, v: bv, p: bst, i, t: 2, u, since }); } carr.push(cr);
    const m = nodes[i].reduce((x, y) => !x || y.v < x.v ? y : x, null); if (m && (!gb || forced(i) || m.v < gb.v + pm[i] - pm[gb.i + 1] + MISS)) gb = m;
    if (forced(i)) gb = nodes[i][0];
  }
  for (let i = n - 1; i >= 0; i--) { for (const a of nodes[i]) { const v = a.v + pm[n] - pm[i + 1]; if (v < be) { be = v; bestEnd = a; } } if (i === n - 1) for (const a of carr[i]) if (a.v < be) { be = a.v; bestEnd = a; } if (forced(i)) { break; } }
  const path = Array(n).fill(null); let seq = []; for (let a = bestEnd; a; a = a.p) seq.unshift(a);
  // porteur supposé, jamais confirmé ensuite : on ne le garde qu'un instant
  for (let k = 0; k < seq.length; k++) if (seq[k].u !== undefined) { let e = k; while (e + 1 < seq.length && seq[e + 1].u === seq[k].u) e++; const nx = seq[e + 1]; if (e - k > fps && (!nx || nx.i - seq[e].i > back)) for (let q = k + Math.round(fps); q <= e; q++) seq[q].no = 1; k = e; } seq = seq.filter(a => !a.no);
  // un détecté isolé, sans voisin proche dans le temps, n'est pas fiable
  const keep = seq.filter((a, k) => a.t === 3 || a.u !== undefined || (seq[k + 1] && seq[k + 1].i - a.i <= fps * .7) || (seq[k - 1] && a.i - seq[k - 1].i <= fps * .7));
  keep.forEach((a, k) => {
    path[a.i] = a.u === undefined ? [a.x, a.y, a.t] : [a.x, a.y, 2, U[a.u][0]]; const b = keep[k + 1]; if (!b) return; const g = b.i - a.i, lim = a.t === 3 && b.t === 3 ? fps * 4 : fps * 1.7; if (g < 2 || g > lim || cum[a.i] !== cum[b.i]) return; for (let q = a.i + 1; q < b.i; q++) if (q in keys) return;
    for (let q = a.i + 1; q < b.i; q++) { const u = (q - a.i) / g, x = warp(cam, a.i, q, a.x, a.y), y = warp(cam, b.i, q, b.x, b.y); path[q] = [x[0] * (1 - u) + y[0] * u, x[1] * (1 - u) + y[1] * u, 2]; }
  });
  return path;
}

// ---------- Terrain ----------
// dimensions des tracés, en mètres : R rond central, aw demi-largeur et ad profondeur de la surface, pen point de penalty, gh demi-largeur et gz hauteur du but
export const DIMS = { 11: { R: 9.15, aw: 20.16, ad: 16.5, pen: 11, gh: 3.66, gz: 2.44 }, 8: { R: 0, aw: 13, ad: 13, pen: 9, gh: 3, gz: 2.1 } };
export function pitchModel(L, l, fmt = 11) {
  const d8 = +fmt === 8, d = DIMS[d8 ? 8 : 11], c = l / 2, { aw: a, ad: A, pen, gh: g, R } = d, s = 9.16, T = d8 ? 0 : Math.acos(5.5 / 9.15), cy = 9.15 * Math.sin(T);
  const seg = [[0, 0, L, 0], [L, 0, L, l], [L, l, 0, l], [0, l, 0, 0], [L / 2, 0, L / 2, l]]; for (const [x, k] of [[0, 1], [L, -1]]) { seg.push([x, c - a, x + A * k, c - a], [x + A * k, c - a, x + A * k, c + a], [x + A * k, c + a, x, c + a]); if (!d8) seg.push([x, c - s, x + 5.5 * k, c - s], [x + 5.5 * k, c - s, x + 5.5 * k, c + s], [x + 5.5 * k, c + s, x, c + s]); }
  const arc = d8 ? [] : [[L / 2, c, 0, 2 * Math.PI], [11, c, -T, T], [L - 11, c, Math.PI - T, Math.PI + T]];
  const lm = []; const add = (id, n, x, y) => lm.push({ id, n, x, y });
  for (const [k, x, q, N] of [['g', 0, 1, 'gauche'], ['d', L, -1, 'droite']]) {
    add(k + 'c1', `Corner haut ${N}`, x, 0); add(k + 'c2', `Corner bas ${N}`, x, l);
    add(k + 's1', `Surface ${N}, ligne de but, haut`, x, c - a); add(k + 's2', `Surface ${N}, angle haut`, x + A * q, c - a); add(k + 's3', `Surface ${N}, angle bas`, x + A * q, c + a); add(k + 's4', `Surface ${N}, ligne de but, bas`, x, c + a);
    if (!d8) { add(k + 'b1', `But ${N}, 5,50 m, ligne de but, haut`, x, c - s); add(k + 'b2', `But ${N}, 5,50 m, angle haut`, x + 5.5 * q, c - s); add(k + 'b3', `But ${N}, 5,50 m, angle bas`, x + 5.5 * q, c + s); add(k + 'b4', `But ${N}, 5,50 m, ligne de but, bas`, x, c + s); }
    add(k + 'p', `Point de penalty ${N}`, x + pen * q, c); if (!d8) { add(k + 'a1', `Arc de cercle ${N}, haut`, x + A * q, c - cy); add(k + 'a2', `Arc de cercle ${N}, bas`, x + A * q, c + cy); }
    add(k + 't1', `Poteau ${N}, haut`, x, c - g); add(k + 't2', `Poteau ${N}, bas`, x, c + g);
  }
  add('m1', 'Ligne médiane, touche haute', L / 2, 0); add('m2', 'Ligne médiane, touche basse', L / 2, l); add('mc', 'Point central', L / 2, c); if (!d8) { add('r1', 'Rond central, haut', L / 2, c - R); add('r2', 'Rond central, bas', L / 2, c + R); add('r3', 'Rond central, gauche', L / 2 - R, c); add('r4', 'Rond central, droite', L / 2 + R, c); }
  return { L, l, seg, arc, lm, d, fmt: d8 ? 8 : 11, kx: L / 105, ky: l / 68 };
}
function nearest(M, x, y) { // point du modèle le plus proche et normale
  let b = 1e9, o = null;
  for (const [a, c, e, f] of M.seg) { const dx = e - a, dy = f - c, q = dx * dx + dy * dy, t = Math.max(0, Math.min(1, ((x - a) * dx + (y - c) * dy) / q)), X = a + t * dx, Y = c + t * dy, d = Math.hypot(x - X, y - Y); if (d < b) { b = d; const n = Math.sqrt(q); o = [X, Y, -dy / n, dx / n]; } }
  for (const [a, c, s, e] of M.arc) { const dx = x - a, dy = y - c, r = Math.hypot(dx, dy) || 1e-6, d = Math.abs(r - 9.15); if (d < b) { let t = Math.atan2(dy, dx); if (e - s < 6 && ((t - s) % 6.2832 + 6.2832) % 6.2832 > e - s) continue; b = d; o = [a + dx / r * 9.15, c + dy / r * 9.15, dx / r, dy / r]; } }
  return [b, o];
}
// recale H (image -> terrain) sur les lignes visibles, en restant proche de l'estimation de départ
export function snap(H, pts, M, W, Hh, strong, anchors) {
  if (!pts || pts.length < 40) return { H, n: 0, e: NaN }; const H0 = H; let nIn = 0, err = 0;
  for (const gate of strong ? [2.2, 1.4, .9, .6, .6] : [1.1, .7, .5]) {
    const A = Array.from({ length: 8 }, () => Array(8).fill(0)), b = Array(8).fill(0), N = [1 / 640, 0, -1, 0, 1 / 640, -.56, 0, 0, 1], Ni = inv(N), Hn = mul(H, Ni);
    const row = (x, y, nx, ny, r, w) => { // résidu n·(H p) - ..., dérivées par rapport à h0..h7 (h8 = fixe)
      const z = Hn[6] * x + Hn[7] * y + Hn[8], X = (Hn[0] * x + Hn[1] * y + Hn[2]) / z, Y = (Hn[3] * x + Hn[4] * y + Hn[5]) / z, k = (nx * X + ny * Y), J = [nx * x / z, nx * y / z, nx / z, ny * x / z, ny * y / z, ny / z, -k * x / z, -k * y / z];
      for (let i = 0; i < 8; i++) { for (let j = 0; j < 8; j++) A[i][j] += w * J[i] * J[j]; b[i] -= w * J[i] * r; }
    };
    nIn = 0; err = 0;
    for (let k = 0; k < pts.length; k += 2) {
      const [X, Y] = ap(H, pts[k], pts[k + 1]); if (X < -3 || Y < -3 || X > M.L + 3 || Y > M.l + 3) continue; const [d, o] = nearest(M, X, Y); if (d > gate || !o) continue;
      const q = ap(H, pts[k] + 1, pts[k + 1]), q2 = ap(H, pts[k], pts[k + 1] + 1), m = Math.max(.02, Math.hypot(q[0] - X, q[1] - Y), Math.hypot(q2[0] - X, q2[1] - Y)), p = ap(N, pts[k], pts[k + 1]), r = o[2] * (X - o[0]) + o[3] * (Y - o[1]), t = (1 - (d / gate) ** 2) ** 2;
      row(p[0], p[1], o[2], o[3], r, t / (.12 ** 2 + (1.5 * m) ** 2)); nIn++; err += d;
    }
    if (nIn < 14) return { H: H0, n: nIn, e: NaN };
    const sg = strong ? 1.6 : .35, wp = 1 / sg ** 2;
    if (anchors && anchors.length) for (const a of anchors) { const [X, Y] = ap(H, a[0], a[1]), p = ap(N, a[0], a[1]); row(p[0], p[1], 1, 0, X - a[2], 2); row(p[0], p[1], 0, 1, Y - a[3], 2); }
    for (let u = 0; u < 5; u++) for (let v = 0; v < 4; v++) { const x = W * u / 4, y = Hh * (.25 + v * .25), z0 = H0[6] * x + H0[7] * y + H0[8]; if (z0 * H0[8] <= 0) continue; const [X0, Y0] = ap(H0, x, y); if (X0 < -25 || Y0 < -25 || X0 > M.L + 25 || Y0 > M.l + 25) continue; const [X, Y] = ap(H, x, y), p = ap(N, x, y); row(p[0], p[1], 1, 0, X - X0, wp); row(p[0], p[1], 0, 1, Y - Y0, wp); }
    for (let i = 0; i < 8; i++) A[i][i] += 1e-6; const d = solve(A, b); if (!d || d.some(v => !isFinite(v))) return { H: H0, n: 0, e: NaN };
    const G = Hn.map((v, i) => i < 8 ? v + d[i] : v); H = mul(G, N); H = H.map(v => v / H[8]);
  }
  return { H, n: nIn, e: err / nIn };
}
export function calibrate(P, M, W, Hh) { // une homographie image -> terrain par image analysée
  if (P.type === 'pano') return Array(P.n).fill(P.panoH?.() || null);
  const { n, cam, cuts, lines } = P, out = Array(n).fill(null), q = Array(n).fill(0), keys = (P.calib || []).map(k => { const p = k.pts.map(a => { const m = M.lm.find(z => z.id === a[0]); return [a[1], a[2], m.x, m.y]; }); let H = p.length >= 4 ? fitH(p) : null; if (k.H) return { i: k.i, H: k.H }; if (H && P.snap !== false) H = snap(H, lines[k.i], M, W, Hh, true, p).H; return { i: k.i, H }; }).filter(k => k.H).sort((a, b) => a.i - b.i);
  const go = (k, dir) => { let H = k.H; const r = { [k.i]: H }; for (let i = k.i + dir; i >= 0 && i < n; i += dir) { if (cuts[dir > 0 ? i : i + 1]) break; H = dir > 0 ? mul(H, cinv(cam, i)) : mul(H, cam[i + 1]); H = H.map(v => v / H[8]); if (P.snap !== false) H = snap(H, lines[i], M, W, Hh, false).H; r[i] = H; if (keys.some(o => o.i === i)) break; } return r; };
  for (const k of keys) for (const d of [-1, 1]) for (const [i, H] of Object.entries(go(k, d))) { const dist = Math.abs(i - k.i); if (!out[i] || dist < q[i]) { out[i] = H; q[i] = dist; } }
  for (const k of keys) out[k.i] = k.H; if (keys.length && P.complete) P.complete(P, out, M, W, Hh, (i, H, o) => { for (const d of [-1, 1]) for (const [j, h] of Object.entries(go({ i, H }, d))) o[j] = h; }); return out;
}

// ---------- Possession ----------
// Qui a le ballon ? On cherche l'enchaînement le plus vraisemblable sur toute la séquence (programmation dynamique).
// À chaque instant le ballon est soit au pied d'un joueur, soit en route. En route, il file droit : un joueur frôlé n'explique rien,
// alors qu'un changement net de trajectoire, ou un ballon qui reste au pied, demande un joueur. Une passe à un partenaire est
// plus fréquente qu'une perte de balle : il faut donc une preuve plus forte pour donner le ballon à l'adversaire.
export const COST = { mate: 1, opp: 2.9, self: .25, free: 1.2, kink: 4.2, near: 3.8, far: 6 };
export function owners(P, pos, path) {
  const { n, fps, cam, cuts } = P, dt = 1 / fps, U = (P.radius || 1.2) / 1.2, K = COST, team = new Map(P.players.map(p => [p.id, p.team])), ids = P.players.filter(p => p.team < 2).map(p => p.id), N = ids.length, own = Array(n).fill(null), D = Array.from({ length: n }, () => new Float32Array(N).fill(99));
  if (!N) return { own, D, ids };
  const edits = P.edits || [], force = new Map(), ban = Array.from({ length: n }, () => null), veto = (i, id) => (ban[i] ||= new Set()).add(id);
  for (const e of edits) {
    if (e.op === 'add') force.set(e.i, ids.indexOf(e.pid)); else if (e.op === 'del') { const w = Math.round(fps * .35); for (let i = Math.max(0, (e.s ?? e.i) - w); i <= Math.min(n - 1, (e.e ?? e.i) + w); i++) if (e.all) for (const id of ids) veto(i, id); else veto(i, e.pid); }
    else if (e.op === 'team') for (let i = Math.max(0, e.s); i <= Math.min(n - 1, e.e); i++) for (const id of ids) if (team.get(id) !== e.team) veto(i, id);
  }
  const manual = new Set(force.keys()); for (const [i, id] of P.pins || []) if (!force.has(i) && !ban[i]?.has(id)) force.set(i, ids.indexOf(id));
  // distances ballon-pied en mètres, d'après la taille du joueur à l'image
  for (let i = 0; i < n; i++) { const b = path[i]; if (b) ids.forEach((id, k) => { const x = pos.get(id).b[i]; if (!x) return; const f = foot(x), dx = Math.max(0, Math.abs(b[0] - f[0]) - x[2] * .2), dy = b[1] > f[1] ? (b[1] - f[1]) * 2 : (f[1] - b[1]) * .5; D[i][k] = Math.hypot(dx, dy) / x[3] * 1.8 / U; if (b[3] !== undefined) D[i][k] = b[3] === id ? .1 : D[i][k] + 1; }); }
  // vitesse du ballon par rapport au sol, avant et après chaque instant ; cassure = changement brusque
  const w = Math.max(2, Math.round(fps * .25)), sure = i => path[i] && path[i][2] !== 2, vel = (a, b) => { while (a < b && !sure(a)) a++; while (b > a && !sure(b)) b--; if (b - a < Math.max(1, w * .5) || a < 0 || b >= n) return null; for (let i = a + 1; i <= b; i++) if (cuts[i]) return null; if (P.gnd) { const A = P.gnd(...path[a]), B = P.gnd(...path[b]), t = (b - a) * dt; if (Number.isFinite(A[0] + B[0])) return [(B[0] - A[0]) / t, (B[1] - A[1]) / t]; } const p = warp(cam, a, b, path[a][0], path[a][1]), h = P.hAt(b); return [(path[b][0] - p[0]) / h * 1.8 / ((b - a) * dt), (path[b][1] - p[1]) / h * 2.6 / ((b - a) * dt)]; };
  const kink = new Float32Array(n), speed = new Float32Array(n); const vb = i => { let b = i; while (b > 0 && i - b < w * 1.5 && !sure(b)) b--; for (let g = w; g <= w * 2; g++) { const v = vel(Math.max(0, b - g), b); if (v) return v; if (b - g <= 0) break; } return null; }, va = i => { let a = i; while (a < n - 1 && a - i < w * 1.5 && !sure(a)) a++; for (let g = w; g <= w * 2; g++) { const v = vel(a, Math.min(n - 1, a + g)); if (v) return v; if (a + g >= n - 1) break; } return null; }, after = Array(n).fill(null);
  for (let i = 0; i < n; i++) { const u = vb(i), v = va(i); after[i] = v; speed[i] = v ? Math.hypot(...v) : u ? Math.hypot(...u) : 0; if (u && v) kink[i] = Math.hypot(v[0] - u[0], v[1] - u[1]); }
  const pk = kink.map((v, i) => { for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) if (kink[j] > v || (kink[j] === v && j < i)) return 0; return Math.max(0, Math.min(1, (v - 3.5) / 3.5)); });
  // remise à zéro : ballon absent longtemps, sorti, plan coupé, arrêt de jeu
  const gone = new Uint8Array(n), out = new Uint8Array(n); { let a = 0; for (let i = 0; i <= n; i++) if (i === n || path[i]) { if (i - a > fps * 1.8) gone.fill(1, a, i); a = i + 1; } } for (let i = 0; i < n; i++) { if (cuts[i] || P.off?.[i]) gone[i] = 1; const H = P.Hs?.[i], b = path[i]; if (H && b && sure(i)) { const [x, y] = ap(H, b[0], b[1]), L = P.pitch[0], l = P.pitch[1]; out[i] = y > l + 1 || y < -4 || x < -1 && Math.abs(y - l / 2) > 6 || x > L + 1 && Math.abs(y - l / 2) > 6 ? 1 : 0; } } { let a = -1; for (let i = 0; i <= n; i++) if (i < n && out[i]) { if (a < 0) a = i; } else if (a >= 0) { if (i - a > fps * .8) gone.fill(1, a, i); a = -1; } } for (const [a, b] of [...(P.dead || []), ...(P.autoDead || [])]) gone.fill(1, a, b + 1);
  // ballon posé, personne au contact : jeu arrêté
  { let a = -1; for (let i = 0; i <= n; i++) { const q = i < n && sure(i) && speed[i] < 1 && Math.min(...D[i]) > 1.2; if (q) { if (a < 0) a = i; } else if (a >= 0) { if (i - a > fps * .9) gone.fill(1, a, i); a = -1; } } }
  const tm = ids.map(id => team.get(id)), S = 2 * N + 1, FREE = 2 * N; let V = new Float64Array(S).fill(1e9); V[FREE] = 0; for (let k = 0; k < N; k++) V[k] = .4; const from = [];
  for (let i = 0; i < n; i++) {
    const X = new Float64Array(S).fill(1e12), F = new Int16Array(S).fill(-1), put = (j, c, k) => { if (c < X[j]) { X[j] = c; F[j] = k; } };
    if (!i) { for (let k = 0; k < S; k++) put(k, V[k], -1); } else {
      // meilleur ballon en route par équipe, pour éviter un calcul joueur par joueur
      const best = [[1e12, -1], [1e12, -1]], bo = [[1e12, -1], [1e12, -1]]; for (let k = 0; k < N; k++) { if (V[N + k] < best[tm[k]][0]) best[tm[k]] = [V[N + k], N + k]; if (V[k] < bo[tm[k]][0]) bo[tm[k]] = [V[k], k]; }
      let any = V[FREE], ak = FREE; if (gone[i]) for (let k = 0; k < 2 * N; k++) if (V[k] < any) { any = V[k]; ak = k; } put(FREE, any, ak);
      for (let q = 0; q < N; q++) { put(q, V[q], q); put(q, V[N + q] + K.self, N + q); for (const t of [0, 1]) { const c = t === tm[q] ? K.mate : K.opp; put(q, best[t][0] + c, best[t][1]); put(q, bo[t][0] + c + .4, bo[t][1]); } put(q, V[FREE] + K.free, FREE); put(N + q, V[q], q); put(N + q, V[N + q], N + q); }
    }
    let near = 9; for (let k = 0; k < N; k++) if (D[i][k] < near) near = D[i][k]; const ok = sure(i), z = !path[i], fly = z ? .5 : (ok ? 1 : .3) * (near < .8 && speed[i] < 9 ? K.near * dt : 0) + pk[i] * K.kink;
    // celui qui frappe a le ballon devant lui dans le sens du départ : le ballon ne traverse pas le frappeur
    const av = pk[i] > .3 && after[i] && Math.hypot(...after[i]) > 7 ? after[i] : null, wrong = k => { if (!av || D[i][k] > 2.5) return 0; const x = pos.get(ids[k]).b[i], f = foot(x), ux = (path[i][0] - f[0]) / x[3] * 1.8, uy = (path[i][1] - f[1]) / x[3] * 2.6, r = Math.hypot(ux, uy); return r > .25 && (ux * av[0] + uy * av[1]) / (r * Math.hypot(...av)) < -.2 ? .8 : 0; };
    for (let k = 0; k < N; k++) { const dw = pk[i] > 0 ? Math.min(...[-2, -1, 0, 1, 2].map(q => D[i + q]?.[k] ?? 99)) : D[i][k], d = dw, e = z ? .8 : Math.min(K.far, (Math.max(0, d - .55) / .6) ** 2) * (ok ? 6 : 1.6); X[k] += gone[i] ? 50 : e * dt + (path[i] && d > 2.4 ? (ok ? 20 : 4) : 0) + (path[i] ? wrong(k) : 0); if (ban[i]?.has(ids[k])) X[k] += 1e6; X[N + k] += gone[i] ? 50 : z ? .5 * dt : fly; }
    if (force.has(i)) for (let k = 0; k < S; k++) if (k !== force.get(i)) X[k] += 1e7; X[FREE] += gone[i] ? 0 : .6 * dt + fly; from.push(F); V = X;
  }
  let k = 0; for (let j = 0; j < S; j++) if (V[j] < V[k]) k = j; for (let i = n - 1; i >= 0; i--) { own[i] = k < N ? k : null; k = from[i][k]; if (k < 0) break; } return { own, D, ids, force, manual, kink, pk, speed, gone };
}
export function touches(P, pos, path) {
  const { n, fps } = P, team = new Map(P.players.map(p => [p.id, p.team])); if (P.useAuto === false) return (P.edits || []).filter(e => e.op === 'add' && team.get(e.pid) < 2).map(e => ({ pid: e.pid, s: e.i, e: e.i, m: e.i, auto: false, team: team.get(e.pid) })).sort((a, b) => a.s - b.s);
  // une correction reste locale : les autres touches de l'analyse automatique sont maintenues
  const ed = P.edits || []; P.pins = []; if (ed.length && !P._base) { const w = Math.round(fps * .4), B = touches({ ...P, edits: [], autoTouch: [], _base: true }, pos, path); P.pins = B.filter(t => !ed.some(e => e.op === 'team' ? t.m >= e.s && t.m <= e.e : e.op === 'del' ? t.e >= (e.s ?? e.i) - w && t.s <= (e.e ?? e.i) + w : Math.abs(t.m - e.i) <= w)).map(t => [t.m, t.pid]); }
  const { own, D, ids, manual: force } = owners(P, pos, path), T = []; let c = null;
  for (let i = 0; i <= n; i++) { const k = i < n ? own[i] : null; if (c && c.k !== k) { T.push(c); c = null; } if (k !== null && k !== undefined && i < n) { if (!c) c = { k, s: i, e: i }; c.e = i; } }
  const out = []; for (const t of T) { const d = i => D[i][t.k], man = [...force].some(i => i >= t.s && i <= t.e); if (!man) { while (t.s < t.e && d(t.s) > 1.3) t.s++; while (t.e > t.s && d(t.e) > 1.3) t.e--; } let m = t.s; for (let i = t.s; i <= t.e; i++) if (d(i) < d(m)) m = i; const l = out[out.length - 1]; if (l && l.pid === ids[t.k] && t.s - l.e <= fps * 2.5) { l.e = t.e; if (d(m) < d(l.m)) l.m = m; if (man) l.auto = false; } else out.push({ pid: ids[t.k], s: t.s, e: t.e, m, d: d(m), auto: !man }); }
  for (const a of P.autoTouch || []) if (!out.some(t => a.i >= t.s - 1 && a.i <= t.e + 1 && t.pid === a.pid)) out.push({ pid: a.pid, s: a.i, e: a.i, m: a.i, d: 0, auto: true });
  return out.map(t => ({ ...t, team: team.get(t.pid) })).filter(t => t.team < 2).sort((a, b) => a.s - b.s || a.e - b.e);
}
export function possession(P, T, path) {
  const { n, fps } = P, o = new Int8Array(n).fill(-1); const fill = (a, b, t) => { for (let i = Math.max(0, a); i < Math.min(n, b); i++) o[i] = t; };
  T.forEach((t, k) => { const x = T[k + 1]; if (!k) fill(t.s - fps * 2, t.s, t.team); fill(t.s, t.e + 1, t.team); const end = x ? x.s : n; let miss = 0, e = t.e + 1; for (; e < end; e++) { miss = path[e] ? 0 : miss + 1; if (miss > fps * 4 || P.cuts[e]) break; } fill(t.e + 1, e, t.team); });
  for (const [a, b] of [...(P.dead || []), ...(P.autoDead || [])]) fill(a, b + 1, -1); return o;
}
export function analyse(P, M, W, Hh) {
  const pos = positions(P), path = ballPath(P), Hs = calibrate(P, M, W, Hh); return { pos, path, Hs, ...summary(P, pos, path, Hs, M) };
}
export function summary(P, pos, path, Hs, M) {
  const { n, fps } = P, T = touches(P, pos, path), own = possession(P, T, path), dead = i => [...(P.dead || []), ...(P.autoDead || [])].some(([a, b]) => i >= a && i <= b), tw = P.teams, dt = 1 / fps;
  const toPitch = (i, x, y) => { const H = Hs[i]; if (!H) return null; const [X, Y] = ap(H, x, y); return X > -4 && Y > -4 && X < M.L + 4 && Y < M.l + 4 ? [X, Y] : null; };
  const field = new Map();
  for (const [id, p] of pos) {
    const raw = p.b.map((b, i) => b ? toPitch(i, ...foot(b)) : null), k = Math.max(1, Math.round(fps * .3)), sm = raw.map((r, i) => { if (!r) return null; let x = 0, y = 0, w = 0; for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++) if (raw[j]) { const g = 1 - Math.abs(i - j) / (k + 1); x += raw[j][0] * g; y += raw[j][1] * g; w += g; } return [x / w, y / w]; }); field.set(id, sm);
  }
  for (const t of T) { const b = path[t.m] || path[t.s], f = field.get(t.pid)?.[t.m]; t.at = f || (b ? toPitch(t.m, b[0], b[1]) : null); if (t.at) t.at = [Math.max(0, Math.min(M.L, t.at[0])), Math.max(0, Math.min(M.l, t.at[1]))]; }
  const live = T.filter(t => !dead(t.m)), changes = [], passes = [], seqs = [];
  live.forEach((t, k) => { const p = live[k - 1]; if (!p) return; let brk = false; for (let i = p.e + 1; i < t.s; i++) if (own[i] === -1) brk = true; if (brk) return; if (p.team !== t.team) changes.push({ i: t.s, r: p.e, a: p.at, from: p.pid, to: t.pid, team: t.team, at: t.at }); else if (p.pid !== t.pid) passes.push({ from: p.pid, to: t.pid, i: p.e, j: t.s, a: p.at, b: t.at, team: t.team }); });
  let c = null; for (let i = 0; i <= n; i++) { const v = i < n ? own[i] : -9; if (c && c.team !== v) { c.e = i - 1; if (c.team >= 0) { c.T = live.filter(t => t.m >= c.s && t.m <= c.e); c.n = c.T.length; c.passes = passes.filter(p => p.team === c.team && p.j >= c.s && p.j <= c.e).length; if (c.n) seqs.push(c); } c = null; } if (!c && i < n) c = { team: v, s: i }; }
  const time = [0, 0]; for (const v of own) if (v >= 0) time[v] += dt;
  const rows = P.players.map(p => {
    const f = field.get(p.id) || [], b = pos.get(p.id)?.b || []; let dist = 0, vm = 0, x = 0, y = 0, m = 0; const w = Math.max(1, Math.round(fps * .5));
    for (let i = 1; i < n; i++) if (f[i] && f[i - 1]) { const d = Math.hypot(f[i][0] - f[i - 1][0], f[i][1] - f[i - 1][1]); if (d / dt < 11) dist += d; }
    for (let i = w; i < n; i++) if (f[i] && f[i - w]) { let ok = true; for (let j = i - w; j < i; j++) if (!f[j]) ok = false; const v = Math.hypot(f[i][0] - f[i - w][0], f[i][1] - f[i - w][1]) / (w * dt) * 3.6; if (ok && v < 38 && v > vm) vm = v; }
    for (const q of f) if (q) { x += q[0]; y += q[1]; m++; } const mine = live.filter(t => t.pid === p.id);
    return { p, touches: mine.length, ball: mine.reduce((s, t) => s + (t.e - t.s + 1) * dt, 0), pass: passes.filter(q => q.from === p.id).length, lost: changes.filter(q => q.from === p.id).length, won: changes.filter(q => q.to === p.id).length, seen: b.filter(Boolean).length * dt, dist: m ? dist : null, vmax: m ? vm : null, avg: m ? [x / m, y / m] : null };
  });
  return { T, own, live, changes, passes, seqs, time, rows, field, ballField: path.map((b, i) => b ? toPitch(i, b[0], b[1]) : null) };
}

// Gros plans, ralentis serrés, tribunes : plans sans vue d'ensemble du jeu. Rapides à écarter, ils fausseraient les statistiques.
// une image sur deux sans détection : positions complétées par interpolation, comme si elles avaient été détectées
export function fillSkipped(tr, dets, skip, cam, cuts) {
  for (const t of tr) for (let j = 1; j < t.b.length - 1; j++) { const i = t.s + j; if (t.b[j] || !skip[i] || !t.b[j - 1] || !t.b[j + 1] || cuts[i] || cuts[i + 1]) continue; const a = t.b[j - 1], b = t.b[j + 1], p = warp(cam, i - 1, i, ...foot(a)), q = warp(cam, i + 1, i, ...foot(b)), w = (a[2] + b[2]) / 2, h = (a[3] + b[3]) / 2, n = a.slice(); n[0] = (p[0] + q[0]) / 2 - w / 2; n[1] = (p[1] + q[1]) / 2 - h; n[2] = w; n[3] = h; n[4] = Math.min(a[4], b[4]); for (let k = 0; k < 5; k++) n[k] = Math.round(n[k] * 100) / 100; t.b[j] = n; dets[i].push(n); }
}
export function closeUps(dets, cuts, Hh, fps) {
  const n = dets.length, raw = dets.map(d => { const f = d.filter(b => b[4] > .4); return f.length < 5 || med(f.map(b => b[3])) > Hh * .34 ? 1 : 0; }), out = Array(n).fill(false); let a = 0;
  const w = Math.round(fps * .5); for (let i = 0; i < n; i++) { let s = 0, m = 0; for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) if (!cuts.slice(Math.min(i, j) + 1, Math.max(i, j) + 1).some(Boolean)) { s += raw[j]; m++; } out[i] = s / m > .5; }
  return out;
}
