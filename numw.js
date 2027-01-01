// Lecture des numéros de maillot, à part pour ne pas bloquer l'interface.
import * as ort from './ort.mjs';
let s;
onmessage = async e => { const m = e.data; try {
  if (m.type === 'init') { ort.env.wasm.wasmBinary = m.wasm; ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1; ort.env.logLevel = 'error'; s = await ort.InferenceSession.create(m.model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }); postMessage({ type: 'ready' }); }
  else { const o = await s.run({ x: new ort.Tensor('float32', m.x, [m.x.length / 12288, 3, 32, 128]) }), d = await o.p.getData(); postMessage({ type: 'read', p: new Float32Array(d) }); }
} catch (err) { postMessage({ type: 'error', message: String(err?.message || err) }); } };
