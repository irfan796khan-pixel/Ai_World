// FORMA_SCULPT_V1 (Imran, 4 Dec: "use Forma for the sculptures"): turns a Forma recipe into a 3D model (GLB bytes).
// Runs in its own worker, so a slow or broken recipe never freezes the room; the page stops it after a few seconds.
// Forma (forma-3d 0.4.5, a Rust engine compiled to WebAssembly, GPL-3.0-or-later, see forma/LICENSE) works in a
// sandbox: a recipe can only build shapes. It cannot read files (load() is switched off) or reach the network.
import { loadForma } from './forma_edge.js';

let engine = null;
async function getEngine() {
  if (engine) return engine;
  // fetch as plain bytes: the phone app serves .wasm without the "application/wasm" type
  const bytes = await (await fetch(new URL('./forma.wasm', import.meta.url))).arrayBuffer();
  engine = await loadForma(bytes);
  return engine;
}

self.onmessage = async (e) => {
  const { id, code } = e.data || {};
  try {
    const src = String(code || '');
    if (!src.trim()) throw new Error('empty recipe');
    if (src.length > 8000) throw new Error('recipe too long');
    const eng = await getEngine();
    const s = eng.createSession();
    try {
      const obs = s.eval(src, { strict: true });           // strict: a broken (not watertight) shape is refused
      if (obs && obs.ok === false) throw new Error((obs.text || 'recipe failed').slice(0, 300));
      const glb = s.exportSceneBytes();                     // every named part, with its colour
      if (glb.byteLength > 4e6) throw new Error('model too big');
      const buf = glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength);
      self.postMessage({ id, ok: true, glb: buf, info: obs && obs.text ? String(obs.text).split('\n')[0] : '' }, [buf]);
    } finally { s.free(); }
  } catch (err) {
    if (err && /RuntimeError|unreachable|memory/i.test(String(err.name || '') + String(err.message || ''))) engine = null;   // start fresh next time
    self.postMessage({ id, ok: false, error: String((err && err.message) || err).slice(0, 300) });
  }
};
