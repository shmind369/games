// MANSION 3D - builds the mansion from plan.js: rooms are rasterised onto a grid per floor, walls are generated
// where two different spaces meet (doors / windows / railings cut into them), then floors, slabs, roof, the grand
// staircase, furniture and the garden are added. View modes: 1F / 2F / whole house, plus a walk-through.
import * as THREE from 'three';
import { OrbitControls } from '../car-dent/vendor/controls/OrbitControls.js';
import { mergeGeometries } from '../car-dent/vendor/utils/BufferGeometryUtils.js';
import { GLTFLoader } from '../car-dent/vendor/loaders/GLTFLoader.js';
import { FLOORS, ROOMS, DOORS, STAIR, atriumAt, FURNITURE } from './plan.js';

/* ============================== renderer / scene ============================== */
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(1.5, devicePixelRatio || 1));   // capped: fill-rate is the main cost on phones
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;   // the scene is static: shadows are re-rendered only when the sun moves / floors change
document.getElementById('view').prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbcd3e6);
scene.fog = new THREE.Fog(0xbcd3e6, 70, 160);
const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 400);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.49; controls.minDistance = 4; controls.maxDistance = 90;

const hemi = new THREE.HemisphereLight(0xeef4ff, 0x6a6050, 1.6); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2dc, 2.4);
sun.position.set(-22, 34, 26); sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 22, bottom: -22, near: 1, far: 100 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
scene.add(sun); scene.add(sun.target);

