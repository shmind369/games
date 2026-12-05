/* Backgrounds for the monster viewer: 16-bit style pixel-art scenes painted at load time (no image files).
 * MonsterBG.list         [{id, name, ring, floor, light}]   (ring = rim colour of the stage, floor = tile palette, light = lighting mood)
 * MonsterBG.draw(id, canvas)   paints a scene on `canvas` (any size; designed for 256 x 192)
 * MonsterBG.floorTexture(id)   THREE.CanvasTexture for the stage floor (top-down stone / sand / moss tiles)
 * Every scene is seeded, so it looks the same each time. */
(function () {
  'use strict';
  const W = 256, H = 192, HZ = 88;   // design size and horizon line
  function rng(seed) { let a = seed | 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  const LIST = [
    { id: 'field',    name: 'フィールド', ring: '#d8cfb8', floor: ['#8d8a96', '#a5a2b0', '#6f6c7a'], light: [0xffffff, 0x9fd070, 1.0] },
    { id: 'dungeon',  name: 'ダンジョン', ring: '#8d93b8', floor: ['#3a3f5c', '#4b5176', '#262a42'], light: [0xffd9a0, 0x30344f, 0.7] },
    { id: 'cave',     name: 'どうくつ',   ring: '#7a6aa8', floor: ['#4a3d5e', '#5d4f75', '#30263f'], light: [0xb8c8ff, 0x3a2f55, 0.75] },
    { id: 'forest',   name: 'もり',       ring: '#9ad070', floor: ['#3f6a34', '#58853f', '#2c4f26'], light: [0xe6ffd0, 0x2f5a2a, 0.9] },
    { id: 'desert',   name: 'さばく',     ring: '#f2d796', floor: ['#d9b878', '#e8cc90', '#bf9c5c'], light: [0xfff0c8, 0xd8a860, 1.0] },
    { id: 'snow',     name: 'ゆきはら',   ring: '#ffffff', floor: ['#dfeaf6', '#f4f9ff', '#bccfe4'], light: [0xf0f6ff, 0x9ab4d8, 1.0] },
    { id: 'volcano',  name: 'かざん',     ring: '#ff8a2a', floor: ['#4a2c2c', '#5f3636', '#2e1a1a'], light: [0xffb890, 0x6a2418, 0.85] },
    { id: 'seaside',  name: 'うみべ',     ring: '#f4e6b8', floor: ['#e6d2a0', '#f2e2b8', '#c8b080'], light: [0xffffff, 0x78b8e0, 1.0] },
    { id: 'ruins',    name: 'いせき',     ring: '#b0b4a0', floor: ['#6e7466', '#868d7c', '#525848'], light: [0xe8e0ff, 0x5a4a78, 0.8] },
    { id: 'plain',    name: 'せっけい',   ring: '#b6f25c', floor: ['#2f2a6a', '#3a3480', '#221e55'], light: [0xe9e4ff, 0x4a3f7a, 0.8] },
  ];

  function ctxOf(c) { const g = c.getContext('2d'); g.imageSmoothingEnabled = false; return g; }
  const px = (g, col, x, y, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const lerpC = (a, b, t) => { const p = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)); const A = p(a), B = p(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
  // banded vertical gradient (like old palettes: a handful of flat bands, with a dithered seam)
  function sky(g, y0, y1, cols) {
    const n = cols.length, h = (y1 - y0) / n;
    cols.forEach((c, i) => { px(g, c, 0, y0 + i * h, W, h + 1); if (i) for (let x = 0; x < W; x += 2) px(g, c, x + (i % 2), y0 + i * h - 1, 1, 1); });
  }
  function cloud(g, x, y, s, col, sh) {
    const rows = [[2, 6], [0, 10], [-1, 12], [0, 10]];
    rows.forEach(([o, w], i) => { px(g, col, x + o * s, y + i * s, w * s, s); });
    px(g, sh, x, y + 3 * s, 10 * s, s * 0.5);
  }
  function mountain(g, cx, baseY, hgt, half, col, shade, snow) {
    for (let y = 0; y < hgt; y++) {
      const w = Math.round(half * (y / hgt)), yy = baseY - hgt + y;
      px(g, col, cx - w, yy, w * 2 + 1, 1);
      px(g, shade, cx, yy, w + 1, 1);                 // right side in shade
      if (snow && y < hgt * 0.28) { px(g, '#ffffff', cx - w, yy, w * 2 + 1, 1); px(g, '#cfdcf0', cx, yy, w + 1, 1); }
    }
  }
  function pine(g, x, y, s, col, col2, snow) {
    for (let i = 0; i < 4; i++) { const w = (2 + i * 2) * s; px(g, col, x - w / 2, y - (4 - i) * 3 * s, w, 3 * s); px(g, col2, x, y - (4 - i) * 3 * s, w / 2, 3 * s); if (snow) px(g, '#ffffff', x - w / 2, y - (4 - i) * 3 * s, w, s); }
    px(g, '#5a3a22', x - s / 2, y, s, 2 * s);
  }
  function roundTree(g, x, y, s, col, col2) {
    px(g, '#5a3a22', x - s, y - 2 * s, 2 * s, 4 * s);
    [[-4, -10, 8, 4], [-6, -8, 12, 5], [-5, -4, 10, 3]].forEach(([dx, dy, w, h]) => { px(g, col, x + dx * s, y + dy * s, w * s, h * s); px(g, col2, x + (dx + w / 2) * s, y + dy * s, w * s / 2, h * s); });
  }
  function rock(g, x, y, s, col, col2) { px(g, col, x - 3 * s, y - 2 * s, 6 * s, 3 * s); px(g, col, x - 2 * s, y - 3 * s, 4 * s, s); px(g, col2, x, y - 2 * s, 3 * s, 3 * s); }
  function grassGround(g, y0, c1, c2, c3, r) {
    px(g, c1, 0, y0, W, H - y0);
    for (let y = y0; y < H; y += 2) for (let x = 0; x < W; x += 2) { const t = r(); if (t < 0.16) px(g, c2, x, y, 2, 1); else if (t < 0.22) px(g, c3, x, y, 1, 2); }
  }
  function bricks(g, x0, y0, w, h, bw, bh, c1, c2, mortar, r) {
    px(g, mortar, x0, y0, w, h);
    for (let row = 0, y = y0; y < y0 + h; row++, y += bh) for (let x = x0 - (row % 2 ? bw / 2 : 0); x < x0 + w; x += bw) {
      const xx = Math.max(x, x0), ww = Math.min(x + bw - 1, x0 + w) - xx; if (ww <= 0) continue;
      px(g, r() < 0.5 ? c1 : c2, xx, y, ww, bh - 1);
    }
  }
  function torch(g, x, y) {
    px(g, '#4a3220', x - 1, y, 3, 9); px(g, '#2a1a10', x - 2, y - 1, 5, 2);
    [['#ff8a20', -2, -6, 5, 6], ['#ffd040', -1, -5, 3, 4], ['#fff2a0', 0, -3, 1, 2]].forEach(([c, dx, dy, w, h]) => px(g, c, x + dx, y + dy, w, h));
    g.fillStyle = 'rgba(255,160,60,.16)'; for (let i = 3; i > 0; i--) { g.beginPath(); g.arc(x, y - 3, i * 9, 0, 7); g.fill(); }
  }
  function floorLines(g, y0, col, n, vx) {     // perspective floor tiles
    g.strokeStyle = col; g.lineWidth = 1;
    for (let i = 1; i <= 6; i++) { const y = y0 + Math.pow(i / 6, 1.7) * (H - y0); g.beginPath(); g.moveTo(0, Math.round(y) + .5); g.lineTo(W, Math.round(y) + .5); g.stroke(); }
    for (let i = -n; i <= n; i++) { g.beginPath(); g.moveTo(vx + i * 8, y0); g.lineTo(vx + i * 44, H); g.stroke(); }
  }
  function sparkle(g, r, n, y0, y1, col) { for (let i = 0; i < n; i++) { const x = Math.floor(r() * W), y = y0 + Math.floor(r() * (y1 - y0)); px(g, col, x, y, 1, 1); if (r() < 0.4) { px(g, col, x - 1, y, 3, 1); px(g, col, x, y - 1, 1, 3); } } }

  const SCENES = {
    field(g, r) {
      sky(g, 0, HZ, ['#3d8ce0', '#4d9ae6', '#63a8ec', '#7cb8f0', '#98c8f4', '#b4d8f8']);
      [[18, 18, 2], [150, 10, 2], [200, 34, 2], [90, 40, 1]].forEach(([x, y, s]) => cloud(g, x, y, s, '#ffffff', '#cfe2f8'));
      mountain(g, 40, HZ, 36, 46, '#4f78b0', '#3d5f94', true); mountain(g, 96, HZ, 28, 40, '#5f86b8', '#476ca0', false);
      mountain(g, 200, HZ, 40, 56, '#4f78b0', '#3d5f94', true); mountain(g, 150, HZ, 24, 36, '#6a90c0', '#5278a8', false);
      px(g, '#3f7a3a', 0, HZ - 8, W, 8); for (let x = 0; x < W; x += 6) roundTree(g, x + r() * 4, HZ - 2, 0.7, '#2f6a30', '#265a28');
      grassGround(g, HZ, '#5fae3a', '#7ac84a', '#3f8a2a', r);
      for (let i = 0; i < 26; i++) { const x = r() * W, y = HZ + 6 + r() * (H - HZ - 8); px(g, ['#fff', '#ffe060', '#ff90b0'][i % 3], x, y, 1, 1); }
      roundTree(g, 22, HZ + 24, 1.5, '#2f7a30', '#256426'); roundTree(g, 236, HZ + 16, 1.2, '#2f7a30', '#256426');
      rock(g, 210, H - 18, 2, '#9a96a2', '#7a7684'); rock(g, 44, H - 12, 1.5, '#9a96a2', '#7a7684');
      px(g, '#c8b898', 0, HZ + 3, W, 1);
    },
    dungeon(g, r) {
      px(g, '#14162a', 0, 0, W, H);
      bricks(g, 0, 0, W, HZ + 8, 16, 8, '#3a4068', '#2f3556', '#1a1d33', r);
      for (let x = 0; x < W; x += 2) px(g, '#0e1020', x, HZ + 8, 1, 1);
      // arched doorway in the back wall
      px(g, '#06070f', 100, 30, 56, HZ - 22 + 8); for (let i = 0; i < 14; i++) px(g, '#06070f', 100 + i * 2 + 1, 30 - (14 - i) * 0.6, 56 - i * 4 - 2, 1);
      [['#5a6090', 96, 28, 4, HZ - 18 + 8], ['#5a6090', 156, 28, 4, HZ - 18 + 8]].forEach(a => px(g, ...a)); px(g, '#5a6090', 96, 22, 64, 4);
      torch(g, 40, 50); torch(g, 216, 50); torch(g, 82, 58); torch(g, 174, 58);
      px(g, '#20243e', 0, HZ + 8, W, H - HZ - 8); floorLines(g, HZ + 8, '#323858', 8, 128);
      for (let i = 0; i < 40; i++) px(g, '#3b4270', r() * W, HZ + 12 + r() * (H - HZ - 14), 2, 1);
      const gr = g.createRadialGradient(128, 110, 10, 128, 110, 150); gr.addColorStop(0, 'rgba(255,170,80,.12)'); gr.addColorStop(1, 'rgba(0,0,20,.5)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    },
    cave(g, r) {
      px(g, '#1c1530', 0, 0, W, H);
      for (let y = 0; y < HZ + 10; y += 3) for (let x = 0; x < W; x += 3) { const t = r(); px(g, t < 0.3 ? '#2e2448' : t < 0.5 ? '#251c3c' : '#1c1530', x, y, 3, 3); }
      for (let x = 0; x < W; x += 5 + Math.floor(r() * 7)) { const h = 10 + r() * 34, w = 4 + r() * 5; for (let y = 0; y < h; y++) { const ww = Math.max(1, Math.round(w * (1 - y / h))); px(g, '#3a2e58', x - ww / 2, y, ww, 1); px(g, '#2a2044', x, y, ww / 2, 1); } }
      px(g, '#201830', 0, HZ + 8, W, H - HZ - 8);
      for (let i = 0; i < 90; i++) px(g, r() < 0.5 ? '#2e2448' : '#150f26', r() * W, HZ + 8 + r() * (H - HZ), 3 + r() * 4, 2);
      [[30, HZ + 14, 1], [214, HZ + 10, 1.3], [60, HZ + 2, 0.8], [180, HZ + 4, 0.9]].forEach(([x, y, s]) => {
        [['#6ad8ff', 0, -14, 3, 14], ['#9ae8ff', 1, -12, 1, 10], ['#4aa8e0', -4, -8, 3, 8], ['#4aa8e0', 4, -10, 3, 10]].forEach(([c, dx, dy, w, h]) => px(g, c, x + dx * s, y + dy * s, w * s, h * s));
        g.fillStyle = 'rgba(110,220,255,.14)'; g.beginPath(); g.arc(x, y - 6, 22 * s, 0, 7); g.fill(); });
      sparkle(g, r, 22, 10, HZ, '#8ad8ff');
      const gr = g.createLinearGradient(0, HZ - 20, 0, HZ + 30); gr.addColorStop(0, 'rgba(140,120,200,0)'); gr.addColorStop(1, 'rgba(140,120,200,.22)'); g.fillStyle = gr; g.fillRect(0, HZ - 20, W, 60);
    },
    forest(g, r) {
      sky(g, 0, HZ, ['#2e5a3a', '#376a40', '#417a46', '#4d8a4e']);
      for (let l = 0; l < 3; l++) for (let x = -8; x < W + 8; x += 16 - l * 3) { const y = HZ - 2 + l * 3, s = 2.6 - l * 0.4; const c1 = ['#1e4a2a', '#276238', '#2f7a42'][l], c2 = ['#173c22', '#1e4e2c', '#26623a'][l]; pine(g, x + (l * 5) % 7, y, s, c1, c2, false); }
      grassGround(g, HZ, '#3f7a34', '#58a040', '#2c5a26', r);
      for (let x = 14; x < W; x += 52) { px(g, '#4a301c', x, 0, 10, HZ); px(g, '#37230f', x + 5, 0, 5, HZ); px(g, '#4a301c', x - 3, HZ - 4, 16, 8); }
      g.fillStyle = 'rgba(255,250,200,.10)'; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(40 + i * 56, 0); g.lineTo(70 + i * 56, 0); g.lineTo(30 + i * 56 + 40, HZ + 40); g.lineTo(i * 56 + 10, HZ + 40); g.fill(); }
      for (let i = 0; i < 9; i++) { const x = r() * W, y = HZ + 10 + r() * 80; px(g, '#e8e0c8', x, y, 1, 3); px(g, '#e04848', x - 2, y - 2, 5, 2); px(g, '#fff', x - 1, y - 2, 1, 1); }
      sparkle(g, r, 14, 20, HZ + 20, '#fff8b0');
    },
    desert(g, r) {
      sky(g, 0, HZ, ['#f0a050', '#f4b464', '#f8c87c', '#fcdc98', '#fee8b0']);
      px(g, '#fff6c8', 190, 22, 26, 26); px(g, '#fffbe4', 194, 26, 18, 18); g.fillStyle = 'rgba(255,240,180,.18)'; g.beginPath(); g.arc(203, 35, 36, 0, 7); g.fill();
      for (let i = 0; i < 3; i++) { const x = 30 + i * 18, s = 22 - i * 4; for (let y = 0; y < s; y++) { px(g, '#d8a860', x - (s - y), HZ - 14 + y - s + 14, (s - y) * 2, 1); px(g, '#b88840', x, HZ - s + y, s - y, 1); } }
      const dune = (y0, amp, c1, c2, ph) => { for (let x = 0; x < W; x++) { const y = y0 + Math.sin(x / 34 + ph) * amp + Math.sin(x / 13 + ph * 2) * amp * 0.25; px(g, c1, x, y, 1, H - y); px(g, c2, x, y + 1, 1, 2); } };
      dune(HZ - 6, 5, '#e4bc78', '#f4d896', 0); dune(HZ + 6, 7, '#e8c484', '#f6dca0', 2); dune(HZ + 26, 6, '#ecca8c', '#f8e2a8', 4);
      for (let i = 0; i < 150; i++) px(g, r() < 0.5 ? '#d4aa68' : '#f6dca0', r() * W, HZ + 8 + r() * (H - HZ), 3, 1);
      [[216, HZ + 30], [30, HZ + 38]].forEach(([x, y]) => { px(g, '#3f8a3a', x, y - 22, 4, 22); px(g, '#2f6a2c', x + 2, y - 22, 2, 22); px(g, '#3f8a3a', x - 5, y - 16, 5, 3); px(g, '#3f8a3a', x - 5, y - 20, 3, 6); px(g, '#3f8a3a', x + 4, y - 12, 5, 3); px(g, '#3f8a3a', x + 7, y - 17, 3, 7); });
    },
    snow(g, r) {
      sky(g, 0, HZ, ['#6a9ad0', '#84b0de', '#a0c4e8', '#bcd6f0', '#d4e6f6']);
      mountain(g, 60, HZ + 4, 52, 62, '#8aa4cc', '#6c88b4', true); mountain(g, 180, HZ + 4, 60, 70, '#8aa4cc', '#6c88b4', true); mountain(g, 128, HZ + 4, 34, 44, '#9cb4d8', '#7e98c4', true);
      px(g, '#e8f2fc', 0, HZ + 4, W, H); for (let y = HZ + 4; y < H; y += 2) for (let x = 0; x < W; x += 2) if (r() < 0.14) px(g, r() < 0.5 ? '#c4d8ee' : '#ffffff', x, y, 2, 1);
      [[24, HZ + 14, 2], [226, HZ + 8, 2.2], [60, HZ + 2, 1.2], [198, HZ - 2, 1.2], [12, HZ + 40, 2.6]].forEach(([x, y, s]) => pine(g, x, y, s, '#2f6a50', '#245640', true));
      rock(g, 196, H - 14, 2, '#aab8c8', '#8898ac'); sparkle(g, r, 40, 0, H, '#ffffff');
      for (let i = 0; i < 50; i++) px(g, '#fff', r() * W, r() * H, 1, 1);
    },
    volcano(g, r) {
      sky(g, 0, HZ, ['#2a0e14', '#4a1418', '#6a1c1a', '#8a2a1c', '#b04a20']);
      for (let y = 0; y < 52; y++) { const w = 12 + y * 1.8; px(g, '#3a2020', 128 - w, 36 + y, w * 2, 1); px(g, '#2a1414', 128, 36 + y, w, 1); }
      px(g, '#ff7a20', 118, 34, 20, 4); px(g, '#ffc040', 122, 33, 12, 2); for (let i = 0; i < 7; i++) px(g, '#ff9a30', 128 - 14 + r() * 28, 36 + r() * 40, 2, 5 + r() * 12);
      g.fillStyle = 'rgba(255,140,40,.18)'; g.beginPath(); g.arc(128, 36, 50, 0, 7); g.fill();
      [[0, 0.7], [1, 0.5]].forEach(([k]) => { for (let i = 0; i < 6; i++) { const x = 100 + r() * 60, y = 6 + r() * 24; g.fillStyle = `rgba(30,18,20,${.5 - k * .2})`; g.fillRect(x, y, 10 + r() * 14, 5 + r() * 5); } });
      px(g, '#2c1818', 0, HZ, W, H - HZ); for (let i = 0; i < 160; i++) px(g, r() < 0.6 ? '#3e2424' : '#1c0e0e', r() * W, HZ + r() * (H - HZ), 3 + r() * 5, 2);
      for (let i = 0; i < 3; i++) { let x = 20 + r() * 200, y = HZ + 4; for (let k = 0; k < 16; k++) { px(g, '#ff7a20', x, y, 3, 2); px(g, '#ffd060', x + 1, y, 1, 1); x += (r() - 0.45) * 8; y += 5; } }
      sparkle(g, r, 36, 0, H, '#ff9a40');
    },
    seaside(g, r) {
      sky(g, 0, HZ - 14, ['#58b0f0', '#74c0f4', '#90d0f8', '#b0e0fc']);
      cloud(g, 30, 16, 2, '#ffffff', '#d6ecfb'); cloud(g, 170, 28, 2, '#ffffff', '#d6ecfb');
      px(g, '#2f86d0', 0, HZ - 14, W, 28); for (let b = 0; b < 4; b++) { const y = HZ - 14 + b * 7; px(g, ['#2f86d0', '#3a96dc', '#46a6e6', '#58b6ee'][b], 0, y, W, 7); for (let x = 0; x < W; x += 8) px(g, '#bfe8ff', x + (b * 3) % 8 + r() * 2, y + 2, 4, 1); }
      px(g, '#e8d4a0', 0, HZ + 14, W, H); for (let x = 0; x < W; x++) px(g, '#f8f2e0', x, HZ + 14 + Math.sin(x / 9) * 2 + 2, 1, 2);
      for (let i = 0; i < 160; i++) px(g, r() < 0.5 ? '#d4bc84' : '#f4e6b8', r() * W, HZ + 18 + r() * (H - HZ - 18), 2, 1);
      const palm = (x, y, s) => { for (let i = 0; i < 18; i++) px(g, '#7a5230', x + Math.sin(i / 6) * 3 * s, y - i * s, 2 * s, s); const tx = x + Math.sin(3) * 3 * s, ty = y - 18 * s;
        [[-9, 2], [-6, -1], [6, -1], [9, 2], [0, -3], [-4, 3], [4, 3]].forEach(([dx, dy]) => { px(g, '#2f9a40', tx + dx * s, ty + dy * s, 8 * s, 2 * s); px(g, '#1f7a30', tx + dx * s, ty + dy * s + 2 * s, 6 * s, s); }); };
      palm(34, H - 12, 1.5); palm(224, HZ + 40, 1.2);
      [[160, HZ + 40], [90, H - 8]].forEach(([x, y]) => { px(g, '#f0a0b0', x - 3, y, 7, 3); px(g, '#fff', x - 1, y, 3, 1); });
    },
    ruins(g, r) {
      sky(g, 0, HZ, ['#3a2a5a', '#54386c', '#74467a', '#9a587c', '#c4707a']);
      px(g, '#ffe8c0', 40, 30, 16, 16); px(g, '#fff6dc', 42, 32, 10, 10); sparkle(g, r, 26, 0, 60, '#ffe8c0');
      for (let x = 0; x < W; x += 3) { const y = HZ - 10 - Math.abs(Math.sin(x / 40)) * 12; px(g, '#2a1e40', x, y, 3, HZ - y); }
      const pillar = (x, h, broken) => { const top = HZ + 12 - h; px(g, '#8a8f80', x, top, 14, h); px(g, '#6a7060', x + 8, top, 6, h); for (let y = top; y < HZ + 12; y += 8) px(g, '#555b4c', x, y, 14, 1); px(g, '#a0a594', x - 3, HZ + 8, 20, 5); if (!broken) { px(g, '#a0a594', x - 3, top - 4, 20, 5); px(g, '#8a8f80', x + 6, top - 4, 11, 5); } else for (let i = 0; i < 5; i++) px(g, '#6a7060', x + i * 3, top - i % 2 * 2 - 1, 3, 3);
        for (let i = 0; i < 9; i++) px(g, '#4a7a3a', x + r() * 14, top + r() * h, 2, 2); };
      pillar(26, 66, false); pillar(70, 40, true); pillar(168, 56, true); pillar(214, 74, false);
      px(g, '#4e5446', 0, HZ + 12, W, H); for (let y = HZ + 12, k = 0; y < H; y += 12, k++) for (let x = (k % 2) * 10; x < W; x += 20) px(g, r() < 0.5 ? '#656c5c' : '#5b6152', x, y, 19, 11);
      for (let i = 0; i < 30; i++) px(g, '#4a7a3a', r() * W, HZ + 14 + r() * (H - HZ), 3, 2);
    },
    plain(g) {
      const gr = g.createRadialGradient(128, 150, 0, 128, 150, 190); gr.addColorStop(0, '#4a3f99'); gr.addColorStop(.42, '#2b2562'); gr.addColorStop(1, '#17133a'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    },
  };

  function draw(id, canvas) {
    const scene = SCENES[id] || SCENES.field; canvas.width = W; canvas.height = H;
    const g = ctxOf(canvas); g.clearRect(0, 0, W, H);
    scene(g, rng(id.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7)));
  }

  function floorTexture(id) {
    const info = LIST.find(b => b.id === id) || LIST[0], [a, b, c] = info.floor, S = 64, cv = document.createElement('canvas'); cv.width = cv.height = S;
    const g = ctxOf(cv), r = rng(99); g.fillStyle = c; g.fillRect(0, 0, S, S);
    const t = 16;
    for (let y = 0; y < S; y += t) for (let x = 0; x < S; x += t) { const col = r() < 0.5 ? a : b; g.fillStyle = col; g.fillRect(x + 1, y + 1, t - 2, t - 2); g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x + 1, y + 1, t - 2, 1); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x + 1, y + t - 2, t - 2, 1); }
    for (let i = 0; i < 40; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.14)'; g.fillRect(Math.floor(r() * S), Math.floor(r() * S), 2, 1); }
    const tx = new THREE.CanvasTexture(cv); tx.magFilter = THREE.NearestFilter; tx.minFilter = THREE.NearestFilter; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(3, 3);
    return tx;
  }

  window.MonsterBG = { list: LIST, draw, floorTexture, size: [W, H] };
})();
