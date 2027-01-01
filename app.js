// Interface de Relance. Les calculs sont dans core.js, la vision dans worker.js.
import * as C from './core.js';
import * as K from './camera.js';
import * as G3 from './scene.js';
import { TYPES, detect, sprints } from './actions.js';
import { PH, SHOWN, autoPhases, putPhase } from './phases.js';
import { initMatch } from './match.js';
const $ = id => document.getElementById(id), W = 1280, OTHER = '#9aa093';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (v, d = 0) => Number(v).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const tc = (t, d = 1) => { t = Math.max(0, t); const k = 10 ** d, v = Math.round(t * k) / k, m = Math.floor(v / 60); return m + ':' + (v - m * 60).toFixed(d).padStart(d ? 3 + d : 2, '0').replace('.', ','); };
const parseT = s => { const p = String(s).trim().replace(',', '.').split(':').map(Number); return p.some(v => !isFinite(v)) ? NaN : p.reduce((a, b) => a * 60 + b, 0); };
const lum = h => { const n = parseInt(h.slice(1), 16); return .3 * (n >> 16) + .59 * (n >> 8 & 255) + .11 * (n & 255); }, on = h => lum(h) > 140 ? '#14160f' : '#ffffff';
const vid = $('vid'), vid2 = $('vid2'), cv = $('cv'), tl = $('tl'), cx = cv.getContext('2d');

let P = null, R = null, M = C.pitchModel(105, 68), Hh = 720, file = null, url = null, sel = null, mode = null, tab = 'an', view = 'seq', layer = 'touch', who = 'all', sort = ['touches', -1];
let Z = { k: 1, x: 0, y: 0 }, undo = [], deadFrom = null, busy = false, stopRun = false, live = null, downloads = null, mt = 0, showFrag = false, lastDraw = '';
const pl = id => P?.players.find(p => p.id === id);
const nameOf = p => p ? p.name || (p.team === 2 ? 'Autre ' : 'Joueur ') + p.num : '–';
const colOf = p => !p || p.team === 2 ? OTHER : P.teams[p.team].color;
const cur = () => P ? Math.max(0, Math.min(P.n - 1, Math.round((vid.currentTime - P.t0) * P.fps))) : 0;
const timeOf = i => P.t0 + i / P.fps;
let tt; function toast(s) { $('toast').textContent = s; clearTimeout(tt); tt = setTimeout(() => $('toast').textContent = '', 4200); }

// ---------- Vidéo ----------
function setBusy(b) { busy = b; for (const id of ['imp', 'imp2', 'open-p', 'open-p2', 'demo', 'exp-b', 'run']) $(id).disabled = b; }
async function loadVideo(src, name, size, proj) {
  $('start-msg').textContent = 'Ouverture de la vidéo…';
  const u = src instanceof Blob ? URL.createObjectURL(src) : src;
  try {
    for (const v of [vid, vid2]) await new Promise((r, j) => { const to = setTimeout(() => j(), 30000); v.onloadeddata = () => { clearTimeout(to); r(); }; v.onerror = () => { clearTimeout(to); j(); }; v.src = u; v.load(); });
    if (!vid.videoWidth) throw 0;
  } catch { if (src instanceof Blob) URL.revokeObjectURL(u); $('start-msg').textContent = "Cette vidéo ne peut pas être lue ici. Convertissez-la en MP4 (H.264), puis importez-la de nouveau."; if (file) toast('Vidéo illisible : convertissez-la en MP4 (H.264).'); return false; }
  if (url && url !== u && url.startsWith('blob:')) URL.revokeObjectURL(url); url = u; file = { name, size }; $('start-msg').textContent = '';
  Hh = Math.round(W * vid.videoHeight / vid.videoWidth); P = R = null; tag = phSel = null; sel = null; mode = null; undo = []; deadFrom = null; Z = { k: 1, x: 0, y: 0 }; who = 'all'; $('an-err').textContent = '';
  $('fname').textContent = name; $('start').hidden = true;
  $('r-a').value = tc(0); $('r-b').value = tc(Math.min(vid.duration, vid.duration > 200 ? 120 : vid.duration));
  if (!proj) { const s = await idb('get', key()); if (s) try { proj = JSON.parse(s); toast('Analyse précédente retrouvée pour cette vidéo.'); } catch { } }
  if (proj) try { setProject(unpack(proj)); } catch (e) { console.warn(e); P = R = null; toast("Ce projet n'a pas pu être relu."); }
  setView('seq'); setTab('an'); if (P) go(0); return true;
}
const key = () => file.name + '|' + file.size;
$('imp').onclick = $('imp2').onclick = () => $('f-vid').click();
$('f-vid').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) openVid(f); };
let waiting = null; // projet ouvert avant sa vidéo
async function openVid(f) { if (busy) return; const p = waiting; if (await loadVideo(f, f.name, f.size, p)) waiting = null; }
$('open-p').onclick = $('open-p2').onclick = () => $('f-proj').click();
$('f-proj').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) openProj(f); };
async function openProj(f) {
  let j; try { j = JSON.parse(await f.text()); if (j.app !== 'relance') throw 0; } catch { const s = "Ce fichier n'est pas un projet Relance."; $('start-msg').textContent = s; toast(s); return; }
  if (file && file.name === j.video.name && file.size === j.video.size) { setProject(unpack(j)); setView('seq'); return; }
  waiting = j; const s = `Projet prêt. Importez maintenant sa vidéo : ${j.video.name}`; $('start-msg').textContent = s; $('start').hidden = false; $('seq').hidden = $('res').hidden = true;
}
for (const ev of ['dragover', 'dragleave', 'drop']) addEventListener(ev, e => { e.preventDefault(); $('drop').classList.toggle('on', ev === 'dragover'); if (ev === 'drop') { const f = e.dataTransfer.files[0]; if (f && !busy) /json$/i.test(f.name) ? openProj(f) : openVid(f); } });
$('demo').onclick = async () => { $('start-msg').textContent = "Chargement de l'exemple…"; try { const j = await (await fetch('./demo.json')).json(), b = await (await fetch('./demo.mp4')).blob(); await loadVideo(b, 'Exemple simulé.mp4', b.size, j); } catch { $('start-msg').textContent = "L'exemple n'a pas pu être chargé. Rechargez la page."; } };

// ---------- Sauvegarde ----------
function idb(op, k, v) { return new Promise(r => { try { const q = indexedDB.open('relance', 1); q.onupgradeneeded = () => q.result.createObjectStore('p'); q.onerror = () => r(null); q.onsuccess = () => { try { const s = q.result.transaction('p', op === 'get' ? 'readonly' : 'readwrite').objectStore('p'), x = op === 'get' ? s.get(k) : s.put(v, k); x.onsuccess = () => r(x.result ?? null); x.onerror = () => r(null); } catch { r(null); } }; } catch { r(null); } }); }
function pack() {
  const total = P.lines.reduce((s, l) => s + l.length, 0), all = new Int16Array(total); let o = 0; for (const l of P.lines) { all.set(l, o); o += l.length; } const by = new Uint8Array(all.buffer); let s = ''; for (let i = 0; i < by.length; i += 32768) s += String.fromCharCode(...by.subarray(i, i + 32768));
  const { teams, players, manual, ballKeys, calib, edits, dead, radius, useAuto, pitch, acts, snap, sprint, phases, types, fps, t0, n, cam, cuts, dets, cand, off } = P;
  return JSON.stringify({ app: 'relance', v: 1, video: file, teams, players, manual, ballKeys, calib, edits, dead, radius, useAuto, pitch, acts, snap, sprint, phases, types, sig: P.sig, tmap: P.tmap, fps, t0, n, cuts, dets, cand, off: P.off, cam: cam.map(m => m.map(v => +v.toPrecision(7))), ll: P.lines.map(l => l.length), lb: btoa(s), tracks: P.tracks.map(t => ({ s: t.s, pid: t.pid, b: t.b.map((b, j) => b ? P.dets[t.s + j].indexOf(b) : -1) })) });
}
function unpack(j) {
  const s = atob(j.lb), by = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) by[i] = s.charCodeAt(i); const all = new Int16Array(by.buffer); let o = 0; const lines = j.ll.map(l => all.slice(o, o += l));
  for (const t of j.teams) if (!/^#[0-9a-f]{6}$/i.test(t.color)) t.color = OTHER;
  return { ...j, lines, tracks: j.tracks.map(t => ({ s: t.s, pid: t.pid, b: t.b.map((k, i) => k < 0 ? null : j.dets[t.s + i][k]) })) };
}
let sv; const autosave = () => { clearTimeout(sv); sv = setTimeout(() => { if (P && file) { idb('put', key(), pack()); MT.sums(); } }, 1200); };
function setProject(p) {
  P = p; const hs = P.dets.map(d => { const v = d.map(b => b[3]).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : 0; }), all = hs.filter(Boolean).sort((a, b) => a - b), m = all[all.length >> 1] || Hh * .08; P.hAt = i => hs[i] || m; P.acts ||= []; P.sprint ||= 25; P.complete = K.complete; $('te-snap').checked = P.snap !== false;
  M = C.pitchModel(...P.pitch); $('pl').value = P.pitch[0]; $('pw').value = P.pitch[1]; R = null; recompute('all'); render();
}
const ED = ['teams', 'players', 'manual', 'ballKeys', 'calib', 'edits', 'dead', 'radius', 'useAuto', 'pitch', 'acts', 'snap', 'sprint', 'phases', 'types'];
function edit(what, fn) { const s = {}; for (const k of ED) s[k] = JSON.stringify(P[k]); s.tracks = P.tracks; undo.push([what, s]); if (undo.length > 80) undo.shift(); fn(); recompute(what); render(); autosave(); }
function doUndo() { const u = undo.pop(); if (!u || !P) return; for (const k of ED) P[k] = u[1][k] === undefined ? undefined : JSON.parse(u[1][k]); P.tracks = u[1].tracks; if (!pl(sel)) sel = null; M = C.pitchModel(...P.pitch); recompute('all'); render(); autosave(); }
$('undo').onclick = doUndo;
function recompute(w) {
  const all = !R || w === 'all', pos = all || w === 'pos' ? C.positions(P) : R.pos, Hs = all || w === 'cal' ? C.calibrate(P, M, W, Hh) : R.Hs; P.Hs = Hs; P.inside = K.inside; if (all || w === 'cal') P.nets = Hs.map(H => K.goals(H, M, W, Hh)); P.spots = [[11, M.l / 2], [M.L - 11, M.l / 2], [M.L / 2, M.l / 2]]; const path = all || w === 'ball' || w === 'cal' ? C.ballPath(P) : R.path;
  P.autoDead = []; R = { pos, path, Hs, ...C.summary(P, pos, path, Hs, M) }; R.cal = Hs.some(Boolean);
  camInfo();
  if (R.cal && P.teams[0].dir === undefined) { const a = [0, 1].map(t => { let s = 0, n = 0; for (const r of R.rows) if (r.p.team === t && r.avg) { s += r.avg[0]; n++; } return n ? s / n : 0; }); const d = a[0] <= a[1] ? 1 : -1; P.teams[0].dir = d; P.teams[1].dir = -d; }
  R.A = detect(P, R, M); const g = R.A.filter(a => a.type === 'but');
  if (g.length) { P.autoDead = g.map(a => { const k = R.A.find(q => q.type === 'engagement' && q.i > a.i); return [a.i + 1, Math.min(P.n - 1, k ? k.i - 1 : a.i + Math.round(P.fps * 10))]; }); const keep = { kind: R.kind, wide: R.wide, cam: R.cam, fBall: R.fBall, fImg: R.fImg, fSel: null, cal: R.cal }, A = R.A; R = { pos, path, Hs, ...C.summary(P, pos, path, Hs, M), ...keep }; const stop = i => P.autoDead.some(([a, b]) => i >= a && i <= b); const flow = a => a.auto && ['passe', 'recup', 'ratee'].includes(a.type); R.A = [...A.filter(a => !flow(a) && (!stop(a.i) || !a.auto)), ...detect(P, R, M).filter(flow)].sort((x, y) => x.i - y.i || Object.keys(TYPES).indexOf(y.type) - Object.keys(TYPES).indexOf(x.type)); }
  for (const r of R.rows) r.miss = R.A.filter(a => a.type === 'ratee' && a.pid === r.p.id).length;
  sprints(P, R); R.goals = R.A.filter(a => a.type === 'but'); R.ph = P.phases || autoPhases(P, R, M);
}