/* ============================== procedural textures ============================== */
function canvasTex(size, draw, repeatMeters) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4; t.userData.meters = repeatMeters; return t;
}
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const noise = (g, n, a, b) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${a},${b})`; g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 3, 1 + rnd() * 3); } };
const TEX = {
  marble: canvasTex(256, (g, s) => {
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#efe4d2' : '#e2d2b8'; g.fillRect(i * 128, j * 128, 128, 128); }
    g.strokeStyle = 'rgba(160,140,110,.25)'; g.lineWidth = 1;
    for (let k = 0; k < 6; k++) { g.beginPath(); let x = rnd() * 256, y = rnd() * 256; g.moveTo(x, y); for (let m = 0; m < 5; m++) { x += (rnd() - 0.5) * 80; y += rnd() * 50; g.lineTo(x, y); } g.stroke(); }
    g.strokeStyle = '#b9a685'; g.lineWidth = 2; g.strokeRect(0, 0, 128, 128); g.strokeRect(128, 128, 128, 128); g.strokeRect(128, 0, 128, 128); g.strokeRect(0, 128, 128, 128);
    g.fillStyle = '#9c7f58'; for (const [x, y] of [[0, 0], [128, 0], [0, 128], [128, 128], [256, 0], [0, 256], [256, 256], [128, 256], [256, 128]]) { g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillRect(-9, -9, 18, 18); g.restore(); }
  }, 1.6),
  wood: canvasTex(256, (g, s) => {
    for (let r = 0; r < 8; r++) { const off = (r % 2) * 128; for (let k = -1; k < 2; k++) { const l = 140 + rnd() * 30 | 0; g.fillStyle = `hsl(28,${45 + rnd() * 10}%,${36 + rnd() * 8}%)`; g.fillRect(off + k * 256 / 2 * 2, r * 32, 256, 32); }
      g.fillStyle = 'rgba(40,20,10,.5)'; g.fillRect(0, r * 32, 256, 1); g.fillRect(off, r * 32, 1, 32); }
    noise(g, 900, '60,30,15', 0.12);
  }, 1.6),
  woodDark: canvasTex(256, (g, s) => {
    for (let r = 0; r < 8; r++) { const off = (r % 2) * 128; g.fillStyle = `hsl(22,${40 + rnd() * 10}%,${20 + rnd() * 6}%)`; g.fillRect(0, r * 32, 256, 32);
      g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, r * 32, 256, 1); g.fillRect(off, r * 32, 1, 32); }
    noise(g, 900, '0,0,0', 0.15);
  }, 1.6),
  parquet: canvasTex(256, (g, s) => {
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      g.fillStyle = `hsl(30,${42 + rnd() * 10}%,${40 + rnd() * 10}%)`; g.fillRect(i * 32, j * 32, 32, 32);
      g.fillStyle = 'rgba(60,30,10,.35)'; for (let k = 0; k < 4; k++) (i + j) % 2 ? g.fillRect(i * 32 + k * 8, j * 32, 1, 32) : g.fillRect(i * 32, j * 32 + k * 8, 32, 1);
    }
  }, 1.2),
  carpet: canvasTex(256, (g, s) => { g.fillStyle = '#cdbca4'; g.fillRect(0, 0, s, s); noise(g, 4000, '120,100,80', 0.12); }, 1.5),
  carpetRed: canvasTex(256, (g, s) => { g.fillStyle = '#8a3a2c'; g.fillRect(0, 0, s, s); noise(g, 4000, '60,10,10', 0.18); }, 1.5),
  tile: canvasTex(256, (g, s) => { g.fillStyle = '#f1efe9'; g.fillRect(0, 0, s, s); g.fillStyle = '#c9c3b8'; for (let i = 0; i <= 4; i++) { g.fillRect(i * 64 - 1, 0, 2, s); g.fillRect(0, i * 64 - 1, s, 2); } noise(g, 600, '150,140,130', 0.1); }, 1.2),
  stone: canvasTex(256, (g, s) => {
    g.fillStyle = '#cfc8bb'; g.fillRect(0, 0, s, s);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) { g.fillStyle = `hsl(38,${10 + rnd() * 8}%,${72 + rnd() * 10}%)`; g.fillRect(k * 96 + (r % 2) * 40 - 40, r * 64, 92, 60); }
    noise(g, 1500, '90,80,70', 0.12);
  }, 2.4),
  grass: canvasTex(256, (g, s) => { g.fillStyle = '#6f9a4c'; g.fillRect(0, 0, s, s); noise(g, 6000, '40,80,20', 0.25); noise(g, 3000, '150,190,90', 0.2); }, 4),
  slate: canvasTex(256, (g, s) => { g.fillStyle = '#4a5260'; g.fillRect(0, 0, s, s); for (let r = 0; r < 16; r++) { g.fillStyle = 'rgba(20,25,35,.6)'; g.fillRect(0, r * 16, s, 1.5); for (let k = 0; k < 10; k++) g.fillRect(k * 26 + (r % 2) * 13, r * 16, 1, 16); } noise(g, 1500, '120,130,150', 0.15); }, 1.5),
  books: canvasTex(256, (g, s) => {
    g.fillStyle = '#3a2416'; g.fillRect(0, 0, s, s);
    for (let r = 0; r < 4; r++) { let x = 4; while (x < 250) { const w = 6 + rnd() * 10, h = 40 + rnd() * 18; g.fillStyle = `hsl(${rnd() * 360},${35 + rnd() * 30}%,${25 + rnd() * 25}%)`; g.fillRect(x, r * 64 + 62 - h, w, h); x += w + 1; } g.fillStyle = '#25160c'; g.fillRect(0, r * 64 + 58, s, 6); }
  }, 1.2),
};
const M = {};
const std = (name, o) => (M[name] = new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.85, metalness: 0 }, o)));
for (const k of ['marble', 'wood', 'woodDark', 'parquet', 'carpet', 'carpetRed', 'tile', 'stone', 'grass', 'slate']) std('f_' + k, { map: TEX[k], roughness: k === 'marble' || k === 'tile' ? 0.35 : 0.8 });
std('wallIn', { color: 0xf1e8d8 }); std('wallOut', { color: 0xe9dfcd }); std('plaster', { color: 0xf4efe6 });
std('trim', { color: 0xfaf7f0 }); std('cornice', { color: 0xdcd2bf });
std('glass', { color: 0x9fc7e3, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.38 });
std('rail', { color: 0xf5f0e6 }); std('iron', { color: 0x2b2622, metalness: 0.4, roughness: 0.5 });
std('woodF', { color: 0x6a4428 }); std('woodFDark', { color: 0x3c2516 }); std('fabric', { color: 0xd8c8ae }); std('fabric2', { color: 0x8a5a48 });
std('linen', { color: 0xf6f2ea }); std('blanket', { color: 0xb59a7a }); std('green', { color: 0x4f7a3a }); std('greenDark', { color: 0x3d6330 });
std('pot', { color: 0xb8a58a }); std('porcelain', { color: 0xffffff, roughness: 0.3 }); std('steel', { color: 0xcfd3d6, metalness: 0.6, roughness: 0.35 });
std('flower', { color: 0xe7a0b4 }); std('gold', { color: 0xd8b25a, metalness: 0.8, roughness: 0.35, emissive: 0x3a2a08 });
std('lamp', { color: 0xfff1c8, emissive: 0xffd98a, emissiveIntensity: 1.2 }); std('water', { color: 0x7fb4d6, roughness: 0.1, metalness: 0.2 });
std('shelf', { map: TEX.books }); std('road', { color: 0xd9d2c4 });

/* ============================== geometry batching ============================== */
// boxes are collected per (group, material) and merged into one mesh each
const batches = {};
function addGeo(group, mat, geo, uvMeters) {
  if (uvMeters) {   // world-space planar uvs (x, z) for floors and slabs
    geo = geo.toNonIndexed(); const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
      const u = ay > 0.5 ? p.getX(i) : ax > 0.5 ? p.getZ(i) : p.getX(i), v = ay > 0.5 ? p.getZ(i) : p.getY(i);
      uv[i * 2] = u / uvMeters; uv[i * 2 + 1] = v / uvMeters;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  } else if (geo.index) geo = geo.toNonIndexed();
  const key = group + '|' + mat;
  (batches[key] = batches[key] || []).push(geo);
}
function box(group, mat, x0, y0, z0, x1, y1, z1, uvMeters) {
  const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  addGeo(group, mat, g, uvMeters);
}
function boxC(group, mat, cx, cy, cz, sx, sy, sz, rotY) {
  const g = new THREE.BoxGeometry(sx, sy, sz); if (rotY) g.rotateY(rotY); g.translate(cx, cy, cz); addGeo(group, mat, g);
}
function cyl(group, mat, cx, cy, cz, rTop, rBot, h, seg) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg || 12, 1, seg != null && seg <= 6); g.translate(cx, cy, cz); addGeo(group, mat, g);
}
function sph(group, mat, cx, cy, cz, r, sy) {
  const g = new THREE.SphereGeometry(r, 10, 7); if (sy) g.scale(1, sy, 1); g.translate(cx, cy, cz); addGeo(group, mat, g);
}
const groups = {};
function flush() {
  for (const key in batches) {
    const [gname, mat] = key.split('|');
    const geos = batches[key].map(g => { for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; });
    const mesh = new THREE.Mesh(mergeGeometries(geos), M[mat]);
    mesh.castShadow = mat !== 'glass' && mat !== 'lamp'; mesh.receiveShadow = true;
    if (!groups[gname]) { groups[gname] = new THREE.Group(); groups[gname].name = gname; scene.add(groups[gname]); }
    groups[gname].add(mesh);
  }
}

/* ============================== grid rasterisation ============================== */
const C = 0.125, X0 = -16, Z0 = -9, W = 304, H = 160;   // grid covering x -16..22, z -9..11
const ix = x => Math.floor((x - X0) / C), iz = z => Math.floor((z - Z0) / C);
const cx = i => X0 + (i + 0.5) * C, cz = j => Z0 + (j + 0.5) * C;
const roomsById = {};
const grids = {};
for (const F of FLOORS) {
  const g = new Int16Array(W * H);   // 0 empty, -1 void (atrium), else room index + 1
  const list = ROOMS.filter(r => r.f === F.id);
  list.forEach(r => { r.idx = ROOMS.indexOf(r) + 1; roomsById[r.f + ':' + r.id] = r; });
  for (const r of list) for (const [a, b, c, d] of r.rects) {
    const [x0, z0] = F.P(a, b), [x1, z1] = F.P(c, d);
    for (let j = iz(z0); j < iz(z1) + 1; j++) for (let i = ix(x0); i < ix(x1) + 1; i++) {
      if (i < 0 || j < 0 || i >= W || j >= H) continue;
      const x = cx(i), z = cz(j); if (x >= x0 && x < x1 && z >= z0 && z < z1) g[j * W + i] = r.idx;
    }
  }
  if (F.id === 2) { const hall = roomsById['2:hall2'].idx; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (g[j * W + i] === hall && atriumAt(cx(i), cz(j))) g[j * W + i] = -1; }
  grids[F.id] = g;
}
const cell = (f, i, j) => (i < 0 || j < 0 || i >= W || j >= H ? 0 : grids[f][j * W + i]);
const roomOf = v => (v > 0 ? ROOMS[v - 1] : null);

/* ============================== wall edges ============================== */
// edge kinds: 0 none, 1 interior wall, 2 exterior wall, 3 interior door, 4 exterior door, 5 window, 6 railing
const edges = {};
function edgeKind(f, a, b) {
  if (a === b) return 0;
  const A = roomOf(a), B = roomOf(b);
  if (a === -1 || b === -1) { const o = a === -1 ? B : A; return o && o.id === 'hall2' ? 6 : o ? 1 : 0; }
  if (A && B) { if (A.kind === 'in' && B.kind === 'in') return 1; if (A.kind === 'in' || B.kind === 'in') return 2; return 0; }
  const R = A || B; if (R.kind === 'in') return 2;
  return R.id === 'balcony' ? 6 : 0;
}
for (const F of FLOORS) {
  const f = F.id, vx = new Uint8Array((W + 1) * H), hz = new Uint8Array(W * (H + 1));
  for (let j = 0; j < H; j++) for (let i = 0; i <= W; i++) vx[j * (W + 1) + i] = edgeKind(f, cell(f, i - 1, j), cell(f, i, j));
  for (let j = 0; j <= H; j++) for (let i = 0; i < W; i++) hz[j * W + i] = edgeKind(f, cell(f, i, j - 1), cell(f, i, j));
  edges[f] = { vx, hz };
}
// doors: the longest straight run of edges between the two spaces, opened around its middle
for (const [f, a, b, width, side] of DOORS) {
  const A = roomsById[f + ':' + a].idx, B = b ? roomsById[f + ':' + b].idx : 0, { vx, hz } = edges[f];
  const runs = [];
  const scan = (vertical) => {
    const nLines = vertical ? W + 1 : H + 1, nAlong = vertical ? H : W;
    for (let L = 0; L < nLines; L++) {
      let start = -1;
      for (let k = 0; k <= nAlong; k++) {
        let ok = false;
        if (k < nAlong) {
          const p = vertical ? cell(f, L - 1, k) : cell(f, k, L - 1), q = vertical ? cell(f, L, k) : cell(f, k, L);
          if (b) ok = (p === A && q === B) || (p === B && q === A);
          else if (side === 'S') ok = !vertical && p === A && (q === 0 || roomOf(q)?.kind === 'out');
          else if (side === 'N') ok = !vertical && q === A && p === 0;
          else if (side === 'E') ok = vertical && p === A && q === 0;
          else if (side === 'W') ok = vertical && q === A && p === 0;
        }
        if (ok && start < 0) start = k;
        if (!ok && start >= 0) { runs.push({ vertical, L, s: start, e: k }); start = -1; }
      }
    }
  };
  scan(true); scan(false);
  if (!runs.length) { console.warn('no wall for door', f, a, b); continue; }
  const run = runs.sort((p, q) => (q.e - q.s) - (p.e - p.s))[0];
  const mid = (run.s + run.e) / 2, half = Math.min(width / C / 2, (run.e - run.s) / 2 - 1);
  const ext = !b || roomOf(B).kind === 'out';
  for (let k = Math.round(mid - half); k < Math.round(mid + half); k++) {
    if (run.vertical) vx[k * (W + 1) + run.L] = ext ? 4 : 3; else hz[run.L * W + k] = ext ? 4 : 3;
  }
}
// windows: evenly spaced along every exterior wall run
for (const F of FLOORS) {
  const { vx, hz } = edges[F.id];
  const place = (get, set, nLines, nAlong) => {
    for (let L = 0; L < nLines; L++) {
      let s = -1;
      for (let k = 0; k <= nAlong; k++) {
        const on = k < nAlong && get(L, k) === 2;
        if (on && s < 0) s = k;
        if (!on && s >= 0) {
          const len = (k - s) * C, n = Math.floor((len - 0.7) / 2.3);
          if (n >= 1) { const step = len / n, ww = Math.min(1.3, step - 0.6); for (let w = 0; w < n; w++) { const c0 = s + (step * (w + 0.5) - ww / 2) / C, c1 = c0 + ww / C; for (let q = Math.round(c0); q < Math.round(c1); q++) set(L, q, 5); } }
          else if (len >= 1.3) { const c0 = s + (len / 2 - 0.45) / C; for (let q = Math.round(c0); q < Math.round(c0 + 0.9 / C); q++) set(L, q, 5); }
          s = -1;
        }
      }
    }
  };
  place((L, k) => vx[k * (W + 1) + L], (L, k, v) => vx[k * (W + 1) + L] = v, W + 1, H);
  place((L, k) => hz[L * W + k], (L, k, v) => hz[L * W + k] = v, H + 1, W);
}

/* ============================== build walls ============================== */
const THICK = { 1: 0.12, 2: 0.3, 3: 0.12, 4: 0.3, 5: 0.3, 6: 0.12 };
function buildWalls(F) {
  const f = F.id, g = 'f' + f, { vx, hz } = edges[f], y0 = F.base, Hh = F.height;
  const sill = f === 1 ? 0.45 : 0.6, top = f === 1 ? 2.95 : 2.7;
  const piece = (vertical, L, s, e, kind) => {
    const t = THICK[kind], line = vertical ? X0 + L * C : Z0 + L * C, a = (vertical ? Z0 : X0) + s * C, b = (vertical ? Z0 : X0) + e * C;
    const ext = kind === 1 || kind === 2 ? t / 2 : 0;
    const seg = (mat, ya, yb, tt) => vertical ? box(g, mat, line - tt / 2, y0 + ya, a - ext, line + tt / 2, y0 + yb, b + ext) : box(g, mat, a - ext, y0 + ya, line - tt / 2, b + ext, y0 + yb, line + tt / 2);
    const wallMat = kind === 2 || kind === 4 || kind === 5 ? 'wallOut' : 'wallIn';
    if (kind === 1 || kind === 2) seg(wallMat, 0, Hh, t);
    else if (kind === 3) seg('wallIn', 2.3, Hh, t);
    else if (kind === 4) { seg('wallOut', 2.75, Hh, t); seg('trim', 2.65, 2.75, t + 0.04); }
    else if (kind === 5) {
      seg('wallOut', 0, sill, t); seg('wallOut', top, Hh, t); seg('trim', sill - 0.06, sill, t + 0.08); seg('trim', top, top + 0.12, t + 0.06);
      seg('glass', sill, top, 0.03);
      // frame: mullion and transom
      const m = (a + b) / 2;
      if (vertical) { box(g, 'trim', line - 0.05, y0 + sill, m - 0.03, line + 0.05, y0 + top, m + 0.03); box(g, 'trim', line - 0.05, y0 + top - 0.55, a, line + 0.05, y0 + top - 0.5, b); }
      else { box(g, 'trim', m - 0.03, y0 + sill, line - 0.05, m + 0.03, y0 + top, line + 0.05); box(g, 'trim', a, y0 + top - 0.55, line - 0.05, b, y0 + top - 0.5, line + 0.05); }
    } else if (kind === 6) {
      seg('rail', 0, 0.12, 0.2); seg('rail', 0.95, 1.05, 0.14);
      const n = Math.max(1, Math.round((b - a) / 0.22));
      for (let k = 0; k <= n; k++) { const p = a + (b - a) * k / n; vertical ? cyl(g, 'rail', line, y0 + 0.53, p, 0.03, 0.04, 0.84, 5) : cyl(g, 'rail', p, y0 + 0.53, line, 0.03, 0.04, 0.84, 5); }
    }
  };
  const runs = (get, nLines, nAlong, vertical) => {
    for (let L = 0; L < nLines; L++) {
      let s = 0, kind = get(L, 0);
      for (let k = 1; k <= nAlong; k++) {
        const kk = k < nAlong ? get(L, k) : -1;
        if (kk !== kind) { if (kind > 0) piece(vertical, L, s, k, kind); s = k; kind = kk; }
      }
    }
  };
  runs((L, k) => vx[k * (W + 1) + L], W + 1, H, true);
  runs((L, k) => hz[L * W + k], H + 1, W, false);
}

/* ============================== floors, slabs, roof (greedy rectangles) ============================== */
function rects(test) {   // greedy meshing of grid cells where test(i, j) is true
  const used = new Uint8Array(W * H), out = [];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    if (used[j * W + i] || !test(i, j)) continue;
    let w = 1; while (i + w < W && !used[j * W + i + w] && test(i + w, j)) w++;
    let h = 1; outer: while (j + h < H) { for (let k = 0; k < w; k++) if (used[(j + h) * W + i + k] || !test(i + k, j + h)) break outer; h++; }
    for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) used[(j + b) * W + i + a] = 1;
    out.push([X0 + i * C, Z0 + j * C, X0 + (i + w) * C, Z0 + (j + h) * C]);
  }
  return out;
}
function buildFloors() {
  const PLINTH = -0.45;
  for (const r of ROOMS) {
    const F = FLOORS[r.f - 1], tex = TEX[r.floor];
    for (const [x0, z0, x1, z1] of rects((i, j) => cell(r.f, i, j) === r.idx)) {
      if (r.f === 1) box('f1', 'f_' + r.floor, x0, PLINTH, z0, x1, 0.0, z1, tex.userData.meters);
      else { box('f2', 'plaster', x0, F.base - 0.2, z0, x1, F.base - 0.02, z1); box('f2', 'f_' + r.floor, x0, F.base - 0.02, z0, x1, F.base, z1, tex.userData.meters); }
    }
  }
  // 1F parts not covered by the upper floor get a flat roof; the upper floor gets a stepped mansard roof
  const covered = (i, j) => cell(2, i, j) !== 0;
  for (const [x0, z0, x1, z1] of rects((i, j) => { const v = cell(1, i, j); return v > 0 && roomOf(v).kind === 'in' && !covered(i, j); })) {
    box('roof1', 'f_slate', x0 - 0.15, 3.6, z0 - 0.15, x1 + 0.15, 3.85, z1 + 0.15, 1.5);
    box('roof1', 'cornice', x0 - 0.2, 3.55, z0 - 0.2, x1 + 0.2, 3.65, z1 + 0.2);
  }
  const top = FLOORS[1].base + FLOORS[1].height;
  const roofCell = (i, j) => { const v = cell(2, i, j); return v === -1 || (v > 0 && roomOf(v).kind === 'in'); };
  const eroded = (k) => { const ok = (i, j) => { for (let b = -k; b <= k; b++) for (let a = -k; a <= k; a++) if (!roofCell(i + a, j + b)) return false; return true; }; return ok; };
  const tiers = [[0, top, top + 0.25, 'cornice', 0.2], [4, top + 0.25, top + 1.0, 'f_slate', 0], [10, top + 1.0, top + 1.7, 'f_slate', 0], [18, top + 1.7, top + 2.2, 'f_slate', 0]];
  for (const [k, ya, yb, mat, grow] of tiers) for (const [x0, z0, x1, z1] of rects(k ? eroded(k) : roofCell)) box('roof2', mat, x0 - grow, ya, z0 - grow, x1 + grow, yb, z1 + grow, mat === 'f_slate' ? 1.5 : undefined);
  // chimneys
  for (const [x, z] of [[-9.5, -1.2], [11.5, -2.5]]) { box('roof2', 'wallOut', x - 0.5, top, z - 0.35, x + 0.5, top + 3.4, z + 0.35); box('roof2', 'cornice', x - 0.6, top + 3.3, z - 0.45, x + 0.6, top + 3.5, z + 0.45); }
}

/* ============================== grand staircase ============================== */
const stairH = t => THREE.MathUtils.clamp((t - STAIR.t0) / (STAIR.t1 - STAIR.t0), 0, 1) * FLOORS[1].base;
function buildStairs() {
  for (const s of [1, -1]) {
    const n = STAIR.steps, dt = (STAIR.t1 - STAIR.t0) / n;
    for (let k = 0; k < n; k++) {
      const t = STAIR.t0 + dt * (k + 0.5), a = THREE.MathUtils.degToRad(t), y = FLOORS[1].base * (k + 1) / n;
      const rot = Math.atan2(-Math.sin(a), s * Math.cos(a)), [px, pz] = stairPos(s, t);   // local x -> radial direction
      const len = STAIR.r * THREE.MathUtils.degToRad(dt) * 1.3;
      const g = new THREE.BoxGeometry(STAIR.w, 0.17, len); g.translate(0, y - 0.085, 0); g.rotateY(rot); g.translate(px, 0, pz);
      addGeo('f1', 'f_marble', g, 1.6);
      // a solid flight underneath
      const sg = new THREE.BoxGeometry(STAIR.w * 0.96, Math.max(0.05, y - 0.17), len); sg.translate(0, (y - 0.17) / 2, 0); sg.rotateY(rot); sg.translate(px, 0, pz);
      addGeo('f1', 'plaster', sg);
      // balusters on both sides
      for (const side of [-1, 1]) {
        const [bx, bz] = stairPos(s, t, side * (STAIR.w / 2 - 0.05));
        cyl('f1', 'rail', bx, y + 0.45, bz, 0.025, 0.035, 0.9, 6);
      }
    }
    // handrails as short segments
    for (const side of [-1, 1]) for (let k = 0; k < 40; k++) {
      const ta = STAIR.t0 + (STAIR.t1 - STAIR.t0) * k / 40, tb = STAIR.t0 + (STAIR.t1 - STAIR.t0) * (k + 1) / 40;
      const [ax, az] = stairPos(s, ta, side * (STAIR.w / 2 - 0.05)), [bx, bz] = stairPos(s, tb, side * (STAIR.w / 2 - 0.05));
      const ya = stairH(ta) + 0.92, yb = stairH(tb) + 0.92, A = new THREE.Vector3(ax, ya, az), B = new THREE.Vector3(bx, yb, bz);
      const g = new THREE.CylinderGeometry(0.04, 0.04, A.distanceTo(B) + 0.02, 6);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()));
      g.translate((ax + bx) / 2, (ya + yb) / 2, (az + bz) / 2); addGeo('f1', 'woodFDark', g);
    }
    // newel posts at the foot
    const [nx, nz] = stairPos(s, STAIR.t0 - 2, -(STAIR.w / 2 - 0.05)), [mx, mz] = stairPos(s, STAIR.t0 - 2, STAIR.w / 2 - 0.05);
    for (const [x, z] of [[nx, nz], [mx, mz]]) { box('f1', 'rail', x - 0.09, 0, z - 0.09, x + 0.09, 1.15, z + 0.09); sph('f1', 'gold', x, 1.22, z, 0.08); }
  }
}
// point on the left (s = 1) or right (s = -1) flight at angle t (degrees), offset sideways by o (m) from the walking line.
// t0 is at the front of the hall (the foot, by the entrance), t1 at the back (the 2F landing)
function stairPos(s, t, o = 0) {
  const a = THREE.MathUtils.degToRad(t), r = STAIR.r + o;
  return [STAIR.cx + s * r * Math.cos(a), STAIR.cz + r * Math.sin(a)];
}
// which flight / angle a point is on (for walking)
function onStair(x, z) {
  for (const s of [1, -1]) {
    const dx = (x - STAIR.cx) * s, dz = z - STAIR.cz, r = Math.hypot(dx, dz);
    if (Math.abs(r - STAIR.r) > STAIR.w / 2) continue;
    let t = THREE.MathUtils.radToDeg(Math.atan2(dz, dx)); if (t < 0) t += 360;
    if (t >= STAIR.t0 - 1 && t <= STAIR.t1 + 1.5) return t;
  }
  return null;
}

/* ============================== furniture ============================== */
function buildFurniture() {
  for (const [f, type, px, py, pw, ph, rot, opt = {}] of FURNITURE) {
    const F = FLOORS[f - 1], [x, z] = F.P(px, py), y = F.base, g = 'f' + f;
    const w = pw * 0.03, d = ph * (f === 1 ? 0.03 : 0.0257), ry = -rot * Math.PI / 2;
    const L = (lx, lz) => { const c = Math.cos(ry), s = Math.sin(ry); return [x + lx * c + lz * s, z - lx * s + lz * c]; };   // local -> world
    // sizes along the furniture's own axes (rot 1/3 swap the drawing's w/h)
    const sw = rot % 2 ? d : w, sd = rot % 2 ? w : d;
    const B = (mat, lx, ly, lz, bx, by, bz) => { const [wx, wz] = L(lx, lz); boxC(g, mat, wx, y + ly, wz, bx, by, bz, ry); };
    switch (type) {
      case 'rug': box(g, 'fabric2', x - w / 2, y, z - d / 2, x + w / 2, y + 0.015, z + d / 2); { const m = new THREE.MeshStandardMaterial({ color: opt.color || 0x8a3a2c, roughness: 1 }); const key = 'rug' + (opt.color || 0); M[key] = m; box(g, key, x - w / 2 + 0.12, y + 0.015, z - d / 2 + 0.12, x + w / 2 - 0.12, y + 0.02, z + d / 2 - 0.12); } break;
      case 'shelf': { const hh = opt.h || 2.4; B('shelf', 0, hh / 2, 0, sw, hh, Math.max(0.35, sd)); } break;
      case 'desk': B('woodFDark', 0, 0.74, 0, sw, 0.06, sd); B('woodFDark', -sw / 2 + 0.25, 0.36, 0, 0.45, 0.72, sd * 0.9); B('woodFDark', sw / 2 - 0.25, 0.36, 0, 0.45, 0.72, sd * 0.9); sph(g, 'lamp', ...[L(sw / 2 - 0.3, 0)].map(p => [p[0], y + 0.95, p[1]])[0], 0.1); break;
      case 'chair': B('woodF', 0, 0.45, 0, 0.45, 0.08, 0.45); B('woodF', 0, 0.22, 0, 0.38, 0.44, 0.38); B('woodF', 0, 0.75, -0.2, 0.45, 0.6, 0.06); break;
      case 'sofa': B('fabric', 0, 0.22, 0, sw, 0.44, sd); B('fabric', 0, 0.6, -sd / 2 + 0.1, sw, 0.55, 0.2); B('fabric', -sw / 2 + 0.08, 0.5, 0, 0.16, 0.25, sd); B('fabric', sw / 2 - 0.08, 0.5, 0, 0.16, 0.25, sd); break;
      case 'armchair': B('fabric2', 0, 0.22, 0, 0.75, 0.44, 0.75); B('fabric2', 0, 0.62, -0.3, 0.75, 0.55, 0.16); B('fabric2', -0.32, 0.52, 0, 0.12, 0.22, 0.75); B('fabric2', 0.32, 0.52, 0, 0.12, 0.22, 0.75); break;
      case 'table': { const hh = opt.h || 0.75, m = 'woodF'; B(m, 0, hh - 0.03, 0, sw, 0.06, sd); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B(m, a * (sw / 2 - 0.06), (hh - 0.06) / 2, b * (sd / 2 - 0.06), 0.06, hh - 0.06, 0.06); } break;
      case 'roundTable': cyl(g, opt.out ? 'iron' : 'woodFDark', x, y + 0.74, z, w / 2, w / 2, 0.05, 24); cyl(g, opt.out ? 'iron' : 'woodFDark', x, y + 0.37, z, 0.06, 0.2, 0.72, 10); break;
      case 'flowers': cyl(g, 'porcelain', x, y + 0.88, z, 0.12, 0.08, 0.25, 12); for (let k = 0; k < 9; k++) sph(g, k % 3 ? 'flower' : 'green', x + Math.cos(k) * 0.14, y + 1.08 + (k % 3) * 0.05, z + Math.sin(k * 1.7) * 0.14, 0.09); break;
      case 'pedestal': cyl(g, 'rail', x, y + 0.5, z, 0.22, 0.26, 1.0, 16); sph(g, 'pot', x, y + 1.15, z, 0.2, 0.8); sph(g, 'green', x, y + 1.45, z, 0.32); break;
      case 'plant': cyl(g, 'pot', x, y + 0.22, z, 0.2, 0.15, 0.44, 12); sph(g, 'green', x, y + 0.75, z, 0.34, 1.3); sph(g, 'greenDark', x + 0.12, y + 1.0, z - 0.05, 0.22); break;
      case 'dining': {
        B('woodFDark', 0, 0.74, 0, sw, 0.07, sd); B('woodFDark', -sw / 3, 0.36, 0, 0.18, 0.72, 0.18); B('woodFDark', sw / 3, 0.36, 0, 0.18, 0.72, 0.18);
        for (let k = 0; k < 6; k++) for (const s of [-1, 1]) { const lx = -sw / 2 + sw * (k + 0.5) / 6; B('fabric2', lx, 0.46, s * (sd / 2 + 0.35), 0.46, 0.08, 0.46); B('woodFDark', lx, 0.23, s * (sd / 2 + 0.35), 0.4, 0.44, 0.4); B('woodFDark', lx, 0.8, s * (sd / 2 + 0.56), 0.46, 0.66, 0.06); }
        for (const s of [-1, 1]) { B('fabric2', s * (sw / 2 + 0.4), 0.46, 0, 0.46, 0.08, 0.46); B('woodFDark', s * (sw / 2 + 0.6), 0.85, 0, 0.06, 0.8, 0.5); }
        for (const s of [-0.25, 0.25]) { const [wx, wz] = L(s * sw, 0); cyl(g, 'gold', wx, y + 0.9, wz, 0.03, 0.06, 0.3, 8); sph(g, 'lamp', wx, y + 1.08, wz, 0.04); }
      } break;
      case 'counter': { const m = opt.color ? 'porcelain' : 'woodF'; B(m, 0, 0.44, 0, sw, 0.88, sd); B('f_stone', 0, 0.9, 0, sw + 0.04, 0.04, sd + 0.04); } break;
      case 'bed': {
        const big = opt.big, hb = -sd / 2;   // headboard at the local -z side
        B('woodFDark', 0, 0.2, 0, sw, 0.4, sd); B('linen', 0, 0.5, 0.02, sw - 0.06, 0.2, sd - 0.06); B('blanket', 0, 0.62, sd * 0.15, sw - 0.02, 0.06, sd * 0.68);
        B('woodFDark', 0, 0.65, hb + 0.04, sw + 0.06, big ? 1.3 : 1.0, 0.1);
        const n = sw > 1.4 ? 2 : 1; for (let k = 0; k < n; k++) B('linen', n === 1 ? 0 : (k - 0.5) * sw * 0.5, 0.66, hb + 0.3, n === 1 ? sw * 0.7 : sw * 0.42, 0.14, 0.35);
      } break;
      case 'tub': B('porcelain', 0, 0.3, 0, sw, 0.6, sd); B('water', 0, 0.58, 0, sw - 0.15, 0.03, sd - 0.15); break;
      case 'toilet': B('porcelain', 0, 0.22, 0.05, 0.38, 0.44, 0.5); B('porcelain', 0, 0.55, -0.22, 0.4, 0.4, 0.18); break;
    }
  }
  // chandeliers: central hall (double height), dining, master bedroom, lounge
  const chand = (x, y, z, r, g) => {
    cyl(g, 'gold', x, y + 0.6, z, 0.02, 0.02, 1.2, 6); cyl(g, 'gold', x, y, z, r * 0.25, r * 0.5, 0.35, 12);
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; cyl(g, 'gold', x + Math.cos(a) * r, y - 0.05, z + Math.sin(a) * r, 0.03, 0.03, 0.12, 6); sph(g, 'lamp', x + Math.cos(a) * r, y + 0.08, z + Math.sin(a) * r, 0.07); }
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + 0.3; sph(g, 'lamp', x + Math.cos(a) * r * 0.55, y + 0.4, z + Math.sin(a) * r * 0.55, 0.055); }
  };
  chand(0, 5.6, 0.8, 0.95, 'f2'); chand(...FLOORS[0].P(1140, 622).flatMap((v, i) => (i ? [v] : [v, 2.75])), 0.6, 'f1');
  chand(FLOORS[1].P(1215, 140)[0], 6.2, FLOORS[1].P(1215, 140)[1], 0.55, 'f2'); chand(FLOORS[0].P(850, 560)[0], 2.8, FLOORS[0].P(850, 560)[1], 0.5, 'f1');
  for (const [x, y, z, i, d] of [[0, 5.2, 0.8, 18, 14], [FLOORS[0].P(1140, 622)[0], 2.6, FLOORS[0].P(1140, 622)[1], 6, 9]]) {
    addSpot('day', 0xffd9a0, i, d, 1.6, x, y, z);
  }
  // night: a warm ceiling light in every main room (grouped per floor, so hidden floors cost nothing)
  for (const r of ROOMS) {
    if (r.kind !== 'in' || !r.name || ['CL', 'トイレ', '納戸', 'パントリー'].includes(r.name) || r.id === 'hall') continue;
    const F = FLOORS[r.f - 1], [a, b, c, d] = r.rects[0], [x0, z0] = F.P(a, b), [x1, z1] = F.P(c, d);
    const size = Math.max(x1 - x0, z1 - z0);
    addSpot(r.f, 0xffd29a, 4 + size * 1.2, size * 1.4 + 3, 1.4, (x0 + x1) / 2, F.base + F.height - 0.5, (z0 + z1) / 2);
  }
}
// Light spots are only data: a small fixed pool of real PointLights is moved onto the spots nearest the view.
// (24 live point lights made every pixel loop over all of them; a constant pool size also avoids shader recompiles.)
const spots = [];
function addSpot(tag, color, intensity, distance, decay, x, y, z) { spots.push({ tag, color, intensity, distance, decay, p: new THREE.Vector3(x, y, z) }); }
const POOL = 6, pool = [];
for (let k = 0; k < POOL; k++) { const l = new THREE.PointLight(0xffffff, 0, 1, 1.5); pool.push(l); scene.add(l); }

/* ============================== garden, plinth, steps, fountain ============================== */
function buildSite() {
  const g = 'site';
  box(g, 'f_grass', -60, -0.6, -40, 60, -0.45, 50, 4);
  // forecourt, drive, steps to the entrance
  const [ex0, ez1] = FLOORS[0].P(742, 905), [ex1] = FLOORS[0].P(922, 905);
  box(g, 'f_stone', -9, -0.45, ez1, 9, -0.44, ez1 + 6.5, 2.4);
  for (let k = 0; k < 3; k++) box(g, 'f_stone', ex0 - 0.6 - k * 0.3, -0.45, ez1, ex1 + 0.6 + k * 0.3, -0.15 * k, ez1 + 1.05 - k * 0.35, 2.4);
  // portico columns and urns at the entrance
  for (const x of [ex0 + 0.1, ex1 - 0.1]) { cyl(g, 'rail', x, 1.6, ez1 - 0.2, 0.2, 0.22, 3.2, 16); box(g, 'cornice', x - 0.3, 0, ez1 - 0.5, x + 0.3, 0.2, ez1 + 0.1); }
  for (const x of [ex0 - 1.6, ex1 + 1.6]) { box(g, 'rail', x - 0.35, -0.45, ez1 + 0.2, x + 0.35, 0.5, ez1 + 0.9); cyl(g, 'rail', x, 0.75, ez1 + 0.55, 0.3, 0.18, 0.5, 14); sph(g, 'green', x, 1.15, ez1 + 0.55, 0.35); }
  box(g, 'road', -4, -0.452, ez1 + 6.5, 4, -0.44, 50);
  // fountain on the axis
  const fz = ez1 + 11;
  cyl(g, 'rail', 0.6, -0.2, fz, 3.4, 3.5, 0.5, 40); cyl(g, 'water', 0.6, 0.04, fz, 3.15, 3.15, 0.04, 40);
  cyl(g, 'rail', 0.6, 0.7, fz, 0.25, 0.35, 1.4, 16); cyl(g, 'rail', 0.6, 1.45, fz, 1.1, 0.6, 0.2, 24); cyl(g, 'water', 0.6, 1.56, fz, 1.0, 1.0, 0.03, 24);
  cyl(g, 'rail', 0.6, 1.95, fz, 0.12, 0.18, 0.8, 12); cyl(g, 'rail', 0.6, 2.4, fz, 0.5, 0.3, 0.12, 16); sph(g, 'rail', 0.6, 2.6, fz, 0.12);
  // hedges and trees
  for (const s of [-1, 1]) { box(g, 'greenDark', s * 4.6, -0.45, ez1 + 1.5, s * 9, 0.4, ez1 + 2.4); box(g, 'greenDark', s * 4.6, -0.45, ez1 + 7, s * 4.0, 0.35, fz + 4); }
  const tree = (x, z, h) => { cyl(g, 'woodFDark', x, -0.45 + h * 0.3, z, 0.18, 0.25, h * 0.6, 8); sph(g, 'green', x, -0.45 + h * 0.72, z, h * 0.28); sph(g, 'greenDark', x + h * 0.1, -0.45 + h * 0.9, z - h * 0.05, h * 0.2); };
  for (const [x, z, h] of [[-19, 8, 6], [-21, 0, 7], [-19, -9, 6.5], [-8, -12, 7], [6, -12, 6], [16, -12, 7.5], [24, -6, 6.5], [24, 4, 6], [21, 11, 7], [-13, 14, 5], [13, 15, 5.5]]) tree(x, z, h);
  // lamp posts along the forecourt and the drive (lit at night)
  const post = (x, z, light) => {
    cyl(g, 'iron', x, 0.95, z, 0.05, 0.08, 2.8, 8); box(g, 'iron', x - 0.15, -0.45, z - 0.15, x + 0.15, -0.2, z + 0.15);
    cyl(g, 'iron', x, 2.42, z, 0.17, 0.12, 0.06, 8); sph(g, 'lamp', x, 2.62, z, 0.16, 1.3); cyl(g, 'iron', x, 2.84, z, 0.04, 0.2, 0.1, 8);
    if (light) addSpot('site', 0xffcf8a, 7, 13, 1.5, x, 2.5, z);
  };
  for (const s of [-1, 1]) { post(s * 9.4, ez1 + 1.9, true); post(s * 4.4, ez1 + 6.6, false); post(s * 4.4, fz + 4.5, s > 0); }
  addSpot('site', 0xffd9a0, 6, 8, 1.6, (ex0 + ex1) / 2, 2.9, ez1 + 0.6);   // porch light
  addSpot('site', 0x9fd0ff, 4, 7, 1.6, 0.6, 1.2, fz);   // fountain
  // plinth under the 1F and terrace steps down to the garden
  for (const [x0, z0, x1, z1] of rects((i, j) => cell(1, i, j) !== 0)) box(g, 'cornice', x0 - 0.06, -0.45, z0 - 0.06, x1 + 0.06, -0.02, z1 + 0.06);
  const [tx0, tz0] = FLOORS[0].P(1140, 468), [tx1] = FLOORS[0].P(1500, 468);
  for (let k = 0; k < 2; k++) box(g, 'f_stone', tx0 + 2, -0.45, tz0 - 0.7 + k * 0.35, tx1 - 1, -0.3 + 0.15 * k, tz0, 2.4);
}

/* ============================== labels ============================== */
const labelBox = document.getElementById('labels'), labels = [];
for (const r of ROOMS) {
  if (!r.name) continue;
  const F = FLOORS[r.f - 1], [a, b, c, d] = r.rects[0], [x0, z0] = F.P(a, b), [x1, z1] = F.P(c, d);
  const el = document.createElement('div'); el.className = 'lbl';
  el.innerHTML = r.name.replace('\n', '<br>') + (r.size ? `<small>${r.size}</small>` : '');
  labelBox.appendChild(el);
  labels.push({ el, f: r.f, p: new THREE.Vector3((x0 + x1) / 2, F.base + 0.3, (z0 + z1) / 2) });
}
{ const el = document.createElement('div'); el.className = 'lbl'; el.innerHTML = '吹き抜け'; labelBox.appendChild(el); labels.push({ el, f: 2, p: new THREE.Vector3(0, 3.9, 0.9) }); }

/* ============================== build everything ============================== */
for (const F of FLOORS) buildWalls(F);
buildFloors(); buildStairs(); buildFurniture(); buildSite();
flush();

/* ============================== view modes ============================== */
const ui = { mode: 'all', labels: true };
function setMode(mode) {
  ui.mode = mode;
  const vis = { all: ['site', 'f1', 'f2', 'roof1', 'roof2'], f1: ['site', 'f1'], f2: ['site', 'f1', 'f2', 'roof1'], walk: ['site', 'f1', 'f2', 'roof1', 'roof2'] }[mode];
  for (const k in groups) groups[k].visible = vis.includes(k);
  document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('on', b.dataset.m === mode));
  document.body.classList.toggle('walking', mode === 'walk');
  if (mode === 'walk') startWalk(); else { controls.enabled = true; if (walk.active) stopWalk(); frame(mode); }
  if (ui.night != null) updateNightLights();
  renderer.shadowMap.needsUpdate = true; dirty = true;
}
function frame(mode) {
  const t = { all: [2, 2, 0.5], f1: [2, 0, 0.5], f2: [2, 3.8, 0] }[mode], pos = { all: [-16, 22, 36], f1: [2, 30, 22], f2: [2, 33, 20] }[mode];
  controls.target.set(...t); camera.position.set(...pos); controls.update();
}
document.getElementById('modes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setMode(b.dataset.m); });
/* ============================== night / day ============================== */
const stars = (() => {
  const n = 900, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, e = Math.asin(Math.random() * 0.95 + 0.05), r = 180; pos[i * 3] = Math.cos(a) * Math.cos(e) * r; pos[i * 3 + 1] = Math.sin(e) * r; pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false })); scene.add(p); return p;
})();
const moon = new THREE.Mesh(new THREE.SphereGeometry(4, 20, 14), new THREE.MeshBasicMaterial({ color: 0xf3f0dc, fog: false }));
moon.position.set(-70, 90, -110); scene.add(moon);
const NIGHT_DIM = 0.45;
function setNight(on) {
  ui.night = on;
  const sky = on ? 0x0a1022 : 0xbcd3e6;
  scene.background.setHex(sky); scene.fog.color.setHex(sky); scene.fog.near = on ? 50 : 70; scene.fog.far = on ? 130 : 160;
  hemi.color.setHex(on ? 0x5a6a9a : 0xeef4ff); hemi.groundColor.setHex(on ? 0x15120e : 0x6a6050); hemi.intensity = on ? 0.25 : 1.6;
  sun.color.setHex(on ? 0x9fb4e8 : 0xfff2dc); sun.intensity = on ? 0.45 : 2.4; sun.position.set(on ? -30 : -22, on ? 38 : 34, on ? -20 : 26);
  M.glass.emissive.setHex(on ? 0xffb35c : 0x000000); M.glass.emissiveIntensity = on ? 0.22 : 0; M.glass.opacity = on ? 0.55 : 0.38;
  M.lamp.emissiveIntensity = on ? 1.3 : 1.2; M.water.emissive.setHex(on ? 0x0c2a40 : 0x000000);
  stars.visible = moon.visible = on;
  // night lighting is kept dim: every point light (rooms, chandeliers, lamp posts) runs at NIGHT_DIM of its strength
  // the house's own warm glow at night stands in for the room lamps that are not in the light pool right now
  for (const k in M) if (k.startsWith('f_') && !['f_grass', 'f_stone', 'f_slate'].includes(k)) { M[k].emissive.setHex(on ? 0xffc37a : 0x000000); M[k].emissiveIntensity = on ? 0.07 : 0; }
  sun.castShadow = !on;   // the moon casts no shadows (saves the shadow pass and the shadow lookups)
  renderer.shadowMap.needsUpdate = true;
  updateNightLights();
  const b = document.getElementById('nightToggle'); b.textContent = on ? '夜' : '昼'; b.classList.toggle('on', on);
}
let activeSpots = [];
function updateNightLights() {
  const fl = { all: [1, 2], f1: [1], f2: [1, 2], walk: [1, 2] }[ui.mode] || [1, 2];
  activeSpots = spots.filter(s => s.tag === 'day' || (ui.night && (s.tag === 'site' || fl.includes(s.tag))));
  lastFocus.set(1e9, 0, 0); assignLights(); dirty = true;
}
// every point light (rooms, chandeliers, lamp posts) runs at NIGHT_DIM of its strength at night
const focus = new THREE.Vector3(), lastFocus = new THREE.Vector3(1e9, 0, 0);
function assignLights() {
  if (walk.active) focus.copy(camera.position); else focus.lerpVectors(controls.target, camera.position, 0.2);
  if (focus.distanceToSquared(lastFocus) < 0.25) return;
  lastFocus.copy(focus);
  const near = activeSpots.map(s => [s.p.distanceToSquared(focus), s]).sort((a, b) => a[0] - b[0]);
  pool.forEach((l, k) => {
    const s = near[k] && near[k][1];
    if (!s) { l.intensity = 0; return; }
    l.color.setHex(s.color); l.intensity = s.intensity * (ui.night ? NIGHT_DIM : 1); l.distance = s.distance; l.decay = s.decay; l.position.copy(s.p);
  });
}
document.getElementById('nightToggle').addEventListener('click', () => setNight(!ui.night));
document.getElementById('lblToggle').addEventListener('click', e => { ui.labels = !ui.labels; e.target.classList.toggle('on', ui.labels); dirty = true; });

/* ============================== walk-through ============================== */
const walk = { active: false, x: 0, y: -0.45, z: 18, yaw: 0, pitch: -0.05, keys: {}, joy: null, look: null };
const EYE = 1.6, R = 0.22;
function surfaces(x, z) {
  const out = [], i = ix(x), j = iz(z), v1 = cell(1, i, j), v2 = cell(2, i, j);
  if (v1 > 0) out.push(0); else {
    // the entrance steps
    const [ex0, ez1] = FLOORS[0].P(742, 905), [ex1] = FLOORS[0].P(922, 905);
    if (z > ez1 && z < ez1 + 1.05 && x > ex0 - 1.2 && x < ex1 + 1.2) out.push(-0.45 + 0.45 * (1 - Math.min(1, (z - ez1) / 1.05)));
    else out.push(-0.45);
  }
  const t = onStair(x, z); if (t != null && v1 > 0) out.push(stairH(t));
  if (v2 > 0) out.push(FLOORS[1].base);
  return out;
}
function blocked(x0, z0, x1, z1, y) {
  const f = y > 1.9 ? 2 : 1, i0 = ix(x0), j0 = iz(z0), i1 = ix(x1), j1 = iz(z1);
  const { vx, hz } = edges[f];
  const stopKind = k => k === 1 || k === 2 || k === 5 || (k === 6 && onStair(x1, z1) == null && onStair(x0, z0) == null);
  if (i1 !== i0) { const L = Math.max(i0, i1); if (stopKind(vx[j0 * (W + 1) + L])) return true; }
  if (j1 !== j0) { const L = Math.max(j0, j1); if (stopKind(hz[L * W + i0])) return true; }
  if (f === 2 && cell(2, i1, j1) === 0 && onStair(x1, z1) == null) return true;   // no walking off the 2F
  return false;
}
function tryMove(dx, dz) {
  for (const [mx, mz] of [[dx, 0], [0, dz]]) {
    if (!mx && !mz) continue;
    const nx = walk.x + mx, nz = walk.z + mz, sx = Math.sign(mx) * R, sz = Math.sign(mz) * R;
    if (blocked(walk.x + sx, walk.z + sz, nx + sx, nz + sz, walk.y)) continue;
    const cand = surfaces(nx, nz).filter(h => h <= walk.y + 0.45 && h >= walk.y - 0.47);   // one step up or down at most (no falling into the atrium)
    if (!cand.length) continue;
    walk.x = nx; walk.z = nz; walk.y = Math.max(...cand);
  }
}
function startWalk() {
  walk.active = true; controls.enabled = false;
  walk.x = 0.4; walk.z = FLOORS[0].P(0, 905)[1] + 7; walk.y = -0.45; walk.yaw = 0; walk.pitch = 0;
  camera.fov = 70; camera.updateProjectionMatrix();
}
function stopWalk() { walk.active = false; camera.fov = 45; camera.updateProjectionMatrix(); }
function stepWalk(dt) {
  let f = 0, s = 0;
  if (walk.keys.KeyW || walk.keys.ArrowUp) f += 1; if (walk.keys.KeyS || walk.keys.ArrowDown) f -= 1;
  if (walk.keys.KeyA) s -= 1; if (walk.keys.KeyD) s += 1;
  if (walk.keys.ArrowLeft) walk.yaw += dt * 1.8; if (walk.keys.ArrowRight) walk.yaw -= dt * 1.8;
  if (walk.joy) { f += -walk.joy.dy; s += walk.joy.dx; }
  const sp = 2.6 * dt, sn = Math.sin(walk.yaw), cs = Math.cos(walk.yaw);
  const dx = (-sn * f + cs * s) * sp, dz = (-cs * f - sn * s) * sp;
  const n = Math.ceil(Math.hypot(dx, dz) / 0.05) || 1;
  for (let k = 0; k < n; k++) tryMove(dx / n, dz / n);
  camera.position.set(walk.x, walk.y + EYE, walk.z);
  camera.rotation.set(walk.pitch, walk.yaw, 0, 'YXZ');
}
addEventListener('keydown', e => { walk.keys[e.code] = true; });
addEventListener('keyup', e => { walk.keys[e.code] = false; });
// joystick (left) and drag-to-look (anywhere else)
const joyEl = document.getElementById('joy'), knob = joyEl.querySelector('i');
const canvas = renderer.domElement;
joyEl.addEventListener('pointerdown', e => { joyEl.setPointerCapture(e.pointerId); walk.joy = { id: e.pointerId, dx: 0, dy: 0 }; moveJoy(e); });
joyEl.addEventListener('pointermove', e => { if (walk.joy && walk.joy.id === e.pointerId) moveJoy(e); });
const endJoy = e => { if (walk.joy && walk.joy.id === e.pointerId) { walk.joy = null; knob.style.transform = ''; } };
joyEl.addEventListener('pointerup', endJoy); joyEl.addEventListener('pointercancel', endJoy);
function moveJoy(e) {
  const r = joyEl.getBoundingClientRect(), R0 = r.width / 2;
  let dx = (e.clientX - r.left - R0) / R0, dy = (e.clientY - r.top - R0) / R0; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
  walk.joy.dx = dx; walk.joy.dy = dy; knob.style.transform = `translate(${dx * R0 * 0.6}px, ${dy * R0 * 0.6}px)`;
}
canvas.addEventListener('pointerdown', e => { if (walk.active) { walk.look = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); } });
canvas.addEventListener('pointermove', e => {
  if (!walk.look || walk.look.id !== e.pointerId) return;
  walk.yaw -= (e.clientX - walk.look.x) * 0.005; walk.pitch = THREE.MathUtils.clamp(walk.pitch - (e.clientY - walk.look.y) * 0.004, -1.2, 1.2);
  walk.look.x = e.clientX; walk.look.y = e.clientY;
});
canvas.addEventListener('pointerup', () => { walk.look = null; });

/* ============================== zombies ============================== */
// The rigged zombie (Idle / Walk clips) wanders the house and the garden. It turns away from walls, railings, the
// atrium edge and the stairs; in the walk-through it shuffles towards you once you are close on the same floor.
const zGroup = new THREE.Group(); scene.add(zGroup);
const zombies = []; ui.zombies = true;
const ZSPAWN = [[1, 'hall'], [1, 'dining'], [1, 'reception'], [1, 'lounge'], [1, 'maid'], [2, 'hall2'], [2, 'master'], [2, 'guestB'], ['site', -6, 4], ['site', 5.5, 9], ['site', -3, 13]];
function spawnPoint(sp) {
  if (sp[0] === 'site') { const ez1 = FLOORS[0].P(0, 905)[1]; return [sp[1], -0.45, ez1 + sp[2]]; }
  const F = FLOORS[sp[0] - 1], r = ROOMS.find(q => q.f === sp[0] && q.id === sp[1]), [a, b, c, d] = r.rects[0];
  const [x0, z0] = F.P(a, b), [x1, z1] = F.P(c, d);
  for (let k = 0; k < 400; k++) {   // room centre, or the nearest free floor around it (not the atrium hole, not the stairs)
    const x = (x0 + x1) / 2 + (rnd() - 0.5) * (x1 - x0) * Math.min(1, k / 60), z = (z0 + z1) / 2 + (rnd() - 0.5) * (z1 - z0) * Math.min(1, k / 60);
    if (cell(sp[0], ix(x), iz(z)) > 0 && onStair(x, z) == null && !(sp[0] === 2 && atriumAt(x, z))) return [x, F.base, z];
  }
  return null;
}
function zCanGo(zb, x, z) {
  const sx = Math.sin(zb.yaw) * 0.3, sz = Math.cos(zb.yaw) * 0.3;
  if (blocked(zb.x + sx, zb.z + sz, x + sx, z + sz, zb.y + 0.1)) return false;
  if (onStair(x, z) != null || onStair(x + sx, z + sz) != null) return false;
  return surfaces(x + sx, z + sz).some(h => Math.abs(h - zb.y) < 0.47) && surfaces(x, z).some(h => Math.abs(h - zb.y) < 0.47);
}
function setZState(zb, st) {
  if (zb.state === st) return;
  zb.state = st; const to = zb.act[st === 'idle' ? 'Idle' : 'Walk'], from = zb.act[st === 'idle' ? 'Walk' : 'Idle'];
  to.reset().play(); from.crossFadeTo(to, 0.4, false);
}
function stepZombie(zb, dt) {
  zb.t -= dt;
  const dxp = camera.position.x - zb.x, dzp = camera.position.z - zb.z, dp = Math.hypot(dxp, dzp);
  const chase = walk.active && Math.abs(walk.y - zb.y) < 1 && dp < 7;
  if (chase) {
    let d = Math.atan2(dxp, dzp) - zb.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    zb.yaw += THREE.MathUtils.clamp(d, -dt * 2, dt * 2);
    setZState(zb, dp < 1.1 ? 'idle' : 'walk');
  } else if (zb.t <= 0) {   // wander: walk a while, sometimes stop and sway
    if (zb.state === 'walk' && rnd() < 0.3) { setZState(zb, 'idle'); zb.t = 1.5 + rnd() * 2.5; }
    else { setZState(zb, 'walk'); zb.yaw += (rnd() - 0.5) * 1.6; zb.t = 2 + rnd() * 4; }
  }
  if (zb.state === 'walk') {
    const sp = zb.speed * dt, nx = zb.x + Math.sin(zb.yaw) * sp, nz = zb.z + Math.cos(zb.yaw) * sp;
    if (zCanGo(zb, nx, nz)) {
      zb.x = nx; zb.z = nz;
      const hs = surfaces(nx, nz).filter(h => Math.abs(h - zb.y) < 0.47); zb.y += (Math.max(...hs) - zb.y) * Math.min(1, dt * 8);
    } else if (!chase) zb.yaw += (rnd() < 0.5 ? -1 : 1) * (Math.PI / 2 + rnd() * Math.PI / 2);
  }
  zb.obj.position.set(zb.x, zb.y, zb.z); zb.obj.rotation.y = zb.yaw;
  zb.obj.visible = zb.y > 1.9 ? groups.f2.visible : true;
  zb.mixer.update(dt);
}
fetch('assets/zombie.glb').then(r => r.arrayBuffer()).then(async buf => {
  const loader = new GLTFLoader();
  for (const sp of ZSPAWN) {
    const p = spawnPoint(sp); if (!p) continue;
    const g = await loader.parseAsync(buf.slice(0), '');
    const obj = g.scene; obj.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; } });
    const mixer = new THREE.AnimationMixer(obj), act = {};
    for (const c of g.animations) act[c.name] = mixer.clipAction(c);
    const zb = { obj, mixer, act, x: p[0], y: p[1], z: p[2], yaw: rnd() * Math.PI * 2, speed: 0.45 + rnd() * 0.25, t: rnd() * 3, state: null };
    act.Walk.timeScale = zb.speed / 0.55; act.Idle.time = rnd() * 2; act.Walk.time = rnd() * 2;
    setZState(zb, 'walk'); zGroup.add(obj); zombies.push(zb); stepZombie(zb, 0);
  }
  dirty = true;
}).catch(e => console.warn('zombie load failed', e));
const toastEl = document.getElementById('toast'); let toastT = 0;
function toast(msg) { toastEl.textContent = msg; toastEl.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('show'), 1800); }
document.getElementById('zToggle').addEventListener('click', e => {
  ui.zombies = !ui.zombies; zGroup.visible = ui.zombies; e.currentTarget.classList.toggle('on', ui.zombies); dirty = true;
  toast(ui.zombies ? `ゾンビ ON（${zombies.length}体）` : 'ゾンビ OFF');
});

/* ============================== loop ============================== */
const view = document.getElementById('view');
let dirty = true;   // render on demand: only when the view (or the scene) actually changed
function resize() { const w = view.clientWidth, h = view.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); dirty = true; }
addEventListener('resize', resize); resize();
setMode('all');
setNight(true);
const v = new THREE.Vector3(), clock = new THREE.Clock(), lastPos = new THREE.Vector3(), lastQ = new THREE.Quaternion();
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.05, clock.getDelta());
  if (walk.active) stepWalk(dt); else controls.update();
  if (ui.zombies && zombies.length) { for (const zb of zombies) stepZombie(zb, dt); dirty = true; }
  if (!camera.position.equals(lastPos) || !camera.quaternion.equals(lastQ)) { dirty = true; lastPos.copy(camera.position); lastQ.copy(camera.quaternion); }
  if (!dirty) return;
  dirty = false;
  assignLights();
  renderer.render(scene, camera);
  const showF = { all: [], f1: [1], f2: [2], walk: [] }[ui.mode], w = view.clientWidth, h = view.clientHeight;
  for (const l of labels) {
    const on = ui.labels && showF.includes(l.f);
    if (!on) { l.el.style.display = 'none'; continue; }
    v.copy(l.p).project(camera);
    if (v.z > 1) { l.el.style.display = 'none'; continue; }
    l.el.style.display = ''; l.el.style.transform = `translate(-50%,-50%) translate(${(v.x + 1) / 2 * w}px,${(1 - v.y) / 2 * h}px)`;
  }
});
window.mansion = { zombies, renderer, scene, setMode, setNight, walk, camera, controls, groups, edges, grids, surfaces, onStair, stairPos, tryMove };
