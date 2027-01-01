// Phases de jeu par équipe : avec ballon selon la zone, sans ballon selon la hauteur du bloc, transitions et coups de pied arrêtés.
export const PH = {
  construction: ['Construction', '#8ecae6'], progression: ['Progression', '#4ea3d8'], finition: ['Finition', '#ffd84a'], toff: ['Transition offensive', '#ff9f5a'], cpao: ['Coup de pied arrêté offensif', '#d9a6ff'],
  haut: ['Bloc haut', '#7fd6a4'], median: ['Bloc médian', '#4fae83'], bas: ['Bloc bas', '#34805f'], tdef: ['Transition défensive', '#e8735a'], cpad: ['Coup de pied arrêté défensif', '#a77bd0'],
  avec: ['Avec ballon', '#8ecae6'], sans: ['Sans ballon', '#4fae83'],
};
export const SHOWN = ['construction', 'progression', 'finition', 'toff', 'cpao', 'haut', 'median', 'bas', 'tdef', 'cpad'];
const mid = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
export function autoPhases(P, R, M) {
  const { n, fps } = P, L = M.L, lab = [Array(n).fill(''), Array(n).fill('')], TR = Math.round(fps * (P.transition || 5)), w = Math.round(fps * .6);
  const dir = t => P.teams[t].dir ?? (t ? -1 : 1), height = (t, x) => dir(t) > 0 ? x : L - x; // distance à son propre but
  // position du ballon : celle du porteur quand il y en a un, plus sûre qu'un ballon en l'air
  const bx = Array(n).fill(null); if (R.cal) { for (const t of R.T) for (let i = t.s; i <= t.e; i++) { const f = R.field.get(t.pid)?.[i]; if (f) bx[i] = f[0]; } for (let k = 1; k < R.T.length; k++) { const a = R.T[k - 1].e, b = R.T[k].s; if (bx[a] !== null && bx[b] !== null && b - a < fps * 5) for (let i = a + 1; i < b; i++) bx[i] = bx[a] + (bx[b] - bx[a]) * (i - a) / (b - a); } for (let i = 0; i < n; i++) if (bx[i] === null && R.ballField[i]) bx[i] = Math.max(0, Math.min(L, R.ballField[i][0])); let last = null; for (let i = 0; i < n; i++) if (bx[i] !== null) last = bx[i]; else if (R.own[i] >= 0) bx[i] = last; }
  const block = (t, i) => { const v = []; for (const r of R.rows) if (r.p.team === t && r.p.name !== 'Gardien') for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j += Math.max(1, w >> 1)) { const f = R.field.get(r.p.id)?.[j]; if (f) v.push(height(t, f[0])); } return v.length >= (M.fmt === 8 ? 5 : 8) ? mid(v) : null; };
  const change = R.changes.map(c => [c.i, c.team]), cpa = R.A.filter(a => ['corner', 'cf', 'penalty'].includes(a.type)); let mem = [null, null];
  for (let i = 0; i < n; i++) {
    const t = R.own[i]; if (t < 0) continue; const d = 1 - t; if (!R.cal || bx[i] === null) { lab[t][i] = 'avec'; lab[d][i] = 'sans'; continue; }
    // zones avec une marge de 3 m, pour ne pas changer de phase sur un aller-retour
    const u = height(t, bx[i]), p = mem[t], lim = [L / 3, 2 * L / 3], z = u < lim[0] + (p === 'construction' ? 3 : p ? -3 : 0) ? 'construction' : u > lim[1] + (p === 'finition' ? -3 : p ? 3 : 0) ? 'finition' : 'progression'; mem[t] = z; mem[d] = null; lab[t][i] = z;
    const h = block(d, i) ?? height(d, bx[i]) * .8; const e = M.fmt === 8 ? M.kx : 1; lab[d][i] = h < 32 * e ? 'bas' : h < 48 * e ? 'median' : 'haut';
  }
  for (const [i, t] of change) for (let k = i; k < Math.min(n, i + TR) && R.own[k] === t; k++) { lab[t][k] = 'toff'; lab[1 - t][k] = 'tdef'; }
  for (const a of cpa) for (let k = Math.max(0, a.i - Math.round(fps)); k < Math.min(n, a.i + Math.round(fps * 5)); k++) { if (k > a.i && R.own[k] !== a.team) break; if (R.own[k] < 0 && k > a.i) break; lab[a.team][k] = 'cpao'; lab[1 - a.team][k] = 'cpad'; }
  const out = []; for (const t of [0, 1]) { let S = []; for (let i = 0, s = 0; i <= n; i++) if (i === n || lab[t][i] !== lab[t][s]) { S.push({ team: t, s, e: i - 1, type: lab[t][s] }); s = i; }
    // absorbe les phases trop brèves dans leur voisine
    for (let k = 0; k < S.length; k++) { const q = S[k]; if (!q.type || q.e - q.s + 1 >= fps * 1.2 || ['toff', 'tdef', 'cpao', 'cpad'].includes(q.type)) continue; const a = S[k - 1], b = S[k + 1], g = a?.type && !['toff', 'tdef', 'cpao', 'cpad'].includes(a.type) ? a : b?.type && !['toff', 'tdef', 'cpao', 'cpad'].includes(b.type) ? b : null; if (!g) continue; g.s = Math.min(g.s, q.s); g.e = Math.max(g.e, q.e); S.splice(k, 1); k = Math.max(-1, k - 2); }
    for (const q of S) { if (!q.type) continue; const l = out[out.length - 1]; if (l && l.team === t && l.type === q.type && q.s - l.e <= 1) l.e = q.e; else out.push(q); } }
  return out;
}
// pose une phase pour une équipe ; ce qu'elle recouvre est raccourci ou remplacé
export function putPhase(L, q) { const o = []; for (const p of L) { if (p.team !== q.team || p.e < q.s || p.s > q.e) { o.push(p); continue; } if (p.s < q.s) o.push({ ...p, e: q.s - 1 }); if (p.e > q.e) o.push({ ...p, s: q.e + 1 }); } o.push(q); return o.sort((a, b) => a.s - b.s || a.team - b.team); }