// ---------- Analyse ----------
let worker = null, wMode = '';
const SIZE = {'moteur.bin': 7103167, 'modele-precis.onnx': 17882138, 'modele-rapide.onnx': 10077434, 'modele-numeros.onnx': 12300000};
async function grab(f, cb) { const r = await fetch('./' + f); if (!r.ok) throw Error('Fichier du moteur introuvable'); const rd = r.body.getReader(), ch = []; let n = 0; for (; ;) { const { done, value } = await rd.read(); if (done) break; ch.push(value); n += value.length; cb(Math.min(1, n / SIZE[f])); } const o = new Uint8Array(n); n = 0; for (const c of ch) { o.set(c, n); n += c.length; } return o; }
const ask = (m, tr) => new Promise((r, j) => { worker.onmessage = e => e.data.type === 'error' ? j(Error(e.data.message)) : r(e.data); worker.onerror = e => j(Error(e.message || 'Le moteur ne démarre pas')); worker.postMessage(m, tr || []); });
const prog = (f, t, d) => { $('prog').firstElementChild.style.width = f * 100 + '%'; if (t) $('run-t').textContent = t; if (d !== undefined) $('run-d').textContent = d; };
const seek2 = t => new Promise((r, j) => { const to = setTimeout(() => j(Error('La lecture de la vidéo est bloquée')), 20000); vid2.onseeked = () => { clearTimeout(to); r(); }; vid2.currentTime = t; });
$('run').onclick = () => run(); async function run() {
  const a = parseT($('r-a').value), b = parseT($('r-b').value); if (!(a >= 0 && b > a + .5)) { $('an-err').textContent = 'Indiquez un début et une fin, par exemple 0:12 et 0:45.'; return; }
  $('an-err').textContent = ''; const fps = +$('fps').value, end = Math.min(b, vid.duration - .05), n = Math.floor((end - a) * fps) + 1, q = $('q').value; vid.pause(); setBusy(true); stopRun = false; mode = null; $('an-set').hidden = $('an-res').hidden = true; $('an-run').hidden = false; const F = [];
  try {
    if (wMode !== (q === 'fast' ? 'fast' : 'precise')) {
      worker?.terminate(); wMode = ''; worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      const mk = q === 'fast' ? 'fast' : 'precise', mf = q === 'fast' ? 'modele-rapide.onnx' : 'modele-precis.onnx'; let x = 0, y = 0; const up = () => prog((x * SIZE['moteur.bin'] + y * SIZE[mf]) / (SIZE['moteur.bin'] + SIZE[mf]), 'Chargement du moteur', 'Environ 25 Mo la première fois, puis gardé sur cet ordinateur.'); up();
      const [gz, model] = await Promise.all([grab('moteur.bin', v => { x = v; up(); }), grab(mf, v => { y = v; up(); })]); prog(1, 'Démarrage du moteur', ''); await new Promise(r => setTimeout(r, 30));
      const wasm = new Uint8Array(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
      worker.ep = (await ask({ type: 'init', mode: mk, wasm, model }, [wasm.buffer, model.buffer])).ep; wMode = mk;
    } else worker.postMessage({ type: 'reset' });
    const T = []; P = R = null; tag = phSel = null; sel = null; undo = []; deadFrom = null;
    // l'image suivante se prépare pendant le calcul de la précédente
    const grabF = async i => { await seek2(a + i / fps + .001); return [await createImageBitmap(vid2), await createImageBitmap(vid2, { resizeWidth: 960, resizeHeight: Math.round(960 * Hh / W), resizeQuality: 'low' })]; };
    let first = 0, nextF = grabF(0);
    for (let i = 0; i < n && !stopRun; i++) {
      const [bmp, mini] = await nextF; nextF = i + 1 < n ? grabF(i + 1) : null; nextF?.catch(() => { }); const r = await ask({ type: 'frame', i, bmp, skip: q !== 'precise' && i % 2 === 1 }, [bmp]); F.push(r); T.push(performance.now()); if (T.length > 13) T.shift(); if (i === 1) first = performance.now();
      const old = live; live = r.skip && old ? { ...old, img: mini } : { ...r, img: mini }; old?.img?.close(); const left = T.length > 2 ? (T[T.length - 1] - T[0]) / (T.length - 1) * (n - i - 1) / 1000 : 0, per = i > 3 ? (performance.now() - first) / (i - 1) / 1000 : 0;
      prog((i + 1) / n, 'Analyse en cours', `${i + 1} images sur ${n}${i > 3 ? ', environ ' + (left > 90 ? Math.round(left / 60) + ' min restantes' : Math.max(1, Math.round(left)) + ' s restantes') : ''}. ${worker.ep === 'webgpu' ? 'Carte graphique' : 'Processeur'}${per ? `, ${nf(per, 2)} s par image` : ''}.`);
    }
    nextF?.then(z => z.forEach(x => x.close())).catch(() => { });
    if (F.length < 4) throw Error('Pas assez d\'images analysées');
    prog(1, 'Construction des trajectoires', ''); await new Promise(r => setTimeout(r, 30)); build(F, a, fps); prog(1, 'Calage automatique du terrain', 'Recherche des lignes sur chaque plan.'); await new Promise(r => setTimeout(r, 30)); const okc = await autoCal(true); if (okc) keepers(); toast(okc ? 'Analyse terminée, terrain calé.' : 'Analyse terminée. Terrain à caler à la main.');
  } catch (e) { console.error(e); if (!/Pas assez/.test(e.message)) { worker?.terminate(); wMode = ''; } $('an-err').textContent = "L'analyse s'est arrêtée : " + e.message + '. Relancez-la, au besoin en qualité « Rapide ».'; $('an-set').hidden = false; }
  live?.img?.close(); live = null; setBusy(false); $('an-run').hidden = true; render(); if (P) { go(0); await MT.analysed(stopRun); }
}
$('stop').onclick = () => { stopRun = true; MT.stop(); };
const labHex = c => { const y = (c[0] + 16) / 116, x = c[1] / 500 + y, z = y - c[2] / 200, f = t => t > .2069 ? t ** 3 : (t - 16 / 116) / 7.787, X = f(x) * .9505, Y = f(y), K = f(z) * 1.089, g = v => { v = Math.max(0, Math.min(1, v)); v = v > .0031308 ? 1.055 * v ** (1 / 2.4) - .055 : 12.92 * v; return Math.round(v * 255).toString(16).padStart(2, '0'); }; return '#' + g(3.2406 * X - 1.5372 * Y - .4986 * K) + g(-.9689 * X + 1.8758 * Y + .0415 * K) + g(.0557 * X - .204 * Y + 1.057 * K); };
export function build(F, t0, fps) {
  const cam = F.map(f => f.M), cut0 = F.map((f, i) => !!f.cut && i > 0), skip = F.map(f => !!f.skip), off = C.closeUps(F.map((f, i) => f.skip ? (F[i - 1] && !cut0[i] ? F[i - 1] : F[i + 1] || f).persons : f.persons), cut0, Hh, fps);
  const dets = F.map((f, i) => off[i] ? [] : f.persons.slice()), cuts = cut0.map((c, i) => off[i] ? i > 0 && !off[i - 1] : c || i > 0 && off[i - 1]);
  const raw = C.track(dets, cam, cuts, fps), cen = C.clusterTeams(raw), tr = C.refine(raw, cen, cam, cuts, fps).filter(t => t.b.filter(Boolean).length >= Math.max(3, fps * (skip.some(Boolean) ? .2 : .4))), num = [0, 0, 0]; C.fillSkipped(tr, dets, skip, cam, cuts);
  const players = tr.map((t, k) => { t.pid = k + 1; return { id: k + 1, num: ++num[t.team], name: '', team: t.team }; });
  const vivid = c => labHex([Math.max(24, Math.min(92, c[0] < 45 ? c[0] : c[0] + 6)), c[1] * 1.6, c[2] * 1.6]);
  let col = [vivid(cen[0]), vivid(cen[1])]; if (Math.abs(lum(col[0]) - lum(col[1])) < 14 && C.dE(cen[0], cen[1]) < 24) col[1] = '#6fa8ff';
  setProject({ fps, t0, n: F.length, cam, cuts, dets, off, cand: F.map((f, i) => off[i] ? [] : f.balls), lines: F.map((f, i) => off[i] ? new Int16Array(0) : f.lines instanceof Int16Array ? f.lines : new Int16Array(f.lines)), tracks: tr.map(t => ({ s: t.s, b: t.b, pid: t.pid })), players, teams: [{ name: 'Équipe A', color: col[0] }, { name: 'Équipe B', color: col[1] }], manual: {}, ballKeys: {}, calib: [], edits: [], dead: [], radius: 1.2, useAuto: true, pitch: [105, 68], acts: [], sprint: 25 }); autosave();
}

// un « Autre » qui reste devant un but est le gardien de l'équipe qui le défend
function keepers() {
  if (!R.cal || P.teams[0].dir === undefined) return; let ch = false;
  for (const g of [0, M.L]) { const tm = P.teams.findIndex((t, k) => (t.dir ?? (k ? -1 : 1)) > 0 ? g === 0 : g === M.L); let best = null; for (const r of R.rows) { const f = R.field.get(r.p.id).filter(Boolean); if (r.p.team !== 2 || f.length < P.fps * 2) continue; const inb = f.filter(q => Math.abs(q[0] - g) < 18 && Math.abs(q[1] - M.l / 2) < 13 && q[0] > -1.5 && q[0] < M.L + 1.5).length / f.length; if (inb > .85 && (!best || f.length > best[0])) best = [f.length, r.p]; } if (best && tm >= 0) { best[1].team = tm; best[1].num = nextNum(tm); best[1].name = 'Gardien'; ch = true; } }
  if (ch) { recompute('all'); render(); autosave(); }
}

// ---------- Lecture ----------
const go = i => { if (!P) return; i = Math.max(0, Math.min(P.n - 1, i)); vid.currentTime = timeOf(i) + .001; };
const step = d => { vid.pause(); if (P) go(cur() + d); else vid.currentTime = Math.max(0, vid.currentTime + d / 8); };
$('prev').onclick = () => step(-1); $('next').onclick = () => step(1); $('play').onclick = toggle; $('rate').onchange = e => vid.playbackRate = +e.target.value;
function toggle() { if (busy) return; if (vid.paused) { if (P && vid.currentTime >= timeOf(P.n - 1) - .1) go(0); vid.play().catch(() => { }); } else vid.pause(); }
vid.addEventListener('pause', () => { if (tag && P && cur() >= P.n - 2) { endTag(P.n - 1); if (tab === 'ph') panePh(); } });
vid.onplay = vid.onpause = () => $('play').textContent = vid.paused ? 'Lecture' : 'Pause';
if (vid.requestVideoFrameCallback) { const f = (_, m) => { mt = m.mediaTime; vid.requestVideoFrameCallback(f); }; vid.requestVideoFrameCallback(f); }
let lt = 0; const shown = () => { if (vid.seeking) return lt; return lt = !vid.paused && Math.abs(mt - vid.currentTime) < .25 ? mt : vid.currentTime; };

// ---------- Dessin ----------
function boxAt(id, s) { const b = R.pos.get(id)?.b; if (!b) return null; const i = Math.floor(s), u = s - i, a = b[i], c = b[i + 1]; if (a && c && !P.cuts[i + 1]) return [0, 1, 2, 3].map(k => a[k] * (1 - u) + c[k] * u); return u < .5 || !c ? a : c; }
function ballAt(s) { const i = Math.floor(s), u = s - i, a = R.path[i], c = R.path[i + 1]; if (a && c && !P.cuts[i + 1]) return [a[0] * (1 - u) + c[0] * u, a[1] * (1 - u) + c[1] * u, u < .5 ? a[2] : c[2]]; return u < .5 ? a : c; }
function overlay(g, t, o, k) { // k : pixels d'écran par pixel image, pour garder des traits constants
  const px = 1 / k; g.lineJoin = 'round'; g.lineCap = 'round';
  if (live) { g.strokeStyle = '#fff'; g.lineWidth = 1.5 * px; for (const b of live.persons) g.strokeRect(b[0], b[1], b[2], b[3]); return; }
  if (!P || !R) return; const s = (t - P.t0) * P.fps; if (s < -.6 || s > P.n - .4) return; const S = Math.max(0, Math.min(P.n - 1.001, s)), i = Math.round(S);
  if (o.lines && R.Hs[i]) { g.strokeStyle = '#fff36b'; g.lineWidth = 1.6 * px; projLines(g, C.inv(R.Hs[i])); }
  const holder = R.T.find(q => i >= q.s && i <= q.e)?.pid;
  if (o.players) for (const p of P.players) {
    const b = boxAt(p.id, S); if (!b) continue; const me = p.id === sel, c = colOf(p), x = b[0] + b[2] / 2, y = b[1] + b[3], r = Math.max(b[2] * .62, b[3] * .27);
    if (me && o.trail) { g.strokeStyle = c; g.lineWidth = 2.5 * px; g.beginPath(); let st = 0; for (let j = Math.max(0, i - Math.round(P.fps * 3)); j <= i; j++) { const q = R.pos.get(p.id).b[j]; if (!q) { st = 0; continue; } const f = C.warp(P.cam, j, i, ...C.foot(q)); st ? g.lineTo(...f) : g.moveTo(...f); st = 1; } g.stroke(); }
    g.beginPath(); g.ellipse(x, y, r, r * .36, 0, -.25 * Math.PI, 1.25 * Math.PI); g.strokeStyle = '#000a'; g.lineWidth = (me ? 6 : 4.5) * px; g.stroke(); g.strokeStyle = c; g.lineWidth = (me ? 4 : 2.6) * px; g.stroke();
    if (p.team === 2 && !me) continue;
    const fs = Math.max(11 * px, Math.min(15 * px, b[3] * .34)), lab = p.name && (me || o.names) ? p.name : String(p.num); g.font = `600 ${fs}px "Barlow Semi Condensed",sans-serif`; const w = g.measureText(lab).width + fs * .7, ly = y + r * .36 + 2 * px;
    g.fillStyle = c; g.beginPath(); g.roundRect(x - w / 2, ly, w, fs * 1.25, fs * .25); g.fill(); g.fillStyle = on(c); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(lab, x, ly + fs * .66);
    if (p.id === holder) { g.fillStyle = '#ffd84a'; g.beginPath(); g.moveTo(x, b[1] - 3 * px); g.lineTo(x - 6 * px, b[1] - 13 * px); g.lineTo(x + 6 * px, b[1] - 13 * px); g.fill(); }
  }
  const b = o.ball && ballAt(S); if (b) { g.strokeStyle = '#000b'; g.lineWidth = 4.5 * px; const r = Math.max(8 * px, P.hAt(i) * .16); g.setLineDash(b[2] === 2 ? [3 * px, 4 * px] : []); g.beginPath(); g.arc(b[0], b[1], r, 0, 7); g.stroke(); g.strokeStyle = '#ffd84a'; g.lineWidth = 2.4 * px; g.stroke(); g.setLineDash([]); }
}
function projLines(g, Hi) {
  const z = (x, y) => Hi[6] * x + Hi[7] * y + Hi[8], ref = Math.sign(z(M.L / 2, M.l / 2)) || 1; const poly = f => { g.beginPath(); let st = 0; for (let k = 0; k <= 40; k++) { const [x, y] = f(k / 40), w = z(x, y) * ref; if (w <= 1e-5) { st = 0; continue; } const p = C.ap(Hi, x, y); if (Math.abs(p[0]) > 6000 || Math.abs(p[1]) > 6000) { st = 0; continue; } st ? g.lineTo(...p) : g.moveTo(...p); st = 1; } g.stroke(); };
  for (const [a, b, c, d] of M.seg) poly(u => [a + (c - a) * u, b + (d - b) * u]); for (const [a, b, s, e] of M.arc) poly(u => [a + 9.15 * Math.cos(s + (e - s) * u), b + 9.15 * Math.sin(s + (e - s) * u)]);
}
function fit() { const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1; if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(r.height * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); } const b = Math.min(cv.width / W, cv.height / Hh), k = b * Z.k; Z.x = Math.max(-W * (Z.k - 1) / 2, Math.min(W * (Z.k - 1) / 2, Z.x)); Z.y = Math.max(-Hh * (Z.k - 1) / 2, Math.min(Hh * (Z.k - 1) / 2, Z.y)); return { k, d, ox: cv.width / 2 - W / 2 * k + Z.x * b, oy: cv.height / 2 - Hh / 2 * k + Z.y * b, b }; }
const toImg = e => { const r = cv.getBoundingClientRect(), f = fit(); return [((e.clientX - r.left) * f.d - f.ox) / f.k, ((e.clientY - r.top) * f.d - f.oy) / f.k]; };
const keyCal = () => P?.calib.find(c => c.i === cur());
function draw() {
  requestAnimationFrame(draw); if ($('seq').hidden) return; const t = shown(); if (P && !vid.paused && t > timeOf(P.n - 1) + .02) { vid.pause(); }
  if (vid.seeking && P && !busy && !drag) { chrome(); return; } // garde l'image et ses tracés ensemble pendant le chargement
  draw3(); if ($('duo').dataset.m === '3') { chrome(); return; }
  if (frameAuto && P && R && !mode && !drag) { const q = framing(t); if (q) { Z.x = (W / 2 - q[0]) * Z.k; Z.y = (Hh / 2 - q[1]) * Z.k; } }
  const f = fit(); cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = '#0e0f0d'; cx.fillRect(0, 0, cv.width, cv.height); cx.setTransform(f.k, 0, 0, f.k, f.ox, f.oy); cx.imageSmoothingEnabled = Z.k < 4; try { cx.drawImage(live?.img || vid, 0, 0, W, Hh); } catch { }
  const te = tab === 'te'; overlay(cx, t, { players: !te, ball: !te, trail: true, lines: te && $('te-show').checked, names: false }, f.k / f.d);
  if (te && P) for (const [id, x, y] of keyCal()?.pts || []) { const p = f.d / f.k; cx.strokeStyle = '#000'; cx.lineWidth = 5 * p; const c = () => { cx.beginPath(); cx.moveTo(x - 9 * p, y); cx.lineTo(x + 9 * p, y); cx.moveTo(x, y - 9 * p); cx.lineTo(x, y + 9 * p); cx.stroke(); }; c(); cx.strokeStyle = mode === 'lm:' + id ? '#ffd84a' : '#ff8a70'; cx.lineWidth = 2.5 * p; c(); }
  chrome();
}
function chrome() {
  const l = tc(vid.currentTime); if ($('time').textContent !== l) $('time').textContent = l; drawTL(); const c = cur(); if (P && c !== lastI) { lastI = c; onSample(); }
}
let lastI = -1;
function onSample() { liveNow(); if (tab === 'te') teNow(); if (tab === 'ba') baNow(); }
const LX = 86;
function drawTL() {
  const r = tl.getBoundingClientRect(), d = devicePixelRatio || 1, w = r.width, h = 166; const sig = [w, vid.currentTime, P && R && R.stamp, sel, deadFrom, busy, tag?.type, tag?.s, phSel?.s, phSel?.team].join(); if (sig === lastDraw) return; lastDraw = sig; tl.width = w * d; tl.height = h * d; const g = tl.getContext('2d'); g.scale(d, d); g.font = '13px Barlow,sans-serif'; g.textBaseline = 'middle';
  const [a, b] = span(), X = t => LX + (t - a) / (b - a) * (w - LX - 12), bar = (y, hh, i, j, c) => { g.fillStyle = c; const x = X(timeOf(i - .5)); g.fillRect(Math.max(LX, x), y, Math.max(1, X(timeOf(j + .5)) - x), hh); };
  g.fillStyle = '#a9afa2'; const st = [.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find(s => s * (w - LX) / (b - a) > 58) || 1200; for (let t = Math.ceil(a / st) * st; t <= b; t += st) { g.fillRect(X(t), 0, 1, 4); g.textAlign = 'center'; g.fillText(tc(t, st < 1 ? 1 : 0), Math.min(w - 16, X(t)), 12); }
  if (P && R) {
    g.textAlign = 'left'; const lab = (s, y) => { g.fillStyle = '#a9afa2'; g.fillText(s, 12, y); }; lab('Possession', 34); lab('Touches', 60); lab('Ballon', 80); const sp = pl(sel); if (sp) { g.save(); g.beginPath(); g.rect(0, 90, LX - 6, 24); g.clip(); lab(nameOf(sp), 101); g.restore(); }
    g.fillStyle = '#181a17'; g.fillRect(LX, 24, w - LX - 12, 20); let s = 0; for (let i = 1; i <= P.n; i++) if (i === P.n || R.own[i] !== R.own[s]) { if (R.own[s] >= 0) bar(24, 20, s, i - 1, P.teams[R.own[s]].color); s = i; }
    if (P.off) for (let i = 0, q = -1; i <= P.n; i++) { if (i < P.n && P.off[i]) { if (q < 0) q = i; } else if (q >= 0) { bar(24, 20, q, i - 1, '#454a40'); const x = X(timeOf(q)); if (X(timeOf(i)) - x > 60) { g.fillStyle = '#d5d8cf'; g.fillText('Gros plan', x + 6, 35); } q = -1; } }
    for (const [i, j] of P.dead) { bar(24, 20, i, j, '#ff8a7055'); bar(42, 2, i, j, '#ff8a70'); }
    for (const t of R.T) { const x = X(timeOf(t.m)); g.fillStyle = P.teams[t.team].color; g.beginPath(); g.arc(x, 60, t.pid === sel ? 6 : 4, 0, 7); g.fill(); if (t.pid === sel) { g.strokeStyle = '#ffd84a'; g.lineWidth = 2; g.stroke(); } }
    s = 0; const st2 = i => R.path[i] ? R.path[i][2] : 0; for (let i = 1; i <= P.n; i++) if (i === P.n || st2(i) !== st2(s)) { const v = st2(s); if (v) bar(v === 2 ? 78.5 : 76, v === 2 ? 3 : 8, s, i - 1, v === 3 ? '#fff' : '#ffd84a'); s = i; }
    if (sp) { const o = R.pos.get(sp.id); s = 0; for (let i = 1; i <= P.n; i++) if (i === P.n || o.k[i] !== o.k[s]) { if (o.k[s]) bar(o.k[s] === 2 ? 99.5 : 97, o.k[s] === 2 ? 3 : 8, s, i - 1, colOf(sp)); s = i; } }
    for (const c of P.calib) { g.fillStyle = '#ff8a70'; const x = X(timeOf(c.i)); g.fillRect(x - 1, 16, 3, 7); }
    for (const t of [0, 1]) { const y = 116 + t * 24; g.save(); g.beginPath(); g.rect(0, y, LX - 6, 20); g.clip(); g.textAlign = 'left'; g.fillStyle = P.teams[t].color; g.fillRect(12, y + 5, 4, 10); g.fillStyle = '#a9afa2'; g.fillText(P.teams[t].name, 21, y + 10); g.restore(); g.fillStyle = '#181a17'; g.fillRect(LX, y, w - LX - 12, 20); }
    for (const q of [...R.ph, ...(tag ? [{ ...tag, e: Math.max(tag.s, cur()) }] : [])]) {
      const y = 116 + q.team * 24, x = Math.max(LX, X(timeOf(q.s - .5))), z = X(timeOf(q.e + .5)), [nm, c] = phInfo(q.type); g.fillStyle = c; g.fillRect(x + .5, y, Math.max(1, z - x - 1), 20);
      if (phSel && q.team === phSel.team && q.s === phSel.s && q.type === phSel.type) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(x + 1.5, y + 1, z - x - 3, 18); }
      if (z - x > 30) { const tw = g.measureText(nm).width; g.save(); g.beginPath(); g.rect(x, y, z - x - 3, 20); g.clip(); g.fillStyle = on(c); g.textAlign = 'left'; g.fillText(tw + 12 > z - x ? nm.split(' ').map((v, i) => i ? v[0] + '.' : v).join(' ') : nm, x + 6, y + 11); g.restore(); }
    }
    if (deadFrom !== null) bar(24, 20, Math.min(deadFrom, cur()), Math.max(deadFrom, cur()), '#ff8a7088');
  } else { g.textAlign = 'left'; g.fillStyle = '#a9afa2'; g.fillText(busy ? 'La frise se remplira à la fin de l\'analyse.' : 'Lancez l\'analyse pour remplir la frise.', LX, 60); }
  const x = X(vid.currentTime); if (x >= LX - 1 && x < w) { g.fillStyle = '#fff'; g.fillRect(x - 1, 0, 2, h); }
}
const span = () => P ? [timeOf(-.5), timeOf(P.n - .5)] : [0, vid.duration || 1];
{ let dn = false; const f = e => { if (busy) return; const r = tl.getBoundingClientRect(), [a, b] = span(), t = a + (e.clientX - r.left - LX) / (r.width - LX - 12) * (b - a); if (P) go(Math.round((t - P.t0) * P.fps)); else vid.currentTime = Math.max(0, Math.min(vid.duration - .01, t)); }; tl.onpointerdown = e => { if (P && !busy) { const r = tl.getBoundingClientRect(), y = e.clientY - r.top, k = y >= 116 && y < 136 ? 0 : y >= 140 && y < 160 ? 1 : -1; if (k >= 0) { const [a, b] = span(), i = Math.round((a + (e.clientX - r.left - LX) / (r.width - LX - 12) * (b - a) - P.t0) * P.fps), q = R.ph.find(z => z.team === k && i >= z.s && i <= z.e); phTeam = k; if (q) { phSel = q; if (tab !== 'ph') setTab('ph'); else panePh(); } } } dn = true; vid.pause(); tl.setPointerCapture(e.pointerId); f(e); }; tl.onpointermove = e => dn && f(e); tl.onpointerup = tl.onpointercancel = () => dn = false; }

