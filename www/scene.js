/* Angry Flower — cinematic 3D picture (three.js). game.js owns the rules and the physics, this file only draws.
   100 game pixels are 1 unit. Everything that moves stands on the plane z = 0, and the camera is set up so that
   this plane matches the 2D canvas exactly: touch positions and texts need no conversion. */
window.AFScene = (() => {
  'use strict';
  const T = window.THREE;
  if (!T) return null;

  const U = 100, X = (x) => (x - 800) / U, Y = (y) => (720 - y) / U;
  const EYE = 2.3, DIST = 19, WATER = -0.12;
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const C = (c) => new T.Color(c);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

  // sky: position of the sun in the picture. light: where shadows come from.
  const THEMES = {
    morning: { sky: [0.29, 0.2, -1], light: [0.55, 1, -0.38], top: '#2f79c4', low: '#ffcf9a', sun: '#ffdca0', sunI: 3.6, fill: 1.0, env: 0.75, fog: '#dcc3a4', fogD: 0.0052, exp: 0.8, rays: 0.6, cloud: 0.56, stars: 0, tint: [1.04, 1.0, 0.94] },
    day: { sky: [0.3, 0.27, -1], light: [0.5, 1, 0.12], top: '#1f6fcf', low: '#9ccdf2', sun: '#fff3dc', sunI: 3.7, fill: 0.7, env: 0.8, fog: '#a9cbe6', fogD: 0.0042, exp: 0.78, rays: 0.35, cloud: 0.6, stars: 0, tint: [1.0, 1.01, 1.0] },
    sunset: { sky: [0.24, 0.085, -1], light: [0.75, 0.72, -0.42], top: '#33407e', low: '#ffa468', sun: '#ffc592', sunI: 3.6, fill: 1.0, env: 0.8, fog: '#cf9c88', fogD: 0.0058, exp: 0.86, rays: 0.9, cloud: 0.5, stars: 0, tint: [1.02, 1.0, 0.98] },
    night: { sky: [-0.12, 0.26, -1], light: [-0.4, 1, 0.25], top: '#070d22', low: '#2c4670', sun: '#aac6ff', sunI: 2.1, fill: 0.75, env: 1.25, fog: '#1d2f4d', fogD: 0.0065, exp: 1.25, rays: 0.25, cloud: 0.42, stars: 1, tint: [0.95, 1.0, 1.1] },
  };

  // ---------- Procedural noise ----------
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const R = (a, b) => a + rnd() * (b - a);
  const lattice = Float32Array.from({ length: 4096 }, () => rnd());
  const at = (x, y) => lattice[((x * 73 + y * 1009) % 4096 + 4096) % 4096];
  function noise(x, y, px = 0, py = 0) { // px, py: the period, for textures that repeat
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const w = (v, p) => (p ? ((v % p) + p) % p : v), sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = at(w(x0, px), w(y0, py)), b = at(w(x0 + 1, px), w(y0, py)), c = at(w(x0, px), w(y0 + 1, py)), d = at(w(x0 + 1, px), w(y0 + 1, py));
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
  function fbm(x, y, oct = 4, px = 0, py = 0) {
    let s = 0, a = 0.5, n = 0;
    for (let i = 0; i < oct; i++) { s += a * noise(x, y, px, py); n += a; a *= 0.5; x *= 2; y *= 2; px *= 2; py *= 2; }
    return s / n;
  }

  // Colour, normal and roughness maps made from one height function h(u, v) in 0..1.
  function maps(size, h, color, rough, bump) {
    const H = new Float32Array(size * size), c = new Uint8Array(size * size * 4), n = new Uint8Array(size * size * 4), r = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) H[y * size + x] = h(x / size, y / size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x, k = i * 4, v = H[i];
      const dx = (H[y * size + (x + 1) % size] - H[y * size + (x + size - 1) % size]) * bump;
      const dy = (H[((y + 1) % size) * size + x] - H[((y + size - 1) % size) * size + x]) * bump;
      const l = 1 / Math.hypot(dx, dy, 1), col = color(v, x / size, y / size);
      c[k] = clamp(col[0]) * 255; c[k + 1] = clamp(col[1]) * 255; c[k + 2] = clamp(col[2]) * 255; c[k + 3] = 255;
      n[k] = (-dx * l * 0.5 + 0.5) * 255; n[k + 1] = (-dy * l * 0.5 + 0.5) * 255; n[k + 2] = (l * 0.5 + 0.5) * 255; n[k + 3] = 255;
      r[k] = 255; r[k + 1] = clamp(rough(v)) * 255; r[k + 2] = 0; r[k + 3] = 255;
    }
    const tex = (d, srgb) => {
      const t = new T.DataTexture(d, size, size, T.RGBAFormat);
      t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8;
      if (srgb) t.colorSpace = T.SRGBColorSpace;
      t.needsUpdate = true; return t;
    };
    return { map: tex(c, true), normalMap: tex(n), roughnessMap: tex(r) };
  }
  const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  function create(canvas) {
    seed = 7;
    const gl = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap; gl.toneMapping = T.NoToneMapping;
    const scene = new T.Scene(); scene.fog = new T.FogExp2('#ffffff', 0.008);
    const cam = new T.PerspectiveCamera(), mirror = new T.PerspectiveCamera();
    mirror.layers.set(1); // the lake only mirrors the far landscape
    const far = (o) => { o.layers.enable(1); return o; };
    const uTime = { value: 0 }, uSun = { value: V(0, 1, 0) }, uSunC = { value: C('#fff') };

    // ---------- Subsurface scattering: thin things glow when the sun is behind them ----------
    function sss(mat, k, wind) {
      mat.onBeforeCompile = (s) => {
        s.uniforms.uSun = uSun; s.uniforms.uSunC = uSunC; s.uniforms.uTime = uTime;
        s.fragmentShader = 'uniform vec3 uSun; uniform vec3 uSunC;\n' + s.fragmentShader.replace('#include <opaque_fragment>',
          `{ vec3 vd = normalize(vViewPosition);
             float back = pow(clamp(dot(vd, -normalize(uSun + normal * 0.45)) * 0.5 + 0.5, 0.0, 1.0), 3.0);
             float wrap = clamp(dot(normal, uSun) * 0.5 + 0.5, 0.0, 1.0);
             outgoingLight += diffuseColor.rgb * uSunC * (back * 0.75 + wrap * 0.25) * ${k.toFixed(2)}; }
           #include <opaque_fragment>`);
        if (wind) s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>',
          `#include <begin_vertex>
           { float ph = instanceMatrix[3].x * 0.9 + instanceMatrix[3].z * 0.7;
             transformed.x += (sin(uTime * 1.7 + ph) + 0.4 * sin(uTime * 4.1 + ph * 2.3)) * ${wind.toFixed(3)} * position.y; }`);
      };
      mat.customProgramCacheKey = () => mat.type + 'sss' + k + '_' + (wind || 0);
      return mat;
    }
    const std = (o) => new T.MeshStandardMaterial(o);
    const plain = ({ roughness, ...o }) => new T.MeshLambertMaterial(o); // cheaper, for plants and far things

    // ---------- Materials ----------
    const woodT = maps(256, (u, v) => { const g = fbm(u * 3, v * 22, 4, 3, 22), ring = 0.5 + 0.5 * Math.sin((v * 5 + fbm(u * 2, v * 4, 3, 2, 4) * 1.6) * Math.PI * 2); return g * 0.65 + ring * 0.35; },
      (h) => mix3([0.3, 0.15, 0.06], [0.82, 0.55, 0.28], h), (h) => 0.88 - h * 0.3, 3);
    const stoneT = maps(256, (u, v) => fbm(u * 6, v * 6, 5, 6, 6) * 0.75 + (noise(u * 40, v * 40, 40, 40) > 0.8 ? 0 : 0.25), (h) => mix3([0.27, 0.28, 0.31], [0.72, 0.71, 0.68], h), (h) => 0.95 - h * 0.25, 5);
    const soilT = maps(256, (u, v) => fbm(u * 8, v * 8, 5, 8, 8), (h) => mix3([0.13, 0.17, 0.05], [0.33, 0.44, 0.15], h), () => 0.95, 4);
    const rockT = maps(256, (u, v) => fbm(u * 5, v * 9, 5, 5, 9), (h) => mix3([0.2, 0.13, 0.08], [0.58, 0.43, 0.29], h), (h) => 0.98 - h * 0.2, 7);
    const knitT = maps(128, (u, v) => 0.5 + 0.25 * Math.sin(u * Math.PI * 2 * 26) + 0.25 * Math.sin((v * 26 + Math.abs(((u * 26) % 1) - 0.5)) * Math.PI * 2), (h) => mix3([0.035, 0.037, 0.045], [0.13, 0.135, 0.15], h), () => 0.95, 2);
    const clothT = maps(128, (u, v) => fbm(u * 5, v * 5, 3, 5, 5), (h) => (h > 0.56 ? [0.2, 0.22, 0.12] : h > 0.45 ? [0.33, 0.34, 0.19] : [0.42, 0.37, 0.23]), () => 0.9, 1.5);
    const skinT = maps(128, (u, v) => fbm(u * 12, v * 12, 4, 12, 12), (h) => mix3([0.32, 0.6, 0.12], [0.6, 0.86, 0.32], h), (h) => 0.62 - h * 0.25, 2);

    const M = {
      wood: std({ ...woodT }), stone: std({ ...stoneT }), rock: std({ ...rockT }),
      glass: new T.MeshPhysicalMaterial({ color: '#bfe9ff', roughness: 0.05, transparent: true, opacity: 0.34, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 2.2, depthWrite: false, side: T.DoubleSide }),
      barrel: std({ color: '#c8261a', roughness: 0.34, metalness: 0.45, normalMap: rockT.normalMap }), hoop: std({ color: '#3b3f45', roughness: 0.35, metalness: 0.9 }),
      leather: std({ color: '#3a1a0c', roughness: 0.7 }), bark: std({ ...rockT, color: '#a58a78' }),
      skin: sss(std({ ...skinT }), 0.32), hair: sss(std({ vertexColors: true, roughness: 0.6 }), 0.14), black: std({ color: '#0b0b0d', roughness: 0.16 }),
      white: std({ color: '#f7f5ef', roughness: 0.12 }), mouth: std({ color: '#4a0d12', roughness: 0.4, side: T.DoubleSide }), teeth: std({ color: '#fbf6ea', roughness: 0.25 }), blush: std({ color: '#d9705c', roughness: 0.7, transparent: true, opacity: 0.55 }),
      petal: sss(std({ vertexColors: true, roughness: 0.42, side: T.DoubleSide }), 0.6), leaf: sss(std({ color: '#3f8f2a', roughness: 0.5, side: T.DoubleSide }), 0.6),
      knit: std({ ...knitT }), cloth: std({ ...clothT }), human: sss(std({ color: '#c98f6b', roughness: 0.55 }), 0.25), helmet: std({ ...clothT, color: '#c9cfb0', roughness: 0.6 }), glove: std({ color: '#1c1e20', roughness: 0.7 }),
    };

    // ---------- Sky ----------
    const skyU = { top: { value: C('#fff') }, low: { value: C('#fff') }, sun: { value: C('#fff') }, dir: { value: V(0, 0, -1) }, cloud: { value: 0.5 }, stars: { value: 0 }, live: { value: 0 }, clouds: { value: null }, uTime };
    const sky = far(new T.Mesh(new T.SphereGeometry(180, 32, 20), new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false, uniforms: skyU,
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; }',
      fragmentShader: `varying vec3 d; uniform vec3 top, low, sun, dir; uniform float cloud, stars, uTime, live; uniform sampler2D clouds;
        float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        float fb(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
        void main(){ vec3 r = normalize(d), s = normalize(dir); float e = max(r.y, 0.0), m = max(dot(r, s), 0.0);
          vec3 c = mix(low, top, pow(smoothstep(0.0, 0.5, e), 0.62));
          c += sun * (pow(m, 14.0) * 0.32 + pow(m, 160.0) * 0.8) * (1.0 - stars * 0.6);
          c += sun * smoothstep(0.99915, 0.9994, m) * mix(14.0, 3.5, stars);
          float k, li; vec2 cu = vec2(r.x / max(-r.z, 0.01) * 0.5 + 0.5, r.y / max(-r.z, 0.01) * 1.6);
          if (live > 0.5) { vec2 v = texture2D(clouds, clamp(cu, 0.0, 1.0)).rg; k = v.x; li = v.y; }
          else { vec2 q = r.xz / (r.y + 0.16) * 1.15; k = fb(q + fb(q * 1.7) * 0.5); li = fb(q + s.xz * 0.16 + 0.05); }
          float a = smoothstep(1.0 - cloud, 1.22 - cloud, k) * smoothstep(0.015, 0.16, r.y) * (1.0 - live * smoothstep(0.7, 0.98, cu.y));
          vec3 cc = mix(sun * 1.12 + low * 0.12, mix(top, low, 0.45) * 0.85, clamp((li - 0.3) * 2.2, 0.0, 1.0)) * mix(1.0, 0.3, stars) + sun * pow(m, 9.0) * 0.45 * (1.0 - k);
          vec2 sg = r.xy / max(-r.z, 0.2) * 95.0, g = floor(sg); float st = step(0.985, h(g)) * h(g + 3.1) * smoothstep(0.11, 0.02, length(fract(sg) - 0.5)) * (0.75 + 0.25 * sin(uTime * 3.0 + h(g) * 900.0));
          c += stars * st * 3.5 * (1.0 - a) * smoothstep(0.03, 0.25, r.y);
          gl_FragColor = vec4(mix(c, cc, a * 0.9), 1.0); }`,
    })));
    sky.renderOrder = 4; scene.add(sky); // after everything solid: only the free pixels are painted
    const pmrem = new T.PMREMGenerator(gl); let envRT = null;

    // ---------- Lights ----------
    const sun = far(new T.DirectionalLight('#fff', 3)); sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 10, bottom: -7, near: 1, far: 50 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 4;
    const fill = new T.DirectionalLight('#fff', 1); fill.position.set(-4, 5, 14);
    const hemi = far(new T.HemisphereLight('#fff', '#58703a', 0.5));
    const boom = new T.PointLight('#ffb060', 0, 16, 1.6); boom.position.set(0, 2, 1.5);
    scene.add(sun, sun.target, fill, hemi, boom);

    // ---------- Landscape ----------
    const shore = (x) => -7.2 + Math.sin(x * 0.35) * 0.7 + (fbm(x * 0.6 + 40, 3, 3) - 0.5) * 2;
    { // meadow: falls below the water at the shore
      const g = new T.PlaneGeometry(90, 22, 220, 60); g.rotateX(-Math.PI / 2); g.translate(0, 0, -3);
      const p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), flat = smooth(1.2, 3, Math.abs(z));
        p.setY(i, (fbm(x * 0.5 + 50, z * 0.5 + 50, 3) - 0.5) * 0.35 * flat - smooth(0.6, -1.2, z - shore(x)) * 0.9);
        uv.setXY(i, x / 3.1, z / 3.1);
      }
      g.computeVertexNormals();
      const m = new T.Mesh(g, std({ ...soilT })); m.receiveShadow = true; m.renderOrder = 1; scene.add(m);
    }
    { // far mountains
      const g = new T.PlaneGeometry(260, 90, 340, 110); g.rotateX(-Math.PI / 2); g.translate(0, 0, -78);
      const p = g.attributes.position, col = new Float32Array(p.count * 3);
      const grass = C('#3f5f2b'), rock = C('#6a6560'), snow = C('#e9eef5'), c = new T.Color();
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), d = smooth(-33, -78, z), n = fbm(x * 0.045 + 90, z * 0.05 + 90, 6), ridge = 1 - Math.abs(fbm(x * 0.03 + 20, z * 0.03 + 60, 5) * 2 - 1);
        const h = -0.6 + smooth(-33, -38, z) * (0.7 + n * 2.2) + d * (Math.pow(ridge, 3) * 9.5 + n * 5);
        p.setY(i, h); c.copy(grass).lerp(rock, smooth(3.4, 6, h + n * 3)).lerp(snow, smooth(8.2, 9.6, h + n * 3.4));
        c.toArray(col, i * 3);
      }
      g.setAttribute('color', new T.BufferAttribute(col, 3)); g.computeVertexNormals();
      const m = far(new T.Mesh(g, plain({ vertexColors: true }))); m.renderOrder = 3; scene.add(m);
    }
    // lake with a planar reflection
    const mirrorRT = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType });
    const lakeU = { tex: { value: mirrorRT.texture }, vp: { value: new T.Matrix4() }, uTime, deep: { value: C('#123') }, sunC: uSunC, sdir: { value: V(0, 0, -1) }, fogC: { value: C('#fff') }, fogD: { value: 0.01 }, on: { value: 1 }, low: skyU.low };
    const lake = new T.Mesh(new T.PlaneGeometry(260, 34).rotateX(-Math.PI / 2).translate(0, WATER, -22), new T.ShaderMaterial({
      uniforms: lakeU,
      vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec3 w; uniform sampler2D tex; uniform mat4 vp; uniform float uTime, fogD, on; uniform vec3 deep, sunC, sdir, fogC, low;
        void main(){ float t = uTime;
          vec2 s = vec2(cos(w.x*1.7 + t*0.9 + w.z*2.1) + cos(w.x*4.3 - t*1.4 + w.z*1.1)*0.5, cos(w.z*3.1 + t*1.2 + w.x*0.6) + cos(w.z*7.0 - t*1.7 + w.x*2.0)*0.5);
          vec3 v = normalize(cameraPosition - w), n = normalize(vec3(s.x*0.018, 1.0, s.y*0.03));
          vec4 q = vp * vec4(w, 1.0); vec2 uv = q.xy / q.w * 0.5 + 0.5 + s * vec2(0.004, 0.009);
          vec3 r = mix(low * 0.8, texture2D(tex, clamp(uv, 0.002, 0.998)).rgb, on);
          float f = 0.12 + 0.88 * pow(1.0 - max(dot(v, n), 0.0), 3.0);
          vec3 hv = normalize(v + normalize(sdir)); float sp = pow(max(dot(n, hv), 0.0), 900.0) * 2.0;
          vec3 c = mix(deep, r, f) + sunC * sp;
          float d = length(cameraPosition - w); c = mix(c, fogC, 1.0 - exp(-fogD*fogD*d*d));
          gl_FragColor = vec4(c, 1.0); }`,
    })); scene.add(lake);

    const instance = (geo, mat, n, put, isFar) => {
      const m = new T.InstancedMesh(geo, mat, n), o = new T.Object3D();
      for (let i = 0; i < n; i++) { o.rotation.set(0, 0, 0); o.scale.setScalar(1); put(o, i, m); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }
      m.frustumCulled = false; if (isFar) far(m); scene.add(m); return m;
    };
    const bumpy = (g, k, f) => { // noise displacement for rocks and bushes
      g = T.mergeVertices(g.deleteAttribute('normal') && g, 1e-3); const p = g.attributes.position, v = V(0, 0, 0);
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(1 + (fbm(v.x * f + 9, v.y * f + v.z * f * 1.7 + 9, 3) - 0.5) * k); p.setXYZ(i, v.x, v.y, v.z); }
      g.computeVertexNormals(); return g;
    };
    { // pines on the far shore
      const parts = [];
      for (let i = 0; i < 5; i++) { const c = new T.ConeGeometry(0.85 - i * 0.15, 1.05, 9, 3, true); c.translate(0, 0.9 + i * 0.55, 0); parts.push(c); }
      const g = T.mergeGeometries(parts), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const k = 0.82 + rnd() * 0.36; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
      g.computeVertexNormals();
      const c = new T.Color();
      instance(g, sss(plain({}), 0.16), 420, (o, i, m) => {
        const z = R(-36.5, -56); o.position.set(R(-52, 52), 0.1 + smooth(-36, -56, z) * 2, z); o.scale.set(1, 1, 1).multiplyScalar(R(0.55, 1.25)); o.scale.x *= 0.72; o.scale.z *= 0.72; o.rotation.y = R(0, 6);
        m.setColorAt(i, c.setHSL(R(0.26, 0.36), R(0.35, 0.55), R(0.055, 0.12)));
      }, true);
    }
    const stones = instance(bumpy(new T.IcosahedronGeometry(1, 3), 0.9, 1.6), M.stone, 46, (o) => {
      const x = R(-22, 22); o.position.set(x, -0.08, shore(x) + R(-0.3, 0.5)); o.scale.set(R(0.12, 0.5), R(0.1, 0.32), R(0.12, 0.4)); o.rotation.y = R(0, 6);
    }); stones.castShadow = stones.receiveShadow = true;

    // meadow grass and wild flowers. Nothing tall grows in front of the figures.
    const blade = new T.PlaneGeometry(0.03, 1, 1, 4).translate(0, 0.5, 0);
    { const p = blade.attributes.position, n = blade.attributes.normal; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 - y * 0.85)); p.setZ(i, y * y * 0.25); n.setXYZ(i, 0, 0.9, 0.42); } }
    const GRASS = 24000, tint = new T.Color();
    const grass = instance(blade, sss(plain({ side: T.DoubleSide }), 0.6, 0.14), GRASS, (o, i, m) => {
      const front = i % 3 === 0; let x = R(-17, 17), z = front ? R(0.9, 5) : R(-6.6, -0.5);
      if (!front && z < shore(x) + 0.4) z = R(-3, -0.5);
      const patch = noise(x * 0.8 + 30, z * 0.8 + 30);
      o.position.set(x, 0, z); o.rotation.set(0, R(-0.9, 0.9), R(-0.25, 0.25));
      const h = (front ? R(0.05, 0.13) : R(0.12, 0.34)) * (0.55 + patch * 0.75); o.scale.set(R(0.7, 1.3), h, 1);
      m.setColorAt(i, tint.setHSL(R(0.23, 0.31) - patch * 0.05, R(0.5, 0.72), R(0.07, 0.15) + patch * 0.05));
    }); grass.receiveShadow = true;
    const petalDots = ['#ffffff', '#ffd24a', '#c78bff', '#ff8fb4'];
    instance(new T.CircleGeometry(0.055, 7), sss(plain({ side: T.DoubleSide }), 0.7), 420, (o, i, m) => {
      const x = R(-15, 15), z = i % 9 ? R(-6, -0.8) : R(1.6, 4.6); o.position.set(x, R(0.12, 0.34) * (z > 0 ? 0.6 : 1), Math.max(z, shore(x) + 0.5)); o.rotation.set(R(-0.9, 0.1), R(-0.6, 0.6), 0);
      m.setColorAt(i, tint.set(petalDots[i % 4]));
    });

    const limb = (pts, r0, r1, mat) => { // tapering tube
      const c = new T.CatmullRomCurve3(pts), g = new T.TubeGeometry(c, 14, 1, 9), p = g.attributes.position, v = V(0, 0, 0), q = V(0, 0, 0);
      for (let i = 0; i < p.count; i++) { const t = Math.floor(i / 10) / 14; c.getPointAt(t, q); v.fromBufferAttribute(p, i).sub(q).multiplyScalar(r0 + (r1 - r0) * t).add(q); p.setXYZ(i, v.x, v.y, v.z); }
      g.computeVertexNormals(); const m = new T.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m;
    };
    // big trees that frame the picture
    const leafGeo = new T.PlaneGeometry(0.2, 0.3, 2, 2);
    { const p = leafGeo.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 0.15; p.setX(i, p.getX(i) * (1 - y * y * 0.75)); p.setZ(i, -Math.abs(p.getX(i)) * 0.5); } }
    for (const [tx, tz, s] of [[-9.6, -2.6, 1.15], [10.4, -4.2, 1.05], [-13, -5, 1.2], [14.5, -3, 1.2]]) {
      scene.add(limb([V(tx, -0.2, tz), V(tx + 0.15, 1.6 * s, tz), V(tx - 0.1, 3.2 * s, tz + 0.1), V(tx + 0.2, 4.8 * s, tz)], 0.34 * s, 0.1, M.bark));
      const blobs = [[0, 4.9, 0, 1.5], [-1.2, 4.1, 0.3, 1.1], [1.25, 4.2, 0.2, 1.15], [0.4, 5.9, 0, 1.0], [-0.6, 5.6, 0.2, 1.0]];
      for (const b of blobs.slice(1, 3)) scene.add(limb([V(tx, 2.6 * s, tz), V(tx + b[0] * 0.5, 3.2 * s, tz + 0.1), V(tx + b[0], b[1] * s, tz + b[2])], 0.12, 0.04, M.bark));
      const leaves = instance(leafGeo, sss(plain({ side: T.DoubleSide }), 1.0), 1100, (o, i, m) => {
        const b = blobs[i % blobs.length], d = V(R(-1, 1), R(-1, 1), R(-1, 1)).normalize(), r = b[3] * s * Math.pow(rnd(), 0.3);
        o.position.set(tx + b[0] * s + d.x * r, b[1] * s + d.y * r * 0.75, tz + b[2] + d.z * r); o.rotation.set(R(-1, 1), R(-1, 1), R(0, 6)); o.scale.setScalar(R(0.8, 1.5));
        m.setColorAt(i, tint.setHSL(R(0.22, 0.31), R(0.45, 0.65), R(0.14, 0.27)));
      }); leaves.castShadow = true;
    }

    // night camp: tents, a fire, a watchtower with a searchlight
    const camp = new T.Group(); scene.add(camp);
    const beamMat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { c: { value: C('#cfe0ff') } },
      vertexShader: 'varying float t; varying vec3 n, v; void main(){ t = uv.y; vec4 p = modelViewMatrix * vec4(position, 1.0); n = normalize(normalMatrix * normal); v = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying float t; varying vec3 n, v; uniform vec3 c; void main(){ float e = pow(abs(dot(normalize(n), normalize(v))), 2.2); gl_FragColor = vec4(c * e * pow(t, 1.6) * 0.5, 1.0); }' });
    const beam = new T.Mesh(new T.ConeGeometry(1.7, 11, 40, 1, true).translate(0, -5.5, 0), beamMat);
    const fire = new T.PointLight('#ff8a3a', 14, 13, 1.7), lamp = new T.Mesh(new T.SphereGeometry(0.13, 12, 8), new T.MeshBasicMaterial({ color: C('#eaf2ff').multiplyScalar(5) }));
    { for (const [x, z, s, r] of [[-3.4, -4.6, 1.5, 0.5], [0.6, -5.4, 1.7, -0.3]]) {
        const g = new T.CylinderGeometry(0.04, 1.15, 1.25, 4, 6); const t = new T.Mesh(g, M.cloth); t.position.set(x, 0.6 * s, z); t.rotation.y = r; t.scale.setScalar(s); t.castShadow = t.receiveShadow = true; camp.add(t);
        const door = new T.Mesh(new T.ConeGeometry(0.32, 0.75, 3), M.black); door.position.set(x, 0.36 * s, z + 0.62 * s); door.scale.set(s, s, 0.3); camp.add(door); }
      for (const s of [-1, 1]) for (const d of [-1, 1]) camp.add(limb([V(7.6 + s * 0.65, 0, -4.4 + d * 0.5), V(7.6 + s * 0.5, 2, -4.4 + d * 0.42), V(7.6 + s * 0.42, 4, -4.4 + d * 0.36)], 0.07, 0.06, M.bark));
      const deck = new T.Mesh(new T.RoundedBoxGeometry(1.5, 0.12, 1.2, 2, 0.03), M.wood); deck.position.set(7.6, 3.6, -4.4);
      const roof = new T.Mesh(new T.ConeGeometry(1.15, 0.6, 4), M.cloth); roof.position.set(7.6, 4.8, -4.4); roof.rotation.y = Math.PI / 4;
      beam.position.set(7.6, 4.05, -4); lamp.position.copy(beam.position); fire.position.set(-1.4, 0.7, -3.6);
      for (let i = 0; i < 5; i++) { const l = limb([V(-1.4, 0.05, -3.6), V(-1.4 + Math.cos(i * 1.26) * 0.2, 0.12, -3.6 + Math.sin(i * 1.26) * 0.2), V(-1.4 + Math.cos(i * 1.26) * 0.45, 0.06, -3.6 + Math.sin(i * 1.26) * 0.4)], 0.07, 0.06, M.bark); camp.add(l); }
      for (const m of [deck, roof]) { m.castShadow = m.receiveShadow = true; camp.add(m); }
      camp.add(beam, lamp, fire); }

    // ---------- Slingshot ----------
    const F = { x: X(236), y: Y(630) };
    scene.add(limb([V(F.x + 0.02, -0.15, 0), V(F.x - 0.02, 0.4, 0), V(F.x, F.y, 0)], 0.13, 0.1, M.wood),
      limb([V(F.x, F.y - 0.06, 0), V(F.x + 0.14, F.y + 0.16, -0.14), V(F.x + 0.2, F.y + 0.52, -0.2)], 0.1, 0.075, M.wood),
      limb([V(F.x, F.y - 0.06, 0), V(F.x - 0.14, F.y + 0.16, 0.14), V(F.x - 0.2, F.y + 0.52, 0.2)], 0.1, 0.075, M.wood));
    const bandGeo = new T.CylinderGeometry(0.035, 0.05, 1, 8).translate(0, 0.5, 0).rotateX(Math.PI / 2);
    const bands = [V(F.x + 0.2, Y(588), -0.2), V(F.x - 0.2, Y(588), 0.2)].map((p) => { const m = new T.Mesh(bandGeo, M.leather); m.position.copy(p); m.castShadow = true; scene.add(m); return m; });
    const pouch = new T.Mesh(new T.SphereGeometry(0.15, 14, 10), M.leather); pouch.scale.set(0.45, 0.8, 0.9); scene.add(pouch);

    // ---------- Models. They are built once with a radius of 1 and shared. ----------
    const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o; };
    const ball = new T.SphereGeometry(1, 28, 20), dot = (m, r, x, y, z, sy = 1, sz = 1) => { const o = mesh(ball, m, x, y, z); o.scale.set(r, r * sy, r * sz); return o; };
    function petalGeo(w, l, cup, curl, wave, c0, c1) {
      const g = new T.PlaneGeometry(2, 1, 8, 8), p = g.attributes.position, col = new Float32Array(p.count * 3), a = C(c0), b = C(c1), c = new T.Color();
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i), v = p.getY(i) + 0.5, ww = w * Math.pow(Math.sin(Math.PI * (0.1 + v * 0.78)), 0.6);
        p.setXYZ(i, u * ww, l * v * (1 - u * u * 0.12), cup * Math.sin(v * 1.7) + curl * u * u + Math.sin(u * 9 + v * 4) * wave * v);
        c.copy(a).lerp(b, smooth(0, 0.85, v) * (0.8 + 0.2 * (1 - Math.abs(u)))).toArray(col, i * 3);
      }
      g.setAttribute('color', new T.BufferAttribute(col, 3)); return g;
    }
    const ring = (n, off, r, tilt, z, geo) => Array.from({ length: n }, (_, i) => geo().rotateX(tilt).translate(0, r, z).rotateZ(off + (i / n) * Math.PI * 2));
    const flowerGeo = {
      rose: () => T.mergeGeometries([...ring(7, 0, 0.18, 0.1, -0.16, () => petalGeo(0.5, 0.88, 0.1, 0.16, 0.012, '#4d0210', '#d3122f')), ...ring(6, 0.4, 0.16, 0.42, 0, () => petalGeo(0.44, 0.7, 0.16, 0.18, 0.01, '#5a0314', '#e51c3c')), ...ring(5, 0.1, 0.12, 0.85, 0.12, () => petalGeo(0.38, 0.56, 0.16, 0.2, 0.01, '#6d0418', '#f2304c'))]),
      sun: () => T.mergeGeometries([[-0.62, -0.25], [0.62, -0.25], [0, -0.35], [-0.36, 0.12], [0.36, 0.12]].map(([a, z]) => petalGeo(0.56, 1.75, 0.16, -0.24, 0.006, '#7a0610', z < 0 ? '#d3141c' : '#ff3a2e').translate(0, -0.85, z + 0.2).rotateZ(-a * 0.55).translate(a * 0.42, 0, 0))),
      daisy: () => T.mergeGeometries([...ring(3, 0, 0.12, 0.05, -0.12, () => petalGeo(0.72, 0.95, 0.1, 0.14, 0.05, '#150202', '#e32414')), ...ring(3, 1.05, 0.12, 0.22, 0, () => petalGeo(0.66, 0.86, 0.14, 0.16, 0.05, '#150202', '#ff4226'))]),
    };
    for (const k in flowerGeo) { flowerGeo[k] = flowerGeo[k](); flowerGeo[k].computeVertexNormals(); }
    const heart = { rose: sss(std({ color: '#c3142f', roughness: 0.45 }), 0.35), sun: sss(std({ color: '#e3241f', roughness: 0.4 }), 0.35), daisy: std({ color: '#17130f', roughness: 0.6 }) };
    const browGeo = new T.CapsuleGeometry(0.075, 0.42, 4, 8).rotateZ(Math.PI / 2), leafBig = petalGeo(0.24, 0.8, 0.06, 0.1, 0, '#2c6b1c', '#5fae3a');
    const arc = (r, t, a) => new T.TorusGeometry(r, t, 8, 18, a), grinGeo = new T.CircleGeometry(0.3, 20, Math.PI, Math.PI);

    // Joins the parts that never move into one mesh per material. The result is shared by all figures of a kind.
    const packed = {};
    function pack(kind, g, moving) {
      const still = g.children.filter((m) => m.isMesh && !moving.includes(m)), byMat = new Map();
      for (const m of still) { g.remove(m); if (!byMat.has(m.material)) byMat.set(m.material, []); byMat.get(m.material).push(m); }
      let n = 0;
      for (const [mat, list] of byMat) {
        const key = kind + n++;
        packed[key] ??= T.mergeGeometries(list.map((m) => { m.updateMatrix(); const q = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); return q.applyMatrix4(m.matrix); }));
        g.add(mesh(packed[key], mat));
      }
    }
    const flat = (...l) => { for (const m of l) m.traverse((o) => { o.castShadow = false; }); }; // too small to throw a shadow

    function eyes(g, gap, y, z, r) {
      return [-1, 1].map((s) => { const e = new T.Group(); e.position.set(s * gap, y, z); const w = dot(M.white, r, 0, 0, 0), p = dot(M.black, r * 0.5, 0, 0, r * 0.66, 1, 0.6), hi = dot(M.white, r * 0.15, -r * 0.12, r * 0.2, r * 1.0); e.add(w, p, hi); flat(e); g.add(e); return { e, p, hi, r }; });
    }
    function look(list, dx, dy) { const l = Math.hypot(dx, dy) || 1; for (const o of list) { o.p.position.x = (dx / l) * o.r * 0.36; o.p.position.y = (dy / l) * o.r * 0.36; o.hi.position.x = o.p.position.x - o.r * 0.12; o.hi.position.y = o.p.position.y + o.r * 0.18; } }

    function flowerModel(type) {
      const g = new T.Group(), f = new T.Group(); g.add(mesh(flowerGeo[type], M.petal));
      for (const s of [-1, 1]) { const l = mesh(leafBig, M.leaf, s * 0.35, -0.7, -0.35); l.rotation.set(0.2, 0, s * -2.1); g.add(l); }
      const face = type === 'sun' ? 0.42 : 0.46; f.add(dot(heart[type], face, 0, 0, 0.12, 1, 0.85)); f.position.set(0, type === 'sun' ? -0.12 : 0, type === 'sun' ? 0.22 : 0.16);
      const es = eyes(f, 0.18, 0.06, 0.42, 0.155), bm = type === 'daisy' ? M.white : M.black;
      const brows = [-1, 1].map((s) => { const b = mesh(browGeo, bm, s * 0.2, 0.25, 0.5); b.scale.setScalar(0.62); b.rotation.z = s * 0.5; f.add(b); return b; });
      const mad = mesh(arc(0.11, 0.028, Math.PI * 0.8), bm, 0, -0.27, 0.47); mad.rotation.z = Math.PI * 0.1;
      const grin = mesh(grinGeo, M.mouth, 0, -0.1, 0.55); grin.scale.setScalar(0.72); const tooth = mesh(new T.RoundedBoxGeometry(0.28, 0.06, 0.03, 1, 0.012), M.teeth, 0, -0.13, 0.56); f.add(mad, grin, tooth); g.add(f);
      if (type === 'daisy') for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283; g.add(dot(M.hoop, 0.045, Math.cos(a) * 0.56, Math.sin(a) * 0.56, 0.24)); }
      flat(f); pack(type + 'f', f, [...brows, mad, grin, tooth]); pack(type, g, []);
      return { g, es, update(o) { g.rotation.z = -o.angle; mad.visible = !o.happy; grin.visible = tooth.visible = !!o.happy; brows.forEach((b, i) => { b.rotation.z = (i ? 1 : -1) * (o.happy ? -0.25 : 0.5); b.position.y = o.happy ? 0.31 : 0.25; });
        const a = Math.atan2(-(o.lookY - o.y), o.lookX - o.x) + o.angle; look(es, Math.cos(a), Math.sin(a)); } };
    }

    // hair and beard: many tapering tufts
    const tuft = (x, y, z, dx, dy, dz, l, r, c) => {
      const g = new T.ConeGeometry(r, l, 6, 3), p = g.attributes.position, col = new Float32Array(p.count * 3), a = C(c), d = V(dx, dy, dz).normalize(), q = new T.Quaternion().setFromUnitVectors(V(0, 1, 0), d);
      for (let i = 0; i < p.count; i++) { const t = p.getY(i) / l + 0.5; p.setY(i, p.getY(i) + l * 0.35); a.toArray(col, i * 3); col[i * 3] *= 0.7 + t; col[i * 3 + 1] *= 0.7 + t; col[i * 3 + 2] *= 0.7 + t; }
      g.setAttribute('color', new T.BufferAttribute(col, 3)); g.applyQuaternion(q); g.translate(x, y, z); return g;
    };
    const browns = ['#2c1608', '#3b200d', '#4a2b12', '#341a0a'], hairGeo = (() => {
      const l = [];
      for (let i = 0; i < 150; i++) { // beard: lower half of the face, down to a pointed chin
        const a = R(-1.55, 1.55), t = Math.sqrt(rnd()), y = -0.2 - t * 0.68, q = Math.sqrt(Math.max(0, 1 - y * y)), x = Math.sin(a) * q, z = Math.cos(a) * q;
        if (Math.hypot(x / 0.3, (y + 0.42) / 0.17) < 1 && z > 0) continue; // the mouth stays free
        l.push(tuft(x, y, z, x * 0.5, -1.1, z * 0.55, R(0.24, 0.4) + (1 - Math.abs(a) / 1.6) * t * 0.28, 0.085, browns[i % 4]));
      }
      for (let i = 0; i < 95; i++) { const a = R(0, 6.283), e = R(0.62, 1.5), x = Math.cos(a) * Math.cos(e), y = Math.sin(e), z = Math.sin(a) * Math.cos(e); if (z > 0.52) continue; l.push(tuft(x, y, z, x + R(-0.4, 0.8), y * 0.6 + R(0, 0.5), z + R(-0.4, 0.4), R(0.2, 0.42), 0.1, browns[i % 4])); }
      for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const t = i / 8; l.push(tuft(s * (0.08 + t * 0.42), -0.2 - Math.sin(t * 2.4) * 0.07 + t * 0.06, 1.0 - t * 0.12, s, 0.25 * t - 0.12, 0.05, 0.3, 0.085, browns[i % 4])); }
      return T.mergeGeometries(l);
    })();
    const headGeo = bumpy(new T.SphereGeometry(1, 40, 28), 0.05, 2.2);

    function pestModel() {
      const g = new T.Group(); g.add(mesh(headGeo, M.skin), mesh(hairGeo, M.hair));
      for (const s of [-1, 1]) { const e = dot(M.skin, 0.25, s * 0.99, -0.03, 0, 1.2, 0.55); g.add(e); const c = dot(M.blush, 0.15, s * 0.58, -0.06, 0.78, 0.6, 0.4); c.castShadow = false; g.add(c); }
      g.add(dot(M.skin, 0.16, 0, -0.07, 1.02, 0.85, 0.9));
      const es = eyes(g, 0.31, 0.2, 0.84, 0.21), brows = [-1, 1].map((s) => { const b = mesh(T.mergeGeometries([0, 1, 2, 3].map((i) => tuft(s * (0.12 + i * 0.1), 0.5 + Math.sin(i) * 0.03, 0.87 - i * 0.03, s, 0.18, 0.1, 0.24, 0.06, browns[i]))), M.hair); g.add(b); return b; });
      const hole = dot(M.mouth, 0.2, 0, -0.42, 0.88, 0.7, 0.35), tooth = mesh(new T.RoundedBoxGeometry(0.24, 0.08, 0.05, 1, 0.02), M.teeth, 0, -0.36, 0.95); g.add(hole, tooth);
      const hands = [-1, 1].map((s) => { const h = dot(M.skin, 0.17, s * 0.8, -0.62, 0.62); g.add(h); return h; });
      flat(...brows, hole, tooth, ...hands); pack('pest', g, [...brows, hole, tooth, ...hands]);
      return { g, update(o) {
        const ph = o.time * 3 + o.blink * 7, blink = o.near ? 1 : (o.time * 0.4 + o.blink) % 1 < 0.04 ? 0.1 : 0.8;
        g.rotation.z = -clamp(o.angle * 0.25, -0.5, 0.5) - (o.near ? 0 : Math.sin(ph * 0.5) * 0.05); g.rotation.y = clamp((o.lookX - o.x) / 1400, -0.45, 0.45); g.rotation.x = o.near ? Math.sin(o.time * 40) * 0.02 : 0;
        for (const e of es) e.e.scale.set(o.near ? 1.22 : 1, (o.near ? 1.22 : 1) * blink, 1);
        look(es, o.lookX - o.x, -(o.lookY - o.y)); brows.forEach((b) => { b.position.y = o.near ? 0.12 : 0; });
        hole.scale.set(o.near ? 0.17 : 0.23, o.near ? 0.24 : 0.1 + Math.abs(Math.sin(ph)) * 0.05, 0.08); tooth.position.y = o.near ? -0.27 : -0.37;
        hands.forEach((h, i) => { h.position.y = o.near ? 0.6 : -0.62 + Math.sin(ph + i) * 0.04; h.position.x = (i ? 1 : -1) * (o.near ? 1.02 : 0.8); });
      } };
    }

    // The masked terrorist. Made up on purpose: no flag, no sign, no nation.
    const patch = (r, w, t0, t1) => new T.SphereGeometry(r, 32, 14, Math.PI / 2 - w, w * 2, t0, t1 - t0);
    const capGeo = patch(1.06, Math.PI, 0, 1.12), rimGeo = new T.TorusGeometry(0.97, 0.06, 8, 40).rotateX(Math.PI / 2), vestGeo = patch(1.05, Math.PI, 1.86, 2.95), boxGeo = new T.RoundedBoxGeometry(0.3, 0.32, 0.18, 2, 0.04);
    function terrorModel() {
      const g = new T.Group(); g.add(mesh(ball, M.knit), mesh(patch(1.012, 0.72, 1.24, 1.58), M.human), mesh(vestGeo, M.cloth));
      for (const y of [0.33, -0.02]) { const e = mesh(new T.TorusGeometry(1.0 * Math.sqrt(1 - y * y), 0.035, 6, 24, 1.5).rotateX(Math.PI / 2).rotateY(-(Math.PI / 2 - 0.75) + Math.PI), M.knit, 0, y, 0); e.scale.z = -1; g.add(e); }
      const es = eyes(g, 0.29, 0.15, 0.88, 0.155), brows = [-1, 1].map((s) => { const b = mesh(browGeo, M.black, s * 0.29, 0.31, 0.98); b.scale.set(0.75, 0.7, 0.6); b.rotation.z = s * 0.42; g.add(b); return b; });
      for (const s of [-1, 0, 1]) { const b = mesh(boxGeo, M.cloth, s * 0.4, -0.58, 0.87 - Math.abs(s) * 0.12); b.rotation.set(0.6, s * 0.45, 0); g.add(b); }
      const radio = mesh(new T.RoundedBoxGeometry(0.16, 0.3, 0.12, 2, 0.03), M.glove, 0.78, -0.42, 0.55), ant = mesh(new T.CylinderGeometry(0.014, 0.02, 0.55, 6), M.hoop, 0.82, -0.05, 0.52); g.add(radio, ant);
      const hands = [-1, 1].map((s) => { const h = dot(M.glove, 0.18, s * 0.9, -0.5, 0.6); g.add(h); return h; });
      const cap = new T.Group(); cap.add(mesh(capGeo, M.helmet), mesh(rimGeo, M.helmet, 0, 0.47, 0), mesh(new T.RoundedBoxGeometry(0.24, 0.16, 0.12, 2, 0.03), M.hoop, 0, 0.72, 0.8)); g.add(cap);
      flat(...brows, ...hands); pack('terror', g, [...brows, ...hands]); pack('cap', cap, []);
      return { g, update(o) {
        const ph = o.time * 2.2 + o.blink * 7; cap.visible = o.armor; g.rotation.z = -clamp(o.angle * 0.25, -0.5, 0.5) + (o.near ? 0 : Math.sin(ph * 0.5) * 0.04); g.rotation.y = clamp((o.lookX - o.x) / 1100, -0.6, 0.6);
        const wide = o.near && !o.armor ? 1.25 : 1; for (const e of es) e.e.scale.set(wide, wide * (o.near ? 1 : 0.7), 1);
        look(es, o.lookX - o.x, -(o.lookY - o.y)); brows.forEach((b, i) => { b.rotation.z = (i ? 1 : -1) * (wide > 1 ? -0.35 : 0.42); });
        hands.forEach((h, i) => { h.position.y = o.near ? 0.35 : -0.5 + Math.sin(ph + i * 3) * 0.05; });
      } };
    }

    // ---------- Blocks ----------
    const crackT = [0, 1].map((n) => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.strokeStyle = '#120a05'; x.lineCap = 'round';
      for (let i = 0; i < 4 + n * 6; i++) { let px = R(30, 98), py = R(30, 98), a = R(0, 6.28); x.lineWidth = R(1.5, 4); x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 6; k++) { a += R(-0.7, 0.7); px += Math.cos(a) * 14; py += Math.sin(a) * 14; x.lineTo(px, py); } x.stroke(); }
      return new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }); });
    const flameMat = new T.MeshBasicMaterial({ color: C('#ffc832').multiplyScalar(1.3) }), geoCache = new Map();
    function boxOf(len, th, depth, k) { // the long side runs along x, so the wood grain does too
      const key = [len, th, depth].join(); if (geoCache.has(key)) return geoCache.get(key);
      const g = new T.RoundedBoxGeometry(len, th, depth, 2, Math.min(0.035, th * 0.2)), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len * k + len * 3.7, uv.getY(i) * Math.max(th, 0.35) * k);
      geoCache.set(key, g); return g;
    }
    function blockModel(b) {
      const g = new T.Group(), w = b.w / U, h = b.h / U, up = h > w, len = Math.max(w, h), th = Math.min(w, h); let crack = null;
      if (b.mat === 'barrel') {
        g.add(mesh(new T.CylinderGeometry(w / 2, w / 2, h, 28), M.barrel)); for (const y of [-0.42, 0.42]) { const r = mesh(new T.TorusGeometry(w / 2, 0.02, 8, 28).rotateX(Math.PI / 2), M.hoop, 0, y * h, 0); g.add(r); }
        const f = new T.Mesh(new T.CircleGeometry(0.1, 20), flameMat), tip = new T.Mesh(new T.CircleGeometry(0.1, 3).rotateZ(Math.PI / 2), flameMat); f.position.set(0, -0.05, w / 2 + 0.012); tip.position.set(0, 0.06, w / 2 + 0.012); tip.scale.y = 1.4; g.add(f, tip);
      } else if (b.mat === 'static') {
        const body = mesh(boxOf(w, h, 2.2, 0.5), M.rock); g.add(body); const top = mesh(new T.RoundedBoxGeometry(w + 0.08, 0.16, 2.3, 3, 0.07), turf, 0, h / 2 - 0.06, 0); g.add(top);
        const n = Math.round(w * 55), gr = new T.InstancedMesh(blade, grass.material, n), o = new T.Object3D(); // turf edge
        for (let i = 0; i < n; i++) { o.position.set(R(-w / 2, w / 2), h / 2, i % 2 ? R(-1.1, -0.5) : R(0.75, 1.12)); o.rotation.set(0, R(-0.9, 0.9), R(-0.3, 0.3)); o.scale.set(1, R(0.1, 0.24), 1); o.updateMatrix(); gr.setMatrixAt(i, o.matrix); gr.setColorAt(i, tint.setHSL(R(0.21, 0.29), 0.6, R(0.17, 0.28))); }
        gr.receiveShadow = true; g.add(gr);
      } else {
        const depth = b.mat === 'stone' ? 0.62 : up ? 0.42 : 0.95, m = mesh(boxOf(len, th, depth, b.mat === 'stone' ? 1.1 : 0.9), M[b.mat]); if (up) m.rotation.z = Math.PI / 2; if (b.mat === 'glass') { m.castShadow = false; m.renderOrder = 3; } g.add(m);
        crack = new T.Mesh(new T.PlaneGeometry(w * 0.92, h * 0.92), crackT[0]); crack.position.z = depth / 2 + 0.006; crack.visible = false; g.add(crack);
      }
      return { g, update(o) { g.rotation.z = -o.angle; if (crack) { crack.visible = b.hp < b.maxHp * 0.6; crack.material = crackT[b.hp < b.maxHp * 0.3 ? 1 : 0]; } }, dispose() { if (b.mat === 'static') g.children[2].dispose(); if (crack) crack.geometry.dispose(); } };
    }
    const turf = std({ ...soilT, color: '#c8e08a' });

    // ---------- Particles: chips, smoke, sparks and shock rings in one draw call ----------
    const MAXP = 900, pg = new T.BufferGeometry(), pa = { position: 3, col: 4, info: 3 }, buf = {};
    for (const k in pa) { buf[k] = new Float32Array(MAXP * pa[k]); const a = new T.BufferAttribute(buf[k], pa[k]); a.setUsage(T.DynamicDrawUsage); pg.setAttribute(k, a); }
    const pU = { px: { value: 60 } };
    const pts = new T.Points(pg, new T.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, uniforms: pU,
      vertexShader: 'attribute vec4 col; attribute vec3 info; varying vec4 c; varying vec3 f; uniform float px; void main(){ c = col; f = info; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = clamp(info.x * px * 19.0 / -p.z, 1.0, 900.0); }',
      fragmentShader: `varying vec4 c; varying vec3 f;
        void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float r = length(p), a, glow = 0.0; vec3 k = c.rgb;
          if (f.y < 0.5) { float s = sin(f.z), o = cos(f.z); p = mat2(o, -s, s, o) * p; a = step(max(abs(p.x), abs(p.y) * 1.6), 0.7); k *= 0.55 + 0.45 * p.y + 0.3; }
          else if (f.y < 1.5) { a = pow(max(1.0 - r, 0.0), 1.4) * (0.75 + 0.25 * sin(p.x * 5.0 + f.z) * cos(p.y * 4.0 + f.z)); k *= 0.75 - 0.35 * p.y; }
          else if (f.y < 2.5) { a = smoothstep(0.16, 0.0, abs(r - 0.82)); glow = 1.0; k *= 2.2; }
          else { a = pow(max(1.0 - r, 0.0), 2.0); glow = 1.0; k *= 3.0; }
          a *= c.a; if (a < 0.004) discard; gl_FragColor = vec4(k * a, a * (1.0 - glow)); }` }));
    pts.frustumCulled = false; pts.renderOrder = 5; scene.add(pts);
    const colCache = {}, colour = (c) => colCache[c] || (colCache[c] = C(c));
    // pollen or fireflies in the air
    const dust = Array.from({ length: 70 }, () => ({ x: R(-10, 10), y: R(0.2, 6), z: R(-5, 2.5), p: R(0, 6), s: R(0.03, 0.07) }));

    // ---------- Film: depth, ambient occlusion, bloom, light shafts, motion blur, colour grade ----------
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2)), qs = new T.Scene(), qc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; qs.add(quad);
    const vs = 'varying vec2 uv0; void main(){ uv0 = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    const pass = (fragmentShader, uniforms) => new T.ShaderMaterial({ vertexShader: vs, fragmentShader: 'varying vec2 uv0;\n' + fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: T.NoBlending });
    const half = () => new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, depthBuffer: false }), A = half(), B = half(), S = half();
    let main = null;
    const bright = pass('uniform sampler2D t, d; void main(){ vec3 c = min(texture2D(t, uv0).rgb, vec3(12.0)); float l = max(c.r, max(c.g, c.b)); float s = step(0.99999, texture2D(d, uv0).r); gl_FragColor = vec4(c * smoothstep(1.0, 2.2, l), s * smoothstep(0.95, 3.0, l)); }', { t: { value: null }, d: { value: null } });
    const blur = pass('uniform sampler2D t; uniform vec2 o; void main(){ vec3 c = texture2D(t, uv0).rgb * 0.2; for (int i = 1; i < 6; i++) { float w = 0.4 * exp(-float(i * i) * 0.09) * 0.45; c += (texture2D(t, uv0 + o * float(i) * 1.6).rgb + texture2D(t, uv0 - o * float(i) * 1.6).rgb) * w; } gl_FragColor = vec4(c, 1.0); }', { t: { value: null }, o: { value: new T.Vector2() } });
    const rays = pass('uniform sampler2D t; uniform vec2 s; void main(){ vec2 st = (s - uv0) / 36.0, p = uv0 + st * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5); float a = 0.0, w = 1.0; for (int i = 0; i < 30; i++) { p += st; a += texture2D(t, p).a * w; w *= 0.955; } gl_FragColor = vec4(vec3(a / 14.0), 1.0); }', { t: { value: null }, s: { value: new T.Vector2() } });
    const cU = { t: { value: null }, d: { value: null }, b: { value: null }, r: { value: null }, res: { value: new T.Vector2() }, sunC: uSunC, rayK: { value: 0.5 }, exp: { value: 1 }, tint: { value: V(1, 1, 1) }, time: uTime, ao: { value: 1 }, mv: { value: new T.Vector2() }, fp: { value: new T.Vector4(0, 0, 0.1, 0) }, fv: { value: new T.Vector2() }, flash: { value: 0 }, px: { value: 60 }, nf: { value: new T.Vector2(1, 400) } };
    const grade = pass(`uniform sampler2D t, d, b, r; uniform vec2 res, mv, fv, nf; uniform vec3 sunC, tint; uniform vec4 fp; uniform float rayK, exp, time, ao, flash, px;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float z(vec2 p){ float v = texture2D(d, p).r; return nf.x * nf.y / (nf.y - v * (nf.y - nf.x)); }
      vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
      void main(){ vec2 uv = uv0; float g = hash(gl_FragCoord.xy + fract(time) * 61.0);
        vec2 q = (uv - fp.xy) * vec2(res.x / res.y, 1.0); vec2 dir = length(fv) > 0.0 ? normalize(fv * vec2(res.x / res.y, 1.0)) : vec2(1.0, 0.0);
        float along = dot(q, -dir), side = length(q - (-dir) * clamp(along, 0.0, length(fv) * 2.5));
        vec2 m = mv + fv * smoothstep(fp.z * 1.3, fp.z * 0.5, side) * smoothstep(-fp.z * 0.2, fp.z * 1.1, along) * fp.w;
        vec3 c;
        if (dot(m, m) > 1e-7) { c = vec3(0.0); for (int i = 0; i < 10; i++) c += texture2D(t, uv + m * ((float(i) + g) / 10.0)).rgb; c *= 0.1; } else c = texture2D(t, uv).rgb;
        if (ao > 0.5) { float zc = z(uv); if (zc < 60.0) { float o = 0.0, a = g * 6.283; vec2 rad = vec2(0.34 * px * 19.0 / zc) / res;
          for (int i = 0; i < 12; i++) { float k = (float(i) + 0.5) / 12.0; a += 2.4; float dz = zc - z(uv + vec2(cos(a), sin(a)) * rad * sqrt(k)); o += smoothstep(0.03, 0.2, dz) * smoothstep(1.3, 0.45, dz); }
          c *= 1.0 - 0.6 * o / 12.0; } }
        c += texture2D(b, uv).rgb * 0.55 + sunC * texture2D(r, uv).r * rayK;
        c *= exp; c += vec3(1.0, 0.8, 0.45) * flash;
        c = aces(c * tint); c = pow(c, vec3(1.0 / 2.2));
        float l = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(vec3(l), c, 1.2); c += (1.0 - l) * (1.0 - l) * vec3(-0.012, 0.0, 0.028) + l * l * vec3(0.022, 0.006, -0.02);
        c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
        vec2 e = uv - 0.5; c *= 1.0 - smoothstep(0.32, 0.95, dot(e, e) * 1.9) * 0.55;
        c += (g - 0.5) * 0.028; gl_FragColor = vec4(c, 1.0); }`, cU);
    const draw = (mat, rt) => { quad.material = mat; gl.setRenderTarget(rt); gl.render(qs, qc); };

    // The clouds are drawn into a texture now and then, not for every picture.
    const cloudRT = new T.WebGLRenderTarget(1024, 512, { type: T.HalfFloatType, depthBuffer: false }); let cloudAge = 0;
    const noiseGLSL = sky.material.fragmentShader.match(/float h\(vec2 p\)[\s\S]*?(?=\n\s*void main)/)[0];
    const cloudPass = pass(`uniform vec3 dir; uniform float uTime; ${noiseGLSL} void main(){ vec3 r = normalize(vec3(uv0.x * 2.0 - 1.0, uv0.y / 1.6, -1.0)), s = normalize(dir); vec2 q = r.xz / (r.y + 0.16) * 1.15 + vec2(uTime * 0.012, 0.0); gl_FragColor = vec4(fb(q + fb(q * 1.7) * 0.5), fb(q + s.xz * 0.16 + 0.05), 0.0, 1.0); }`, { dir: skyU.dir, uTime });
    skyU.clouds.value = cloudRT.texture;

    // ---------- Settings ----------
    let odd = false, quality = '', w = 0, h = 0, ratio = 0, theme = '';
    function setQuality(q) {
      if (q === quality) return; quality = q; w = 0;
      sun.shadow.mapSize.setScalar(q === 'high' ? 2048 : 1024); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      grass.count = q === 'high' ? GRASS : 8000; cU.ao.value = q === 'high' ? 1 : 0; lakeU.on.value = q === 'high' ? 1 : 0;
    }
    function resize(cw, ch, dpr) {
      const pr = Math.min(dpr, Math.sqrt((quality === 'high' ? 1.5e6 : 0.75e6) / (cw * ch))); if (w === cw && h === ch && ratio === pr) return;
      w = cw; h = ch; ratio = pr; gl.setPixelRatio(1); const pw = Math.max(2, Math.round(cw * pr)), ph = Math.max(2, Math.round(ch * pr)); gl.setSize(pw, ph, false);
      if (main) { main.depthTexture.dispose(); main.dispose(); }
      main = new T.WebGLRenderTarget(pw, ph, { type: T.HalfFloatType, samples: 2 }); main.depthTexture = new T.DepthTexture(pw, ph, T.UnsignedIntType);
      for (const r of [A, B, S]) r.setSize(Math.ceil(pw / 4), Math.ceil(ph / 4)); mirrorRT.setSize(Math.ceil(pw / 3), Math.ceil(ph / 3)); cU.res.value.set(pw, ph);
    }
    function setTheme(name) {
      if (name === theme) return; theme = name; const t = THEMES[name];
      skyU.top.value.set(t.top); skyU.low.value.set(t.low); skyU.sun.value.set(t.sun); skyU.dir.value.set(...t.sky); skyU.cloud.value = t.cloud; skyU.stars.value = t.stars; lakeU.sdir.value.set(...t.sky);
      const L = V(...t.light).normalize(); uSun.value.copy(L); uSunC.value.set(t.sun).multiplyScalar(t.sunI / 3.4); sun.position.copy(L).multiplyScalar(24); sun.color.set(t.sun); sun.intensity = t.sunI;
      fill.color.set(t.low).lerp(C('#ffffff'), 0.55); fill.intensity = t.fill; hemi.color.set(t.top).lerp(C('#ffffff'), 0.4); hemi.intensity = name === 'night' ? 0.7 : 0.4;
      scene.fog.color.set(t.fog); scene.fog.density = t.fogD; lakeU.fogC.value.set(t.fog); lakeU.fogD.value = t.fogD; lakeU.deep.value.set(t.top).multiplyScalar(0.18);
      cU.rayK.value = t.rays; cU.exp.value = t.exp; cU.tint.value.set(...t.tint); camp.visible = name === 'night';
      const s2 = new T.Scene(); s2.add(sky); const old = envRT; skyU.live.value = 0; envRT = pmrem.fromScene(s2, 0, 0.1, 400); skyU.live.value = 1; cloudAge = 0; scene.add(sky); scene.environment = envRT.texture; scene.environmentIntensity = t.env; if (old) old.dispose();
    }

    // ---------- One picture ----------
    const live = new Map(); // game object → its model
    const target = V(0, 0, 0), spot = V(0, 0, 0);
    function model(key, make) { let m = live.get(key); if (!m) { m = make(); live.set(key, m); scene.add(m.g); } m.used = true; return m; }

    function render(s) {
      setTheme(s.theme); resize(s.cw, s.ch, s.dpr); uTime.value = s.clock % 3600;
      const hw = s.cw / 2 / s.cam.s / U, hh = s.ch / 2 / s.cam.s / U, cx = X(s.cam.x), cy = Y(s.cam.y), n = 1, f = 400;
      const ex = cx * 0.8, k = n / DIST; // off-axis projection: the plane z = 0 fills the view rectangle exactly
      for (const [c, y, flip] of [[cam, EYE, 1], [mirror, 2 * WATER - EYE, -1]]) {
        c.position.set(ex, y, DIST); const top = (cy + hh - EYE) * k, bot = (cy - hh - EYE) * k;
        c.projectionMatrix.makePerspective((cx - hw - ex) * k, (cx + hw - ex) * k, flip > 0 ? top : -bot, flip > 0 ? bot : -top, n, f); c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); c.updateMatrixWorld();
      }
      cU.nf.value.set(n, f); lakeU.vp.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
      const px = s.cam.s * U * ratio; pU.px.value = px; cU.px.value = px;

      for (const m of live.values()) m.used = false;
      for (const b of s.bodies) {
        if (b.kind === 'block' || b.kind === 'platform') { const m = model(b, () => blockModel(b)); m.g.position.set(X(b.position.x), Y(b.position.y), 0); m.update({ angle: b.angle }); }
        else if (b.kind === 'pest') {
          const m = model(b, b.terror ? terrorModel : pestModel), { x, y } = b.position, near = s.flowers.some((p) => p.flying && Math.hypot(p.x - x, p.y - y) < b.r * 6), hit = b.hitT && s.time - b.hitT < 0.25 ? 1 - (s.time - b.hitT) * 4 : 0;
          m.g.position.set(X(x), Y(y) + (near ? 0 : Math.abs(Math.sin(s.clock * 3 + b.blink * 7)) * 0.01), 0); m.g.scale.set((b.r / U) * (1 + hit * 0.16), (b.r / U) * (1 - hit * 0.14), b.r / U);
          m.update({ x, y, angle: b.angle, time: s.clock, blink: b.blink, near: near || hit > 0, lookX: s.focus.x, lookY: s.focus.y, armor: !!b.armor });
        }
      }
      for (const o of s.flowers) { const m = model(o.key, () => flowerModel(o.type)); m.g.position.set(X(o.x), Y(o.y), o.z || 0.05); m.g.scale.setScalar((o.r / U) * 1.34 * (o.size ?? 1)); m.update(o); }
      for (const [key, m] of live) if (!m.used) { scene.remove(m.g); if (m.dispose) m.dispose(); live.delete(key); }

      target.set(X(s.sling.x), Y(s.sling.y), 0); pouch.position.copy(target); pouch.position.x -= 0.16 * (s.sling.held ? 1 : 0);
      for (const b of bands) { b.lookAt(pouch.position); b.scale.set(1, 1, Math.max(0.05, b.position.distanceTo(pouch.position))); }

      let i = 0;
      const put = (x, y, z, c, a, size, kind, rot) => { if (i >= MAXP) return; buf.position.set([x, y, z], i * 3); buf.col.set([c.r, c.g, c.b, a], i * 4); buf.info.set([size, kind, rot], i * 3); i++; };
      for (const d of dust) { const fly = s.theme === 'night'; put(d.x + Math.sin(s.clock * 0.3 + d.p) * 0.8, d.y * (fly ? 0.5 : 1) + Math.sin(s.clock * 0.5 + d.p * 3) * 0.25, d.z, colour(fly ? '#d9ff6a' : '#ffeab8'), (fly ? 0.9 : 0.35) * (0.5 + 0.5 * Math.sin(s.clock * 1.6 + d.p * 5)), d.s * (fly ? 1.4 : 1), 3, 0); }
      if (camp.visible) for (let j = 0; j < 16; j++) { const t = (s.clock * 0.9 + j / 16) % 1; put(-1.4 + Math.sin(j * 9 + s.clock * 3) * 0.12 * (1 - t), 0.1 + t * 0.95, -3.55, colour(t < 0.4 ? '#ffb52e' : '#ff5a14'), (1 - t) * 0.5, 0.5 * (1 - t * 0.7), 3, 0); }
      s.particles.forEach((p, j) => {
        const z = (((j * 37) % 11) / 11 - 0.3) * 0.7 + 0.5, a = clamp(p.life / 0.4);
        if (p.ring) put(X(p.x), Y(p.y), 0.6, colour(p.c), (p.life / p.max) * 0.4, (p.rad * 2.4) / U, 2, 0);
        else if (p.smoke) put(X(p.x), Y(p.y), z, colour(p.c), clamp(p.life / p.max) * 0.55, (p.s * (2.4 - (p.life / p.max) * 1.4)) / U, 1, p.rot);
        else put(X(p.x), Y(p.y), z, colour(p.c), a, (p.s * (p.spark ? 3.2 : 1.9)) / U, p.spark ? 3 : 0, p.rot);
      });
      pg.setDrawRange(0, i); for (const key in pa) { pg.attributes[key].needsUpdate = true; }

      boom.intensity = s.blast ? s.blast.k * 160 : 0; if (s.blast) boom.position.set(X(s.blast.x), Y(s.blast.y) + 0.3, 1.4);
      fire.intensity = 13 + Math.sin(s.clock * 13) * 2 + Math.sin(s.clock * 29) * 1.5; beam.rotation.set(0.2, 0, -1.02 + Math.sin(s.clock * 0.45) * 0.3);

      if (cloudAge-- <= 0) { draw(cloudPass, cloudRT); cloudAge = 12; }
      if (quality === 'high' && (odd = !odd)) { lake.visible = false; pts.visible = false; const sh = gl.shadowMap.autoUpdate; gl.shadowMap.autoUpdate = false; gl.setRenderTarget(mirrorRT); gl.render(scene, mirror); gl.shadowMap.autoUpdate = sh; lake.visible = pts.visible = true; }
      gl.setRenderTarget(main); gl.render(scene, cam);
      bright.uniforms.t.value = main.texture; bright.uniforms.d.value = main.depthTexture; draw(bright, A);
      const d3 = THEMES[s.theme].sky; spot.set(d3[0], d3[1], d3[2]).multiplyScalar(150).add(cam.position).project(cam); rays.uniforms.t.value = A.texture; rays.uniforms.s.value.set(spot.x * 0.5 + 0.5, spot.y * 0.5 + 0.5); draw(rays, S);
      for (const r of [1, 2.6]) { blur.uniforms.t.value = A.texture; blur.uniforms.o.value.set(r / A.width, 0); draw(blur, B); blur.uniforms.t.value = B.texture; blur.uniforms.o.value.set(0, r / A.height); draw(blur, A); }
      cU.t.value = main.texture; cU.d.value = main.depthTexture; cU.b.value = A.texture; cU.r.value = S.texture; cU.flash.value = s.flash; cU.mv.value.set(s.pan.x / s.cw, -s.pan.y / s.ch);
      const p = s.flowers.find((o) => o.flying && Math.hypot(o.vx, o.vy) > 3);
      if (p) { target.set(X(p.x), Y(p.y), 0).project(cam); cU.fp.value.set(target.x * 0.5 + 0.5, target.y * 0.5 + 0.5, (p.r * s.cam.s) / s.ch, 1); cU.fv.value.set((p.vx * s.cam.s * 1.5) / s.cw, (-p.vy * s.cam.s * 1.5) / s.ch); } else cU.fp.value.w = 0;
      draw(grade, null);
    }
    return { render, setQuality, get quality() { return quality; }, clear() { for (const m of live.values()) { scene.remove(m.g); if (m.dispose) m.dispose(); } live.clear(); }, info: gl.info };
  }
  return { create };
})();
