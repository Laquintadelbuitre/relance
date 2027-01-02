// Actions déduites des touches, de la trajectoire du ballon et de sa position sur le terrain ; sprints.
export const TYPES = { but: 'But', frappe: 'Frappe', centre: 'Centre', corner: 'Corner', cf: 'Coup franc', touche: 'Touche', degagement: 'Dégagement', penalty: 'Penalty', six: 'Six mètres', engagement: 'Engagement', recup: 'Récupération', passe: 'Passe', ratee: 'Passe manquée' };
export function detect(P, R, M) {
  const { fps, n } = P, bf = R.ballField, L = M.L, l = M.l, c = l / 2, D = M.d, kx = M.fmt === 8 ? M.kx : 1, ky = M.fmt === 8 ? M.ky : 1, A = [], T = R.live, dead = i => P.dead.some(([a, b]) => i >= a && i <= b);
  const add = (type, i, t, o = {}) => A.push({ type, i, pid: t.pid, team: t.team, at: t.at, auto: true, ...o });
  for (const p of R.passes) A.push({ type: 'passe', i: p.i, pid: p.from, to: p.to, team: p.team, at: p.a, end: p.b, auto: true });
  for (const p of R.changes) A.push({ type: 'recup', i: p.i, pid: p.to, from: p.from, team: p.team, at: p.at, auto: true });
  if (R.cal) T.forEach((t, k) => {
    const nx = T[k + 1], pv = T[k - 1], dir = P.teams[t.team].dir ?? (t.team ? -1 : 1), gx = dir > 0 ? L : 0, b = i => bf[Math.max(0, Math.min(n - 1, i))];
    // départ du ballon : dernier instant proche du joueur
    let r = t.e; while (r > t.s && !b(r)) r--; const p0 = b(r) || t.at; if (!p0) return; const stop = nx ? nx.s : Math.min(n - 1, r + Math.round(fps * 3)), seg = []; for (let i = r; i <= stop; i++) if (b(i)) seg.push([...b(i), i]);
    // vitesse et direction juste après le départ
    let v = 0, ux = 0, uy = 0; for (let j = 1; j < seg.length && seg[j][2] - r <= Math.max(2, fps * .6); j++) { const q = seg[j], z = seg[Math.max(0, j - 2)], dt = (q[2] - z[2]) / fps, s = Math.hypot(q[0] - z[0], q[1] - z[1]) / dt; if (s > v && s < 48) { v = s; ux = (q[0] - z[0]) / (s * dt); uy = (q[1] - z[1]) / (s * dt); } }
    const end = seg[seg.length - 1] || [...p0, r], travel = Math.hypot(end[0] - p0[0], end[1] - p0[1]), outAt = q => q[0] < -.4 || q[0] > L + .4 || q[1] < -.4 || q[1] > l + .4;
    // arrêt du ballon avant la frappe, et sortie juste avant
    let still = 0; { const z = b(t.e) || p0; let moved = 0; for (let i = t.e; i >= 0 && i > t.e - fps * 12; i--) { const q = b(i); if (!q) { if (++moved > fps * .5) break; continue; } if (Math.hypot(q[0] - z[0], q[1] - z[1]) > .75) { if (t.e - i > fps * .35) break; continue; } moved = 0; still = (t.e - i) / fps; } }
    let out = !pv, held = (t.e - t.s + 1) / fps; for (let i = pv ? pv.e : Math.max(0, t.s - fps * 6); i < t.s; i++) { const q = b(i); if (q && outAt(q) || dead(i)) out = true; } if (pv && t.s - pv.e > fps * 3.5) out = true;
    const f = R.field.get(t.pid)?.[t.e] || p0, near = Math.min(Math.hypot(p0[0], p0[1]), Math.hypot(p0[0], l - p0[1]), Math.hypot(L - p0[0], p0[1]), Math.hypot(L - p0[0], l - p0[1])), ey = Math.min(f[1], l - f[1]), own = Math.abs(p0[0] - (L - gx)), left = Math.abs(p0[0] - gx), side = Math.abs(p0[1] - c), rel = { i: r, v: v * 3.6 };
    let rs = ''; if (near < 2.6 && left < 3 && (still > .5 || out)) rs = 'corner'; else if (Math.hypot(left - D.pen, p0[1] - c) < 1.4 && still > .8) rs = 'penalty'; else if (Math.hypot(p0[0] - L / 2, p0[1] - c) < 1.6 && still > .8) rs = 'engagement'; else if (own < (M.fmt === 8 ? 10 : 6.6) && side < (M.fmt === 8 ? 4.5 : 10) && still > 1) rs = 'six'; else if (ey < 1.3 && own > 2 && left > 2 && (ey < -.1 && held > .3 || out && (held > .4 || still > .4))) rs = 'touche'; else if (still > 1.8 && still - held > .7) rs = 'cf';
    if (rs) add(rs, r, t, rel);
    if (rs === 'touche') return;
    // franchissement de la ligne de but entre les poteaux
    // (un ballon en l'air se projette trop loin : on accepte aussi un ballon qui s'immobilise dans le filet ; on regarde un peu après la touche suivante : un gardien battu est souvent tout près du ballon)
    let goal = -1; const sg = seg.slice(); if (nx) for (let i = stop + 1; i <= Math.min(n - 1, stop + Math.round(fps * 1.2)); i++) if (b(i)) sg.push([...b(i), i]);
    for (let j = 1; j < sg.length && goal < 0; j++) for (const g of [0, L]) { const s = g ? 1 : -1, x = (sg[j][0] - g) * s, y = (sg[j - 1][0] - g) * s; if (x > .25 && y <= .25 && sg[j][2] <= stop + fps * .35) { const u = (0 - y) / (x - y || 1), Y = sg[j - 1][1] + (sg[j][1] - sg[j - 1][1]) * Math.max(0, u), z = sg[j + 1], net = sg.slice(j).filter(q => (q[0] - g) * s > .1 && (q[0] - g) * s < 3.4 && Math.abs(q[1] - c) < D.gh + .14 && q[2] - sg[j][2] <= fps).length; if (Math.abs(Y - c) < D.gh * 1.9 && net >= 3 || Math.abs(Y - c) < D.gh + .09 && Math.abs(sg[j][1] - c) < D.gh + .34 && (!z || (z[0] - g) * s > .1 && Math.abs(z[1] - c) < D.gh + .34)) { goal = j; seg.g = g; } } }
    // ballon qui reste dans le volume du but, vu en 3D : fiable même en l'air. On écarte le gardien qui le tient.
    if (goal < 0 && P.nets) { let k0 = -1, m = 0, z = null; const e0 = nx ? nx.e : n - 1, lim = Math.min(n - 1, r + Math.round(fps * 3)); for (let i = r + 1; i <= lim; i++) { const q = R.path[i], w = q && P.nets[i].find(o => P.inside(o.q, q[0], q[1])); if (w) { if (k0 < 0) { k0 = i; z = w; } m++; } }
      if (z && m / fps > .8 && k0 < (nx ? nx.s + fps * .3 : n)) { let held = 0; for (const u of T) if (u.team !== (z.g === gx ? t.team : 1 - t.team) && u.e > k0) held += Math.min(u.e, k0 + fps) - Math.max(u.s, k0) + 1; if (held < fps * .6) { let j = sg.findIndex(q => q[2] >= k0); if (j < 0) { sg.push([z.g, c, k0]); j = sg.length - 1; } goal = j; seg.g = z.g; } } }
    const yc = Math.abs(ux) > .12 && ux * dir > 0 ? p0[1] + uy / ux * (gx - p0[0]) : 1e9, d = Math.hypot(left, side), same = nx && nx.team === t.team && nx.s - r < fps * 2.2; // plus tard, ce n'est plus une passe
    const shot = d < 40 * (M.fmt === 8 ? .7 : 1) && v > 11 && Math.abs(yc - c) < D.gh + 2.4 + d * .05 && (!same || v > 24 && d < 25) && (travel > d * .45 || v > 17) && rs !== 'corner';
    if (goal >= 0) { if (seg.g === gx) { add('frappe', r, t, { ...rel, end: sg[goal].slice(0, 2) }); add('but', sg[goal][2], t, { goal: seg.g, assist: pv && pv.team === t.team && t.s - pv.e < fps * 6 ? pv.pid : null, v: v * 3.6 }); } else { let q = k - 1; while (q >= 0 && T[q].team === t.team) q--; if (q >= 0 && t.s - T[q].e < fps * 3) add('but', sg[goal][2], T[q], { goal: seg.g, csc: t.pid }); } return; }
    if (shot) { add('frappe', r, t, { ...rel, end: end.slice(0, 2) }); return; }
    if (!['corner', 'six', 'engagement'].includes(rs) && left < 34 * kx && side > 15 * ky && travel > 9 * kx && seg.some(q => Math.abs(q[0] - gx) < D.ad + .5 && Math.abs(q[1] - c) < 14 * ky && q[2] > r) || !rs && same && nx.s - r < fps * 3 && nx.at && left < 34 * kx && side > 15 * ky && travel > 9 * kx && Math.abs(nx.at[0] - gx) < D.ad + .5 && Math.abs(nx.at[1] - c) < 16 * ky) { add('centre', r, t, { ...rel, end: end.slice(0, 2) }); return; }
    if (rs !== 'six' && own < 40 * kx && v > 11 && (end[0] - p0[0]) * dir > travel * .4 && !same && (travel > 24 * kx || travel > 14 * kx && seg.some(outAt))) add('degagement', r, t, { ...rel, end: end.slice(0, 2) });
  });
  { let g = -1e9; for (const a of A.filter(q => q.type === 'but').sort((x, y) => x.i - y.i)) { if (a.i - g < fps * 5) A.splice(A.indexOf(a), 1); else g = a.i; } } // un seul but par arrêt de jeu
  // buteur : si la dernière touche vue est ancienne ou défensive, l'attaquant le plus proche du ballon juste avant qu'il entre
  for (const a of A.filter(q => q.type === 'but')) {
    const g = a.goal, att = P.teams.findIndex((t, k) => ((t.dir ?? (k ? -1 : 1)) > 0 ? L : 0) === g), last = T.filter(t => t.s < a.i), l0 = last[last.length - 1]; if (g === undefined || att < 0) continue;
    if (l0 && l0.team === att && a.i - l0.e < fps * .7) continue; let bd = 1.15, who = null, wi = 0;
    for (let i = Math.max(0, a.i - Math.round(fps * 1.1)); i <= a.i; i++) { const q = R.path[i]; if (!q) continue; for (const p of P.players) { if (p.team !== att) continue; const z = R.pos.get(p.id).b[i]; if (!z) continue; const dx = Math.max(0, z[0] - q[0], q[0] - z[0] - z[2]), dy = Math.max(0, z[1] - q[1], q[1] - z[1] - z[3]), d = Math.hypot(dx, dy) / z[3] + .12 * (a.i - i) / fps; if (d < bd) { bd = d; who = p.id; wi = i; } } }
    if (who === null || who === a.pid) continue; const prev = [...last].reverse().find(t => t.team === att && t.pid !== who && a.i - t.e < fps * 5), at = R.field.get(who)?.[wi] || null, sh = A.findIndex(q => q.type === 'frappe' && q.pid === a.pid && Math.abs(q.i - a.i) < fps * 3 && q.i < a.i); if (sh >= 0) A.splice(sh, 1);
    const c0 = prev; if (c0 && c0.at && Math.abs(c0.at[0] - g) < 34 * kx && Math.abs(c0.at[1] - c) > 15 * ky && !A.some(q => q.pid === c0.pid && Math.abs(q.i - c0.e) < 3 && ['centre', 'corner', 'cf'].includes(q.type))) A.push({ type: 'centre', i: c0.e, pid: c0.pid, team: c0.team, at: c0.at, auto: true });
    Object.assign(a, { pid: who, team: att, csc: undefined, assist: prev ? prev.pid : null, at, v: undefined }); A.push({ type: 'frappe', i: wi, pid: who, team: att, at, end: [g, c], auto: true });
  }
  // passe manquée : le ballon parti d'un joueur arrive, après un vrai trajet, chez l'adversaire
  for (const q of R.changes) { if (!q.a || !q.at || Math.hypot(q.a[0] - q.at[0], q.a[1] - q.at[1]) < 6) continue; if (A.some(z => z.pid === q.from && Math.abs(z.i - q.r) <= fps && ['frappe', 'but', 'degagement'].includes(z.type))) continue; if (A.some(z => z.type === 'frappe' && z.team === q.team && q.r - z.i >= 0 && q.r - z.i < fps * 2)) continue; A.push({ type: 'ratee', i: q.r, pid: q.from, team: R.T.find(t => t.pid === q.from)?.team, at: q.a, end: q.at, auto: true }); }
  let O = A; for (const e of P.acts || []) { if (e.op === 'del') O = O.filter(a => !(a.type === e.type && a.pid === e.pid && Math.abs(a.i - e.i) <= 2)); else { O = O.filter(a => !(a.type === e.type && a.pid === e.pid && Math.abs(a.i - e.i) <= 2)); const p = P.players.find(q => q.id === e.pid); if (p && p.team < 2) O.push({ type: e.type, i: e.i, pid: e.pid, team: p.team, to: e.to, assist: e.assist, at: R.field.get(e.pid)?.[e.i] || null, auto: false }); } }
  const ids = new Set(P.players.map(p => p.id)); return O.filter(a => ids.has(a.pid)).sort((a, b) => a.i - b.i || Object.keys(TYPES).indexOf(b.type) - Object.keys(TYPES).indexOf(a.type));
}
export function sprints(P, R) { // vitesse lissée sur 0,5 s ; sprint : au-dessus du seuil pendant au moins 0,6 s
  const { fps, n } = P, w = Math.max(1, Math.round(fps * .5)), h = w >> 1, lim = P.sprint || 25;
  for (const r of R.rows) {
    const f = R.field.get(r.p.id) || [], v = new Float32Array(n).fill(-1); for (let i = 0; i + w < n; i++) { let ok = true; for (let j = i; j <= i + w; j++) if (!f[j]) { ok = false; break; } if (ok) { const s = Math.hypot(f[i + w][0] - f[i][0], f[i + w][1] - f[i][1]) / w * fps * 3.6; v[i + h] = s < 38 ? s : -1; } }
    r.speed = v; r.sprints = []; let s = -1, gap = 0, last = -1; const close = () => { if (s >= 0 && (last - s + 1) / fps >= .6) { let d = 0, m = 0; for (let i = s; i <= last; i++) { if (v[i] > m) m = v[i]; d += Math.max(0, v[i]) / 3.6 / fps; } r.sprints.push({ s, e: last, d, v: m }); } s = -1; gap = 0; };
    for (let i = 0; i < n; i++) if (v[i] >= lim) { if (s < 0) s = i; last = i; gap = 0; } else if (s >= 0 && ++gap > fps * .3) close(); close(); r.nspr = r.sprints.length; r.dspr = r.sprints.reduce((a, q) => a + q.d, 0);
  }
}
