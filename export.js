// Export de la vidéo annotée, image par image : chaque image du fichier d'origine est décodée, dessinée puis réencodée.
// Rien ne dépend de la vitesse de l'ordinateur ; le son d'origine est recopié sans perte quand son format le permet.
let MB; const lib = () => MB ||= import('./mediabunny.js');
const debit = (w, h, f) => Math.round(Math.min(40e6, Math.max(6e6, w * h * Math.min(60, f) * .16)));
// renvoie { w, h, debit } encodables, ou null si ce navigateur ne sait pas faire
export async function possible(w, h, f = 30) {
  if (!globalThis.VideoEncoder) return null; const { canEncodeVideo } = await lib();
  for (const s of [1, 2560 / w, 1920 / w, 1280 / w]) { if (s > 1) continue; const a = Math.round(w * s / 2) * 2, b = Math.round(h * s / 2) * 2, d = debit(a, b, f); if (await canEncodeVideo('avc', { width: a, height: b, bitrate: d }).catch(() => false)) return { w: a, h: b, debit: d }; } return null;
}
const seek = (v, t) => new Promise((r, x) => { const k = setTimeout(() => x(new Error('La vidéo ne répond plus')), 15000); v.onseeked = () => { clearTimeout(k); v.onseeked = null; (v.requestVideoFrameCallback && !document.hidden ? f => { const g = setTimeout(f, 120); v.requestVideoFrameCallback(() => { clearTimeout(g); f(); }); } : f => f())(r); }; v.currentTime = t; });
// dessine(source, t, peindre) : source est une image ou null, peindre(ctx, x, y, l, h) pose l'image d'origine
export async function exporter({ file, canvas, a, b, debit, dessine, avance, signal, secours }) {
  const { Input, BlobSource, MP4, QTFF, WEBM, MATROSKA, Output, Mp4OutputFormat, BufferTarget, CanvasSource, VideoSampleSink, EncodedPacketSink, EncodedAudioPacketSource, AudioSampleSink, AudioSampleSource, canEncodeAudio } = await lib();
  const stop = () => { if (signal.aborted) throw new DOMException('annulé', 'AbortError'); }, input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA] }), out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() }), img = new CanvasSource(canvas, { codec: 'avc', bitrate: debit, keyFrameInterval: 2 });
  let V = null, A = null, ok = false, fps = 30; try { V = await input.getPrimaryVideoTrack(); A = await input.getPrimaryAudioTrack(); ok = !!V && await V.canDecode(); } catch { }
  try { const s = await V.computePacketStats(120); if (s.averagePacketRate > 5 && s.averagePacketRate < 130) fps = s.averagePacketRate; } catch { } out.addVideoTrack(img, { frameRate: Math.round(fps) });
  let son = null, mode = ''; if (A) { try { const c = await A.getDecoderConfig(); if (A.codec === 'aac' && c) { son = new EncodedAudioPacketSource('aac'); mode = 'copie'; } else if (await A.canDecode() && await canEncodeAudio('aac').catch(() => false)) { son = new AudioSampleSource({ codec: 'aac', bitrate: 160000 }); mode = 'code'; } } catch { } } if (son) out.addAudioTrack(son);
  await out.start(); let n = 0;
  const pose = async (src, t, peindre, d) => { stop(); dessine(src, t, peindre); await img.add(Math.max(0, t - a), d); if (++n % 3 === 0) { avance(Math.min(1, (t - a) / (b - a)), n); await new Promise(r => setTimeout(r)); } };
  try {
    const audio = (async () => { if (mode === 'copie') { const S = new EncodedPacketSink(A), cfg = await A.getDecoderConfig(); let p = await S.getPacket(a) || await S.getFirstPacket(), f = true; while (p && p.timestamp < b) { stop(); if (p.timestamp >= a - .03) { await son.add(p.clone({ timestamp: Math.max(0, p.timestamp - a) }), f ? { decoderConfig: cfg } : undefined); f = false; } p = await S.getNextPacket(p); } } else if (mode === 'code') { for await (const s of new AudioSampleSink(A).samples(a, b)) { stop(); s.setTimestamp(Math.max(0, s.timestamp - a)); await son.add(s); s.close(); } } son?.close(); })();
    audio.catch(() => { });
    if (ok) { for await (const s of new VideoSampleSink(V).samples(a, b)) { try { const t = Math.max(a, s.timestamp); await pose(null, t, (g, x, y, l, h) => s.draw(g, x, y, l, h), s.duration || 1 / fps); } finally { s.close(); } } }
    if (!n) { const d = 1 / fps; for (let t = a; t < b; t += d) { stop(); await seek(secours, Math.min(secours.duration - .001, t + d / 2)); await pose(secours, t, (g, x, y, l, h) => g.drawImage(secours, x, y, l, h), d); } } // vidéo que le décodeur direct refuse
    img.close(); await audio.catch(e => { if (e.name === 'AbortError') throw e; console.warn('son', e); }); stop(); await out.finalize(); return { blob: new Blob([out.target.buffer], { type: 'video/mp4' }), images: n, son: mode };
  } catch (e) { await out.cancel().catch(() => { }); throw e; } finally { input.dispose?.(); }
}
