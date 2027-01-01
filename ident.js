// Identité des joueurs : relie les joueurs suivis dans une séquence aux fiches du match. Calculs purs, sans interface.
// Indices utilisés : numéro lu dans le dos, taille, cheveux, tenue, chaussures, place dans l'équipe. Pas le visage, pas la peau.
import * as C from './core.js';
import * as K from './camera.js';
export const ZONES = { cheveux: [0, .06], maillot: [.18, .45], short: [.48, .62], bas: [.7, .88], chauss: [.92, 1] };
const med = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; }, pct = (a, p) => { const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * p, k = Math.floor(i); return s[k] + ((s[k + 1] ?? s[k]) - s[k]) * (i - k); };
const dirOf = (P, t) => P.teams[t].dir ?? (t ? -1 : 1);

// taille et place moyenne dans l'équipe, d'après le terrain calé
export function geometry(P, R, W, Hh, M) {
  const out = {}, main = P.players.filter(p => p.team < 2 && p.name !== 'Gardien'), rel = {}; for (const p of P.players) { out[p.id] = { h: null, r: null }; rel[p.id] = []; }
  const ps = R.Hs.map(H => H && K.pose(H, W, Hh));
  for (const p of P.players) { const o = R.pos.get(p.id), v = []; if (!o) continue; for (let i = 0; i < P.n; i++) { const b = o.b[i], q = ps[i]; if (!b || o.k[i] !== 1 || !q || b[1] < 2 || b[1] + b[3] > Hh - 2) continue; const [X, Y] = C.ap(R.Hs[i], b[0] + b[2] / 2, b[1] + b[3]); let lo = 0, hi = 3; for (let k = 0; k < 14; k++) { const z = (lo + hi) / 2; (q.P ? K.p3(q.P, X, Y, z) : q.proj(X, Y, z))[1] > b[1] ? lo = z : hi = z; } if (lo > .8 && lo < 2.9) v.push(lo); } if (v.length > 8) out[p.id].h = [.5, .75, .9].map(q => +pct(v, q).toFixed(3)); }
  for (let i = 0; i < P.n; i += 2) for (const t of [0, 1]) { const f = main.filter(p => p.team === t).map(p => [p, R.field.get(p.id)?.[i]]).filter(q => q[1]); if (f.length < (M.fmt === 8 ? 5 : 7)) continue; const mx = med(f.map(q => q[1][0])), my = med(f.map(q => q[1][1])), d = dirOf(P, t); for (const [p, q] of f) rel[p.id].push([(q[0] - mx) * d / M.kx, (q[1] - my) * d / M.ky]); }
  for (const p of main) if (rel[p.id].length > 4) out[p.id].r = [0, 1].map(k => +med(rel[p.id].map(q => q[k])).toFixed(1));
  return out;
}

