// Export de la vidéo annotée, image par image : chaque image du fichier d'origine est décodée, dessinée puis réencodée.
// Rien ne dépend de la vitesse de l'ordinateur ; le son d'origine est recopié sans perte quand son format le permet.
let MB; const lib = () => MB ||= import('./mediabunny.js');
let HE; const enc = () => HE ||= import('./h264.js');
// L'encodeur est fourni avec Relance : ceux des navigateurs ne respectent pas toujours la qualité demandée (0,5 Mbit/s au lieu de 8 sur un Mac).
// Ici la qualité est constante : le poids du fichier s'adapte à l'image, jamais l'inverse.
export const possible = (w, h) => !!(globalThis.WebAssembly && globalThis.Worker) && { w: w & ~1, h: h & ~1 };
const seek = (v, t) => new Promise((r, x) => { const k = setTimeout(() => x(new Error('La vidéo ne répond plus')), 15000); v.onseeked = () => { clearTimeout(k); v.onseeked = null; (v.requestVideoFrameCallback && !document.hidden ? f => { const g = setTimeout(f, 120); v.requestVideoFrameCallback(() => { clearTimeout(g); f(); }); } : f => f())(r); }; v.currentTime = t; });
// dessine(source, t, peindre) : source est une image ou null, peindre(ctx, x, y, l, h) pose l'image d'origine
export async function exporter({ file, canvas, a, b, qualite = 18, dessine, avance, signal, secours }) {
  const { Input, BlobSource, MP4, QTFF, WEBM, MATROSKA, VideoSampleSink, EncodedPacketSink, AudioSampleSink } = await lib();
  const stop = () => { if (signal.aborted) throw new DOMException('annulé', 'AbortError'); }, input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA] }), parts = [];
  let V = null, A = null, ok = false, fps = 30; try { V = await input.getPrimaryVideoTrack(); A = await input.getPrimaryAudioTrack(); ok = !!V && await V.canDecode(); } catch { }
  try { const s = await V.computePacketStats(120); if (s.averagePacketRate > 5 && s.averagePacketRate < 130) fps = s.averagePacketRate; } catch { }
  const long = b - a > 240, out = await (await enc()).createH264MP4WorkerEncoder({ width: canvas.width, height: canvas.height, frameRate: fps, quantizationParameter: qualite, speed: 2, groupOfPictures: 25, ...(long ? { onData: d => parts.push(new Blob([d])) } : {}) }); // plus de 4 min : le fichier est rendu par morceaux pour ménager la mémoire
  let mode = '', cfg = null, n = 0; try { cfg = A && await A.getDecoderConfig(); mode = !A ? '' : A.codec === 'aac' && cfg ? 'copie' : await A.canDecode() ? 'code' : ''; } catch { } if (mode) out.addAudioTrack({ codec: 'aac', sampleRate: cfg?.sampleRate || A.sampleRate, numberOfChannels: cfg?.numberOfChannels || A.numberOfChannels, ...(mode === 'copie' ? { description: cfg.description } : { bitrate: 160000 }) });
  const pose = async (src, t, peindre, d) => { stop(); dessine(src, t, peindre); await out.addFrame(canvas, { duration: d }); if (++n % 3 === 0) { avance(Math.min(1, (t - a) / (b - a)), n); await new Promise(r => setTimeout(r)); } };
  try {
    const audio = (async () => { if (mode === 'copie') { const S = new EncodedPacketSink(A); let p = await S.getPacket(a) || await S.getFirstPacket(); while (p && p.timestamp < b) { stop(); if (p.timestamp >= a - .03) out.addAudioChunk(p.data, p.duration || undefined); p = await S.getNextPacket(p); } } else if (mode === 'code') { for await (const s of new AudioSampleSink(A).samples(a, b)) { stop(); const q = s.toAudioBuffer(); s.close(); await out.addAudio(q); } } })();
    audio.catch(() => { });
    if (ok) { for await (const s of new VideoSampleSink(V).samples(a, b)) { try { const t = Math.max(a, s.timestamp); await pose(null, t, (g, x, y, l, h) => s.draw(g, x, y, l, h), s.duration || 1 / fps); } finally { s.close(); } } }
    if (!n) { const d = 1 / fps; for (let t = a; t < b; t += d) { stop(); await seek(secours, Math.min(secours.duration - .001, t + d / 2)); await pose(secours, t, (g, x, y, l, h) => g.drawImage(secours, x, y, l, h), d); } } // vidéo que le décodeur direct refuse
    await audio.catch(e => { if (e.name === 'AbortError') throw e; console.warn('son', e); }); stop(); const f = await out.finalize(); return { blob: new Blob(long ? parts : [f], { type: 'video/mp4' }), images: n, son: mode };
  } finally { out.delete(); input.dispose?.(); }
}
