// girl_materials.js  —  GIRL_MATERIALS_V1
// Makes her clothes look like real cloth and leather (three.js r147, classic build, global THREE).
//
//   const report = window.tuneGirlMaterials(gltf.scene, renderer, opts);   // call once after load (safe to call again)
//
// Her model has ONE material ("Girl_Material") on two skinned meshes ("Girl" = body + tee + jeans + shoes + face + hair,
// "Jacket" = the leather jacket). So this file does not swap whole materials. It clones the material per mesh and adds a
// small shader patch that finds each garment by its own texture colour and its height on the body:
//   leather jacket  -> fine leather grain (bump), a bit less shine than before, soft room reflections
//   white tee       -> cotton jersey knit (bump), matte (roughness 0.95), no shine
//   jeans           -> denim twill (bump), roughness 0.9
//   skin, hair, face, eyes, teeth, shoes -> left exactly as they were (the patch has zero effect there)
// Morph targets (face) and skinning are untouched: only the fragment shading changes, the geometry is not edited.
// All textures are drawn on <canvas> (no downloads), 512 x 512, seeded so they are the same every time.
//
// opts (all optional):
//   heightMeters   her height in the scene (default 1.9) – sets the real-world size of grain / knit / twill
//   env            true (default) = give the clothes soft reflections from THREE.RoomEnvironment (if loaded)
//   leatherRoughAdd  how much less shiny the leather gets (default 0.10 added to its roughness)
//   leatherEnv / clothEnv   reflection strength (default 0.5 / 0.1)
//   bump           multiplier for all bump strengths (default 1)
//   debug          'class' paints leather red, tee green, denim blue (to check the masks)
(function () {
  'use strict';
  if (!window.THREE) { console.warn('girl_materials.js: THREE not loaded'); return; }
  const THREE = window.THREE;
  const VERSION = 'GIRL_MATERIALS_V1';
  const TILE_M = 0.024;          // one pattern tile = 2.4 cm of real cloth (512 px -> 0.047 mm per pixel)

  // ---------------------------------------------------------------- seeded random + tileable noise
  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hash2(i, j, s) { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
  const fade = (t) => t * t * (3 - 2 * t);
  // value noise that repeats every `period` lattice cells; x,y in lattice units
  function vnoise(x, y, period, seed) {
    const xi = Math.floor(x), yi = Math.floor(y), fx = fade(x - xi), fy = fade(y - yi);
    const m = (v) => ((v % period) + period) % period;
    const a = hash2(m(xi), m(yi), seed), b = hash2(m(xi + 1), m(yi), seed), c = hash2(m(xi), m(yi + 1), seed), d = hash2(m(xi + 1), m(yi + 1), seed);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  // fbm over a tile of N pixels, base period p0 cells, octaves
  function fbm(px, py, N, p0, oct, seed) {
    let v = 0, amp = 0.5, tot = 0, p = p0;
    for (let o = 0; o < oct; o++) { v += amp * vnoise(px / N * p, py / N * p, p, seed + o * 101); tot += amp; amp *= 0.5; p *= 2; }
    return v / tot;
  }
  function normalize01(arr) { let lo = Infinity, hi = -Infinity; for (const v of arr) { if (v < lo) lo = v; if (v > hi) hi = v; } const k = hi > lo ? 1 / (hi - lo) : 0; for (let i = 0; i < arr.length; i++) arr[i] = (arr[i] - lo) * k; return arr; }
  function blur(src, N, r) {                    // small box blur that wraps around (keeps the tile seamless)
    const tmp = new Float32Array(N * N), out = new Float32Array(N * N), n = 2 * r + 1;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let k = -r; k <= r; k++) s += src[y * N + ((x + k + N) % N)]; tmp[y * N + x] = s / n; }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let k = -r; k <= r; k++) s += tmp[((y + k + N) % N) * N + x]; out[y * N + x] = s / n; }
    return out;
  }

  // ---------------------------------------------------------------- the three cloth height maps (one tile = TILE_M)
  // LEATHER: pebbled grain = Worley cells (~1.7 mm) with soft creases between them + tiny pores
  function leatherHeight(N, seed) {
    const C = 14, rnd = mulberry32(seed), pts = [];
    for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) pts.push([(i + 0.15 + 0.7 * rnd()) / C * N, (j + 0.15 + 0.7 * rnd()) / C * N, 0.75 + 0.25 * rnd()]);
    const h = new Float32Array(N * N), cs = N / C;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const ci = Math.floor(x / cs), cj = Math.floor(y / cs); let f1 = 1e9, f2 = 1e9, top = 1;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = ci + di, jj = cj + dj, p = pts[((jj % C + C) % C) * C + ((ii % C + C) % C)];
        const px = p[0] + Math.floor(ii / C) * N, py = p[1] + Math.floor(jj / C) * N;
        const dx = x - px, dy = y - py, d = Math.sqrt(dx * dx + dy * dy);
        if (d < f1) { f2 = f1; f1 = d; top = p[2]; } else if (d < f2) f2 = d;
      }
      const edge = Math.min(1, (f2 - f1) / (cs * 0.32));            // 0 at the crease, 1 inside a pebble
      const dome = 1 - Math.min(1, f1 / (cs * 0.85));                 // pebbles are slightly domed
      h[y * N + x] = top * (Math.sqrt(edge) * 0.75 + dome * 0.25);
    }
    // pores + very fine roughness
    const rnd2 = mulberry32(seed + 7);
    for (let k = 0; k < 900; k++) { const px = Math.floor(rnd2() * N), py = Math.floor(rnd2() * N), r = 1 + Math.floor(rnd2() * 2);
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r) { const i = ((py + dy + N) % N) * N + ((px + dx + N) % N); h[i] *= 0.55; } }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] += 0.10 * (fbm(x, y, N, 64, 2, seed + 3) - 0.5);
    return normalize01(blur(h, N, 1));
  }
  // COTTON JERSEY: knit "V" loops in columns (wales ~1.2 mm, courses ~0.9 mm), a little uneven like real yarn
  function jerseyHeight(N, seed) {
    const W = 20, Cn = 26, h = new Float32Array(N * N), cw = N / W, ch = N / Cn;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const wi = Math.floor(x / cw), ci = Math.floor(y / ch), u = x / cw - wi, v = y / ch - ci;
      const a = Math.abs(u - 0.5) * 2;                                // 0 = middle of the wale, 1 = edge
      const legC = 0.5 + 0.38 * (v - 0.5);                            // the two legs lean in -> V shape
      const d = (a - legC) / 0.30;
      let loop = Math.exp(-d * d) * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, v * 0.9 + 0.05))), 0.6);
      loop *= 0.85 + 0.3 * hash2(wi % W, ci % Cn, seed);              // each loop a bit different
      h[y * N + x] = loop + 0.12 * fbm(x, y, N, 128, 1, seed + 5);   // fibre fuzz
    }
    return normalize01(blur(h, N, 1));
  }
  // DENIM: 3/1 twill diagonal ribs (~1.2 mm) + slubby weft streaks + fibre noise
  function twillHeight(N, seed) {
    const L = 20, h = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const t = (x * L + y * 2 * L) / N;                               // integer multiples -> seamless
      const f = t - Math.floor(t), rib = Math.pow(Math.sin(Math.PI * f), 1.5);
      const step = 0.78 + 0.22 * Math.pow(Math.sin(Math.PI * ((y * 3 * L / N) % 1)), 2);   // yarn crossings along the rib
      const slub = 0.8 + 0.4 * vnoise(x / N * 3, y / N * 48, 48, seed) * 1.0;            // streaky weft (repeats: 3 x 48 cells)
      h[y * N + x] = rib * step * slub + 0.10 * fbm(x, y, N, 128, 1, seed + 9);
    }
    return normalize01(blur(h, N, 1));
  }

  function makeTextures(seed) {
    const N = 512;
    const L = leatherHeight(N, seed + 11), J = jerseyHeight(N, seed + 22), T = twillHeight(N, seed + 33);
    const pat = document.createElement('canvas'); pat.width = pat.height = N;
    const ctx = pat.getContext('2d'), img = ctx.createImageData(N, N), d = img.data;
    for (let i = 0; i < N * N; i++) { d[i * 4] = L[i] * 255; d[i * 4 + 1] = J[i] * 255; d[i * 4 + 2] = T[i] * 255; d[i * 4 + 3] = 255; }
    ctx.putImageData(img, 0, 0);
    // low-frequency variation: R = soft leather wrinkles / wear, G = cloth unevenness, B = spare noise
    const M = 256, var_ = document.createElement('canvas'); var_.width = var_.height = M;
    const c2 = var_.getContext('2d'), im2 = c2.createImageData(M, M), e = im2.data;
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
      const i = (y * M + x) * 4;
      const wr = fbm(x, y, M, 4, 4, seed + 44), cr = 1 - Math.abs(2 * fbm(x + 37, y + 11, M, 3, 3, seed + 45) - 1);   // ridged = creases
      e[i] = Math.min(255, (0.55 * wr + 0.45 * Math.pow(cr, 3)) * 255);
      e[i + 1] = fbm(x, y, M, 8, 3, seed + 46) * 255; e[i + 2] = fbm(x, y, M, 16, 2, seed + 47) * 255; e[i + 3] = 255;
    }
    c2.putImageData(im2, 0, 0);
    const mk = (cv) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.LinearEncoding;
      t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.generateMipmaps = true; t.needsUpdate = true; return t; };
    return { pat: mk(pat), vari: mk(var_), canvases: [pat, var_] };
  }

  // ---------------------------------------------------------------- shader patch
  const VERT_PARS = '\nvarying vec3 vTgPos;\nvarying vec3 vTgNrm;\n';
  const VERT_MAIN = '\nvTgPos = position;\nvTgNrm = normal;\n';   // rest-pose (bind) position: the pattern sticks to the cloth while she moves

  const FRAG_PARS = `
varying vec3 vTgPos;
varying vec3 vTgNrm;
uniform sampler2D tgPat;
uniform sampler2D tgVar;
uniform float tgFreq;      // tiles per model unit
uniform float tgKind;      // 0 = body mesh, 1 = jacket mesh
uniform vec4 tgBand;       // normalized heights: shoe top, waist (tee/jeans line), jeans top limit, neck
uniform vec2 tgYRange;     // model min y, max y
uniform vec4 tgRough;      // leather add, leather min, tee, denim
uniform vec3 tgBump;       // bump depth (model units) leather, tee, denim
uniform vec3 tgEnv;        // reflection strength leather, tee, denim
uniform float tgDebug;
float tgWL = 0.0, tgWS = 0.0, tgWD = 0.0;
vec3 tgTriW;
vec3 tgTri(sampler2D t, vec3 p) {
  return texture2D(t, p.zy).rgb * tgTriW.x + texture2D(t, p.xz).rgb * tgTriW.y + texture2D(t, p.xy).rgb * tgTriW.z;
}
vec3 tgPerturb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir) {
  vec3 sx = dFdx(surf_pos), sy = dFdy(surf_pos);
  vec3 R1 = cross(sy, surf_norm), R2 = cross(surf_norm, sx);
  float det = dot(sx, R1) * faceDir;
  if (abs(det) < 1e-12) return surf_norm;
  vec3 g = sign(det) * (dHdxy.x * R1 + dHdxy.y * R2);
  return normalize(abs(det) * surf_norm - g);
}
`;
  // runs right after the colour texture is read: find which garment this pixel is
  const FRAG_CLASSIFY = `
{
  vec3 c = diffuseColor.rgb;
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float neutral = 1.0 - smoothstep(0.12, 0.26, (mx - mn) / (mx + 0.03));   // greys/black/white = cloth, skin & hair are coloured
  float h = (vTgPos.y - tgYRange.x) / (tgYRange.y - tgYRange.x);
  if (tgKind > 0.5) {
    float white = smoothstep(0.50, 0.70, lum) * step(0.64, h);   // only the collar can show the white tee; light streaks lower down are bleed
    tgWL = neutral * (1.0 - white);
    tgWS = neutral * white;
    // grey smears on the jacket edges/lining come from texture bleed: pull them to the leather colour
    float smear = tgWL * smoothstep(0.012, 0.04, lum);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.010, 0.0095, 0.009), smear);
  } else {
    float body = step(tgBand.x, h) * step(h, tgBand.w);                     // not shoes, not head
    float white = smoothstep(0.30, 0.50, lum);
    float upper = step(tgBand.y, h);                                         // above the tee/jeans line
    tgWS = neutral * body * white * upper;
    tgWD = neutral * body * step(h, tgBand.z) * (1.0 - tgWS) * (1.0 - white * step(h, 0.10));   // white near the floor = sneakers
  }
}
`;
  const FRAG_ROUGH = `
vec3 tgP = vTgPos * tgFreq;
{
  vec3 an = abs(normalize(vTgNrm)); an = an * an * an * an; tgTriW = an / (an.x + an.y + an.z + 1e-5);
}
vec3 tgPt = tgTri(tgPat, tgP);                       // r = leather grain, g = jersey knit, b = denim twill
vec3 tgPl = tgTri(tgVar, tgP * 0.13 + 0.37);         // big soft variation (wrinkles, wear)
float tgHL = tgPt.r * 0.8 + tgPl.r * 0.6;
float tgHS = tgPt.g;
float tgHD = tgPt.b;
{
  float wAll = tgWL + tgWS + tgWD;
  // leather: same shine pattern as before, a bit rougher; pebble tops smooth, creases and worn areas rougher
  float rL = clamp(roughnessFactor + tgRough.x + (0.5 - tgPt.r) * 0.10 + (tgPl.r - 0.5) * 0.10, tgRough.y, 0.85);
  float rS = clamp(tgRough.z + (tgPl.g - 0.5) * 0.04, 0.0, 1.0);
  float rD = clamp(tgRough.w + (tgPt.b - 0.5) * 0.06, 0.0, 1.0);
  roughnessFactor = roughnessFactor * (1.0 - wAll) + rL * tgWL + rS * tgWS + rD * tgWD;
  // micro shading in the cloth colour (knit valleys / twill ribs a touch darker)
  diffuseColor.rgb *= 1.0 + tgWS * ((tgHS - 0.5) * 0.10 + (tgPl.g - 0.5) * 0.05) + tgWD * ((tgHD - 0.5) * 0.16 + (tgPl.g - 0.5) * 0.06);
}
`;
  const FRAG_METAL = `
metalnessFactor *= 1.0 - clamp(tgWL + tgWS + tgWD, 0.0, 1.0);
`;
  const FRAG_NORMAL = `
{
  vec2 dL = vec2(dFdx(tgHL), dFdy(tgHL)), dS = vec2(dFdx(tgHS), dFdy(tgHS)), dD = vec2(dFdx(tgHD), dFdy(tgHD));
  vec2 dH = dL * (tgWL * tgBump.x) + dS * (tgWS * tgBump.y) + dD * (tgWD * tgBump.z);
  if (tgWL + tgWS + tgWD > 0.001) normal = tgPerturb(-vViewPosition, normal, dH, faceDirection);
}
`;
  const FRAG_ENV = `
vec3 tgIrr0 = iblIrradiance, tgRad0 = radiance;
#include <lights_fragment_maps>
{
  float k = tgWL * tgEnv.x + tgWS * tgEnv.y + tgWD * tgEnv.z;     // 0 on skin/hair/face -> they look exactly as before
  iblIrradiance = tgIrr0 + (iblIrradiance - tgIrr0) * k;
  radiance = tgRad0 + (radiance - tgRad0) * k;
}
`;
  const FRAG_END = `
#include <dithering_fragment>
if (tgDebug > 0.5) gl_FragColor = vec4(tgWL, tgWS, tgWD, 1.0);
`;

  function patchMaterial(mat, uniforms) {
    mat.onBeforeCompile = function (shader) {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>' + VERT_PARS)
        .replace('#include <begin_vertex>', '#include <begin_vertex>' + VERT_MAIN);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>' + FRAG_PARS)
        .replace('#include <map_fragment>', '#include <map_fragment>' + FRAG_CLASSIFY)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>' + FRAG_ROUGH)
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>' + FRAG_METAL)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + FRAG_NORMAL)
        .replace('#include <lights_fragment_maps>', FRAG_ENV)
        .replace('#include <dithering_fragment>', FRAG_END);
    };
    mat.customProgramCacheKey = function () { return VERSION; };
    mat.extensions = Object.assign({}, mat.extensions, { derivatives: true });
    mat.needsUpdate = true;
  }

  function getEnv(renderer) {
    if (renderer.__tgGirlEnv) return renderer.__tgGirlEnv;
    if (!THREE.RoomEnvironment || !THREE.PMREMGenerator) return null;
    try { const pm = new THREE.PMREMGenerator(renderer); const env = new THREE.RoomEnvironment(); const rt = pm.fromScene(env, 0.04); pm.dispose();
      if (env.dispose) env.dispose(); renderer.__tgGirlEnv = rt.texture; return rt.texture; } catch (e) { console.warn('girl_materials: no env map', e); return null; }
  }

  function tuneGirlMaterials(root, renderer, opts) {
    opts = opts || {};
    if (!root) throw new Error('tuneGirlMaterials: no root');
    if (root.userData.__tgGirl) {                                        // already done: only update the live values
      const prev = root.userData.__tgGirl; if (Object.keys(opts).length) applyOpts(prev.uniforms, opts, prev.unitsPerMeter);
      return Object.assign({}, prev.report, { alreadyApplied: true });
    }
    const meshes = []; root.traverse((o) => { if (o.isMesh && o.material && !Array.isArray(o.material)) meshes.push(o); });
    if (!meshes.length) return { changed: [], note: 'no meshes found' };
    // model height (bind pose) from the biggest mesh = her body
    let body = meshes[0];
    for (const m of meshes) { const c = m.geometry.attributes.position.count; if (c > body.geometry.attributes.position.count) body = m; }
    body.geometry.computeBoundingBox();
    const bb = body.geometry.boundingBox, H = bb.max.y - bb.min.y;
    const heightM = opts.heightMeters || 1.9, unitsPerMeter = H / heightM;
    const tex = makeTextures(opts.seed || 1234);
    const env = opts.env === false || !renderer ? null : getEnv(renderer);
    const report = { version: VERSION, changed: [], untouched: [], env: !!env, textures: '2 canvas textures (512 and 256 px), seeded' };
    const allUniforms = [];
    for (const m of meshes) {
      const old = m.material, isJacket = /jacket/i.test(m.name) || /jacket|leather/i.test(old.name || '');
      const isBody = m === body;
      if (!isJacket && !isBody) { report.untouched.push(m.name + ' (' + old.name + ')'); continue; }
      if (!old.isMeshStandardMaterial) { report.untouched.push(m.name + ' (not a standard material)'); continue; }
      const mat = old.clone();                                          // keeps map, ORM maps, side, transparent, alphaTest, name...
      mat.name = (old.name || 'mat') + (isJacket ? '_leather' : '_cloth');
      if (env) { mat.envMap = env; mat.envMapIntensity = 1.0; }        // strength is set per garment in the shader (0 on skin)
      const u = {
        tgPat: { value: tex.pat }, tgVar: { value: tex.vari },
        tgFreq: { value: 1 }, tgKind: { value: isJacket ? 1 : 0 },
        tgBand: { value: new THREE.Vector4(0.02, 0.47, 0.62, 0.70) },
        tgYRange: { value: new THREE.Vector2(bb.min.y, bb.max.y) },
        tgRough: { value: new THREE.Vector4(0.08, 0.30, 0.95, 0.90) },
        tgBump: { value: new THREE.Vector3(1, 1, 1) },
        tgEnv: { value: new THREE.Vector3(0.18, 0.06, 0.08) },
        tgDebug: { value: 0 }
      };
      applyOpts(u, opts, unitsPerMeter);
      patchMaterial(mat, u);
      allUniforms.push(u);
      m.material = mat;
      m.userData.__tgOldMaterial = old;
      report.changed.push({
        mesh: m.name, oldMaterial: old.name, newMaterial: mat.name, type: mat.type,
        what: isJacket ? 'leather: roughness +' + u.tgRough.value.x + ' (min ' + u.tgRough.value.y + '), metalness 0, pebble grain bump, soft wrinkles, env ' + u.tgEnv.value.x + '; grey edge smears pulled to leather black; white collar bits treated as cotton'
                       : 'tee: roughness ' + u.tgRough.value.z + ', jersey knit bump, env ' + u.tgEnv.value.y + ' | jeans: roughness ' + u.tgRough.value.w + ', twill bump, env ' + u.tgEnv.value.z + ' | skin/hair/face/eyes/shoes unchanged',
        morphTargets: m.morphTargetDictionary ? Object.keys(m.morphTargetDictionary).length : 0, skinned: !!m.isSkinnedMesh
      });
    }
    const uniforms = { list: allUniforms };
    root.userData.__tgGirl = { report, uniforms, unitsPerMeter };
    tuneGirlMaterials.last = root.userData.__tgGirl;
    return report;
  }
  function applyOpts(u, opts, unitsPerMeter) {
    const list = u.list || [u];
    for (const x of list) {
      x.tgFreq.value = 1 / (TILE_M * unitsPerMeter);
      const b = opts.bump !== undefined ? opts.bump : 1;
      // bump depth in model units: leather pebbles ~0.06 mm + wrinkles, knit ~0.05 mm, twill ~0.05 mm
      x.tgBump.value.set(0.00010 * unitsPerMeter * b * (opts.leatherBump || 1), 0.00016 * unitsPerMeter * b * (opts.teeBump || 1), 0.00006 * unitsPerMeter * b * (opts.denimBump || 1));
      if (opts.leatherRoughAdd !== undefined) x.tgRough.value.x = opts.leatherRoughAdd;
      if (opts.leatherRoughMin !== undefined) x.tgRough.value.y = opts.leatherRoughMin;
      if (opts.teeRough !== undefined) x.tgRough.value.z = opts.teeRough;
      if (opts.denimRough !== undefined) x.tgRough.value.w = opts.denimRough;
      if (opts.leatherEnv !== undefined) x.tgEnv.value.x = opts.leatherEnv;
      if (opts.clothEnv !== undefined) { x.tgEnv.value.y = opts.clothEnv; x.tgEnv.value.z = opts.clothEnv; }
      if (opts.band) x.tgBand.value.set(opts.band[0], opts.band[1], opts.band[2], opts.band[3]);
      x.tgDebug.value = opts.debug === 'class' ? 1 : 0;
    }
  }
  // undo: put the original materials back
  tuneGirlMaterials.restore = function (root) {
    root.traverse((o) => { if (o.userData && o.userData.__tgOldMaterial) { o.material = o.userData.__tgOldMaterial; delete o.userData.__tgOldMaterial; } });
    delete root.userData.__tgGirl;
  };
  tuneGirlMaterials.version = VERSION;
  window.tuneGirlMaterials = tuneGirlMaterials;
})();
