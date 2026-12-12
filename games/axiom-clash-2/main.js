// AXIOM CLASH II — an original 2D versus fighting game (Canvas 2D, no libraries)
'use strict';
(() => {
  // ====================================================================
  //  CORE / SCREEN
  // ====================================================================
  const W = 960, H = 540, GROUND = 482, STAGE_W = 1500;
  const screen = document.getElementById('game');
  const sctx = screen.getContext('2d');
  const buf = document.createElement('canvas');
  buf.width = W; buf.height = H;
  const ctx = buf.getContext('2d');
  const view = { x: 0, y: 0, s: 1 };
  let RS = 1; // internal render scale (sharper on hi-dpi screens)
  function setRS(n) { if (n !== RS) { RS = n; buf.width = W * RS; buf.height = H * RS; } }
  let SW = 0, SH = 0, DPR = 1;
  let isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

  const TAU = Math.PI * 2;
  const L = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const ease = t => t * t * (3 - 2 * t);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const FONT = '"Arial Black", Impact, "Helvetica Neue", sans-serif';

  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    if (amt < 0) { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
    else { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
    return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
  }

  // ====================================================================
  //  AUDIO (synthesised)
  // ====================================================================
  let actx = null, master = null;
  function audio() {
    if (!actx) {
      try {
        actx = new (window.AudioContext || window.webkitAudioContext)();
        master = actx.createGain(); master.gain.value = 0.35; master.connect(actx.destination);
      } catch (e) { actx = null; }
    }
    if (actx && actx.state === 'suspended') actx.resume();
    return actx;
  }
  function tone(f0, f1, dur, type, vol) {
    const a = actx; if (!a) return;
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(f0, a.currentTime);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), a.currentTime + dur);
    g.gain.setValueAtTime(vol || 0.2, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur);
    o.connect(g); g.connect(master); o.start(); o.stop(a.currentTime + dur + 0.02);
  }
  let noiseBuf = null;
  function noise(dur, vol, freq, q) {
    const a = actx; if (!a) return;
    if (!noiseBuf) {
      noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = a.createBufferSource(); s.buffer = noiseBuf;
    const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 1000; f.Q.value = q || 1;
    const g = a.createGain();
    g.gain.setValueAtTime(vol || 0.3, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(); s.stop(a.currentTime + dur + 0.02);
  }
  const SFX = {
    whoosh(h) { noise(h ? 0.16 : 0.1, 0.12, h ? 700 : 1400, 0.8); },
    hit(h) { noise(h ? 0.22 : 0.12, h ? 0.6 : 0.4, h ? 380 : 900, 0.7); tone(h ? 140 : 220, 50, h ? 0.18 : 0.1, 'sine', 0.5); },
    block() { noise(0.07, 0.35, 2600, 2); tone(900, 600, 0.05, 'square', 0.06); },
    proj() { tone(300, 900, 0.18, 'sawtooth', 0.08); noise(0.2, 0.12, 600, 0.6); },
    land() { noise(0.18, 0.35, 160, 0.8); },
    select() { tone(660, 990, 0.07, 'square', 0.08); },
    confirm() { tone(440, 880, 0.12, 'square', 0.1); tone(660, 1320, 0.16, 'square', 0.06); },
    ko() { tone(400, 40, 1.2, 'sawtooth', 0.25); noise(0.8, 0.5, 200, 0.5); },
    superStart() { tone(120, 1200, 0.5, 'sawtooth', 0.15); tone(240, 2400, 0.5, 'square', 0.06); },
    bell() { tone(1200, 1180, 0.8, 'sine', 0.2); tone(1800, 1790, 0.6, 'sine', 0.08); },
    grab() { noise(0.1, 0.3, 500, 1); tone(180, 90, 0.15, 'square', 0.12); },
  };

  // ====================================================================
  //  INPUT
  // ====================================================================
  const keys = new Set();
  const KEY_P1 = { KeyW: 'u', KeyS: 'd', KeyA: 'l', KeyD: 'r', KeyU: 'LP', KeyI: 'HP', KeyJ: 'LK', KeyK: 'HK', KeyO: 'SP', KeyL: 'SA' };
  const KEY_P2 = {
    ArrowUp: 'u', ArrowDown: 'd', ArrowLeft: 'l', ArrowRight: 'r',
    Numpad4: 'LP', Numpad5: 'HP', Numpad1: 'LK', Numpad2: 'HK', Numpad6: 'SP', Numpad3: 'SA',
    Insert: 'LP', Home: 'HP', Delete: 'LK', End: 'HK', PageUp: 'SP', PageDown: 'SA',
  };
  const BTN = ['LP', 'HP', 'LK', 'HK', 'SP', 'SA'];
  window.addEventListener('keydown', e => {
    audio();
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    if (!e.repeat) keys.add(e.code);
    if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'KeyP') G.sysPress.add(e.code);
  });
  window.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  // touch controls
  const touch = { dpad: { x: 0, y: 0, r: 60 }, buttons: [], held: { u: 0, d: 0, l: 0, r: 0 }, btnHeld: {}, active: false, ids: {} };
  function layoutTouch() {
    const portrait = SH > SW;
    const k = Math.min(SW, SH) / 400;
    if (portrait) {
      const top = view.y + H * view.s;
      const midY = top + (SH - top) / 2;
      touch.dpad = { x: SW * 0.26, y: midY, r: Math.min(SW * 0.17, (SH - top) * 0.3) };
      const br = Math.min(SW * 0.072, (SH - top) * 0.13);
      const bx = SW - br * 1.4 - br * 2.35 * 2, by = midY - br * 1.2;
      touch.buttons = layoutButtons(bx, by, br);
    } else {
      touch.dpad = { x: 95 * k, y: SH - 95 * k, r: 62 * k };
      const br = 30 * k;
      touch.buttons = layoutButtons(SW - br * 7.2, SH - br * 4.2, br);
    }
  }
  function layoutButtons(x, y, r) {
    const g = r * 2.35;
    return [
      { id: 'LP', x: x, y: y, r }, { id: 'HP', x: x + g, y: y, r }, { id: 'SP', x: x + g * 2, y: y, r, c: '#ffb000' },
      { id: 'LK', x: x, y: y + g, r }, { id: 'HK', x: x + g, y: y + g, r }, { id: 'SA', x: x + g * 2, y: y + g, r, c: '#ff3b6b' },
    ];
  }
  function touchUpdate(list) {
    const h = { u: 0, d: 0, l: 0, r: 0 }, b = {};
    for (const t of list) {
      const x = t.clientX, y = t.clientY;
      const dp = touch.dpad;
      const dx = x - dp.x, dy = y - dp.y, dist = Math.hypot(dx, dy);
      if (touch.ids[t.identifier] === 'dpad' || (touch.ids[t.identifier] === undefined && dist < dp.r * 1.7 && x < SW * 0.5)) {
        touch.ids[t.identifier] = 'dpad';
        if (dist > dp.r * 0.25) {
          const a = Math.atan2(dy, dx);
          const sx = Math.cos(a), sy = Math.sin(a);
          if (sx > 0.38) h.r = 1; if (sx < -0.38) h.l = 1;
          if (sy > 0.38) h.d = 1; if (sy < -0.38) h.u = 1;
        }
        continue;
      }
      touch.ids[t.identifier] = 'btn';
      let best = null, bd = 1e9;
      for (const bt of touch.buttons) {
        const d = Math.hypot(x - bt.x, y - bt.y);
        if (d < bt.r * 1.25 && d < bd) { bd = d; best = bt; }
      }
      if (best) b[best.id] = 1;
    }
    touch.held = h; touch.btnHeld = b;
  }
  function onTouch(e) {
    audio();
    isTouch = true;
    if (G.scene === 'fight' && !G.paused) {
      e.preventDefault();
      if (e.type === 'touchend' || e.type === 'touchcancel') for (const t of e.changedTouches) delete touch.ids[t.identifier];
      touchUpdate(e.touches);
      // pause button
      if (e.type === 'touchstart') {
        for (const t of e.changedTouches) {
          const g = toGame(t.clientX, t.clientY);
          if (g.x > W / 2 - 40 && g.x < W / 2 + 40 && g.y < 70) G.sysPress.add('Escape');
        }
      }
      return;
    }
    touch.held = { u: 0, d: 0, l: 0, r: 0 }; touch.btnHeld = {}; touch.ids = {};
    if (e.type === 'touchstart') {
      e.preventDefault();
      const t = e.changedTouches[0];
      tapAt(t.clientX, t.clientY);
    }
  }
  screen.addEventListener('touchstart', onTouch, { passive: false });
  screen.addEventListener('touchmove', onTouch, { passive: false });
  screen.addEventListener('touchend', onTouch, { passive: false });
  screen.addEventListener('touchcancel', onTouch, { passive: false });
  screen.addEventListener('mousedown', e => { audio(); tapAt(e.clientX, e.clientY); });
  function toGame(cx, cy) { return { x: (cx - view.x) / view.s, y: (cy - view.y) / view.s }; }
  function tapAt(cx, cy) {
    const p = toGame(cx, cy);
    for (let i = G.clicks.length - 1; i >= 0; i--) {
      const c = G.clicks[i];
      if (p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h) { c.fn(); return; }
    }
  }

  function readPad(i) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const p = pads && pads[i];
    const o = { u: 0, d: 0, l: 0, r: 0 };
    if (!p) return o;
    const b = n => p.buttons[n] && p.buttons[n].pressed ? 1 : 0;
    const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
    o.l = (ax < -0.45 || b(14)) ? 1 : 0; o.r = (ax > 0.45 || b(15)) ? 1 : 0;
    o.u = (ay < -0.45 || b(12)) ? 1 : 0; o.d = (ay > 0.45 || b(13)) ? 1 : 0;
    o.LP = b(2); o.HP = b(3); o.LK = b(0); o.HK = b(1); o.SP = b(5) || b(4); o.SA = b(7) || b(6);
    o.START = b(9);
    return o;
  }

  // raw held state per player
  const prevRaw = [{}, {}];
  function rawInput(p) {
    const r = { u: 0, d: 0, l: 0, r: 0 };
    for (const b of BTN) r[b] = 0;
    const maps = [];
    if (G.mode === '2p') maps.push(p === 0 ? KEY_P1 : KEY_P2);
    else if (p === 0) maps.push(KEY_P1, KEY_P2);
    for (const m of maps) for (const code in m) if (keys.has(code)) r[m[code]] = 1;
    const pad = readPad(G.mode === '2p' ? p : (p === 0 ? 0 : -1));
    for (const k in pad) if (pad[k]) r[k] = 1;
    if (p === 0 && G.scene === 'fight') {
      for (const k in touch.held) if (touch.held[k]) r[k] = 1;
      for (const k in touch.btnHeld) if (touch.btnHeld[k]) r[k] = 1;
    }
    return r;
  }
  function framedInput(p) {
    const r = rawInput(p), pr = prevRaw[p];
    const press = {};
    for (const k in r) press[k] = r[k] && !pr[k];
    prevRaw[p] = r;
    return { held: r, press };
  }

  // ====================================================================
  //  POSES & SKELETON
  // ====================================================================
  // angles: 0 = straight down, +PI/2 = forward (toward opponent)
  const IDLE = { lean: 0.08, rot: 0, fa: [0.95, 1.9], ba: [0.55, 2.1], fl: [0.38, 0.35], bl: [-0.32, 0.12] };
  const CROUCH = { lean: 0.28, rot: 0, fa: [1.05, 1.9], ba: [0.75, 2.0], fl: [1.25, 2.1], bl: [0.25, 2.0] };
  const JUMP = { lean: 0.1, rot: 0, fa: [1.2, 1.6], ba: [0.8, 1.8], fl: [1.4, 2.2], bl: [0.7, 2.0] };
  const BLOCK = { lean: -0.14, rot: 0, fa: [1.35, 2.35], ba: [1.15, 2.45], fl: [0.32, 0.3], bl: [-0.42, 0.15] };
  const CBLOCK = { lean: 0.12, rot: 0, fa: [1.3, 2.4], ba: [1.1, 2.5], fl: [1.25, 2.1], bl: [0.25, 2.0] };
  const HIT = { lean: -0.48, rot: 0, fa: [-0.2, 0.7], ba: [-0.55, 0.5], fl: [0.28, 0.1], bl: [-0.48, 0.2] };
  const CHIT = { lean: -0.2, rot: 0, fa: [0.2, 0.9], ba: [-0.2, 0.7], fl: [1.25, 2.1], bl: [0.25, 2.0] };
  const FALL = { lean: -0.3, rot: -0.7, fa: [-1.4, 0.4], ba: [-1.9, 0.3], fl: [0.9, 0.5], bl: [0.5, 0.3] };
  const DOWN = { lean: 0, rot: -1.57, fa: [0.4, 0.3], ba: [-0.3, 0.2], fl: [0.15, 0.25], bl: [-0.05, 0.1] };
  const WIN = { lean: -0.05, rot: 0, fa: [3.0, 0.15], ba: [0.3, 0.4], fl: [0.22, 0.05], bl: [-0.22, 0.05] };
  const GRAB = { lean: 0.2, rot: 0, fa: [1.5, 0.5], ba: [1.4, 0.7], fl: [0.45, 0.35], bl: [-0.45, 0.1] };
  const TOSS = { lean: -0.35, rot: 0, fa: [2.6, 0.2], ba: [2.3, 0.3], fl: [0.3, 0.2], bl: [-0.5, 0.1] };
  const pz = (b, o) => Object.assign({}, b, o);
  function lerpPose(a, b, t) {
    return {
      lean: L(a.lean, b.lean, t), rot: L(a.rot || 0, b.rot || 0, t),
      fa: [L(a.fa[0], b.fa[0], t), L(a.fa[1], b.fa[1], t)], ba: [L(a.ba[0], b.ba[0], t), L(a.ba[1], b.ba[1], t)],
      fl: [L(a.fl[0], b.fl[0], t), L(a.fl[1], b.fl[1], t)], bl: [L(a.bl[0], b.bl[0], t), L(a.bl[1], b.bl[1], t)],
      open: b.open || a.open, noContact: a.noContact || b.noContact,
    };
  }

  function skeleton(def, p) {
    const s = def.scale;
    const T = 58 * s, L1 = 46 * s, L2 = 46 * s, A1 = 31 * s, A2 = 29 * s, R = 15 * s;
    const sl = Math.sin(p.lean), cl = Math.cos(p.lean);
    const pt = {};
    pt.hip = [0, 0];
    pt.nk = [sl * T, -cl * T];
    pt.sh = [sl * (T - 7 * s), -cl * (T - 7 * s)];
    pt.hd = [pt.nk[0] + sl * (R + 2 * s), pt.nk[1] - cl * (R + 2 * s)];
    const arm = (a, key) => {
      const e = [pt.sh[0] + Math.sin(a[0]) * A1, pt.sh[1] + Math.cos(a[0]) * A1];
      const h = [e[0] + Math.sin(a[0] + a[1]) * A2, e[1] + Math.cos(a[0] + a[1]) * A2];
      pt['el' + key] = e; pt['ha' + key] = h;
    };
    const leg = (l, key) => {
      const k = [Math.sin(l[0]) * L1, Math.cos(l[0]) * L1];
      const f = [k[0] + Math.sin(l[0] - l[1]) * L2, k[1] + Math.cos(l[0] - l[1]) * L2];
      pt['kn' + key] = k; pt['ft' + key] = f;
    };
    arm(p.fa, 'F'); arm(p.ba, 'B'); leg(p.fl, 'F'); leg(p.bl, 'B');
    if (p.rot) {
      const c = Math.cos(p.rot), sn = Math.sin(p.rot);
      for (const k in pt) { const [x, y] = pt[k]; pt[k] = [x * c - y * sn, x * sn + y * c]; }
    }
    let off;
    if (p.noContact) off = def.standH;
    else {
      let my = -1e9;
      for (const k of ['ftF', 'ftB', 'knF', 'knB', 'haF', 'haB', 'elF', 'elB']) my = Math.max(my, pt[k][1] + 4 * s);
      my = Math.max(my, pt.hd[1] + R, pt.hip[1] + 12 * s, pt.nk[1] + 10 * s);
      off = my;
    }
    for (const k in pt) pt[k] = [pt[k][0], pt[k][1] - off];
    pt.R = R;
    return pt;
  }

  // ====================================================================
  //  CHARACTERS
  // ====================================================================
  function N(o) {
    return Object.assign({ type: 'normal', level: 'mid', push: 4.5, cancel: false, hits: 1, hitEvery: 99, r: 12, kd: false, chip: 0, base: 'stand', rc: 0 }, o);
  }
  const NORMALS = {
    sLP: N({ id: 'sLP', st: 4, ac: 3, rc: 7, dmg: 30, hs: 15, bs: 11, limb: 'haF', r: 12, push: 3.5, cancel: true, chain: true, wind: pz(IDLE, { fa: [0.8, 2.3] }), strike: pz(IDLE, { lean: 0.16, fa: [1.6, 0.05], fl: [0.45, 0.3], bl: [-0.42, 0.1] }) }),
    sHP: N({ id: 'sHP', st: 7, ac: 4, rc: 17, dmg: 88, hs: 21, bs: 16, limb: 'haB', r: 15, push: 6, cancel: true, heavy: true, wind: pz(IDLE, { lean: -0.08, ba: [0.3, 2.4] }), strike: pz(IDLE, { lean: 0.4, ba: [1.6, 0.05], fa: [0.35, 2.3], fl: [0.6, 0.5], bl: [-0.6, 0.05] }) }),
    sLK: N({ id: 'sLK', st: 5, ac: 3, rc: 9, dmg: 35, hs: 15, bs: 11, limb: 'ftF', r: 13, push: 4, cancel: true, wind: pz(IDLE, { lean: -0.04, fl: [0.95, 1.7] }), strike: pz(IDLE, { lean: -0.15, fl: [1.35, 0.05], bl: [-0.15, 0.05] }) }),
    sHK: N({ id: 'sHK', st: 9, ac: 4, rc: 19, dmg: 95, hs: 22, bs: 16, limb: 'ftF', r: 16, push: 6.5, heavy: true, wind: pz(IDLE, { lean: -0.2, fl: [1.45, 1.9], bl: [-0.1, 0.05] }), strike: pz(IDLE, { lean: -0.45, fl: [2.0, 0.05], bl: [-0.05, 0.05], fa: [0.6, 1.5], ba: [-0.3, 1.0] }) }),
    cLP: N({ id: 'cLP', base: 'crouch', st: 4, ac: 3, rc: 7, dmg: 28, hs: 14, bs: 10, limb: 'haF', r: 12, push: 3.5, cancel: true, chain: true, wind: pz(CROUCH, { fa: [0.85, 2.3] }), strike: pz(CROUCH, { lean: 0.3, fa: [1.55, 0.05] }) }),
    cHP: N({ id: 'cHP', base: 'crouch', st: 6, ac: 5, rc: 18, dmg: 80, hs: 20, bs: 15, limb: 'haB', r: 18, push: 5, cancel: true, heavy: true, wind: pz(CROUCH, { ba: [0.4, 2.3] }), strike: { lean: 0.05, rot: 0, ba: [2.85, 0.1], fa: [0.8, 2.0], fl: [0.9, 1.4], bl: [0.0, 1.2] } }),
    cLK: N({ id: 'cLK', base: 'crouch', level: 'low', st: 5, ac: 3, rc: 8, dmg: 30, hs: 14, bs: 10, limb: 'ftF', r: 13, push: 3.5, cancel: true, chain: true, wind: pz(CROUCH, { fl: [1.2, 1.6] }), strike: pz(CROUCH, { lean: 0.35, fl: [1.45, 0.05], bl: [0.3, 2.2] }) }),
    cHK: N({ id: 'cHK', base: 'crouch', level: 'low', kd: true, st: 8, ac: 4, rc: 22, dmg: 85, hs: 20, bs: 16, limb: 'ftF', r: 17, push: 4, heavy: true, wind: pz(CROUCH, { lean: 0.45 }), strike: { lean: 0.55, rot: 0, fl: [1.3, 0.02], bl: [0.9, 2.6], fa: [0.4, 0.4], ba: [0.2, 0.3] } }),
    jLP: N({ id: 'jLP', base: 'jump', air: true, level: 'high', st: 4, ac: 10, dmg: 35, hs: 16, bs: 12, limb: 'haF', r: 14, push: 3, wind: pz(JUMP, { fa: [0.9, 1.9] }), strike: pz(JUMP, { lean: 0.25, fa: [1.15, 0.1] }) }),
    jHP: N({ id: 'jHP', base: 'jump', air: true, level: 'high', st: 6, ac: 6, dmg: 85, hs: 22, bs: 16, limb: 'haB', r: 17, push: 4, heavy: true, wind: pz(JUMP, { ba: [0.4, 2.3] }), strike: pz(JUMP, { lean: 0.35, ba: [1.2, 0.05], fa: [0.4, 2.2] }) }),
    jLK: N({ id: 'jLK', base: 'jump', air: true, level: 'high', st: 4, ac: 12, dmg: 40, hs: 16, bs: 12, limb: 'ftF', r: 15, push: 3, wind: JUMP, strike: pz(JUMP, { fl: [1.25, 0.25] }) }),
    jHK: N({ id: 'jHK', base: 'jump', air: true, level: 'high', st: 6, ac: 7, dmg: 90, hs: 22, bs: 16, limb: 'ftF', r: 18, push: 4, heavy: true, wind: pz(JUMP, { fl: [1.0, 2.0] }), strike: { lean: -0.3, rot: 0, fl: [1.05, 0.02], bl: [0.3, 1.9], fa: [0.8, 1.4], ba: [-0.4, 1.0] } }),
  };
  function S(o) {
    return Object.assign({ type: 'special', level: 'mid', push: 5, hits: 1, hitEvery: 99, r: 16, kd: false, chip: 0.25, base: 'stand', rc: 0, cancel: false, heavy: true, hs: 22, bs: 16, dmg: 0 }, o);
  }
  const PALM_W = pz(IDLE, { lean: -0.15, fa: [0.5, 1.3], ba: [0.3, 1.5], fl: [0.5, 0.4], bl: [-0.55, 0.1] });
  const PALM_S = { lean: 0.32, rot: 0, fa: [1.62, 0.1], ba: [1.5, 0.25], fl: [0.65, 0.45], bl: [-0.65, 0.05] };
  const UPPER_W = pz(CROUCH, { ba: [0.25, 2.3], lean: 0.35 });
  const UPPER_S = { lean: -0.05, rot: 0, ba: [3.05, 0.05], fa: [0.7, 2.0], fl: [0.9, 1.8], bl: [-0.25, 0.1] };

  const DEFS = [
    {
      id: 'kai', name: 'KAI', title: 'INK BRUSH WANDERER', jp: '墨の放浪者',
      style: 'バランス型。飛び道具・無敵対空・突進蹴りを揃えた基本の一人',
      scale: 1.0, speed: 3.1, backSpeed: 2.5, jumpVy: -13.2, jumpVx: 4.0, grav: 0.62, hp: 1000, dmg: 1.0, bulk: 1.0,
      col: { skin: '#e8b48a', hair: '#1b1b22', top: '#2c4a8c', inner: '#f1ece0', sleeve: '#2c4a8c', pants: '#2b2b36', belt: '#c8283a', shoe: '#3a2a20', acc: '#c8283a' },
      hair: 'topknot', acc: 'brush', coat: true, stage: 0,
      quote: '一筆で決める。それが俺の流儀だ。',
      ending: ['旅の果て、KAIは筆を置いた。', '拳で描いた線は、どんな書よりも雄弁だった。', '「次はもっと速い線を描こう」', '彼の放浪はまだ終わらない。'],
      ai: { proj: 0, aa: 1, rush: 2 },
      specials: [
        { name: 'INKBLOT', cmd: '↓↘→ + P', motion: 'qcf', btn: 'P', make: H => S({ id: 'ink', st: 12, ac: 2, rc: 28, wind: PALM_W, strike: PALM_S, proj: { vx: H ? 7.5 : 5, r: 22, dmg: 80, kind: 'ink', hs: 20, bs: 16, push: 5 } }) },
        { name: 'RISING BRUSH', cmd: '→↓↘ + P', motion: 'dp', btn: 'P', make: H => S({ id: 'rise', st: 3, ac: 14, dmg: H ? 130 : 105, hs: 30, kd: true, limb: 'haB', r: 22, invul: [1, 8], rise: { vy: H ? -13 : -10.5, vx: H ? 2.6 : 1.6 }, landLag: 14, wind: UPPER_W, strike: UPPER_S, trail: '#c8283a' }) },
        { name: 'CRESCENT SWEEP', cmd: '↓↙← + K', motion: 'qcb', btn: 'K', make: H => S({ id: 'cres', st: 9, ac: 18, rc: 14, dmg: 55, hits: 2, hitEvery: 9, hs: 18, kdLast: true, limb: 'ftF', r: 22, rush: { vx: H ? 6 : 4.5, from: 9, to: 26 }, spinVis: true, wind: pz(IDLE, { lean: -0.3, fl: [1.2, 1.6] }), strike: { lean: -0.35, rot: 0, fl: [1.62, 0.02], bl: [-0.15, 0.1], fa: [1.4, 0.3], ba: [-1.4, 0.3] }, trail: '#2c4a8c' }) },
      ],
      super: { name: 'THOUSAND STROKES', cmd: '↓↘→↓↘→ + P / SA', btn: 'P', make: () => S({ id: 'sup', st: 10, ac: 2, rc: 34, invul: [1, 12], superFlash: true, wind: PALM_W, strike: PALM_S, proj: { vx: 7, r: 38, dmg: 48, hits: 5, hitEvery: 5, kind: 'inkbig', hs: 24, bs: 14, push: 2, kdLast: true } }) },
    },
    {
      id: 'bruna', name: 'BRUNA', title: 'IRON-HEART MECHANIC', jp: '鋼鉄の整備士',
      style: 'パワー型の投げキャラ。近づけば一撃必殺の掴みと、アーマー付き突進',
      scale: 1.14, speed: 2.4, backSpeed: 2.0, jumpVy: -12.4, jumpVx: 3.5, grav: 0.62, hp: 1150, dmg: 1.12, bulk: 1.35,
      col: { skin: '#a8673f', hair: '#7a1e14', top: '#e0702a', inner: '#1f8a8a', sleeve: '#1f8a8a', pants: '#e0702a', belt: '#40302a', shoe: '#2b2b2b', acc: '#c0c4cc' },
      hair: 'bun', acc: 'wrench', coat: false, stage: 1,
      quote: '壊れたもんは直す。アンタは…まあ、自分で直しな!',
      ending: ['BRUNAはガレージへ戻り、賞金で新しい工具を揃えた。', '港の若者たちは彼女を「鉄の心臓」と呼ぶ。', '「次の挑戦者? エンジンかけて待ってるよ」'],
      ai: { grab: 1, aa: -1, rush: 2, spin: 0 },
      specials: [
        { name: 'WRENCH WHEEL', cmd: '↓↙← + P', motion: 'qcb', btn: 'P', make: H => S({ id: 'wheel', st: 6, ac: 32, rc: 14, dmg: 40, hits: 4, hitEvery: 8, hs: 18, kdLast: true, limb: 'haF', r: 30, rush: { vx: H ? 2.6 : 1.4, from: 6, to: 38 }, spinVis: true, projInvul: [1, 38], wind: pz(IDLE, { fa: [1.0, 0.8], ba: [-1.0, 0.8] }), strike: { lean: 0.05, rot: 0, fa: [1.57, 0.05], ba: [-1.57, 0.05], fl: [0.35, 0.2], bl: [-0.35, 0.2] } }) },
        { name: 'ANVIL DROP', cmd: '←↙↓↘→ + P', motion: 'hcf', btn: 'P', make: H => S({ id: 'anvil', st: 5, ac: 3, rc: 32, chip: 0, grab: { range: H ? 92 : 104, dmg: H ? 215 : 190, dur: 46, kind: 'slam' }, wind: pz(IDLE, { fa: [1.2, 1.0], ba: [1.1, 1.1] }), strike: GRAB }) },
        { name: 'SHOULDER RUSH', cmd: '↓↘→ + K', motion: 'qcf', btn: 'K', make: H => S({ id: 'rush', st: 11, ac: 14, rc: 20, dmg: H ? 105 : 90, hs: 22, kd: true, limb: 'sh', r: 30, armor: 1, armorUntil: 25, rush: { vx: H ? 9 : 7, from: 12, to: 25 }, wind: pz(IDLE, { lean: -0.2 }), strike: { lean: 0.75, rot: 0, fa: [0.9, 2.0], ba: [0.3, 1.5], fl: [0.85, 0.6], bl: [-0.95, 0.1] } }) },
      ],
      super: { name: 'TOTAL OVERHAUL', cmd: '↓↘→↓↘→ + P / SA', btn: 'P', make: () => S({ id: 'sup', st: 3, ac: 5, rc: 40, chip: 0, invul: [1, 8], superFlash: true, grab: { range: 130, dmg: 390, dur: 84, kind: 'super' }, wind: GRAB, strike: GRAB }) },
    },
    {
      id: 'nova', name: 'NOVA', title: 'ORBITAL STREAKER', jp: '軌道の流星',
      style: 'スピード型。速い歩きと高いジャンプ、宙返りキックで攻め続ける',
      scale: 0.92, speed: 3.9, backSpeed: 3.2, jumpVy: -14.0, jumpVx: 4.6, grav: 0.64, hp: 900, dmg: 0.95, bulk: 0.9,
      col: { skin: '#f2cfae', hair: '#dfe6f0', top: '#8e6cf0', inner: '#ffffff', sleeve: '#8e6cf0', pants: '#3b2f6b', belt: '#4fe0ff', shoe: '#f4f4f8', acc: '#4fe0ff' },
      hair: 'spiky', acc: 'scarf', coat: false, stage: 2,
      quote: '遅い遅い! 光年単位で出直してきな!',
      ending: ['NOVAは天文台の屋上から夜空を見上げた。', '「地上で一番速い? じゃあ次は宇宙だね」', '翌朝、彼女の姿はロケット発射場にあった。'],
      ai: { proj: 0, aa: 1, rush: 2 },
      specials: [
        { name: 'STAR SHARD', cmd: '↓↘→ + P', motion: 'qcf', btn: 'P', make: H => S({ id: 'star', st: 11, ac: 2, rc: 21, wind: PALM_W, strike: pz(PALM_S, { ba: [0.4, 1.8] }), proj: { vx: H ? 5 : 3.2, r: 15, dmg: 55, kind: 'star', hs: 18, bs: 14, push: 4 } }) },
        { name: 'GRAVITY FLIP', cmd: '→↓↘ + K', motion: 'dp', btn: 'K', make: H => S({ id: 'flip', st: 3, ac: 18, dmg: H ? 120 : 100, hs: 30, kd: true, limb: 'ftF', r: 24, invul: [1, 7], rise: { vy: H ? -12.5 : -10, vx: H ? 2 : 1 }, flip: true, landLag: 12, wind: CROUCH, strike: { lean: -0.2, rot: 0, fl: [2.4, 0.1], bl: [0.5, 1.6], fa: [-0.8, 0.5], ba: [-1.2, 0.5] }, trail: '#4fe0ff' }) },
        { name: 'COMET KICK', cmd: '↓↘→ + K', motion: 'qcf', btn: 'K', make: H => S({ id: 'comet', st: 8, ac: 22, dmg: H ? 90 : 80, kd: true, limb: 'ftF', r: 22, rise: { vy: -4.5, vx: H ? 9.5 : 7 }, landLag: 11, wind: pz(CROUCH, { lean: -0.1 }), strike: { lean: -0.4, rot: 0, fl: [1.45, 0.02], bl: [0.6, 1.8], fa: [0.4, 1.0], ba: [-0.8, 0.8] }, trail: '#8e6cf0' }) },
      ],
      super: { name: 'SUPERNOVA RUSH', cmd: '↓↘→↓↘→ + K / SA', btn: 'K', make: () => S({ id: 'sup', st: 6, ac: 30, rc: 24, invul: [1, 12], superFlash: true, dmg: 30, hits: 8, hitEvery: 3, kdLast: true, hs: 20, limb: 'ftF', r: 28, rush: { vx: 11, from: 6, to: 26, stopOnHit: 2.4 }, alt: true, wind: CROUCH, strike: { lean: -0.3, rot: 0, fl: [1.6, 0.05], bl: [-0.2, 0.2], fa: [1.4, 0.3], ba: [-0.6, 1.0] }, trail: '#4fe0ff' }) },
    },
    {
      id: 'tamsin', name: 'TAMSIN', title: 'RAINY DAY DUELIST', jp: '雨傘の決闘者',
      style: 'リーチ型。傘で長い間合いを制し、風の飛び道具で相手を寄せ付けない',
      scale: 1.04, speed: 2.9, backSpeed: 2.6, jumpVy: -12.8, jumpVx: 3.9, grav: 0.6, hp: 960, dmg: 1.0, bulk: 0.95,
      col: { skin: '#f0c9a0', hair: '#141018', top: '#7a1f3d', inner: '#f2e6cf', sleeve: '#7a1f3d', pants: '#25402f', belt: '#f2c230', shoe: '#1a1a1a', acc: '#f2c230' },
      hair: 'bob', acc: 'umbrella', coat: true, reach: 30, stage: 3,
      quote: '傘を持たずに出かけたの? それは不運だったわね。',
      ending: ['雨上がりの路地に、TAMSINは黄色い傘を開いた。', '「勝負はいつも、空模様次第」', '水たまりに映る虹の中を、彼女は静かに歩いていった。'],
      ai: { proj: 0, aa: 1, rush: 2 },
      specials: [
        { name: 'GUST', cmd: '↓↘→ + P', motion: 'qcf', btn: 'P', make: H => S({ id: 'gust', st: 11, ac: 2, rc: 24, wind: pz(IDLE, { fa: [0.4, 0.5], lean: -0.1 }), strike: pz(IDLE, { lean: 0.3, fa: [1.75, 0.0], fl: [0.6, 0.45], bl: [-0.6, 0.05] }), proj: { vx: H ? 10 : 7, r: 17, dmg: 60, kind: 'gust', hs: 18, bs: 14, push: 4 } }) },
        { name: 'PARASOL RISE', cmd: '→↓↘ + P', motion: 'dp', btn: 'P', make: H => S({ id: 'para', st: 4, ac: 22, dmg: 40, hits: 3, hitEvery: 6, hs: 22, kdLast: true, limb: 'haF', r: 28, invul: [1, 7], rise: { vy: H ? -11 : -9, vx: 1.5, g: 0.42 }, landLag: 12, open: true, wind: CROUCH, strike: { lean: -0.05, rot: 0, fa: [2.95, 0.05], ba: [0.4, 0.8], fl: [0.6, 1.2], bl: [-0.2, 0.4], open: true }, trail: '#f2c230' }) },
        { name: 'RAIN LUNGE', cmd: '↓↘→ + K', motion: 'qcf', btn: 'K', make: H => S({ id: 'lunge', st: 10, ac: 6, rc: 18, dmg: H ? 95 : 85, hs: 20, bs: 14, push: 8, limb: 'haF', r: 18, rush: { vx: H ? 11 : 8, from: 8, to: 16 }, wind: pz(IDLE, { lean: -0.2, fa: [0.6, 1.4] }), strike: { lean: 0.42, rot: 0, fa: [1.57, 0.0], ba: [-0.7, 0.8], fl: [0.95, 0.7], bl: [-0.85, 0.05] }, trail: '#f2c230' }) },
      ],
      super: { name: 'MONSOON', cmd: '↓↘→↓↘→ + P / SA', btn: 'P', make: () => S({ id: 'sup', st: 16, ac: 2, rc: 30, invul: [1, 16], superFlash: true, open: true, rain: { n: 10, every: 5, dmg: 38 }, wind: CROUCH, strike: { lean: -0.05, rot: 0, fa: [3.0, 0.05], ba: [0.6, 1.0], fl: [0.3, 0.1], bl: [-0.3, 0.1], open: true } }) },
    },
  ];
  for (const d of DEFS) {
    // standing hip height (used for airborne spins)
    d.standH = 0;
    const sk = skeleton(Object.assign({}, d, { standH: 0 }), IDLE);
    d.standH = -sk.hip[1] - 4;
  }

  const STAGES = [
    { name: 'INK GARDEN AT DUSK', draw: drawGarden },
    { name: 'RUSTWATER SHIPYARD', draw: drawShipyard },
    { name: 'STARFALL OBSERVATORY', draw: drawObservatory },
    { name: 'NEON RAIN ALLEY', draw: drawAlley },
  ];

  // ====================================================================
  //  GAME STATE
  // ====================================================================
  const G = {
    scene: 'title', mode: 'cpu', frame: 0, clicks: [], sysPress: new Set(),
    menuIdx: 0, sel: [0, 1], selDone: [false, false], paused: false,
    f: [], proj: [], fx: [], banner: null, shake: 0, cam: 0, superFreeze: 0, superOwner: null,
    round: 1, wins: [0, 0], timer: 99, timerT: 0, phase: 'intro', phaseT: 0, slow: 0,
    ladder: [], ladderIdx: 0, stage: 0, cpuLevel: 0.4, winner: -1, sceneT: 0, continueT: 0,
    menuPrev: [{}, {}],
  };

  // ====================================================================
  //  FIGHTER
  // ====================================================================
  const MOTIONS = { qcf: [2, 3, 6], qcb: [2, 1, 4], dp: [6, 2, 3], hcf: [4, 2, 6], sup: [2, 6, 2, 6] };

  class Fighter {
    constructor(def, side) {
      this.def = def; this.side = side;
      this.scarf = [];
      this.reset(side === 0 ? 560 : 940);
      this.meter = 0;
    }
    reset(x) {
      const d = this.def;
      this.x = x; this.y = 0; this.vx = 0; this.vy = 0;
      this.facing = this.side === 0 ? 1 : -1;
      this.hp = d.hp; this.dispHp = d.hp; this.redHp = d.hp; this.redT = 0;
      this.state = 'idle'; this.t = 0; this.move = null; this.mt = 0;
      this.freeze = 0; this.stun = 0; this.hist = []; this.dir = 5;
      this.combo = 0; this.comboShow = 0; this.walkPh = 0; this.crouching = false;
      this.throwInv = 0; this.td = null; this.projOut = 0; this.airUsed = false;
      this.lastHit = null; this.flash = 0; this.guarding = false; this.jumpDir = 0;
      this.armorLeft = 0; this.contact = false; this.contactHit = false; this.hitsDone = 0; this.lastHitT = -99;
      this.trail = []; this.rainQ = []; this.jumpId = 0; this.spin = 1; this.ko = false;
      this.scarf = [];
    }
    get grounded() { return this.y >= 0; }
    setState(s) { this.state = s; this.t = 0; }
    invulnerable() {
      if (['fall', 'down', 'getup', 'ko', 'thrown'].includes(this.state)) return true;
      if (this.state === 'attack' && this.move && this.move.invul && this.mt >= this.move.invul[0] && this.mt <= this.move.invul[1]) return true;
      return false;
    }
    relDir(cmd) {
      const rx = cmd.x * this.facing;
      const row = cmd.y < 0 ? 7 : cmd.y > 0 ? 1 : 4;
      return row + (rx + 1);
    }
    motion(name, win) {
      const seq = MOTIONS[name];
      let i = seq.length - 1;
      for (let k = this.hist.length - 1; k >= 0; k--) {
        const e = this.hist[k];
        const end = k === this.hist.length - 1 ? G.frame : this.hist[k + 1].f;
        if (G.frame - e.f > win) break;
        if (e.d === seq[i]) {
          if (i === seq.length - 1 && G.frame - end > 10) return false;
          i--; if (i < 0) return true;
        }
      }
      return false;
    }
    neutral() { return ['idle', 'walk', 'crouch', 'land'].includes(this.state); }

    // ---- choose an action from the command ----
    tryAttack(cmd, opp) {
      const p = cmd.press, d = this.def;
      const anyP = p.LP || p.HP, anyK = p.LK || p.HK;
      const grounded = this.grounded && this.state !== 'air';
      if (grounded) {
        // super
        const wantSuper = cmd.special === 'super' || p.SA ||
          ((d.super.btn === 'P' ? anyP : anyK) && this.motion('sup', 34));
        if (wantSuper && this.meter >= 1000) { this.meter = 0; this.startMove(d.super.make(), true); return true; }
        // specials
        let sp = null, H = false;
        if (cmd.special && typeof cmd.special === 'object') { sp = cmd.special.idx; H = cmd.special.H; }
        else if (p.SP) {
          sp = (this.dir === 1 || this.dir === 2 || this.dir === 3) ? 2 : (this.dir === 6 || this.dir === 9) ? 1 : 0;
          H = true;
        } else if (anyP || anyK) {
          const order = this.dir === 3 ? ['dp', 'qcf', 'qcb', 'hcf'] : ['hcf', 'qcf', 'qcb', 'dp'];
          for (const m of order) {
            const idx = d.specials.findIndex(s => s.motion === m && (s.btn === 'P' ? anyP : anyK));
            if (idx >= 0 && this.motion(m, m === 'hcf' ? 26 : 18)) { sp = idx; H = !!(p.HP || p.HK); break; }
          }
        }
        if (sp !== null) {
          const mv = d.specials[sp].make(H);
          if (mv.proj && this.projOut > 0) return false;
          this.startMove(mv);
          return true;
        }
        // throw
        if (p.HP && (this.dir === 4 || this.dir === 6) && this.canThrow(opp, 78 * d.scale)) {
          this.startThrow(opp, { kind: 'normal', dmg: 120 * d.dmg, dur: 26, dir: this.dir === 4 ? -1 : 1 });
          return true;
        }
        const cr = this.dir <= 3;
        for (const b of ['HK', 'HP', 'LK', 'LP']) {
          if (p[b]) { this.startMove(NORMALS[(cr ? 'c' : 's') + b]); return true; }
        }
      } else if (this.state === 'air' && !this.airUsed) {
        for (const b of ['HK', 'HP', 'LK', 'LP']) {
          if (p[b]) { this.airUsed = true; this.startMove(NORMALS['j' + b]); return true; }
        }
      }
      return false;
    }
    canThrow(opp, range) {
      return Math.abs(opp.x - this.x) < range && opp.grounded && opp.throwInv <= 0 &&
        ['idle', 'walk', 'crouch', 'land', 'attack'].includes(opp.state) && !opp.invulnerable() &&
        !(opp.state === 'attack' && opp.move && opp.move.air);
    }
    startMove(m, isSuper) {
      this.move = m; this.mt = 0; this.setState('attack');
      this.hitsDone = 0; this.lastHitT = -99; this.contact = false; this.contactHit = false; this.didCancel = false;
      this.armorLeft = m.armor || 0;
      this.crouching = m.base === 'crouch';
      if (m.superFlash) {
        G.superFreeze = 40; G.superOwner = this; SFX.superStart();
        G.banner = { text: this.def.super.name, t: 0, dur: 60, small: true, color: '#ffd23f' };
      }
      if (m.type !== 'normal' || m.heavy) SFX.whoosh(true); else SFX.whoosh(false);
      if (m.type === 'special' && !isSuper) this.meter = Math.min(1000, this.meter + 25);
    }
    startThrow(opp, td) {
      this.td = Object.assign({ t: 0, victim: opp }, td);
      this.setState('throw'); this.vx = 0; this.move = null;
      opp.setState('thrown'); opp.move = null; opp.vx = 0; opp.vy = 0;
      opp.td = this.td; opp.facing = -this.facing;
      SFX.grab();
    }

    update(cmd, opp) {
      if (this.freeze > 0) { this.freeze--; return; }
      this.t++;
      if (this.throwInv > 0) this.throwInv--;
      if (this.flash > 0) this.flash--;
      const d = this.def;
      const dir = this.relDir(cmd);
      this.dir = dir;
      if (!this.hist.length || this.hist[this.hist.length - 1].d !== dir) {
        this.hist.push({ d: dir, f: G.frame });
        if (this.hist.length > 32) this.hist.shift();
      }
      const fwd = dir === 6 || dir === 9 || dir === 3;
      const back = dir === 4 || dir === 7 || dir === 1;
      const canAct = G.phase === 'fight';
      this.guarding = false;

      switch (this.state) {
        case 'idle': case 'walk': case 'crouch': case 'land': {
          if (this.state === 'land' && this.t < this.landLag) { this.vx *= 0.7; break; }
          if (this.grounded && Math.abs(opp.x - this.x) > 1) this.facing = opp.x > this.x ? 1 : -1;
          if (canAct && this.tryAttack(cmd, opp)) break;
          if (!canAct) { this.setNeutral(dir); break; }
          if (dir >= 7) { this.setState('jsquat'); this.jumpDir = dir === 9 ? 1 : dir === 7 ? -1 : 0; this.vx = 0; break; }
          this.setNeutral(dir);
          const threat = opp.isThreat(this);
          if (this.state === 'walk') {
            if (back && threat) { this.guarding = true; this.vx = 0; }
            else this.vx = (fwd ? d.speed : -d.backSpeed) * this.facing;
            this.walkPh += (fwd ? 0.22 : -0.18) * (d.speed / 3);
          } else { this.vx = 0; if (dir === 1 && threat) this.guarding = true; }
          break;
        }
        case 'jsquat':
          if (this.t >= 4) {
            this.setState('air'); this.vy = d.jumpVy; this.vx = this.jumpDir * d.jumpVx * this.facing;
            this.y = -0.01; this.airUsed = false; this.jumpId++;
          }
          break;
        case 'air':
          if (canAct) this.tryAttack(cmd, opp);
          break;
        case 'attack': this.runMove(cmd, opp); break;
        case 'hitstun': case 'blockstun':
          this.stun--; this.vx *= 0.86;
          if (this.state === 'blockstun') this.guarding = true;
          if (this.stun <= 0) { this.throwInv = 4; this.setNeutral(dir); if (this.state === 'idle' || this.state === 'walk') this.facing = opp.x > this.x ? 1 : -1; }
          break;
        case 'fall': break;
        case 'down':
          this.vx *= 0.8;
          if (this.hp <= 0) { this.setState('ko'); break; }
          if (this.t > 40) { this.setState('getup'); }
          break;
        case 'getup':
          if (this.t > 20) { this.throwInv = 10; this.facing = opp.x > this.x ? 1 : -1; this.setState('idle'); }
          break;
        case 'throw': this.runThrow(); break;
        case 'thrown': break;
        case 'ko': this.vx *= 0.8; break;
        case 'win': break;
      }

      // ---- physics ----
      const airborne = this.y < 0 || this.vy < 0;
      if (airborne && this.state !== 'thrown') {
        let g = d.grav;
        if (this.state === 'attack' && this.move && this.move.rise && this.move.rise.g) g = this.move.rise.g;
        if (this.state === 'fall') g = 0.55;
        this.vy += g; this.y += this.vy;
        if (this.y >= 0) { this.y = 0; this.onLand(); }
      }
      if (this.state !== 'thrown') this.x += this.vx;
      if (this.grounded && ['idle', 'crouch', 'land'].includes(this.state) && !this.guarding) this.vx *= 0.6;

      // scarf
      if (d.acc === 'scarf') this.updateScarf();
      // trails
      if (this.state === 'attack' && this.move && this.move.trail && this.mt > this.move.st && this.mt <= this.move.st + this.move.ac) {
        const sk = this.sk || skeleton(d, IDLE);
        const pt = sk[this.move.limb || 'haF'];
        if (pt) this.trail.push({ x: this.x + this.facing * pt[0], y: GROUND + this.y + pt[1], life: 12 });
      }
      for (const tr of this.trail) tr.life--;
      this.trail = this.trail.filter(t => t.life > 0);
      // monsoon drops
      for (const r of this.rainQ) r.t--;
      for (const r of this.rainQ.filter(r => r.t <= 0)) {
        G.proj.push({ owner: this, x: opp.x + rnd(-70, 70), y: -40, vx: 0, vy: 9, r: 16, dmg: r.dmg * d.dmg, hits: 1, hitEvery: 99, kind: 'drop', hs: 16, bs: 10, push: 1.5, level: 'high', kd: r.last, life: 200, hitT: -99, hitsDone: 0, chip: 0.25 });
      }
      this.rainQ = this.rainQ.filter(r => r.t > 0);
      // displayed health
      this.dispHp = this.hp;
      if (this.redT > 0) this.redT--; else if (this.redHp > this.hp) this.redHp = Math.max(this.hp, this.redHp - 6);
      if (this.comboShow > 0) this.comboShow--;
    }
    setNeutral(dir) {
      const d = this.def;
      if (dir <= 3) { if (this.state !== 'crouch') this.setState('crouch'); this.crouching = true; return; }
      this.crouching = false;
      if (dir === 4 || dir === 6) { if (this.state !== 'walk') this.setState('walk'); }
      else if (this.state !== 'idle') this.setState('idle');
    }
    isThreat(target) {
      if (this.state === 'attack' && this.move && this.mt <= this.move.st + this.move.ac + 2 && Math.abs(this.x - target.x) < 320) return true;
      if (this.state === 'throw') return false;
      for (const p of G.proj) if (p.owner === this && Math.abs(p.x - target.x) < 340) return true;
      return false;
    }
    onLand() {
      if (this.state === 'air') { this.setState('land'); this.landLag = 3; this.vx = 0; }
      else if (this.state === 'attack') {
        const lag = this.move && this.move.landLag ? this.move.landLag : 3;
        this.move = null; this.setState('land'); this.landLag = lag; this.vx = 0;
      } else if (this.state === 'fall') {
        SFX.land(); G.shake = Math.max(G.shake, 6);
        dust(this.x, GROUND, 10);
        if (this.bounce && this.hp > 0) { this.bounce = false; this.vy = -4; this.y = -0.01; this.t = 0; return; }
        this.setState('down'); this.vy = 0;
      } else if (this.state === 'hitstun' || this.state === 'blockstun') { /* keep */ }
      else { this.vy = 0; }
    }

    runMove(cmd, opp) {
      const m = this.move;
      this.mt++;
      const mt = this.mt, st = m.st, ac = m.ac;
      // movement
      if (m.rush) {
        if (mt >= m.rush.from && mt <= m.rush.to) this.vx = m.rush.vx * this.facing * (this.contactHit && m.rush.stopOnHit ? m.rush.stopOnHit / m.rush.vx : 1);
        else if (this.grounded) this.vx *= 0.7;
      } else if (this.grounded && !m.air) this.vx *= 0.7;
      if (mt === st + 1) {
        if (m.rise) { this.vy = m.rise.vy; this.vx = m.rise.vx * this.facing; this.y = -0.01; }
        if (m.proj) this.spawnProj(m.proj);
        if (m.rain) {
          for (let i = 0; i < m.rain.n; i++) this.rainQ.push({ t: 6 + i * m.rain.every, dmg: m.rain.dmg, last: i === m.rain.n - 1 });
        }
      }
      if (m.grab && mt > st && mt <= st + ac && !this.td) {
        if (this.canThrow(opp, m.grab.range * this.def.scale) && !(opp.state === 'attack' && opp.move && opp.move.rise)) {
          this.startThrow(opp, { kind: m.grab.kind, dmg: m.grab.dmg * this.def.dmg, dur: m.grab.dur, dir: 1 });
          return;
        }
      }
      // cancel into special on contact
      if (m.cancel && this.contact && !this.didCancel && mt <= st + ac + 8) {
        const p = cmd.press;
        if (cmd.special || p.SP || p.SA || p.LP || p.HP || p.LK || p.HK) {
          const prev = this.move;
          this.state = 'idle';
          const ok = this.trySpecialOnly(cmd, opp);
          if (ok) { this.didCancel = true; return; }
          this.state = 'attack'; this.move = prev;
          if (m.chain && mt > st + ac && (p.LP || p.LK)) {
            const cr = this.dir <= 3;
            this.startMove(NORMALS[(cr ? 'c' : 's') + (p.LP ? 'LP' : 'LK')]);
            return;
          }
        }
      }
      // end
      const total = st + ac + m.rc;
      if (m.air || m.rise) {
        if (this.grounded && mt > st && this.vy >= 0) { this.onLand(); }
        return;
      }
      if (mt >= total) {
        this.move = null;
        this.setNeutral(this.dir);
        if (this.state === 'idle' || this.state === 'walk') this.facing = opp.x > this.x ? 1 : -1;
      }
    }
    trySpecialOnly(cmd, opp) {
      const p = Object.assign({}, cmd.press);
      // only specials/supers count as cancels
      const d = this.def;
      const anyP = p.LP || p.HP, anyK = p.LK || p.HK;
      if ((cmd.special === 'super' || p.SA || ((d.super.btn === 'P' ? anyP : anyK) && this.motion('sup', 34))) && this.meter >= 1000) {
        this.meter = 0; this.startMove(d.super.make(), true); return true;
      }
      let sp = null, H = true;
      if (cmd.special && typeof cmd.special === 'object') { sp = cmd.special.idx; H = cmd.special.H; }
      else if (p.SP) sp = (this.dir <= 3) ? 2 : (this.dir === 6 || this.dir === 9) ? 1 : 0;
      else {
        const order = this.dir === 3 ? ['dp', 'qcf', 'qcb', 'hcf'] : ['hcf', 'qcf', 'qcb', 'dp'];
        for (const m of order) {
          const idx = d.specials.findIndex(s => s.motion === m && (s.btn === 'P' ? anyP : anyK));
          if (idx >= 0 && this.motion(m, m === 'hcf' ? 26 : 18)) { sp = idx; H = !!(p.HP || p.HK); break; }
        }
      }
      if (sp === null) return false;
      const mv = d.specials[sp].make(H);
      if (mv.proj && this.projOut > 0) return false;
      this.startMove(mv);
      return true;
    }
    spawnProj(pr) {
      const s = this.def.scale;
      const p = Object.assign({
        owner: this, x: this.x + this.facing * 62 * s, y: GROUND + this.y - 92 * s, vx: pr.vx * this.facing, vy: 0,
        hits: 1, hitEvery: 99, life: 260, hitT: -99, hitsDone: 0, level: 'mid', chip: 0.25,
      }, pr);
      p.vx = pr.vx * this.facing;
      p.dmg = pr.dmg * this.def.dmg;
      p.dir = this.facing;
      G.proj.push(p);
      this.projOut++;
      SFX.proj();
    }
    runThrow() {
      const td = this.td, v = td.victim;
      td.t++;
      const t = td.t, f = this.facing;
      if (td.kind === 'normal') {
        v.x = this.x + f * 46 * this.def.scale; v.y = -Math.min(t, 10) * 2;
        if (t === 12) {
          if (td.dir < 0) { v.x = this.x - f * 50; }
          this.releaseVictim(v, td.dir * f * 6.5, -7, td.dmg);
        }
      } else if (td.kind === 'slam') {
        if (t <= 16) { v.x = this.x + f * 40; v.y = -ease(t / 16) * 120; }
        else if (t <= 22) { v.x = this.x + f * 52; v.y = -120 + ((t - 16) / 6) * 120; }
        if (t === 22) { v.y = 0; this.releaseVictim(v, f * 2, -5, td.dmg, true); G.shake = 14; }
      } else if (td.kind === 'super') {
        const cyc = 24, k = Math.floor((t - 1) / cyc), tt = ((t - 1) % cyc) + 1;
        if (k < 3) {
          v.x = this.x + f * (40 + Math.sin(tt / cyc * Math.PI) * 30);
          v.y = -Math.sin(tt / cyc * Math.PI) * (90 + k * 30);
          if (tt === cyc) {
            G.shake = 12; SFX.hit(true); dust(v.x, GROUND, 14);
            sparks(v.x, GROUND - 20, '#ffd23f', 14, true);
            const dmg = td.dmg / 3;
            v.hp = Math.max(0, v.hp - dmg); v.redT = 30;
            this.meter = Math.min(1000, this.meter + 10);
            this.combo = k + 1; this.comboShow = 60;
            if (k === 2) { v.y = 0; this.releaseVictim(v, f * 7, -9, 0, true); }
          }
        }
      }
      if (t >= td.dur) { this.td = null; this.setState('idle'); this.facing = v.x > this.x ? 1 : -1; }
    }
    releaseVictim(v, vx, vy, dmg, heavy) {
      v.td = null;
      if (dmg) { v.hp = Math.max(0, v.hp - dmg); v.redT = 30; SFX.hit(true); sparks(v.x, GROUND + v.y - 50, '#ffffff', 12, true); }
      v.setState('fall'); v.vx = vx; v.vy = vy; v.y = Math.min(v.y, -0.01);
      v.lastHit = this; v.bounce = !!heavy;
      this.meter = Math.min(1000, this.meter + 60);
      G.shake = Math.max(G.shake, heavy ? 12 : 7);
    }
    updateScarf() {
      const sk = this.sk; if (!sk) return;
      const ax = this.x + this.facing * sk.nk[0] * this.spin, ay = GROUND + this.y + sk.nk[1] + 4;
      if (!this.scarf.length) for (let i = 0; i < 7; i++) this.scarf.push([ax - this.facing * i * 9, ay + i * 2]);
      this.scarf[0] = [ax, ay];
      for (let i = 1; i < this.scarf.length; i++) {
        const p = this.scarf[i], q = this.scarf[i - 1];
        p[0] -= this.facing * 0.9 + this.vx * 0.12; p[1] += 0.5 + Math.sin(G.frame * 0.25 + i) * 0.35;
        const dx = p[0] - q[0], dy = p[1] - q[1], dl = Math.hypot(dx, dy) || 1;
        p[0] = q[0] + dx / dl * 9; p[1] = q[1] + dy / dl * 9;
      }
    }

    // ---- pose ----
    pose() {
      const d = this.def;
      const t = this.t;
      switch (this.state) {
        case 'idle': case 'land': {
          if (this.state === 'land' && this.t < 3) return lerpPose(CROUCH, IDLE, 0.5);
          const b = Math.sin(G.frame * 0.09 + this.side * 2) * 0.05;
          if (this.guarding) return this.crouching ? CBLOCK : BLOCK;
          return pz(IDLE, { lean: IDLE.lean + b * 0.5, fa: [0.95 + b, 1.9 - b], ba: [0.55 + b, 2.1], fl: [0.38, 0.35 + b * 2], bl: [-0.32, 0.12 + b * 2] });
        }
        case 'walk': {
          if (this.guarding) return BLOCK;
          const s = Math.sin(this.walkPh);
          return pz(IDLE, { fl: [0.32 + 0.32 * s, 0.3 + 0.45 * Math.max(0, -s)], bl: [-0.28 - 0.32 * s, 0.12 + 0.45 * Math.max(0, s)] });
        }
        case 'crouch': return this.guarding ? CBLOCK : CROUCH;
        case 'jsquat': return lerpPose(IDLE, CROUCH, 0.6);
        case 'air': return lerpPose(IDLE, JUMP, clamp(t / 8, 0, 1));
        case 'blockstun': return this.crouching ? CBLOCK : BLOCK;
        case 'hitstun': return this.crouching ? CHIT : lerpPose(HIT, IDLE, clamp(t / (t + this.stun + 1), 0, 0.5));
        case 'fall': return pz(FALL, { rot: clamp(-0.4 - t * 0.05, -1.4, 0) });
        case 'down': case 'ko': return DOWN;
        case 'getup': return lerpPose(DOWN, CROUCH, ease(clamp(t / 18, 0, 1)));
        case 'win': {
          const k = ease(clamp(t / 20, 0, 1));
          const w = d.id === 'bruna' ? pz(WIN, { ba: [2.9, 0.2], fa: [2.9, 0.2] }) : d.id === 'tamsin' ? pz(WIN, { fa: [1.2, 1.6], open: true }) : d.id === 'nova' ? pz(WIN, { fa: [2.6, 0.5], ba: [2.7, 0.4], lean: -0.15 }) : WIN;
          return lerpPose(IDLE, w, k);
        }
        case 'throw': {
          const td = this.td; if (!td) return IDLE;
          if (td.kind === 'normal') return lerpPose(GRAB, TOSS, clamp((td.t - 6) / 6, 0, 1));
          if (td.kind === 'slam') return td.t < 16 ? lerpPose(GRAB, TOSS, td.t / 16) : lerpPose(TOSS, pz(CROUCH, { fa: [1.4, 0.3], ba: [1.3, 0.4], lean: 0.6 }), clamp((td.t - 16) / 6, 0, 1));
          const tt = ((td.t - 1) % 24) / 24;
          return lerpPose(GRAB, TOSS, Math.sin(tt * Math.PI));
        }
        case 'thrown': {
          const td = this.td;
          const k = td ? td.t : t;
          return pz(HIT, { rot: td && td.kind !== 'normal' ? -k * 0.18 : -k * 0.08, noContact: true });
        }
        case 'attack': {
          const m = this.move; if (!m) return IDLE;
          const base = m.base === 'crouch' ? CROUCH : m.base === 'jump' ? JUMP : IDLE;
          const mt = this.mt, st = m.st, ac = m.ac;
          let p;
          if (mt <= st) {
            const a = st * 0.6;
            p = mt < a ? lerpPose(base, m.wind, ease(mt / a)) : lerpPose(m.wind, m.strike, ease((mt - a) / (st - a)));
          } else if (mt <= st + ac || m.rise || m.air) {
            p = m.strike;
            if (m.rise && mt > st + ac) p = lerpPose(m.strike, JUMP, clamp((mt - st - ac) / 10, 0, 1));
            if (m.air && mt > st + ac) p = lerpPose(m.strike, JUMP, clamp((mt - st - ac) / 6, 0, 1));
            if (m.alt && Math.floor(mt / 3) % 2) p = pz(m.strike, { fl: [0.7, 1.4], bl: [1.6, 0.05] });
          } else {
            p = lerpPose(m.strike, base === JUMP ? IDLE : base, ease(clamp((mt - st - ac) / Math.max(1, m.rc), 0, 1)));
          }
          if (m.flip && mt > st) p = pz(p, { rot: -TAU * clamp((mt - st) / (ac + 4), 0, 1), noContact: true });
          return p;
        }
      }
      return IDLE;
    }
    computeSkel() {
      const p = this.pose();
      this.curPose = p;
      this.sk = skeleton(this.def, p);
      const m = this.move;
      this.spin = (this.state === 'attack' && m && m.spinVis && this.mt > m.st && this.mt <= m.st + m.ac) ? Math.cos((this.mt - m.st) * 0.55) : 1;
      if (Math.abs(this.spin) < 0.15) this.spin = this.spin < 0 ? -0.15 : 0.15;
    }
    worldPt(name) {
      const p = this.sk[name];
      return [this.x + this.facing * p[0], GROUND + this.y + p[1]];
    }
    hurtCircles() {
      const sk = this.sk, s = this.def.scale * this.def.bulk;
      const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const list = [
        [sk.hd, sk.R + 3], [mid(sk.hip, sk.nk), 20 * s], [sk.nk, 16 * s], [sk.hip, 17 * s],
        [sk.knF, 13 * s], [sk.knB, 13 * s], [sk.ftF, 11 * s], [sk.ftB, 11 * s], [sk.elF, 10 * s], [sk.haF, 9 * s],
        [mid(sk.hip, sk.knF), 13 * s], [mid(sk.hip, sk.knB), 13 * s],
      ];
      return list.map(([p, r]) => [this.x + this.facing * p[0], GROUND + this.y + p[1], r]);
    }
    hitPoint() {
      const m = this.move;
      let p = this.sk[m.limb];
      if (m.limb === 'haF' && this.def.reach) {
        const e = this.sk.elF, h = this.sk.haF;
        const dx = h[0] - e[0], dy = h[1] - e[1], l = Math.hypot(dx, dy) || 1;
        p = [h[0] + dx / l * this.def.reach, h[1] + dy / l * this.def.reach];
      }
      if (m.limb === 'sh') p = [this.sk.sh[0] + 10, this.sk.sh[1] + 10];
      return [this.x + this.facing * p[0], GROUND + this.y + p[1], m.r * this.def.scale];
    }
  }

  // ====================================================================
  //  COMBAT RESOLUTION
  // ====================================================================
  function detect(att, def) {
    if (att.state !== 'attack' || !att.move || !att.move.limb) return null;
    const m = att.move;
    if (att.mt <= m.st || att.mt > m.st + m.ac) return null;
    if (att.hitsDone >= m.hits) return null;
    if (att.mt - att.lastHitT < m.hitEvery) return null;
    if (def.invulnerable()) return null;
    const hp = att.hitPoint();
    for (const c of def.hurtCircles()) {
      if (Math.hypot(c[0] - hp[0], c[1] - hp[1]) < c[2] + hp[2]) return { x: (c[0] + hp[0]) / 2, y: (c[1] + hp[1]) / 2 };
    }
    return null;
  }

  function isBlocking(def, src, level) {
    if (!def.grounded) return false;
    if (!['idle', 'walk', 'crouch', 'blockstun', 'land'].includes(def.state)) return false;
    if (def.state === 'land' && def.t < def.landLag) return false;
    const away = src.x > def.x ? -1 : 1;
    const cmdX = def.lastCmd ? def.lastCmd.x : 0, cmdY = def.lastCmd ? def.lastCmd.y : 0;
    if (cmdX !== away || cmdY < 0) return false;
    const crouch = cmdY > 0;
    if (level === 'low' && !crouch) return false;
    if (level === 'high' && crouch) return false;
    return true;
  }

  function applyHit(att, def, m, pt, srcX, opts) {
    opts = opts || {};
    const last = opts.last;
    const dmgBase = opts.dmg !== undefined ? opts.dmg : m.dmg * att.def.dmg;
    const level = m.level || 'mid';
    const pushDir = srcX < def.x ? 1 : -1;
    const heavy = m.heavy || m.type === 'special';
    // armor
    if (def.state === 'attack' && def.move && def.armorLeft > 0 && def.mt <= def.move.armorUntil) {
      def.armorLeft--; def.hp = Math.max(1, def.hp - dmgBase * 0.5); def.redT = 30; def.flash = 8;
      att.freeze = 10; def.freeze = 10; G.shake = 6; SFX.block();
      sparks(pt.x, pt.y, '#ffb000', 8, false);
      return 'armor';
    }
    if (isBlocking(def, { x: srcX }, level)) {
      def.setState('blockstun'); def.stun = m.bs || 12; def.vx = pushDir * (m.push || 4) * 0.9;
      def.crouching = def.lastCmd.y > 0;
      if (m.chip) def.hp = Math.max(0, def.hp - dmgBase * m.chip);
      def.redT = 20;
      const f = heavy ? 9 : 6; def.freeze = f; if (!opts.proj) att.freeze = f;
      att.meter = Math.min(1000, att.meter + dmgBase * 0.3);
      def.meter = Math.min(1000, def.meter + dmgBase * 0.2);
      sparks(pt.x, pt.y, '#7fd4ff', 7, false); SFX.block();
      def.lastHit = att;
      if (def.hp <= 0) { def.setState('fall'); def.vy = -6; def.vx = pushDir * 3; def.y = -0.01; }
      return 'block';
    }
    // hit
    const inCombo = ['hitstun', 'fall'].includes(def.state);
    att.combo = inCombo ? att.combo + 1 : 1;
    if (att.combo >= 2) att.comboShow = 70;
    const scale = Math.max(0.3, 1 - 0.1 * Math.max(0, att.combo - 2));
    const dmg = dmgBase * scale;
    def.hp = Math.max(0, def.hp - dmg); def.redT = 35; def.flash = 6;
    att.meter = Math.min(1000, att.meter + dmg * 0.7);
    def.meter = Math.min(1000, def.meter + dmg * 0.4);
    const kd = m.kd || (m.kdLast && last) || !def.grounded || def.hp <= 0;
    if (kd) {
      def.setState('fall'); def.move = null; def.td = null;
      def.vy = def.hp <= 0 ? -9 : (m.limb === 'haB' && m.rise ? -10 : -7); def.vx = pushDir * (def.hp <= 0 ? 5 : 3.5); def.y = Math.min(def.y, -0.01);
    } else {
      def.setState('hitstun'); def.move = null; def.stun = m.hs || 16; def.vx = pushDir * (m.push || 4);
      def.crouching = def.lastCmd && def.lastCmd.y > 0;
    }
    const f = heavy ? 12 : 8;
    def.freeze = f; if (!opts.proj) att.freeze = f;
    G.shake = Math.max(G.shake, heavy ? 8 : 3);
    sparks(pt.x, pt.y, heavy ? '#ffe36b' : '#ffffff', heavy ? 14 : 8, heavy);
    SFX.hit(heavy);
    def.lastHit = att;
    return 'hit';
  }

  function resolveCombat() {
    const [a, b] = G.f;
    const h1 = detect(a, b), h2 = detect(b, a);
    const m1 = a.move, m2 = b.move;
    const run = (att, def, h, m) => {
      if (!h || !m) return;
      att.hitsDone++; att.lastHitT = att.mt;
      const last = att.hitsDone >= m.hits;
      const r = applyHit(att, def, m, h, att.x, { last });
      att.contact = true; if (r === 'hit') att.contactHit = true;
    };
    run(a, b, h1, m1); run(b, a, h2, m2);
  }

  function updateProjectiles() {
    for (const p of G.proj) {
      if (p.dead) continue;
      p.life--;
      const opp = G.f[0] === p.owner ? G.f[1] : G.f[0];
      p.x += p.vx * (p.slowed ? 0.25 : 1); p.y += p.vy;
      p.slowed = false;
      if (p.kind === 'drop' && p.y > GROUND - 8) { p.dead = true; splash(p.x, GROUND); continue; }
      if (p.life <= 0 || p.x < G.cam - 120 || p.x > G.cam + W + 120) { p.dead = true; continue; }
      // vs projectiles
      for (const q of G.proj) {
        if (q === p || q.dead || q.owner === p.owner || q.kind === 'drop' || p.kind === 'drop') continue;
        if (Math.hypot(q.x - p.x, q.y - p.y) < q.r + p.r) {
          p.hits--; q.hits--;
          sparks((p.x + q.x) / 2, (p.y + q.y) / 2, '#ffffff', 10, true); SFX.block();
          if (p.hits <= p.hitsDone) p.dead = true;
          if (q.hits <= q.hitsDone) q.dead = true;
        }
      }
      if (p.dead) continue;
      // vs opponent
      if (opp.invulnerable()) continue;
      if (opp.state === 'attack' && opp.move && opp.move.projInvul && opp.mt >= opp.move.projInvul[0] && opp.mt <= opp.move.projInvul[1]) continue;
      if (p.hitT > 0 && G.frame - p.hitT < p.hitEvery) { p.slowed = true; continue; }
      for (const c of opp.hurtCircles()) {
        if (Math.hypot(c[0] - p.x, c[1] - p.y) < c[2] + p.r) {
          p.hitsDone++; p.hitT = G.frame;
          const last = p.hitsDone >= p.hits;
          applyHit(p.owner, opp, { dmg: p.dmg, hs: p.hs, bs: p.bs, push: p.push, level: p.level, kd: p.kd, kdLast: p.kdLast, chip: p.chip, type: 'special', heavy: true }, { x: p.x, y: p.y }, p.x - p.vx * 3, { proj: true, last, dmg: p.dmg });
          if (last) p.dead = true; else p.slowed = true;
          break;
        }
      }
    }
    for (const p of G.proj) if (p.dead && !p.counted) { p.counted = true; if (p.kind !== 'drop') p.owner.projOut = Math.max(0, p.owner.projOut - 1); }
    G.proj = G.proj.filter(p => !p.dead);
  }

  function resolvePush() {
    const [a, b] = G.f;
    const s = (a.def.scale * a.def.bulk + b.def.scale * b.def.bulk) / 2;
    const minD = 44 * s;
    const yOverlap = Math.abs(a.y - b.y) < 80 && a.state !== 'thrown' && b.state !== 'thrown';
    if (yOverlap) {
      const dx = b.x - a.x, ad = Math.abs(dx);
      if (ad < minD) {
        const push = (minD - ad) / 2;
        let sgn = dx === 0 ? (a.facing) : Math.sign(dx);
        // crossing during jump: allow side switch when airborne
        a.x -= sgn * push; b.x += sgn * push;
      }
    }
    // max distance & walls
    const maxD = W - 80;
    if (Math.abs(a.x - b.x) > maxD) {
      // whoever is moving faster (away) is pulled back
      if (a.x < b.x) { if (b.x - a.x > maxD) { if (Math.abs(a.vx) > Math.abs(b.vx)) a.x = b.x - maxD; else b.x = a.x + maxD; } }
      else { if (a.x - b.x > maxD) { if (Math.abs(a.vx) > Math.abs(b.vx)) a.x = b.x + maxD; else b.x = a.x - maxD; } }
    }
    for (const f of G.f) {
      const wl = 30, wr = STAGE_W - 30;
      if (f.x < wl || f.x > wr) {
        const over = f.x < wl ? wl - f.x : f.x - wr;
        const dirToWall = f.x < wl ? -1 : 1;
        f.x = clamp(f.x, wl, wr);
        // corner pushback goes to the attacker
        if ((f.state === 'hitstun' || f.state === 'blockstun') && f.lastHit && f.lastHit.grounded) f.lastHit.x -= dirToWall * over;
      }
    }
  }

  // ====================================================================
  //  EFFECTS
  // ====================================================================
  function sparks(x, y, col, n, big) {
    for (let i = 0; i < n; i++) {
      const a = rnd(0, TAU), sp = rnd(2, big ? 9 : 6);
      G.fx.push({ type: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rnd(10, 18), max: 18, col });
    }
    G.fx.push({ type: 'ring', x, y, r: 6, life: 10, max: 10, col, big });
  }
  function dust(x, y, n) {
    for (let i = 0; i < n; i++) G.fx.push({ type: 'dust', x: x + rnd(-30, 30), y: y - rnd(0, 6), vx: rnd(-2, 2), vy: rnd(-1.6, -0.2), life: rnd(20, 34), max: 34, col: 'rgba(220,210,190,' });
  }
  function splash(x, y) {
    for (let i = 0; i < 6; i++) G.fx.push({ type: 'spark', x, y, vx: rnd(-3, 3), vy: rnd(-5, -1), life: 14, max: 14, col: '#9fd8ff' });
  }
  function updateFx() {
    for (const p of G.fx) {
      p.life--;
      if (p.type === 'spark') { p.x += p.vx; p.y += p.vy; p.vx *= 0.88; p.vy *= 0.88; p.vy += 0.15; }
      else if (p.type === 'dust') { p.x += p.vx; p.y += p.vy; p.vx *= 0.95; }
      else if (p.type === 'ring') p.r += p.big ? 5 : 3.2;
    }
    G.fx = G.fx.filter(p => p.life > 0);
  }

  // ====================================================================
  //  CPU AI
  // ====================================================================
  class CPU {
    constructor(lv) { this.lv = lv; this.plan = 'hold'; this.planT = 0; this.cool = 0; this.seenJump = -1; this.blockHold = 0; this.blockY = 0; }
    cmd(f, o) {
      const out = { x: 0, y: 0, press: {}, special: null };
      if (G.phase !== 'fight') return out;
      const lv = this.lv;
      const dx = o.x - f.x, dist = Math.abs(dx);
      const fwd = Math.sign(dx) || f.facing, back = -fwd;
      const ai = f.def.ai;
      if (this.cool > 0) this.cool--;
      const react = Math.round(L(14, 5, lv));

      // --- keep blocking ---
      if (this.blockHold > 0) { this.blockHold--; out.x = back; out.y = this.blockY; }

      // --- defense: incoming attack ---
      if (o.state === 'attack' && o.move && o.mt >= react && o.mt <= o.move.st + o.move.ac && dist < 260 && f.neutral()) {
        if (Math.random() < 0.25 + lv * 0.6) {
          this.blockHold = 14; out.x = back;
          this.blockY = o.move.level === 'low' ? 1 : (o.move.level === 'high' ? 0 : (Math.random() < 0.5 ? 1 : 0));
          out.y = this.blockY;
          return out;
        }
      }
      for (const p of G.proj) {
        if (p.owner === o && Math.sign(f.x - p.x) === Math.sign(p.vx) && Math.abs(p.x - f.x) < 220 && f.neutral()) {
          if (Math.random() < 0.06 + lv * 0.1 && Math.abs(p.x - f.x) > 120 && lv > 0.5) { out.x = fwd; out.y = -1; return out; }
          this.blockHold = 10; this.blockY = 0; out.x = back; out.y = 0; return out;
        }
      }
      if (this.blockHold > 0) return out;
      if (!f.neutral() && f.state !== 'attack') return out;

      // --- combo cancel ---
      if (f.state === 'attack' && f.contactHit && f.move && f.move.cancel && !f.didCancel && Math.random() < 0.3 + lv * 0.5) {
        if (f.meter >= 1000 && Math.random() < 0.5) { out.special = 'super'; return out; }
        const idx = ai.rush !== undefined ? ai.rush : 0;
        out.special = { idx, H: Math.random() < 0.6 };
        return out;
      }
      if (f.state === 'attack') return out;

      // --- anti air ---
      if ((o.state === 'air' || (o.state === 'attack' && o.move && o.move.air)) && o.jumpId !== this.seenJump && dist < 210 && o.y < -50 && Math.sign(o.vx) === -Math.sign(dx)) {
        this.seenJump = o.jumpId;
        if (Math.random() < 0.2 + lv * 0.65) {
          if (ai.aa >= 0 && Math.random() < 0.7) out.special = { idx: ai.aa, H: dist < 120 };
          else { out.y = 1; out.press.HP = 1; }
          return out;
        }
      }
      if (this.cool > 0) { this.move(out, fwd, back, dist); return out; }

      // --- punish whiffs ---
      if (o.state === 'attack' && o.move && o.mt > o.move.st + o.move.ac && (o.move.rc || 0) > 12 && dist < 150 && Math.random() < lv * 0.5) {
        this.cool = 20;
        if (f.meter >= 1000) { out.special = 'super'; return out; }
        out.press.HP = 1; return out;
      }
      if (o.state === 'land' && o.landLag > 8 && dist < 150 && Math.random() < lv * 0.5) {
        this.cool = 20; out.press.HK = 1; return out;
      }

      // --- offense ---
      if (dist < 90 && Math.random() < 0.05 + lv * 0.12) {
        this.cool = Math.round(L(30, 12, lv));
        const r = Math.random();
        if (ai.grab !== undefined && r < 0.35 && o.neutral()) { out.special = { idx: ai.grab, H: true }; return out; }
        if (r < 0.5 && o.neutral()) { out.x = fwd; out.press.HP = 1; return out; }
        if (r < 0.75) { out.y = 1; out.press.LK = 1; return out; }
        if (r < 0.88) { out.press.LP = 1; return out; }
        out.y = 1; out.press.HK = 1; return out;
      }
      if (dist >= 90 && dist < 160 && Math.random() < 0.03 + lv * 0.05) {
        this.cool = 25;
        const r = Math.random();
        if (r < 0.4) out.press.HK = 1;
        else if (r < 0.7) { out.y = 1; out.press.HK = 1; }
        else if (ai.spin !== undefined) out.special = { idx: ai.spin, H: true };
        else out.press.HP = 1;
        return out;
      }
      if (dist > 280 && ai.proj !== undefined && f.projOut === 0 && Math.random() < 0.012 + lv * 0.025) {
        this.cool = 30; out.special = { idx: ai.proj, H: Math.random() < 0.5 }; return out;
      }
      if (dist > 170 && dist < 330 && ai.rush !== undefined && Math.random() < 0.004 + lv * 0.006) {
        this.cool = 40; out.special = { idx: ai.rush, H: true }; return out;
      }
      if (dist > 160 && dist < 300 && Math.random() < 0.006 + lv * 0.006) {
        this.cool = 50; this.plan = 'jumpin'; out.x = fwd; out.y = -1; return out;
      }
      if (f.meter >= 1000 && dist < 180 && Math.random() < 0.006) { out.special = 'super'; this.cool = 60; return out; }
      this.move(out, fwd, back, dist);
      // air attack during jump-in
      return out;
    }
    move(out, fwd, back, dist) {
      this.planT--;
      if (this.planT <= 0) {
        const r = Math.random();
        this.plan = dist > 300 ? (r < 0.7 ? 'approach' : 'hold') : dist < 110 ? (r < 0.4 ? 'retreat' : r < 0.7 ? 'hold' : 'crouch') : (r < 0.55 ? 'approach' : r < 0.75 ? 'hold' : 'retreat');
        this.planT = 12 + Math.random() * 30;
      }
      if (this.plan === 'approach') out.x = fwd;
      else if (this.plan === 'retreat') out.x = back;
      else if (this.plan === 'crouch') { out.y = 1; out.x = Math.random() < 0.5 ? back : 0; }
    }
    airCmd(f, o) {
      const out = { x: 0, y: 0, press: {}, special: null };
      if (f.state === 'air' && !f.airUsed && Math.abs(o.x - f.x) < 130 && f.vy > -2) {
        out.press[Math.random() < 0.6 ? 'HK' : 'HP'] = 1;
      }
      return out;
    }
  }

  // ====================================================================
  //  MATCH FLOW
  // ====================================================================
  let cpu = null;
  function startMatch() {
    const d1 = DEFS[G.sel[0]], d2 = DEFS[G.sel[1]];
    G.f = [new Fighter(d1, 0), new Fighter(d2, 1)];
    G.wins = [0, 0]; G.round = 1;
    G.stage = G.mode === 'cpu' ? d2.stage : d1.stage;
    if (G.mode === 'cpu') cpu = new CPU(G.cpuLevel);
    startRound();
    G.scene = 'fight';
  }
  function startRound() {
    G.f[0].reset(STAGE_W / 2 - 150); G.f[1].reset(STAGE_W / 2 + 150);
    G.f[0].facing = 1; G.f[1].facing = -1;
    G.proj = []; G.fx = []; G.timer = 99; G.timerT = 0; G.phase = 'intro'; G.phaseT = 0; G.slow = 0;
    G.cam = STAGE_W / 2 - W / 2; G.superFreeze = 0; G.winner = -1;
    G.banner = { text: 'ROUND ' + G.round, t: 0, dur: 70, color: '#ffffff' };
    if (G.round === 1) G.f.forEach(f => (f.meter = 0));
  }
  function commandFor(i) {
    const f = G.f[i], o = G.f[1 - i];
    const ai = (G.mode === 'cpu' && i === 1) ? cpu : (G.demoAI && i === 0 ? G.demoAI : null);
    if (ai) {
      const c = f.state === 'air' ? ai.airCmd(f, o) : ai.cmd(f, o);
      f.lastCmd = c;
      return c;
    }
    const inp = framedInput(i);
    const c = {
      x: (inp.held.r ? 1 : 0) - (inp.held.l ? 1 : 0),
      y: (inp.held.d ? 1 : 0) - (inp.held.u ? 1 : 0),
      press: inp.press, special: null,
    };
    f.lastCmd = c;
    return c;
  }

  function stepFight() {
    G.phaseT++;
    if (G.phase === 'intro') {
      if (G.phaseT === 72) { G.banner = { text: 'FIGHT!', t: 0, dur: 45, color: '#ff4d4d' }; SFX.bell(); G.phase = 'fight'; G.phaseT = 0; }
    }
    if (G.superFreeze > 0) {
      G.superFreeze--;
      updateFx();
      return;
    }
    if (G.slow > 0) { G.slow--; if (G.slow % 3 !== 0) { updateFx(); return; } }

    const c0 = commandFor(0), c1 = commandFor(1);
    const [a, b] = G.f;
    a.update(c0, b); b.update(c1, a);
    a.computeSkel(); b.computeSkel();
    resolvePush();
    resolveCombat();
    updateProjectiles();
    updateFx();
    a.computeSkel(); b.computeSkel();

    // camera
    const target = clamp((a.x + b.x) / 2 - W / 2, 0, STAGE_W - W);
    G.cam = L(G.cam, target, 0.15);
    if (G.shake > 0) G.shake = Math.max(0, G.shake - 0.6);

    if (G.phase === 'fight') {
      G.timerT++;
      if (G.timerT >= 60) { G.timerT = 0; G.timer = Math.max(0, G.timer - 1); }
      const ko0 = a.hp <= 0, ko1 = b.hp <= 0;
      if (ko0 || ko1) {
        G.phase = 'ko'; G.phaseT = 0; G.slow = 90;
        G.winner = ko0 && ko1 ? 2 : ko0 ? 1 : 0;
        G.banner = { text: G.winner === 2 ? 'DOUBLE K.O.' : 'K.O.', t: 0, dur: 110, color: '#ff3b3b', big: true };
        SFX.ko();
      } else if (G.timer <= 0) {
        G.phase = 'ko'; G.phaseT = 0;
        G.winner = a.hp === b.hp ? 2 : a.hp > b.hp ? 0 : 1;
        G.banner = { text: 'TIME OVER', t: 0, dur: 110, color: '#ffd23f', big: true };
      }
    } else if (G.phase === 'ko') {
      const settled = G.f.every(f => !['fall', 'thrown', 'attack', 'hitstun', 'blockstun', 'throw'].includes(f.state) && f.grounded);
      if (G.phaseT === 130 || (G.phaseT > 130 && settled && !G.winShown)) {
        if (settled) {
          G.winShown = true;
          if (G.winner < 2) {
            const w = G.f[G.winner];
            w.setState('win'); w.move = null;
            const perfect = w.hp >= w.def.hp;
            G.banner = { text: (perfect ? 'PERFECT! ' : '') + w.def.name + ' WINS', t: 0, dur: 120, color: '#ffffff' };
          } else G.banner = { text: 'DRAW', t: 0, dur: 120, color: '#ffffff' };
          G.endAt = G.phaseT + 150;
        } else G.phaseT = 129;
      }
      if (G.winShown && G.phaseT >= G.endAt) {
        G.winShown = false;
        if (G.winner === 0 || G.winner === 2) G.wins[0]++;
        if (G.winner === 1 || G.winner === 2) G.wins[1]++;
        if ((G.wins[0] >= 2 || G.wins[1] >= 2) || G.round >= 5) {
          let mw = G.wins[0] > G.wins[1] ? 0 : G.wins[1] > G.wins[0] ? 1 : 1;
          G.matchWinner = mw;
          G.scene = 'result'; G.sceneT = 0; G.continueT = 600;
        } else { G.round++; startRound(); }
      }
    }
  }

  // ====================================================================
  //  RENDERING — FIGHTERS
  // ====================================================================
  const OUT = '#120c14';
  function segLine(a, b, w, col) {
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
    ctx.strokeStyle = OUT; ctx.lineWidth = w + 5; ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke();
  }
  function circ(p, r, col, outline = true) {
    ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, TAU);
    if (outline) { ctx.fillStyle = OUT; ctx.beginPath(); ctx.arc(p[0], p[1], r + 2.5, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, TAU); }
    ctx.fillStyle = col; ctx.fill();
  }

  function drawBody(def, sk, pose, opt) {
    opt = opt || {};
    const s = def.scale, bk = def.bulk, c = def.col;
    const flash = opt.flash;
    const col = k => flash ? '#ffffff' : c[k];
    const dk = k => flash ? '#dddddd' : shade(c[k], -0.28);
    const wUA = 13 * s * bk, wFA = 11.5 * s * bk, wTH = 16 * s * bk, wSH = 13.5 * s * bk, wT = 27 * s * bk;
    // back arm
    const drawArm = (key, back) => {
      const sh = sk.sh, el = sk['el' + key], ha = sk['ha' + key];
      segLine(sh, el, wUA, back ? dk('sleeve') : col('sleeve'));
      segLine(el, ha, wFA, back ? shade(c.skin, -0.2) : col('skin'));
      circ(ha, 7.5 * s * bk, back ? shade(c.skin, -0.2) : col('skin'));
      if (def.id === 'bruna' || def.id === 'kai') {
        // wrist band
        const t = 0.72, wp = [L(el[0], ha[0], t), L(el[1], ha[1], t)];
        ctx.beginPath(); ctx.moveTo(L(el[0], ha[0], 0.65), L(el[1], ha[1], 0.65)); ctx.lineTo(L(el[0], ha[0], 0.85), L(el[1], ha[1], 0.85));
        ctx.strokeStyle = def.id === 'kai' ? (back ? shade(c.belt, -0.3) : c.belt) : (back ? '#555' : '#8a8f99'); ctx.lineWidth = wFA + 1; ctx.stroke();
        void wp;
      }
    };
    const drawLeg = (key, back) => {
      const hip = sk.hip, kn = sk['kn' + key], ft = sk['ft' + key];
      segLine(hip, kn, wTH, back ? dk('pants') : col('pants'));
      segLine(kn, ft, wSH, back ? dk('pants') : col('pants'));
      const dx = ft[0] - kn[0], dy = ft[1] - kn[1], l = Math.hypot(dx, dy) || 1;
      const fw = [dy / l, -dx / l];
      const toe = [ft[0] + fw[0] * 12 * s, ft[1] + fw[1] * 12 * s];
      segLine([ft[0] - fw[0] * 3, ft[1] - fw[1] * 3], toe, 9 * s * bk, back ? shade(c.shoe, -0.3) : col('shoe'));
    };

    // umbrella in back if closed? (Tamsin holds it in front hand)
    drawArm('B', true);
    drawLeg('B', true);
    // coat tail
    if (def.coat) {
      const sl = sk.sh, hip = sk.hip;
      const ang = Math.atan2(sk.nk[1] - hip[1], sk.nk[0] - hip[0]);
      const back = [Math.cos(ang + Math.PI / 2), Math.sin(ang + Math.PI / 2)];
      const sway = Math.sin(G.frame * 0.12) * 3;
      ctx.beginPath();
      ctx.moveTo(sl[0] - 4 * s, sl[1]);
      ctx.lineTo(hip[0] + back[0] * -14 * s - 10 * s, hip[1] + 4 * s);
      ctx.lineTo(hip[0] - 22 * s + sway, hip[1] + 40 * s);
      ctx.lineTo(hip[0] + 4 * s, hip[1] + 34 * s);
      ctx.lineTo(hip[0] + 8 * s, hip[1]);
      ctx.closePath();
      ctx.fillStyle = flash ? '#fff' : shade(c.top, -0.15); ctx.strokeStyle = OUT; ctx.lineWidth = 2.5; ctx.fill(); ctx.stroke();
    }
    // torso
    const tb = [L(sk.hip[0], sk.nk[0], 0.05), L(sk.hip[1], sk.nk[1], 0.05)];
    const tt = [L(sk.hip[0], sk.nk[0], 0.92), L(sk.hip[1], sk.nk[1], 0.92)];
    segLine(tb, tt, wT, col('top'));
    // inner shirt / V
    if (def.id !== 'nova') {
      ctx.beginPath(); ctx.moveTo(tt[0], tt[1]); ctx.lineTo(L(tb[0], tt[0], 0.55), L(tb[1], tt[1], 0.55));
      ctx.strokeStyle = flash ? '#fff' : c.inner; ctx.lineWidth = wT * (def.id === 'bruna' ? 0.55 : 0.32); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.moveTo(L(tb[0], tt[0], 0.3), L(tb[1], tt[1], 0.3)); ctx.lineTo(L(tb[0], tt[0], 0.85), L(tb[1], tt[1], 0.85));
      ctx.strokeStyle = flash ? '#fff' : c.inner; ctx.lineWidth = 4; ctx.stroke();
    }
    if (def.id === 'bruna') {
      // overall bib
      ctx.beginPath(); ctx.moveTo(tb[0], tb[1]); ctx.lineTo(L(tb[0], tt[0], 0.55), L(tb[1], tt[1], 0.55));
      ctx.strokeStyle = flash ? '#fff' : c.top; ctx.lineWidth = wT * 0.8; ctx.stroke();
    }
    // belt
    ctx.beginPath(); ctx.moveTo(L(sk.hip[0], sk.nk[0], 0.06), L(sk.hip[1], sk.nk[1], 0.06)); ctx.lineTo(L(sk.hip[0], sk.nk[0], 0.16), L(sk.hip[1], sk.nk[1], 0.16));
    ctx.strokeStyle = flash ? '#fff' : c.belt; ctx.lineWidth = wT + 1; ctx.stroke();
    if (def.id === 'kai') {
      // sash tails + brush
      const bp = [L(sk.hip[0], sk.nk[0], 0.1), L(sk.hip[1], sk.nk[1], 0.1)];
      const sw = Math.sin(G.frame * 0.15) * 4;
      segLine(bp, [bp[0] - 18 * s, bp[1] + 22 * s + sw * 0.3], 5, flash ? '#fff' : c.belt);
      segLine([bp[0] - 10 * s, bp[1] - 6 * s], [bp[0] - 22 * s, bp[1] - 30 * s], 3.5, '#d8b46a');
      circ([bp[0] - 23 * s, bp[1] - 32 * s], 3.5, '#111', false);
    }
    drawLeg('F', false);
    // head
    drawHead(def, sk, opt);
    drawArm('F', false);
    // accessories in front hand
    if (def.acc === 'umbrella') drawUmbrella(def, sk, pose, opt);
    if (def.acc === 'wrench') drawWrench(def, sk);
  }

  function drawHead(def, sk, opt) {
    const s = def.scale, c = def.col, R = sk.R, hd = sk.hd;
    const ang = Math.atan2(sk.hd[1] - sk.nk[1], sk.hd[0] - sk.nk[0]) + Math.PI / 2; // tilt
    ctx.save(); ctx.translate(hd[0], hd[1]); ctx.rotate(ang);
    // neck
    ctx.fillStyle = OUT; ctx.fillRect(-6 * s, R * 0.4, 12 * s, R * 0.9);
    ctx.fillStyle = opt.flash ? '#fff' : shade(c.skin, -0.15); ctx.fillRect(-4.5 * s, R * 0.4, 9 * s, R * 0.9);
    // back hair (behind head)
    const hair = opt.flash ? '#fff' : c.hair;
    if (def.hair === 'bob') {
      ctx.beginPath(); ctx.moveTo(-R * 1.15, -R * 0.2); ctx.quadraticCurveTo(-R * 1.25, R * 1.0, -R * 0.2, R * 1.0); ctx.lineTo(R * 0.6, R * 0.3); ctx.lineTo(R * 0.7, -R * 0.6);
      ctx.closePath(); ctx.fillStyle = hair; ctx.strokeStyle = OUT; ctx.lineWidth = 2.5; ctx.fill(); ctx.stroke();
    }
    if (def.hair === 'bun') circ([-R * 0.95, -R * 0.55], R * 0.55, hair);
    if (def.hair === 'topknot') { circ([-R * 0.15, -R * 1.25], R * 0.38, hair); ctx.fillStyle = c.belt; ctx.fillRect(-R * 0.35, -R * 1.0, R * 0.4, R * 0.18); }
    // face
    circ([0, 0], R, opt.flash ? '#fff' : c.skin);
    // hair cap
    ctx.beginPath();
    ctx.fillStyle = hair;
    if (def.hair === 'spiky') {
      ctx.moveTo(-R * 1.05, R * 0.15);
      const sp = [[-1.35, -0.5], [-0.8, -0.65], [-0.95, -1.35], [-0.3, -1.0], [0.0, -1.5], [0.35, -1.0], [0.95, -1.15], [0.85, -0.55], [1.05, -0.2]];
      for (const [x, y] of sp) ctx.lineTo(R * x, R * y);
      ctx.lineTo(R * 0.4, -R * 0.45); ctx.lineTo(-R * 0.3, -R * 0.35); ctx.lineTo(-R * 0.55, R * 0.25);
    } else if (def.hair === 'bob') {
      ctx.moveTo(-R * 1.05, R * 0.1); ctx.arc(0, 0, R * 1.08, Math.PI * 0.95, Math.PI * 1.95); ctx.lineTo(R * 1.0, -R * 0.15); ctx.lineTo(R * 0.55, -R * 0.35); ctx.lineTo(R * 0.25, -R * 0.15); ctx.lineTo(-R * 0.2, -R * 0.4); ctx.lineTo(-R * 0.6, R * 0.2);
    } else {
      ctx.moveTo(-R * 1.02, R * 0.1); ctx.arc(0, 0, R * 1.04, Math.PI * 0.98, Math.PI * 1.9); ctx.lineTo(R * 0.55, -R * 0.45); ctx.lineTo(-R * 0.25, -R * 0.4); ctx.lineTo(-R * 0.55, R * 0.25);
    }
    ctx.closePath(); ctx.strokeStyle = OUT; ctx.lineWidth = 2.5; ctx.fill(); ctx.stroke();
    // eye
    const hurt = opt.hurt;
    ctx.strokeStyle = OUT; ctx.fillStyle = OUT; ctx.lineWidth = 2;
    if (hurt) {
      ctx.beginPath(); ctx.moveTo(R * 0.35, -R * 0.15); ctx.lineTo(R * 0.65, R * 0.1); ctx.moveTo(R * 0.65, -R * 0.15); ctx.lineTo(R * 0.35, R * 0.1); ctx.stroke();
    } else {
      ctx.fillRect(R * 0.42, -R * 0.12, R * 0.22, R * 0.3);
      ctx.beginPath(); ctx.moveTo(R * 0.3, -R * 0.3); ctx.lineTo(R * 0.75, -R * 0.22); ctx.stroke();
    }
    // mouth
    ctx.beginPath(); ctx.moveTo(R * 0.45, R * 0.55); ctx.lineTo(R * 0.8, R * 0.5); ctx.stroke();
    if (def.id === 'nova') { // visor band
      ctx.fillStyle = c.acc; ctx.fillRect(-R * 0.9, -R * 0.62, R * 1.6, R * 0.2);
    }
    ctx.restore();
  }
  function drawUmbrella(def, sk, pose, opt) {
    const e = sk.elF, h = sk.haF, s = def.scale;
    const dx = h[0] - e[0], dy = h[1] - e[1], l = Math.hypot(dx, dy) || 1;
    const ux = dx / l, uy = dy / l;
    const tip = [h[0] + ux * (def.reach + 18) * s, h[1] + uy * (def.reach + 18) * s];
    const handle = [h[0] - ux * 10 * s, h[1] - uy * 10 * s];
    if (pose && pose.open) {
      const c = [h[0] + ux * 46 * s, h[1] + uy * 46 * s];
      segLine(handle, c, 3, '#3a2a1a');
      ctx.save(); ctx.translate(c[0], c[1]); ctx.rotate(Math.atan2(uy, ux) + Math.PI / 2);
      ctx.beginPath(); ctx.moveTo(-50 * s, 14 * s); ctx.quadraticCurveTo(0, -40 * s, 50 * s, 14 * s);
      for (let i = 0; i < 4; i++) ctx.quadraticCurveTo(50 * s - (i + 0.5) * 25 * s, 4 * s, 50 * s - (i + 1) * 25 * s, 14 * s);
      ctx.closePath(); ctx.fillStyle = opt.flash ? '#fff' : def.col.acc; ctx.strokeStyle = OUT; ctx.lineWidth = 3; ctx.fill(); ctx.stroke();
      ctx.beginPath(); for (const x of [-25, 0, 25]) { ctx.moveTo(0, -24 * s); ctx.lineTo(x * s, 10 * s); } ctx.lineWidth = 1.5; ctx.stroke();
      ctx.restore();
    } else {
      segLine(handle, tip, 5.5 * s, '#2a2230');
      // folded canopy
      const m = [L(h[0], tip[0], 0.35), L(h[1], tip[1], 0.35)];
      segLine(m, [L(h[0], tip[0], 0.85), L(h[1], tip[1], 0.85)], 10 * s, opt.flash ? '#fff' : def.col.acc);
      // hook handle
      ctx.beginPath(); ctx.arc(handle[0] - uy * 5, handle[1] + ux * 5, 6 * s, 0, Math.PI); ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 3; ctx.stroke();
    }
  }
  function drawWrench(def, sk) {
    const e = sk.elF, h = sk.haF, s = def.scale;
    const dx = h[0] - e[0], dy = h[1] - e[1], l = Math.hypot(dx, dy) || 1;
    const ux = dx / l, uy = dy / l;
    const tip = [h[0] + ux * 26 * s, h[1] + uy * 26 * s];
    segLine([h[0] - ux * 6, h[1] - uy * 6], tip, 5, '#c0c4cc');
    ctx.save(); ctx.translate(tip[0], tip[1]); ctx.rotate(Math.atan2(uy, ux));
    ctx.beginPath(); ctx.arc(0, 0, 8 * s, 0.6, TAU - 0.6); ctx.lineTo(2, 0); ctx.closePath();
    ctx.fillStyle = '#c0c4cc'; ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function drawFighter(f, camX) {
    const sk = f.sk; if (!sk) return;
    const d = f.def;
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    const sh = clamp(1 + f.y / 300, 0.3, 1);
    ctx.beginPath(); ctx.ellipse(f.x - camX, GROUND + 3, 46 * d.scale * sh, 8 * sh, 0, 0, TAU); ctx.fill();
    // trail
    for (const t of f.trail) {
      ctx.globalAlpha = t.life / 14 * 0.6;
      ctx.fillStyle = f.move && f.move.trail ? f.move.trail : '#fff';
      ctx.beginPath(); ctx.arc(t.x - camX, t.y, 14 * (t.life / 12), 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // scarf (world coords)
    if (d.acc === 'scarf' && f.scarf.length) {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(f.scarf[0][0] - camX, f.scarf[0][1]);
      for (const p of f.scarf) ctx.lineTo(p[0] - camX, p[1]);
      ctx.strokeStyle = OUT; ctx.lineWidth = 11; ctx.stroke();
      ctx.strokeStyle = d.col.acc; ctx.lineWidth = 7; ctx.stroke();
    }
    ctx.save();
    ctx.translate(f.x - camX, GROUND + f.y);
    ctx.scale(f.facing * f.spin, 1);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const superGlow = f.state === 'attack' && f.move && f.move.superFlash;
    if (superGlow) { ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 24; }
    drawBody(d, sk, f.curPose, { flash: f.flash > 3 && f.state !== 'ko', hurt: ['hitstun', 'fall', 'down', 'ko', 'thrown'].includes(f.state) });
    ctx.restore();
    if (d.acc === 'scarf' && f.scarf.length) {
      const p = f.sk.nk;
      ctx.fillStyle = d.col.acc;
      ctx.beginPath(); ctx.arc(f.x + f.facing * p[0] * f.spin - camX, GROUND + f.y + p[1] + 3, 7, 0, TAU); ctx.fill();
    }
  }

  function drawProjectile(p, camX) {
    const x = p.x - camX, y = p.y, k = p.kind, t = G.frame;
    ctx.save();
    if (k === 'ink' || k === 'inkbig') {
      const r = p.r;
      ctx.fillStyle = 'rgba(200,40,58,0.5)';
      for (let i = 1; i <= 5; i++) { ctx.beginPath(); ctx.arc(x - p.dir * i * r * 0.45, y + Math.sin(t * 0.5 + i) * 4, r * (1 - i * 0.15), 0, TAU); ctx.fill(); }
      ctx.fillStyle = '#0d0b10';
      ctx.beginPath();
      for (let i = 0; i <= 14; i++) {
        const a = i / 14 * TAU, rr = r * (0.85 + 0.25 * Math.sin(a * 5 + t * 0.6));
        ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      ctx.fill();
      ctx.strokeStyle = '#c8283a'; ctx.lineWidth = 3; ctx.stroke();
      if (k === 'inkbig') {
        ctx.fillStyle = '#fff'; ctx.font = 'bold ' + (r * 0.9 | 0) + 'px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('墨', x, y + 2);
      }
    } else if (k === 'star') {
      ctx.translate(x, y); ctx.rotate(t * 0.3);
      ctx.shadowColor = '#4fe0ff'; ctx.shadowBlur = 18;
      ctx.fillStyle = '#e8fbff';
      ctx.beginPath();
      for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, rr = i % 2 ? p.r * 0.45 : p.r * 1.1; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      ctx.fill();
    } else if (k === 'gust') {
      ctx.translate(x, y);
      ctx.strokeStyle = 'rgba(220,250,255,0.9)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath(); ctx.arc(-p.dir * i * 12, 0, p.r - i * 3, p.dir > 0 ? -1.1 : Math.PI - 1.1 + 0, p.dir > 0 ? 1.1 : Math.PI + 1.1); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(242,194,48,0.8)';
      ctx.beginPath(); ctx.arc(0, Math.sin(t * 0.6) * 5, 4, 0, TAU); ctx.fill();
    } else if (k === 'drop') {
      ctx.fillStyle = '#9fd8ff'; ctx.strokeStyle = '#2a5d8a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x, y - 22); ctx.quadraticCurveTo(x + 12, y, x, y + 10); ctx.quadraticCurveTo(x - 12, y, x, y - 22); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  function drawFx(camX) {
    for (const p of G.fx) {
      const a = p.life / p.max;
      if (p.type === 'spark') {
        ctx.strokeStyle = p.col; ctx.globalAlpha = a; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(p.x - camX, p.y); ctx.lineTo(p.x - camX - p.vx * 2.5, p.y - p.vy * 2.5); ctx.stroke();
      } else if (p.type === 'ring') {
        ctx.strokeStyle = p.col; ctx.globalAlpha = a; ctx.lineWidth = p.big ? 5 : 3;
        ctx.beginPath(); ctx.arc(p.x - camX, p.y, p.r, 0, TAU); ctx.stroke();
      } else if (p.type === 'dust') {
        ctx.fillStyle = p.col + (a * 0.5) + ')'; ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.arc(p.x - camX, p.y, 6 + (1 - a) * 10, 0, TAU); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  // ====================================================================
  //  RENDERING — STAGES (procedural, parallax)
  // ====================================================================
  function seeded(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function ridge(camX, par, base, amp, freq, seed, col) {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, H);
    const off = camX * par;
    for (let x = 0; x <= W + 20; x += 20) {
      const wx = (x + off) * freq;
      const y = base - amp * (0.5 * Math.sin(wx + seed) + 0.3 * Math.sin(wx * 2.3 + seed * 2) + 0.2 * Math.sin(wx * 5.1 + seed * 3));
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H); ctx.fill();
  }
  function floorBase(camX, c1, c2, lineCol) {
    const g = ctx.createLinearGradient(0, GROUND - 30, 0, H); g.addColorStop(0, c1); g.addColorStop(1, c2);
    ctx.fillStyle = g; ctx.fillRect(0, GROUND - 22, W, H - GROUND + 22);
    ctx.strokeStyle = lineCol; ctx.lineWidth = 1.5;
    for (let i = -10; i < 30; i++) {
      const wx = i * 90 - (camX % 90);
      const cx = W / 2;
      ctx.beginPath(); ctx.moveTo(wx, GROUND - 22); ctx.lineTo(cx + (wx - cx) * 1.6, H); ctx.stroke();
    }
    for (const y of [GROUND - 22, GROUND + 8, GROUND + 34]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  }
  function crowd(camX, par, y, cols, n, seedBase) {
    for (let i = 0; i < n; i++) {
      const x = i * 62 + seeded(i + seedBase) * 30 - camX * par;
      const bob = Math.abs(Math.sin(G.frame * 0.12 + i * 1.7)) * (G.phase === 'ko' ? 9 : 3);
      const h = 50 + seeded(i * 3 + seedBase) * 18;
      ctx.fillStyle = cols[i % cols.length];
      ctx.beginPath(); ctx.arc(x, y - h - bob, 11, 0, TAU); ctx.fill();
      ctx.fillRect(x - 14, y - h + 8 - bob, 28, h);
      if (i % 3 === 0) { ctx.fillRect(x + 8, y - h - 18 - bob - (G.phase === 'ko' ? 10 : 0), 6, 24); }
    }
  }
  function drawGarden(camX) {
    const g = ctx.createLinearGradient(0, 0, 0, GROUND);
    g.addColorStop(0, '#2a1840'); g.addColorStop(0.55, '#c84f5a'); g.addColorStop(1, '#f6b36b');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,230,180,0.9)'; ctx.beginPath(); ctx.arc(640 - camX * 0.04, 170, 70, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,230,180,0.2)'; ctx.beginPath(); ctx.arc(640 - camX * 0.04, 170, 110, 0, TAU); ctx.fill();
    ridge(camX, 0.1, 300, 90, 0.006, 1, '#6b2f55');
    ridge(camX, 0.25, 360, 70, 0.009, 4, '#40213f');
    // pagoda-like gate silhouettes & lanterns (mid)
    for (let i = 0; i < 6; i++) {
      const x = i * 330 + 80 - camX * 0.5;
      ctx.fillStyle = '#26162b';
      ctx.fillRect(x, 300, 14, 130); ctx.fillRect(x + 120, 300, 14, 130);
      ctx.fillRect(x - 20, 292, 174, 14); ctx.fillRect(x - 6, 320, 146, 8);
      // lantern
      const lx = x + 220;
      ctx.fillRect(lx, 380, 30, 50); ctx.fillRect(lx - 8, 372, 46, 10);
      ctx.fillStyle = 'rgba(255,190,90,' + (0.7 + 0.2 * Math.sin(G.frame * 0.1 + i)) + ')'; ctx.fillRect(lx + 8, 392, 14, 14);
    }
    // bamboo
    for (let i = 0; i < 14; i++) {
      const x = i * 130 + seeded(i) * 60 - camX * 0.8;
      const sw = Math.sin(G.frame * 0.02 + i) * 4;
      ctx.strokeStyle = '#1e3a24'; ctx.lineWidth = 12;
      ctx.beginPath(); ctx.moveTo(x, GROUND - 20); ctx.lineTo(x + sw, 0); ctx.stroke();
      ctx.strokeStyle = '#132617'; ctx.lineWidth = 2;
      for (let y = 60; y < GROUND - 20; y += 70) { ctx.beginPath(); ctx.moveTo(x - 6 + sw * (1 - y / GROUND), y); ctx.lineTo(x + 6 + sw * (1 - y / GROUND), y); ctx.stroke(); }
    }
    crowd(camX, 0.9, GROUND - 20, ['#2a1a2a', '#331f2f', '#24161f'], 30, 3);
    floorBase(camX, '#6a442c', '#3b2416', 'rgba(0,0,0,0.25)');
    // falling petals
    for (let i = 0; i < 18; i++) {
      const x = (seeded(i) * W * 1.3 + G.frame * (0.6 + seeded(i + 5)) - camX * 0.3) % (W + 40) - 20;
      const y = (seeded(i + 9) * H + G.frame * (0.8 + seeded(i + 2) * 0.6)) % H;
      ctx.fillStyle = 'rgba(255,170,190,0.8)'; ctx.beginPath(); ctx.ellipse(x, y, 4, 2, G.frame * 0.05 + i, 0, TAU); ctx.fill();
    }
  }
  function drawShipyard(camX) {
    const g = ctx.createLinearGradient(0, 0, 0, GROUND);
    g.addColorStop(0, '#16404f'); g.addColorStop(0.6, '#e9895a'); g.addColorStop(1, '#ffc98a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffeab5'; ctx.beginPath(); ctx.arc(300 - camX * 0.04, 300, 50, 0, TAU); ctx.fill();
    // water
    ctx.fillStyle = '#2c4f63'; ctx.fillRect(0, 300, W, 140);
    ctx.strokeStyle = 'rgba(255,220,170,0.5)'; ctx.lineWidth = 2;
    for (let i = 0; i < 26; i++) {
      const y = 310 + (i % 8) * 15, x = (i * 97 - camX * 0.2 + G.frame * 0.4) % (W + 100) - 50;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 40, y); ctx.stroke();
    }
    // cranes
    for (let i = 0; i < 4; i++) {
      const x = i * 420 + 60 - camX * 0.35;
      ctx.strokeStyle = '#1b2530'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(x, 330); ctx.lineTo(x, 110); ctx.lineTo(x + 200, 110); ctx.moveTo(x - 60, 110); ctx.lineTo(x, 110);
      ctx.moveTo(x, 150); ctx.lineTo(x + 150, 112); ctx.moveTo(x + 160, 110); ctx.lineTo(x + 160, 200 + Math.sin(G.frame * 0.02 + i) * 20); ctx.stroke();
      ctx.fillStyle = '#1b2530'; ctx.fillRect(x + 145, 200 + Math.sin(G.frame * 0.02 + i) * 20, 30, 22);
    }
    // containers
    const cc = ['#b5442e', '#2e6f9e', '#d8a13a', '#3e8a5c', '#7a3f8e'];
    for (let i = 0; i < 22; i++) {
      const x = i * 80 - camX * 0.65, h = 2 + (seeded(i) * 3 | 0);
      for (let k = 0; k < h; k++) {
        ctx.fillStyle = cc[(i * 3 + k) % 5]; ctx.fillRect(x, 410 - k * 34, 76, 32);
        ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 2;
        for (let j = 1; j < 6; j++) { ctx.beginPath(); ctx.moveTo(x + j * 13, 412 - k * 34); ctx.lineTo(x + j * 13, 440 - k * 34); ctx.stroke(); }
      }
    }
    crowd(camX, 0.9, GROUND - 20, ['#1d2a33', '#2b3a44', '#13202a'], 30, 7);
    floorBase(camX, '#7d7c77', '#45443f', 'rgba(0,0,0,0.2)');
    ctx.fillStyle = '#e8c43a';
    for (let i = 0; i < 30; i++) { const x = i * 120 - (camX % 120) - 120; ctx.save(); ctx.translate(x, GROUND + 26); ctx.transform(1, 0, -0.6, 1, 0, 0); ctx.fillRect(0, 0, 60, 10); ctx.restore(); }
  }
  function drawObservatory(camX) {
    const g = ctx.createLinearGradient(0, 0, 0, GROUND);
    g.addColorStop(0, '#04061a'); g.addColorStop(1, '#2b2462');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // nebula
    const n = ctx.createRadialGradient(300 - camX * 0.05, 140, 10, 300 - camX * 0.05, 140, 260);
    n.addColorStop(0, 'rgba(160,90,255,0.35)'); n.addColorStop(1, 'rgba(160,90,255,0)');
    ctx.fillStyle = n; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 120; i++) {
      const x = (seeded(i) * 1400 - camX * 0.05) % W, y = seeded(i + 100) * 360;
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(G.frame * 0.05 + i));
      ctx.fillStyle = 'rgba(255,255,255,' + tw + ')'; ctx.fillRect(x, y, 2, 2);
    }
    // shooting star
    const st = (G.frame % 300);
    if (st < 30) { ctx.strokeStyle = 'rgba(200,240,255,' + (1 - st / 30) + ')'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(700 - st * 10, 60 + st * 4); ctx.lineTo(760 - st * 10, 40 + st * 4); ctx.stroke(); }
    // city lights far
    ridge(camX, 0.15, 400, 20, 0.02, 2, '#11102a');
    for (let i = 0; i < 60; i++) { const x = (i * 23 - camX * 0.15) % W; ctx.fillStyle = 'rgba(255,210,120,0.6)'; ctx.fillRect(x < 0 ? x + W : x, 395 + seeded(i) * 20, 2, 2); }
    // dome
    const dx = 700 - camX * 0.45;
    ctx.fillStyle = '#c9cde0'; ctx.beginPath(); ctx.arc(dx, 380, 160, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#9aa0bd'; ctx.fillRect(dx - 170, 380, 340, 60);
    ctx.fillStyle = '#1a1838'; ctx.fillRect(dx - 22, 225, 44, 155);
    ctx.save(); ctx.translate(dx, 300); ctx.rotate(-0.6 + Math.sin(G.frame * 0.005) * 0.1); ctx.fillStyle = '#e7e9f3'; ctx.fillRect(-12, -120, 24, 130); ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth = 2;
    for (let a = 1; a < 8; a++) { ctx.beginPath(); ctx.moveTo(dx, 220); ctx.lineTo(dx + Math.cos(Math.PI + a * Math.PI / 8) * 160, 380 + Math.sin(Math.PI + a * Math.PI / 8) * 160); ctx.stroke(); }
    // railing
    ctx.strokeStyle = '#6c7192'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, GROUND - 70); ctx.lineTo(W, GROUND - 70); ctx.stroke();
    for (let i = -1; i < 20; i++) { const x = i * 60 - (camX * 0.9 % 60); ctx.beginPath(); ctx.moveTo(x, GROUND - 70); ctx.lineTo(x, GROUND - 22); ctx.stroke(); }
    crowd(camX, 0.95, GROUND - 22, ['#1c1a3a', '#24224a'], 26, 11);
    floorBase(camX, '#4a4e6e', '#1f2138', 'rgba(140,220,255,0.25)');
  }
  function drawAlley(camX) {
    const g = ctx.createLinearGradient(0, 0, 0, GROUND);
    g.addColorStop(0, '#0b0a1e'); g.addColorStop(1, '#2a1b3e');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // far buildings
    for (let i = 0; i < 20; i++) {
      const x = i * 90 - camX * 0.25, h = 160 + seeded(i) * 160;
      ctx.fillStyle = '#16142c'; ctx.fillRect(x, 420 - h, 84, h);
      for (let wy = 0; wy < h - 20; wy += 22) for (let wx = 8; wx < 76; wx += 18) {
        if (seeded(i * 100 + wy + wx) > 0.55) { ctx.fillStyle = 'rgba(255,210,140,0.5)'; ctx.fillRect(x + wx, 430 - h + wy, 8, 10); }
      }
    }
    // neon signs (mid)
    const signs = [['雨宿り', '#ff3b9d'], ['NOODLE', '#3bf0ff'], ['24H', '#ffd23f'], ['喫茶', '#7dff6b'], ['ARCADE', '#b36bff'], ['傘', '#ff7a3b']];
    for (let i = 0; i < 9; i++) {
      const [txt, c] = signs[i % signs.length];
      const x = i * 210 + 30 - camX * 0.55, y = 150 + (i % 3) * 70;
      ctx.fillStyle = '#1c1830'; ctx.fillRect(x - 10, y - 30, 30 + txt.length * 22, 46);
      const fl = (i === 2 && Math.sin(G.frame * 0.7) > 0.6) ? 0.3 : 1;
      ctx.shadowColor = c; ctx.shadowBlur = 16 * fl; ctx.fillStyle = c; ctx.globalAlpha = fl;
      ctx.font = 'bold 26px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x, y - 6);
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    // near walls
    for (let i = 0; i < 8; i++) { const x = i * 320 - camX * 0.75; ctx.fillStyle = '#100d1f'; ctx.fillRect(x, 0, 40, GROUND - 20); }
    crowd(camX, 0.9, GROUND - 20, ['#141226', '#1d1934', '#100e20'], 30, 21);
    // wet floor
    floorBase(camX, '#2c2645', '#0f0c1c', 'rgba(255,255,255,0.06)');
    for (let i = 0; i < 9; i++) {
      const c = signs[i % signs.length][1], x = i * 210 + 30 - camX * 0.55;
      ctx.fillStyle = c; ctx.globalAlpha = 0.12; ctx.fillRect(x, GROUND - 10, 90, 50); ctx.globalAlpha = 1;
    }
  }
  function drawRain() {
    ctx.strokeStyle = 'rgba(180,200,255,0.35)'; ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i < 90; i++) {
      const x = (seeded(i) * W + G.frame * 3) % W, y = (seeded(i + 50) * H + G.frame * 18) % H;
      ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 16);
    }
    ctx.stroke();
  }

  // ====================================================================
  //  RENDERING — HUD & SCREENS
  // ====================================================================
  function text(t, x, y, size, col, align, outline) {
    ctx.font = size + 'px ' + FONT; ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
    if (outline !== false) { ctx.lineWidth = Math.max(3, size / 7); ctx.strokeStyle = '#000'; ctx.lineJoin = 'round'; ctx.strokeText(t, x, y); }
    ctx.fillStyle = col || '#fff'; ctx.fillText(t, x, y);
  }
  function drawHUD() {
    const [a, b] = G.f;
    const bw = 380, bh = 22, y = 26;
    const bar = (f, x, dirLeft) => {
      ctx.fillStyle = '#000'; ctx.fillRect(x - 3, y - 3, bw + 6, bh + 6);
      ctx.fillStyle = '#3a0a0a'; ctx.fillRect(x, y, bw, bh);
      const red = bw * f.redHp / f.def.hp, cur = bw * Math.max(0, f.hp) / f.def.hp;
      ctx.fillStyle = '#e8322a';
      if (dirLeft) ctx.fillRect(x + bw - red, y, red, bh); else ctx.fillRect(x, y, red, bh);
      const g = ctx.createLinearGradient(0, y, 0, y + bh); g.addColorStop(0, '#fff27a'); g.addColorStop(1, '#f0b400');
      ctx.fillStyle = f.hp < f.def.hp * 0.25 && G.frame % 20 < 10 ? '#ff8c00' : g;
      if (dirLeft) ctx.fillRect(x + bw - cur, y, cur, bh); else ctx.fillRect(x, y, cur, bh);
    };
    // P1 bar: anchored at the centre, depletes outward from left edge? classic: anchor to centre
    bar(a, 40, true); bar(b, W - 40 - bw, false);
    text(a.def.name, 44, y + bh + 16, 18, '#fff', 'left');
    text(b.def.name, W - 44, y + bh + 16, 18, '#fff', 'right');
    // round wins
    for (let i = 0; i < G.wins[0]; i++) { ctx.fillStyle = '#ffd23f'; star(40 + bw - 14 - i * 26, y + bh + 16, 9); }
    for (let i = 0; i < G.wins[1]; i++) { ctx.fillStyle = '#ffd23f'; star(W - 40 - bw + 14 + i * 26, y + bh + 16, 9); }
    // timer
    ctx.fillStyle = '#000'; ctx.fillRect(W / 2 - 34, 12, 68, 50);
    text(String(G.timer).padStart(2, '0'), W / 2, 39, 38, G.timer <= 10 ? '#ff5a5a' : '#ffe36b');
    // meters
    const meter = (f, x, right) => {
      const mw = 220, mh = 12, my = H - 30;
      ctx.fillStyle = '#000'; ctx.fillRect(x - 2, my - 2, mw + 4, mh + 4);
      ctx.fillStyle = '#1b1b3a'; ctx.fillRect(x, my, mw, mh);
      const full = f.meter >= 1000;
      ctx.fillStyle = full ? (G.frame % 10 < 5 ? '#ffffff' : '#4fe0ff') : '#2d8cff';
      const w = mw * f.meter / 1000;
      if (right) ctx.fillRect(x + mw - w, my, w, mh); else ctx.fillRect(x, my, w, mh);
      text(full ? 'SUPER READY!' : 'SUPER', right ? x + mw : x, my - 12, 14, full ? '#ffd23f' : '#9fb4ff', right ? 'right' : 'left');
    };
    meter(a, 30, false); meter(b, W - 250, true);
    // combo counters
    for (const [f, x, al] of [[a, 30, 'left'], [b, W - 30, 'right']]) {
      if (f.comboShow > 0 && f.combo >= 2) {
        ctx.globalAlpha = Math.min(1, f.comboShow / 15);
        text(f.combo + ' HITS', x, 150, 34, '#ffd23f', al);
        text('COMBO!', x, 182, 20, '#ff6b6b', al);
        ctx.globalAlpha = 1;
      }
    }
    if (isTouch) { // pause button
      ctx.globalAlpha = 0.5; text('II', W / 2, 80, 18, '#fff'); ctx.globalAlpha = 1;
    }
  }
  function star(x, y, r) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.stroke();
  }
  function drawBanner() {
    const b = G.banner; if (!b) return;
    const k = b.t < 8 ? b.t / 8 : 1;
    const size = (b.small ? 34 : b.big ? 92 : 72) * (b.t < 8 ? 1.6 - 0.6 * k : 1);
    ctx.globalAlpha = b.t > b.dur - 10 ? (b.dur - b.t) / 10 : 1;
    const y = b.small ? 120 : H / 2 - 30;
    text(b.text, W / 2, y, size | 0, b.color || '#fff');
    ctx.globalAlpha = 1;
  }

  function drawFightScene() {
    const shx = G.shake ? rnd(-G.shake, G.shake) : 0, shy = G.shake ? rnd(-G.shake, G.shake) * 0.6 : 0;
    ctx.save(); ctx.translate(shx, shy);
    const camX = G.cam;
    STAGES[G.stage].draw(camX);
    if (G.superFreeze > 0) {
      ctx.fillStyle = 'rgba(0,0,10,0.65)'; ctx.fillRect(-20, -20, W + 40, H + 40);
      const o = G.superOwner;
      if (o) {
        const x = o.x - camX, y = GROUND + o.y - 80;
        ctx.save(); ctx.translate(x, y);
        for (let i = 0; i < 16; i++) {
          ctx.rotate(TAU / 16);
          ctx.fillStyle = i % 2 ? 'rgba(255,210,63,0.35)' : 'rgba(255,255,255,0.2)';
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(600, -30); ctx.lineTo(600, 30); ctx.fill();
        }
        ctx.restore();
      }
    }
    // fighters: the attacker drawn on top
    const order = G.f.slice().sort((p, q) => (p.state === 'attack' || p.state === 'throw' ? 1 : 0) - (q.state === 'attack' || q.state === 'throw' ? 1 : 0));
    for (const f of order) drawFighter(f, camX);
    for (const p of G.proj) drawProjectile(p, camX);
    drawFx(camX);
    if (G.stage === 3) drawRain();
    ctx.restore();
    drawHUD();
    drawBanner();
    if (G.paused) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, 0, W, H);
      text('PAUSE', W / 2, H / 2 - 60, 64, '#fff');
      menuItems(['RESUME', 'QUIT TO TITLE'], H / 2 + 10, G.pauseIdx, i => {
        if (i === 0) G.paused = false; else { G.paused = false; G.scene = 'title'; G.menuIdx = 0; }
      });
    }
  }

  function menuItems(items, y0, idx, onPick) {
    items.forEach((it, i) => {
      const y = y0 + i * 50;
      const sel = i === idx;
      if (sel) { ctx.fillStyle = 'rgba(255,60,60,0.25)'; ctx.fillRect(W / 2 - 200, y - 22, 400, 44); }
      text((sel ? '▶ ' : '') + it, W / 2, y, sel ? 30 : 26, sel ? '#ffd23f' : '#ddd');
      G.clicks.push({ x: W / 2 - 200, y: y - 22, w: 400, h: 44, fn: () => { audio(); SFX.confirm(); onPick(i); } });
    });
  }

  // demo fighters for title
  function drawTitle() {
    const camX = 260 + Math.sin(G.frame * 0.003) * 200;
    STAGES[(Math.floor(G.frame / 600)) % 4].draw(camX);
    ctx.fillStyle = 'rgba(5,0,15,0.55)'; ctx.fillRect(0, 0, W, H);
    // two fighters facing each other
    const pA = pz(IDLE, { lean: 0.1 + Math.sin(G.frame * 0.09) * 0.04 });
    const pB = pz(IDLE, { lean: 0.1 + Math.sin(G.frame * 0.09 + 2) * 0.04 });
    const dA = DEFS[(Math.floor(G.frame / 600)) % 4], dB = DEFS[(Math.floor(G.frame / 600) + 1) % 4];
    drawStatic(dA, pA, 200, GROUND, 1.3, 1);
    drawStatic(dB, pB, W - 200, GROUND, 1.3, -1);
    const pulse = 1 + Math.sin(G.frame * 0.05) * 0.02;
    ctx.save(); ctx.translate(W / 2, 120); ctx.scale(pulse, pulse);
    ctx.font = 'italic 86px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 12; ctx.strokeStyle = '#000'; ctx.strokeText('AXIOM CLASH', 0, 0);
    const g = ctx.createLinearGradient(0, -40, 0, 40); g.addColorStop(0, '#fff6b0'); g.addColorStop(0.5, '#ffb000'); g.addColorStop(1, '#ff3b3b');
    ctx.fillStyle = g; ctx.fillText('AXIOM CLASH', 0, 0);
    ctx.font = 'italic 110px ' + FONT; ctx.lineWidth = 12; ctx.strokeText('II', 0, 82);
    const g2 = ctx.createLinearGradient(0, 40, 0, 130); g2.addColorStop(0, '#9ff3ff'); g2.addColorStop(1, '#2d6bff');
    ctx.fillStyle = g2; ctx.fillText('II', 0, 82);
    ctx.restore();
    text("— Claude's original street brawler —", W / 2, 268, 18, '#ffd9a0');
    menuItems(['1P VS CPU', '2P VS', 'HOW TO PLAY'], 320, G.menuIdx, i => pickTitle(i));
    text('© 2026  Designed & coded by Claude', W / 2, H - 16, 12, '#888', 'center', false);
  }
  function pickTitle(i) {
    if (i === 0) { G.mode = 'cpu'; goSelect(); }
    else if (i === 1) { G.mode = '2p'; goSelect(); }
    else { G.scene = 'howto'; G.sceneT = 0; }
  }
  function goSelect() { G.scene = 'select'; G.selDone = [false, G.mode === 'cpu']; G.sel = [0, 1]; G.sceneT = 0; }

  function drawStatic(def, pose, x, y, sc, facing, opt) {
    ctx.save(); ctx.translate(x, y); ctx.scale(facing * sc, sc);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const sk = skeleton(def, pose);
    if (def.acc === 'scarf') {
      ctx.beginPath(); ctx.moveTo(sk.nk[0], sk.nk[1] + 4);
      for (let i = 1; i < 7; i++) ctx.lineTo(sk.nk[0] - i * 9, sk.nk[1] + 4 + i * 2 + Math.sin(G.frame * 0.2 + i) * 3);
      ctx.strokeStyle = OUT; ctx.lineWidth = 11; ctx.stroke(); ctx.strokeStyle = def.col.acc; ctx.lineWidth = 7; ctx.stroke();
    }
    drawBody(def, sk, pose, opt || {});
    ctx.restore();
  }

  function drawHowto() {
    ctx.fillStyle = '#0c0a1a'; ctx.fillRect(0, 0, W, H);
    text('HOW TO PLAY', W / 2, 40, 40, '#ffd23f');
    const lines = [
      ['移動 / ジャンプ / しゃがみ', 'P1: W A S D    P2: ↑ ← ↓ →    (ゲームパッド対応)'],
      ['弱P / 強P / 弱K / 強K', 'P1: U / I / J / K    P2: テンキー 4 / 5 / 1 / 2'],
      ['SP (必殺技ボタン)', 'P1: O    P2: テンキー6    — ニュートラル / 前 / 下 + SP で必殺技1/2/3'],
      ['SA (スーパーアーツ)', 'P1: L    P2: テンキー3    — SUPERゲージ満タンで発動'],
      ['ガード', '相手と逆方向に入れる(しゃがみガードで下段、立ちガードでジャンプ攻撃)'],
      ['投げ', '密着して 前 or 後ろ + 強P'],
      ['コマンド', '↓↘→+P 等のコマンド入力にも対応。通常技は必殺技でキャンセル可能'],
      ['ポーズ', 'Esc / Enter'],
    ];
    lines.forEach(([a, b], i) => {
      text(a, 60, 100 + i * 48, 18, '#7fd4ff', 'left');
      text(b, 60, 122 + i * 48, 15, '#fff', 'left', false);
    });
    text('スマホ: 画面のパッド+ボタンで操作できます(横画面推奨)', W / 2, H - 50, 15, '#ffb000', 'center', false);
    text('▶ BACK', W / 2, H - 20, 20, '#ffd23f');
    G.clicks.push({ x: 0, y: 0, w: W, h: H, fn: () => { G.scene = 'title'; } });
  }

  function drawSelect() {
    ctx.fillStyle = '#0a0818'; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 30; i++) { ctx.fillStyle = 'rgba(120,80,255,0.08)'; ctx.fillRect(0, (i * 40 + G.frame) % H, W, 2); }
    text('SELECT YOUR FIGHTER', W / 2, 36, 34, '#ffd23f');
    const cw = 150, ch = 150, gap = 20, x0 = W / 2 - (4 * cw + 3 * gap) / 2, y0 = 70;
    DEFS.forEach((d, i) => {
      const x = x0 + i * (cw + gap);
      ctx.fillStyle = '#1b1838'; ctx.fillRect(x, y0, cw, ch);
      const bg = ctx.createLinearGradient(0, y0, 0, y0 + ch); bg.addColorStop(0, shade(d.col.top, -0.4)); bg.addColorStop(1, '#0a0818');
      ctx.fillStyle = bg; ctx.fillRect(x, y0, cw, ch);
      ctx.save(); ctx.beginPath(); ctx.rect(x, y0, cw, ch); ctx.clip();
      drawStatic(d, IDLE, x + cw / 2 - 10, y0 + ch + 95, 1.25, 1);
      ctx.restore();
      text(d.name, x + cw / 2, y0 + ch - 14, 20, '#fff');
      ctx.lineWidth = 3; ctx.strokeStyle = '#333'; ctx.strokeRect(x, y0, cw, ch);
      for (let p = 0; p < 2; p++) {
        if (G.mode === 'cpu' && p === 1) continue;
        if (G.sel[p] === i) {
          const c = p === 0 ? '#ff3b3b' : '#3b8bff';
          ctx.lineWidth = 5; ctx.strokeStyle = (G.selDone[p] || G.frame % 20 < 14) ? c : '#fff';
          ctx.strokeRect(x - 3 + p * 6, y0 - 3 + p * 6, cw + 6 - p * 12, ch + 6 - p * 12);
          text(p === 0 ? '1P' : '2P', x + (p === 0 ? 18 : cw - 18), y0 + 16, 18, c);
        }
      }
      G.clicks.push({ x, y: y0, w: cw, h: ch, fn: () => {
        const p = (G.mode === '2p' && G.selDone[0]) ? 1 : 0;
        if (G.selDone[p]) return;
        if (G.sel[p] === i) confirmSel(p); else { G.sel[p] = i; SFX.select(); }
      } });
    });
    // details for each player
    const showDetail = (p, x, al) => {
      const d = DEFS[G.sel[p]];
      drawStatic(d, G.selDone[p] ? pz(WIN, { fa: [2.4, 0.6] }) : pz(IDLE, { lean: IDLE.lean + Math.sin(G.frame * 0.09) * 0.04 }), x, H - 30, 1.5, p === 0 ? 1 : -1, {});
      const tx = p === 0 ? x + 110 : x - 110;
      text(d.name, tx, 270, 38, p === 0 ? '#ff6b6b' : '#6ba8ff', al);
      text(d.title + ' / ' + d.jp, tx, 302, 14, '#ffd23f', al, false);
      ctx.font = '13px sans-serif'; ctx.fillStyle = '#ccc'; ctx.textAlign = al; ctx.textBaseline = 'middle';
      wrapText(d.style, tx, 324, G.mode === '2p' ? 250 : 420, 17);
      d.specials.forEach((s, i) => {
        text(s.name, tx, 368 + i * 34, 15, '#fff', al, false);
        text(s.cmd + '   (SP' + ['', '+→', '+↓'][i] + ')', tx, 385 + i * 34, 13, '#9fd8ff', al, false);
      });
      text('SUPER: ' + d.super.name, tx, 476, 15, '#ff6bd0', al, false);
      text(d.super.cmd, tx, 493, 13, '#ff9be0', al, false);
    };
    showDetail(0, 120, 'left');
    if (G.mode === '2p') showDetail(1, W - 120, 'right');
    else {
      text('VS CPU — 3連戦を勝ち抜け!', W - 60, 290, 18, '#fff', 'right');
      text('ステージ: ' + STAGES[DEFS[G.sel[0]].stage].name, W - 60, 320, 13, '#aaa', 'right', false);
      text('決定: U / Enter / タップ2回', W - 60, 350, 13, '#aaa', 'right', false);
    }
  }
  function confirmSel(p) {
    G.selDone[p] = true; SFX.confirm();
    if (G.mode === '2p' && !G.selDone[1 - p]) return;
    if (G.mode === 'cpu') {
      const others = DEFS.map((_, i) => i).filter(i => i !== G.sel[0]);
      for (let i = others.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [others[i], others[j]] = [others[j], others[i]]; }
      G.ladder = others; G.ladderIdx = 0; G.sel[1] = G.ladder[0]; G.cpuLevel = 0.35;
    }
    setTimeout(() => { G.scene = 'vs'; G.sceneT = 0; }, 350);
  }

  function drawVs() {
    G.sceneT++;
    const d1 = DEFS[G.sel[0]], d2 = DEFS[G.sel[1]];
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    const k = ease(clamp(G.sceneT / 30, 0, 1));
    ctx.fillStyle = shade(d1.col.top, -0.3); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W / 2 + 60, 0); ctx.lineTo(W / 2 - 60, H); ctx.lineTo(0, H); ctx.fill();
    ctx.fillStyle = shade(d2.col.top, -0.3); ctx.beginPath(); ctx.moveTo(W, 0); ctx.lineTo(W / 2 + 64, 0); ctx.lineTo(W / 2 - 56, H); ctx.lineTo(W, H); ctx.fill();
    drawStatic(d1, IDLE, L(-200, 230, k), H + 40, 2.2, 1);
    drawStatic(d2, IDLE, L(W + 200, W - 230, k), H + 40, 2.2, -1);
    text(d1.name, L(-100, 200, k), 80, 48, '#fff');
    text(d2.name, L(W + 100, W - 200, k), 80, 48, '#fff');
    const vs = 1 + Math.max(0, 1 - G.sceneT / 15) * 2;
    text('VS', W / 2, H / 2, (80 * vs) | 0, '#ffd23f');
    if (G.mode === 'cpu') text('STAGE ' + (G.ladderIdx + 1) + ' / 3', W / 2, H - 40, 22, '#fff');
    text(STAGES[G.mode === 'cpu' ? d2.stage : d1.stage].name, W / 2, H - 12, 14, '#ccc', 'center', false);
    if (G.sceneT > 150) startMatch();
  }

  function drawResult() {
    G.sceneT++;
    const w = G.matchWinner;
    const d = DEFS[G.sel[w]], l = DEFS[G.sel[1 - w]];
    ctx.fillStyle = '#05030c'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = shade(d.col.top, -0.35); ctx.fillRect(0, 0, W * 0.45, H);
    drawStatic(d, pz(WIN, d.id === 'tamsin' ? { fa: [1.2, 1.6], open: true } : {}), 200, H + 40, 2.1, 1);
    text(d.name + ' WINS', W * 0.68, 90, 46, '#ffd23f');
    ctx.font = '20px sans-serif'; ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
    wrapText('「' + d.quote + '」', W * 0.68, 170, 480, 30);
    const cpuLost = G.mode === 'cpu' && w === 1;
    const cpuWon = G.mode === 'cpu' && w === 0;
    if (G.sceneT > 60) {
      if (G.mode === '2p') {
        menuItems(['REMATCH', 'CHARACTER SELECT', 'TITLE'], 330, G.menuIdx, i => {
          if (i === 0) startMatch(); else if (i === 1) goSelect(); else G.scene = 'title';
        });
      } else if (cpuWon) {
        const last = G.ladderIdx >= G.ladder.length - 1;
        text(last ? 'ALL STAGES CLEAR!' : 'NEXT: ' + DEFS[G.ladder[G.ladderIdx + 1]].name, W * 0.68, 300, 26, '#fff');
        menuItems([last ? 'SEE ENDING' : 'NEXT BATTLE'], 380, 0, () => {
          if (last) { G.scene = 'ending'; G.sceneT = 0; }
          else { G.ladderIdx++; G.sel[1] = G.ladder[G.ladderIdx]; G.cpuLevel = 0.35 + G.ladderIdx * 0.25; G.scene = 'vs'; G.sceneT = 0; }
        });
      } else if (cpuLost) {
        G.continueT--;
        const n = Math.ceil(G.continueT / 60);
        text('CONTINUE?', W * 0.68, 290, 40, '#ff5a5a');
        text(String(Math.max(0, n)), W * 0.68, 350, 64, '#fff');
        menuItems(['YES', 'NO'], 430, G.menuIdx, i => { if (i === 0) { G.scene = 'vs'; G.sceneT = 0; } else G.scene = 'title'; });
        if (G.continueT <= 0) { G.scene = 'title'; }
      }
    }
    void l;
  }
  function wrapText(t, x, y, maxW, lh) {
    let line = '', yy = y;
    for (const ch of t) {
      if (ctx.measureText(line + ch).width > maxW) { ctx.fillText(line, x, yy); line = ch; yy += lh; }
      else line += ch;
    }
    ctx.fillText(line, x, yy);
  }
  function drawEnding() {
    G.sceneT++;
    const d = DEFS[G.sel[0]];
    STAGES[d.stage].draw(200 + G.sceneT * 0.2);
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, 0, W, H);
    drawStatic(d, pz(WIN, d.id === 'tamsin' ? { fa: [1.2, 1.6], open: true } : {}), W / 2, GROUND, 1.6, 1);
    text('CONGRATULATIONS!', W / 2, 60, 44, '#ffd23f');
    ctx.font = '20px sans-serif'; ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
    d.ending.forEach((l, i) => {
      ctx.globalAlpha = clamp((G.sceneT - i * 70) / 40, 0, 1);
      ctx.fillText(l, W / 2, 120 + i * 34);
    });
    ctx.globalAlpha = 1;
    if (G.sceneT > d.ending.length * 70 + 60) {
      text('THANK YOU FOR PLAYING', W / 2, 300, 30, '#fff');
      text('AXIOM CLASH II — game design, characters, code: Claude', W / 2, 336, 14, '#aaa', 'center', false);
      menuItems(['TITLE'], 400, 0, () => { G.scene = 'title'; });
    }
  }

  function drawTouchControls() {
    if (!isTouch || G.scene !== 'fight') return;
    sctx.save();
    sctx.scale(DPR, DPR);
    sctx.globalAlpha = 0.55;
    const dp = touch.dpad;
    sctx.fillStyle = 'rgba(255,255,255,0.12)'; sctx.strokeStyle = 'rgba(255,255,255,0.5)'; sctx.lineWidth = 2;
    sctx.beginPath(); sctx.arc(dp.x, dp.y, dp.r, 0, TAU); sctx.fill(); sctx.stroke();
    const h = touch.held;
    const kx = (h.r ? 1 : 0) - (h.l ? 1 : 0), ky = (h.d ? 1 : 0) - (h.u ? 1 : 0);
    sctx.fillStyle = 'rgba(255,255,255,0.6)';
    sctx.beginPath(); sctx.arc(dp.x + kx * dp.r * 0.5, dp.y + ky * dp.r * 0.5, dp.r * 0.38, 0, TAU); sctx.fill();
    for (const b of touch.buttons) {
      const on = touch.btnHeld[b.id];
      sctx.fillStyle = on ? (b.c || '#ff4d4d') : 'rgba(255,255,255,0.15)';
      sctx.strokeStyle = b.c || 'rgba(255,255,255,0.7)';
      sctx.beginPath(); sctx.arc(b.x, b.y, b.r, 0, TAU); sctx.fill(); sctx.stroke();
      sctx.fillStyle = '#fff'; sctx.font = 'bold ' + (b.r * 0.6 | 0) + 'px sans-serif'; sctx.textAlign = 'center'; sctx.textBaseline = 'middle';
      sctx.fillText(b.id, b.x, b.y);
    }
    sctx.restore();
  }

  // ====================================================================
  //  MENU INPUT
  // ====================================================================
  function menuInput(p) {
    const r = rawInput(p);
    const prev = G.menuPrev[p];
    const pr = k => r[k] && !prev[k];
    G.menuPrev[p] = r;
    const sys = p === 0 ? G.sysPress : new Set();
    return {
      up: pr('u'), down: pr('d'), left: pr('l'), right: pr('r'),
      ok: pr('LP') || pr('HP') || (p === 0 && (keys.has('Space') && !G.spacePrev)) || sys.has('Enter') || (r.START && !prev.START),
      back: pr('LK') || sys.has('Escape'),
    };
  }

  function stepMenus() {
    const m0 = menuInput(0), m1 = menuInput(1);
    G.spacePrev = keys.has('Space');
    const mv = (m, n) => {
      if (m.up) { G.menuIdx = (G.menuIdx + n - 1) % n; SFX.select(); }
      if (m.down) { G.menuIdx = (G.menuIdx + 1) % n; SFX.select(); }
    };
    if (G.scene === 'title') {
      mv(m0, 3);
      if (m0.ok) { SFX.confirm(); pickTitle(G.menuIdx); G.menuIdx = 0; }
    } else if (G.scene === 'howto') {
      if (m0.ok || m0.back) G.scene = 'title';
    } else if (G.scene === 'select') {
      const ms = [m0, m1];
      for (let p = 0; p < 2; p++) {
        if (G.mode === 'cpu' && p === 1) continue;
        const m = ms[p];
        if (m.back) {
          if (G.selDone[p]) G.selDone[p] = false; else if (p === 0) G.scene = 'title';
          continue;
        }
        if (G.selDone[p]) continue;
        if (m.left) { G.sel[p] = (G.sel[p] + 3) % 4; SFX.select(); }
        if (m.right) { G.sel[p] = (G.sel[p] + 1) % 4; SFX.select(); }
        if (m.ok) confirmSel(p);
      }
    } else if (G.scene === 'result') {
      if (G.sceneT > 60) {
        const n = G.mode === '2p' ? 3 : G.matchWinner === 1 ? 2 : 1;
        mv(m0, n);
        if (m0.ok) {
          const before = G.clicks.length;
          // trigger currently highlighted item via its click handler
          const items = G.clicks.filter(c => c.menu);
          void before; void items;
          G.pendingOk = true;
        }
      }
    } else if (G.scene === 'ending') {
      if (m0.ok && G.sceneT > 200) G.scene = 'title';
    }
  }

  // ====================================================================
  //  MAIN LOOP
  // ====================================================================
  function update() {
    G.frame++;
    if (G.banner && !G.paused) { G.banner.t++; if (G.banner.t > G.banner.dur) G.banner = null; }
    if (G.scene === 'fight') {
      if (G.sysPress.has('Escape') || G.sysPress.has('Enter') || G.sysPress.has('KeyP') || readPad(0).START && !G.startPrev) {
        if (!G.paused) { G.paused = true; G.pauseIdx = 0; }
        else if (G.sysPress.has('Enter')) { if (G.pauseIdx === 0) G.paused = false; else { G.paused = false; G.scene = 'title'; } }
        else G.paused = false;
      }
      G.startPrev = readPad(0).START;
      if (G.paused) {
        const m = menuInput(0);
        if (m.up || m.down) G.pauseIdx = 1 - G.pauseIdx;
        if (m.ok && !G.sysPress.has('Enter')) { if (G.pauseIdx === 0) G.paused = false; else { G.paused = false; G.scene = 'title'; } }
      } else stepFight();
    } else stepMenus();
    G.sysPress.clear();
  }

  function render() {
    G.clicks = [];
    ctx.setTransform(RS, 0, 0, RS, 0, 0);
    ctx.save();
    switch (G.scene) {
      case 'title': drawTitle(); break;
      case 'howto': drawHowto(); break;
      case 'select': drawSelect(); break;
      case 'vs': drawVs(); break;
      case 'fight': drawFightScene(); break;
      case 'result': drawResult(); break;
      case 'ending': drawEnding(); break;
    }
    ctx.restore();
    // keyboard "ok" on result screen: activate highlighted menu item
    if (G.pendingOk) {
      G.pendingOk = false;
      const menu = G.clicks.filter(c => c.w === 400);
      const it = menu[Math.min(G.menuIdx, menu.length - 1)];
      if (it) { it.fn(); G.menuIdx = 0; }
    }
    // present
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.fillStyle = '#000'; sctx.fillRect(0, 0, screen.width, screen.height);
    sctx.imageSmoothingEnabled = true;
    sctx.drawImage(buf, view.x * DPR, view.y * DPR, W * view.s * DPR, H * view.s * DPR);
    drawTouchControls();
  }

  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    SW = window.innerWidth; SH = window.innerHeight;
    screen.width = SW * DPR; screen.height = SH * DPR;
    screen.style.width = SW + 'px'; screen.style.height = SH + 'px';
    const portrait = SH > SW;
    const availH = isTouch && portrait ? SH * 0.56 : SH;
    const s = Math.min(SW / W, availH / H);
    view.s = s; view.x = (SW - W * s) / 2;
    view.y = isTouch && portrait ? Math.max(0, (availH - H * s) / 2) : (SH - H * s) / 2;
    setRS(G.forceRS || clamp(Math.ceil(view.s * DPR), 1, 2));
    layoutTouch();
  }
  window.addEventListener('resize', resize);
  resize();

  let last = performance.now(), acc = 0;
  const STEP = 1000 / 60;
  function loop(now) {
    if (G.manual) { last = now; requestAnimationFrame(loop); return; }
    acc += Math.min(100, now - last); last = now;
    let n = 0;
    while (acc >= STEP && n < 5) { update(); acc -= STEP; n++; }
    render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // test / debug hook
  window.__AC = { G, DEFS, Fighter, startMatch, update, render, keys, CPU, SFX, ctx, buf, setRS, skeleton, NORMALS, drawStatic, lerpPose, IDLE, STAGES };
})();
