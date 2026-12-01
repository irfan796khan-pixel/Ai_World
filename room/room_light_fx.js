// ============================================================================
// ROOM_LIGHT_FX_V1 (Imran, 30 Nov): golden-hour extras for the new living room (three.js r147).
//   (a) fairy-light string swags along the top of the back wall and the right wall (InstancedMesh bulbs + one Points
//       halo pass + ONE low PointLight for their glow), (b) dust motes floating only inside the sunbeam,
//   (c) a soft volumetric light shaft from the window (one box mesh, analytic ray march, shows the window bars),
//   (d) optional thin extra glazing bar in the lower sash so the window throws a 6-pane pattern like the reference.
//   API:  RoomLightFX.init({ THREE, scene, room, camera, renderer, sun, isPhone })      -> call ONCE at start (adds 1 light)
//         RoomLightFX.update(t, dt, { preset, sunI, sunC, sunDir, windowRect, fairy, dust, beam })   -> every frame
//   fairy / dust / beam are 0..1 weights (blend them like the other preset values). If missing they follow `preset`.
//   Nothing is added or removed after init (no shader rebuilds). Phone: fewer particles, fewer shaft samples.
// ============================================================================
(function () {
  const FX = { ready: false };
  let T, scene, camera, renderer, isPhone, group;
  let bulbs, bulbMat, halo, haloMat, wire, glow, dust, dustMat, shaft, shaftMat, shaftGeo, bars = [];
  const W = { k: { fairy: 0, dust: 0, beam: 0 }, lastDir: null };
  const PRESET_W = { day: { fairy: 0.28, dust: 0.55, beam: 0.35 }, evening: { fairy: 1, dust: 1, beam: 1 }, night: { fairy: 1, dust: 0, beam: 0 } };
  // room box (inside faces, metres) and the window (inner face of the front wall, measured from the model)
  let ROOM = { x0: -3.13, x1: 3.09, y0: 0.0, y1: 3.01, z0: -3.82, z1: 3.54 };
  const WIN_DEF = { x0: -1.32, x1: 1.34, y0: 0.52, y1: 1.99, z: 3.54, depth: 0.33, barsZ: 0.36,
    vBars: [0.025], hBars: [1.465, 0.99], barW: 0.05 };   // the model's cross (x 0.025, y 1.465) + our extra bar at y 0.99

  // ---------------------------------------------------------------- fairy lights
  const FAIRY_COLS = [0xffcf7a, 0x5ff0b6, 0xb98cff, 0xff9a66, 0xffd98f, 0x7ff5d0, 0xff8fb0];   // warm white, mint, lilac, peach, pink
  function catenary(a, b, sag, step, out) {        // points along a hanging string from a to b
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]); const n = Math.max(2, Math.round(len / step));
    for (let i = 0; i < n; i++) { const u = (i + 0.5) / n;
      out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - sag * 4 * u * (1 - u), a[2] + (b[2] - a[2]) * u]); }
  }
  function swagPoints(hooks, sag, step) { const pts = []; for (let i = 0; i + 1 < hooks.length; i++) catenary(hooks[i], hooks[i + 1], sag, step, pts); return pts; }
  function wirePoints(hooks, sag) { const segs = []; for (let i = 0; i + 1 < hooks.length; i++) { const p = []; catenary(hooks[i], hooks[i + 1], sag, 0.05, p);
    p.unshift(hooks[i]); p.push(hooks[i + 1]); for (let k = 0; k + 1 < p.length; k++) segs.push(...p[k], ...p[k + 1]); } return segs; }

  function buildFairy() {
    const top = 2.9, step = isPhone ? 0.2 : 0.16, sag = 0.2;
    // back wall (behind the whiteboard, right of the stairs) and right wall (over the frames and the sofa)
    const back = [], right = [];
    for (let x = -0.95; x <= 3.0 + 1e-6; x += (3.0 + 0.95) / 3) back.push([x, top, -3.78]);
    for (let z = -3.72; z <= 3.35 + 1e-6; z += (3.35 + 3.72) / 5) right.push([3.065, top, z]);
    if (FX.noRight) right.length = 0;                                     // OPEN_ROOM_V1: no right wall to hang them on
    const pts = [...swagPoints(back, sag, step), ...swagPoints(right, sag, step)];
    const n = pts.length;
    // bulbs: tiny bright spheres (one draw call)
    bulbMat = new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    bulbs = new T.InstancedMesh(new T.SphereGeometry(0.019, isPhone ? 6 : 10, isPhone ? 4 : 8), bulbMat, n);
    const m4 = new T.Matrix4(), col = new T.Color(), cols = new Float32Array(n * 3), seeds = new Float32Array(n), pos = new Float32Array(n * 3);
    pts.forEach((p, i) => { m4.makeTranslation(p[0], p[1] - 0.02, p[2]); bulbs.setMatrixAt(i, m4);
      col.setHex(FAIRY_COLS[i % FAIRY_COLS.length]); col.toArray(cols, i * 3); bulbs.setColorAt(i, col.clone().lerp(new T.Color(1, 1, 1), 0.45).convertSRGBToLinear()); seeds[i] = Math.random();
      pos.set([p[0], p[1] - 0.02, p[2]], i * 3); });
    bulbs.castShadow = false; bulbs.receiveShadow = false; bulbs.frustumCulled = false; group.add(bulbs);
    // halos: one Points pass, additive, size in metres
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('color', new T.BufferAttribute(cols, 3)); g.setAttribute('seed', new T.BufferAttribute(seeds, 1));
    haloMat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { uI: { value: 0 }, uT: { value: 0 }, uScale: { value: 500 }, uSize: { value: 0.16 } },
      vertexShader: `attribute vec3 color; attribute float seed; uniform float uI, uT, uScale, uSize; varying vec3 vC; varying float vA;
        void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
          float tw = 0.85 + 0.15 * sin(uT * (0.8 + seed * 1.7) + seed * 40.0);
          vC = color; vA = uI * tw; gl_PointSize = clamp(uSize * uScale / max(0.05, -mv.z), 2.0, 64.0); }`,
      fragmentShader: `varying vec3 vC; varying float vA;
        void main(){ vec2 d = gl_PointCoord - 0.5; float r2 = dot(d,d) * 4.0; if (r2 > 1.0) discard;
          float core = exp(-r2 * 18.0), soft = exp(-r2 * 4.0) * (1.0 - r2);
          gl_FragColor = vec4(vC * vA * (0.45 * core + 0.28 * soft), 1.0); }` });
    halo = new T.Points(g, haloMat); halo.frustumCulled = false; halo.renderOrder = 3; group.add(halo);
    // the wire
    const wp = [...wirePoints(back, sag), ...(right.length ? wirePoints(right, sag) : [])];
    const wg = new T.BufferGeometry(); wg.setAttribute('position', new T.Float32BufferAttribute(wp, 3));
    wire = new T.LineSegments(wg, new T.LineBasicMaterial({ color: 0x3b3236 })); wire.frustumCulled = false; group.add(wire);
    // ONE low warm light for the glow the string throws on the walls (made now, only dimmed later)
    glow = new T.PointLight(0xffc6b0, 0, 4.2, 2); glow.position.set(2.55, 2.62, -3.25); group.add(glow);
    FX.fairyCount = n;
  }

  // ---------------------------------------------------------------- shared beam maths (window frame in GLSL)
  const BEAM_GLSL = `
    uniform vec3 uO, uU, uV, uD; uniform vec2 uOffR, uOffM; uniform vec4 uBarsH; uniform vec2 uBarsV; uniform float uBarW;
    float inside01(vec2 q, float s){ return smoothstep(-s, s, q.x) * smoothstep(-s, s, 1.0 - q.x) * smoothstep(-s, s, q.y) * smoothstep(-s, s, 1.0 - q.y); }
    float bar(float v, float c, float w, float s){ return 1.0 - smoothstep(w - s, w + s, abs(v - c)); }
    // light that gets through the window for a point whose inner-face window coords are q (0..1), s = edge softness
    float winMask(vec2 q, float s){
      float m = inside01(q, s) * inside01(q + uOffR, s);                 // opening + the wall's reveal
      vec2 qm = q + uOffM;                                                // glazing bars sit near the outer face
      m *= 1.0 - bar(qm.x, uBarsV.x, uBarW, s);
      m *= 1.0 - bar(qm.y, uBarsH.x, uBarsH.z, s);
      m *= 1.0 - bar(qm.y, uBarsH.y, uBarsH.w, s);
      return m; }`;
  function beamUniforms() {
    return { uO: { value: new T.Vector3() }, uU: { value: new T.Vector3() }, uV: { value: new T.Vector3() }, uD: { value: new T.Vector3(0, -0.1, -1) },
      uOffR: { value: new T.Vector2() }, uOffM: { value: new T.Vector2() }, uBarsH: { value: new T.Vector4() }, uBarsV: { value: new T.Vector2() },
      uBarW: { value: 0.01 }, uColor: { value: new T.Color(1, 0.8, 0.6) }, uI: { value: 0 }, uT: { value: 0 } };
  }

  // ---------------------------------------------------------------- dust motes in the sunbeam
  function buildDust() {
    const n = isPhone ? 220 : 700; const seed = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) seed.set([Math.random(), Math.random(), Math.pow(Math.random(), 1.35), Math.random()], i * 4);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aSeed', new T.BufferAttribute(seed, 4));
    const u = Object.assign(beamUniforms(), { uBmin: { value: new T.Vector3(ROOM.x0, ROOM.y0, ROOM.z0) }, uBmax: { value: new T.Vector3(ROOM.x1, ROOM.y1, ROOM.z1) },
      uScale: { value: 500 }, uSize: { value: 0.011 } });
    dustMat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: u,
      vertexShader: BEAM_GLSL + `
        attribute vec4 aSeed; uniform vec3 uBmin, uBmax; uniform float uI, uT, uScale, uSize; varying float vA;
        void main(){
          vec3 p0 = uO + aSeed.x * uU + aSeed.y * uV;
          vec3 d = uD; vec3 sd = sign(d) * max(abs(d), vec3(1e-4)); vec3 inv = 1.0 / sd;
          vec3 tf = max((uBmin - p0) * inv, (uBmax - p0) * inv); float tExit = min(min(tf.x, tf.y), tf.z);
          float c = 0.06 + aSeed.z * max(0.0, tExit - 0.12);
          float ph = aSeed.w * 6.2831;
          vec3 drift = vec3(sin(uT * 0.11 + ph * 3.0), sin(uT * 0.07 + ph * 5.0) * 0.7 + 0.3 * sin(uT * 0.05 + ph), cos(uT * 0.09 + ph * 2.0)) * 0.07;
          vec3 p = p0 + d * c + drift;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          float tw = 0.55 + 0.45 * sin(uT * (0.6 + aSeed.w) + ph * 7.0);             // they catch the light now and then
          vA = uI * tw * winMask(vec2(aSeed.x, aSeed.y), 0.01) * (1.0 - 0.6 * aSeed.z);
          gl_PointSize = clamp(uSize * uScale / max(0.05, -mv.z), 1.2, 3.5); }`,
      fragmentShader: `uniform vec3 uColor; varying float vA;
        void main(){ vec2 d = gl_PointCoord - 0.5; float r2 = dot(d,d) * 4.0; if (r2 > 1.0 || vA < 0.003) discard;
          gl_FragColor = vec4(uColor * vA * exp(-r2 * 3.0), 1.0); }` });
    dust = new T.Points(g, dustMat); dust.frustumCulled = false; dust.renderOrder = 4; group.add(dust);
    FX.dustCount = n;
  }

  // ---------------------------------------------------------------- soft volumetric shaft (one box, ray-marched in the shader)
  function buildShaft() {
    shaftGeo = new T.BoxGeometry(1, 1, 1);                     // its 24 corners are moved onto the beam every frame
    shaftGeo.userData.base = shaftGeo.attributes.position.array.slice();
    const u = Object.assign(beamUniforms(), { uMinv: { value: new T.Matrix3() } });
    const N = isPhone ? 4 : 7;
    shaftMat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.BackSide, uniforms: u,
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: BEAM_GLSL + `
        uniform mat3 uMinv; uniform vec3 uColor; uniform float uI, uT; varying vec3 vW;
        void main(){
          vec3 ro = uMinv * (cameraPosition - uO), rd = uMinv * (vW - cameraPosition);   // beam coords: x,y = window 0..1, z = metres along the sun
          vec3 sd = sign(rd) * max(abs(rd), vec3(1e-5)); vec3 inv = 1.0 / sd;
          vec3 lo = vec3(0.0, 0.0, 0.0), hi = vec3(1.0, 1.0, 40.0);
          vec3 t0 = (lo - ro) * inv, t1 = (hi - ro) * inv;
          float tn = max(max(min(t0.x, t1.x), min(t0.y, t1.y)), max(min(t0.z, t1.z), 0.0));
          float tf = min(min(max(t0.x, t1.x), max(t0.y, t1.y)), min(max(t0.z, t1.z), 1.0));
          if (tf <= tn) discard;
          float len = (tf - tn) * length(vW - cameraPosition), sum = 0.0;
          for (int i = 0; i < ${N}; i++) {
            vec3 q = ro + rd * mix(tn, tf, (float(i) + 0.5) / ${N}.0);
            float s = 0.02 + 0.035 * q.z;   // SOFT_LIGHT_V1: wide soft edges                                     // the edges get softer further from the window
            sum += winMask(q.xy, s) * exp(-q.z / 2.6) * smoothstep(0.0, 0.35, q.z);
          }
          float a = uI * (sum / ${N}.0) * min(len, 2.5);
          if (a < 0.002) discard;
          gl_FragColor = vec4(uColor * a, 1.0); }` });
    shaft = new T.Mesh(shaftGeo, shaftMat); shaft.frustumCulled = false; shaft.renderOrder = 5; group.add(shaft);
  }

  // extra glazing bar in the lower sash (thin, casts the 6-pane shadow like the reference)
  function buildBars(WIN) {
    const mat = new T.MeshStandardMaterial({ color: 0xf2ece6, roughness: 0.8 });
    const b = new T.Mesh(new T.BoxGeometry(WIN.x1 - WIN.x0 - 0.08, 0.04, 0.03), mat);
    b.position.set((WIN.x0 + WIN.x1) / 2, WIN.hBars[1], WIN.z + WIN.barsZ); b.castShadow = true; b.receiveShadow = true; group.add(b); bars.push(b);
  }

  // ---------------------------------------------------------------- beam set-up from the sun direction
  const tmp = { O: null, U: null, V: null, M: null };
  function exitDist(p, d) {   // distance from p along d to the room box
    let t = 1e9; const ax = [['x', ROOM.x0, ROOM.x1], ['y', ROOM.y0, ROOM.y1], ['z', ROOM.z0, ROOM.z1]];
    for (const [k, lo, hi] of ax) { if (Math.abs(d[k]) < 1e-5) continue; const tt = ((d[k] > 0 ? hi : lo) - p[k]) / d[k]; if (tt > 0 && tt < t) t = tt; }
    return t;
  }
  function setBeam(WIN, D) {
    const O = tmp.O.set(WIN.x0, WIN.y0, WIN.z), U = tmp.U.set(WIN.x1 - WIN.x0, 0, 0), V = tmp.V.set(0, WIN.y1 - WIN.y0, 0);
    const w = WIN.x1 - WIN.x0, h = WIN.y1 - WIN.y0, dz = Math.max(1e-3, Math.abs(D.z));
    const offR = [-(D.x * WIN.depth / dz) / w, -(D.y * WIN.depth / dz) / h], offM = [-(D.x * WIN.barsZ / dz) / w, -(D.y * WIN.barsZ / dz) / h];
    const hb = WIN.hBars, vb = WIN.vBars, bw = WIN.barW / 2;
    for (const m of [dustMat, shaftMat]) { const u = m.uniforms;
      u.uO.value.copy(O); u.uU.value.copy(U); u.uV.value.copy(V); u.uD.value.copy(D);
      u.uOffR.value.set(offR[0], offR[1]); u.uOffM.value.set(offM[0], offM[1]);
      u.uBarsV.value.set((vb[0] - WIN.x0) / w, 0); u.uBarW.value = bw / w;
      u.uBarsH.value.set((hb[0] - WIN.y0) / h, ((hb[1] !== undefined ? hb[1] : -9) - WIN.y0) / h, bw / h, (0.02) / h); }
    // shaft box: near face on the window, far corners stop just before the wall each of them reaches
    const M = tmp.M.set(U.x, V.x, D.x, U.y, V.y, D.y, U.z, V.z, D.z);
    shaftMat.uniforms.uMinv.value.copy(M).invert();
    const base = shaftGeo.userData.base, pa = shaftGeo.attributes.position, p = new T.Vector3();
    for (let i = 0; i < pa.count; i++) {
      const a = base[i * 3] + 0.5, b = base[i * 3 + 1] + 0.5, far = base[i * 3 + 2] > 0 ? 0 : 1;   // box +z = window side (z of the room)
      p.set(O.x + a * U.x, O.y + b * V.y, O.z - 0.01);
      const L = far ? exitDist(p, D) * 0.985 : 0; pa.setXYZ(i, p.x + D.x * L, p.y + D.y * L, p.z + D.z * L);
    }
    pa.needsUpdate = true;
    // box winding: keep only the far (back) faces whatever way the beam points
    const det = U.x * (V.y * D.z - V.z * D.y) - U.y * (V.x * D.z - V.z * D.x) + U.z * (V.x * D.y - V.y * D.x);
    shaftMat.side = det < 0 ? T.BackSide : T.FrontSide;
  }

  FX.init = function (ctx) {
    if (FX.ready) return FX;
    T = ctx.THREE; scene = ctx.scene; camera = ctx.camera; renderer = ctx.renderer; isPhone = !!ctx.isPhone;
    FX.win = Object.assign({}, WIN_DEF, ctx.windowRect || {});
    if (ctx.roomBox) ROOM = Object.assign({}, ROOM, ctx.roomBox); FX.noRight = ctx.rightWallLights === false;   // OPEN_ROOM_V1
    group = new T.Group(); group.name = 'RoomLightFX'; scene.add(group);
    tmp.O = new T.Vector3(); tmp.U = new T.Vector3(); tmp.V = new T.Vector3(); tmp.M = new T.Matrix3();
    buildFairy(); buildDust(); buildShaft(); if (ctx.extraBar !== false) buildBars(FX.win);
    W.lastDir = new T.Vector3(); FX.ready = true; FX.group = group;
    return FX;
  };

  const dsz = { v: null };
  FX.update = function (t, dt, st) {
    if (!FX.ready || !st) return;
    // weights: given (blended by the caller) or follow the preset smoothly
    const goal = PRESET_W[st.preset] || PRESET_W.day, k = Math.min(1, (dt || 0.016) * 1.5);
    for (const key of ['fairy', 'dust', 'beam']) W.k[key] = typeof st[key] === 'number' ? st[key] : W.k[key] + (goal[key] - W.k[key]) * k;
    const sunI = st.sunI || 0, sunC = st.sunC;
    if (st.windowRect) Object.assign(FX.win, st.windowRect);
    // pixels per metre at 1 m (for point sizes)
    if (!dsz.v) dsz.v = new T.Vector2(); renderer.getDrawingBufferSize(dsz.v);
    const scale = dsz.v.y / (2 * Math.tan(camera.fov * Math.PI / 360));
    // fairy lights
    const f = W.k.fairy, tw = 1;
    bulbMat.color.setScalar(0.3 + 0.6 * f);
    haloMat.uniforms.uI.value = 0.1 + 0.75 * f; haloMat.uniforms.uT.value = t; haloMat.uniforms.uScale.value = scale;
    glow.intensity = 0.55 * f * tw;
    // sun beam: dust + shaft
    const D = st.sunDir; const beamOn = D && D.z < -0.05 && sunI > 0.05;
    if (beamOn && W.lastDir.distanceToSquared(D) > 1e-8) { setBeam(FX.win, D); W.lastDir.copy(D); }
    const sunK = Math.min(1.2, sunI / 2.0);
    dustMat.uniforms.uI.value = beamOn ? 1.2 * W.k.dust * sunK : 0; dustMat.uniforms.uT.value = t; dustMat.uniforms.uScale.value = scale;
    shaftMat.uniforms.uI.value = beamOn ? 0.16 * W.k.beam * sunK : 0;
    if (sunC) { dustMat.uniforms.uColor.value.copy(sunC).lerp(new T.Color(1, 0.95, 0.85), 0.2); shaftMat.uniforms.uColor.value.copy(sunC); }
    dust.visible = dustMat.uniforms.uI.value > 0.002; shaft.visible = shaftMat.uniforms.uI.value > 0.001;
  };
  FX.info = () => ({ fairyBulbs: FX.fairyCount, dust: FX.dustCount, weights: { ...W.k }, lights: 1 });
  window.RoomLightFX = FX;
})();