// ---------- Caméra réelle et terrain 3D ----------
const V = { mode: 'tribune', follow: 'fixe', az: 0, el: .6, tx: 52, ty: 34, zoom: 1 }; let sig3 = '';
$('ang').innerHTML = G3.ANGLES.map(a => `<option value="${a[0]}"${a[0] === V.mode ? ' selected' : ''}>${a[1]}</option>`).join('');
function camInfo() { // pose de la caméra à chaque image, lissée, et trajectoires de la caméra virtuelle
  const ps = R.Hs.map(H => H ? K.pose(H, W, Hh) : null); let a = 0; R.cam = Array(P.n).fill(null); R.kind = '';
  while (a < P.n) { let b = a + 1; while (b < P.n && !P.cuts[b]) b++; const q = ps.slice(a, b).filter(Boolean); if (q.length) { const md = f => { const s = q.map(f).sort((x, y) => x - y); return s[s.length >> 1]; }, Cc = [0, 1, 2].map(k => md(p => p.C[k])); for (let i = a; i < b; i++) { let s = 0, n = 0; for (let j = Math.max(a, i - 3); j <= Math.min(b - 1, i + 3); j++) if (ps[j]) { s += ps[j].fov; n++; } if (n && R.Hs[i]) R.cam[i] = { ...(ps[i] || {}), C: Cc, fov: s / n, ps: ps[i] }; } } a = b; }
  const fv = R.cam.filter(Boolean).map(c => c.fov); R.wide = Math.max(...fv, 1); const cuts = P.cuts.filter(Boolean).length, pan = P.cam.reduce((s, m) => s + Math.abs(m[2]), 0) / P.n, zr = fv.length ? Math.tan(R.wide / 2 * Math.PI / 180) / Math.tan(Math.min(...fv) / 2 * Math.PI / 180) : 1;
  R.kind = cuts ? `Caméra TV, ${cuts + 1} plans` : pan < .4 && zr < 1.06 ? 'Caméra fixe' : zr > 1.12 ? `Caméra qui suit le jeu et zoome (jusqu'à ×${nf(zr, 1)})` : 'Caméra qui suit le jeu';
  R.fBall = smoothPath(R.ballField); R.fImg = smoothPath(R.path); R.fSel = null;
}
function smoothPath(p) { const n = p.length, o = p.slice(), kn = [...p.keys()].filter(i => p[i]); if (!kn.length) return null; for (let i = 0, k = 0; i < n; i++) { if (p[i]) continue; while (k < kn.length - 1 && kn[k + 1] < i) k++; const a = kn[k], b = kn[Math.min(kn.length - 1, k + 1)]; o[i] = i <= a ? p[a] : i >= b ? p[b] : [0, 1].map(j => p[a][j] + (p[b][j] - p[a][j]) * (i - a) / (b - a)); } const s = P.fps * .55, r = Math.ceil(s * 2.6); return o.map((_, i) => { let x = 0, y = 0, w = 0; for (let j = Math.max(0, i - r); j <= Math.min(n - 1, i + r); j++) { const g = Math.exp(-((i - j) ** 2) / (2 * s * s)); x += o[j][0] * g; y += o[j][1] * g; w += g; } return [x / w, y / w]; }); }
const lerpA = (a, s) => { if (!a) return null; const i = Math.max(0, Math.min(a.length - 1, Math.floor(s))), q = a[i], z = a[i + 1], u = s - i; return q && z ? [q[0] + (z[0] - q[0]) * u, q[1] + (z[1] - q[1]) * u] : q || z; };
const selPaths = () => { if (R.fSel?.id !== sel) R.fSel = { id: sel, f: sel && R.field.get(sel)?.some(Boolean) ? smoothPath(R.field.get(sel)) : null, m: sel && R.pos.get(sel)?.b.some(Boolean) ? smoothPath(R.pos.get(sel).b.map(b => b && [b[0] + b[2] / 2, b[1] + b[3] / 2])) : null }; return R.fSel; };
function state3(t) { const s = Math.max(0, Math.min(P.n - 1.001, (t - P.t0) * P.fps)), i = Math.round(s), pl3 = []; for (const r of R.rows) { const p = r.p, f = R.field.get(p.id), a = f[Math.floor(s)] && f[Math.floor(s) + 1] ? lerpA(f, s) : f[i]; if (!a || p.team === 2 && (a[0] < 0 || a[1] < 0 || a[0] > M.L || a[1] > M.l)) continue; const v = r.speed?.[i] > 0 ? r.speed[i] / 3.6 : 0; pl3.push({ x: a[0], y: a[1], color: colOf(p), num: String(p.num), label: p.team === 2 ? '' : p.id === sel && p.name ? p.name : String(p.num), sel: p.id === sel, v, phase: s / P.fps * (6 + v) + p.id }); }
  const cam = R.cam[i], tr = []; for (let j = Math.max(0, i - Math.round(P.fps * 1.2)); j <= i; j++) if (R.ballField[j]) tr.push(R.ballField[j]); return { M, players: pl3, ball: lerpA(R.ballField, s), trail: tr, H: R.Hs[i], ps: cam?.ps || cam, C: cam?.C, fov: cam?.fov, W, Hh, i, target: V.follow === 'ballon' ? lerpA(R.fBall, s) : V.follow === 'joueur' ? lerpA(selPaths().f, s) : null }; }
function draw3() {
  if ($('duo').dataset.m === 'v') return; const c = $('c3'), r = c.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1), w = Math.round(r.width * d), h = Math.round(r.height * d); if (!w || !h) return; const t = shown(), sg = [w, h, t, P && R?.stamp, sel, V.mode, V.follow, V.az, V.el, V.tx, V.ty, V.zoom].join(); if (sg === sig3) return; sig3 = sg; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const S = P && R?.cal ? state3(t) : { M, players: [], ball: null, trail: [], W, Hh }; G3.draw(c.getContext('2d'), w, h, V, { ...S, px: d }); $('sc-inf').textContent = S.ps ? camText(S) : S.i !== undefined ? P.off?.[S.i] ? 'Gros plan : pas de vue du terrain' : 'Ce plan n\'est pas calé' : '';
}
const camText = S => `Caméra réelle : zoom ×${nf(Math.tan(R.wide / 2 * Math.PI / 180) / Math.tan(S.fov / 2 * Math.PI / 180), 1)}, champ ${nf(S.fov)}°, hauteur ${nf(S.C[2])} m`;
$('ang').onchange = e => { V.mode = e.target.value; V.zoom = 1; }; $('fol').onchange = e => { V.follow = e.target.value; if (V.follow === 'joueur' && !sel) toast('Sélectionnez un joueur sur la vidéo ou dans la liste.'); };
{ const c = $('c3'); let d = null; c.onpointerdown = e => { d = { x: e.clientX, y: e.clientY, az: V.az, el: V.el, tx: V.tx, ty: V.ty, pan: e.shiftKey || e.button === 2 }; c.setPointerCapture(e.pointerId); }; c.oncontextmenu = e => e.preventDefault(); c.onpointermove = e => { if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; if (Math.hypot(dx, dy) < 4) return; if (V.mode !== 'libre') { V.mode = 'libre'; $('ang').value = 'libre'; V.zoom = 1; } if (d.pan) { const k = .12 / V.zoom; V.tx = d.tx - (dx * Math.cos(V.az) + dy * Math.sin(V.az)) * k; V.ty = d.ty - (dy * Math.cos(V.az) - dx * Math.sin(V.az)) * k; } else { V.az = d.az - dx * .006; V.el = Math.max(.08, Math.min(1.53, d.el + dy * .005)); } }; c.onpointerup = c.onpointercancel = () => d = null; c.addEventListener('wheel', e => { e.preventDefault(); V.zoom = Math.max(.4, Math.min(8, V.zoom * Math.exp(-e.deltaY * .002))); }, { passive: false }); }
$('duo-s').querySelectorAll('button').forEach(b => b.onclick = () => { $('duo').dataset.m = b.dataset.m; $('duo-s').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); sig3 = ''; });
let frameAuto = false; $('z-auto').onclick = () => { if (!P) return; frameAuto = !frameAuto; $('z-auto').setAttribute('aria-pressed', frameAuto); if (frameAuto && Z.k < 1.5) Z.k = 2; if (!frameAuto) $('z-1').click(); $('z-1').textContent = Math.round(Z.k * 100) + ' %'; };
const framing = t => lerpA(sel && selPaths().m || R.fImg, Math.max(0, Math.min(P.n - 1.001, (t - P.t0) * P.fps)));
const lastAct = i => { let o = null; for (const a of R.A) { if (a.i > i) break; if (i - a.i <= P.fps * 1.6) if (!o || Object.keys(TYPES).indexOf(a.type) <= Object.keys(TYPES).indexOf(o.type) || a.i - o.i > P.fps * .5) o = a; } return o; };
function liveNow() { const L = $('live'); L.hidden = !P; $('sc-no').hidden = !P || busy || R.cal; if (!P) { $('act').textContent = ''; return; } $('sc-msg').textContent = 'Le terrain 3D a besoin des lignes du terrain pour placer la caméra et les joueurs.';
  const i = cur(), a = lastAct(i), st = [0, 0]; for (let j = 0; j <= i; j++) if (R.own[j] >= 0) st[R.own[j]]++; const s = st[0] + st[1], p = s ? Math.round(st[0] / s * 100) : 0, n = (q, t) => q.filter(x => x.team === t && x.i <= i).length, dot = t => `<i style="display:inline-block;width:11px;height:11px;border-radius:50%;background:${P.teams[t].color};margin-right:6px"></i>`, cs = R.seqs.find(q => i >= q.s && i <= q.e), np = cs ? R.passes.filter(q => q.team === cs.team && q.j >= cs.s && q.j <= i).length : 0, sqn = cs ? `${np} passe${np > 1 ? 's' : ''} dans la séquence` : '', two = q => `<b class="num">${dot(0)}${n(q, 0)}&ensp;${dot(1)}${n(q, 1)}</b>`, ow = R.own[i];
  $('act').innerHTML = a ? `<span style="color:${P.teams[a.team].color}">${esc(nameOf(pl(a.pid)))}</span> ${TYPES[a.type].toLowerCase()}` : '';
  L.innerHTML = `<div><span class="sm dim">Possession jusqu'ici</span><b class="num">${s ? `${p} %&ensp;–&ensp;${100 - p} %` : '–'}</b>${s ? `<div class="poss"><span style="width:${p}%;background:${P.teams[0].color}"></span><span style="width:${100 - p}%;background:${P.teams[1].color}"></span></div>` : ''}</div><div><span class="sm dim">Passes</span>${two(R.passes)}</div><div><span class="sm dim">Récupérations</span>${two(R.changes)}</div><div><span class="sm dim">Ballon</span><b>${ow >= 0 ? dot(ow) + esc(P.teams[ow].name) : 'Pas en jeu'}</b>${sqn ? `<span class="sm dim">${sqn}</span>` : ''}</div><div><span class="sm dim">Phases</span>${phAt(i).map((q, t) => `<span class="sm">${dot(t)}${q ? esc(phInfo(q.type)[0]) : '–'}</span>`).join('')}</div>`; }