// couleurs par zone d'une vignette RGBA, le gazon des bords étant écarté
const lin = new Float32Array(256).map((_, i) => { const v = i / 255; return v > .04045 ? ((v + .055) / 1.055) ** 2.4 : v / 12.92; }), fl = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
const lab = (r, g, b) => { r = lin[r]; g = lin[g]; b = lin[b]; const x = fl((.4124 * r + .3576 * g + .1805 * b) / .9505), y = fl(.2126 * r + .7152 * g + .0722 * b), z = fl((.0193 * r + .1192 * g + .9505 * b) / 1.089); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
export function zones(d, w, h) {
  const L = Array(w * h); for (let i = 0; i < L.length; i++) L[i] = lab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  const e = []; for (let y = Math.floor(h * .1); y < h * .9; y++) for (const x of [0, 1, w - 2, w - 1]) e.push(L[y * w + x]); const bg = [0, 1, 2].map(k => med(e.map(q => q[k]))), o = {};
  for (const [n, [a, b]] of Object.entries(ZONES)) { const z = []; for (let y = Math.floor(a * h); y < Math.max(Math.floor(a * h) + 1, Math.floor(b * h)); y++) for (let x = 0; x < w; x++) { const q = L[y * w + x]; if (Math.hypot((q[0] - bg[0]) * .6, q[1] - bg[1], q[2] - bg[2]) > 14) z.push(q); } o[n] = z.length > 4 ? [0, 1, 2].map(k => med(z.map(q => q[k]))) : null; }
  return o;
}
export const medZones = l => { const o = {}; for (const n in ZONES) { const v = l.map(z => z[n]).filter(Boolean); o[n] = v.length > 3 ? [0, 1, 2].map(k => +med(v.map(q => q[k])).toFixed(1)) : null; } return o; };

// lecture des numéros : T = 10 x 11 probabilités (1er chiffre ; puis fin, ou 2e chiffre)
export const EPS = .02, pNum = (T, n) => n < 10 ? T[n * 11] : T[(n / 10 | 0) * 11 + 1 + n % 10];
export function addNum(S, T, i) { S.L ||= Array(100).fill(0); let b = 0, bp = 0; for (let n = 1; n < 100; n++) { const p = pNum(T, n); S.L[n] += Math.log(p + EPS); if (p > bp) { bp = p; b = n; } } S.n = (S.n || 0) + 1; if (bp > .5) (S.reads ||= []).push([i, b, +bp.toFixed(2)]); }
// numéro lu avec certitude sans connaître l'effectif
export function readNum(S) { if (!S?.reads?.length) return null; const c = {}; let t = 0; for (const [, n, p] of S.reads) { c[n] = (c[n] || 0) + p; t += p; } const o = Object.entries(c).sort((a, b) => b[1] - a[1]); return o[0][1] > 1.6 && o[0][1] > .6 * t ? +o[0][0] : null; }

export const WT = { num: .45, numMax: 9, h: .05, hw: .5, col: 9, cw: .22, r: 9, rw: 1, start: .7, cap0: 1.5, cap1: 2.5, none: -12, base: -4.5 };
const mean = l => l[0].map((_, k) => l.reduce((s, v) => s + v[k], 0) / l.length);
// avg : fiche moyenne d'un joueur d'après les séquences déjà validées
export function ref(list) { if (!list?.length) return null; const g = k => list.map(s => s[k]).filter(Boolean), h = g('h'), r = g('r'), c = {}; for (const z in ZONES) { const v = list.map(s => s.c?.[z]).filter(Boolean); c[z] = v.length ? mean(v) : null; } return { h: h.length ? mean(h) : null, r: r.length ? mean(r) : null, c }; }
// place habituelle de chaque poste, en mètres autour du centre de l'équipe : [vers l'avant, vers la droite]
export const POSTS = { G: ['Gardien'], DD: ['Latéral droit', -5, 19], DC: ['Central', -13, null], DG: ['Latéral gauche', -5, -19], M: ['Milieu', 0, 0], MO: ['Milieu offensif', 6, 0], AD: ['Ailier droit', 8, 20], AC: ['Avant-centre', 13, 0], AG: ['Ailier gauche', 8, -20], D: ['Défenseur', -11, null], A: ['Attaquant', 9, null] };
const place = (S, p) => { const q = POSTS[p.pos]; if (!S.r || !q || q.length < 2) return 0; return -.5 * Math.min(4, ((S.r[0] - q[1]) / 12) ** 2) - (q[2] === null ? 0 : .5 * Math.min(6, ((S.r[1] - q[2]) / 11) ** 2)); };
function look(S, F) { let s = 0, m = 0; if (S.h && F.h) { const d = S.h.reduce((a, v, k) => a + Math.abs(v - F.h[k]), 0) / 3 / WT.h; s -= WT.hw * Math.min(9, d * d); m++; } if (S.r && F.r) { const d = Math.hypot(S.r[0] - F.r[0], S.r[1] - F.r[1]) / WT.r; s -= WT.rw * Math.min(7, d * d); m++; } for (const z in ZONES) { const a = S.c?.[z], b = F.c[z]; if (a && b) { const d = Math.hypot((a[0] - b[0]) * .6, a[1] - b[1], a[2] - b[2]) / WT.col; s -= WT.cw * Math.min(8, d * d); m++; } } return m ? s : null; }

// tracks : [{id, team (équipe du match), gk, S, seen:[i...], lock}] ; squads : [[joueur...],[...]] ; refs : id -> fiche moyenne
// renvoie id -> {best:[[joueur, proba]...], pick, sure}
const nRead = (S, p) => (S.reads || []).reduce((s, q) => s + (q[1] === +p?.num ? q[2] : 0), 0);
export function assign(tracks, squads, refs) {
  const res = {}; for (const t of [0, 1]) {
    const TR = tracks.filter(q => q.team === t), SQ = squads[t]; if (!SQ.length) { for (const q of TR) res[q.id] = { best: [], pick: null, sure: false }; continue; }
    const sc = TR.map(q => { const L = q.S.L, pool = SQ.filter(p => q.gk === (p.pos === 'G')); const nums = pool.map(p => L && +p.num > 0 && +p.num < 100 ? L[+p.num] * WT.num : null), top = Math.max(...nums.filter(v => v !== null)); const looks = pool.map(p => refs[p.id] ? look(q.S, refs[p.id]) : null), known = looks.filter(v => v !== null), base = known.length ? WT.base : 0; // joueur jamais vu : vraisemblance moyenne
      const m = new Map(), cap = Math.min(WT.numMax, WT.cap0 + WT.cap1 * (q.S.reads || []).reduce((s, r) => s + (pool.some(p => +p.num === r[1]) ? r[2] : 0), 0)); /* sans numéro bien lu, l'indice reste faible */ pool.forEach((p, k) => m.set(p.id, (nums[k] === null ? top === -Infinity || !isFinite(top) ? 0 : -cap / 3 : Math.max(-cap, nums[k] - top)) + (looks[k] === null ? base : looks[k]) + (p.sub ? -WT.start : 0) + place(q.S, p))); if (q.lock) { for (const k of m.keys()) m.set(k, k === q.lock ? 60 : -60); if (!m.has(q.lock)) m.set(q.lock, 60); } return m; });
    const ov = TR.map(a => TR.map(b => { if (a === b) return false; const s = new Set(a.seen); let n = 0; for (const i of b.seen) if (s.has(i)) n++; return n > 12; })), long = Math.max(1, ...TR.map(q => q.seen.length)), w = TR.map(q => (.3 + q.seen.length / long) * (1 + Math.min(2, (q.S.reads?.length || 0) / 4))); // ce qui est long et lisible prime
    const lp = sc.map(m => { const v = [...m.values()]; if (!v.length) return new Map(); const x = Math.max(...v), z = Math.log(v.reduce((s, q) => s + Math.exp(q - x), 0)) + x; return new Map([...m].map(([k, q]) => [k, q - z])); }), NONE = WT.none;
    // deux joueurs visibles en même temps ne peuvent pas être la même personne
    const ids = TR.map((_, i) => i), S = (i, r) => w[i] * (r === null ? NONE : lp[i].get(r)); let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    // recuit simulé : on essaie des changements et des échanges, de moins en moins permissifs
    const solve = () => { let bestS = -Infinity, bestA = []; for (let run = 0; run < 6; run++) { const A = Array(TR.length).fill(null); let tot = ids.reduce((s, i) => s + S(i, null), 0); const N = 6000;
        for (let it = 0; it < N && ids.length; it++) { const temp = 4 * (1 - it / N) ** 2 + .02, i = rnd() * ids.length | 0, keys = [...lp[i].keys()], r = keys[rnd() * keys.length | 0]; if (r === undefined || A[i] === r) continue; const ev = ids.filter(j => j !== i && ov[i][j] && A[j] === r), old = A[i]; let d = S(i, r) - S(i, old); const mv = [[i, r]]; for (const j of ev) { const to = old !== null && lp[j].has(old) && !ids.some(k => k !== i && k !== j && ov[j][k] && A[k] === old) && !mv.some(m => m[1] === old && ov[j][m[0]]) ? old : null; mv.push([j, to]); d += S(j, to) - S(j, r); } if (d >= 0 || rnd() < Math.exp(d / temp)) { for (const [j, q] of mv) A[j] = q; tot += d; if (tot > bestS + 1e-9) { bestS = tot; bestA = [...A]; } } } } return [bestS, bestA]; };
    const [, A] = solve();
    // probabilité : chaque choix est pénalisé par ce qu'il coûterait aux joueurs déjà placés
    TR.forEach((q, i) => { const e = [...lp[i]].map(([r, v]) => { let c = 0; TR.forEach((_, j) => { if (j !== i && ov[i][j] && A[j] === r) { const l = [...lp[j]].filter(x => x[0] !== r && !TR.some((_, k) => k !== j && k !== i && ov[j][k] && A[k] === x[0])).map(x => x[1]); c += Math.min(12, Math.max(0, lp[j].get(r) - Math.max(NONE, ...l))); } }); return [r, v - c]; }), x = Math.max(...e.map(v => v[1])), z = e.reduce((s, v) => s + Math.exp(v[1] - x), 0), b = e.map(([r, v]) => [r, Math.exp(v - x) / z]).sort((a, b) => b[1] - a[1]); const k = b.findIndex(v => v[0] === A[i]); if (k > 0) b.unshift(...b.splice(k, 1)); const me = SQ.find(p => p.id === A[i]), rd = nRead(q.S, me), other = Math.max(0, ...SQ.filter(p => p !== me).map(p => nRead(q.S, p))), proof = other <= rd * .6 && (rd > 1.1 || me && refs[me.id] && b[0][1] > .97 && q.seen.length > long * .4 && look(q.S, refs[me.id]) > -4 || q.gk && lp[i].size === 1); res[q.id] = { best: b.slice(0, 5), pick: A[i], sure: !!q.lock || A[i] !== null && proof && b[0][1] > .9 }; });
  } return res;
}
// équipe A/B de la séquence vers équipe du match : numéros lus, puis couleurs
export function teamMap(tracks, squads, seqCol, matchCol) { const hex = h => { const n = parseInt(h.slice(1), 16); return lab(n >> 16, n >> 8 & 255, n & 255); }, dc = (a, b) => a && b ? Math.hypot(...hex(a).map((v, k) => v - hex(b)[k])) : 0; const cost = m => { let s = 0; for (const q of tracks) { if (q.team > 1) continue; for (const [, n, p] of q.S.reads || []) s -= squads[m[q.team]].some(x => +x.num === n) ? p : 0; } return s * 1.5 + (dc(seqCol[0], matchCol[m[0]]) + dc(seqCol[1], matchCol[m[1]])) * .4; }; return cost([0, 1]) <= cost([1, 0]) ? [0, 1] : [1, 0]; }
// le suivi a-t-il changé de joueur en route ? deux numéros différents, bien lus, l'un après l'autre
export function swapAt(S, nums) { const r = (S.reads || []).filter(q => nums.has(q[1])); if (r.length < 4) return null; let best = null; for (let k = 2; k <= r.length - 2; k++) { const f = l => { const c = {}; let t = 0; for (const [, n, p] of l) { c[n] = (c[n] || 0) + p; t += p; } const o = Object.entries(c).sort((a, b) => b[1] - a[1])[0]; return [+o[0], o[1], o[1] / t]; }, a = f(r.slice(0, k)), b = f(r.slice(k)); if (a[0] !== b[0] && a[1] > 1.5 && b[1] > 1.5 && a[2] > .8 && b[2] > .8 && (!best || a[2] + b[2] > best.q)) best = { q: a[2] + b[2], a: a[0], b: b[0], i: Math.round((r[k - 1][0] + r[k][0]) / 2) }; } return best; }
