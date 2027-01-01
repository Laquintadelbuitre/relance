// Sauvegarde en ligne sur le projet Firebase de la personne : matchs et analyses, jamais les vidéos.
// Ni mot de passe ni donnée ne passent ailleurs que chez Google : connexion et base de données sont appelées directement.
const essai = location.hostname === '127.0.0.1' && globalThis.NUAGE_ESSAI, AUTH = essai || 'https://identitytoolkit.googleapis.com', JETON = essai || 'https://securetoken.googleapis.com', BASE = essai || 'https://firestore.googleapis.com', MORCEAU = 900000;
const lire = () => { try { return JSON.parse(localStorage.getItem('relance-nuage') || 'null'); } catch { return null; } }, ecrire = o => { try { o ? localStorage.setItem('relance-nuage', JSON.stringify(o)) : localStorage.removeItem('relance-nuage'); } catch { } };
export class ErreurNuage extends Error { constructor(m, code) { super(m); this.code = code; } }
export function config(t) { // texte copié depuis la console Firebase
  const v = k => t.match(new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"']+)["']`))?.[1], apiKey = v('apiKey'), projectId = v('projectId'); return /^[\w-]{20,60}$/.test(apiKey || '') && /^[a-z0-9-]{4,40}$/.test(projectId || '') ? { apiKey, projectId } : null;
}
export const regles = uid => `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /relance/${uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == '${uid}';
    }
  }
}`;
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }, oct = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const flux = async (u, T, k) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new T(k))).arrayBuffer()), hex = async u => [...new Uint8Array(await crypto.subtle.digest('SHA-256', u))].map(v => v.toString(16).padStart(2, '0')).join('').slice(0, 40), txt = s => new TextEncoder().encode(s);
// ce qui se sauvegarde : m:… (matchs) et nom|taille (analyse d'une vidéo)
export const suivi = k => typeof k === 'string' && (/^m:/.test(k) || /\|\d+$/.test(k) && !/^(v|j|jb|nuage):/.test(k) && !k.startsWith('Exemple simulé.mp4|'));
const photo = h => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(h);
function prepare(s, photos) { if (photos) return s; const j = JSON.parse(s); for (const g of Object.values(j.sig || {})) g.th = (g.th || []).map(t => [t[0], '']); for (const r of Object.values(j.refs || {})) for (const q of Object.values(r)) q.th = []; return JSON.stringify(j); }
function recolle(s, local) { // remet les vignettes déjà présentes sur cet appareil, écarte tout ce qui n'est pas une image
  const j = JSON.parse(s), l = local ? JSON.parse(local) : {}; for (const [k, g] of Object.entries(j.sig || {})) g.th = (g.th || []).map(t => [t[0], photo(t[1]) ? t[1] : (l.sig?.[k]?.th || []).find(z => z[0] === t[0])?.[1] || '']);
  for (const [a, r] of Object.entries(j.refs || {})) for (const [b, q] of Object.entries(r)) { q.th = (q.th || []).filter(photo); if (!q.th.length) q.th = l.refs?.[a]?.[b]?.th || []; } for (const t of j.teams || []) if (t.color && !/^#[0-9a-f]{6}$/i.test(t.color)) t.color = ''; return JSON.stringify(j);
}

export function initNuage(X) { // X : { idb, recu(cle), conflit(noms) -> 'ici' | 'ligne' | null, etat() }
  let S = lire(), jeton = null, fin = 0, I = null, enCours = null, encore = false, tm = 0, dernier = 0; const o = { etat: S ? 'attente' : 'off', detail: '', quand: 0, nb: 0 }, dit = (e, d = '') => { o.etat = e; o.detail = d; X.etat(); };
  const chemin = (c = '') => `projects/${S.projectId}/databases/(default)/documents/relance/${S.uid}${c}`, kI = () => 'nuage:' + S.projectId + ':' + S.uid, garde = () => X.idb('put', kI(), JSON.stringify(I));
  async function post(u, corps, form) { let r; try { r = await fetch(u, { method: 'POST', headers: { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' }, body: form ? new URLSearchParams(corps) : JSON.stringify(corps) }); } catch { throw new ErreurNuage('Pas de connexion', 'reseau'); } const j = await r.json().catch(() => ({})); if (r.ok) return j; const m = j.error?.message || '';
    throw new ErreurNuage(/INVALID_LOGIN|INVALID_PASSWORD|EMAIL_NOT_FOUND|INVALID_EMAIL|MISSING/.test(m) ? 'Adresse e-mail ou mot de passe incorrect' : /TOO_MANY/.test(m) ? 'Trop d\'essais : réessayez dans quelques minutes' : /OPERATION_NOT_ALLOWED|PASSWORD_LOGIN_DISABLED|CONFIGURATION_NOT_FOUND/.test(m) ? 'La connexion par e-mail et mot de passe n\'est pas activée dans Firebase' : /API key/i.test(m) ? 'La clé apiKey de la configuration n\'est pas acceptée' : /TOKEN_EXPIRED|INVALID_REFRESH|USER_(DISABLED|NOT_FOUND)|INVALID_GRANT/i.test(m) ? 'Reconnectez-vous' : 'Firebase a répondu : ' + (m || r.status), /TOKEN_EXPIRED|INVALID_REFRESH|USER_(DISABLED|NOT_FOUND)/.test(m) ? 'session' : 'auth'); }
  async function acces() { if (jeton && Date.now() < fin) return jeton; const r = await post(`${JETON}/v1/token?key=${S.apiKey}`, { grant_type: 'refresh_token', refresh_token: S.refresh }, true); jeton = r.id_token; fin = Date.now() + (+r.expires_in - 120) * 1000; if (r.refresh_token && r.refresh_token !== S.refresh) { S.refresh = r.refresh_token; ecrire(S); } return jeton; }
  async function appel(u, opt = {}, essais = 3) {
    for (let k = 0; ; k++) {
      let r; try { r = await fetch(`${BASE}/v1/${u}`, { ...opt, headers: { Authorization: 'Bearer ' + await acces(), ...(opt.body ? { 'Content-Type': 'application/json' } : {}) } }); } catch (e) { if (e instanceof ErreurNuage) throw e; if (k < essais) { await new Promise(z => setTimeout(z, 600 * 2 ** k)); continue; } throw new ErreurNuage('Pas de connexion', 'reseau'); }
      if (r.ok) return r.json(); const j = await r.json().catch(() => ({})), m = (Array.isArray(j) ? j[0] : j).error || {};
      if (r.status === 401 && k < 1) { jeton = null; continue; } if (r.status >= 500 && k < essais) { await new Promise(z => setTimeout(z, 600 * 2 ** k)); continue; }
      if (r.status === 403) throw new ErreurNuage(/has not been used|disabled/.test(m.message || '') ? 'La base Firestore n\'est pas encore créée dans votre projet' : 'Les règles de Firestore refusent l\'accès', /has not been used|disabled/.test(m.message || '') ? 'base' : 'regles'); if (r.status === 404 && /database/i.test(m.message || '')) throw new ErreurNuage('La base Firestore n\'est pas encore créée dans votre projet', 'base'); if (r.status === 404) throw new ErreurNuage('Fiche introuvable', 'absent'); if (r.status === 429) throw new ErreurNuage('Quota Firebase du jour atteint : la sauvegarde reprendra demain', 'quota'); if (r.status === 409 || m.status === 'FAILED_PRECONDITION' || m.status === 'ALREADY_EXISTS' || m.status === 'ABORTED') throw new ErreurNuage('Modifié ailleurs', 'conflit'); throw new ErreurNuage('Firebase a répondu : ' + (m.message || r.status), 'autre');
    }
  }
  async function liste() { const L = new Map(); let p = ''; do { const r = await appel(`${chemin('/fiches')}?pageSize=300${p ? '&pageToken=' + encodeURIComponent(p) : ''}`); for (const d of r.documents || []) { const f = d.fields; L.set(f.k.stringValue, { id: d.name.split('/').pop(), ut: d.updateTime, h: f.h.stringValue, n: +f.n.integerValue, p: f.p.stringValue, x: !!f.x?.booleanValue, o: +f.o.integerValue }); } p = r.nextPageToken; } while (p); return L; }
  async function envoie(k, s, h, ref) { // les morceaux d'abord, la fiche ensuite : une coupure ne laisse jamais une sauvegarde à moitié écrite
    const id = ref?.id || (await hex(txt(k))).slice(0, 32), p = id + '-' + [...crypto.getRandomValues(new Uint8Array(6))].map(v => v.toString(16).padStart(2, '0')).join(''), z = s === null ? new Uint8Array(0) : await flux(txt(s), CompressionStream, 'gzip'), n = Math.ceil(z.length / MORCEAU), nom = i => chemin(`/morceaux/${p}-${i}`), vieux = ref ? Array.from({ length: ref.n }, (_, i) => ({ delete: chemin(`/morceaux/${ref.p}-${i}`) })) : [];
    try { for (let i = 0; i < n; i++) await appel(nom(i), { method: 'PATCH', body: JSON.stringify({ fields: { d: { bytesValue: b64(z.subarray(i * MORCEAU, (i + 1) * MORCEAU)) } } }) });
      const r = await appel(`projects/${S.projectId}/databases/(default)/documents:commit`, { method: 'POST', body: JSON.stringify({ writes: [{ update: { name: chemin('/fiches/' + id), fields: { k: { stringValue: k }, h: { stringValue: h }, n: { integerValue: String(n) }, p: { stringValue: p }, o: { integerValue: String(z.length) }, x: { booleanValue: s === null }, m: { timestampValue: new Date().toISOString() } } }, currentDocument: ref ? { updateTime: ref.ut } : { exists: false } }, ...vieux] }) }); return r.writeResults[0].updateTime || r.commitTime;
    } catch (e) { for (let i = 0; i < n; i++) appel(nom(i), { method: 'DELETE' }, 0).catch(() => { }); throw e; }
  }
  async function recoit(r) { const L = []; for (let i = 0; i < r.n; i++) L.push(oct((await appel(chemin(`/morceaux/${r.p}-${i}`))).fields.d.bytesValue)); return new TextDecoder().decode(await flux(new Blob(L), DecompressionStream, 'gzip')); }
  async function tour() {
    if (!I) { try { I = JSON.parse(await X.idb('get', kI()) || '{}'); } catch { I = {}; } } const L = await liste(), cles = new Set([...(await X.idb('keys')).filter(suivi), ...L.keys()]), C = []; let nb = 0;
    const pousse = async (k, s, r) => { const t = I[k]?.t || 0, h = s === null ? '' : await hex(txt(s)), ut = await envoie(k, s, h, r); I[k] = { ut, h, t: I[k]?.t || 0, d: (I[k]?.t || 0) !== t }; await garde(); }, tire = async (k, r) => { const t = I[k]?.t || 0; if (r.x) { if ((I[k]?.t || 0) === t) { await X.idb('put', k, null); I[k] = { ut: r.ut, h: '', t, d: false }; } } else { const s = recolle(await recoit(r), await X.idb('get', k)); if ((I[k]?.t || 0) !== t) return; I[k] = { ut: r.ut, h: r.h, t, d: false }; await X.idb('put', k, s); } await garde(); await X.recu(k); };
    for (const k of cles) {
      const r = L.get(k), e = I[k]; if (r && e && e.ut === r.ut && !e.d) { if (!r.x) nb++; continue; }
      const brut = await X.idb('get', k), s = typeof brut === 'string' ? prepare(brut, S.photos) : null, h = s === null ? '' : await hex(txt(s)); dit('envoi', /^m:/.test(k) ? 'Match' : k.replace(/\|\d+$/, ''));
      if (!r) { if (s !== null) await pousse(k, s, null); }
      else if (r.h === h && r.x === (s === null)) { I[k] = { ut: r.ut, h, t: e?.t || 0, d: false }; await garde(); }
      else if (e && e.ut === r.ut) { if (h === e.h && s !== null) { e.d = false; await garde(); } else await pousse(k, s, r); }
      else if (!e && s === null || e && (!e.d || h === e.h)) await tire(k, r);
      else if (r.x) await pousse(k, s, r); // supprimé ailleurs mais modifié ici : on garde
      else C.push([k, s, r]);
      if (await X.idb('get', k)) nb++;
    }
    if (C.length) { const v = await X.conflit(C.map(c => c[0])); if (v) for (const [k, s, r] of C) v === 'ici' ? await pousse(k, s, r) : await (I[k] = { ...(I[k] || {}), d: false }, tire(k, r)); else throw new ErreurNuage('Une version reste à choisir', 'choix'); }
    o.nb = nb; o.poids = [...L.values()].reduce((a, r) => a + r.o, 0);
  }
  async function sync() {
    if (!S) return; if (enCours) { encore = true; return enCours; } clearTimeout(tm); dit('envoi'); enCours = (async () => { try { await tour(); dernier = o.quand = Date.now(); o.code = ''; dit('ok'); } catch (e) { if (!(e instanceof ErreurNuage)) console.error(e); o.code = e.code || ''; if (e.code === 'conflit') encore = true; dit(e.code === 'reseau' ? 'hors' : 'erreur', e.message); } })(); await enCours; enCours = null; if (encore) { encore = false; if (S) plan(3000); } else if (S && ['hors', 'erreur'].includes(o.etat) && !['session', 'auth', 'regles', 'base', 'choix'].includes(o.code)) plan(o.etat === 'hors' ? 30000 : 600000);
  }
  const plan = ms => { clearTimeout(tm); tm = setTimeout(sync, ms); };
  async function touche(k) { if (!S || !suivi(k)) return; if (!I) { try { I = JSON.parse(await X.idb('get', kI()) || '{}'); } catch { I = {}; } } const e = I[k] ||= { ut: '', h: null, t: 0 }; e.t = (e.t || 0) + 1; e.d = true; garde(); if (o.etat === 'ok') dit('attente'); plan(12000); }
  addEventListener('online', () => plan(1000)); document.addEventListener('visibilitychange', () => { if (!S) return; if (document.hidden) { if (I && Object.values(I).some(e => e.d)) sync(); } else if (Date.now() - dernier > 60000) plan(500); }); if (S) plan(1500);
  return { o, sync, touche, get on() { return !!S; }, get compte() { return S; },
    async connecte(c, email, mdp, photos) { const r = await post(`${AUTH}/v1/accounts:signInWithPassword?key=${c.apiKey}`, { email, password: mdp, returnSecureToken: true }); S = { ...c, email: r.email, uid: r.localId, refresh: r.refreshToken, photos }; jeton = r.idToken; fin = Date.now() + (+r.expiresIn - 120) * 1000; I = null; ecrire(S); await sync(); },
    photos(v) { S.photos = v; ecrire(S); for (const e of Object.values(I || {})) e.d = true; sync(); },
    quitte() { clearTimeout(tm); S = null; I = null; jeton = null; ecrire(null); dit('off'); } };
}