// ---------- Interaction sur l'image ----------
function zoom(f, at) { const o = fit(), k = Math.max(1, Math.min(10, Z.k * f)); at ||= [W / 2 - Z.x / Z.k, Hh / 2 - Z.y / Z.k]; const sx = (at[0] - W / 2) * Z.k + Z.x, sy = (at[1] - Hh / 2) * Z.k + Z.y; Z = { k, x: sx - (at[0] - W / 2) * k, y: sy - (at[1] - Hh / 2) * k }; $('z-1').textContent = Math.round(k * 100) + ' %'; }
$('z-in').onclick = () => zoom(1.5); $('z-out').onclick = () => zoom(1 / 1.5); $('z-1').onclick = () => { Z = { k: 1, x: 0, y: 0 }; $('z-1').textContent = '100 %'; };
cv.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0025)), toImg(e)); }, { passive: false });
let drag = null;
cv.onpointerdown = e => {
  const p = toImg(e), f = fit(); drag = { x: e.clientX, y: e.clientY, zx: Z.x, zy: Z.y, moved: false }; cv.setPointerCapture(e.pointerId);
  if (tab === 'te' && !mode && P && vid.paused) { const h = keyCal()?.pts.find(a => Math.hypot(a[1] - p[0], a[2] - p[1]) * f.k / f.d < 14); if (h) drag.lm = h[0]; }
};
cv.onpointermove = e => {
  if (!drag) return; if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) drag.moved = true; if (!drag.moved) return;
  if (drag.lm) { const p = toImg(e), k = keyCal(); if (!drag.saved) { drag.saved = true; drag.pts = JSON.stringify(k.pts); } const a = k.pts.find(q => q[0] === drag.lm); a[1] = p[0]; a[2] = p[1]; return; }
  const f = fit(); Z.x = drag.zx + (e.clientX - drag.x) * f.d / f.b; Z.y = drag.zy + (e.clientY - drag.y) * f.d / f.b;
};
cv.onpointerup = e => {
  const d = drag; drag = null; if (!d) return;
  if (d.lm && d.moved) { const k = keyCal(), nw = k.pts; k.pts = JSON.parse(d.pts); edit('cal', () => { keyCal().pts = nw; }); return; }
  if (!d.moved) click(toImg(e));
};
cv.onpointercancel = () => drag = null;
function click([x, y]) {
  if (busy || !P) return; if (!vid.paused && mode && mode !== 'who') { vid.pause(); }
  const i = cur(); if (x < 0 || y < 0 || x > W || y > Hh) return;
  if (mode === 'ball') { edit('ball', () => { P.ballKeys = { ...P.ballKeys, [i]: [+x.toFixed(1), +y.toFixed(1)] }; }); go(i + 1); return; }
  if (mode?.startsWith('lm:')) {
    const id = mode.slice(3); vid.currentTime = timeOf(i) + .001; edit('cal', () => { let k = P.calib.find(c => c.i === i); if (k?.H) { P.calib = P.calib.filter(c => c !== k); k = null; } if (!k) P.calib.push(k = { i, pts: [] }); k.pts = k.pts.filter(a => a[0] !== id); k.pts.push([id, +x.toFixed(1), +y.toFixed(1)]); }); setMode(null); return;
  }
  if (mode?.startsWith('place:')) { const id = +mode.slice(6), o = R.pos.get(id)?.b, near = o?.[i] || o?.slice(Math.max(0, i - 8), i + 9).find(Boolean), h = near?.[3] || P.hAt(i), w = near?.[2] || h * .42; edit('pos', () => { P.manual[id] = { ...P.manual[id], [i]: [x - w / 2, y - h, w, h, 1] }; }); go(i + Math.max(1, Math.round(P.fps / 4))); return; }
  let b = null, bd = 1e9; for (const p of P.players) { const q = R.pos.get(p.id).b[i]; if (!q) continue; const m = Math.max(4, q[3] * .15); if (x > q[0] - m && x < q[0] + q[2] + m && y > q[1] - m && y < q[1] + q[3] + m * 2.5) { const d = Math.hypot(x - q[0] - q[2] / 2, (y - q[1] - q[3] / 2) * .5) + (p.team === 2 ? 5 : 0); if (d < bd) { bd = d; b = p.id; } } }
  if (mode === 'who') { const p = pl(b); if (!p) return; if (p.team > 1) return toast('Ce joueur est classé « Autre ». Rattachez-le d\'abord à une équipe.'); const w = Math.round(P.fps * .4); edit('ev', () => { P.edits = P.edits.filter(e => !(e.op === 'add' && Math.abs(e.i - i) <= w) && !(e.op === 'del' && e.pid === b && i >= (e.s ?? e.i) - w && i <= (e.e ?? e.i) + w) && !(e.op === 'team' && e.team !== p.team && i >= e.s && i <= e.e)); P.edits.push({ op: 'add', pid: b, i }); sel = b; }); toast(`${nameOf(p)} a le ballon.`); return; }
  if (mode === 'merge') { if (b && b !== sel) merge(sel, b); setMode(null); return; }
  if (tab !== 'te') pick(b);
}
function pick(id, quiet) { sel = id; if (id && !quiet && tab !== 'jo') setTab('jo'); else render(); $('p-jo').scrollTop = 0; }
const HINT = { who: 'Cliquez sur le joueur qui a le ballon, à chaque changement de porteur. Vous pouvez laisser la vidéo tourner au ralenti. Échap pour finir.', ball: 'Cliquez sur le ballon : l\'image avance toute seule. Zoomez avec la molette. Échap pour finir.', merge: 'Cliquez sur l\'autre joueur : c\'est la même personne. Échap pour annuler.' };
function setMode(m) { mode = mode === m ? null : m; if (mode === 'who' && P) { vid.playbackRate = .5; $('rate').value = '.5'; } if (mode) { vid.pause(); if (P) go(cur()); } cv.style.cursor = mode ? 'crosshair' : 'default'; $('m-ball').setAttribute('aria-pressed', mode === 'ball'); $('hint').textContent = !mode ? '' : HINT[mode] || (mode.startsWith('lm:') ? `Cliquez sur la vidéo : ${M.lm.find(l => l.id === mode.slice(3)).n.toLowerCase()}. Échap pour annuler.` : `Cliquez aux pieds de ${nameOf(pl(+mode.slice(6)))} : l'image avance, les positions entre deux clics sont complétées. Échap pour finir.`); if (tab === 'te') teNow(); }
$('m-ball').onclick = () => { if (P) setMode('ball'); };
$('m-touch').onclick = addTouch; function addTouch() { if (!P) return; const p = pl(sel); if (!p || p.team > 1) { toast('Sélectionnez d\'abord un joueur sur la vidéo.'); return; } const i = cur(); edit('ev', () => P.edits.push({ op: 'add', pid: sel, i })); toast(`Touche ajoutée : ${nameOf(p)}.`); }
$('m-dead').onclick = dead; function dead() {
  if (!P) return; const i = cur(); if (deadFrom === null) { const k = P.dead.findIndex(([a, b]) => i >= a && i <= b); if (k >= 0) { edit('ev', () => P.dead.splice(k, 1)); toast('Arrêt de jeu retiré.'); return; } deadFrom = i; $('m-dead').textContent = 'Reprise du jeu'; return; }
  const a = Math.min(deadFrom, i), b = Math.max(deadFrom, i); deadFrom = null; $('m-dead').textContent = 'Arrêt de jeu'; if (b > a) edit('ev', () => P.dead.push([a, b]));
}
addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (tag && P) { endTag(cur()); if (tab === 'ph') panePh(); } if (!$('dlg').hidden && !rec) return closeDlg(); $('exp').hidden = true; $('exp-b').setAttribute('aria-expanded', false); setMode(null); return; }
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || !$('dlg').hidden || $('seq').hidden || busy) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return doUndo(); } if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = { ' ': toggle, ArrowLeft: () => step(e.shiftKey ? -(P?.fps || 8) : -1), ArrowRight: () => step(e.shiftKey ? (P?.fps || 8) : 1), b: () => P && setMode('ball'), t: addTouch, s: dead }[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (k) { e.preventDefault(); if (e.key === ' ') document.activeElement?.blur?.(); k(); }
});

