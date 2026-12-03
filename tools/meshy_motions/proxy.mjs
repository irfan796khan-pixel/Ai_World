import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, prune, dedup, textureCompress } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(process.argv[2]);
const root = doc.getRoot();
// static copy: drop skin, morph targets, joints/weights, animations
for (const n of root.listNodes()) { n.setSkin(null); }
for (const s of root.listSkins()) s.dispose();
for (const a of root.listAnimations()) a.dispose();
for (const m of root.listMeshes()) { m.setWeights([]); for (const p of m.listPrimitives()) {
  for (const t of p.listTargets()) { p.removeTarget(t); t.dispose(); }
  for (const k of ['JOINTS_0','WEIGHTS_0']) { const a = p.getAttribute(k); if (a) { p.setAttribute(k, null); } } } }
await MeshoptSimplifier.ready;
await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.12, error: 0.002 }),
  textureCompress({ encoder: sharp, targetFormat: 'jpeg', resize: [2048, 2048] }), prune(), dedup());
let tri = 0; for (const m of root.listMeshes()) for (const p of m.listPrimitives()) tri += p.getIndices().getCount() / 3;
console.log('triangles', tri);
await io.write(process.argv[3], doc);
