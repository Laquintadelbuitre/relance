// Analyse sur un serveur personnel (Modal) : envoi de la vidéo par morceaux, suivi, résultat. La clé reste dans ce navigateur.
const lire = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, ecrire = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { } };
// hébergé par le serveur lui-même, le site ne parle qu'à lui ; ailleurs, l'adresse se règle
const fixe = /\.modal\.run$|^127\.0\.0\.1$/.test(location.hostname) && !lire('relance-serveur'); let cle = lire('relance-cle'), base = fixe ? location.origin : lire('relance-serveur'), lien = null;
const adresse = a => { const m = String(a || '').trim().match(/^(?:https:\/\/)?([a-z0-9-]+(?:\.[a-z0-9-]+)*\.modal\.run)(?:[/?#].*)?$/i); return m ? 'https://' + m[1].toLowerCase() : /^http:\/\/127\.0\.0\.1:\d+$/.test(a) && location.hostname === '127.0.0.1' ? a : ''; };
// lien personnel affiché à l'installation : …/#cle=XXXX ; la clé est retirée de la barre d'adresse
// depuis le site : …/#serveur=https://….modal.run&cle=XXXX ; rien n'est enregistré sans l'accord de la personne
{ const h = new URLSearchParams(location.hash.slice(1)), c = h.get('cle'), a = h.get('serveur'); if (c !== null) history.replaceState(null, '', location.pathname); if (/^[A-Za-z0-9_-]{16,80}$/.test(c || '')) { if (!a && fixe) { cle = c; ecrire('relance-cle', cle); } else if (!fixe && adresse(a)) { if (adresse(a) === base) { cle = c; ecrire('relance-cle', cle); } else lien = { base: adresse(a), cle: c }; } }
  // la première visite recharge la page : la demande est gardée jusqu'à la réponse
  try { const k = 'relance-lien'; if (lien) sessionStorage.setItem(k, JSON.stringify(lien)); else if (!fixe) { const g = JSON.parse(sessionStorage.getItem(k) || 'null'); if (g && adresse(g.base)) lien = g; } } catch { } }
const attends = ms => new Promise(r => setTimeout(r, ms));
export class ErreurServeur extends Error { }
async function appel(chemin, o = {}, essais = 4) {
  for (let k = 0; ; k++) {
    let r; try { r = await fetch(base + chemin, { ...o, headers: { ...o.headers, Authorization: 'Bearer ' + cle } }); } catch (e) { if (o.signal?.aborted) throw e; if (k < essais) { await attends(700 * 2 ** k); continue; } throw new ErreurServeur('Le serveur ne répond pas. Vérifiez votre connexion'); }
    if (r.ok) return r.json(); if (r.status === 401) throw new ErreurServeur("Clé d'accès incorrecte"); if (r.status >= 500 && k < essais) { await attends(700 * 2 ** k); continue; }
    let d = ''; try { d = (await r.json()).detail; } catch { } throw new ErreurServeur(typeof d === 'string' && d ? d : `Le serveur a répondu ${r.status}`);
  }
}
export const serveur = { fixe, get lien() { return lien; }, oublier() { lien = null; try { sessionStorage.removeItem('relance-lien'); } catch { } }, get pret() { return !!cle && !!base; }, get cle() { return cle; }, get base() { return base; }, regler(a, c) { if (!fixe) { const b = adresse(a); if (!b) throw new ErreurServeur('Adresse incorrecte : elle se termine par .modal.run'); base = b; ecrire('relance-serveur', b); } cle = c.trim(); ecrire('relance-cle', cle); }, remettre([b, c]) { if (!fixe) { base = b; ecrire('relance-serveur', b); } cle = c; ecrire('relance-cle', c); }, bonjour: () => appel('/api/bonjour', {}, 2) };
const mo = v => (v / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 0 }), nouvel = () => [...crypto.getRandomValues(new Uint8Array(12))].map(v => v.toString(16).padStart(2, '0')).join('');
// envoie une ou plusieurs vidéos, lance le calcul et attend le résultat ; avance(part de 0 à 1, titre, détail)
async function travail(fichiers, demande, avance, signal) {
  const b = await appel('/api/bonjour', { signal }), { morceau, maxi } = b; if ((b.v || 1) < 2 && (fichiers.length > 1 || demande.type === 'pano')) throw new ErreurServeur('Votre serveur est d\'une version plus ancienne : réinstallez-le pour les panoramas'); for (const f of fichiers) if (f.size > maxi) throw new ErreurServeur(`Vidéo trop lourde pour le serveur : ${Math.round(maxi / 2 ** 30)} Go au maximum. Découpez-la d'abord`);
  const L = fichiers.map(f => ({ f, id: nouvel(), morceaux: Math.ceil(f.size / morceau) })), file = L.flatMap(l => Array.from({ length: l.morceaux }, (_, i) => [l, i])), total = L.reduce((s, l) => s + l.f.size, 0), id = L[0].id, titre = L.length > 1 ? 'Envoi des deux vidéos' : 'Envoi de la vidéo'; let env = 0, t0 = Date.now();
  const stop = () => { for (const l of L) appel('/api/analyse/' + l.id, { method: 'DELETE' }, 1).catch(() => { }); };
  try {
    const un = async () => { while (file.length) { const [l, i] = file.shift(), p = l.f.slice(i * morceau, (i + 1) * morceau); await appel(`/api/envoi/${l.id}/${i}`, { method: 'POST', body: p, signal, headers: { 'Content-Type': 'application/octet-stream' } }); env += p.size; const r = (Date.now() - t0) / env * (total - env) / 1000; avance(env / total * .4, titre, `${mo(env)} Mo sur ${mo(total)}${env < total ? `, environ ${Math.max(1, Math.round(r))} s restantes` : ''}.`); } };
    avance(0, titre, `0 Mo sur ${mo(total)}.`); await Promise.all([un(), un(), un()]);
    await appel('/api/analyse/' + id, { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...demande, morceaux: L[0].morceaux, taille: L[0].f.size, ...(L[1] ? { b: { id: L[1].id, morceaux: L[1].morceaux, taille: L[1].f.size } } : {}) }) }); t0 = Date.now();
    for (; ;) { const e = await appel('/api/etat/' + id, { signal }); if (e.erreur) throw new ErreurServeur(e.erreur); if (e.fini) return e.resultat; if (e.avance) { const [f, t, q] = e.avance; avance(.4 + .58 * f / t, q, f ? `${f} images sur ${t}, sur le serveur.` : 'Sur le serveur.'); } else avance(.4, 'Démarrage du serveur', `La carte graphique se prépare, en général moins d'une minute. ${Math.round((Date.now() - t0) / 1000)} s.`); await attends(1000); }
  } catch (e) { stop(); throw e; }
}
// demande : { debut, fin, fps, type } ; renvoie { frames, joueurs, gpu, duree, temps }
export const analyser = (fichier, demande, avance, signal) => travail([fichier], demande, avance, signal);
// demande : { debut, fin, fps, q, W, dt } ; renvoie { dt, i0, H, M, pers, balles, joueurs }
export const lier = (A, B, demande, avance, signal) => travail([A, B], demande, avance, signal);