// ---------- Corrections sur les joueurs ----------
function cutAt(id, i) { return P.tracks.flatMap(t => { if (t.pid !== id || t.s >= i || t.s + t.b.length <= i) return [t]; const a = t.b.slice(0, i - t.s), b = t.b.slice(i - t.s); return [{ s: t.s, pid: id, b: a }, { s: i, pid: id, b }]; }); }
const newId = () => Math.max(0, ...P.players.map(p => p.id)) + 1, nextNum = t => { const u = new Set(P.players.filter(p => p.team === t).map(p => +p.num)); let k = 1; while (u.has(k)) k++; return k; };
function merge(a, b) { edit('pos', () => { P.tracks = P.tracks.map(t => t.pid === b ? { ...t, pid: a } : t); if (P.manual[b]) { P.manual[a] = { ...P.manual[b], ...P.manual[a] }; delete P.manual[b]; } P.edits = P.edits.map(e => e.pid === b ? { ...e, pid: a } : e); P.players = P.players.filter(p => p.id !== b); sel = a; }); toast('Joueurs réunis.'); }
function moveManual(from, to, i) { const A = P.manual[from] || {}, keep = {}, mv = {}; for (const [k, v] of Object.entries(A)) (+k >= i ? mv : keep)[k] = v; return [keep, mv]; }
function split(id, at, cb) { const i = at ?? cur(), p = pl(id); edit('pos', () => { P.tracks = cutAt(id, i); const n = newId(); P.players.push({ id: n, num: nextNum(p.team), name: '', team: p.team }); cb?.(n); P.tracks = P.tracks.map(t => t.pid === id && t.s >= i ? { ...t, pid: n } : t); const [k, m] = moveManual(id, n, i); P.manual[id] = k; P.manual[n] = m; P.edits = P.edits.map(e => e.pid === id && e.i >= i ? { ...e, pid: n } : e); sel = n; }); toast('Joueur séparé à partir de cette image.'); }
function swap(a, b) { const i = cur(); edit('pos', () => { P.tracks = cutAt(a, i); P.tracks = cutAt(b, i); P.tracks = P.tracks.map(t => t.s < i ? t : t.pid === a ? { ...t, pid: b } : t.pid === b ? { ...t, pid: a } : t); const [ka, ma] = moveManual(a, b, i), [kb, mb] = moveManual(b, a, i); P.manual[a] = { ...ka, ...mb }; P.manual[b] = { ...kb, ...ma }; P.edits = P.edits.map(e => e.i < i ? e : e.pid === a ? { ...e, pid: b } : e.pid === b ? { ...e, pid: a } : e); }); toast('Identités échangées à partir de cette image.'); }
function suggestions(id) {
  const p = pl(id), o = R.pos.get(id), first = o.k.findIndex(Boolean); let last = -1; o.k.forEach((v, i) => v && (last = i)); if (first < 0) return []; const out = [];
  for (const q of P.players) { if (q.id === id || q.team !== p.team) continue; const r = R.pos.get(q.id), a = r.k.findIndex(Boolean); if (a < 0) continue; let z = -1, ov = 0; r.k.forEach((v, i) => { if (v) { z = i; if (o.k[i]) ov++; } }); if (ov > 1) continue;
    for (const [e, s, A, B, txt] of [[last, a, o, r, 'réapparaît'], [z, first, r, o, 'était là']]) { const g = s - e; if (g < 0 || g > P.fps * 8 || P.cuts.slice(e + 1, s + 1).some(Boolean)) continue; const x = C.warp(P.cam, e, s, ...C.foot(A.b[e])), y = C.foot(B.b[s]), d = Math.hypot(x[0] - y[0], (x[1] - y[1]) * 1.6) / P.hAt(s) * 1.8; if (d < 5 + g / P.fps * 5) out.push([d + g / P.fps, q, g / P.fps, txt]); } }
  return out.sort((a, b) => a[0] - b[0]).slice(0, 3);
}
const opts = (f, s) => P.players.filter(f).sort((a, b) => a.team - b.team || a.num - b.num).map(p => `<option value="${p.id}"${p.id === s ? ' selected' : ''}>${esc(nameOf(p))}${p.team < 2 ? ' (' + esc(P.teams[p.team].name) + ')' : ''}</option>`).join('');
const shirt = p => `<span class="sh" style="background:${colOf(p)};color:${on(colOf(p))}">${esc(p.num)}</span>`;
function paneJo() {
  MT.panel();
  if (!P) { $('insp').hidden = true; $('roster').innerHTML = '<p class="dim">Les joueurs apparaîtront ici après l\'analyse.</p>'; return; }
  const p = pl(sel); $('insp').hidden = !p;
  if (p) {
    const r = R.rows.find(q => q.p.id === p.id), sg = suggestions(p.id);
    $('insp').innerHTML = `<div class="row">${shirt(p)}<h2 class="sp">${esc(nameOf(p))}</h2><button class="txt" data-a="close" aria-label="Fermer">Fermer</button></div>
      <div style="display:grid;grid-template-columns:64px 1fr;gap:8px"><label class="lab sm">Numéro<input id="i-num" value="${esc(p.num)}"></label><label class="lab sm">Nom<input id="i-name" value="${esc(p.name)}" placeholder="${esc(nameOf({ ...p, name: '' }))}"></label></div>
      <label class="lab sm">Équipe<select id="i-team">${[P.teams[0].name, P.teams[1].name, 'Autre (arbitre, banc…)'].map((n, k) => `<option value="${k}"${k === p.team ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
      <p class="sm">${p.team < 2 ? `${r.touches} ballon${r.touches > 1 ? 's' : ''} touché${r.touches > 1 ? 's' : ''}, ` : ''}suivi ${nf(r.seen, 1)} s${r.dist !== null ? `, ${nf(r.dist)} m parcourus, max ${nf(r.vmax, 1)} km/h, ${r.nspr} sprint${r.nspr > 1 ? 's' : ''}` : ''}</p>
      ${sg.length ? `<div class="lab"><span class="sm dim">Sans doute la même personne :</span>${sg.map(s => `<button data-a="merge" data-id="${s[1].id}" style="text-align:left;background:#444a3f">Réunir avec ${esc(nameOf(s[1]))} <span class="dim sm">${s[3]} ${nf(s[2], 1)} s ${s[3] === 'réapparaît' ? 'après' : 'avant'}</span></button>`).join('')}</div>` : ''}
      ${MT.inspect(p)}
      <div class="row wrap"><button data-a="pick" style="background:#444a3f">Réunir avec…</button><button data-a="split" style="background:#444a3f">Séparer ici</button><button data-a="place" style="background:#444a3f">Suivre à la main</button><button data-a="del" style="background:#444a3f">Supprimer</button></div>
      <label class="lab sm">Identités inversées à partir d'ici ?<select id="i-swap"><option value="">Échanger avec…</option>${opts(q => q.id !== p.id)}</select></label>`;
    const I = $('insp'); I.querySelectorAll('[data-a]').forEach(b => b.onclick = () => ({ close: () => pick(null), merge: () => merge(p.id, +b.dataset.id), pick: () => setMode('merge'), split: () => split(p.id), place: () => setMode('place:' + p.id), del: () => edit('pos', () => { P.players = P.players.filter(q => q.id !== p.id); P.tracks = P.tracks.filter(t => t.pid !== p.id); delete P.manual[p.id]; sel = null; }) })[b.dataset.a]());
    const un = I.querySelector('[data-unref]'); if (un) un.onclick = () => MT.unref(p.id);
    $('i-num').onchange = e => { const v = e.target.value.trim().slice(0, 4); if (v) edit('ev', () => pl(p.id).num = v); }; $('i-name').onchange = e => edit('ev', () => pl(p.id).name = e.target.value.trim().slice(0, 40)); $('i-team').onchange = e => edit('ev', () => { const q = pl(p.id); q.team = +e.target.value; }); $('i-swap').onchange = e => e.target.value && swap(p.id, +e.target.value);
  }
  const grp = [0, 1, 2].map(t => R.rows.filter(r => r.p.team === t).sort((a, b) => b.seen - a.seen)), dur = P.n / P.fps, small = r => r.seen < Math.min(3, dur * .2) && !r.p.name && r.p.id !== sel;
  $('roster').innerHTML = grp.map((g, t) => { const vis = g.filter(r => showFrag || !small(r)), hid = g.length - vis.length; return `<div style="display:grid;gap:4px">${t < 2 ? `<div class="team"><input type="color" value="${P.teams[t].color}" data-c="${t}" aria-label="Couleur"><input value="${esc(P.teams[t].name)}" data-n="${t}" aria-label="Nom de l'équipe"><button data-d="${t}" title="Sens d'attaque sur le schéma">Attaque ${(P.teams[t].dir ?? (t ? -1 : 1)) > 0 ? '→' : '←'}</button></div>` : '<h3>Autres : arbitres, banc, gardiens à classer</h3>'}${vis.map(r => `<button class="pl" data-p="${r.p.id}" aria-pressed="${r.p.id === sel}">${shirt(r.p)}<span>${esc(nameOf(r.p))}</span><span class="dim sm num">${t < 2 ? r.touches + ' ballon' + (r.touches > 1 ? 's' : '') : nf(r.seen, 1) + ' s'}</span></button>`).join('')}${hid ? `<button class="txt sm" data-f style="justify-self:start">${hid} suivi${hid > 1 ? 's' : ''} très court${hid > 1 ? 's' : ''}, afficher</button>` : ''}</div>`; }).join('') + `<button id="add-p">Ajouter un joueur</button>${showFrag ? '<button class="txt sm" data-f>Masquer les suivis très courts</button>' : ''}`;
  const q = s => $('roster').querySelectorAll(s); q('[data-p]').forEach(b => b.onclick = () => { const id = +b.dataset.p; pick(id === sel ? null : id); const k = R.pos.get(id)?.k; if (sel && k && !k[cur()]) { const f = k.findIndex(Boolean); if (f >= 0) { vid.pause(); go(f); } } });
  q('[data-f]').forEach(b => b.onclick = () => { showFrag = !showFrag; paneJo(); }); q('[data-c]').forEach(b => b.onchange = () => edit('ev', () => P.teams[b.dataset.c].color = b.value)); q('[data-n]').forEach(b => b.onchange = () => b.value.trim() && edit('ev', () => P.teams[b.dataset.n].name = b.value.trim().slice(0, 40))); q('[data-d]').forEach(b => b.onclick = () => edit('ev', () => { const t = +b.dataset.d, d = P.teams[t].dir ?? (t ? -1 : 1); P.teams[t].dir = -d; P.teams[1 - t].dir = d; }));
  $('add-p').onclick = () => { let id; edit('pos', () => { id = newId(); P.players.push({ id, num: nextNum(0), name: '', team: 0 }); sel = id; }); setMode('place:' + id); };
}

// ---------- Ballon ----------
const holes = () => { const o = []; let s = -1; for (let i = 0; i <= P.n; i++) { const e = i < P.n && !P.off?.[i] && !R.path[i] && P.ballKeys[i] !== 0 && !P.dead.some(([a, b]) => i >= a && i <= b); if (e && s < 0) s = i; if (!e && s >= 0) { if (i - s > P.fps * .4) o.push([s, i - 1]); s = -1; } } return o; };
function paneBa() {
  if (!P) { $('p-ba').innerHTML = '<p class="dim">Le suivi du ballon apparaîtra ici après l\'analyse.</p>'; return; }
  const h = holes(), ab = h.reduce((s, [a, b]) => s + b - a + 1, 0) / P.fps;
  $('p-ba').innerHTML = `<h2>Ballon</h2><p id="ba-now" class="sm"></p><div class="row wrap"><button id="ba-pl">Placer le ballon</button><button id="ba-no">Invisible ici</button><button id="ba-rm">Retirer ma correction</button></div>
    <p class="sm">${h.length ? `Ballon introuvable pendant ${nf(ab, 1)} s, en ${h.length} passage${h.length > 1 ? 's' : ''}.` : 'Le ballon est suivi sur toute la séquence.'}</p>${h.length ? '<button id="ba-next" class="go">Aller au prochain passage sans ballon</button>' : ''}
    <label class="lab sm">Distance maximale entre un joueur et le ballon qu'il joue : <b id="ba-rv">${nf(P.radius, 1)} m</b><input type="range" id="ba-r" min="0.6" max="2.5" step="0.1" value="${P.radius}"></label>`;
  $('ba-pl').onclick = () => setMode('ball'); $('ba-no').onclick = () => { const i = cur(); edit('ball', () => P.ballKeys = { ...P.ballKeys, [i]: 0 }); go(i + 1); }; $('ba-rm').onclick = () => { const i = cur(); if (i in P.ballKeys) edit('ball', () => { const k = { ...P.ballKeys }; delete k[i]; P.ballKeys = k; }); else toast('Aucune correction du ballon sur cette image.'); };
  if (h.length) $('ba-next').onclick = () => { const i = cur(), n = holes().find(q => q[0] > i) || holes()[0]; go(n[0]); if (mode !== 'ball') setMode('ball'); };
  $('ba-r').oninput = e => $('ba-rv').textContent = nf(e.target.value, 1) + ' m'; $('ba-r').onchange = e => edit('ev', () => P.radius = +e.target.value);
  baNow();
}
function baNow() { const e = $('ba-now'); if (!e || !P) return; const i = cur(), b = R.path[i]; e.textContent = i in P.ballKeys ? (P.ballKeys[i] ? 'Sur cette image : placé par vous.' : 'Sur cette image : marqué invisible.') : !b ? 'Sur cette image : introuvable.' : b[2] === 1 ? 'Sur cette image : détecté.' : 'Sur cette image : estimé entre deux détections.'; }

// ---------- Passes et séquences ----------
let chip = null;
const passStat = t => { const ok = R.passes.filter(p => p.team === t).length, ko = R.A.filter(a => a.type === 'ratee' && a.team === t).length; return [ok, ok + ko]; };
const overlapEdit = (s, e) => P.edits = P.edits.filter(q => q.op === 'team' ? q.e < s || q.s > e : (q.op === 'add' ? q.i : (q.s ?? q.i)) < s || (q.op === 'add' ? q.i : (q.e ?? q.i)) > e);
function panePa() {
  if (!P) { $('p-pa').innerHTML = '<p class="dim">Les passes apparaîtront ici après l\'analyse.</p>'; return; }
  const S = R.seqs, st = [0, 1].map(passStat); if (chip && !R.live.some(t => t.pid === chip.pid && Math.abs(t.m - chip.m) < 3)) chip = null;
  $('p-pa').innerHTML = `<h2>Passes</h2><div class="kv">${[0, 1].map(t => `<span class="row" style="gap:7px"><i style="width:12px;height:12px;border-radius:50%;background:${P.teams[t].color}"></i>${esc(P.teams[t].name)}</span><b>${st[t][0]} réussie${st[t][0] > 1 ? 's' : ''} sur ${st[t][1]}</b>`).join('')}</div>
    <button id="pa-who" aria-pressed="${mode === 'who'}">Corriger au clic sur la vidéo</button><p class="sm dim">Une erreur ? Touchez un joueur dans une séquence pour le remplacer ou le retirer. Ou corrigez au clic : à chaque clic, le joueur désigné a le ballon à cet instant, et le reste se recalcule.</p>
    <h2>${S.length} séquence${S.length > 1 ? 's' : ''} de possession</h2>${S.map((q, k) => `<div class="sq"><div class="row"><button class="txt num" data-go="${q.s}" style="padding-left:0">${tc(timeOf(q.s))}</button><b class="sp">${esc(P.teams[q.team].name)}</b><span class="num">${q.passes} passe${q.passes > 1 ? 's' : ''}</span></div>
      <div class="chain">${q.T.map((t, j) => `${j ? `<i>${q.T[j - 1].pid === t.pid ? '·' : '→'}</i>` : ''}<button data-c="${t.pid},${t.m},${t.s},${t.e}" aria-pressed="${!!chip && chip.pid === t.pid && Math.abs(chip.m - t.m) < 3}" title="${esc(nameOf(pl(t.pid)))}, ${tc(timeOf(t.m))}">${shirt(pl(t.pid))}</button>`).join('')}</div>
      ${chip && q.T.some(t => t.pid === chip.pid && Math.abs(chip.m - t.m) < 3) ? `<div class="row"><select id="pa-pl" aria-label="Joueur qui a le ballon">${opts(p => p.team < 2 && (p.id === chip.pid || R.pos.get(p.id).b[chip.m]), chip.pid)}</select><button id="pa-rm" style="background:#444a3f;flex:none">Retirer</button></div>` : ''}
      <div class="row"><span class="dim sm sp num">${nf((q.e - q.s + 1) / P.fps, 1)} s</span><button class="txt sm" data-sw="${k}">Donner à ${esc(P.teams[1 - q.team].name)}</button></div></div>`).join('') || '<p class="sm dim">Aucune séquence : vérifiez le suivi du ballon.</p>'}`;
  const q = a => $('p-pa').querySelectorAll(a); $('pa-who').onclick = () => { setMode('who'); panePa(); };
  q('[data-go]').forEach(b => b.onclick = () => { vid.pause(); go(+b.dataset.go); });
  q('[data-c]').forEach(b => b.onclick = () => { const [pid, m, s, e] = b.dataset.c.split(',').map(Number); chip = chip && chip.pid === pid && chip.m === m ? null : { pid, m, s, e }; vid.pause(); go(m); pick(pid, true); });
  q('[data-sw]').forEach(b => b.onclick = () => { const z = S[b.dataset.sw]; edit('ev', () => { overlapEdit(z.s, z.e); P.edits.push({ op: 'team', team: 1 - z.team, s: z.s, e: z.e }); }); toast(`Séquence attribuée à ${P.teams[1 - z.team].name}.`); });
  if ($('pa-pl')) { const c = chip, w = Math.round(P.fps * .35), clear = () => { overlapEdit(Math.max(0, c.s - w), c.e + w); P.edits.push({ op: 'del', pid: c.pid, i: c.m, s: c.s, e: c.e }); }; $('pa-pl').onchange = e => { const id = +e.target.value; chip = { ...c, pid: id }; edit('ev', () => { clear(); P.edits.push({ op: 'add', pid: id, i: c.m }); }); }; $('pa-rm').onclick = () => { chip = null; edit('ev', () => { clear(); P.edits[P.edits.length - 1].all = true; }); }; }
}

// ---------- Phases de jeu ----------
let tag = null, phSel = null, phTeam = 0;
const phInfo = k => PH[k] || [(P.types || []).find(t => t.id === k)?.n || 'Phase', '#c9ccc2'];
const phEdit = f => edit('ev', () => { P.phases = f(R.ph.map(q => ({ ...q }))); });
function tagPhase(type) { // un clic ouvre la phase à l'instant affiché ; le clic suivant la ferme, et ouvre la suivante si elle est différente
  if (!P) return; const i = cur(), q = tag, same = q && q.type === type && q.team === phTeam; if (q) endTag(i); tag = same ? null : { team: phTeam, type, s: q && q.team === phTeam ? Math.min(P.n - 1, i + 1) : i }; panePh();
}
function endTag(i) { const q = tag; tag = null; if (!q) return; const s = Math.min(q.s, i), e = Math.max(q.s, i); if (e - s < P.fps * .25) return; phSel = { team: q.team, type: q.type, s, e }; phEdit(L => putPhase(L, { ...phSel })); }
function panePh() {
  if (!P) { $('p-ph').innerHTML = '<p class="dim">Les phases de jeu apparaîtront ici après l\'analyse.</p>'; return; }
  const types = [...SHOWN, ...(P.types || []).map(t => t.id)], tot = R.ph.reduce((m, q) => { const k = q.team + q.type; m[k] = (m[k] || 0) + (q.e - q.s + 1) / P.fps; return m; }, {}), L = R.ph.map((q, k) => ({ q, k })).filter(z => z.q.team === phTeam), isSel = q => phSel && q.team === phSel.team && q.s === phSel.s && q.type === phSel.type;
  $('p-ph').innerHTML = `<h2>Phases de jeu</h2><div class="seg">${[0, 1].map(t => `<button data-tm="${t}" aria-pressed="${t === phTeam}" style="flex:1"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${P.teams[t].color};margin-right:7px"></span>${esc(P.teams[t].name)}</button>`).join('')}</div>
    <p class="sm dim">${P.phases ? 'Phases modifiées par vous.' : R.cal ? 'Proposées d\'après la possession, la position du ballon et celle du bloc.' : 'Terrain non calé : seules la possession et les transitions sont proposées.'} Pour taguer, lancez la vidéo et cliquez sur une phase au début, puis sur la suivante.</p>
    <div class="tags">${types.map(k => { const [nm, c] = phInfo(k), v = tot[phTeam + k]; return `<button data-k="${k}" aria-pressed="${!!tag && tag.type === k && tag.team === phTeam}"><i style="background:${c}"></i><span>${esc(nm)}${v ? `<br><span class="sm num" style="opacity:.75">${nf(v, 1)} s</span>` : ''}</span></button>`; }).join('')}</div>
    <div class="row"><input id="ph-new" placeholder="Autre phase, par exemple Pressing" maxlength="30" aria-label="Nom d'une nouvelle phase"><button id="ph-add" style="flex:none">Ajouter</button></div>
    ${P.phases ? '<button class="txt" id="ph-auto" style="justify-self:start;align-self:start">Revenir à la proposition automatique</button>' : ''}
    <h2>${L.length} phase${L.length > 1 ? 's' : ''}</h2><div>${L.map(({ q, k }) => `<div class="phr${isSel(q) ? ' on' : ''}"><div class="row"><button data-p="${k}"><i style="background:${phInfo(q.type)[1]}"></i><span>${esc(phInfo(q.type)[0])}</span></button><span class="sm num dim">${tc(timeOf(q.s))} – ${tc(timeOf(q.e))}</span></div>${isSel(q) ? `<select id="ph-ty" aria-label="Type de phase">${types.concat(types.includes(q.type) ? [] : [q.type]).map(t => `<option value="${t}"${t === q.type ? ' selected' : ''}>${esc(phInfo(t)[0])}</option>`).join('')}</select><div class="row wrap"><button id="ph-s" style="background:#444a3f">Commence ici</button><button id="ph-e" style="background:#444a3f">Finit ici</button><button id="ph-x" style="background:#444a3f">Exporter l'extrait</button><button id="ph-d" style="background:#444a3f">Supprimer</button></div>` : ''}</div>`).join('') || '<p class="sm dim">Aucune phase pour cette équipe.</p>'}</div>`;
  const all = a => $('p-ph').querySelectorAll(a); all('[data-tm]').forEach(b => b.onclick = () => { phTeam = +b.dataset.tm; phSel = null; panePh(); }); all('[data-k]').forEach(b => b.onclick = () => tagPhase(b.dataset.k));
  all('[data-p]').forEach(b => b.onclick = () => { const q = R.ph[b.dataset.p]; phSel = isSel(q) ? null : q; vid.pause(); go(q.s); panePh(); });
  $('ph-add').onclick = () => { const v = $('ph-new').value.trim(); if (v) edit('ev', () => P.types = [...(P.types || []), { id: 'x' + Date.now().toString(36), n: v }]); }; $('ph-new').onkeydown = e => { if (e.key === 'Enter') $('ph-add').click(); };
  if ($('ph-auto')) $('ph-auto').onclick = () => { phSel = null; edit('ev', () => P.phases = undefined); };
  if ($('ph-ty')) {
    const o = phSel, not = q => !(q.team === o.team && q.s === o.s && q.type === o.type), chg = z => { const nw = { ...o, ...z }; if (nw.e <= nw.s) return toast('La fin doit être après le début.'); phSel = nw; phEdit(Q => putPhase(Q.filter(not), { ...nw })); };
    $('ph-ty').onchange = e => chg({ type: e.target.value }); $('ph-s').onclick = () => chg({ s: cur() }); $('ph-e').onclick = () => chg({ e: cur() }); $('ph-d').onclick = () => { phSel = null; phEdit(Q => Q.filter(not)); };
    $('ph-x').onclick = () => { $('x-vid').onclick(); if ($('e-a')) { $('e-a').value = tc(timeOf(o.s)); $('e-b').value = tc(timeOf(o.e)); } };
  }
}
const phAt = i => [0, 1].map(t => R.ph.find(q => q.team === t && i >= q.s && i <= q.e));

// ---------- Terrain ----------
const pitchSVG = (sw = .3) => `<g fill="none" stroke="#fff" stroke-width="${sw}" stroke-opacity=".85">${M.seg.map(s => `<path d="M${s[0]} ${s[1]}L${s[2]} ${s[3]}"/>`).join('')}${M.arc.map(([x, y, a, b]) => b - a > 6 ? `<circle cx="${x}" cy="${y}" r="9.15"/>` : `<path d="M${x + 9.15 * Math.cos(a)} ${y + 9.15 * Math.sin(a)}A9.15 9.15 0 0 1 ${x + 9.15 * Math.cos(b)} ${y + 9.15 * Math.sin(b)}"/>`).join('')}</g><g fill="#fff"><circle cx="11" cy="${M.l / 2}" r=".45"/><circle cx="${M.L - 11}" cy="${M.l / 2}" r=".45"/><circle cx="${M.L / 2}" cy="${M.l / 2}" r=".45"/></g>`;
const turf = () => `<rect x="-3" y="-3" width="${M.L + 6}" height="${M.l + 6}" fill="#377140"/>${[...Array(5)].map((_, k) => `<rect x="${(2 * k + 1) * M.L / 10}" y="0" width="${M.L / 10}" height="${M.l}" fill="#3c7a45"/>`).join('')}`;
function calState(k) { if (k?.H) return 'auto'; if (!k || k.pts.length < 4) return 'few'; const p = k.pts.map(a => { const m = M.lm.find(z => z.id === a[0]); return [a[1], a[2], m.x, m.y]; }), H = C.fitH(p); if (!H) return 'bad'; const c = [0, 1].map(j => p.reduce((s, q) => s + q[j], 0) / p.length), a = C.ap(H, ...c), b = C.ap(H, c[0] + 2, c[1]), d = C.ap(H, c[0], c[1] + 2); if ((b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) <= 0) return 'bad'; const e = Math.max(...p.map(q => { const r = C.ap(H, q[0], q[1]); return Math.hypot(r[0] - q[2], r[1] - q[3]); })); return e > 4 ? 'bad' : 'ok'; }
function teNow() {
  if (!P) { $('te-now').textContent = 'Lancez d\'abord l\'analyse de la séquence.'; $('mini').innerHTML = turf() + pitchSVG(); return; } const i = cur(), k = keyCal(), st = calState(k), n = k?.pts.length || 0;
  $('te-now').textContent = st === 'bad' ? 'Ces repères ne concordent pas : l\'un d\'eux est sans doute au mauvais endroit, inversé ou aligné avec les autres. Faites glisser les croix pour corriger.' : n && n < 4 ? `${n} repère${n > 1 ? 's' : ''} sur 4 pour cette image.` : st === 'auto' ? 'Calé automatiquement. Vérifiez que les lignes jaunes collent, y compris en avançant ; sinon, posez quatre repères.' : st === 'ok' ? 'Terrain calé sur cette image. Le calage suit ensuite la caméra : vérifiez que les lignes jaunes collent en avançant.' : R.Hs[i] ? 'Calage suivi depuis une autre image. Si les lignes jaunes décrochent, posez quatre repères ici.' : 'Aucun calage sur cette image.';
  const done = new Set((k?.pts || []).map(a => a[0])), ac = mode?.startsWith('lm:') ? mode.slice(3) : ''; $('mini').innerHTML = turf() + pitchSVG(.35) + M.lm.map(l => `<circle class="lm" data-l="${l.id}" cx="${l.x}" cy="${l.y}" r="${l.id === ac ? 2.4 : 1.55}" fill="${l.id === ac ? '#ffd84a' : done.has(l.id) ? '#ff8a70' : '#1b1d1a'}" stroke="#fff" stroke-width=".4" tabindex="0" role="button" aria-label="${l.n}"><title>${l.n}</title></circle>`).join('');
  $('mini').querySelectorAll('.lm').forEach(c => { c.onclick = () => setMode('lm:' + c.dataset.l); c.onkeydown = e => { if (e.key === 'Enter') setMode('lm:' + c.dataset.l); }; });
  $('te-list').innerHTML = P.calib.length ? '<h3>Images calées</h3>' + P.calib.map(c => `<button class="txt" style="text-align:left" data-i="${c.i}">${tc(timeOf(c.i))}, ${c.H ? 'automatique' : c.pts.length + ' repère' + (c.pts.length > 1 ? 's' : '')}</button>`).join('') : ''; $('te-list').querySelectorAll('button').forEach(b => b.onclick = () => { vid.pause(); go(+b.dataset.i); });
}
const shots = () => { const o = []; let a = 0; for (let i = 1; i <= P.n; i++) if (i === P.n || P.cuts[i]) { if (i - a > P.fps * .8) o.push([a, i]); a = i; } return o.sort((x, y) => y[1] - y[0] - x[1] + x[0]).slice(0, 14); };
let calW = null; function autoCal(first) { // renvoie vrai si au moins un plan est calé
  return new Promise(res => { calW?.terminate(); const w = calW = new Worker(new URL('./calw.js', import.meta.url), { type: 'module' }), mine = P, fin = v => { w.terminate(); if (calW === w) calW = null; for (const b of ['te-auto', 'sc-auto']) { $(b).disabled = false; $(b).textContent = 'Caler automatiquement'; } res(v); };
    for (const b of ['te-auto', 'sc-auto']) { $(b).disabled = true; $(b).textContent = 'Recherche des lignes…'; } w.onerror = () => fin(false);
    w.onmessage = e => { if (e.data.p !== undefined) { for (const b of ['te-auto', 'sc-auto']) $(b).textContent = `Recherche des lignes… ${Math.round(e.data.p * 100)} %`; return; } const d = e.data.done; if (P !== mine || !d.length) return fin(false); const f = () => { P.calib = [...P.calib.filter(c => !c.H && c.pts.length >= 4), ...d.map(k => ({ i: k.i, H: k.H, pts: [] }))]; }; if (first) { f(); recompute('cal'); render(); autosave(); } else edit('cal', f); fin(true); };
    w.postMessage({ lines: P.lines, pitch: P.pitch, Hh, shots: shots() }); });
}
$('te-auto').onclick = $('sc-auto').onclick = async () => { if (P) toast(await autoCal() ? 'Terrain calé : vérifiez les lignes jaunes.' : 'Pas assez de lignes reconnues. Posez quatre repères à la main.'); };
$('te-flip').onclick = () => { if (!P?.calib.length) return; edit('cal', () => { for (const c of P.calib) { if (c.H) { c.H = C.mul([-1, 0, M.L, 0, -1, M.l, 0, 0, 1], c.H); c.H = c.H.map(v => v / c.H[8]); } for (const a of c.pts) { const l = M.lm.find(z => z.id === a[0]), o = M.lm.find(z => Math.hypot(z.x - (M.L - l.x), z.y - (M.l - l.y)) < .01); if (o) a[0] = o.id; } } for (const t of P.teams) if (t.dir) t.dir = -t.dir; }); };
$('te-snap').onchange = e => { if (P) edit('cal', () => P.snap = e.target.checked); }; $('sc-man').onclick = () => setTab('te');
$('te-del').onclick = () => { const i = cur(); if (keyCal()) edit('cal', () => P.calib = P.calib.filter(c => c.i !== i)); };
for (const [id, k] of [['pl', 0], ['pw', 1]]) $(id).onchange = e => { const v = +e.target.value; if (P && v >= +e.target.min && v <= +e.target.max) edit('cal', () => { P.pitch[k] = v; M = C.pitchModel(...P.pitch); recompute('cal'); }); };

// ---------- Actions ----------
let acAll = false;
function paneAc() {
  if (!P) { $('p-ac').innerHTML = '<p class="dim">Les actions apparaîtront ici après l\'analyse.</p>'; return; }
  const L = R.A.filter(a => acAll || !['passe', 'recup', 'ratee'].includes(a.type)), sg = a => ({ type: a.type, pid: a.pid, i: a.i });
  $('p-ac').innerHTML = `<h2>Actions</h2>${R.cal ? '' : '<p class="sm" style="color:var(--ball)">Calez le terrain pour détecter frappes, centres, corners, coups francs et touches.</p>'}<p class="sm dim">Proposées d'après la trajectoire du ballon. Validez, corrigez ou supprimez.</p>
    <div class="row"><select id="ac-t" aria-label="Type d'action">${Object.entries(TYPES).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select><button id="ac-add" style="flex:none">Ajouter ici</button></div><p class="sm dim">Ajoute l'action au joueur sélectionné, à l'instant affiché.</p>
    <label class="row sm"><input type="checkbox" id="ac-all"${acAll ? ' checked' : ''}> Afficher aussi passes et récupérations</label>
    <div style="display:grid;gap:4px">${L.map((a, k) => { const p = pl(a.pid); return `<div class="ac"><button class="txt num" data-g="${k}">${tc(timeOf(a.i))}</button><div style="display:grid;gap:4px"><div class="row" style="gap:6px">${shirt(p)}<select data-ty="${k}" aria-label="Type">${Object.entries(TYPES).map(([y, n]) => `<option value="${y}"${y === a.type ? ' selected' : ''}>${n}</option>`).join('')}</select></div>${a.type === 'but' ? `<select data-who="${k}" aria-label="Buteur">${opts(q => q.team < 2, a.pid)}</select>` : ''}</div><span class="row" style="gap:0">${a.auto ? `<button class="txt" data-ok="${k}" title="Valider">✓</button>` : ''}<button class="txt" data-no="${k}" aria-label="Supprimer">Suppr.</button></span></div>`; }).join('') || '<p class="sm dim">Aucune action repérée.</p>'}</div>`;
  const on2 = (a, ev, f) => $('p-ac').querySelectorAll(`[data-${a}]`).forEach(b => b[ev] = () => f(L[b.dataset[a]], b)), put = (a, o) => edit('ev', () => { P.acts.push({ op: 'del', ...sg(a) }); if (o) P.acts.push({ op: 'add', ...sg(a), to: a.to, assist: a.assist, ...o }); });
  on2('g', 'onclick', a => { vid.pause(); go(a.i); pick(a.pid, true); }); on2('no', 'onclick', a => put(a, null)); on2('ok', 'onclick', a => put(a, {})); on2('ty', 'onchange', (a, b) => put(a, { type: b.value })); on2('who', 'onchange', (a, b) => put(a, { pid: +b.value }));
  $('ac-all').onchange = e => { acAll = e.target.checked; paneAc(); }; $('ac-add').onclick = () => { const p = pl(sel); if (!p || p.team > 1) { toast('Sélectionnez d\'abord le joueur sur la vidéo.'); return; } const type = $('ac-t').value; edit('ev', () => P.acts.push({ op: 'add', type, pid: sel, i: cur() })); toast(`${TYPES[type]} : ${nameOf(p)}.`); };
}

// ---------- Résultats ----------
const bar = () => { const [a, b] = R.time, s = a + b; if (!s) return '<p class="dim">Pas encore de possession : vérifiez le suivi du ballon.</p>'; const p = Math.round(a / s * 100); return `<div class="poss num">${[p, 100 - p].map((v, t) => !v ? '' : `<span style="width:${v}%;background:${P.teams[t].color};color:${on(P.teams[t].color)}">${v} %</span>`).join('')}</div><div class="row sm"><span class="sp">${esc(P.teams[0].name)}</span><span>${esc(P.teams[1].name)}</span></div>`; };
function paneAn() {
  $('an-res').hidden = !P || busy; if (!busy) $('an-set').hidden = !!P; if (!P) return; const h = holes(), ab = h.reduce((s, [a, b]) => s + b - a + 1, 0) / P.fps, main = R.rows.filter(r => r.p.team < 2 && r.seen > 1), noName = main.filter(r => !r.p.name).length;
  $('an-res').innerHTML = `<h2>Possession</h2><div>${bar()}</div><div class="kv"><span>Changements de possession</span><b>${R.changes.length}</b><span>Ballons touchés</span><b>${R.live.length}</b><span>Passes réussies</span><b>${R.passes.length}</b><span>Séquences de possession</span><b>${R.seqs.length}</b><span>Buts</span><b>${R.goals.length}</b><span>Séquence analysée</span><b>${nf(P.n / P.fps, 1)} s</b></div>
    <p class="sm dim">${R.kind}${R.cal ? `, terrain calé sur ${Math.round(R.Hs.filter(Boolean).length / Math.max(1, P.n - (P.off || []).filter(Boolean).length) * 100)} % des images de jeu` : ''}.</p><h2>À vérifier</h2><div class="todo">${h.length ? `<button data-g="ba">Compléter le ballon<small>Introuvable pendant ${nf(ab, 1)} s. Quelques clics suffisent.</small></button>` : ''}${R.cal ? '' : '<button data-g="te">Caler le terrain<small>Pour la 3D, les zones, les distances et les actions.</small></button>'}<button data-g="pa">Vérifier les passes<small>${R.passes.length} passes en ${R.seqs.length} séquence${R.seqs.length > 1 ? 's' : ''}. Chaque erreur se corrige en un clic.</small></button><button data-g="jo">Contrôler les joueurs<small>${noName ? `${noName} suivis sans nom. Réunissez ceux qui désignent la même personne.` : 'Tous les joueurs sont nommés.'}</small></button>${R.A.some(a => a.auto && !['passe', 'recup', 'ratee'].includes(a.type)) ? '<button data-g="ac">Valider les actions<small>Frappes, buts, centres, coups de pied arrêtés</small></button>' : ''}<button data-g="res">Ouvrir le bilan<small>Terrain, buteurs, cartes individuelles, tableau</small></button></div><button class="txt" id="again" style="justify-self:start">Refaire l'analyse</button>`;
  $('an-res').querySelectorAll('[data-g]').forEach(b => b.onclick = () => { const g = b.dataset.g; if (g === 'res') return setView('res'); setTab(g); if (g === 'ba') $('ba-next')?.click(); }); $('again').onclick = () => ask2('Refaire l\'analyse ?', 'Vos corrections sur cette séquence seront effacées. Exportez le projet avant si vous voulez les garder.', 'Refaire l\'analyse', () => { P = R = null; tag = phSel = null; sel = null; undo = []; render(); });
}
const zoneName = (at, t) => { if (!at) return '–'; const d = P.teams[t].dir ?? 1, u = d > 0 ? at[0] / M.L : 1 - at[0] / M.L, v = d > 0 ? at[1] / M.l : 1 - at[1] / M.l; return ['Défense', 'Milieu', 'Attaque'][Math.min(2, u * 3 | 0)] + ', ' + ['gauche', 'axe', 'droite'][Math.min(2, v * 3 | 0)]; };
const mode1 = a => { const c = {}; let b = '–'; for (const x of a) if (x !== '–') { c[x] = (c[x] || 0) + 1; if (!c[b] || c[x] > c[b]) b = x; } return b; };
const inWho = p => p && (who === 'all' ? p.team < 2 : who === 't0' ? p.team === 0 : who === 't1' ? p.team === 1 : p.id === +who);
function paneRes() {
  if (!P) return; if (!['all', 't0', 't1'].includes(who) && !pl(+who)) who = 'all';
  $('who').innerHTML = `<option value="all">Les deux équipes</option><option value="t0">${esc(P.teams[0].name)}</option><option value="t1">${esc(P.teams[1].name)}</option>` + opts(p => p.team < 2 && R.rows.find(r => r.p === p).seen > 1); $('who').value = who; field();
  const sq = [0, 1].map(t => R.seqs.filter(s => s.team === t)), long = q => q.length ? nf(Math.max(...q.map(s => (s.e - s.s + 1) / P.fps)), 1) + ' s' : '–', cnt = (a, f) => [0, 1].map(t => a.filter(x => f(x) === t).length), row = (n, v) => `<tr><td>${n}</td><td>${v[0]}</td><td>${v[1]}</td></tr>`;
  $('rside').innerHTML = `<div><h2 style="margin-bottom:10px">Possession</h2>${bar()}</div><table><thead><tr><th style="cursor:default"></th>${P.teams.map(t => `<th style="cursor:default">${esc(t.name)}</th>`).join('')}</tr></thead><tbody>${row('Temps de possession', R.time.map(v => nf(v, 1) + ' s'))}${row('Séquences de possession', sq.map(q => q.length))}${row('Plus longue séquence', sq.map(long))}${row('Ballons touchés', cnt(R.live, t => t.team))}${row('Passes réussies', cnt(R.passes, t => t.team))}${row('Passes tentées', [0, 1].map(t => passStat(t)[1]))}${row('Passes par séquence', sq.map(q => q.length ? nf(q.reduce((s, x) => s + x.passes, 0) / q.length, 1) : '–'))}${row('Plus longue série de passes', sq.map(q => Math.max(0, ...q.map(x => x.passes))))}${row('Récupérations', cnt(R.changes, c => c.team))}${[['but', 'Buts'], ['frappe', 'Frappes'], ['centre', 'Centres'], ['corner', 'Corners'], ['cf', 'Coups francs'], ['touche', 'Touches'], ['degagement', 'Dégagements']].map(([k, n]) => row(n, cnt(R.A.filter(a => a.type === k), a => a.team))).join('')}${[...SHOWN, ...(P.types || []).map(t => t.id)].map(k => [k, [0, 1].map(t => R.ph.filter(q => q.team === t && q.type === k).reduce((s, q) => s + (q.e - q.s + 1) / P.fps, 0))]).filter(z => z[1][0] + z[1][1] > 0).map(([k, v]) => row(esc(phInfo(k)[0]), v.map(x => x ? nf(x, 1) + ' s' : '–'))).join('')}${row('Sprints', [0, 1].map(t => R.cal ? R.rows.reduce((s, r) => s + (r.p.team === t ? r.nspr : 0), 0) : '–'))}</tbody></table>
    <div><h2 style="margin-bottom:6px">Séquences de possession</h2><div style="max-height:260px;overflow:auto">${R.seqs.map(q => `<button class="chg" data-i="${q.s + P.fps}"><span class="num">${tc(timeOf(q.s))}</span><span>${esc(P.teams[q.team].name)}, ${nf((q.e - q.s + 1) / P.fps, 1)} s<br><span class="chain">${q.T.map((t, j) => (j ? '<i>→</i>' : '') + shirt(pl(t.pid))).join('')}</span></span><b class="num">${q.passes} passe${q.passes > 1 ? 's' : ''}</b></button>`).join('')}</div></div>
    <div><h2 style="margin-bottom:6px">Buteurs</h2><div id="gls">${R.goals.map(a => `<button class="chg" data-i="${a.i}"><span class="num">${tc(timeOf(a.i))}</span><span>${esc(nameOf(pl(a.pid)))}${a.csc ? ' (contre son camp : ' + esc(nameOf(pl(a.csc))) + ')' : ''}${a.assist && pl(a.assist) ? `<span class="dim sm"> sur une passe de ${esc(nameOf(pl(a.assist)))}</span>` : ''}${a.auto ? '<span class="dim sm">, à confirmer</span>' : ''}</span>${shirt(pl(a.pid))}</button>`).join('') || '<p class="dim sm">Aucun but repéré. Vous pouvez en ajouter un dans l\'onglet Actions.</p>'}</div></div>
    <div><h2 style="margin-bottom:6px">${R.changes.length} changement${R.changes.length > 1 ? 's' : ''} de possession</h2><div id="chg">${R.changes.map(c => `<button class="chg" data-i="${c.i}"><span class="num">${tc(timeOf(c.i))}</span><span>${esc(nameOf(pl(c.from)))} perd, ${esc(nameOf(pl(c.to)))} récupère${c.at ? `<span class="dim sm"> (${zoneName(c.at, c.team).toLowerCase()})</span>` : ''}</span><span class="sh" style="background:${P.teams[c.team].color};color:${on(P.teams[c.team].color)}">${esc(pl(c.to).num)}</span></button>`).join('') || '<p class="dim sm">Aucun sur cette séquence.</p>'}</div></div>`;
  $('rside').querySelectorAll('.chg').forEach(b => b.onclick = () => { setView('seq'); vid.pause(); go(+b.dataset.i - P.fps); });
  const rows = R.rows.filter(r => r.p.team < 2 && (r.seen >= 1 || r.touches)).map(r => ({ ...r, ppct: r.pass + r.miss ? Math.round(r.pass / (r.pass + r.miss) * 100) : -1, nom: nameOf(r.p), eq: r.p.team, zone: mode1(R.live.filter(t => t.pid === r.p.id).map(t => zoneName(t.at, r.p.team))) })), [k, d] = sort; rows.sort((a, b) => (typeof a[k] === 'string' ? a[k].localeCompare(b[k], 'fr', { numeric: true }) : (a[k] ?? -1) - (b[k] ?? -1)) * d || b.seen - a.seen);
  const H = [['nom', 'Joueur'], ['touches', 'Ballons touchés'], ['ball', 'Avec le ballon'], ['pass', 'Passes'], ['ppct', 'Réussite'], ['won', 'Récupérés'], ['lost', 'Perdus'], ['zone', 'Zone principale'], ['dist', 'Distance'], ['vmax', 'Vitesse max'], ['nspr', 'Sprints'], ['dspr', 'En sprint'], ['seen', 'Temps suivi']];
  $('rtab').innerHTML = `<div class="scroll"><table><thead><tr>${H.map(([i, n]) => `<th data-k="${i}">${n}${i === k ? (d < 0 ? ' ↓' : ' ↑') : ''}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr data-p="${r.p.id}" class="${who === String(r.p.id) ? 'on' : ''}"><td><span class="row">${shirt(r.p)}${esc(r.nom)}</span></td><td>${r.touches}</td><td>${nf(r.ball, 1)} s</td><td>${r.pass} / ${r.pass + r.miss}</td><td>${r.ppct < 0 ? '–' : r.ppct + ' %'}</td><td>${r.won}</td><td>${r.lost}</td><td>${r.zone}</td><td>${r.dist === null ? '–' : nf(r.dist) + ' m'}</td><td>${r.vmax ? nf(r.vmax, 1) + ' km/h' : '–'}</td><td>${r.dist === null ? '–' : r.nspr}</td><td>${r.dist === null ? '–' : nf(r.dspr) + ' m'}</td><td>${nf(r.seen, 1)} s</td></tr>`).join('')}</tbody></table></div>`;
  $('rtab').insertAdjacentHTML('beforeend', `<label class="row sm" style="padding:10px;max-width:330px"><span class="dim">Un sprint commence à</span><input id="spr" type="number" min="15" max="32" step="0.5" value="${P.sprint}" style="width:78px"><span class="dim">km/h</span></label>`); $('spr').onchange = e => { const v = +e.target.value; if (v >= 15 && v <= 32) edit('ev', () => P.sprint = v); };
  $('rmaps').innerHTML = R.cal ? `<h2>Cartes de chaleur individuelles</h2><div id="maps">${rows.filter(r => r.avg && r.seen >= 2 && (who === 'all' || inWho(r.p) || pl(+who))).sort((a, b) => a.p.team - b.p.team || a.p.num - b.p.num).map(r => `<button data-p="${r.p.id}"><svg viewBox="-3 -3 ${M.L + 6} ${M.l + 6}">${turf()}${heat([r], 35, 23)}${pitchSVG(.5)}</svg><span class="row sm">${shirt(r.p)}<span class="sp">${esc(r.nom)}</span><span class="dim num">${nf(r.dist)} m</span></span></button>`).join('')}</div>` : ''; $('rmaps').querySelectorAll('[data-p]').forEach(b => b.onclick = () => { who = b.dataset.p; layer = 'heat'; $('layer').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.l === 'heat')); paneRes(); $('res').scrollTop = 0; });
  $('rtab').querySelectorAll('th').forEach(h => h.onclick = () => { const i = h.dataset.k; sort = [i, sort[0] === i ? -sort[1] : i === 'nom' || i === 'zone' ? 1 : -1]; paneRes(); }); $('rtab').querySelectorAll('tbody tr').forEach(t => t.onclick = () => { who = who === t.dataset.p ? 'all' : t.dataset.p; paneRes(); });
}
$('who').onchange = e => { who = e.target.value; paneRes(); };
$('layer').querySelectorAll('button').forEach(b => b.onclick = () => { layer = b.dataset.l; $('layer').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); field(); });
function heat(rs, gx, gy) { const g = new Float32Array(gx * gy), z = 5 * (gx / 53) ** 2, k = Math.ceil(4 * gx / 53); let s = ''; for (const r of rs) for (const q of R.field.get(r.p.id)) if (q) { const x = q[0] / M.L * gx, y = q[1] / M.l * gy; for (let v = -k; v <= k; v++) for (let u = -k; u <= k; u++) { const a = Math.floor(x) + u, b = Math.floor(y) + v; if (a >= 0 && b >= 0 && a < gx && b < gy) g[b * gx + a] += Math.exp(-((a + .5 - x) ** 2 + (b + .5 - y) ** 2) / z); } } const mx = Math.max(...g) || 1; g.forEach((v, i) => { const q = v / mx; if (q > .06) s += `<rect x="${(i % gx * M.L / gx).toFixed(2)}" y="${((i / gx | 0) * M.l / gy).toFixed(2)}" width="${(M.L / gx + .05).toFixed(2)}" height="${(M.l / gy + .05).toFixed(2)}" fill="hsl(${(52 - q * 42).toFixed(0)} 100% ${(62 - q * 12).toFixed(0)}%)" fill-opacity="${Math.min(.88, q * 1.1).toFixed(2)}"/>`; }); return s; }
function field() {
  const F = $('field'); F.setAttribute('viewBox', `-3 -3 ${M.L + 6} ${M.l + 6}`); let s = turf() + pitchSVG(), n = ''; const mine = R.live.filter(t => t.at && inWho(pl(t.pid))), rs = R.rows.filter(r => inWho(r.p) && r.avg), txt = (x, y, t, c = '#fff', z = 3) => `<text x="${x}" y="${y}" fill="${c}" font-size="${z}" font-weight="600" text-anchor="middle" dominant-baseline="central" font-family="Barlow Semi Condensed,sans-serif">${esc(t)}</text>`, dot = (x, y, p, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${colOf(p)}" stroke="#14160f" stroke-width=".35"/>${txt(x, y, p.num, on(colOf(p)), r * 1.25)}`;
  if (!R.cal) { F.innerHTML = s + `<rect x="${M.L / 2 - 36}" y="${M.l / 2 - 8}" width="72" height="16" rx="2" fill="#1b1d1a"/>` + txt(M.L / 2, M.l / 2 - 2.6, 'Calez le terrain pour voir les zones et les déplacements', '#fff', 2.9) + txt(M.L / 2, M.l / 2 + 3, 'Séquence, onglet Terrain', '#a9afa2', 2.6); $('field-n').textContent = ''; return; }
  if (layer === 'touch') { s += mine.map(t => dot(...t.at, pl(t.pid), 1.75)).join(''); n = `${mine.length} ballons touchés. Chaque point porte le numéro du joueur.`; }
  if (layer === 'zone') { const c = Array(18).fill(0), k = (x, y) => Math.min(2, y / M.l * 3 | 0) * 6 + Math.min(5, x / M.L * 6 | 0); for (const t of mine) c[k(...t.at)]++; const mx = Math.max(1, ...c); s += c.map((v, i) => { const x = i % 6 * M.L / 6, y = (i / 6 | 0) * M.l / 3; return `<rect x="${x}" y="${y}" width="${M.L / 6}" height="${M.l / 3}" fill="#ffd84a" fill-opacity="${v / mx * .8}" stroke="#fff" stroke-width=".15" stroke-dasharray="1 1"/>` + (v ? txt(x + M.L / 12, y + M.l / 6 - 1, v, v / mx > .5 ? '#14160f' : '#fff', 5.5) + txt(x + M.L / 12, y + M.l / 6 + 4.2, Math.round(v / mine.length * 100) + ' %', v / mx > .5 ? '#14160f' : '#fff', 2.6) : ''); }).join(''); n = `Ballons touchés par zone, ${mine.length} au total.`; }
  if (layer === 'heat') { s += heat(rs, 53, 34); n = 'Temps passé par endroit, d\'après la position des joueurs à chaque instant.'; }
  if (layer === 'shot') { const q = R.A.filter(a => a.type === 'frappe' && a.at && inWho(pl(a.pid))); s += q.map(a => { const g = R.goals.some(b => b.pid === a.pid && b.i >= a.i && b.i - a.i < P.fps * 3); return (a.end ? `<path d="M${a.at[0]} ${a.at[1]}L${a.end[0]} ${a.end[1]}" stroke="${g ? '#ffd84a' : '#fff'}" stroke-width="${g ? .9 : .5}"${g ? '' : ' stroke-dasharray="1.4 1.1"'}/>` : '') + dot(...a.at, pl(a.pid), g ? 2.4 : 1.9); }).join(''); n = `${q.length} frappe${q.length > 1 ? 's' : ''}. Trait jaune : but.`; }
  if (layer === 'run') { for (const r of rs) { let d = '', st = 0, l; for (const q of R.field.get(r.p.id)) { if (!q) { st = 0; continue; } d += (st ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1); st = 1; l = q; } s += `<path d="${d}" fill="none" stroke="${colOf(r.p)}" stroke-width="${rs.length > 3 ? .5 : .9}" stroke-linejoin="round" stroke-linecap="round"/>`; if (l) r.l = l; } s += rs.map(r => r.l ? dot(...r.l, r.p, 1.7) : '').join(''); n = 'Déplacements sur la séquence. Le numéro marque la dernière position connue.'; }
  if (layer === 'pass') { const c = {}, av = id => R.rows.find(r => r.p.id === id)?.avg; for (const p of R.passes) if (inWho(pl(p.from)) || (who === String(p.to))) { const k = p.from + '>' + p.to; c[k] = (c[k] || 0) + 1; } const ids = new Set(); for (const [k, v] of Object.entries(c)) { const [a, b] = k.split('>').map(Number), A = av(a), B = av(b); if (!A || !B) continue; ids.add(a).add(b); const d = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, ux = (B[0] - A[0]) / d, uy = (B[1] - A[1]) / d, w = .4 + v * .35, x1 = A[0] + ux * 2.4 - uy * .7, y1 = A[1] + uy * 2.4 + ux * .7, x2 = B[0] - ux * 3.6 - uy * .7, y2 = B[1] - uy * 3.6 + ux * .7; s += `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="#fff" stroke-width="${w}"/><path d="M${x2 + ux * 1.7} ${y2 + uy * 1.7}L${x2 - uy * 1.1} ${y2 + ux * 1.1}L${x2 + uy * 1.1} ${y2 - ux * 1.1}Z" fill="#fff"/>`; } s += [...ids].map(i => dot(...av(i), pl(i), 2.2)).join(''); n = 'Passes réussies, entre les positions moyennes des joueurs. Plus la flèche est épaisse, plus il y a eu de passes.'; }
  if (layer === 'ball') { let d = '', st = 0; R.ballField.forEach(q => { if (!q) { st = 0; return; } d += (st ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1); st = 1; }); s += `<path d="${d}" fill="none" stroke="#ffd84a" stroke-width=".7" stroke-linejoin="round"/>` + mine.map(t => dot(...t.at, pl(t.pid), 1.5)).join(''); n = 'Trajet du ballon au sol. Un ballon en l\'air apparaît plus loin qu\'il n\'est réellement.'; }
  if (who !== 'all') { const t = who[0] === 't' ? +who[1] : pl(+who).team, d = P.teams[t].dir ?? 1; n += ` ${P.teams[t].name} attaque vers la ${d > 0 ? 'droite' : 'gauche'}.`; } F.innerHTML = s; $('field-n').textContent = n;
}

// ---------- Vues ----------
function render() { if (R) R.stamp = (render.c = (render.c || 0) + 1); $('undo').disabled = !undo.length; $('exp-b').disabled = !P || busy; for (const id of ['m-ball', 'm-touch', 'm-dead']) $(id).disabled = !P; $('v-res').disabled = !P; $('z-auto').disabled = !P; for (const b of ['te-auto', 'te-flip']) if (!calW) $(b).disabled = !P; paneAn(); if (tab === 'jo') paneJo(); if (tab === 'ba') paneBa(); if (tab === 'pa') panePa(); if (tab === 'ph') panePh(); if (tab === 'te') teNow(); if (tab === 'ac') paneAc(); if (view === 'res') paneRes(); liveNow(); }
function setTab(t) { tab = t; setMode(null); document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === t)); for (const k of ['an', 'jo', 'pa', 'ph', 'ba', 'te', 'ac']) $('p-' + k).hidden = k !== t; render(); }
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => { if (!busy) setTab(b.dataset.t); });
function setView(v) { if (v !== 'mat' && !file) return; if (v === 'mat' && busy) return; view = v; vid.pause(); $('mat').hidden = v !== 'mat'; $('start').hidden = true; $('v-mat').setAttribute('aria-pressed', v === 'mat'); if (v === 'mat') setTimeout(() => MT.render()); $('seq').hidden = v !== 'seq'; $('res').hidden = v !== 'res'; $('v-seq').setAttribute('aria-pressed', v === 'seq'); $('v-res').setAttribute('aria-pressed', v === 'res'); lastDraw = ''; render(); }
$('v-mat').onclick = () => setView('mat'); $('v-seq').onclick = () => { if (!file) { $('mat').hidden = true; $('start').hidden = false; $('v-mat').setAttribute('aria-pressed', false); $('v-seq').setAttribute('aria-pressed', true); view = 'seq'; } else setView('seq'); }; $('v-res').onclick = () => P && !busy && setView('res');
function dlg(h) { $('dlg').hidden = false; $('dlg').firstElementChild.innerHTML = h; $('dlg').querySelector('button,input')?.focus(); } function closeDlg() { $('dlg').hidden = true; }
function ask2(t, d, ok, f) { dlg(`<h2>${t}</h2><p>${d}</p><div class="row" style="justify-content:flex-end"><button id="d-no">Annuler</button><button id="d-ok" class="go">${ok}</button></div>`); $('d-no').onclick = closeDlg; $('d-ok').onclick = () => { closeDlg(); f(); }; }

