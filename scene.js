// Terrain virtuel en 3D, dessiné sur un canvas 2D : joueurs, ballon, caméra réelle et son champ.
import { lookAt, p3, pose } from './camera.js';
import { ap } from './core.js';
const lum = h => { const n = parseInt(h.slice(1), 16); return .3 * (n >> 16) + .59 * (n >> 8 & 255) + .11 * (n & 255); };
export const ANGLES = [['libre', 'Vue libre'], ['tribune', 'Tribune'], ['dessus', 'Vue de dessus'], ['butg', 'Derrière le but gauche'], ['butd', 'Derrière le but droit'], ['reelle', 'Caméra réelle']];
export function eye(V, M, w, h, tgt, ps, Hh) { // matrice 3x4 de la vue
  const cx = w / 2, cy = h / 2, f0 = Math.min(w * .9, h * 1.55), T = tgt && V.follow !== 'fixe' ? tgt : [V.tx, V.ty], z = V.zoom;
  if (V.mode === 'reelle' && ps?.P) { const s = Math.min(w / 1280, h / Hh), P = ps.P.slice(); for (let i = 0; i < 4; i++) { P[i] = P[i] * s + (cx - 640 * s) * P[8 + i]; P[4 + i] = P[4 + i] * s + (cy - Hh / 2 * s) * P[8 + i]; } return P; }
  const fo = V.follow !== 'fixe' && tgt, fix = (C, Q, wide) => { const d = Math.hypot(C[0] - Q[0], C[1] - Q[1], C[2]); return lookAt(C, [Q[0], Q[1], 0], (fo ? w * d / 52 : wide) * z, cx, cy); };
  if (V.mode === 'tribune' || V.mode === 'reelle') { const e = M.kx; const z0 = e * (46 + 40 * Math.max(0, Math.min(1, 1.6 - w / h))), D = 88 * e, d = Math.hypot(D, z0); return fix([M.L / 2, M.l + D, z0], fo ? [T[0], M.l / 2 + (T[1] - M.l / 2) * .6] : [M.L / 2, M.l / 2 + 16 * e], Math.min(w * .93 * d / M.L, h * d / (z0 * 1.5))); }
  if (V.mode === 'butg') return fix([-24 * M.kx, M.l / 2, 16 * M.kx], fo ? T : [38 * M.kx, M.l / 2], Math.min(w * .8, h * 1.3)); if (V.mode === 'butd') return fix([M.L + 24 * M.kx, M.l / 2, 16 * M.kx], fo ? T : [M.L - 38 * M.kx, M.l / 2], Math.min(w * .8, h * 1.3));
  if (V.mode === 'dessus') { const s = Math.min(w / (M.L + 10), h / (M.l + 10)) * z * (fo ? 1.8 : 1), Q = fo ? T : [M.L / 2, M.l / 2]; return lookAt([Q[0], Q[1] + 5, 300], [Q[0], Q[1], 0], s * 300, cx, cy); }
  const d = (fo ? 55 : 105) * M.kx / z, e = V.el; return lookAt([T[0] + d * Math.cos(e) * Math.sin(V.az), T[1] + d * Math.cos(e) * Math.cos(V.az), d * Math.sin(e)], [T[0], T[1], 0], f0, cx, cy);
}
export function footprint(H, W, Hh) { // partie du terrain vue par la caméra réelle
  const z = (x, y) => H[6] * x + H[7] * y + H[8], sg = Math.sign(z(W / 2, Hh)) || 1, lim = Math.abs(z(W / 2, Hh)) * .06; let p = [[0, 0], [W, 0], [W, Hh], [0, Hh]], o = []; p.forEach((a, k) => { const b = p[(k + 1) % 4], u = z(...a) * sg - lim, v = z(...b) * sg - lim; if (u >= 0) o.push(a); if (u * v < 0) { const t = u / (u - v); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } }); return o.map(a => ap(H, ...a));
}
export function draw(g, w, h, V, S) { // S : M, players [{x,y,color,label,sel,off}], ball, trail, H, ps, W, Hh, base
  const { M } = S, P = eye(V, M, w, h, S.target, S.ps, S.Hh), near = .8, px = S.px || 1;
  const cam = (x, y, z = 0) => p3(P, x, y, z), depth = (x, y, z = 0) => P[8] * x + P[9] * y + P[10] * z + P[11];
  const path = (q, close) => { const o = []; for (let i = 0; i < q.length - (close ? 0 : 1); i++) { const a = q[i], b = q[(i + 1) % q.length], u = depth(...a) - near, v = depth(...b) - near; if (u >= 0) o.push([1, a]); if (u * v < 0) { const t = u / (u - v), A = [0, 1, 2].map(k => (a[k] || 0) + ((b[k] || 0) - (a[k] || 0)) * t); o.push([u < 0 && !close ? 0 : 1, A]); } } if (!close && q.length && depth(...q[q.length - 1]) >= near) o.push([1, q[q.length - 1]]); g.beginPath(); o.forEach(([k, a], i) => { const s = cam(...a); i && k ? g.lineTo(s[0], s[1]) : g.moveTo(s[0], s[1]); }); if (close) g.closePath(); return o.length; };
  const poly = (q, c) => { if (path(q, true) > 2) { g.fillStyle = c; g.fill(); } }, line = (q, c, t) => { path(q); g.strokeStyle = c; g.lineWidth = t; g.stroke(); };
  g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.fillStyle = '#151814'; g.fillRect(0, 0, w, h); g.lineJoin = g.lineCap = 'round';
  const lit = S.H && !S.H.fn && V.mode !== 'reelle' ? footprint(S.H, S.W, S.Hh) : null, turf = (a, b, c) => { poly([[-6, -6], [M.L + 6, -6], [M.L + 6, M.l + 6], [-6, M.l + 6]], c); for (let k = 0; k < 20; k++) poly([[k * M.L / 20, 0], [(k + 1) * M.L / 20, 0], [(k + 1) * M.L / 20, M.l], [k * M.L / 20, M.l]], k % 2 ? a : b); };
  if (lit && lit.length > 2) { turf('#25502d', '#22492a', '#1e4025'); g.save(); path(lit.map(q => [q[0], q[1], 0]), true); g.clip(); turf('#3f8049', '#3a7743', '#346c3d'); g.restore(); } else turf('#3a7743', '#356e3e', '#2f6238');
  const lw = Math.max(1, Math.min(2.4, w / 420)) * px; for (const [a, b, c, d] of M.seg) line([...Array(13)].map((_, k) => [a + (c - a) * k / 12, b + (d - b) * k / 12, 0]), '#ffffffd0', lw); for (const [x, y, a, b] of M.arc) line([...Array(41)].map((_, k) => [x + M.d.R * Math.cos(a + (b - a) * k / 40), y + M.d.R * Math.sin(a + (b - a) * k / 40), 0]), '#ffffffd0', lw);
  for (const [x, y] of [[M.d.pen, M.l / 2], [M.L - M.d.pen, M.l / 2], [M.L / 2, M.l / 2]]) { const s = cam(x, y); if (s[2] > near) { g.fillStyle = '#fff'; g.beginPath(); g.arc(s[0], s[1], lw * 1.3, 0, 7); g.fill(); } }
  for (const [x, d] of [[0, -1], [M.L, 1]]) { const a = M.l / 2 - M.d.gh, b = M.l / 2 + M.d.gh, n = '#ffffff4d'; for (let k = 0; k <= 8; k++) { const y = a + (b - a) * k / 8; line([[x, y, M.d.gz], [x + d * 1.2, y, 2.3], [x + d * 2, y, 0]], n, lw * .5); } for (const [u, z] of [[1.2, 2.3], [1.6, 1.2], [2, 0]]) line([[x + d * u, a, z], [x + d * u, b, z]], n, lw * .5); line([[x, a, 0], [x, a, M.d.gz], [x, b, M.d.gz], [x, b, 0]], '#fff', lw * 1.7); }
  if (lit && lit.length > 2) line([...lit, lit[0]].map(q => [q[0], q[1], 0]), '#ffd84a', lw);
  if (S.trail?.length > 1) line(S.trail.map(q => [q[0], q[1], .1]), '#ffd84a', lw * 1.8);
  const items = S.players.map(p => ({ p, d: depth(p.x, p.y) })); if (S.ball) items.push({ b: S.ball, d: depth(...S.ball) - .02 }); items.sort((a, b) => b.d - a.d);
  const K = V.mode === 'reelle' ? 1 : 1.35;
  for (const { p, b, d } of items) {
    if (d < near) continue;
    if (b) { const s = cam(b[0], b[1], .2), r = Math.max(3.4 * px, Math.abs(cam(b[0], b[1], .5)[1] - cam(b[0], b[1], 0)[1]) * .6); g.fillStyle = '#0008'; g.beginPath(); g.ellipse(s[0], s[1] + r * .7, r * 1.2, r * .4, 0, 0, 7); g.fill(); g.fillStyle = '#ffd84a'; g.strokeStyle = '#15180f'; g.lineWidth = 1.4 * px; g.beginPath(); g.arc(s[0], s[1], r, 0, 7); g.fill(); g.stroke(); continue; }
    const s = cam(p.x, p.y), t = cam(p.x, p.y, 1.8 * K), H = Math.max(1, s[1] - t[1]), flat = H < 13 * px, dark = lum(p.color) < 60;
    if (flat) { const r = Math.max(5.5 * px, Math.min(9 * px, w / 62)); g.fillStyle = p.color; g.strokeStyle = p.sel ? '#ffd84a' : dark ? '#ffffff90' : '#15180f'; g.lineWidth = (p.sel ? 2.6 : 1.3) * px; g.beginPath(); g.arc(s[0], s[1], r, 0, 7); g.fill(); g.stroke(); if (p.label) { g.fillStyle = lum(p.color) > 140 ? '#15180f' : '#fff'; g.font = `600 ${r * 1.15}px "Barlow Semi Condensed",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(p.num, s[0], s[1] + r * .06); } continue; }
    const R = H * .22; g.fillStyle = '#0006'; g.beginPath(); g.ellipse(s[0] + R * .3, s[1], R * 1.3, R * .5, 0, 0, 7); g.fill(); g.strokeStyle = p.sel ? '#ffd84a' : p.color; g.lineWidth = (p.sel ? 3 : 1.7) * px; g.beginPath(); g.ellipse(s[0], s[1], R * 1.35, R * .55, 0, 0, 7); g.stroke();
    const y = z => s[1] - H * z, sw = Math.sin(p.phase || 0) * H * .1 * Math.min(1, (p.v || 0) / 4), li = (x1, y1, x2, y2, c, t) => { g.strokeStyle = c; g.lineWidth = t; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }, X = s[0];
    li(X - H * .04, y(.45), X - H * .05 - sw, y(.03), '#c99b78', H * .075); li(X + H * .04, y(.45), X + H * .05 + sw, y(.03), '#c99b78', H * .075); li(X - H * .1, y(.74), X - H * .13 + sw * .6, y(.52), p.color, H * .06); li(X + H * .1, y(.74), X + H * .13 - sw * .6, y(.52), p.color, H * .06); li(X, y(.5), X, y(.4), dark ? '#50564c' : '#20241d', H * .19); li(X, y(.76), X, y(.55), p.color, H * .2); g.fillStyle = '#c99b78'; g.beginPath(); g.arc(X, y(.92), H * .08, 0, 7); g.fill();
    if (p.label) { const fs = Math.max(10 * px, Math.min(14 * px, H * .28)); g.font = `600 ${fs}px "Barlow Semi Condensed",sans-serif`; const tw = g.measureText(p.label).width + fs * .7, ty = y(1.02) - fs * 1.35; g.fillStyle = p.color; g.beginPath(); g.roundRect(X - tw / 2, ty, tw, fs * 1.25, fs * .25); g.fill(); if (dark) { g.strokeStyle = '#ffffff70'; g.lineWidth = px; g.stroke(); } g.fillStyle = lum(p.color) > 140 ? '#15180f' : '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(p.label, X, ty + fs * .66); }
  }
  if (S.ps && V.mode !== 'reelle') { // caméra réelle et faisceau
    const C = S.C || S.ps.C; if (lit && lit.length > 2) { const far = lit.map(q => [Math.max(-40, Math.min(M.L + 40, q[0])), Math.max(-40, Math.min(M.l + 40, q[1])), 0]); for (let k = 0; k < far.length; k++) poly([C, far[k], far[(k + 1) % far.length]], '#ffd84a0d'); for (const q of far) line([C, q], '#ffd84a80', lw * .8); }
    line([[C[0], C[1], 0], C], '#ffffff60', lw); if (depth(...C) > near) { let s = cam(...C); const cxx = Math.max(16 * px, Math.min(w - 16 * px, s[0])), cyy = Math.max(16 * px, Math.min(h - 16 * px, s[1])); g.fillStyle = '#ffd84a'; g.strokeStyle = '#15180f'; g.lineWidth = 1.5 * px; g.beginPath(); g.roundRect(cxx - 10 * px, cyy - 7 * px, 15 * px, 14 * px, 3 * px); g.fill(); g.stroke(); g.beginPath(); g.moveTo(cxx + 5 * px, cyy - 2 * px); g.lineTo(cxx + 12 * px, cyy - 6 * px); g.lineTo(cxx + 12 * px, cyy + 6 * px); g.lineTo(cxx + 5 * px, cyy + 2 * px); g.closePath(); g.fill(); g.stroke(); }
  }
  g.restore();
}
export { pose };
