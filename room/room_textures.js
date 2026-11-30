/* room_textures.js — procedural (canvas-drawn) PBR textures for the Ai_World living room.
   three.js r147 classic build (global THREE). No image files, no downloads.
   Deterministic: every texture is drawn from a fixed seed, so it looks the same on every load.

   API
     RoomTextures.make(renderer)                 build + cache all textures once (safe to call again)
     RoomTextures.ensureUV(mesh, mpr, o)         world-space box-projection UVs. mpr = metres per texture repeat
                                                 (number, or [uMetres, vMetres]). o = {force, rotateY, flatNormals}
     RoomTextures.apply(roomRoot, opts)          sets materials by mesh name, returns array of materials made
                                                 opts: {wallColor, sofaColor, cushionColor, vaseColor, sheen,
                                                        wallEnvIntensity, renderer}
     RoomTextures.materials                      made materials by key
     RoomTextures.textures                       made textures by key
     RoomTextures.dispose()                      free textures + materials
*/
(function () {
  'use strict';

  // ---------------------------------------------------------------- random + noise
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var GX = [1, -1, 0, 0, 0.7071, -0.7071, 0.7071, -0.7071];
  var GY = [0, 0, 1, -1, 0.7071, 0.7071, -0.7071, -0.7071];
  function grad(ix, iy, seed, dx, dy) {
    var h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    h &= 7;
    return GX[h] * dx + GY[h] * dy;
  }
  // Periodic gradient noise. x,y in lattice units; px,py = integer periods (so textures tile seamlessly). ~[-1,1]
  function noise(x, y, px, py, seed) {
    var ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    ix %= px; if (ix < 0) ix += px;
    iy %= py; if (iy < 0) iy += py;
    var ix1 = ix + 1; if (ix1 >= px) ix1 = 0;
    var iy1 = iy + 1; if (iy1 >= py) iy1 = 0;
    var u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    var v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    var a = grad(ix, iy, seed, fx, fy), b = grad(ix1, iy, seed, fx - 1, fy);
    var c = grad(ix, iy1, seed, fx, fy - 1), d = grad(ix1, iy1, seed, fx - 1, fy - 1);
    return 1.4 * (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v);
  }
  function fbm(x, y, px, py, oct, seed) {
    var s = 0, amp = 1, norm = 0;
    for (var o = 0; o < oct; o++) {
      s += amp * noise(x, y, px, py, seed + o * 101);
      norm += amp; amp *= 0.5; x *= 2; y *= 2; px *= 2; py *= 2;
    }
    return s / norm;
  }
  function smooth(a, b, x) { var t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }

  // ---------------------------------------------------------------- canvas helpers
  function newCanvas(w, h) {
    var c = document.createElement('canvas'); c.width = w; c.height = h; return c;
  }
  // rgb: Float32Array (w*h*3) values 0..1 (sRGB for colour maps, linear data otherwise)
  function rgbToCanvas(rgb, w, h) {
    var c = newCanvas(w, h), ctx = c.getContext('2d'), img = ctx.createImageData(w, h), d = img.data;
    for (var i = 0, j = 0, n = w * h; i < n; i++, j += 3) {
      d[i * 4] = rgb[j] * 255 + 0.5; d[i * 4 + 1] = rgb[j + 1] * 255 + 0.5; d[i * 4 + 2] = rgb[j + 2] * 255 + 0.5; d[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0); return c;
  }
  function greyToCanvas(g, w, h) {
    var c = newCanvas(w, h), ctx = c.getContext('2d'), img = ctx.createImageData(w, h), d = img.data;
    for (var i = 0, n = w * h; i < n; i++) {
      var v = clamp01(g[i]) * 255 + 0.5; d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0); return c;
  }
  // Height field -> tangent-space normal map (OpenGL convention, +Y = up in texture/v). Wraps at edges.
  function heightToNormal(hf, w, h, strength) {
    var c = newCanvas(w, h), ctx = c.getContext('2d'), img = ctx.createImageData(w, h), d = img.data;
    for (var y = 0; y < h; y++) {
      var ym = ((y - 1 + h) % h) * w, yp = ((y + 1) % h) * w, yr = y * w;
      for (var x = 0; x < w; x++) {
        var xm = (x - 1 + w) % w, xp = (x + 1) % w;
        var nx = -(hf[yr + xp] - hf[yr + xm]) * 0.5 * strength;
        var ny = (hf[yp + x] - hf[ym + x]) * 0.5 * strength; // canvas rows go down, v goes up
        var inv = 1 / Math.sqrt(nx * nx + ny * ny + 1), k = (yr + x) * 4;
        d[k] = (nx * inv * 0.5 + 0.5) * 255 + 0.5;
        d[k + 1] = (ny * inv * 0.5 + 0.5) * 255 + 0.5;
        d[k + 2] = (inv * 0.5 + 0.5) * 255 + 0.5;
        d[k + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0); return c;
  }

  var maxAniso = 4;
  function tex(canvas, isColour) {
    var t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    if (isColour) t.encoding = THREE.sRGBEncoding;
    t.needsUpdate = true;
    return t;
  }

  // ---------------------------------------------------------------- WOOD
  // Boards run along u (texture width = lenM metres), stacked across v (rows boards in acrM metres).
  function woodSet(o) {
    var W = o.W, H = o.H, rnd = mulberry32(o.seed), rows = o.rows;
    var col = new Float32Array(W * H * 3), hf = new Float32Array(W * H), rf = new Float32Array(W * H);
    var boardM = o.acrM / rows;
    // per-row joints + per-piece params
    var rowJ = [], rowP = [];
    for (var r = 0; r < rows; r++) {
      var js = [];
      var nJ = o.joints ? (o.joints[0] + Math.floor(rnd() * (o.joints[1] - o.joints[0] + 1))) : 0;
      if (nJ > 0) {
        var start = rnd();
        // spread joints so pieces are not too short
        for (var k = 0; k < nJ; k++) js.push((start + k / nJ + (rnd() - 0.5) * 0.18 / nJ) % 1);
        js.sort(function (a, b) { return a - b; });
      }
      rowJ.push(js);
      var ps = [];
      for (var p = 0; p < Math.max(1, nJ); p++) {
        var tone = 1 + (rnd() - 0.5) * 2 * o.toneVar;
        var warm = (rnd() - 0.5) * 2 * o.warmVar;
        var cath = rnd() < o.cathedral;
        ps.push({
          tr: tone * (1 + warm), tg: tone, tb: tone * (1 - warm * 1.6),
          cath: cath,
          yc: cath ? (rnd() * 1.4 - 0.2) * boardM : -(0.05 + rnd() * 0.4),
          xc: rnd() * o.lenM,
          k: 0.035 + rnd() * 0.05,
          dens: o.rings[0] + rnd() * (o.rings[1] - o.rings[0]),
          ox: rnd() * 97, oy: rnd() * 97, seed: (rnd() * 1e6) | 0,
          rough: (rnd() - 0.5) * 2 * o.rough.var
        });
      }
      rowP.push(ps);
    }
    var E = o.early, L = o.late, PD = o.poreDark;
    var pPu = Math.max(1, Math.round(W / o.poreLenPx)), pPv = Math.max(1, Math.round(H / 1.6));
    var sPv = rows * 3;
    for (var y = 0; y < H; y++) {
      var v = (y + 0.5) / H, rr = Math.floor(v * rows), yl = v * rows - rr;
      var yM = yl * boardM;
      var dEdge = Math.min(yl, 1 - yl) * H / rows;
      var js = rowJ[rr], ps = rowP[rr], nj = js.length;
      for (var x = 0; x < W; x++) {
        var u = (x + 0.5) / W;
        // which piece, where it starts, distance to nearest joint (px)
        var pi = 0, st = 0, dJ = 1e9;
        if (nj > 0) {
          pi = nj - 1; st = js[nj - 1] - 1;
          for (var q = 0; q < nj; q++) {
            if (u >= js[q]) { pi = q; st = js[q]; }
            var dd = Math.abs(u - js[q]); dd = Math.min(dd, 1 - dd) * W; if (dd < dJ) dJ = dd;
          }
        }
        var P = ps[pi];
        var dxM = (u - st) * o.lenM;
        // growth-ring distance
        var warp = fbm(u * 6 + P.ox, v * rows * 4 + P.oy, 6, rows * 4, 3, P.seed) * o.warp;
        var rd;
        if (P.cath) {
          var ay = yM - P.yc, ax = (dxM - P.xc) * P.k;
          rd = Math.sqrt(ay * ay + ax * ax) + warp;
        } else {
          rd = yM - P.yc + warp;
        }
        var dens = P.dens * (1 + 0.12 * noise(u * 3 + P.ox, v * rows + P.oy, 3, rows, P.seed + 7));
        var t = rd * dens; t -= Math.floor(t);
        var lw = smooth(o.lwStart, 0.9, t) * (1 - smooth(0.93, 1.0, t)); // latewood band, sharp outer edge
        // long colour streaks + pores
        var s = fbm(u * 12 + P.ox, v * sPv + P.oy, 12, sPv, 2, o.seed + 31);
        var pn = noise(u * pPu + P.ox * 3, v * pPv, pPu, pPv, o.seed + 53);
        var pore = smooth(o.poreLo, 0.9, pn) * (0.5 + 0.5 * (1 - lw));
        // board-edge bevel / gap
        var e = Math.min(dEdge, dJ), b = 1;
        if (o.gapPx > 0) b = smooth(0, o.gapPx * 2.2, e);
        var mott = 1 + o.streak * s;
        var la = lw * o.lateAmt;
        var cr = (E[0] + (L[0] - E[0]) * la) * P.tr * mott;
        var cg = (E[1] + (L[1] - E[1]) * la) * P.tg * mott;
        var cb = (E[2] + (L[2] - E[2]) * la) * P.tb * mott;
        var pa = pore * o.poreAmt;
        cr += (cr * PD - cr) * pa; cg += (cg * PD - cg) * pa; cb += (cb * PD - cb) * pa;
        var g = o.gapDark + (1 - o.gapDark) * b;
        var i = y * W + x, i3 = i * 3;
        col[i3] = clamp01(cr * g); col[i3 + 1] = clamp01(cg * g); col[i3 + 2] = clamp01(cb * g);
        hf[i] = lw * o.hLate - pa * o.hPore + (b - 1) * 1.6 + s * 0.15;
        rf[i] = o.rough.base + P.rough + pa * o.rough.pore + (1 - b) * o.rough.gap - lw * 0.03;
      }
    }
    return {
      map: tex(rgbToCanvas(col, W, H), true),
      normalMap: tex(heightToNormal(hf, W, H, o.normal), false),
      roughnessMap: tex(greyToCanvas(rf, W, H), false)
    };
  }

  // ---------------------------------------------------------------- FABRIC (plain-weave linen with slubs)
  // Greyscale map: the material colour tints it, so sofa and cushions share one texture set.
  function fabricSet(seed) {
    var W = 1024, H = 1024, C = 8, N = W / C; // 128 threads per tile, 8 px each
    var rnd = mulberry32(seed);
    var tw = new Float32Array(N), tt = new Float32Array(N), fw = new Float32Array(N), ft = new Float32Array(N);
    for (var i = 0; i < N; i++) {
      tw[i] = 0.78 + rnd() * 0.2; tt[i] = 1 + (rnd() - 0.5) * 0.14;
      fw[i] = 0.78 + rnd() * 0.2; ft[i] = 1 + (rnd() - 0.5) * 0.14;
    }
    var col = new Float32Array(W * H * 3), hf = new Float32Array(W * H);
    for (var y = 0; y < H; y++) {
      var j = y >> 3, fy = ((y & 7) + 0.5) / C, v = (y + 0.5) / H;
      for (var x = 0; x < W; x++) {
        var i2 = x >> 3, fx = ((x & 7) + 0.5) / C, u = (x + 0.5) / W;
        // slubs: thickness swelling along each yarn
        var sw = noise(i2 + 0.5, v * 24, N, 24, seed + 1), sf = noise(u * 24, j + 0.5, 24, N, seed + 2);
        var swk = Math.max(0, sw - 0.25) * 1.3, sfk = Math.max(0, sf - 0.25) * 1.3;
        var wW = tw[i2] * (1 + 0.35 * swk), wF = fw[j] * (1 + 0.35 * sfk);
        var ax = (fx - 0.5) / (0.5 * wW), ay = (fy - 0.5) / (0.5 * wF);
        var pw = 1 - ax * ax, pf = 1 - ay * ay;
        pw = pw > 0 ? Math.sqrt(pw) : 0; pf = pf > 0 ? Math.sqrt(pf) : 0;
        var over = ((i2 + j) & 1) === 0;
        var sy = Math.sin(Math.PI * fy), sx = Math.sin(Math.PI * fx);
        var hW = pw * (over ? 0.55 + 0.45 * sy : 0.55 - 0.45 * sy) * (1 + 0.25 * swk);
        var hF = pf * (over ? 0.55 - 0.45 * sx : 0.55 + 0.45 * sx) * (1 + 0.25 * sfk);
        // fibre twist / fuzz along the visible yarn
        var top = hW >= hF, h = top ? hW : hF;
        var fib = top ? noise(u * 512, v * 64, 512, 64, seed + 3) : noise(u * 64, v * 512, 64, 512, seed + 4);
        h += fib * 0.06;
        var tone = top ? tt[i2] * (1 + 0.1 * swk) : ft[j] * (1 + 0.1 * sfk);
        var mott = 1 + 0.035 * fbm(u * 5, v * 5, 5, 5, 3, seed + 5);
        var ao = 0.8 + 0.2 * clamp01(h);
        var c = clamp01(0.95 * tone * mott * ao * (1 + fib * 0.03));
        var k = y * W + x, k3 = k * 3;
        col[k3] = c; col[k3 + 1] = c; col[k3 + 2] = c;
        hf[k] = h;
      }
    }
    return {
      map: tex(rgbToCanvas(col, W, H), true),
      normalMap: tex(heightToNormal(hf, W, H, 3.2), false)
    };
  }

  // ---------------------------------------------------------------- RUG (shaggy / chunky knit tufts)
  function rugSet(seed) {
    var W = 512, H = 512, rnd = mulberry32(seed);
    var hf = new Float32Array(W * H), tone = new Float32Array(W * H);
    for (var i = 0; i < W * H; i++) tone[i] = 1;
    var n = 6500;
    for (var t = 0; t < n; t++) {
      var cx = rnd() * W, cy = rnd() * H, r = 6 + rnd() * 7, pk = 0.55 + rnd() * 0.45, tn = 1 + (rnd() - 0.5) * 0.08;
      var lean = rnd() * Math.PI * 2, lx = Math.cos(lean), ly = Math.sin(lean);
      var x0 = Math.floor(cx - r), x1 = Math.ceil(cx + r), y0 = Math.floor(cy - r), y1 = Math.ceil(cy + r);
      for (var y = y0; y <= y1; y++) {
        var yy = ((y % H) + H) % H;
        for (var x = x0; x <= x1; x++) {
          var dx = (x - cx) / r, dy = (y - cy) / r, d2 = dx * dx + dy * dy;
          if (d2 >= 1) continue;
          // strand streaks across the tuft, leaning in a random direction
          var str = 0.06 * Math.sin((dx * ly - dy * lx) * 14 + t);
          var hv = pk * Math.pow(1 - d2, 0.8) * (1 + str) + 0.08 * (dx * lx + dy * ly);
          var xx = ((x % W) + W) % W, k = yy * W + xx;
          if (hv > hf[k]) { hf[k] = hv; tone[k] = tn; }
        }
      }
    }
    var col = new Float32Array(W * H * 3);
    for (var y2 = 0; y2 < H; y2++) for (var x2 = 0; x2 < W; x2++) {
      var k2 = y2 * W + x2, u = (x2 + 0.5) / W, v = (y2 + 0.5) / H;
      var fz = noise(u * 160, v * 160, 160, 160, seed + 9);
      hf[k2] += fz * 0.04;
      var ao = 0.6 + 0.4 * Math.pow(clamp01(hf[k2]), 0.6);
      var c = clamp01(ao * tone[k2] * (1 + 0.03 * fbm(u * 4, v * 4, 4, 4, 2, seed + 11)));
      col[k2 * 3] = c; col[k2 * 3 + 1] = c * 0.985; col[k2 * 3 + 2] = c * 0.95;
    }
    return {
      map: tex(rgbToCanvas(col, W, H), true),
      normalMap: tex(heightToNormal(hf, W, H, 3.0), false)
    };
  }

  // ---------------------------------------------------------------- PLASTER (matte painted wall)
  function plasterSet(seed) {
    var W = 512, H = 512;
    var col = new Float32Array(W * H * 3), hf = new Float32Array(W * H);
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var u = (x + 0.5) / W, v = (y + 0.5) / H, k = y * W + x;
      var fine = fbm(u * 128, v * 128, 128, 128, 2, seed);
      var med = fbm(u * 24, v * 24, 24, 24, 3, seed + 20);
      // roller "orange-peel" stipple + soft trowel waves
      hf[k] = fine * 0.55 + med * 0.6;
      var m = 1 + 0.018 * fbm(u * 3, v * 3, 3, 3, 3, seed + 40) - 0.006 * fine;
      var c = clamp01(0.985 * m);
      col[k * 3] = c; col[k * 3 + 1] = c; col[k * 3 + 2] = c;
    }
    return {
      map: tex(rgbToCanvas(col, W, H), true),
      normalMap: tex(heightToNormal(hf, W, H, 0.9), false)
    };
  }

  // ---------------------------------------------------------------- CERAMIC (speckled stoneware, for vases)
  function ceramicSet(seed) {
    var W = 256, H = 256, rnd = mulberry32(seed);
    var col = new Float32Array(W * H * 3), hf = new Float32Array(W * H);
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var u = (x + 0.5) / W, v = (y + 0.5) / H, k = y * W + x;
      var m = 1 + 0.04 * fbm(u * 4, v * 4, 4, 4, 3, seed);
      var c = clamp01(0.96 * m);
      col[k * 3] = c; col[k * 3 + 1] = c; col[k * 3 + 2] = c;
      hf[k] = fbm(u * 64, v * 64, 64, 64, 2, seed + 3) * 0.3;
    }
    for (var s = 0; s < 500; s++) { // iron speckles
      var sx = (rnd() * W) | 0, sy = (rnd() * H) | 0, dk = 0.45 + rnd() * 0.35, k2 = sy * W + sx;
      col[k2 * 3] *= dk; col[k2 * 3 + 1] *= dk; col[k2 * 3 + 2] *= dk; hf[k2] -= 0.4;
    }
    return {
      map: tex(rgbToCanvas(col, W, H), true),
      normalMap: tex(heightToNormal(hf, W, H, 1.0), false)
    };
  }

  // ---------------------------------------------------------------- texture recipes
  var OAK = { early: [0.70, 0.50, 0.31], late: [0.55, 0.36, 0.20], poreDark: 0.6 };
  var cache = null;

  function make(renderer) {
    if (cache) return cache;
    if (renderer && renderer.capabilities) maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);
    var t0 = (window.performance || Date).now();
    cache = {};
    cache.floorWood = woodSet({ // warm oak planks: 8 planks of 0.18 m across, 2.88 m along
      W: 1024, H: 1024, lenM: 2.88, acrM: 1.44, rows: 8, joints: [1, 2], seed: 1234,
      early: OAK.early, late: OAK.late, poreDark: OAK.poreDark, toneVar: 0.09, warmVar: 0.035,
      cathedral: 0.65, rings: [160, 300], warp: 0.003, lateAmt: 0.55, streak: 0.1, lwStart: 0.45, poreLo: 0.45,
      poreLenPx: 9, poreAmt: 0.5, gapPx: 1.6, gapDark: 0.45, hLate: 0.25, hPore: 0.5,
      rough: { base: 0.5, pore: 0.14, gap: 0.3, var: 0.05 }, normal: 1.6
    });
    cache.darkWood = woodSet({ // walnut / wenge veneer, 4 strips of 0.125 m in a 0.5 m tile
      W: 512, H: 512, lenM: 1.0, acrM: 0.5, rows: 4, joints: [1, 1], seed: 777,
      early: [0.29, 0.20, 0.145], late: [0.15, 0.10, 0.075], poreDark: 0.6, toneVar: 0.06, warmVar: 0.025,
      cathedral: 0.5, rings: [90, 170], warp: 0.006, lateAmt: 0.6, streak: 0.2, lwStart: 0.25, poreLo: 0.5,
      poreLenPx: 7, poreAmt: 0.45, gapPx: 0, gapDark: 1, hLate: 0.2, hPore: 0.4,
      rough: { base: 0.34, pore: 0.1, gap: 0, var: 0.025 }, normal: 1.0
    });
    cache.lightWood = woodSet({ // matching oak boards for stairs + door, 4 boards of 0.15 m
      W: 512, H: 512, lenM: 1.2, acrM: 0.6, rows: 4, joints: [1, 1], seed: 4321,
      early: OAK.early, late: OAK.late, poreDark: OAK.poreDark, toneVar: 0.06, warmVar: 0.03,
      cathedral: 0.5, rings: [160, 280], warp: 0.003, lateAmt: 0.55, streak: 0.1, lwStart: 0.45, poreLo: 0.45,
      poreLenPx: 7, poreAmt: 0.45, gapPx: 0, gapDark: 1, hLate: 0.25, hPore: 0.5,
      rough: { base: 0.5, pore: 0.12, gap: 0, var: 0.04 }, normal: 1.3
    });
    cache.fabric = fabricSet(99);
    cache.rug = rugSet(555);
    cache.plaster = plasterSet(321);
    cache.ceramic = ceramicSet(42);
    api.buildMs = Math.round((window.performance || Date).now() - t0);
    api.textures = cache;
    return cache;
  }

  // ---------------------------------------------------------------- UVs: world-space box projection
  // Each triangle picks the world axis its face normal points along most; its corners are projected
  // onto the other two axes, in metres / mpr. Indexed vertices shared by faces with different axes
  // are duplicated, so boxes with 8 shared corners (e.g. the cushions) get clean UVs.
  function uvIsBad(uv) {
    if (!uv || uv.count === 0) return true;
    var mnu = Infinity, mxu = -Infinity, mnv = Infinity, mxv = -Infinity;
    for (var i = 0; i < uv.count; i++) {
      var a = uv.getX(i), b = uv.getY(i);
      if (a !== a || b !== b) return true;
      if (a < mnu) mnu = a; if (a > mxu) mxu = a; if (b < mnv) mnv = b; if (b > mxv) mxv = b;
    }
    return (mxu - mnu) < 1e-6 && (mxv - mnv) < 1e-6;
  }

  function ensureUV(mesh, mpr, o) {
    o = o || {};
    var geo = mesh.geometry;
    if (!geo || !geo.attributes.position) return false;
    if (!o.force && !uvIsBad(geo.attributes.uv)) return false;
    var mu = Array.isArray(mpr) ? mpr[0] : (mpr || 1), mv = Array.isArray(mpr) ? mpr[1] : (mpr || 1);
    mesh.updateWorldMatrix(true, false);
    var m = mesh.matrixWorld.elements;
    var pos = geo.attributes.position, n0 = pos.count;
    var wp = new Float32Array(n0 * 3);
    for (var i = 0; i < n0; i++) {
      var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      wp[i * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
      wp[i * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      wp[i * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    }
    var idx = geo.index, triN = idx ? idx.count / 3 : n0 / 3;
    function vi(t, c) { return idx ? idx.getX(t * 3 + c) : t * 3 + c; }
    var axisOfVert = new Int8Array(n0).fill(-1);
    var extraSrc = [], extraAxis = [], dupMap = new Map();
    var newIndex = idx ? new Uint32Array(idx.count) : null;
    for (var t = 0; t < triN; t++) {
      var a = vi(t, 0), b = vi(t, 1), c = vi(t, 2);
      var e1x = wp[b * 3] - wp[a * 3], e1y = wp[b * 3 + 1] - wp[a * 3 + 1], e1z = wp[b * 3 + 2] - wp[a * 3 + 2];
      var e2x = wp[c * 3] - wp[a * 3], e2y = wp[c * 3 + 1] - wp[a * 3 + 1], e2z = wp[c * 3 + 2] - wp[a * 3 + 2];
      var nx = Math.abs(e1y * e2z - e1z * e2y), ny = Math.abs(e1z * e2x - e1x * e2z), nz = Math.abs(e1x * e2y - e1y * e2x);
      var ax = (nx >= ny && nx >= nz) ? 0 : (ny >= nz ? 1 : 2);
      var tri = [a, b, c];
      for (var k = 0; k < 3; k++) {
        var v = tri[k], out = v;
        if (axisOfVert[v] === -1) axisOfVert[v] = ax;
        else if (axisOfVert[v] !== ax) {
          if (!idx) { axisOfVert[v] = ax; } // non-indexed: vertex belongs to this triangle only
          else {
            var key = v * 3 + ax;
            if (dupMap.has(key)) out = dupMap.get(key);
            else { out = n0 + extraSrc.length; extraSrc.push(v); extraAxis.push(ax); dupMap.set(key, out); }
          }
        }
        if (newIndex) newIndex[t * 3 + k] = out;
      }
    }
    var total = n0 + extraSrc.length, uv = new Float32Array(total * 2);
    function proj(src, ax, dst) {
      var X = wp[src * 3], Y = wp[src * 3 + 1], Z = wp[src * 3 + 2], U, V;
      if (ax === 0) { U = Z; V = Y; }
      else if (ax === 1) { if (o.rotateY) { U = Z; V = X; } else { U = X; V = Z; } }
      else { U = X; V = Y; }
      uv[dst * 2] = U / mu; uv[dst * 2 + 1] = V / mv;
    }
    for (var p = 0; p < n0; p++) proj(p, axisOfVert[p] < 0 ? 1 : axisOfVert[p], p);
    for (var e = 0; e < extraSrc.length; e++) proj(extraSrc[e], extraAxis[e], n0 + e);

    if (extraSrc.length === 0) {
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      if (o.flatNormals) geo.computeVertexNormals();
      return true;
    }
    // rebuild geometry with duplicated vertices (all attributes copied as float)
    var ng = new THREE.BufferGeometry();
    for (var name in geo.attributes) {
      if (name === 'uv') continue;
      var src = geo.attributes[name], isz = src.itemSize, arr = new Float32Array(total * isz);
      for (var q = 0; q < total; q++) {
        var s = q < n0 ? q : extraSrc[q - n0];
        arr[q * isz] = src.getX(s);
        if (isz > 1) arr[q * isz + 1] = src.getY(s);
        if (isz > 2) arr[q * isz + 2] = src.getZ(s);
        if (isz > 3) arr[q * isz + 3] = src.getW(s);
      }
      ng.setAttribute(name, new THREE.BufferAttribute(arr, isz));
    }
    ng.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    ng.setIndex(new THREE.BufferAttribute(newIndex, 1));
    for (var g = 0; g < geo.groups.length; g++) ng.addGroup(geo.groups[g].start, geo.groups[g].count, geo.groups[g].materialIndex);
    ng.name = geo.name;
    if (o.flatNormals) ng.computeVertexNormals();
    ng.computeBoundingBox(); ng.computeBoundingSphere();
    mesh.geometry = ng;
    return true;
  }

  // ---------------------------------------------------------------- materials
  function std(p) { return new THREE.MeshStandardMaterial(p); }
  // Colours are given as sRGB hex (like a colour picker). r147 runs in legacy colour mode by default,
  // where Color(hex) is NOT converted to linear, so convert here; skip if the app turned legacy mode off.
  function srgb(c) {
    var col = new THREE.Color(c);
    var cm = THREE.ColorManagement;
    if (!cm || cm.legacyMode !== false) col.convertSRGBToLinear();
    return col;
  }

  function buildMaterials(T, opts) {
    var M = {};
    M.floorWood = std({ name: 'rt_floorWood', map: T.floorWood.map, normalMap: T.floorWood.normalMap,
      roughnessMap: T.floorWood.roughnessMap, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(0.8, 0.8), envMapIntensity: 0.8 });
    M.darkWood = std({ name: 'rt_darkWood', map: T.darkWood.map, normalMap: T.darkWood.normalMap,
      roughnessMap: T.darkWood.roughnessMap, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(0.5, 0.5), envMapIntensity: 1 });
    M.lightWood = std({ name: 'rt_lightWood', map: T.lightWood.map, normalMap: T.lightWood.normalMap,
      roughnessMap: T.lightWood.roughnessMap, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(0.7, 0.7), envMapIntensity: 0.8 });
    var fabricColour = function (c) {
      var p = { name: '', map: T.fabric.map, normalMap: T.fabric.normalMap, color: srgb(c),
        roughness: 1, metalness: 0, normalScale: new THREE.Vector2(1, 1), envMapIntensity: 0.6 };
      if (opts.sheen) {
        p.sheen = 1; p.sheenRoughness = 0.8; p.sheenColor = srgb(c).multiplyScalar(0.6);
        return new THREE.MeshPhysicalMaterial(p);
      }
      return std(p);
    };
    M.sofaFabric = fabricColour(opts.sofaColor != null ? opts.sofaColor : 0xece7de); M.sofaFabric.name = 'rt_sofaFabric';
    M.cushionFabric = fabricColour(opts.cushionColor != null ? opts.cushionColor : 0x4a4b4e); M.cushionFabric.name = 'rt_cushionFabric';
    M.wallPlaster = std({ name: 'rt_wallPlaster', map: T.plaster.map, normalMap: T.plaster.normalMap,
      color: srgb(opts.wallColor != null ? opts.wallColor : 0xf1ece4), roughness: 1, metalness: 0,
      normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: opts.wallEnvIntensity != null ? opts.wallEnvIntensity : 0 });
    M.rug = std({ name: 'rt_rug', map: T.rug.map, normalMap: T.rug.normalMap, color: srgb(opts.rugColor != null ? opts.rugColor : 0xeee8dc),
      roughness: 1, metalness: 0, normalScale: new THREE.Vector2(1, 1), envMapIntensity: 0.6 });
    M.frame = std({ name: 'rt_frame', map: T.darkWood.map, normalMap: T.darkWood.normalMap, roughness: 0.5, metalness: 0,
      normalScale: new THREE.Vector2(0.4, 0.4), envMapIntensity: 0.8 });
    M.vase = std({ name: 'rt_vase', map: T.ceramic.map, normalMap: T.ceramic.normalMap,
      color: srgb(opts.vaseColor != null ? opts.vaseColor : 0xd8cdbb), roughness: 0.45, metalness: 0,
      normalScale: new THREE.Vector2(0.4, 0.4), envMapIntensity: 1 });
    return M;
  }

  // mesh name -> [material key, metres per repeat, ensureUV options]
  var TABLE = {
    Plane001: ['floorWood', [2.88, 1.44], { rotateY: true }],
    Plane003: ['floorWood', [2.88, 1.44], { rotateY: true }],
    Wall: ['wallPlaster', 1.0],
    sOFA: ['sofaFabric', 0.25],
    Box004: ['cushionFabric', 0.25, { flatNormals: true }],
    Box006: ['cushionFabric', 0.25, { flatNormals: true }],
    Box005: ['darkWood', [1.0, 0.5]],
    Movel: ['darkWood', [1.0, 0.5]],
    Movel2: ['darkWood', [1.0, 0.5]],
    Stair: ['lightWood', [1.2, 0.6]],
    PivotDoor001: ['lightWood', [1.2, 0.6]],
    tAPETE: ['rug', 0.35],
    Box001: ['frame', [1.0, 0.5]], Box002: ['frame', [1.0, 0.5]], Box003: ['frame', [1.0, 0.5]],
    Vase: ['vase', 0.3], Vase2: ['vase', 0.3], Vase3: ['vase', 0.3]
  };

  function apply(roomRoot, opts) {
    opts = opts || {};
    var T = make(opts.renderer || null);
    // rebuild materials each call so new colours apply; free the old ones
    for (var k in api.materials) api.materials[k].dispose();
    var M = buildMaterials(T, opts);
    api.materials = M;
    var used = new Set(), seenGeo = new Map();
    api.uvReport = [];
    roomRoot.updateMatrixWorld(true);
    roomRoot.traverse(function (o) {
      if (!o.isMesh || !TABLE[o.name]) return;
      var e = TABLE[o.name];
      // geometry shared with another mesh? give this one its own copy before writing world-space UVs
      if (seenGeo.has(o.geometry) && seenGeo.get(o.geometry) !== o) o.geometry = o.geometry.clone();
      var before = !!o.geometry.attributes.uv;
      var eo = Object.assign({ force: true }, e[2] || {});
      ensureUV(o, e[1], eo);
      seenGeo.set(o.geometry, o);
      var old = o.material;
      o.material = M[e[0]];
      if (old && old !== o.material) (Array.isArray(old) ? old : [old]).forEach(function (m) { if (m && m.dispose && !/^rt_/.test(m.name)) m.dispose(); });
      used.add(o.material);
      api.uvReport.push({ name: o.name, hadUV: before, hasUV: !!o.geometry.attributes.uv, material: e[0] });
    });
    return Array.from(used);
  }

  function dispose() {
    if (cache) for (var s in cache) for (var t in cache[s]) cache[s][t].dispose();
    for (var k in api.materials) api.materials[k].dispose();
    cache = null; api.materials = {}; api.textures = {};
  }

  var api = { make: make, ensureUV: ensureUV, apply: apply, dispose: dispose, materials: {}, textures: {}, buildMs: 0, uvReport: [] };
  window.RoomTextures = api;
})();