// ---------- Exports ----------
$('exp-b').onclick = e => { e.stopPropagation(); $('exp').hidden = !$('exp').hidden; $('exp-b').setAttribute('aria-expanded', !$('exp').hidden); }; addEventListener('click', () => { $('exp').hidden = true; $('exp-b').setAttribute('aria-expanded', false); });
const base = () => file.name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'match';
async function save(name, data) {
  if (downloads) { try { await downloads.save({ filename: name, data }); toast('Fichier enregistré.'); } catch (e) { if (e.code !== 'declined') toast(e.code === 'rate_limited' ? 'Patientez un instant, puis réessayez.' : "L'enregistrement n'est pas possible ici. Ouvrez Relance dans l'application Claude ou sur claude.ai."); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const csv = rows => '\ufeff' + rows.map(r => r.map(v => { v = v === null || v === undefined ? '' : typeof v === 'number' ? String(Math.round(v * 100) / 100).replace('.', ',') : String(v); if (/^[=+@]|^-(?!\d)/.test(v)) v = "'" + v; return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(';')).join('\r\n');
const tn = p => p.team < 2 ? P.teams[p.team].name : 'Autre';
$('x-play').onclick = () => save(base() + ' - joueurs.csv', csv([['Équipe', 'Numéro', 'Joueur', 'Ballons touchés', 'Temps avec ballon (s)', 'Passes réussies', 'Passes tentées', 'Ballons récupérés', 'Ballons perdus', 'Zone principale', 'Distance (m)', 'Vitesse max (km/h)', 'Sprints', 'Distance en sprint (m)', 'Buts', 'Frappes', 'Centres', 'Temps suivi (s)'], ...R.rows.filter(r => r.p.team < 2).map(r => [tn(r.p), r.p.num, nameOf(r.p), r.touches, r.ball, r.pass, r.pass + r.miss, r.won, r.lost, mode1(R.live.filter(t => t.pid === r.p.id).map(t => zoneName(t.at, r.p.team))), r.dist, r.vmax, r.dist === null ? null : r.nspr, r.dist === null ? null : r.dspr, ...['but', 'frappe', 'centre'].map(k => R.A.filter(a => a.type === k && a.pid === r.p.id).length), r.seen])]));
$('x-ev').onclick = () => { const e = [...R.live.map(t => [t.m, 'Ballon touché', t.pid, null, t.at]), ...R.A.map(a => [a.i, TYPES[a.type], a.pid, a.to || a.assist || null, a.at, a.v])].sort((a, b) => a[0] - b[0]); save(base() + ' - actions.csv', csv([['Temps (s)', 'Action', 'Équipe', 'Joueur', 'Vers', 'X (m)', 'Y (m)', 'Zone', 'Vitesse du ballon (km/h)'], ...e.map(([i, a, p, q, at, v]) => [timeOf(i), a, tn(pl(p)), nameOf(pl(p)), q ? nameOf(pl(q)) : '', at?.[0], at?.[1], at ? zoneName(at, pl(p).team) : '', v])])); };
$('x-seq').onclick = () => save(base() + ' - séquences.csv', csv([['Séquence', 'Équipe', 'Début (s)', 'Fin (s)', 'Durée (s)', 'Passes réussies', 'Joueurs'], ...R.seqs.map((q, k) => [k + 1, P.teams[q.team].name, timeOf(q.s), timeOf(q.e), (q.e - q.s + 1) / P.fps, q.passes, q.T.map(t => nameOf(pl(t.pid))).join(' > ')])]));
$('x-ph').onclick = () => save(base() + ' - phases.csv', csv([['Équipe', 'Phase', 'Début (s)', 'Fin (s)', 'Durée (s)'], ...[...R.ph].sort((a, b) => a.s - b.s).map(q => [P.teams[q.team].name, phInfo(q.type)[0], timeOf(q.s), timeOf(q.e), (q.e - q.s + 1) / P.fps])]));
$('x-pos').onclick = () => { const o = [['Temps (s)', 'Équipe', 'Numéro', 'Joueur', 'X (m)', 'Y (m)', 'X image (px)', 'Y image (px)']], z = vid.videoWidth / W; for (let i = 0; i < P.n; i++) { const b = R.path[i], f = R.ballField[i]; if (b) o.push([timeOf(i), '', '', 'Ballon', f?.[0], f?.[1], b[0] * z, b[1] * z]); for (const p of P.players) { const q = R.pos.get(p.id).b[i]; if (!q || p.team > 1) continue; const k = R.field.get(p.id)[i], v = C.foot(q); o.push([timeOf(i), tn(p), p.num, nameOf(p), k?.[0], k?.[1], v[0] * z, v[1] * z]); } } save(base() + ' - positions.csv', csv(o)); };
$('x-proj').onclick = () => save(base() + ' - projet Relance.json', pack());
$('x-png').onclick = async () => { paneRes(); const s = $('field').cloneNode(true), w = 1680, h = Math.round(w * (M.l + 6) / (M.L + 6)); s.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); s.setAttribute('width', w); s.setAttribute('height', h); const i = new Image(); i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(s)); await i.decode(); const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(i, 0, 0); c.toBlob(b => save(base() + ' - terrain.png', b), 'image/png'); };
let rec = null; const mime = () => ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(m => window.MediaRecorder?.isTypeSupported(m));
$('x-vid').onclick = () => {
  const m = mime(); if (!m) return toast('Cette fenêtre ne permet pas l\'export vidéo.'); const ch = (i, t, c = true, d = false) => `<label class="row"><input type="checkbox" id="${i}"${c ? ' checked' : ''}${d ? ' disabled' : ''}>${t}</label>`;
  dlg(`<h2>Exporter la vidéo annotée</h2><div class="two"><label class="lab sm">Début<input id="e-a" value="${tc(timeOf(0))}"></label><label class="lab sm">Fin<input id="e-b" value="${tc(timeOf(P.n - 1))}"></label></div>${ch('e-p', 'Joueurs')}${ch('e-n', 'Noms des joueurs')}${ch('e-l', 'Ballon')}${ch('e-o', 'Possession')}${ch('e-m', 'Mini-terrain', false, !R.cal)}${ch('e-3', 'Terrain 3D et statistiques à côté de l\'image', R.cal, !R.cal)}${ch('e-c', 'Cadrage automatique sur ' + (sel ? 'le joueur sélectionné' : 'le ballon'), false)}<p class="sm dim">L'export dure le temps de l'extrait. Laissez cette fenêtre visible. Format : ${m.startsWith('video/mp4') ? 'MP4' : 'WebM'}.</p><p class="sm" id="e-err" style="color:var(--bad)"></p><div class="row" style="justify-content:flex-end"><button id="e-no">Annuler</button><button id="e-ok" class="go">Exporter</button></div>`);
  $('e-no').onclick = closeDlg; $('e-ok').onclick = () => { const a = Math.max(0, parseT($('e-a').value)), b = Math.min(vid.duration, parseT($('e-b').value)); if (!(b > a)) { $('e-err').textContent = 'La fin doit être après le début.'; return; } record(m, a, b, { players: $('e-p').checked, names: $('e-n').checked, ball: $('e-l').checked, poss: $('e-o').checked, map: $('e-m').checked, d3: $('e-3').checked, crop: $('e-c').checked }); };
};
async function record(m, a, b, o) {
  const c = document.createElement('canvas'), w = Math.min(1920, Math.max(1280, vid.videoWidth)) & ~1, h = Math.round(w * Hh / W / 2) * 2, k = w / W; c.width = w; c.height = h; if (o.d3) { c.width = 1920; c.height = 1080; } const g = c.getContext('2d'); vid.pause(); const old = { r: vid.playbackRate, t: vid.currentTime };
  dlg('<h2>Export en cours</h2><div style="height:8px;border-radius:4px;background:#181a17;overflow:hidden"><i id="e-bar" style="display:block;height:100%;width:0;background:var(--act)"></i></div><p id="e-t" class="sm dim"></p><button id="e-x">Annuler l\'export</button>');
  await new Promise(r => { vid.onseeked = r; vid.currentTime = a + .001; setTimeout(r, 3000); }); vid.onseeked = null;
  const st = c.captureStream(30); try { vid.captureStream?.().getAudioTracks().forEach(t => st.addTrack(t)); } catch { }
  let R1; try { R1 = new MediaRecorder(st, { mimeType: m, videoBitsPerSecond: 9e6 }); } catch { closeDlg(); toast('Cette fenêtre ne permet pas l\'export vidéo.'); return; }
  const ch = []; let cancel = false; rec = R1; R1.ondataavailable = e => e.data.size && ch.push(e.data); const scene = (t, x, y, k) => { g.save(); g.beginPath(); g.rect(x, y, W * k, Hh * k); g.clip(); let z = 1, q = [W / 2, Hh / 2]; if (o.crop) { z = 1.9; const p = framing(t) || q; q = [Math.max(W / 2 / z, Math.min(W - W / 2 / z, p[0])), Math.max(Hh / 2 / z, Math.min(Hh - Hh / 2 / z, p[1]))]; } g.setTransform(k * z, 0, 0, k * z, x + (W / 2 - q[0] * z) * k, y + (Hh / 2 - q[1] * z) * k); g.drawImage(vid, 0, 0, W, Hh); const s2 = sel; if (!o.crop) sel = null; overlay(g, t, o, k * z * (o.d3 ? .8 : 1280 / w)); sel = s2; g.setTransform(k, 0, 0, k, x, y); if (o.poss && !o.d3) hud(g, t); if (o.map) minimap(g, t); g.restore(); };
  const frame = () => { const t = shown(); if (o.d3) board(g, t, scene); else scene(t, 0, 0, k); $('e-bar').style.width = (t - a) / (b - a) * 100 + '%'; $('e-t').textContent = `${tc(t - a)} sur ${tc(b - a)}`; };
  $('e-x').onclick = () => { cancel = true; }; frame(); R1.start(500); vid.playbackRate = 1; draw.off = true; await vid.play().catch(() => { });
  await new Promise(r => { let stall = performance.now(), last = -1; const f = () => { if (vid.currentTime !== last) { last = vid.currentTime; stall = performance.now(); } if (cancel || vid.currentTime >= b || vid.ended || performance.now() - stall > 8000) return r(); frame(); requestAnimationFrame(f); }; f(); });
  vid.pause(); await new Promise(r => { R1.onstop = r; R1.stop(); }); rec = null; vid.playbackRate = old.r; vid.currentTime = old.t; if (cancel) { closeDlg(); toast('Export annulé.'); return; }
  const bl = new Blob(ch, { type: m.split(';')[0] }), n = base() + ' - annotée.' + (m.startsWith('video/mp4') ? 'mp4' : 'webm'); dlg(`<h2>Vidéo prête</h2><p>${esc(n)}, ${nf(bl.size / 1e6, 1)} Mo</p><div class="row" style="justify-content:flex-end"><button id="e-c">Fermer</button><button id="e-s" class="go">Enregistrer</button></div>`); $('e-c').onclick = closeDlg; $('e-s').onclick = () => save(n, bl);
}
function board(g, t, scene) { // image, terrain 3D et statistiques sur une même vidéo
  const f = (s, w = 600) => g.font = `${w} ${s}px "Barlow Semi Condensed",sans-serif`, tx = (s, x, y, c = '#f1f2ec', a = 'left') => { g.fillStyle = c; g.textAlign = a; g.textBaseline = 'alphabetic'; g.fillText(s, x, y); }, i = Math.max(0, Math.min(P.n - 1, Math.round((t - P.t0) * P.fps))), S = state3(t);
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#1b1d1a'; g.fillRect(0, 0, 1920, 1080); const vw = 1130, k = vw / W, vh = Math.min(780, Hh * k), y0 = 60; f(26); tx(base(), 20, 40); tx(tc(t), vw + 20, 40, '#a9afa2', 'right'); tx(S.ps ? camText(S) : 'Plan non calé', vw + 50, 40, '#a9afa2'); scene(t, 20, y0, k);
  g.save(); g.translate(vw + 40, y0); G3.draw(g, 1920 - vw - 60, vh, V, { ...S, px: 1.5 }); g.restore(); const Y = y0 + vh + 20, st = [0, 0]; for (let j = 0; j <= i; j++) if (R.own[j] >= 0) st[R.own[j]]++; const s = st[0] + st[1] || 1, p = Math.round(st[0] / s * 100), box = (x, w) => { g.fillStyle = '#242722'; g.beginPath(); g.roundRect(x, Y, w, 1060 - Y, 12); g.fill(); }, u = (1060 - Y) / 300, T2 = P.teams;
  box(20, 560); f(24, 500); tx('Possession', 44, Y + 44, '#a9afa2'); f(70); tx(p + ' %', 44, Y + 125 * Math.max(.9, u)); tx(100 - p + ' %', 556, Y + 125 * Math.max(.9, u), '#f1f2ec', 'right'); const by = Y + 150 * Math.max(.9, u); g.fillStyle = T2[0].color; g.fillRect(44, by, 512 * p / 100, 22); g.fillStyle = T2[1].color; g.fillRect(44 + 512 * p / 100, by, 512 * (1 - p / 100), 22); f(24, 500); tx(T2[0].name, 44, by + 54); tx(T2[1].name, 556, by + 54, '#f1f2ec', 'right');
  box(600, 640); const col = [1050, 1190], n = (q, t) => q.filter(x => x.team === t && x.i <= i).length, rows = [['Passes', R.passes], ['Récupérations', R.changes], ['Frappes', R.A.filter(a => a.type === 'frappe')], ['Buts', R.goals]]; col.forEach((x, t) => { g.fillStyle = T2[t].color; g.beginPath(); g.arc(x, Y + 34, 11, 0, 7); g.fill(); }); const rh = (1060 - Y - 70) / rows.length; rows.forEach(([a, q], r) => { const y = Y + 62 + rh * (r + .55); f(27, 500); tx(a, 624, y); f(34); col.forEach((x, t) => tx(String(n(q, t)), x, y, '#f1f2ec', 'center')); });
  box(1260, 640); f(24, 500); tx('Action', 1284, Y + 44, '#a9afa2'); const a = lastAct(i); { f(24, 500); phAt(i).forEach((q, t) => { const y = 1060 - 52 + t * 32; g.fillStyle = T2[t].color; g.beginPath(); g.arc(1292, y - 8, 8, 0, 7); g.fill(); tx(q ? phInfo(q.type)[0] : '–', 1312, y); }); } if (a) { f(56); tx(TYPES[a.type], 1284, Y + 110, '#ffd84a'); f(30, 500); tx(nameOf(pl(a.pid)) + ', ' + T2[a.team].name, 1284, Y + 154); } const gl = R.goals.filter(q => q.i <= i); if (gl.length) { f(24, 500); tx('Buteurs', 1284, Y + 186, '#a9afa2'); f(28); tx(gl.slice(-3).map(q => `${nameOf(pl(q.pid))} ${tc(timeOf(q.i), 0)}`).join(', '), 1284, Y + 218); }
}
function hud(g, t) { const i = Math.max(0, Math.min(P.n - 1, Math.round((t - P.t0) * P.fps))); let a = 0, b = 0; for (let j = 0; j <= i; j++) { if (R.own[j] === 0) a++; if (R.own[j] === 1) b++; } if (!(a + b)) return; const p = Math.round(a / (a + b) * 100), x = 24, y = Hh - 58, w = 300; g.font = '600 17px "Barlow Semi Condensed",sans-serif'; g.textBaseline = 'middle'; g.fillStyle = '#14160fd9'; g.beginPath(); g.roundRect(x - 8, y - 8, w + 16, 50, 8); g.fill(); g.fillStyle = P.teams[0].color; g.fillRect(x, y + 22, w * p / 100, 12); g.fillStyle = P.teams[1].color; g.fillRect(x + w * p / 100, y + 22, w * (1 - p / 100), 12); g.fillStyle = '#fff'; g.textAlign = 'left'; g.fillText(`${P.teams[0].name} ${p} %`, x, y + 9, w / 2 - 6); g.textAlign = 'right'; g.fillText(`${100 - p} % ${P.teams[1].name}`, x + w, y + 9, w / 2 - 6); }
function minimap(g, t) { const i = Math.round((t - P.t0) * P.fps); if (i < 0 || i >= P.n || !R.Hs[i]) return; const s = 2.6, x0 = W - M.L * s - 24, y0 = Hh - M.l * s - 24; g.save(); g.translate(x0, y0); g.scale(s, s); g.fillStyle = '#2f6438e6'; g.beginPath(); g.roundRect(-3, -3, M.L + 6, M.l + 6, 2); g.fill(); g.strokeStyle = '#ffffffb0'; g.lineWidth = .4; projLines(g, C.I3); for (const p of P.players) { if (p.team > 1) continue; const q = R.field.get(p.id)[i]; if (!q) continue; g.fillStyle = colOf(p); g.strokeStyle = '#14160f'; g.beginPath(); g.arc(q[0], q[1], 1.8, 0, 7); g.fill(); g.stroke(); } const b = R.ballField[i]; if (b) { g.fillStyle = '#ffd84a'; g.beginPath(); g.arc(b[0], b[1], 1.3, 0, 7); g.fill(); g.stroke(); } g.restore(); }

// ---------- Démarrage ----------
// installation comme application (Chrome, Edge)
addEventListener('beforeinstallprompt', e => { e.preventDefault(); const b = $('inst'); b.hidden = false; b.onclick = async () => { e.prompt(); await e.userChoice; b.hidden = true; }; });
const pitchOf = (pts, at, c) => { let g = ''; for (const q of pts) g += `<circle cx="${(q[0] * M.L).toFixed(1)}" cy="${(q[1] * M.l).toFixed(1)}" r="3.4" fill="#ffd84a" fill-opacity=".13"/>`; for (const q of at) g += `<circle cx="${(q[0] * M.L).toFixed(1)}" cy="${(q[1] * M.l).toFixed(1)}" r="1.3" fill="${c}" stroke="#14160f" stroke-width=".35"/>`; return `<svg viewBox="-3 -3 ${M.L + 6} ${M.l + 6}" style="width:100%;display:block;border-radius:6px;margin-top:8px">${turf()}${pitchSVG(.4)}${g}</svg>`; };
async function engine(cb) { let x = 0, y = 0; const up = () => cb((x + y) / 2); const [gz, model] = await Promise.all([grab('moteur.bin', v => { x = v; up(); }), grab('modele-numeros.onnx', v => { y = v; up(); })]); return [new Uint8Array(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), model]; }
const MT = initMatch({ esc, nf, tc, on, W, idb, key, loadVideo, run: () => run(), setView, setTab, setBusy, prog, toast: s => toast(s), edit, render, ask2, dlg, closeDlg, save, csv, seek2, engine, vid2, pitch: pitchOf, autosave, splitAt: (id, i, cb) => { split(id, i, cb); },
  select: (id, i) => { sel = id; vid.pause(); go(i); render(); }, start: l => { if (l.length) $('st-mat').textContent = `Reprendre ${l[0][1]}`; },
  get P() { return P; }, get R() { return R; }, get M() { return M; }, get Hh() { return Hh; }, get file() { return file; }, get busy() { return busy; } });
$('st-mat').onclick = async () => { await MT.ready; setView('mat'); };
window.relance = { MT,  keepers, build: (F, t0, fps) => build(F, t0, fps), get P() { return P; }, get R() { return R; }, pack, go, edit: (w, f) => edit(w, f) };
render(); draw();
