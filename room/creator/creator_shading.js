// CREATOR_HOME_V1 (4 Dec): textures, glass and glowing lights for the creator home (room/creator/home.glb), three.js r147.
// The home was modelled with Forma; its materials are named (floor_wood, wall_brick, acoustic_foam, led_pink ...).
// - Textured materials get colour, normal and roughness maps from room/creator/textures (seamless, made in Python).
//   The model has no UVs, so UVs are made here from world-space box projection (by face direction).
//   The colour factor keeps each material's average colour equal to its palette colour.
// - LED strips, neon signs, softboxes and screens get real lights (spread over the 3 rooms; fewer on the phone).
//   The floor lamp is NOT included: the page's own lamp lights (lampSpot, lampLight) switch with her lamp.
(function () {
  const EMISSIVE = new Set(['led_pink', 'led_cyan', 'led_warm', 'neon_pink', 'lamp_shade', 'softbox_diffuser', 'screen_on']);
  const COLORS = { led_pink: [1.0, 0.2, 0.6], led_cyan: [0.1, 0.8, 1.0], led_warm: [1.0, 0.75, 0.45], neon_pink: [1.0, 0.25, 0.7],
    softbox_diffuser: [1.0, 0.957, 0.898], screen_on: [0.35, 0.6, 1.0] };
  const ROOM_X = { living: -6.2, studio: 0, maker: 6.2 }, ORDER = ['living', 'studio', 'maker'];
  const roomOf = (x) => (x < -3.1 ? 'living' : x > 3.1 ? 'maker' : 'studio');
  const LEGACY = 1 / Math.PI;                       // r147 legacy light units: about pi times brighter than the r170 values these were tuned with
  const srgbToLin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };

  function averageOf(img, kind) {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 32, 32);
    const d = g.getImageData(0, 0, 32, 32).data; let r = 0, gg = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (kind === 'color') { r += srgbToLin(d[i]); gg += srgbToLin(d[i + 1]); b += srgbToLin(d[i + 2]); } else gg += d[i + 1] / 255;
      n++;
    }
    return kind === 'color' ? new THREE.Color(r / n, gg / n, b / n) : gg / n;
  }
  function loadTex(url, srgb, aniso) {
    return new Promise((res, rej) => new THREE.TextureLoader().load(url, (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.encoding = srgb ? THREE.sRGBEncoding : THREE.LinearEncoding; res(t);
    }, undefined, rej));
  }
  async function loadSets(base, renderer) {
    const cfg = await (await fetch(base + 'textures/textures.json')).json();
    const aniso = Math.min(8, Math.max(4, renderer.capabilities.getMaxAnisotropy()));
    const sets = {};
    await Promise.all(Object.entries(cfg).map(async ([name, e]) => {
      const [color, normal, rough] = await Promise.all([loadTex(base + e.color, true, aniso), loadTex(base + e.normal, false, aniso), loadTex(base + e.rough, false, aniso)]);
      sets[name] = { cfg: e, color, normal, rough, avgColor: averageOf(color.image, 'color'), avgRough: averageOf(rough.image, 'rough') };
    }));
    return sets;
  }
  function projectUVs(mesh, sizeM) {                // box projection by face direction, in world space, on a non-indexed copy
    let geo = mesh.geometry.clone(); if (geo.index) geo = geo.toNonIndexed();
    mesh.updateWorldMatrix(true, false);
    const m = mesh.matrixWorld, pos = geo.attributes.position, uv = new Float32Array(pos.count * 2), inv = 1 / sizeM;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), ab = new THREE.Vector3(), ac = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i).applyMatrix4(m); b.fromBufferAttribute(pos, i + 1).applyMatrix4(m); c.fromBufferAttribute(pos, i + 2).applyMatrix4(m);
      ab.subVectors(b, a); ac.subVectors(c, a); n.crossVectors(ab, ac);
      const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
      for (let j = 0; j < 3; j++) {
        const p = j === 0 ? a : j === 1 ? b : c; let u, v;
        if (ax >= ay && ax >= az) { u = p.z; v = p.y; } else if (ay >= az) { u = p.x; v = p.z; } else { u = p.x; v = p.y; }
        uv[(i + j) * 2] = u * inv; uv[(i + j) * 2 + 1] = v * inv;
      }
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); mesh.geometry = geo;
  }
  function texture(mat, set) {
    const col = mat.color.clone(), rough = mat.roughness;
    mat.map = set.color;
    mat.color.setRGB(Math.min(2.5, col.r / Math.max(set.avgColor.r, 0.01)), Math.min(2.5, col.g / Math.max(set.avgColor.g, 0.01)), Math.min(2.5, col.b / Math.max(set.avgColor.b, 0.01)));
    mat.roughnessMap = set.rough; mat.roughness = Math.min(1, Math.max(0.05, rough / Math.max(set.avgRough, 0.01)));
    mat.normalMap = set.normal; const ns = set.cfg.normal_scale == null ? 1 : set.cfg.normal_scale; mat.normalScale.set(ns, ns);
    mat.needsUpdate = true;
  }
  function planEmitters(root, budget) {
    const groups = new Map();
    root.traverse((o) => {
      if (!o.isMesh || !o.visible || !o.material || Array.isArray(o.material)) return;
      const mn = o.material.name; if (!EMISSIVE.has(mn) || mn === 'lamp_shade') return;
      const key = o.name + '|' + mn, bb = new THREE.Box3().setFromObject(o), g = groups.get(key);
      if (g) g.box.union(bb); else groups.set(key, { name: o.name, mat: mn, box: bb });
    });
    const by = { living: [], studio: [], maker: [] };
    for (const g of groups.values()) {
      const c = g.box.getCenter(new THREE.Vector3()), s = g.box.getSize(new THREE.Vector3()), room = roomOf(c.x);
      const [L, M, S] = [['x', s.x], ['y', s.y], ['z', s.z]].sort((p, q) => q[1] - p[1]);
      let sign; if (S[0] === 'y') sign = c.y < 1.5 ? 1 : -1; else if (S[0] === 'x') sign = ROOM_X[room] - c.x >= 0 ? 1 : -1; else sign = -c.z >= 0 ? 1 : -1;
      const N = new THREE.Vector3(); N[S[0]] = sign; const LAx = new THREE.Vector3(); LAx[L[0]] = 1;
      const e = { g, c, L, M, N, LAx, room }, m = g.mat;
      if (m === 'softbox_diffuser') { e.type = 'soft'; e.weight = 3; }
      else if (m === 'neon_pink') { e.type = 'neon'; e.weight = 2.5; }
      else if (m === 'screen_on') { e.type = 'screen'; e.weight = 1; }
      else { const elong = L[1] / Math.max(M[1], 0.001) >= 3; e.type = elong ? 'strip' : 'led'; e.weight = elong ? 2 : 1.5; }
      e.score = e.weight * (0.5 + L[1]); by[room].push(e);
    }
    for (const r of ORDER) by[r].sort((p, q) => q.score - p.score);
    const picked = []; let more = true;
    while (picked.length < budget && more) { more = false; for (const r of ORDER) { if (picked.length >= budget) break; if (by[r].length) { picked.push(by[r].shift()); more = true; } } }
    return picked;
  }
  function rectLight(e, intensity, w, h, offset, col) {
    const l = new THREE.RectAreaLight(new THREE.Color(...col), intensity, w, h);
    const Z = e.N.clone().negate(), X = e.LAx.clone(), Y = new THREE.Vector3().crossVectors(Z, X);
    l.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z)); l.position.copy(e.c).addScaledVector(e.N, offset); return l;
  }
  function pointLight(col, intensity, dist, pos) { const p = new THREE.PointLight(new THREE.Color(...col), intensity, dist, 2); p.position.copy(pos); return p; }

  async function apply(R, renderer, scene, opts) {
    opts = opts || {}; const base = opts.base || 'room/creator/', phone = !!opts.phone;
    R.updateMatrixWorld(true);
    if (THREE.RectAreaLightUniformsLib) THREE.RectAreaLightUniformsLib.init();
    // 1. textures (if they fail, the model keeps its plain palette colours)
    let sets = {};
    try { sets = await loadSets(base, renderer); } catch (e) { console.warn('creator home: textures not loaded, plain colours used', e); }
    const done = new Set(), meshes = [];
    R.traverse((o) => { if (!o.isMesh || !o.material || Array.isArray(o.material)) return; const s = sets[o.material.name];
      if (s) { meshes.push(o); if (!done.has(o.material)) { done.add(o.material); texture(o.material, s); } } });
    for (const o of meshes) projectUVs(o, sets[o.material.name].cfg.size_m);
    // 2. glass, shadows
    const glass = new THREE.MeshPhysicalMaterial({ name: 'glass', color: 0xd8e6f2, transparent: true, opacity: 0.25, roughness: 0.05, metalness: 0, depthWrite: false });
    R.traverse((o) => {
      if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
      const mn = o.material.name;
      if (mn === 'glass') { o.material = glass; o.castShadow = o.receiveShadow = false; }
      else if (EMISSIVE.has(mn)) { o.castShadow = o.receiveShadow = false; }
      else if (/^floor_/.test(mn)) { o.castShadow = false; o.receiveShadow = true; }
      else { o.castShadow = true; o.receiveShadow = true; }
    });
    // 3. glow lights
    const lights = [];
    for (const e of planEmitters(R, phone ? 3 : 8)) {
      const col = COLORS[e.g.mat]; let l = null, b = 0;
      if (e.type === 'neon') { b = 5; l = pointLight(col, b, 4, e.c.clone().addScaledVector(e.N, 0.3)); }
      else if (e.type === 'led') { b = 1.2; l = pointLight(col, b, 3, e.c.clone().addScaledVector(e.N, 0.03)); }
      else if (e.type === 'soft') { b = 5; l = rectLight(e, b, e.L[1], Math.max(e.M[1], 0.05), 0.05, col); }
      else if (e.type === 'strip') { b = 7; l = rectLight(e, b, e.L[1], Math.max(e.M[1], 0.05), 0.03, col); }
      else if (e.type === 'screen') { b = 1.5; l = rectLight(e, b, e.L[1], Math.max(e.M[1], 0.05), 0.03, col); }
      if (!l) continue;
      l.userData.base = b * LEGACY; l.intensity = l.userData.base; l.name = 'glow_' + e.g.name; scene.add(l); lights.push(l);
    }
    console.log('creator home: ' + Object.keys(sets).length + ' textures, ' + lights.length + ' glow lights');
    return { lights, setLevel: (k) => { for (const l of lights) l.intensity = l.userData.base * k; } };
  }
  window.CreatorShading = { apply };
})();
