// Annotations qui suivent les joueurs : surlignage, projecteur, flèche, lien et zone.
const visible = (n, s, fps) => { if (s < n.s - .5 || s > n.e + .5) return 0; const f = fps * .2; return Math.max(0, Math.min(1, (s - n.s + .5) / f + .15, (n.e + .5 - s) / f + .15)); };
export function enveloppe(p) { // contour convexe, pour qu'une zone ne se croise jamais
  if (p.length < 4) return p; const q = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]), x = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), m = L => { const h = []; for (const v of L) { while (h.length > 1 && x(h[h.length - 2], h[h.length - 1], v) <= 0) h.pop(); h.push(v); } h.pop(); return h; }; return [...m(q), ...m(q.reverse())];
}
// positions au sol, pour le terrain 3D
export const sol = (N, s, fps, ou) => N.map(n => { const a = visible(n, s, fps); if (!a) return null; let p = n.p.map(ou); if (n.st === 'zone') p = enveloppe(p.filter(Boolean)); return { k: n.k, st: n.st, c: n.c, a, pts: p }; }).filter(Boolean);
// C : { fps, px, box(id) -> [x, y, l, h], terrain(id) -> [x, y] en mètres, W, H, vif : lien en cours }
export function dessineNotes(g, N, S, C) {
  const L = N.map(n => [n, n.id === C.vif ? 1 : visible(n, S, C.fps)]).filter(q => q[1]); if (!L.length) return; const { px } = C; g.save();
  const pied = id => { const b = C.box(id); return b && { x: b[0] + b[2] / 2, y: b[1] + b[3], r: Math.max(b[2] * .8, b[3] * .36), h: b[3], b }; };
  const P = L.filter(([n]) => n.st === 'projo').map(([n, a]) => [n, a, pied(n.p[0])]).filter(q => q[2]);
  if (P.length) { // tout s'assombrit, sauf le joueur et le faisceau
    const a = Math.max(...P.map(q => q[1])), G = C.W; g.beginPath(); g.rect(-G, -G, G * 3, G * 3); for (const [, , f] of P) { const u = f.r * 1.25; g.moveTo(f.x + u, f.y); g.ellipse(f.x, f.y, u, u * .36, 0, 0, Math.PI, false); g.lineTo(f.x - u * .62, f.y - f.h * 1.25); g.ellipse(f.x, f.y - f.h * 1.25, u * .62, u * .3, 0, Math.PI, 2 * Math.PI, false); g.closePath(); }
    g.fillStyle = `rgba(8,10,7,${.58 * a})`; g.fill('evenodd');
    for (const [n, a, f] of P) { const u = f.r * 1.25, d = g.createLinearGradient(0, f.y - f.h * 2.6, 0, f.y); d.addColorStop(0, n.c + '00'); d.addColorStop(1, n.c + '55'); g.globalAlpha = a; g.fillStyle = d; g.beginPath(); g.moveTo(f.x - u * .5, f.y - f.h * 2.6); g.lineTo(f.x + u * .5, f.y - f.h * 2.6); g.lineTo(f.x + u, f.y); g.ellipse(f.x, f.y, u, u * .36, 0, 0, Math.PI, false); g.closePath(); g.fill(); g.strokeStyle = n.c; g.lineWidth = 2.5 * px; g.beginPath(); g.ellipse(f.x, f.y, u, u * .36, 0, 0, 7); g.stroke(); }
  }
  for (const [n, a] of L) {
    g.globalAlpha = a; if (n.k === 'halo') { const f = pied(n.p[0]); if (!f || n.st === 'projo') continue;
      if (n.st === 'fleche') { const y = f.y - f.h * 1.12 - 4 * px, t = Math.max(9 * px, f.h * .2); g.fillStyle = n.c; g.strokeStyle = '#000b'; g.lineWidth = 2 * px; g.beginPath(); g.moveTo(f.x, y); g.lineTo(f.x - t, y - t * 1.1); g.lineTo(f.x - t * .42, y - t * 1.1); g.lineTo(f.x - t * .42, y - t * 2.1); g.lineTo(f.x + t * .42, y - t * 2.1); g.lineTo(f.x + t * .42, y - t * 1.1); g.lineTo(f.x + t, y - t * 1.1); g.closePath(); g.stroke(); g.fill(); continue; }
      const u = f.r * 1.45; g.save(); g.translate(f.x, f.y); g.scale(1, .36); const d = g.createRadialGradient(0, 0, u * .15, 0, 0, u); d.addColorStop(0, n.c + '30'); d.addColorStop(.75, n.c + '90'); d.addColorStop(1, n.c + 'd0'); g.fillStyle = d; g.beginPath(); g.arc(0, 0, u, 0, 7); g.fill(); g.restore(); g.strokeStyle = '#000a'; g.lineWidth = 5 * px; g.beginPath(); g.ellipse(f.x, f.y, u, u * .36, 0, 0, 7); g.stroke(); g.strokeStyle = n.c; g.lineWidth = 3 * px; g.stroke(); continue; }
    const F = n.p.map(id => [pied(id), C.terrain(id)]).filter(q => q[0]); if (!F.length) continue;
    if (n.st === 'zone' && F.length > 2) { const h = enveloppe(F.map(([f]) => [f.x, f.y])); g.beginPath(); h.forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); g.closePath(); g.globalAlpha = a * .28; g.fillStyle = n.c; g.fill(); g.globalAlpha = a; g.strokeStyle = '#0008'; g.lineWidth = 5.5 * px; g.lineJoin = 'round'; g.stroke(); g.strokeStyle = n.c; g.lineWidth = 3 * px; g.stroke(); }
    const ligne = n.st !== 'zone' || F.length < 3; for (const [f] of F) { g.strokeStyle = '#0008'; g.lineWidth = 5.5 * px; g.beginPath(); g.ellipse(f.x, f.y, f.r, f.r * .36, 0, 0, 7); g.stroke(); g.strokeStyle = n.c; g.lineWidth = 3 * px; g.stroke(); }
    if (ligne) for (let i = 1; i < F.length; i++) { const [A, p] = F[i - 1], [B, q] = F[i], dx = B.x - A.x, dy = B.y - A.y, bord = f => 1 / Math.hypot(dx / f.r, dy / (f.r * .36)), u = bord(A), v = 1 - bord(B); if (u < v) { g.lineCap = 'round'; g.beginPath(); g.moveTo(A.x + dx * u, A.y + dy * u); g.lineTo(A.x + dx * v, A.y + dy * v); g.strokeStyle = '#0008'; g.lineWidth = 6.5 * px; g.stroke(); g.strokeStyle = n.c; g.lineWidth = 3.6 * px; g.stroke(); }
      if (n.m && p && q) { const t = Math.hypot(p[0] - q[0], p[1] - q[1]).toFixed(1).replace('.', ',') + ' m', s = 13 * px, x = A.x + dx * (u + v) / 2, y = A.y + dy * (u + v) / 2; g.font = `600 ${s}px "Barlow Semi Condensed",sans-serif`; const l = g.measureText(t).width + s; g.fillStyle = '#14160fe6'; g.beginPath(); g.roundRect(x - l / 2, y - s * .8, l, s * 1.6, s * .35); g.fill(); g.fillStyle = n.c; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y + s * .06); } }
  }
  g.restore();
}
