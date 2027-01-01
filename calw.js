// Calage automatique en arrière-plan, plan par plan.
import { pitchModel } from './core.js';
import { autoCal, OK_AUTO } from './camera.js';
onmessage = e => { const { lines, pitch, Hh, shots } = e.data, M = pitchModel(...pitch), out = []; for (const [k, [a, b]] of shots.entries()) { postMessage({ p: k / shots.length }); const r = autoCal(lines.slice(a, b), M, 1280, Hh); if (r && r.q >= OK_AUTO) out.push({ i: a + r.i, H: r.H, q: r.q }); } postMessage({ done: out }); };
