/* Angry Flower — slingshot physics game. Matter.js for physics, scene.js for the 3D picture.
   Without WebGL, or with the simple graphics setting, everything is drawn here with Canvas 2D. */
(() => {
  'use strict';
  const { Engine, Bodies, Body, Composite, Events, Sleeping } = Matter;

  // ---------- World constants (logical units) ----------
  const W = 1600, H = 800, G = 720;            // world size, ground top
  const SLING = { x: 230, y: 590 };            // rest point of the pouch
  const MAXPULL = 120, MAXV = 21;              // max drag distance, max launch speed (px/step)
  const STEP = 1000 / 60;
  const GRAV = 0.001 * STEP * STEP;            // matter gravity per step² (gravity.y = 1)

  const MATS = {
    wood:   { hp: 70,  density: 0.0012, fill: '#c98a40', dark: '#8a5a22', score: 100 },
    stone:  { hp: 320, density: 0.003,  fill: '#a3abb4', dark: '#5d6670', score: 200 },
    glass:  { hp: 22,  density: 0.0008, fill: 'rgba(175,228,255,0.6)', dark: '#5fa9d2', score: 50 },
    barrel: { hp: 14,  density: 0.001, fill: '#e0402f', dark: '#7d1a10', score: 150 },
    static: { hp: Infinity, density: 1, fill: '#7a5a3a', dark: '#4a3523', score: 0 },
  };
  const FLOWERS = {
    // All red; each kind has its own shape. Keys are internal ability ids.
    rose:  { petal: '#e0223f', inner: '#a8102a', dark: '#5e0614', r: 20, name: 'Qızılgül' },
    sun:   { petal: '#ee2a33', inner: '#b3141e', dark: '#6a0710', r: 20, name: 'Lalə: toxun, sürətlənsin!' },
    daisy: { petal: '#f2392c', inner: '#c81f16', dark: '#6e0a06', r: 20, name: 'Xaşxaş: toxun, üçə bölünsün!' },
  };

  // ---------- Level builders ----------
  // frame: two columns + a plank on top. Returns y of the plank's top surface.
  function frame(L, cx, base, w, h, m, topM) {
    L.b.push({ x: cx - w / 2 + 10, y: base - h / 2, w: 20, h, m });
    L.b.push({ x: cx + w / 2 - 10, y: base - h / 2, w: 20, h, m });
    L.b.push({ x: cx, y: base - h - 10, w: w + 10, h: 20, m: topM || m });
    return base - h - 20;
  }
  // Pests are big (r = 44), so frames that hold one inside are at least 150 wide and 100 tall.
  const pest = (L, x, surface, r = 44) => L.p.push({ x, y: surface - r - 1, r });
  // Terrorists wear a helmet: the first good hit only knocks it off.
  const terror = (L, x, surface, r = 46) => L.p.push({ x, y: surface - r - 1, r, terror: true });
  const mk = (f) => ({ b: [], p: [], f });
  // An exploding barrel standing on a surface, and a floating or standing island. isle returns its top.
  const barrel = (L, x, surface) => L.b.push({ x, y: surface - 32, w: 48, h: 64, m: 'barrel' });
  const isle = (L, x, top, w, h) => { L.b.push({ x, y: top + h / 2, w, h, m: 'static' }); return top; };
  const BLAST = 190; // how far a barrel reaches

  const LEVELS = [
    () => { const L = mk(['rose', 'rose', 'rose']);
      const t = frame(L, 1150, G, 170, 105, 'wood'); pest(L, 1150, G); pest(L, 1150, t); return L; },
    () => { const L = mk(['rose', 'sun', 'rose']);
      const t1 = frame(L, 1150, G, 170, 110, 'wood');
      const t2 = frame(L, 1150, t1, 170, 100, 'glass', 'wood');
      pest(L, 1150, G); pest(L, 1150, t1); pest(L, 1150, t2);
      const t3 = frame(L, 1420, G, 150, 100, 'wood'); pest(L, 1420, t3); return L; },
    () => { const L = mk(['rose', 'daisy', 'sun']);
      const a = frame(L, 980, G, 150, 110, 'wood'); pest(L, 980, G); pest(L, 980, a);
      const b1 = frame(L, 1300, G, 190, 105, 'stone', 'wood');
      const b2 = frame(L, 1300, b1, 160, 100, 'wood');
      pest(L, 1300, G); pest(L, 1300, b1); pest(L, 1300, b2); return L; },
    () => { const L = mk(['daisy', 'sun', 'rose']);
      const t1 = frame(L, 1200, G, 210, 105, 'stone');
      const t2 = frame(L, 1200, t1, 180, 100, 'wood');
      const t3 = frame(L, 1200, t2, 150, 100, 'glass');
      pest(L, 1200, G); pest(L, 1200, t1); pest(L, 1200, t2); pest(L, 1200, t3);
      L.b.push({ x: 1030, y: G - 60, w: 20, h: 120, m: 'glass' }); return L; },
    () => { const L = mk(['rose', 'daisy', 'sun', 'rose']);
      let t;
      for (const x of [1040, 1200, 1360]) t = frame(L, x, G, 150, 105, 'wood');
      let t2;
      for (const x of [1120, 1280]) t2 = frame(L, x, t, 150, 100, 'glass', 'wood');
      const t3 = frame(L, 1200, t2, 150, 100, 'wood');
      pest(L, 1040, G); pest(L, 1360, G); pest(L, 1120, t); pest(L, 1280, t); pest(L, 1200, t3); return L; },
    () => { const L = mk(['sun', 'daisy', 'rose']);
      L.b.push({ x: 1250, y: G - 80, w: 380, h: 160, m: 'static' });
      const P = G - 160;
      const t1 = frame(L, 1190, P, 150, 105, 'wood');
      const t2 = frame(L, 1190, t1, 150, 100, 'glass', 'wood');
      const s = frame(L, 1370, P, 120, 110, 'stone');
      pest(L, 1190, P); pest(L, 1190, t1); pest(L, 1190, t2); pest(L, 1370, s);
      frame(L, 960, G, 150, 105, 'wood'); pest(L, 960, G); return L; },
    () => { const L = mk(['daisy', 'daisy', 'rose', 'sun']);
      let t;
      for (const x of [920, 1080, 1240, 1400]) { t = frame(L, x, G, 150, 105, 'glass', 'wood'); pest(L, x, G); }
      const u1 = frame(L, 1000, t, 150, 100, 'wood');
      const u2 = frame(L, 1320, t, 150, 100, 'wood');
      pest(L, 1000, u1); pest(L, 1320, u2); return L; },
    () => { const L = mk(['rose', 'sun', 'daisy', 'rose', 'sun']);
      const t = frame(L, 1130, G, 190, 110, 'stone'); frame(L, 1370, G, 190, 110, 'stone');
      const t2 = frame(L, 1130, t, 170, 100, 'wood'); frame(L, 1370, t, 170, 100, 'wood');
      L.b.push({ x: 1250, y: t2 - 10, w: 440, h: 20, m: 'stone' });
      const t3 = t2 - 20;
      const t4 = frame(L, 1250, t3, 160, 100, 'glass', 'wood');
      pest(L, 1130, G); pest(L, 1370, G);
      pest(L, 1130, t); pest(L, 1370, t);
      pest(L, 1090, t3); pest(L, 1410, t3); pest(L, 1250, t3); pest(L, 1250, t4); return L; },
    // 9: first barrel, between two stone houses
    () => { const L = mk(['rose', 'sun', 'rose']);
      const a = frame(L, 1050, G, 150, 110, 'stone', 'wood'); pest(L, 1050, G); pest(L, 1050, a);
      barrel(L, 1190, G);
      const b = frame(L, 1330, G, 150, 110, 'stone', 'wood'); pest(L, 1330, G); pest(L, 1330, b); return L; },
    // 10: a tower on a hill with a barrel on its middle floor
    () => { const L = mk(['sun', 'daisy', 'rose']);
      const P = isle(L, 1240, G - 130, 420, 130);
      const t1 = frame(L, 1180, P, 170, 110, 'stone', 'wood');
      const t2 = frame(L, 1180, t1, 170, 100, 'wood');
      const t3 = frame(L, 1180, t2, 160, 100, 'glass', 'wood');
      pest(L, 1180, P); barrel(L, 1180, t1); pest(L, 1180, t2); pest(L, 1180, t3);
      pest(L, 1370, P); frame(L, 900, G, 150, 105, 'wood'); pest(L, 900, G); return L; },
    // 11: two floating islands
    () => { const L = mk(['daisy', 'sun', 'rose', 'daisy']);
      const A = isle(L, 940, 470, 260, 40), B = isle(L, 1330, 330, 280, 40);
      const a = frame(L, 940, A, 170, 105, 'glass', 'wood'); pest(L, 940, A); pest(L, 940, a);
      const b = frame(L, 1330, B, 190, 105, 'wood'); pest(L, 1330, B); pest(L, 1330, b);
      frame(L, 1150, G, 170, 110, 'stone', 'wood'); pest(L, 1150, G); barrel(L, 1280, G); pest(L, 1400, G); return L; },
    // 12: a bunker behind a stone wall. Its glass roof is the way in
    () => { const L = mk(['rose', 'daisy', 'sun', 'rose']);
      L.b.push({ x: 960, y: G - 90, w: 40, h: 180, m: 'stone' });
      const a = frame(L, 1120, G, 180, 130, 'stone', 'glass'); pest(L, 1120, G); pest(L, 1120, a);
      barrel(L, 1255, G);
      const b = frame(L, 1390, G, 180, 130, 'stone', 'glass'); pest(L, 1390, G); pest(L, 1390, b);
      const c = frame(L, 1390, b, 150, 100, 'wood'); terror(L, 1390, c); return L; },
    // 13: the castle
    () => { const L = mk(['rose', 'sun', 'daisy', 'sun', 'rose', 'daisy']);
      const P = isle(L, 1240, G - 60, 620, 60);
      const l = frame(L, 1030, P, 150, 110, 'stone'), m = frame(L, 1240, P, 200, 110, 'stone'), r = frame(L, 1450, P, 150, 110, 'stone');
      pest(L, 1030, P); barrel(L, 1240, P); pest(L, 1450, P);
      const l2 = frame(L, 1030, l, 150, 100, 'glass', 'wood'), r2 = frame(L, 1450, r, 150, 100, 'glass', 'wood');
      pest(L, 1030, l); pest(L, 1450, r); pest(L, 1030, l2); pest(L, 1450, r2);
      const m2 = frame(L, 1240, m, 180, 100, 'stone', 'wood'); pest(L, 1240, m);
      const m3 = frame(L, 1240, m2, 160, 100, 'wood'); pest(L, 1240, m2); terror(L, 1240, m3); return L; },
    // 14: night camp, two watchtowers
    () => { const L = mk(['rose', 'sun', 'daisy', 'rose']);
      const a = frame(L, 1000, G, 160, 120, 'wood'), a2 = frame(L, 1000, a, 160, 105, 'wood'); pest(L, 1000, G); pest(L, 1000, a); terror(L, 1000, a2);
      L.b.push({ x: 1210, y: G - 70, w: 40, h: 140, m: 'stone' });
      const b = frame(L, 1370, G, 170, 120, 'stone', 'wood'), b2 = frame(L, 1370, b, 160, 105, 'wood'); pest(L, 1370, G); barrel(L, 1500, G); pest(L, 1370, b); terror(L, 1370, b2); return L; },
    // 15: a bridge between two rocks
    () => { const L = mk(['daisy', 'sun', 'rose', 'sun']);
      const l = isle(L, 960, G - 170, 150, 170); isle(L, 1420, G - 170, 150, 170);
      for (const [x, w] of [[1073, 126], [1190, 106], [1307, 126]]) L.b.push({ x, y: l - 10, w, h: 20, m: 'wood' });
      L.b.push({ x: 1137, y: G - 85, w: 22, h: 170, m: 'wood' }, { x: 1243, y: G - 85, w: 22, h: 170, m: 'wood' });
      terror(L, 936, l); terror(L, 1444, l); pest(L, 1190, l - 20); barrel(L, 1190, G); pest(L, 1062, G); pest(L, 1318, G); return L; },
    // 16: the headquarters
    () => { const L = mk(['rose', 'daisy', 'sun', 'daisy', 'sun', 'rose']);
      const P = isle(L, 1270, G - 50, 600, 50);
      const a = frame(L, 1070, P, 160, 120, 'stone'), b = frame(L, 1270, P, 200, 120, 'stone', 'wood'), c = frame(L, 1470, P, 160, 120, 'stone');
      pest(L, 1070, P); terror(L, 1270, P); pest(L, 1470, P);
      const a2 = frame(L, 1070, a, 150, 105, 'wood'), c2 = frame(L, 1470, c, 150, 105, 'wood'); pest(L, 1070, a); pest(L, 1470, c); terror(L, 1070, a2); terror(L, 1470, c2);
      barrel(L, 1230, b); barrel(L, 1310, b); const b2 = frame(L, 1270, b, 190, 110, 'glass', 'wood'); const b3 = frame(L, 1270, b2, 160, 105, 'wood'); pest(L, 1270, b2); terror(L, 1270, b3);
      frame(L, 860, G, 150, 105, 'wood'); pest(L, 860, G); return L; },
  ];

  // Light and weather of each level.
  const themeOf = (i) => (i < 4 ? 'morning' : i < 8 ? 'day' : i < 13 ? 'sunset' : 'night');
  const HINTS = {
    0: 'Çiçəyi geri dart və burax!<br><small>Uçarkən ekrana toxun: xüsusi güc</small>',
    8: 'Qırmızı çəllək partlayır!<br><small>Onu vur, ətrafdakıların hamısı uçsun</small>',
    11: 'Diqqət: terrorçu!<br><small>Birinci zərbə dəbilqəni salır, ikinci onu məğlub edir</small>',
  };

  const TITLES = ['Bağın qapısı', 'Qonşu qala', 'Üç mərtəbə', 'Daş ürək', 'Piramida', 'Təpədəkilər', 'Şüşə saray', 'Böyük körpü', 'Partlayan çəllək', 'Barıt qülləsi', 'Uçan adalar', 'Sığınacaq', 'Qürub qalası', 'Gecə düşərgəsi', 'Uçurum körpüsü', 'Qərargah'];

  // ---------- Save data ----------
  const SAVE_KEY = 'angryflower_v1';
  let save = { unlocked: 1, stars: [], best: [], sound: true, gfx: 'auto' };
  try { Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) { /* fresh save */ }
  // Whoever finished the last level of an older version may go on with the new ones.
  while (save.unlocked < LEVELS.length && save.stars[save.unlocked - 1] > 0) save.unlocked++;
  const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } };

  // ---------- Audio (synthesised, no asset files) ----------
  let ac = null;
  function audio() {
    if (!save.sound) return null;
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  function tone(f0, f1, dur, type = 'sine', vol = 0.2, delay = 0) {
    const a = audio(); if (!a) return;
    const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, f0, f1, type = 'lowpass') {
    const a = audio(); if (!a) return;
    const t = a.currentTime, n = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const s = a.createBufferSource(), fl = a.createBiquadFilter(), g = a.createGain();
    s.buffer = buf; fl.type = type; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(fl).connect(g).connect(a.destination); s.start(t);
  }
  let lastHitSfx = 0;
  const sfx = {
    stretch: () => tone(180, 320, 0.25, 'triangle', 0.08),
    launch: () => { noise(0.35, 0.35, 3000, 300); tone(500, 900, 0.2, 'sine', 0.06); },
    hit: (k) => { if (performance.now() - lastHitSfx < 60) return; lastHitSfx = performance.now(); tone(140, 50, 0.15, 'sine', 0.25 * k); noise(0.1, 0.15 * k, 1200, 200); },
    wood: () => { noise(0.25, 0.3, 1800, 200, 'bandpass'); tone(220, 90, 0.2, 'square', 0.05); },
    stone: () => { noise(0.35, 0.35, 900, 100); tone(90, 40, 0.3, 'sine', 0.3); },
    glass: () => { noise(0.3, 0.25, 9000, 3000, 'highpass'); tone(2400, 1800, 0.25, 'sine', 0.05); },
    pop: () => { tone(300, 1200, 0.18, 'square', 0.08); tone(900, 300, 0.2, 'sine', 0.1, 0.05); },
    power: () => tone(400, 1600, 0.25, 'sawtooth', 0.07),
    barrel: () => { noise(0.5, 0.4, 700, 60); },
    boom: () => { noise(0.7, 0.6, 1400, 60); tone(110, 30, 0.6, 'sine', 0.5); tone(300, 1200, 0.15, 'square', 0.06, 0.05); },
    giggle: () => [0, 0.11, 0.22, 0.33, 0.44].forEach((d, i) => tone(900 + (i % 2) * 180, 700, 0.09, 'triangle', 0.07, d)),
    laugh: () => [0, 0.14, 0.28].forEach((d, i) => tone(660 - i * 60, 600 - i * 60, 0.12, 'sine', 0.08, d)),
    clang: () => { tone(1900, 1500, 0.35, 'triangle', 0.12); tone(2870, 2500, 0.25, 'sine', 0.06); noise(0.08, 0.2, 6000, 2000, 'highpass'); },
    win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.15, i * 0.13)),
    lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.98, 0.3, 'triangle', 0.13, i * 0.18)),
  };

  // Quiet film music, played note by note: a slow chord and a few soft tones above it.
  const CHORDS = { morning: [[196, 247, 294], [165, 196, 247], [131, 165, 196], [147, 185, 220]], day: [[196, 247, 294], [147, 185, 220], [165, 196, 247], [131, 165, 196]],
    sunset: [[165, 196, 247], [131, 165, 196], [196, 247, 294], [147, 185, 220]], night: [[110, 131, 165], [87, 110, 131], [98, 117, 147], [82, 104, 123]] };
  let musicAt = 0, bar = 0;
  function music() {
    if (!save.sound || !ac || ac.state !== 'running') return;
    if (musicAt < ac.currentTime) musicAt = ac.currentTime + 0.1;
    if (musicAt > ac.currentTime + 0.5) return;
    const theme = engine ? themeOf(levelIdx) : 'morning', c = CHORDS[theme][bar++ % 4], t = musicAt, len = 4.4;
    const note = (f, at, dur, vol, type) => { const o = ac.createOscillator(), g = ac.createGain(), l = ac.createBiquadFilter(); o.type = type; o.frequency.value = f; l.frequency.value = 900;
      g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(vol, at + dur * 0.35); g.gain.linearRampToValueAtTime(0.0001, at + dur); o.connect(l).connect(g).connect(ac.destination); o.start(at); o.stop(at + dur + 0.05); };
    note(c[0] / 2, t, len + 0.8, 0.05, 'triangle'); for (const f of c) { note(f, t, len + 0.8, 0.018, 'sawtooth'); note(f * 1.004, t, len + 0.8, 0.014, 'sawtooth'); }
    for (let i = 0; i < 3; i++) if (Math.random() < 0.7) note(c[Math.floor(Math.random() * 3)] * (theme === 'night' ? 2 : 4), t + i * 1.4 + 0.3, 1.1, 0.014, 'sine');
    musicAt += len;
  }
  document.addEventListener('visibilitychange', () => { if (ac) { if (document.hidden) ac.suspend(); else if (save.sound) ac.resume(); } });

  // ---------- Canvas & view ----------
  const canvas = document.getElementById('c'), ctx = canvas.getContext('2d');
  let cw = 0, ch = 0, dpr = 1, scale = 1, offX = 0, offY = 0;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cw = window.innerWidth; ch = window.innerHeight;
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    canvas.style.width = cw + 'px'; canvas.style.height = ch + 'px';
    scale = Math.min(cw / W, ch / H);
    offX = (cw - W * scale) / 2; offY = ch - H * scale; camSnap();
  }
  // The camera: the world point in the middle of the screen, and a zoom. At rest the whole level is visible.
  const cam = { x: 0, y: 0, z: 1, vx: 0, vy: 0 };
  const camHome = () => ({ x: (cw / 2 - offX) / scale, y: (ch / 2 - offY) / scale, z: 1 });
  function camSnap() { Object.assign(cam, camHome(), { vx: 0, vy: 0 }); }
  window.addEventListener('resize', resize); resize();
  const toWorld = (e) => ({ x: (e.clientX - cw / 2) / (scale * cam.z) + cam.x, y: (e.clientY - ch / 2) / (scale * cam.z) + cam.y });

  // ---------- Game state ----------
  let engine = null, state = 'menu', levelIdx = 0;
  let queue = [], current = null, projectiles = [], score = 0, totalFlowers = 0, alivePests = 0;
  let time = 0, levelStart = 0, launchT = 0, quietSince = 0, winT = 0, endAt = 0, abilityUsed = false, wonFromAim = false;
  let dragging = false, dragId = null, shots = 0, pull = { x: 0, y: 0 };
  let particles = [], texts = [], leavers = [], toRemove = new Set(), shake = 0, flash = 0;
  let intro = 0, slow = 0, blast = null, lastKill = null, clock = 0; // film effects, in real seconds
  const calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const clouds = Array.from({ length: 6 }, (_, i) => ({ x: i * 320 + Math.random() * 200, y: 60 + Math.random() * 180, s: 0.6 + Math.random() * 0.7 }));

  const $ = (id) => document.getElementById(id);
  const ui = { hud: $('hud'), menu: $('menu'), levels: $('levels'), result: $('result'), hint: $('hint') };

  function show(name) {
    for (const k of ['menu', 'levels', 'result']) ui[k].classList.toggle('hidden', k !== name);
    ui.hud.classList.toggle('hidden', !(name === 'game' || name === 'result'));
  }

  function loadLevel(i) {
    levelIdx = i;
    const L = LEVELS[i]();
    engine = Engine.create({ enableSleeping: true, positionIterations: 10, velocityIterations: 8 });
    engine.gravity.y = 1;
    const ground = Bodies.rectangle(W / 2, G + 150, W * 6, 300, { isStatic: true, friction: 1 });
    ground.kind = 'ground';
    Composite.add(engine.world, ground);
    for (const b of L.b) {
      const m = MATS[b.m];
      const body = Bodies.rectangle(b.x, b.y, b.w, b.h, {
        isStatic: b.m === 'static', density: m.density, friction: 0.9, frictionStatic: 1.2, restitution: 0.02,
      });
      Object.assign(body, { kind: b.m === 'static' ? 'platform' : 'block', mat: b.m, hp: m.hp, maxHp: m.hp, w: b.w, h: b.h, seed: Math.random() * 1000 });
      Composite.add(engine.world, body);
    }
    for (const p of L.p) {
      const body = Bodies.circle(p.x, p.y, p.r, { density: 0.0003, friction: 0.7, restitution: 0.15 });
      Object.assign(body, { kind: 'pest', hp: p.terror ? 60 : 12, maxHp: p.terror ? 60 : 12, terror: !!p.terror, armor: !!p.terror, r: p.r, blink: Math.random() * 4 });
      Composite.add(engine.world, body);
    }
    Events.on(engine, 'collisionStart', onCollide);
    queue = [...L.f]; totalFlowers = queue.length; current = queue.shift();
    projectiles = []; particles = []; texts = []; leavers = []; toRemove.clear();
    score = 0; alivePests = L.p.length; abilityUsed = false; dragging = false; quietSince = 0; shots = 0; shake = 0; flash = 0;
    intro = calm ? 0 : INTRO; slow = 0; blast = null; lastKill = null;
    levelStart = time; state = 'aim';
    $('lvl').textContent = 'Səviyyə ' + (i + 1);
    updateScore();
    show('game');
    ui.hint.innerHTML = HINTS[i] || '';
    ui.hint.classList.toggle('hidden', !HINTS[i] || (save.stars[i] || 0) > 0);
    announce(current);
  }

  const INTRO = 2.6;
  function announce(type) {
    if (type && type !== 'rose') texts.push({ x: SLING.x + 10, y: SLING.y - 90, text: FLOWERS[type].name, life: 1.8, max: 1.8, size: 26, color: '#fff' });
  }

  function updateScore() { $('score').textContent = score.toLocaleString('en-US'); }
  function addScore(n, x, y, color = '#fff') {
    score += n; updateScore();
    texts.push({ x, y, text: '+' + n, life: 1.1, max: 1.1, size: 30, color });
  }

  // ---------- Damage ----------
  function onCollide(e) {
    if (!shots && time - levelStart < 1.3) return; // let stacks settle, but count an early shot
    for (const pr of e.pairs) {
      const a = pr.bodyA, b = pr.bodyB;
      // A flower landing on a man blows him up instantly; the flower survives and cheers.
      for (const [f, m] of [[a, b], [b, a]]) {
        if (f.kind === 'flower' && m.kind === 'pest' && !m.dead) {
          if (!m.armor && time - (m.armorT ?? -9) > 0.25) { f.happy = true; destroy(m); } else if (m.armor && Math.hypot(f.velocity.x - m.velocity.x, f.velocity.y - m.velocity.y) > 3) helmetOff(m);
        }
      }
      const rv = Math.hypot(a.velocity.x - b.velocity.x, a.velocity.y - b.velocity.y);
      if (rv < 2) continue;
      if (rv > 4 && (a.kind === 'ground' || b.kind === 'ground' || a.isStatic || b.isStatic)) { const o = a.isStatic ? b : a; puff(o.position.x, o.position.y + (o.r || Math.min(o.w, o.h) / 2 || 0), 4, '#b39a78', 1.6); }
      damage(a, b, rv); damage(b, a, rv);
      if (rv > 4) { sfx.hit(Math.min(1, rv / 18)); if (rv > 10) shake = Math.max(shake, rv * 0.6); }
    }
  }
  function damage(t, other, rv) {
    if ((t.kind !== 'block' && t.kind !== 'pest') || t.dead) return;
    if (time - (t.armorT ?? -9) < 0.25) return; // the helmet took this hit
    const m = other.isStatic ? 3 : Math.max(0.3, Math.min(3, other.mass / 2));
    let d = rv * 6 * m;
    if (other.kind === 'flower') d *= 1.5;
    if (t.armor) d *= 0.4;
    t.hp -= d; t.hitT = time;
    if (t.hp <= 0) destroy(t); else if (t.armor && t.hp < t.maxHp / 2) helmetOff(t);
  }
  function helmetOff(m) {
    m.armor = false; m.armorT = time; m.hitT = time; sfx.clang(); shake = Math.max(shake, 8);
    burst(m.position.x, m.position.y - m.r, ['#6b7048', '#4a4f30', '#8d9266'], 14, 7);
    texts.push({ x: m.position.x, y: m.position.y - m.r - 24, text: 'Dəbilqə düşdü!', life: 1.3, max: 1.3, size: 26, color: '#ffe26a' });
  }

  function destroy(b, silent) {
    if (b.dead) return;
    b.dead = true; toRemove.add(b);
    const { x, y } = b.position;
    if (b.kind === 'pest') {
      alivePests--; lastKill = { x, y };
      if (!silent) {
        // big explosion: shockwave rings, fire, green bits and beard hair
        sfx.boom();
        burst(x, y, ['#ffd23f', '#ff8a1f', '#ff4a1a', '#fff3b0'], 30, 10);
        burst(x, y, b.terror ? ['#16181c', '#2b2e34', '#5b603c', '#8d8250'] : ['#7bd23c', '#a6e86a', '#4b9a1f', '#4a2c14', '#3a2210'], 34, 8);
        puff(x, y, 9, '#5a544c', 4); blast = { x, y, k: 0.6 };
        particles.push({ ring: true, x, y, rad: b.r * 0.6, grow: 9, life: 0.45, max: 0.45, c: '#fff3b0' });
        particles.push({ ring: true, x, y, rad: b.r * 0.3, grow: 6, life: 0.6, max: 0.6, c: '#ff8a1f' });
        shake = Math.max(shake, 16); flash = Math.max(flash, 0.18);
      }
      addScore(b.terror ? 1000 : 500, x, y - 30, '#d4ff8a');
      // The last one can still fall after the last flower has gone.
      if (alivePests <= 0 && (state === 'aim' || state === 'fly' || state === 'over')) {
        dragging = false;
        wonFromAim = state === 'aim'; state = 'winwait'; winT = time; if (!calm) slow = 1.1;
      }
    } else if (b.kind === 'block') {
      const m = MATS[b.mat];
      if (!silent) { sfx[b.mat](); burst(x, y, [m.fill, m.dark], b.mat === 'glass' ? 16 : 12, 4, b.mat === 'glass'); if (b.mat !== 'glass') puff(x, y, 5, b.mat === 'stone' ? '#a9a49c' : '#b08a5c', 2.5); }
      addScore(m.score, x, y - 20);
      if (b.mat === 'barrel' && !silent) explode(x, y);
    }
  }

  // Everything near a barrel is hurt and thrown away. Other barrels go off too.
  function explode(x, y) {
    sfx.boom();
    burst(x, y, ['#ffd23f', '#ff8a1f', '#ff4a1a', '#fff3b0', '#555'], 40, 13);
    puff(x, y, 18, '#4a4238', 7); blast = { x, y, k: 1 };
    particles.push({ ring: true, x, y, rad: 20, grow: 11, life: 0.4, max: 0.4, c: '#ffd23f' });
    shake = Math.max(shake, 22); flash = Math.max(flash, 0.22);
    for (const t of Composite.allBodies(engine.world)) {
      if (t.isStatic || t.dead) continue;
      const dx = t.position.x - x, dy = t.position.y - y, d = Math.hypot(dx, dy) || 1;
      if (d > BLAST) continue;
      const k = 1 - d / BLAST;
      Sleeping.set(t, false);
      Body.setVelocity(t, { x: t.velocity.x + (dx / d) * 14 * k, y: t.velocity.y + (dy / d) * 14 * k - 4 * k });
      if (t.kind === 'flower') continue;
      t.hp -= 30 + 170 * k; t.hitT = time;
      if (t.hp <= 0) destroy(t);
    }
  }

  function burst(x, y, colors, n, sp, shard) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = Math.random() * sp + 1;
      particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, life: 0.6 + Math.random() * 0.6, max: 1.2,
        c: colors[i % colors.length], spark: /^#ff[d8f4]/.test(colors[i % colors.length]) && sp > 6, s: 3 + Math.random() * 6, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, shard });
    }
  }

  function puff(x, y, n, c, sp) { // dust and smoke
    if (particles.length > 500) return;
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = Math.random() * sp, l = 0.7 + Math.random() * 0.9; particles.push({ smoke: true, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.5 - 0.6, life: l, max: l, c, s: 26 + Math.random() * 40, rot: Math.random() * 6, vr: 0.01 }); }
  }

  function wakeAll() { for (const b of Composite.allBodies(engine.world)) if (!b.isStatic) Sleeping.set(b, false); }

  // ---------- Launch & abilities ----------
  function launch() {
    const d = { x: pull.x - SLING.x, y: pull.y - SLING.y };
    const len = Math.hypot(d.x, d.y);
    dragging = false;
    if (len < 22) return; // too short: cancel
    shots++;
    const f = FLOWERS[current];
    const body = Bodies.circle(pull.x, pull.y, f.r, { density: 0.004, friction: 0.5, restitution: 0.35, frictionAir: 0.002 });
    Object.assign(body, { kind: 'flower', ft: current, r: f.r });
    Composite.add(engine.world, body);
    const k = (len / MAXPULL) * MAXV;
    Body.setVelocity(body, { x: (-d.x / len) * k, y: (-d.y / len) * k });
    projectiles = [body]; abilityUsed = current === 'rose';
    state = 'fly'; launchT = time; quietSince = 0;
    ui.hint.classList.add('hidden');
    sfx.launch();
  }

  function useAbility() {
    const p = projectiles[0];
    if (!p || abilityUsed || p.dead) return;
    if (time - launchT > 6) return;
    abilityUsed = true;
    const v = p.velocity, sp = Math.hypot(v.x, v.y) || 1;
    if (p.ft === 'sun') {
      const ns = Math.max(sp * 1.9, 16);
      Body.setVelocity(p, { x: (v.x / sp) * ns, y: (v.y / sp) * ns });
      burst(p.position.x, p.position.y, ['#ffe066', '#ffc61a', '#fff'], 16, 5);
      sfx.power(); flash = 0.25;
    } else if (p.ft === 'daisy') {
      Body.scale(p, 0.7, 0.7); p.r *= 0.7;
      for (const ang of [-0.24, 0.24]) {
        const c = Math.cos(ang), s = Math.sin(ang);
        const nb = Bodies.circle(p.position.x, p.position.y, p.r, { density: 0.004, friction: 0.5, restitution: 0.35, frictionAir: 0.002 });
        Object.assign(nb, { kind: 'flower', ft: 'daisy', r: p.r });
        Composite.add(engine.world, nb);
        Body.setVelocity(nb, { x: v.x * c - v.y * s, y: v.x * s + v.y * c });
        projectiles.push(nb);
      }
      burst(p.position.x, p.position.y, ['#fff', '#ffcc22'], 14, 4);
      sfx.power();
    }
  }

  function endTurn() {
    sendFlowersHome();
    if (state !== 'fly') return;
    if (alivePests > 0) {
      sfx.laugh();
      for (const b of Composite.allBodies(engine.world)) if (b.kind === 'pest' && !b.dead)
        texts.push({ x: b.position.x, y: b.position.y - b.r - 20, text: 'Hehe :)', life: 1.4, max: 1.4, size: 24, color: '#d4ff8a' });
    }
    if (queue.length) { current = queue.shift(); state = 'aim'; announce(current); }
    else { current = null; state = 'over'; endAt = time + 0.6; }
  }

  function finish(won) {
    if (state === 'result') return;
    let stars = 0;
    if (won) {
      const remaining = queue.length + (wonFromAim && current ? 1 : 0);
      if (remaining) addScore(remaining * 1000, SLING.x, SLING.y - 60, '#ffe26a');
      const used = totalFlowers - remaining;
      stars = used <= Math.max(1, totalFlowers - 2) ? 3 : used <= totalFlowers - 1 ? 2 : 1;
      save.stars[levelIdx] = Math.max(save.stars[levelIdx] || 0, stars);
      save.best[levelIdx] = Math.max(save.best[levelIdx] || 0, score);
      save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length, levelIdx + 2));
      persist(); sfx.win();
    } else sfx.lose();
    state = 'result';
    $('rTitle').textContent = won ? (levelIdx === LEVELS.length - 1 ? 'Bağ xilas oldu!' : 'Qələbə!') : 'Ziyanvericilər qaldı…';
    $('rStars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? '' : 'off'}">★</span>`).join('');
    $('rScore').textContent = 'Xal: ' + score.toLocaleString('en-US') + (won ? '   Rekord: ' + (save.best[levelIdx] || 0).toLocaleString('en-US') : '');
    $('rNext').disabled = !(won && levelIdx < LEVELS.length - 1);
    show('result');
  }

  // ---------- Simulation step ----------
  function step() {
    Engine.update(engine, STEP);
    time += STEP / 1000;
    if (toRemove.size) { for (const b of toRemove) Composite.remove(engine.world, b); toRemove.clear(); wakeAll(); }

    for (const b of Composite.allBodies(engine.world)) {
      if (b.isStatic) continue;
      const { x, y } = b.position;
      if (y > H + 400 || x < -800 || x > W + 800) {
        if (b.kind === 'flower') { Composite.remove(engine.world, b); b.dead = true; }
        else destroy(b, true);
      }
    }
    projectiles = projectiles.filter((p) => !p.dead);

    for (const p of particles) {
      p.life -= STEP / 1000;
      if (p.ring) { p.rad += p.grow; continue; }
      if (p.smoke) { p.vx *= 0.95; p.vy = p.vy * 0.95 - 0.02; p.x += p.vx; p.y += p.vy; p.rot += p.vr; continue; }
      p.x += p.vx; p.y += p.vy; p.vy += 0.25; p.rot += p.vr;
    }
    for (const l of leavers) {
      l.t += STEP / 1000;
      // hop-hop-hop upward, wobbling and spinning with joy
      l.y -= 3 + l.t * 9; l.x += l.vx + Math.sin(l.t * 10) * 2.5; l.angle = Math.sin(l.t * 12) * 0.5;
      if (Math.random() < 0.25) particles.push({ x: l.x, y: l.y + l.r, vx: (Math.random() - 0.5) * 2, vy: 1, life: 0.5, max: 0.5, c: Math.random() < 0.5 ? '#ffd23f' : '#ff7b8a', s: 4, rot: 0, vr: 0.2 });
    }
    leavers = leavers.filter((l) => l.t < 1.6);
    particles = particles.filter((p) => p.life > 0);
    for (const t of texts) { t.y -= 0.8; t.life -= STEP / 1000; }
    texts = texts.filter((t) => t.life > 0);
    shake *= 0.88; flash = Math.max(0, flash - STEP / 1000);

    if (state === 'fly') {
      const p0 = projectiles[0]; // a few petals stay in the air behind the flower
      if (p0 && !p0.dead && p0.speed > 6 && Math.random() < 0.35) particles.push({ x: p0.position.x, y: p0.position.y, vx: p0.velocity.x * 0.15, vy: p0.velocity.y * 0.15, life: 0.9, max: 0.9, c: FLOWERS[p0.ft].petal, s: 5, rot: Math.random() * 6, vr: 0.15 });
      const t = time - launchT;
      const moving = Composite.allBodies(engine.world).some((b) =>
        !b.isStatic && !b.isSleeping && b.speed > 0.3 && !(b.kind === 'flower' && t > 5));
      if (!moving) { if (!quietSince) quietSince = time; } else quietSince = 0;
      if ((t > 1.2 && quietSince && time - quietSince > 0.7) || t > 14) endTurn();
    } else if (state === 'winwait' && time - winT > 1.6) {
      endTurnForWin();
    } else if ((state === 'over' || state === 'winleave') && time >= endAt) finish(state === 'winleave');
  }
  // Flowers don't vanish: they cheer and hop up off the screen (takes ~2x as long as a man's explosion).
  function sendFlowersHome() {
    let any = false;
    for (const p of projectiles) {
      if (p.dead) continue;
      leavers.push({ x: p.position.x, y: p.position.y, r: p.r, angle: p.angle, ft: p.ft, t: 0, vx: (Math.random() - 0.5) * 2 });
      texts.push({ x: p.position.x, y: p.position.y - 40, text: 'Yaşasın!', life: 1.4, max: 1.4, size: 26, color: '#ffd0d6' });
      Composite.remove(engine.world, p); p.dead = true; any = true;
    }
    projectiles = [];
    if (any) sfx.giggle();
  }
  function endTurnForWin() {
    sendFlowersHome();
    state = 'winleave'; endAt = time + 1.5;
  }

  // ---------- Input ----------
  canvas.addEventListener('pointerdown', (e) => {
    audio();
    if (dragging) return; // one finger aims
    if (intro > 0) { intro = 0; camSnap(); } // a touch skips the opening shot
    const p = toWorld(e);
    if (state === 'aim' && Math.hypot(p.x - SLING.x, p.y - SLING.y) < 110) {
      dragging = true; dragId = e.pointerId; pull = { x: SLING.x, y: SLING.y }; movePull(p); sfx.stretch();
      canvas.setPointerCapture(e.pointerId);
    } else if (state === 'fly') useAbility();
  });
  canvas.addEventListener('pointermove', (e) => { if (dragging && e.pointerId === dragId) movePull(toWorld(e)); });
  const release = (e) => { if (e.pointerId !== dragId) return; if (dragging && state === 'aim') launch(); dragging = false; };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', (e) => { if (e.pointerId === dragId) dragging = false; });

  function movePull(p) {
    let dx = p.x - SLING.x, dy = p.y - SLING.y;
    const len = Math.hypot(dx, dy);
    if (len > MAXPULL) { dx = (dx / len) * MAXPULL; dy = (dy / len) * MAXPULL; }
    pull = { x: SLING.x + dx, y: Math.min(SLING.y + dy, G - 22) };
  }

  // ---------- Drawing ----------
  function drawBackground() {
    const x0 = -offX / scale - 2, x1 = (cw - offX) / scale + 2, y0 = -offY / scale - 2;
    const sky = ctx.createLinearGradient(0, y0, 0, G);
    sky.addColorStop(0, '#5fc0f5'); sky.addColorStop(0.7, '#bfe9ff'); sky.addColorStop(1, '#e9f8ff');
    ctx.fillStyle = sky; ctx.fillRect(x0, y0, x1 - x0, G - y0);
    // sun
    ctx.fillStyle = 'rgba(255,240,170,0.5)'; ctx.beginPath(); ctx.arc(1380, 140, 90, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(1380, 140, 60, 0, 7); ctx.fill();
    // clouds
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (const c of clouds) {
      c.x += 0.15 * c.s; if (c.x > x1 + 150) c.x = x0 - 200;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 34 * c.s, 0, 7); ctx.arc(c.x + 40 * c.s, c.y - 16 * c.s, 42 * c.s, 0, 7);
      ctx.arc(c.x + 86 * c.s, c.y, 32 * c.s, 0, 7); ctx.rect(c.x, c.y, 86 * c.s, 30 * c.s); ctx.fill();
    }
    // hills
    hill(x0, x1, G - 140, 220, 0.004, '#a9dc84', 0);
    hill(x0, x1, G - 70, 120, 0.007, '#86c95f', 2);
    // ground
    ctx.fillStyle = '#8b5a2b'; ctx.fillRect(x0, G, x1 - x0, H * 2);
    ctx.fillStyle = '#6fbe45'; ctx.fillRect(x0, G - 4, x1 - x0, 22);
    ctx.fillStyle = '#5aa834';
    for (let x = Math.floor(x0 / 24) * 24; x < x1; x += 24) { ctx.beginPath(); ctx.moveTo(x, G + 18); ctx.lineTo(x + 12, G + 28); ctx.lineTo(x + 24, G + 18); ctx.fill(); }
  }
  function hill(x0, x1, base, amp, freq, color, ph) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(x0, G);
    for (let x = x0; x <= x1 + 20; x += 20) ctx.lineTo(x, base - Math.max(0, Math.sin(x * freq + ph)) * amp * 0.5 - Math.sin(x * freq * 2.3 + ph) * 18);
    ctx.lineTo(x1 + 20, G); ctx.fill();
  }

  function drawSlingBack() {
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#6b3f1c'; ctx.lineWidth = 16;
    ctx.beginPath(); ctx.moveTo(SLING.x + 6, G); ctx.lineTo(SLING.x + 6, SLING.y + 40); ctx.lineTo(SLING.x + 26, SLING.y - 8); ctx.stroke();
  }
  function drawSlingFront() {
    ctx.strokeStyle = '#8a5428'; ctx.lineWidth = 16; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(SLING.x + 6, SLING.y + 40); ctx.lineTo(SLING.x - 14, SLING.y - 8); ctx.stroke();
  }
  function drawBand(px, py, back) {
    ctx.strokeStyle = back ? '#4a2511' : '#5c2e14'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(back ? SLING.x + 26 : SLING.x - 14, SLING.y - 4); ctx.lineTo(px, py); ctx.stroke();
  }

  function drawFlower(x, y, r, angle, type, lookX, lookY, happy) {
    const f = FLOWERS[type];
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
    ctx.strokeStyle = f.dark; ctx.lineWidth = Math.max(1, r * 0.06); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    let fr = r * 0.55, faceY = 0, ink = '#111';
    if (type === 'rose') {
      // Qızılgül: two rings of round petals + a spiral bud in the middle
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2;
        ctx.fillStyle = f.inner; ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, r * 0.52, 0, 7); ctx.fill(); ctx.stroke(); }
      for (let i = 0; i < 5; i++) { const a = ((i + 0.5) / 5) * Math.PI * 2;
        ctx.fillStyle = f.petal; ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3, r * 0.42, 0, 7); ctx.fill(); ctx.stroke(); }
      ctx.fillStyle = f.petal; ctx.beginPath(); ctx.arc(0, 0, r * 0.52, 0, 7); ctx.fill();
      ctx.globalAlpha = 0.45; ctx.beginPath();
      for (let t = 0; t < 4 * Math.PI; t += 0.25) { const rr = r * 0.04 + t * r * 0.038, px = Math.cos(t) * rr, py = Math.sin(t) * rr; t === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py); }
      ctx.stroke(); ctx.globalAlpha = 1;
    } else if (type === 'sun') {
      // Lalə (tulip): leaf, two back petals, one big front cup petal
      ctx.fillStyle = '#3f9b2a'; ctx.beginPath(); ctx.ellipse(r * 0.55, r * 0.78, r * 0.38, r * 0.13, -0.6, 0, 7); ctx.fill();
      ctx.fillStyle = f.inner;
      for (const s of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(s * r * 0.1, r * 0.8);
        ctx.quadraticCurveTo(s * r * 1.1, r * 0.5, s * r * 0.78, -r * 0.98);
        ctx.quadraticCurveTo(s * r * 0.35, -r * 0.4, 0, -r * 0.62); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = f.petal; ctx.beginPath();
      ctx.moveTo(-r * 0.72, -r * 0.55); ctx.quadraticCurveTo(-r * 0.25, -r * 0.4, 0, -r * 1.02);
      ctx.quadraticCurveTo(r * 0.25, -r * 0.4, r * 0.72, -r * 0.55);
      ctx.quadraticCurveTo(r * 0.88, r * 0.88, 0, r * 0.88); ctx.quadraticCurveTo(-r * 0.88, r * 0.88, -r * 0.72, -r * 0.55);
      ctx.fill(); ctx.stroke();
      fr = r * 0.5; faceY = r * 0.18;
    } else {
      // Xaşxaş (poppy): four wide crinkled petals, black centre with stamens
      for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        ctx.fillStyle = i % 2 ? f.inner : f.petal; ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42, r * 0.6, 0, 7); ctx.fill(); ctx.stroke(); }
      ctx.strokeStyle = 'rgba(90,0,0,0.35)';
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5); ctx.lineTo(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9); ctx.stroke(); }
      ctx.fillStyle = '#1b1b1b'; ctx.beginPath(); ctx.arc(0, 0, r * 0.5, 0, 7); ctx.fill();
      ctx.fillStyle = '#444';
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.56, Math.sin(a) * r * 0.56, r * 0.06, 0, 7); ctx.fill(); }
      fr = r * 0.5; ink = '#fff';
    }
    ctx.translate(0, faceY);
    if (happy) {
      // laughing face: ^ ^ eyes and a wide open smile
      ctx.strokeStyle = ink; ctx.lineWidth = fr * 0.14;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * fr * 0.38, -fr * 0.02, fr * 0.22, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(-fr * 0.45, fr * 0.28); ctx.lineTo(fr * 0.45, fr * 0.28); ctx.quadraticCurveTo(0, fr * 1.1, -fr * 0.45, fr * 0.28);
      ctx.fillStyle = '#5a1414'; ctx.fill(); ctx.lineWidth = fr * 0.06; ctx.stroke();
      ctx.fillStyle = '#ff8a95'; ctx.beginPath(); ctx.ellipse(0, fr * 0.6, fr * 0.18, fr * 0.1, 0, 0, 7); ctx.fill();
      ctx.restore(); return;
    }
    // angry face
    const la = Math.atan2(lookY - y, lookX - x) - angle, lx = Math.cos(la) * fr * 0.09, ly = Math.sin(la) * fr * 0.09;
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s * fr * 0.38, -fr * 0.08, fr * 0.27, 0, 7); ctx.fill();
      ctx.strokeStyle = '#111'; ctx.lineWidth = fr * 0.06; ctx.stroke();
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(s * fr * 0.38 + lx, -fr * 0.06 + ly, fr * 0.13, 0, 7); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = fr * 0.16;
      ctx.beginPath(); ctx.moveTo(s * fr * 0.7, -fr * 0.52); ctx.lineTo(s * fr * 0.12, -fr * 0.28); ctx.stroke();
    }
    ctx.strokeStyle = ink; ctx.lineWidth = fr * 0.12;
    ctx.beginPath(); ctx.arc(0, fr * 0.62, fr * 0.28, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
    ctx.restore();
  }

  // The masked terrorist for the simple graphics.
  function drawTerror(b, lookX, lookY) {
    const { x, y } = b.position, r = b.r, la = Math.atan2(lookY - y, lookX - x);
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.max(-0.5, Math.min(0.5, b.angle * 0.25)));
    ctx.fillStyle = b.hitT && time - b.hitT < 0.2 ? '#6a2a2a' : '#20232a'; ctx.strokeStyle = '#0b0c0f'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#6b7048'; ctx.beginPath(); ctx.arc(0, 0, r, Math.PI * 0.12, Math.PI * 0.88); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#4a4f30'; for (const s of [-1, 0, 1]) ctx.fillRect(s * r * 0.45 - r * 0.15, r * 0.48, r * 0.3, r * 0.28);
    ctx.fillStyle = '#d3a07c'; ctx.beginPath(); ctx.ellipse(0, -r * 0.12, r * 0.68, r * 0.2, 0, 0, 7); ctx.fill();
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s * r * 0.3, -r * 0.12, r * 0.14, 0, 7); ctx.fill();
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(s * r * 0.3 + Math.cos(la) * r * 0.05, -r * 0.12 + Math.sin(la) * r * 0.05, r * 0.07, 0, 7); ctx.fill();
      ctx.strokeStyle = '#111'; ctx.lineWidth = r * 0.09; ctx.beginPath(); ctx.moveTo(s * r * 0.5, -r * 0.36); ctx.lineTo(s * r * 0.12, -r * 0.24); ctx.stroke();
    }
    if (b.armor) { ctx.fillStyle = '#7d8258'; ctx.strokeStyle = '#3c4026'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, -r * 0.1, r * 1.06, Math.PI * 1.1, Math.PI * 1.9); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    ctx.restore();
  }

  function drawPest(b, lookX, lookY) {
    if (b.terror) { drawTerror(b, lookX, lookY); return; }
    const { x, y } = b.position, r = b.r;
    // Human-like green worm-man that laughs at you; gets scared when a flower flies close.
    const hurt = b.hitT && time - b.hitT < 0.2;
    const near = projectiles.some((p) => Math.hypot(p.position.x - x, p.position.y - y) < r * 6);
    const ph = time * 3 + b.blink * 7, bounce = near ? 0 : Math.abs(Math.sin(ph)) * r * 0.02;
    ctx.save(); ctx.translate(x, y - bounce);
    ctx.rotate(Math.max(-0.5, Math.min(0.5, b.angle * 0.25)) + (near ? 0 : Math.sin(ph * 0.5) * 0.05));
    const skin = hurt ? ['#ffb3a8', '#d9534a'] : ['#c4f58a', '#4fa21f'], line = '#2b6410';
    // ears
    ctx.fillStyle = skin[1]; ctx.strokeStyle = line; ctx.lineWidth = 2;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * r * 0.95, -r * 0.05, r * 0.2, r * 0.26, 0, 0, 7); ctx.fill(); ctx.stroke(); }
    // head / body
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.45, r * 0.15, 0, 0, r);
    g.addColorStop(0, skin[0]); g.addColorStop(1, skin[1]);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.lineWidth = 2.5; ctx.stroke();
    const hair = '#4a2c14', hairHi = '#6e4422';
    // hair: messy brown cap
    ctx.fillStyle = hair; ctx.beginPath();
    ctx.arc(0, 0, r * 1.03, Math.PI * 1.15, Math.PI * 1.85);
    for (let i = 0; i <= 8; i++) { const a = Math.PI * 1.85 - (i / 8) * Math.PI * 0.7, k = i % 2 ? 0.74 : 0.86; ctx.lineTo(Math.cos(a) * r * k, Math.sin(a) * r * k); }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = hairHi; ctx.lineWidth = 2; ctx.lineCap = 'round';
    for (const s of [-1, 0, 1]) { ctx.beginPath(); ctx.moveTo(s * r * 0.3, -r * 0.92); ctx.quadraticCurveTo(s * r * 0.45 + r * 0.1, -r * 1.25, s * r * 0.2 + r * 0.25, -r * 1.18); ctx.stroke(); }
    // bushy eyebrows
    ctx.strokeStyle = hair; ctx.lineWidth = r * 0.1;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * r * 0.36, -r * (near ? 0.5 : 0.38), r * 0.2, Math.PI * 1.2, Math.PI * 1.8); ctx.stroke(); }
    ctx.strokeStyle = line;
    // eyes
    if (hurt) {
      ctx.lineWidth = r * 0.07;
      for (const s of [-1, 1]) { const ex = s * r * 0.36, ey = -r * 0.18, k = r * 0.11;
        ctx.beginPath(); ctx.moveTo(ex - k, ey - k); ctx.lineTo(ex + k, ey + k); ctx.moveTo(ex + k, ey - k); ctx.lineTo(ex - k, ey + k); ctx.stroke(); }
    } else if (near) {
      const la = Math.atan2(lookY - y, lookX - x), lx = Math.cos(la) * r * 0.07, ly = Math.sin(la) * r * 0.07;
      for (const s of [-1, 1]) {
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s * r * 0.36, -r * 0.2, r * 0.2, 0, 7); ctx.fill(); ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(s * r * 0.36 + lx, -r * 0.2 + ly, r * 0.08, 0, 7); ctx.fill();
      }
    } else {
      // friendly smiling eyes: soft crescents with a little shine
      ctx.lineWidth = r * 0.06;
      for (const s of [-1, 1]) {
        ctx.beginPath(); ctx.arc(s * r * 0.36, -r * 0.08, r * 0.14, Math.PI * 1.2, Math.PI * 1.8); ctx.stroke();
      }
    }
    // cheeks
    ctx.fillStyle = 'rgba(255,110,130,0.45)';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * r * 0.6, -r * 0.02, r * 0.14, r * 0.07, 0, 0, 7); ctx.fill(); }
    // beard: covers the lower face from ear to ear, with a pointed chin
    ctx.fillStyle = hair; ctx.beginPath();
    // full beard: one piece from sideburn to sideburn, its top edge runs right under the nose so the moustache grows out of it
    const sb = Math.PI * 0.05, sx = Math.cos(sb) * r * 1.04, sy = Math.sin(sb) * r * 1.04;
    ctx.arc(0, 0, r * 1.04, sb, Math.PI * 0.42);
    ctx.lineTo(0, r * 1.32);
    ctx.arc(0, 0, r * 1.04, Math.PI * 0.58, Math.PI - sb);
    ctx.quadraticCurveTo(-r * 0.7, r * 0.1, -r * 0.35, r * 0.15);
    ctx.quadraticCurveTo(0, r * 0.07, r * 0.35, r * 0.15);
    ctx.quadraticCurveTo(r * 0.7, r * 0.1, sx, sy);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = hairHi; ctx.lineWidth = 1.5;
    for (let i = -3; i <= 3; i++) { if (!i) continue; ctx.beginPath(); ctx.moveTo(i * r * 0.2, r * 0.8); ctx.lineTo(i * r * 0.17, r * 1.0 - Math.abs(i) * r * 0.04); ctx.stroke(); }
    // mouth
    ctx.save(); ctx.beginPath();
    if (near || hurt) ctx.ellipse(0, r * 0.45, r * 0.16, r * 0.2, 0, 0, 7);
    else {
      // warm, gentle smile (crescent) — happy, not cackling
      ctx.moveTo(-r * 0.34, r * 0.3);
      ctx.quadraticCurveTo(0, r * 0.66, r * 0.34, r * 0.3);
      ctx.quadraticCurveTo(0, r * 0.4, -r * 0.34, r * 0.3);
    }
    ctx.fillStyle = '#6a1e1e'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#2a1608'; ctx.stroke();
    if (!near && !hurt) {
      ctx.clip();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-r * 0.34, r * 0.3); ctx.quadraticCurveTo(0, r * 0.4, r * 0.34, r * 0.3);
      ctx.lineTo(r * 0.34, r * 0.38); ctx.quadraticCurveTo(0, r * 0.5, -r * 0.34, r * 0.38); ctx.fill();
    }
    ctx.restore();
    // big curly moustache (wiggles while laughing)
    const wig = near || hurt ? 0 : Math.sin(ph) * 0.02;
    ctx.fillStyle = hair; // same hair as the beard, so they read as one
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, r * 0.14);
      ctx.quadraticCurveTo(s * r * 0.3, r * (0.02 - wig), s * r * 0.62, r * (0.2 - wig));
      ctx.quadraticCurveTo(s * r * 0.78, r * (0.12 - wig), s * r * 0.72, r * (0.0 - wig));
      ctx.quadraticCurveTo(s * r * 0.86, r * (0.18 - wig), s * r * 0.6, r * (0.3 - wig));
      ctx.quadraticCurveTo(s * r * 0.3, r * 0.3, 0, r * 0.24);
      ctx.fill();
    }
    // nose (on top of moustache)
    ctx.fillStyle = skin[1]; ctx.strokeStyle = line; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(0, r * 0.04, r * 0.13, r * 0.11, 0, 0, 7); ctx.fill(); ctx.stroke();
    // little hands holding the belly
    ctx.fillStyle = skin[0]; ctx.strokeStyle = line; ctx.lineWidth = 2;
    for (const s of [-1, 1]) {
      const hy = near ? -r * 0.55 : r * 0.62 + Math.sin(ph) * r * 0.04;
      ctx.beginPath(); ctx.arc(s * r * (near ? 1.05 : 0.82), hy, r * 0.15, 0, 7); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  function drawBlock(b) {
    const m = MATS[b.mat];
    ctx.save(); ctx.translate(b.position.x, b.position.y); ctx.rotate(b.angle);
    const w = b.w, h = b.h;
    ctx.fillStyle = m.fill; ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeStyle = m.dark; ctx.lineWidth = 2.5; ctx.strokeRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
    if (b.mat === 'wood') {
      ctx.strokeStyle = 'rgba(110,65,20,0.45)'; ctx.lineWidth = 1.5; ctx.beginPath();
      if (w > h) for (let i = 1; i < 3; i++) { ctx.moveTo(-w / 2 + 4, -h / 2 + (h * i) / 3); ctx.lineTo(w / 2 - 4, -h / 2 + (h * i) / 3); }
      else for (let i = 1; i < 3; i++) { ctx.moveTo(-w / 2 + (w * i) / 3, -h / 2 + 4); ctx.lineTo(-w / 2 + (w * i) / 3, h / 2 - 4); }
      ctx.stroke();
    } else if (b.mat === 'stone') {
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, Math.min(5, h / 4));
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.beginPath(); ctx.arc(((b.seed % 7) / 7 - 0.5) * w * 0.6, ((b.seed % 5) / 5 - 0.5) * h * 0.6, 3, 0, 7); ctx.fill();
    } else if (b.mat === 'glass') {
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(-w / 2 + 4, -h / 2 + 8); ctx.lineTo(-w / 2 + 4 + Math.min(w, h) * 0.4, -h / 2 + 4); ctx.stroke();
    } else if (b.mat === 'barrel') {
      // two hoops and a warning flame
      ctx.fillStyle = m.dark; ctx.fillRect(-w / 2, -h / 2 + 8, w, 6); ctx.fillRect(-w / 2, h / 2 - 14, w, 6);
      ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.moveTo(0, -14);
      ctx.quadraticCurveTo(15, 2, 8, 11); ctx.quadraticCurveTo(0, 18, -8, 11); ctx.quadraticCurveTo(-13, 3, -4, -3); ctx.closePath(); ctx.fill();
    } else if (b.mat === 'static') {
      ctx.fillStyle = '#6fbe45'; ctx.fillRect(-w / 2, -h / 2, w, 14);
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      for (let i = 0; 30 + i * 55 < w - 15; i++) { const dy = 50 + (i % 2) * 60; if (dy > h - 12) continue; ctx.beginPath(); ctx.arc(-w / 2 + 30 + i * 55, -h / 2 + dy, 10, 0, 7); ctx.fill(); }
    }
    if (b.hp < b.maxHp * 0.6) {
      ctx.strokeStyle = 'rgba(30,20,10,0.6)'; ctx.lineWidth = 1.5; ctx.beginPath();
      const sx = ((b.seed % 10) / 10 - 0.5) * w * 0.5, sy = ((b.seed % 13) / 13 - 0.5) * h * 0.5;
      ctx.moveTo(sx, sy); ctx.lineTo(sx + w * 0.2, sy - h * 0.15); ctx.lineTo(sx + w * 0.1, sy - h * 0.3);
      ctx.moveTo(sx, sy); ctx.lineTo(sx - w * 0.25, sy + h * 0.2);
      if (b.hp < b.maxHp * 0.3) { ctx.moveTo(sx, sy); ctx.lineTo(sx + w * 0.15, sy + h * 0.3); }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawTrajectory() {
    const d = { x: pull.x - SLING.x, y: pull.y - SLING.y }, len = Math.hypot(d.x, d.y);
    if (len < 22) return;
    const k = (len / MAXPULL) * MAXV;
    let x = pull.x, y = pull.y, vx = (-d.x / len) * k, vy = (-d.y / len) * k;
    for (let i = 0; i < 60; i++) {
      vy += GRAV; vx *= 0.998; vy *= 0.998; x += vx; y += vy;
      if (y > G) break;
      if (i % 3 === 0) {
        ctx.fillStyle = `rgba(255,255,255,${0.9 - i / 75})`;
        ctx.beginPath(); ctx.arc(x, y, 5 - i / 18, 0, 7); ctx.fill();
      }
    }
  }

  // ---------- Camera work ----------
  function direct(dt) {
    const home = camHome(); let goal = home, speed = 4; clock += dt;
    intro = Math.max(0, intro - dt); slow = Math.max(0, slow - dt); if (blast) { blast.k -= dt * 2.6; if (blast.k <= 0) blast = null; }
    const px = cam.x, py = cam.y;
    const at = (x, y, z) => { const halfH = ch / 2 / (scale * z); return { x, y: Math.min(y, H - halfH), z }; }; // never look below the ground
    if (engine && intro > 0) { // from the enemies back to the slingshot
      const t = 1 - intro / INTRO, e = t < 0.3 ? 0 : ((t - 0.3) / 0.7) ** 2 * (3 - 2 * ((t - 0.3) / 0.7)), a = at(1230 - t * 60, 470, 1.6 - t * 0.12);
      Object.assign(cam, { x: a.x + (home.x - a.x) * e, y: a.y + (home.y - a.y) * e, z: a.z + (1 - a.z) * e });
    } else {
      if (engine && !calm) {
        const p = projectiles.find((q) => !q.dead);
        if ((state === 'winwait' || state === 'winleave') && lastKill) { goal = at(home.x + (lastKill.x - home.x) * 0.75, lastKill.y, 1.42); speed = 3.2; }
        else if (state === 'fly' && p) { const x = Math.max(200, Math.min(W - 100, p.position.x)); goal = at(home.x + (x - home.x) * 0.3, home.y + (Math.max(100, p.position.y) - home.y) * 0.2, 1.13); speed = 2.6; }
      }
      const k = 1 - Math.exp(-dt * speed); for (const c of ['x', 'y', 'z']) cam[c] += (goal[c] - cam[c]) * k;
      if (goal === home && Math.abs(cam.z - 1) < 0.002 && Math.abs(cam.x - home.x) < 0.5) Object.assign(cam, home);
    }
    if (dt > 0) { cam.vx = (cam.x - px) * scale * cam.z; cam.vy = (cam.y - py) * scale * cam.z; }
  }

  // ---------- 3D picture ----------
  const GFX = ['auto', 'high', 'mid', 'low'];
  let film = null, filmFailed = false, frames = 0, spent = 0, autoLevel = 'high';
  let glCanvas = document.getElementById('gl'), lost = 0;
  function filmOf() {
    const q = save.gfx === 'auto' ? autoLevel : save.gfx;
    if (q === 'low' || filmFailed) return null;
    if (!film) {
      try { film = window.AFScene ? window.AFScene.create(glCanvas) : null; } catch (e) { film = null; }
      if (!film) { filmFailed = true; return null; }
      glCanvas.addEventListener('webglcontextlost', () => { // phones do this to save memory: start again on a new canvas
        const fresh = document.createElement('canvas'); fresh.id = 'gl'; glCanvas.replaceWith(fresh); glCanvas = fresh; film = null;
        if (++lost > 1) autoLevel = 'mid'; if (lost > 3) filmFailed = true;
      }, { once: true });
    }
    film.setQuality(q); return film;
  }
  function watchSpeed(ms) { // on "auto" a slow phone gets a simpler picture
    if (save.gfx !== 'auto' || filmFailed || autoLevel === 'low' || ms > 400) return;
    frames++; if (frames < 25) return; // the first pictures are slow everywhere
    spent += ms; if (frames < 85) return;
    if (spent / 60 > (autoLevel === 'high' ? 24 : 38)) autoLevel = autoLevel === 'high' ? 'mid' : 'low';
    frames = 0; spent = 0;
  }
  const idle = { rose: { id: 'menu' }, wait: [] };
  const menuCast = [{ x: 1130, terror: false }, { x: 1255, terror: true }, { x: 1385, terror: false }].map((c, i) => ({ kind: 'pest', position: { x: c.x, y: G - 45 }, angle: 0, r: 44, blink: i * 0.37, terror: c.terror, armor: c.terror }));
  function drawFilm(f, focus) {
    const flowers = [], hold = engine ? (state === 'aim' && current ? (dragging ? pull : SLING) : null) : SLING;
    if (hold) flowers.push({ key: idle.rose, x: hold.x, y: hold.y, r: 20, angle: 0, type: engine ? current : 'rose', lookX: 1200, lookY: 600 });
    if (engine) {
      queue.forEach((t, i) => { const left = queue.length - i; flowers.push({ key: idle.wait[left] || (idle.wait[left] = { left }), x: SLING.x - 60 - i * 46, y: G - 17 - Math.abs(Math.sin(clock * 3 + i)) * 4, r: 16, angle: 0, type: t, lookX: SLING.x + 300, lookY: G - 100, z: 0.3 }); });
      for (const p of projectiles) if (!p.dead) flowers.push({ key: p, x: p.position.x, y: p.position.y, r: p.r, angle: p.angle, type: p.ft, lookX: p.position.x + p.velocity.x * 10, lookY: p.position.y + p.velocity.y * 10, vx: p.velocity.x, vy: p.velocity.y, happy: p.happy, flying: true });
      for (const l of leavers) flowers.push({ key: l, x: l.x, y: l.y, r: l.r, angle: l.angle, type: l.ft, lookX: l.x, lookY: l.y - 10, happy: true, size: Math.min(1, (1.6 - l.t) / 0.4) });
    }
    const j = shake > 0.5 && !calm ? shake : 0;
    f.render({ cw, ch, dpr, clock, time, theme: engine ? themeOf(levelIdx) : 'morning', cam: { x: cam.x - (Math.random() - 0.5) * j, y: cam.y - (Math.random() - 0.5) * j, s: scale * cam.z }, pan: { x: cam.vx, y: cam.vy },
      bodies: engine ? Composite.allBodies(engine.world) : menuCast, flowers, focus, sling: { x: hold ? hold.x : SLING.x + 6, y: hold ? hold.y : SLING.y - 4, held: !!hold }, particles: engine ? particles : [], flash: flash * 0.35, blast });
  }
  // Black film bars and the level name.
  function drawBars() {
    const k = Math.min(1, intro > 0 ? Math.min(1, intro / 0.5) : slow > 0 ? Math.min(1, slow / 0.3) : 0); if (!engine || k <= 0) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); const b = ch * 0.09 * k; ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cw, b); ctx.fillRect(0, ch - b, cw, b);
    if (intro > 0) { ctx.globalAlpha = k; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 14; ctx.font = `800 ${Math.round(Math.min(ch * 0.085, cw * 0.05))}px system-ui, sans-serif`; ctx.fillText(TITLES[levelIdx] || 'Səviyyə ' + (levelIdx + 1), cw / 2, ch * 0.8); ctx.shadowBlur = 0; ctx.globalAlpha = 1; }
  }

  function render() {
    const f = filmOf(); glCanvas.style.display = f ? 'block' : 'none';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    const sx = shake > 0.5 ? (Math.random() - 0.5) * shake : 0, sy = shake > 0.5 ? (Math.random() - 0.5) * shake : 0;
    const S = scale * cam.z; ctx.setTransform(dpr * S, 0, 0, dpr * S, dpr * (cw / 2 - cam.x * S + sx), dpr * (ch / 2 - cam.y * S + sy));
    if (!f) drawBackground();

    const focus = projectiles[0] ? projectiles[0].position : (dragging ? pull : SLING);
    if (f) { try { drawFilm(f, focus); } catch (e) { console.error(e); filmFailed = true; } if (dragging) drawTrajectory(); if (engine) drawTexts(); drawBars(); return; }

    if (engine) {
      // queue of waiting flowers
      queue.forEach((t, i) => drawFlower(SLING.x - 60 - i * 46, G - 17, 16, 0, t, SLING.x + 300, G - 100));
      drawSlingBack();
      const pouch = state === 'aim' && current ? (dragging ? pull : SLING) : null;
      if (pouch) drawBand(pouch.x, pouch.y, true); else drawBand(SLING.x + 6, SLING.y - 4, true);

      for (const b of Composite.allBodies(engine.world)) if (b.kind === 'block' || b.kind === 'platform') drawBlock(b);
      for (const b of Composite.allBodies(engine.world)) if (b.kind === 'pest') drawPest(b, focus.x, focus.y);
      for (const p of projectiles) drawFlower(p.position.x, p.position.y, p.r, p.angle, p.ft, p.position.x + p.velocity.x * 10, p.position.y + p.velocity.y * 10, p.happy);
      for (const l of leavers) { ctx.globalAlpha = Math.min(1, (1.6 - l.t) / 0.4); drawFlower(l.x, l.y, l.r, l.angle, l.ft, l.x, l.y - 10, true); }
      ctx.globalAlpha = 1;

      if (dragging) drawTrajectory();
      if (pouch) {
        drawFlower(pouch.x, pouch.y, FLOWERS[current].r, 0, current, 1200, 600);
        drawBand(pouch.x, pouch.y, false);
      } else drawBand(SLING.x + 6, SLING.y - 4, false);
      drawSlingFront();

      for (const p of particles) {
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life / 0.4));
        if (p.smoke) { ctx.globalAlpha *= 0.3; ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.s * (1.2 - (p.life / p.max) * 0.7), 0, 7); ctx.fill(); continue; }
        if (p.ring) { ctx.strokeStyle = p.c; ctx.lineWidth = 10 * (p.life / p.max) + 1; ctx.beginPath(); ctx.arc(p.x, p.y, p.rad, 0, 7); ctx.stroke(); continue; }
        ctx.fillStyle = p.c; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        if (p.shard) { ctx.beginPath(); ctx.moveTo(0, -p.s); ctx.lineTo(p.s * 0.6, p.s); ctx.lineTo(-p.s * 0.6, p.s * 0.4); ctx.fill(); }
        else ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s);
        ctx.restore();
      }
      ctx.globalAlpha = 1; drawTexts();
      if (flash > 0) { ctx.fillStyle = `rgba(255,240,150,${flash})`; ctx.fillRect(-2000, -2000, 6000, 6000); }
      drawBars();
    } else {
      // menu backdrop: decorative flower + pest
      drawSlingBack(); drawFlower(SLING.x, SLING.y, 20, 0, 'rose', 1200, 600); drawSlingFront();
    }
  }

  function drawTexts() {
    ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    for (const t of texts) {
      ctx.globalAlpha = Math.min(1, t.life / 0.4);
      ctx.font = `900 ${t.size}px system-ui, sans-serif`;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 6; ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color; ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }

  // ---------- Loop ----------
  let last = performance.now(), acc = 0;
  function tick(now) {
    const dt = Math.min(100, now - last); watchSpeed(now - last); last = now;
    acc += dt * (slow > 0 ? 0.35 : 1); direct(dt / 1000); music();
    if (engine && state !== 'result') {
      let n = 0;
      while (acc >= STEP && n < 5) { step(); acc -= STEP; n++; }
      if (n === 5) acc = 0;
    } else acc = 0;
    render();
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // ---------- Menus ----------
  function buildGrid() {
    const g = $('grid'); g.innerHTML = '';
    LEVELS.forEach((_, i) => {
      const b = document.createElement('button');
      const locked = i >= save.unlocked, st = save.stars[i] || 0;
      b.disabled = locked;
      b.innerHTML = locked ? '&#128274;' : `${i + 1}<span class="st">${[0, 1, 2].map((k) => `<span class="${k < st ? '' : 'off'}">★</span>`).join('')}</span>`;
      b.onclick = () => { audio(); loadLevel(i); };
      g.appendChild(b);
    });
  }
  const openLevels = () => { engine = null; state = 'menu'; intro = slow = 0; flash = shake = 0; blast = null; camSnap(); ui.hint.classList.add('hidden'); buildGrid(); show('levels'); };
  $('bPlay').onclick = () => { audio(); openLevels(); };
  $('bBack').onclick = () => show('menu');
  $('bMenu').onclick = openLevels;
  $('bRestart').onclick = () => { ui.result.classList.add('hidden'); loadLevel(levelIdx); };
  $('rMenu').onclick = openLevels;
  $('rRetry').onclick = () => loadLevel(levelIdx);
  $('rNext').onclick = () => loadLevel(Math.min(LEVELS.length - 1, levelIdx + 1));
  const soundLabel = () => { $('bSound').textContent = 'Səs: ' + (save.sound ? 'Açıq' : 'Bağlı'); $('bMute').innerHTML = save.sound ? '&#128266;' : '&#128263;'; };
  $('bSound').onclick = $('bMute').onclick = () => { save.sound = !save.sound; persist(); soundLabel(); };
  soundLabel();
  const GFX_NAMES = { auto: 'Avtomatik', high: 'Yüksək', mid: 'Orta', low: 'Sadə' };
  const gfxLabel = () => { $('bGfx').textContent = 'Qrafika: ' + (GFX_NAMES[save.gfx] || GFX_NAMES.auto); };
  $('bGfx').onclick = () => { save.gfx = GFX[(GFX.indexOf(save.gfx) + 1) % GFX.length]; autoLevel = 'high'; frames = spent = 0; persist(); gfxLabel(); };
  gfxLabel();

  // The back button goes up one screen: false means that there is nothing above. MainActivity calls this on Android.
  const goBack = () => {
    if (engine) { openLevels(); return true; }
    if (!ui.levels.classList.contains('hidden')) { show('menu'); return true; }
    return false;
  };
  // In a browser one extra history entry catches the button.
  let guard = false;
  const keepBack = () => { if (!guard) { history.pushState({ game: true }, ''); guard = true; } };
  $('bPlay').addEventListener('click', keepBack);
  window.addEventListener('popstate', () => {
    guard = false;
    const inGame = !!engine;
    if (goBack() && inGame) keepBack();
  });

  // hook for tests and for MainActivity.java (back)
  window.__af = { get engine() { return engine; }, get state() { return state; }, loadLevel, back: goBack, get pests() { return alivePests; }, get score() { return score; }, get gfx() { return filmFailed ? 'failed' : save.gfx === 'auto' ? autoLevel : save.gfx; }, get armored() { return Composite.allBodies(engine.world).filter((b) => b.armor).length; },
    get proj() { return projectiles.map((p) => ({ x: p.position.x, y: p.position.y, vx: p.velocity.x, vy: p.velocity.y })); } };
})();
