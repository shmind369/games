// CAR DENT: 車のモデルをタップすると、その場所のボディが凹む(頂点を変形させる)デモ
// ・モデルは gltfpack で圧縮(EXT_meshopt_compression + KHR_mesh_quantization)されているので MeshoptDecoder で読み込む
// ・タップした点のまわり(半径r)の頂点を、叩いた方向(視線とその面の法線の間)へ、中心ほど深く押し込む
// ・頂点ごとに凹みの深さの上限を設けて、何度叩いても裏側へ突き抜けないようにする
// ・凹んだところは頂点カラーで少し暗くして、へこみの陰影を強調する
import * as THREE from "three";
import { GLTFLoader } from "./vendor/loaders/GLTFLoader.js";
import { OrbitControls } from "./vendor/controls/OrbitControls.js";
import { MeshoptDecoder } from "./vendor/libs/meshopt_decoder.module.js";
import { createFighter } from "./fighter.js";

const canvas = document.getElementById("game");
// 高解像度の画面(スマホ)ではアンチエイリアスを切り、解像度は負荷に応じて自動で上下させる(frame()内)
const renderer = new THREE.WebGLRenderer({ canvas, antialias: window.devicePixelRatio < 2, powerPreference: "high-performance" });
const MAX_PIXEL_RATIO = Math.min(window.devicePixelRatio, 1.75);
let pixelRatio = MAX_PIXEL_RATIO;
renderer.setPixelRatio(pixelRatio);
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1020);
const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 50);
camera.position.set(1.1, 0.6, 1.3);
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 0.12, 0);
controls.enableDamping = true;
controls.minDistance = 0.4;
controls.maxDistance = 4;
controls.maxPolarAngle = Math.PI * 0.49;

scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x30281c, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(2, 3, 1.5);
scene.add(sun);
const rim = new THREE.DirectionalLight(0x88aaff, 0.8);
rim.position.set(-2, 1, -2);
scene.add(rim);
const floor = new THREE.Mesh(new THREE.CircleGeometry(2.5, 48), new THREE.MeshStandardMaterial({ color: 0x1a2236, roughness: 0.95 }));
floor.rotation.x = -Math.PI / 2;
scene.add(floor);
const grid = new THREE.GridHelper(5, 20, 0x2c3e66, 0x1c2a48);
grid.position.y = 0.001;
scene.add(grid);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

// ---------- モデルの読み込み ----------
const carMeshes = []; // 変形させるメッシュ
const wheels = []; // 外れるタイヤ
let carRoot = null;
let carSize = 1; // 車の全長(凹みの大きさの基準)
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
loader.load("./assets/blue_sedan.glb", (gltf) => {
  const car = gltf.scene;
  carRoot = car;
  // 床の上・原点中心に置く
  const box = new THREE.Box3().setFromObject(car);
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  car.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
  carSize = Math.max(size.x, size.z);
  scene.add(car);
  car.updateMatrixWorld(true);
  const meshes = []; car.traverse((o) => { if (o.isMesh) meshes.push(o); }); // 先に集める(タイヤの切り出しで子が増えるため)
  meshes.forEach(prepareMesh);
  carBaseY = car.position.y;
  for (const w of wheels) { const c = w.getWorldPosition(new THREE.Vector3()); w.userData.sx = Math.sign(c.x); w.userData.sz = Math.sign(c.z); }
  controls.target.set(0, size.y * 0.45, 0);
  // 画面の縦横比に合わせて、車全体が収まる距離にカメラを置く
  const fit = carSize * (camera.aspect < 1 ? 1.25 / camera.aspect : 1.35);
  camera.position.copy(controls.target).add(new THREE.Vector3(0.62, 0.34, 0.72).normalize().multiplyScalar(Math.min(fit, carSize * 3.2)));
  document.getElementById("loading").remove();
  initFighter().catch((e) => console.error("fighter", e));
}, undefined, (err) => {
  document.getElementById("loading").textContent = "読み込みに失敗しました: " + err.message;
});

// 長さ maxLen を超える辺を中点で分割する(辺ごとに判定するので隣の三角形とすき間ができない)
function subdivide(g, maxLen, maxVerts = 300000) {
  if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
  const names = Object.keys(g.attributes);
  const data = {}, size = {};
  for (const n of names) { data[n] = Array.from(g.attributes[n].array); size[n] = g.attributes[n].itemSize; }
  let idx = Array.from(g.index.array);
  const P = data.position, max2 = maxLen * maxLen;
  const len2 = (a, b) => { const dx = P[a * 3] - P[b * 3], dy = P[a * 3 + 1] - P[b * 3 + 1], dz = P[a * 3 + 2] - P[b * 3 + 2]; return dx * dx + dy * dy + dz * dz; };
  for (let pass = 0; pass < 8; pass++) {
    const mid = new Map();
    const midOf = (a, b) => {
      const k = a < b ? a * 4194304 + b : b * 4194304 + a;
      if (mid.has(k)) return mid.get(k);
      if (len2(a, b) <= max2) { mid.set(k, -1); return -1; }
      const m = P.length / 3;
      for (const n of names) { const arr = data[n], s = size[n]; for (let c = 0; c < s; c++) arr.push((arr[a * s + c] + arr[b * s + c]) / 2); }
      if (data.normal) { const N = data.normal, l = Math.hypot(N[m * 3], N[m * 3 + 1], N[m * 3 + 2]) || 1; N[m * 3] /= l; N[m * 3 + 1] /= l; N[m * 3 + 2] /= l; }
      mid.set(k, m); return m;
    };
    const out = [];
    for (let t = 0; t < idx.length; t += 3) {
      let v = [idx[t], idx[t + 1], idx[t + 2]];
      let m = [midOf(v[0], v[1]), midOf(v[1], v[2]), midOf(v[2], v[0])]; // m[i] は辺 v[i]→v[i+1]
      const cnt = m.filter((x) => x >= 0).length;
      if (cnt === 0) { out.push(...v); continue; }
      if (cnt === 3) { out.push(v[0], m[0], m[2], m[0], v[1], m[1], m[2], m[1], v[2], m[0], m[1], m[2]); continue; }
      // 回転して、分割する辺を先頭(1本なら m[0]、2本なら m[0], m[1])にそろえる
      while (cnt === 1 ? m[0] < 0 : m[2] >= 0) { v = [v[1], v[2], v[0]]; m = [m[1], m[2], m[0]]; }
      if (cnt === 1) out.push(v[0], m[0], v[2], m[0], v[1], v[2]);
      else out.push(m[0], v[1], m[1], v[0], m[0], m[1], v[0], m[1], v[2]);
    }
    idx = out;
    if (mid.size === 0 || [...mid.values()].every((x) => x < 0) || P.length / 3 > maxVerts) break;
  }
  const ng = new THREE.BufferGeometry();
  for (const n of names) ng.setAttribute(n, new THREE.BufferAttribute(new Float32Array(data[n]), size[n]));
  ng.setIndex(P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  return ng;
}

// ---------- ナンバープレートの描き替え・凹ませる場所の判定 ----------
const PLATE_TEXT = "123-456"; // 好きな数字に変えられる
// テクスチャ(2048x2048)上のナンバープレートの位置と文字の向き(rot: 90=時計回り / -90=反時計回り)
const PLATES = [
  { x: 832, y: 12, w: 41, h: 90, rot: 90 },
  { x: 1990, y: 642, w: 46, h: 98, rot: -90 },
];

function paintPlates(ctx) {
  for (const pl of PLATES) {
    ctx.save();
    ctx.beginPath(); ctx.rect(pl.x, pl.y, pl.w, pl.h); ctx.clip();
    ctx.fillStyle = "#103a9c"; ctx.fillRect(pl.x, pl.y, pl.w, pl.h);
    ctx.strokeStyle = "#e9edf5"; ctx.lineWidth = 2; ctx.strokeRect(pl.x + 1.5, pl.y + 1.5, pl.w - 3, pl.h - 3);
    ctx.translate(pl.x + pl.w / 2, pl.y + pl.h / 2);
    ctx.rotate((pl.rot * Math.PI) / 180);
    const len = Math.max(pl.w, pl.h) - (pl.rot > 0 ? 20 : 10), thick = Math.min(pl.w, pl.h) - 12;
    ctx.fillStyle = "#ffcc33"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = `bold ${Math.floor(thick)}px "Arial Narrow", Arial, sans-serif`;
    const tw = ctx.measureText(PLATE_TEXT).width;
    if (tw > len) ctx.font = `bold ${Math.floor(thick * len / tw)}px "Arial Narrow", Arial, sans-serif`;
    ctx.fillText(PLATE_TEXT, pl.rot > 0 ? -3 : 0, 1);
    ctx.restore();
  }
}

// テクスチャの色から、頂点ごとの「凹みやすさ」を決める(青い塗装=1、ガラス・タイヤ・ホイール・黒い部分=0)
function makeDentWeights(mesh, g, group, groupCount) {
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const img = mat.map && mat.map.image;
  const n = g.attributes.position.count, w = new Float32Array(n).fill(1);
  const gw = new Float32Array(n); // ガラスっぽさ(0〜1)
  if (!img || !g.attributes.uv) return { w, gw, cv: null };
  const W = img.width, H = img.height;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  if (W === 2048 && H === 2048) paintPlates(ctx); // ナンバープレートを描き替え
  const tex = new THREE.CanvasTexture(cv);
  tex.flipY = mat.map.flipY; tex.colorSpace = mat.map.colorSpace; tex.wrapS = mat.map.wrapS; tex.wrapT = mat.map.wrapT;
  tex.anisotropy = mat.map.anisotropy; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; // ヒビを描くたびのミップマップ生成(重い)を避ける
  tex.needsUpdate = true;
  mat.map = tex; mat.needsUpdate = true;
  const px = ctx.getImageData(0, 0, W, H).data;
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const at = (x, y) => {
    x = Math.min(W - 1, Math.max(0, Math.round(x))); y = Math.min(H - 1, Math.max(0, Math.round(y)));
    const o = (y * W + x) * 4, r = px[o] / 255, gg = px[o + 1] / 255, b = px[o + 2] / 255;
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
    const sat = mx > 0 ? (mx - mn) / mx : 0;
    return sm(0.5, 0.68, sat) * sm(0.1, 0.2, mx); // 彩度が高く暗すぎない=塗装
  };
  // ガラス: 彩度が低め〜中くらいで、真っ黒ではなく、茶色くない(窓の灰青・暗い灰色)
  const glassAt = (x, y) => {
    x = Math.min(W - 1, Math.max(0, Math.round(x))); y = Math.min(H - 1, Math.max(0, Math.round(y)));
    const o = (y * W + x) * 4, r = px[o] / 255, gg = px[o + 1] / 255, b = px[o + 2] / 255;
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), sat = mx > 0 ? (mx - mn) / mx : 0;
    const chrome = sm(0.7, 0.8, mx) * (1 - sm(0.1, 0.18, sat)); // メッキ・ホイールの白っぽい灰色は除く
    return (1 - sm(0.5, 0.58, sat)) * sm(0.025, 0.05, mx) * (1 - chrome) * Math.max(sm(-0.06, 0.0, b - r * 0.9), 1 - sm(0.3, 0.4, mx));
  };
  const uv = g.attributes.uv, flip = mat.map.flipY ? 1 : 0, o = 3;
  for (let i = 0; i < n; i++) {
    const x = uv.getX(i) * W, y = (flip ? 1 - uv.getY(i) : uv.getY(i)) * H;
    w[i] = (at(x, y) + at(x + o, y) + at(x - o, y) + at(x, y + o) + at(x, y - o)) / 5;
    gw[i] = (glassAt(x, y) + glassAt(x + o, y) + glassAt(x - o, y) + glassAt(x, y + o) + glassAt(x, y - o)) / 5;
  }
  // 継ぎ目で分かれた頂点は同じ値(最小)にそろえ、すき間ができないようにする
  const mn = new Float32Array(groupCount).fill(1);
  for (let i = 0; i < n; i++) mn[group[i]] = Math.min(mn[group[i]], w[i]);
  for (let i = 0; i < n; i++) w[i] = mn[group[i]] < 0.15 ? 0 : mn[group[i]];
  return { w, gw, cv, ctx };
}

// ---------- タイヤ(別パーツに切り出して、何発か叩くと外れる) ----------
const WHEEL_HP = 3;
// メッシュの中で他と繋がっていない「小さな円盤状の塊」(=タイヤ+ホイール)を探して、別のメッシュにする
function splitWheels(mesh) {
  const g = mesh.geometry, d = mesh.userData.dent, idx = g.index.array, P = g.attributes.position;
  const par = new Int32Array(d.groupCount).map((_, i) => i);
  const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < idx.length; t += 3) {
    const a = find(d.group[idx[t]]); par[find(d.group[idx[t + 1]])] = a; par[find(d.group[idx[t + 2]])] = a;
  }
  const comps = new Map(); // 塊ごとに三角形を集める
  for (let t = 0; t < idx.length; t += 3) {
    const r = find(d.group[idx[t]]);
    if (!comps.has(r)) comps.set(r, []);
    comps.get(r).push(t);
  }
  const names = Object.keys(g.attributes), take = new Uint8Array(idx.length / 3);
  for (const tris of comps.values()) {
    if (tris.length < 300 || tris.length > 20000) continue;
    const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (const t of tris) for (let k = 0; k < 3; k++) { const v = idx[t + k]; for (let c = 0; c < 3; c++) { const x = P.array[v * 3 + c]; if (x < mn[c]) mn[c] = x; if (x > mx[c]) mx[c] = x; } }
    const ex = mx[0] - mn[0], ey = mx[1] - mn[1], ez = mx[2] - mn[2];
    const dia = Math.max(ex, ey);
    // 直径が車の長さの 8〜20%、厚みが直径の 60% 未満、地面に近い
    if (dia < carSize * 0.08 || dia > carSize * 0.2 || Math.min(ex, ey) < dia * 0.8 || ez > dia * 0.6 || mn[1] > carSize * 0.02) continue;
    const center = new THREE.Vector3((mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2);
    const remap = new Map(), list = [], newIdx = [];
    for (const t of tris) for (let k = 0; k < 3; k++) {
      const v = idx[t + k];
      if (!remap.has(v)) { remap.set(v, list.length); list.push(v); }
      newIdx.push(remap.get(v));
    }
    const wg = new THREE.BufferGeometry();
    for (const n of names) {
      const src = g.attributes[n], sz = src.itemSize, arr = new Float32Array(list.length * sz);
      list.forEach((v, i) => { for (let c = 0; c < sz; c++) arr[i * sz + c] = src.array[v * sz + c]; });
      if (n === "position") for (let i = 0; i < list.length; i++) { arr[i * 3] -= center.x; arr[i * 3 + 1] -= center.y; arr[i * 3 + 2] -= center.z; }
      wg.setAttribute(n, new THREE.BufferAttribute(arr, sz));
    }
    wg.setIndex(new THREE.Uint16BufferAttribute(newIdx, 1));
    wg.computeBoundingSphere();
    const w = new THREE.Mesh(wg, mesh.material);
    w.position.copy(center);
    mesh.add(w);
    const sc = new THREE.Vector3().setFromMatrixScale(mesh.matrixWorld);
    w.userData.wheel = { hp: WHEEL_HP, state: "on", center, radius: dia / 2 * sc.y, half: ez / 2 * sc.z, wob: 0 };
    wheels.push(w);
    for (const t of tris) take[t / 3] = 1;
  }
  if (wheels.length) { // 車体側からタイヤの三角形を取り除く
    const keep = [];
    for (let t = 0; t < idx.length; t += 3) if (!take[t / 3]) keep.push(idx[t], idx[t + 1], idx[t + 2]);
    g.setIndex(new THREE.Uint32BufferAttribute(keep, 1));
  }
}

// ---------- ガラス(ヒビ → 割れる) ----------
function setupGlass(mesh, dw) {
  const g = mesh.geometry, P = g.attributes.position, idx = g.index.array, n = idx.length / 3;
  const tri = new Int32Array(n).fill(-1); // 三角形ごとのガラス窓番号(ガラスでなければ -1)
  const isGlass = new Uint8Array(n);
  const tn1 = new THREE.Vector3(), tn2 = new THREE.Vector3();
  for (let t = 0; t < n; t++) {
    const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
    if ((dw.gw[a] + dw.gw[b] + dw.gw[c]) / 3 <= 0.75) continue;
    // 側面のほぼ垂直な窓は腰の高さより上だけ、斜めのフロント・リアガラスはもっと低い所まで
    const ya = P.getY(a), yb = P.getY(b), yc = P.getY(c);
    tn1.set(P.getX(b) - P.getX(a), yb - ya, P.getZ(b) - P.getZ(a)); tn2.set(P.getX(c) - P.getX(a), yc - ya, P.getZ(c) - P.getZ(a));
    const ny = Math.abs(tn1.cross(tn2).normalize().y);
    const zc = Math.abs(P.getZ(a) + P.getZ(b) + P.getZ(c)) / 3;
    if (Math.min(ya, yb, yc) > (ny > 0.3 && zc < carSize * 0.12 ? carSize * 0.03 : carSize * 0.045)) isGlass[t] = 1;
  }
  // 辺でつながり、面の向きが急に変わらないガラスの三角形を1枚の窓にまとめる(位置が同じ頂点は同一視)
  // ベルトライン沿いの細いはみ出しを消す(縮めてから元の範囲まで戻す=オープニング)
  const dd = mesh.userData.dent, nb = new Int32Array(n * 3).fill(-1), em = new Map();
  for (let t = 0; t < n; t++) if (isGlass[t]) for (let k = 0; k < 3; k++) {
    const a = dd.group[idx[t * 3 + k]], b = dd.group[idx[t * 3 + (k + 1) % 3]], key = a < b ? a * 4194304 + b : b * 4194304 + a, o = em.get(key);
    if (o === undefined) em.set(key, t); else { nb[t * 3 + k] = o; for (let j = 0; j < 3; j++) if (nb[o * 3 + j] < 0) { nb[o * 3 + j] = t; break; } }
  }
  const alive = Uint8Array.from(isGlass);
  for (let it = 0; it < 3; it++) {
    const kill = [];
    for (let t = 0; t < n; t++) if (alive[t]) for (let k = 0; k < 3; k++) { const o = nb[t * 3 + k]; if (o < 0 || !alive[o]) { kill.push(t); break; } }
    for (const t of kill) alive[t] = 0;
  }
  for (let it = 0; it < 3; it++) {
    const add = [];
    for (let t = 0; t < n; t++) if (!alive[t] && isGlass[t]) for (let k = 0; k < 3; k++) { const o = nb[t * 3 + k]; if (o >= 0 && alive[o]) { add.push(t); break; } }
    for (const t of add) alive[t] = 1;
  }
  isGlass.set(alive);
  // 窓の位置(フロント/リア/左右の前席・後席ドア)。同じ位置の三角形だけをつなぐので、別の窓が一緒に割れない
  const slot = new Int8Array(n);
  for (let t = 0; t < n; t++) {
    if (!isGlass[t]) continue;
    let cx = 0, cz = 0;
    for (let k = 0; k < 3; k++) { cx += P.getX(idx[t * 3 + k]); cz += P.getZ(idx[t * 3 + k]); }
    cx /= 3; cz /= 3;
    tn1.set(P.getX(idx[t * 3 + 1]) - P.getX(idx[t * 3]), P.getY(idx[t * 3 + 1]) - P.getY(idx[t * 3]), P.getZ(idx[t * 3 + 1]) - P.getZ(idx[t * 3]));
    tn2.set(P.getX(idx[t * 3 + 2]) - P.getX(idx[t * 3]), P.getY(idx[t * 3 + 2]) - P.getY(idx[t * 3]), P.getZ(idx[t * 3 + 2]) - P.getZ(idx[t * 3]));
    const fz = Math.abs(tn1.cross(tn2).normalize().z); // 横を向いた面=ドアの窓、前後を向いた面=フロント/リアガラス
    slot[t] = fz > 0.6 ? (cz > 0 ? 1 : 3) + (cx > -carSize * 0.09 ? 0 : 1) : (cx > -carSize * 0.06 ? 5 : 6);
  }
  // 窓ごとに1つのグループにする(モデルの窓は車内の面とつながり方がバラバラで、つながりでは分けられないため位置で分ける)
  const count = new Int32Array(8);
  for (let t = 0; t < n; t++) if (isGlass[t]) { tri[t] = slot[t]; count[slot[t]]++; }
  // 小さすぎる塊は窓として扱わない
  for (let t = 0; t < n; t++) if (tri[t] >= 0 && count[tri[t]] < 120) tri[t] = -1;
  glass.tri = tri; glass.tri0 = tri.slice(); glass.idx0 = idx.slice();
  glass.hp = new Map(); glass.paths = new Map(); glass.mesh = mesh; glass.broken = 0;
  if (dw.cv) { // ヒビを描くテクスチャ(元の絵を控えておく)
    glass.cv = dw.cv; glass.ctx = dw.ctx; glass.tex = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material).map;
    glass.base = document.createElement("canvas"); glass.base.width = dw.cv.width; glass.base.height = dw.cv.height;
    glass.base.getContext("2d", { willReadFrequently: true }).drawImage(dw.cv, 0, 0);
  }
  buildGlassMask(mesh);
  if (location.search.includes("glass")) { const c = g.attributes.color; for (let t = 0; t < n; t++) if (tri[t] >= 0) for (let k = 0; k < 3; k++) c.setXYZ(idx[t * 3 + k], 1, 0.2, 0.2); }
}
const glass = { mask: null, scratch: null, sctx: null, tri: null, tri0: null, idx0: null, hp: new Map(), paths: new Map(), mesh: null, cv: null, ctx: null, base: null, tex: null, broken: 0 };
const FRAME_DARK = 34; // 元の絵がこれより暗い所(ドアフレームの黒ゴム)にはヒビを入れない
const GLASS_HP = 4; // この回数叩くと割れる
const shards = [];

// ヒビを描ける場所のマスク(テクスチャと同じ大きさ): ガラスの三角形のUVの内側で、元の絵が暗くない(=ドアフレームの黒ゴムではない)所
// 最初に1回だけ作り、ヒビを描くときはこのマスクで切り抜くだけにする(毎回クリップ・読み出しをすると重い)
function buildGlassMask(mesh) {
  if (!glass.cv) return;
  const g = mesh.geometry, idx = g.index.array, uv = g.attributes.uv, W = glass.cv.width, H = glass.cv.height, flip = glass.tex.flipY;
  const mc = document.createElement("canvas"); mc.width = W; mc.height = H;
  const mx = mc.getContext("2d", { willReadFrequently: true });
  mx.fillStyle = "#fff"; mx.strokeStyle = "#fff"; mx.lineWidth = 1.5;
  let path = new Path2D(), count = 0;
  const flush = () => { mx.fill(path); mx.stroke(path); path = new Path2D(); count = 0; };
  for (let t = 0; t < glass.tri.length; t++) {
    if (glass.tri[t] < 0) continue;
    for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k], x = uv.getX(v) * W, y = (flip ? 1 - uv.getY(v) : uv.getY(v)) * H;
      if (k === 0) path.moveTo(x, y); else path.lineTo(x, y);
    }
    path.closePath();
    if (++count >= 3000) flush();
  }
  flush();
  const m = mx.getImageData(0, 0, W, H), org = glass.base.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  for (let i = 0; i < org.length; i += 4) if (Math.max(org[i], org[i + 1], org[i + 2]) < FRAME_DARK) m.data[i + 3] = 0;
  mx.putImageData(m, 0, 0);
  glass.mask = mc;
  glass.scratch = document.createElement("canvas");
}

// 叩いた点を中心にヒビ(放射状の線と同心の割れ目)をテクスチャに描く
function drawCracks(hit, gi, stage) {
  if (!glass.ctx) return;
  const g = glass.mesh.geometry, idx = g.index.array, P = g.attributes.position, uv = g.attributes.uv;
  const W = glass.cv.width, H = glass.cv.height, flip = glass.tex.flipY ? -1 : 1;
  const ia = idx[hit.faceIndex * 3], ib = idx[hit.faceIndex * 3 + 1], ic = idx[hit.faceIndex * 3 + 2];
  const A = new THREE.Vector3().fromBufferAttribute(P, ia), B = new THREE.Vector3().fromBufferAttribute(P, ib), C = new THREE.Vector3().fromBufferAttribute(P, ic);
  const e1 = B.clone().sub(A), e2 = C.clone().sub(A), t1 = e1.clone().normalize();
  const t2 = e2.clone().sub(t1.clone().multiplyScalar(e2.dot(t1))).normalize();
  const p1x = e1.length(), p2x = e2.dot(t1), p2y = e2.dot(t2);
  const du1x = (uv.getX(ib) - uv.getX(ia)) * W, du1y = flip * (uv.getY(ib) - uv.getY(ia)) * H;
  const du2x = (uv.getX(ic) - uv.getX(ia)) * W, du2y = flip * (uv.getY(ic) - uv.getY(ia)) * H;
  const det = p1x * p2y;
  if (Math.abs(det) < 1e-12) return;
  // 面上の長さ(a,b) → テクスチャのピクセル の線形変換 L
  const L = [(du1x * p2y) / det, (-du1x * p2x + du2x * p1x) / det, (du1y * p2y) / det, (-du1y * p2x + du2y * p1x) / det];
  const cx = hit.uv.x * W, cy = (flip < 0 ? 1 - hit.uv.y : hit.uv.y) * H;
  const toPx = (a, b) => [cx + L[0] * a + L[1] * b, cy + L[2] * a + L[3] * b];
  const R0 = carSize * 0.085 * (0.7 + 0.3 * stage);
  const ctx = glass.ctx, rnd = Math.random;
  const strokes = [];
  const rays = 6 + stage * 2;
  for (let i = 0; i < rays; i++) {
    let ang = (i / rays) * Math.PI * 2 + (rnd() - 0.5) * 0.6, r = 0;
    const total = R0 * (0.7 + rnd() * 0.9), pts = [toPx(0, 0)];
    while (r < total) {
      r += R0 * (0.1 + rnd() * 0.1); ang += (rnd() - 0.5) * 0.5;
      pts.push(toPx(Math.cos(ang) * r, Math.sin(ang) * r));
    }
    strokes.push(pts);
  }
  for (const rr of stage > 1 ? [0.3, 0.6] : [0.32]) { // 同心円状の割れ目(途切れ途切れ)
    const a0 = rnd() * 6.28, span = 2.2 + rnd() * 2.5, pts = [];
    for (let k = 0; k <= 10; k++) { const a = a0 + (span * k) / 10, r = R0 * rr * (0.9 + rnd() * 0.2); pts.push(toPx(Math.cos(a) * r, Math.sin(a) * r)); }
    strokes.push(pts);
  }
  // ヒビが届く範囲(ピクセル)
  let x0 = cx - 60, y0 = cy - 60, x1 = cx + 60, y1 = cy + 60;
  for (const pts of strokes) for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  x0 = Math.max(0, Math.floor(x0 - 8)); y0 = Math.max(0, Math.floor(y0 - 8)); x1 = Math.min(W, Math.ceil(x1 + 8)); y1 = Math.min(H, Math.ceil(y1 + 8));
  const bw = x1 - x0, bh = y1 - y0;
  if (bw <= 0 || bh <= 0) return;
  // 小さな作業用キャンバスにヒビを描き、ガラスのマスクで切り抜いてからテクスチャに重ねる
  const sc = glass.scratch;
  if (sc.width !== bw || sc.height !== bh) { sc.width = bw; sc.height = bh; } else glass.sctx.clearRect(0, 0, bw, bh);
  const sx = glass.sctx = sc.getContext("2d");
  sx.save(); sx.translate(-x0, -y0);
  sx.lineCap = "round"; sx.lineJoin = "round";
  const draw = (w, style) => {
    sx.lineWidth = w; sx.strokeStyle = style;
    for (const pts of strokes) { sx.beginPath(); sx.moveTo(pts[0][0], pts[0][1]); for (let k = 1; k < pts.length; k++) sx.lineTo(pts[k][0], pts[k][1]); sx.stroke(); }
  };
  draw(4, "rgba(8,12,22,0.25)");
  draw(2, "rgba(170,175,182,0.75)"); // 薄いグレーのヒビ
  // 叩いた中心は白く濁らせる
  const gr = sx.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(L[0], L[2]) * R0 * 0.35 + 2);
  gr.addColorStop(0, "rgba(175,180,188,0.35)"); gr.addColorStop(1, "rgba(175,180,188,0)");
  sx.fillStyle = gr; sx.fillRect(cx - 60, cy - 60, 120, 120);
  sx.restore();
  sx.globalCompositeOperation = "destination-in";
  sx.drawImage(glass.mask, x0, y0, bw, bh, 0, 0, bw, bh);
  sx.globalCompositeOperation = "source-over";
  glass.ctx.drawImage(sc, x0, y0);
  glass.tex.needsUpdate = true;
}

let hitPower = 1; // 攻撃の強さ(タップは1、キックなどは大きい)
function hitGlass(hit, gi) {
  const hp = (glass.hp.get(gi) || 0) + Math.max(1, Math.round(hitPower));
  glass.hp.set(gi, hp);
  if (hp >= GLASS_HP) { shatterGlass(gi, hit); return; }
  drawCracks(hit, gi, hp);
  shake = 0.006 + 0.003 * hp;
  if (navigator.vibrate) try { navigator.vibrate(14); } catch (e) {}
}

// 窓を細かい破片にして飛び散らせ、車体側からはその窓を取り除く
function shatterGlass(gi, hit) {
  const mesh = glass.mesh, g = mesh.geometry, idx = g.index.array, P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv;
  const cell = carSize * 0.055, cl = new Map(), removed = [];
  for (let t = 0; t < glass.tri.length; t++) {
    if (glass.tri[t] !== gi) continue;
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 3; k++) { x += P.getX(idx[t * 3 + k]); y += P.getY(idx[t * 3 + k]); z += P.getZ(idx[t * 3 + k]); }
    const key = `${Math.floor(x / 3 / cell)},${Math.floor(y / 3 / cell)},${Math.floor(z / 3 / cell)}`;
    if (!cl.has(key)) cl.set(key, []);
    cl.get(key).push(t);
  }
  glass.broken++;
  mesh.updateMatrixWorld(true);
  const nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const baseMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const m = baseMat.clone(); m.transparent = true; m.side = THREE.DoubleSide; m.vertexColors = true;
  m.emissive = new THREE.Color(0x7fa6cf); m.emissiveIntensity = 0.55; // 破片がきらっと見えるように
  const group = { m, n: 0 }; // この窓の破片は材質を共有する(破片ごとに作ると重い)
  const v = new THREE.Vector3();
  for (const tris of cl.values()) {
    const pos = new Float32Array(tris.length * 9), nor = new Float32Array(tris.length * 9), uvs = new Float32Array(tris.length * 6), col = new Float32Array(tris.length * 9).fill(1);
    const c = new THREE.Vector3(), nn = new THREE.Vector3();
    tris.forEach((t, i) => {
      for (let k = 0; k < 3; k++) {
        const vi = idx[t * 3 + k];
        v.fromBufferAttribute(P, vi).applyMatrix4(mesh.matrixWorld);
        pos.set([v.x, v.y, v.z], i * 9 + k * 3); c.add(v);
        nn.fromBufferAttribute(N, vi).applyMatrix3(nm).normalize();
        nor.set([nn.x, nn.y, nn.z], i * 9 + k * 3);
        uvs.set([UV.getX(vi), UV.getY(vi)], i * 6 + k * 2);
      }
    });
    c.divideScalar(tris.length * 3);
    for (let i = 0; i < pos.length; i += 3) { pos[i] -= c.x; pos[i + 1] -= c.y; pos[i + 2] -= c.z; }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(pos, 3)); sg.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    sg.setAttribute("uv", new THREE.BufferAttribute(uvs, 2)); sg.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const sm = new THREE.Mesh(sg, m); sm.position.copy(c); scene.add(sm);
    const out = hit.face.normal.clone().transformDirection(mesh.matrixWorld);
    const dist = c.distanceTo(hit.point);
    group.n++;
    shards.push({
      mesh: sm, age: 0, rest: false, group,
      v: out.clone().multiplyScalar((0.25 + Math.random() * 0.4) * Math.max(0.4, 1 - dist * 3)).add(new THREE.Vector3((Math.random() - 0.5) * 0.25, 0.05 + Math.random() * 0.2, (Math.random() - 0.5) * 0.25)),
      w: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12),
    });
  }
  // 窓の三角形は面積ゼロにして消す(インデックスの長さは変えないので、レイキャスト用の構造を作り直さなくて済む)
  for (const tris of cl.values()) for (const t of tris) { idx[t * 3] = idx[t * 3 + 1] = idx[t * 3 + 2] = 0; glass.tri[t] = -2; }
  g.index.needsUpdate = true;
  shake = 0.03;
  if (navigator.vibrate) try { navigator.vibrate([20, 15, 60]); } catch (e) {}
  updateCount();
}

const _sq = new THREE.Quaternion(), _sv = new THREE.Vector3();
function stepShards(dt) {
  for (let i = shards.length - 1; i >= 0; i--) {
    const s = shards[i], m = s.mesh;
    s.age += dt;
    if (!s.rest) {
      s.v.y -= GRAV * carSize * dt;
      m.position.addScaledVector(s.v, dt);
      _sv.copy(s.w); const ang = _sv.length() * dt;
      if (ang > 0) { _sq.setFromAxisAngle(_sv.normalize(), ang); m.quaternion.premultiply(_sq); }
      if (m.position.y < 0.004) { m.position.y = 0.004; s.rest = true; }
    }
    if (s.age > 1.6) { s.group.m.opacity = Math.max(0, 1 - (s.age - 1.6) / 1.0); }
    if (s.age > 2.7) { scene.remove(m); m.geometry.dispose(); if (--s.group.n <= 0) s.group.m.dispose(); shards.splice(i, 1); }
  }
}

function resetGlass() {
  if (!glass.mesh) return;
  const g = glass.mesh.geometry;
  g.setIndex(new THREE.Uint32BufferAttribute(glass.idx0.slice(), 1));
  glass.tri = glass.tri0.slice(); glass.hp.clear(); glass.broken = 0;
  if (glass.ctx) { glass.ctx.clearRect(0, 0, glass.cv.width, glass.cv.height); glass.ctx.drawImage(glass.base, 0, 0); glass.tex.needsUpdate = true; }
  for (const s of shards) { scene.remove(s.mesh); s.mesh.geometry.dispose(); s.group.m.dispose(); }
  shards.length = 0;
}

function updateCount() {
  const off = wheels.filter((w) => w.userData.wheel.state !== "on").length;
  countEl.textContent = `凹み ${dentCount}` + (off ? ` / タイヤ ${off}` : "") + (glass.broken ? ` / ガラス ${glass.broken}` : "");
}

let carBaseY = 0, tiltX = 0, tiltZ = 0, tiltTargetX = 0, tiltTargetZ = 0;
const GRAV = 3.2;

function hitWheel(w) {
  const u = w.userData.wheel;
  if (u.state !== "on") return;
  u.hp -= Math.max(1, Math.round(hitPower));
  u.wob = 1;
  shake = 0.01;
  if (navigator.vibrate) try { navigator.vibrate(u.hp > 0 ? 18 : [30, 20, 40]); } catch (e) {}
  if (u.hp <= 0) detachWheel(w);
}

function detachWheel(w) {
  const u = w.userData.wheel;
  w.updateMatrixWorld(true);
  scene.attach(w); // ワールド座標を保ったまま車から切り離す
  u.state = "fly";
  const out = new THREE.Vector3(0, 0, w.userData.sz || 1).applyQuaternion(w.quaternion);
  const dir = w.userData.sx || 1; // その車輪のある側(前輪なら前方・後輪なら後方)へ転がる
  u.v = out.multiplyScalar(0.18 + Math.random() * 0.1).add(new THREE.Vector3(dir * (0.16 + Math.random() * 0.1) * carSize, 0.8 * carSize, 0));
  u.spin = 0;
  u.q0 = w.quaternion.clone();
  u.yaw = 0; u.yawRate = (Math.random() - 0.5) * 1.2;
  u.topple = 0;
  // 外れた側へ車体を少し傾ける
  tiltTargetZ -= (w.userData.sx || 0) * 0.035;
  tiltTargetX += (w.userData.sz || 0) * 0.05;
  updateCount();
}

const _q = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _ax = new THREE.Vector3(0, 0, 1), _ay = new THREE.Vector3(0, 1, 0), _axx = new THREE.Vector3(1, 0, 0);
function stepWheels(dt) {
  for (const w of wheels) {
    const u = w.userData.wheel;
    if (u.state === "on") { // 叩かれた直後のぐらつき
      if (u.wob > 0.002) {
        u.wob *= 0.88;
        w.position.set(u.center.x + (Math.random() - 0.5) * 0.006 * u.wob, u.center.y + (Math.random() - 0.5) * 0.006 * u.wob, u.center.z + (Math.random() - 0.5) * 0.006 * u.wob);
      } else if (u.wob > 0) { u.wob = 0; w.position.copy(u.center); }
      continue;
    }
    if (u.state === "done") continue;
    const r = u.radius;
    if (u.state === "fly") {
      u.v.y -= GRAV * carSize * dt;
      w.position.addScaledVector(u.v, dt);
      if (w.position.y < r) {
        w.position.y = r;
        if (u.v.y < -0.25 * carSize) u.v.y *= -0.4; else u.v.y = 0;
        u.v.x *= 0.85;
        u.v.z *= 0.8;
        u.landed = u.v.y === 0;
        if (u.v.y === 0) u.state = "roll";
        shake = Math.max(shake, 0.004);
      }
      u.spin += (-u.v.x / r) * dt; // 飛んでいる間も進行方向へ回転
    } else if (u.state === "roll") {
      const v = u.v;
      v.z *= Math.exp(-3 * dt);
      const k = Math.exp(-2.4 * dt);
      v.x *= k;
      w.position.addScaledVector(v, dt);
      w.position.y = r;
      u.spin += (-v.x / r) * dt;
      u.yaw += u.yawRate * dt * Math.min(1, Math.abs(v.x) * 3);
      if (Math.hypot(v.x, v.z) < 0.05 * carSize) { u.state = "topple"; u.topple = 0; u.sideDir = Math.random() < 0.5 ? 1 : -1; }
    } else if (u.state === "topple") { // 勢いがなくなったら倒れる
      u.topple = Math.min(1, u.topple + dt * 2.2);
      const e = u.topple * u.topple * (3 - 2 * u.topple);
      w.position.y = r + (u.half - r) * e;
      if (u.topple >= 1) u.state = "done";
    }
    // 向き: 元の向き → 転がり(軸まわりの回転) → ヨー → 倒れ
    _q.copy(u.q0);
    _qa.setFromAxisAngle(_ay, u.yaw); _q.premultiply(_qa);
    _qa.setFromAxisAngle(_ax, u.spin); _q.multiply(_qa);
    if (u.state === "topple" || u.state === "done") { _qa.setFromAxisAngle(_axx, (u.sideDir || 1) * (Math.PI / 2) * (u.state === "done" ? 1 : (u.topple * u.topple * (3 - 2 * u.topple)))); _q.premultiply(_qa); }
    w.quaternion.copy(_q);
  }
  // 車体の傾き(外れたタイヤの側が沈む)
  if (carRoot && (Math.abs(tiltX - tiltTargetX) > 1e-4 || Math.abs(tiltZ - tiltTargetZ) > 1e-4)) {
    const f = 1 - Math.exp(-6 * dt);
    tiltX += (tiltTargetX - tiltX) * f; tiltZ += (tiltTargetZ - tiltZ) * f;
    carRoot.rotation.set(tiltX, 0, tiltZ);
    carRoot.position.y = carBaseY;
    carRoot.updateMatrixWorld(true);
    let low = 0; // 残っているタイヤが床にめり込まないよう持ち上げる
    const c = new THREE.Vector3();
    for (const w of wheels) if (w.userData.wheel.state === "on") { w.getWorldPosition(c); low = Math.min(low, c.y - w.userData.wheel.radius); }
    carRoot.position.y = carBaseY - low;
  }
}

function resetWheels() {
  for (const w of wheels) {
    const u = w.userData.wheel;
    carMeshes[0].add(w);
    w.position.copy(u.center); w.quaternion.identity(); w.scale.set(1, 1, 1);
    u.hp = WHEEL_HP; u.state = "on"; u.wob = 0;
  }
  tiltX = tiltZ = tiltTargetX = tiltTargetZ = 0;
  if (carRoot) { carRoot.rotation.set(0, 0, 0); carRoot.position.y = carBaseY; }
}

// 変形できるように、位置を Float32 にそろえ(量子化されていることがあるため)、元の形・頂点カラーを用意する
function prepareMesh(mesh) {
  let g = mesh.geometry;
  const toFloat = (attr) => {
    if (!attr || (attr.array instanceof Float32Array && !attr.normalized && !attr.isInterleavedBufferAttribute)) return attr;
    const out = new Float32Array(attr.count * attr.itemSize);
    const get = [(i) => attr.getX(i), (i) => attr.getY(i), (i) => attr.getZ(i), (i) => attr.getW(i)]; // getX等は量子化(正規化)を元の値に戻して返す
    for (let i = 0; i < attr.count; i++) for (let k = 0; k < attr.itemSize; k++) out[i * attr.itemSize + k] = get[k](i);
    return new THREE.BufferAttribute(out, attr.itemSize);
  };
  for (const name of Object.keys(g.attributes)) g.setAttribute(name, toFloat(g.attributes[name]));
  if (!g.attributes.normal) g.computeVertexNormals();
  // 大きな平面(ドアやボンネット)は頂点が少なく凹みが出ないので、長い辺を細かく分割しておく
  const sc = new THREE.Vector3().setFromMatrixScale(mesh.matrixWorld);
  g = mesh.geometry = subdivide(g, carSize * 0.016 / ((sc.x + sc.y + sc.z) / 3));
  const pos = g.attributes.position;
  pos.setUsage(THREE.DynamicDrawUsage);
  const colors = new Float32Array(pos.count * 3).fill(1);
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const m of mats) { m.vertexColors = true; m.needsUpdate = true; }
  // 同じ位置にある頂点(UVの継ぎ目で分かれた頂点)をまとめ、法線をなめらかに計算し直せるようにする
  const key = new Map(), group = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const k = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
    if (!key.has(k)) key.set(k, key.size);
    group[i] = key.get(k);
  }
  const dw = makeDentWeights(mesh, g, group, key.size), weight = dw.w;
  if (location.search.includes("weights")) { const c = g.attributes.color; for (let i = 0; i < weight.length; i++) c.setXYZ(i, weight[i], weight[i], weight[i]); }
  mesh.userData.dent = {
    weight, // 0=凹まない(ガラス・タイヤなど) 〜 1=凹む(塗装ボディ)
    original: new Float32Array(pos.array), // 元の形(リセット・深さの上限に使う)
    originalNormal: new Float32Array(g.attributes.normal.array),
    depth: new Float32Array(pos.count), // 頂点ごとの凹みの深さ
    group, groupCount: key.size,
  };
  splitWheels(mesh);
  setupGlass(mesh, dw);
  buildAccel(mesh);
  g.computeBoundingSphere();
  carMeshes.push(mesh);
}

// ---------- 高速化: 当たり判定用の空間グリッドと、法線の部分更新 ----------
// ・車は約12万ポリゴンあるので、レイキャストを全ポリゴンに対して毎フレーム行うと重い → グリッドで近くのポリゴンだけ調べる
// ・凹ませるたびに全頂点の法線を計算し直すと重い → 動いた頂点につながる三角形だけ差分で更新する
// どちらも、インデックスが変わったとき(ガラスが割れた・リセット)に buildAccel() で作り直す
function buildAccel(mesh) {
  const g = mesh.geometry, d = mesh.userData.dent, idx = g.index.array, P = g.attributes.position.array;
  const nT = idx.length / 3, nV = g.attributes.position.count;
  // 頂点 → 三角形 / 同位置の頂点グループ → 頂点 の対応表(CSR形式)
  const vtStart = new Int32Array(nV + 1);
  for (let k = 0; k < idx.length; k++) vtStart[idx[k] + 1]++;
  for (let i = 0; i < nV; i++) vtStart[i + 1] += vtStart[i];
  const vtList = new Int32Array(idx.length), fill = vtStart.slice(0, nV);
  for (let t = 0; t < nT; t++) for (let c = 0; c < 3; c++) vtList[fill[idx[t * 3 + c]]++] = t;
  const gStart = new Int32Array(d.groupCount + 1);
  for (let i = 0; i < nV; i++) gStart[d.group[i] + 1]++;
  for (let i = 0; i < d.groupCount; i++) gStart[i + 1] += gStart[i];
  const gList = new Int32Array(nV), gf = gStart.slice(0, d.groupCount);
  for (let i = 0; i < nV; i++) gList[gf[d.group[i]]++] = i;
  // 三角形ごとの(面積で重み付けした)法線と、グループごとの合計
  const triN = new Float32Array(nT * 3), acc = new Float32Array(d.groupCount * 3);
  for (let t = 0; t < nT; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    triN[t * 3] = nx; triN[t * 3 + 1] = ny; triN[t * 3 + 2] = nz;
    for (let k = 0; k < 3; k++) { const gi = d.group[idx[t * 3 + k]] * 3; acc[gi] += nx; acc[gi + 1] += ny; acc[gi + 2] += nz; }
  }
  // 空間グリッド(元の形のポリゴンを、凹みで動く分だけ余裕を持って登録する)
  const margin = carSize * 0.06, mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], O = d.original;
  for (let i = 0; i < nV; i++) for (let c = 0; c < 3; c++) { const v = O[i * 3 + c]; if (v < mn[c]) mn[c] = v; if (v > mx[c]) mx[c] = v; }
  for (let c = 0; c < 3; c++) { mn[c] -= margin; mx[c] += margin; }
  const cell = carSize / 14, dim = [0, 1, 2].map((c) => Math.max(1, Math.ceil((mx[c] - mn[c]) / cell)));
  const cellCount = dim[0] * dim[1] * dim[2], cStart = new Int32Array(cellCount + 1);
  const range = (t) => { // 三角形が重なるセルの範囲
    const r = [];
    for (let c = 0; c < 3; c++) {
      let lo = 1e9, hi = -1e9;
      for (let k = 0; k < 3; k++) { const v = O[idx[t * 3 + k] * 3 + c]; if (v < lo) lo = v; if (v > hi) hi = v; }
      r.push(Math.max(0, Math.floor((lo - margin - mn[c]) / cell)), Math.min(dim[c] - 1, Math.floor((hi + margin - mn[c]) / cell)));
    }
    return r;
  };
  for (let pass = 0; pass < 2; pass++) {
    const cursor = pass ? cStart.slice(0, cellCount) : null;
    let list = pass ? new Int32Array(cStart[cellCount]) : null;
    for (let t = 0; t < nT; t++) {
      const r = range(t);
      for (let z = r[4]; z <= r[5]; z++) for (let y = r[2]; y <= r[3]; y++) for (let x = r[0]; x <= r[1]; x++) {
        const ci = (z * dim[1] + y) * dim[0] + x;
        if (pass) list[cursor[ci]++] = t; else cStart[ci + 1]++;
      }
    }
    if (!pass) for (let i = 0; i < cellCount; i++) cStart[i + 1] += cStart[i]; else d.accel.cList = list;
    if (!pass) d.accel = { cList: null };
  }
  Object.assign(d.accel, { vtStart, vtList, gStart, gList, triN, acc, triStamp: new Int32Array(nT), stamp: 0, gStamp: new Int32Array(d.groupCount), mn, dim, cell, cStart });
}

const _ra = new THREE.Ray(), _rv = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], _rp = new THREE.Vector3(), _inv = new THREE.Matrix4();
// 車体への高速レイキャスト(ワールド座標の origin から dir 方向、長さ far)。当たったら THREE の raycast 結果と同じ形を返す
function fastRaycast(mesh, origin, dir, far) {
  const d = mesh.userData.dent, A = d.accel;
  if (!A) return null;
  mesh.updateMatrixWorld();
  _inv.copy(mesh.matrixWorld).invert();
  const s = new THREE.Vector3().setFromMatrixScale(mesh.matrixWorld), sc = (s.x + s.y + s.z) / 3;
  const o = origin.clone().applyMatrix4(_inv), dl = dir.clone().transformDirection(_inv), farL = far / sc;
  _ra.origin.copy(o); _ra.direction.copy(dl);
  // グリッドの外枠との交差区間
  let t0 = 0, t1 = farL;
  for (let c = 0; c < 3; c++) {
    const lo = A.mn[c], hi = A.mn[c] + A.dim[c] * A.cell, oc = o.getComponent(c), dc = dl.getComponent(c);
    if (Math.abs(dc) < 1e-12) { if (oc < lo || oc > hi) return null; continue; }
    let a = (lo - oc) / dc, b = (hi - oc) / dc;
    if (a > b) { const tmp = a; a = b; b = tmp; }
    if (a > t0) t0 = a; if (b < t1) t1 = b;
    if (t0 > t1) return null;
  }
  const idx = mesh.geometry.index.array, P = mesh.geometry.attributes.position, cell = A.cell, dim = A.dim;
  const pos = [0, 0, 0], step = [0, 0, 0], tMax = [0, 0, 0], tDelta = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const pc = o.getComponent(c) + dl.getComponent(c) * (t0 + 1e-7), dc = dl.getComponent(c);
    pos[c] = Math.min(dim[c] - 1, Math.max(0, Math.floor((pc - A.mn[c]) / cell)));
    step[c] = dc > 0 ? 1 : -1;
    tDelta[c] = Math.abs(dc) < 1e-12 ? Infinity : Math.abs(cell / dc);
    const edge = A.mn[c] + (pos[c] + (dc > 0 ? 1 : 0)) * cell;
    tMax[c] = Math.abs(dc) < 1e-12 ? Infinity : (edge - o.getComponent(c)) / dc;
  }
  A.stamp++;
  let bestT = Infinity, bestTri = -1;
  while (true) {
    const ci = (pos[2] * dim[1] + pos[1]) * dim[0] + pos[0];
    for (let k = A.cStart[ci]; k < A.cStart[ci + 1]; k++) {
      const t = A.cList[k];
      if (A.triStamp[t] === A.stamp) continue;
      A.triStamp[t] = A.stamp;
      _rv[0].fromBufferAttribute(P, idx[t * 3]); _rv[1].fromBufferAttribute(P, idx[t * 3 + 1]); _rv[2].fromBufferAttribute(P, idx[t * 3 + 2]);
      const hitP = _ra.intersectTriangle(_rv[0], _rv[1], _rv[2], true, _rp); // 裏面は無視(材質が表面のみなので)
      if (hitP) { const dist = hitP.distanceTo(o); if (dist < bestT && dist <= farL) { bestT = dist; bestTri = t; } }
    }
    const axis = tMax[0] < tMax[1] ? (tMax[0] < tMax[2] ? 0 : 2) : (tMax[1] < tMax[2] ? 1 : 2);
    if (bestTri >= 0 && bestT <= tMax[axis]) break; // このセルの先に、もっと近い当たりはない
    if (tMax[axis] > t1) break;
    pos[axis] += step[axis];
    if (pos[axis] < 0 || pos[axis] >= dim[axis]) break;
    tMax[axis] += tDelta[axis];
  }
  if (bestTri < 0) return null;
  const a = idx[bestTri * 3], b = idx[bestTri * 3 + 1], c = idx[bestTri * 3 + 2];
  const va = new THREE.Vector3().fromBufferAttribute(P, a), vb = new THREE.Vector3().fromBufferAttribute(P, b), vc = new THREE.Vector3().fromBufferAttribute(P, c);
  const pl = o.clone().addScaledVector(dl, bestT);
  const UV = mesh.geometry.attributes.uv, uv = new THREE.Vector2();
  THREE.Triangle.getInterpolation(pl, va, vb, vc, new THREE.Vector2().fromBufferAttribute(UV, a), new THREE.Vector2().fromBufferAttribute(UV, b), new THREE.Vector2().fromBufferAttribute(UV, c), uv);
  const normal = vb.clone().sub(va).cross(vc.clone().sub(va)).normalize();
  const point = pl.clone().applyMatrix4(mesh.matrixWorld);
  return { object: mesh, distance: point.distanceTo(origin), point, faceIndex: bestTri, face: { a, b, c, normal }, uv };
}

// 動いた頂点につながる三角形の法線だけ差分で更新(継ぎ目で分かれた頂点は同じ法線にして、凹みの陰影に筋が出ないようにする)
function updateNormals(mesh, moved) {
  const g = mesh.geometry, d = mesh.userData.dent, A = d.accel, idx = g.index.array, P = g.attributes.position.array, n = g.attributes.normal.array;
  const stamp = ++A.stamp, tris = [];
  for (const v of moved) for (let k = A.vtStart[v]; k < A.vtStart[v + 1]; k++) { const t = A.vtList[k]; if (A.triStamp[t] !== stamp) { A.triStamp[t] = stamp; tris.push(t); } }
  const groups = [];
  for (const t of tris) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const dx = nx - A.triN[t * 3], dy = ny - A.triN[t * 3 + 1], dz = nz - A.triN[t * 3 + 2];
    A.triN[t * 3] = nx; A.triN[t * 3 + 1] = ny; A.triN[t * 3 + 2] = nz;
    for (let k = 0; k < 3; k++) {
      const gi = d.group[idx[t * 3 + k]];
      A.acc[gi * 3] += dx; A.acc[gi * 3 + 1] += dy; A.acc[gi * 3 + 2] += dz;
      if (A.gStamp[gi] !== stamp) { A.gStamp[gi] = stamp; groups.push(gi); }
    }
  }
  for (const gi of groups) {
    let x = A.acc[gi * 3], y = A.acc[gi * 3 + 1], z = A.acc[gi * 3 + 2];
    const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    for (let k = A.gStart[gi]; k < A.gStart[gi + 1]; k++) {
      const v = A.gList[k];
      if (d.depth[v] > 0) { n[v * 3] = x; n[v * 3 + 1] = y; n[v * 3 + 2] = z; } // 凹ませた所だけ更新(元の角のシャープさを保つ)
      else { n[v * 3] = d.originalNormal[v * 3]; n[v * 3 + 1] = d.originalNormal[v * 3 + 1]; n[v * 3 + 2] = d.originalNormal[v * 3 + 2]; }
    }
  }
  g.attributes.normal.needsUpdate = true;
}

// 当たり判定(車体はグリッドで高速に、タイヤは通常のレイキャスト)。近い順に返す
const _wr = new THREE.Raycaster();
function castTargets(origin, dir, far) {
  const out = [];
  for (const m of carMeshes) { const h = fastRaycast(m, origin, dir, far); if (h) out.push(h); }
  const on = wheels.filter((w) => w.userData.wheel.state === "on");
  if (on.length) { _wr.set(origin, dir); _wr.far = far; out.push(..._wr.intersectObjects(on, false)); }
  return out.sort((a, b) => a.distance - b.distance);
}

// ---------- 凹ませる ----------
const strengthEl = document.getElementById("strength");
const radiusEl = document.getElementById("radius");
const countEl = document.getElementById("count");
let dentCount = 0;

function dentAt(hit, rayDir) {
  const mesh = hit.object, g = mesh.geometry, d = mesh.userData.dent;
  if (!d) return;
  if (glass.tri && glass.tri[hit.faceIndex] >= 0) { hitGlass(hit, glass.tri[hit.faceIndex]); return; }
  if ((d.weight[hit.face.a] + d.weight[hit.face.b] + d.weight[hit.face.c]) / 3 < 0.5) { shake = 0.004; return; } // ガラス・タイヤは凹まない
  const pos = g.attributes.position, col = g.attributes.color;
  // 叩いた点と方向をメッシュのローカル座標へ
  const inv = new THREE.Matrix4().copy(mesh.matrixWorld).invert();
  const p = hit.point.clone().applyMatrix4(inv);
  const faceN = hit.face.normal.clone(); // ローカル座標の面の法線
  const dirL = rayDir.clone().transformDirection(inv);
  // 押し込む向き: 視線の向きと、面の内側向き(-法線)の中間
  const push = dirL.clone().add(faceN.clone().negate()).normalize();
  // ローカル座標でのスケール(ワールドの長さ → ローカルの長さ)
  const s = new THREE.Vector3().setFromMatrixScale(mesh.matrixWorld);
  const toLocal = 1 / ((s.x + s.y + s.z) / 3);
  const strength = parseFloat(strengthEl.value), radiusK = parseFloat(radiusEl.value);
  const R = carSize * 0.07 * radiusK * (1 + 0.12 * (hitPower - 1)) * toLocal; // 凹みの半径
  const depth = carSize * 0.018 * strength * (1 + 0.6 * (hitPower - 1)) * toLocal; // 1回の深さ(中心)
  const maxDepth = carSize * 0.05 * toLocal; // 頂点ごとの深さの上限(突き抜け防止)
  const v = new THREE.Vector3();
  let touched = 0;
  const moved = [];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const dist = v.distanceTo(p);
    if (dist >= R) continue;
    // 叩いた面の向きと逆を向いた面(車の反対側の板など)は動かさない
    const nx = d.originalNormal[i * 3], ny = d.originalNormal[i * 3 + 1], nz = d.originalNormal[i * 3 + 2];
    if (nx * faceN.x + ny * faceN.y + nz * faceN.z < -0.2) continue;
    const t = dist / R;
    const fall = (1 - t * t) * (1 - t * t); // 中心が深く、縁はなめらかに0へ
    let amount = depth * fall * d.weight[i];
    if (d.depth[i] + amount > maxDepth) amount = Math.max(0, maxDepth - d.depth[i]);
    if (amount <= 1e-9) continue;
    d.depth[i] += amount;
    pos.setXYZ(i, v.x + push.x * amount, v.y + push.y * amount, v.z + push.z * amount);
    // 凹んだところほど少し暗く(塗装の陰り)
    const shade = 1 - Math.min(0.35, (d.depth[i] / maxDepth) * 0.35);
    col.setXYZ(i, shade, shade, shade * 1.02);
    touched++; moved.push(i);
  }
  if (touched === 0) return;
  pos.needsUpdate = true;
  col.needsUpdate = true;
  updateNormals(mesh, moved);
  g.computeBoundingSphere();
  dentCount++;
  updateCount();
  shake = 0.012 * strength * hitPower;
  if (navigator.vibrate) try { navigator.vibrate(18); } catch (e) {}
}

document.getElementById("reset").addEventListener("click", () => {
  for (const mesh of carMeshes) {
    const g = mesh.geometry, d = mesh.userData.dent;
    g.attributes.position.array.set(d.original);
    g.attributes.normal.array.set(d.originalNormal);
    g.attributes.color.array.fill(1);
    d.depth.fill(0);
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = g.attributes.color.needsUpdate = true;
    g.computeBoundingSphere();
  }
  dentCount = 0;
  resetWheels();
  resetGlass();
  for (const m of carMeshes) buildAccel(m);
  countEl.textContent = "凹み 0";
});

// タップ・攻撃の当たり: タイヤなら外す、車体なら凹ませる(ガラスならヒビ)
function strikeAt(hit, dir, power) {
  hitPower = power;
  try { if (hit.object.userData.wheel) hitWheel(hit.object); else dentAt(hit, dir); } finally { hitPower = 1; }
}

// ---------- タップ判定(ドラッグ・ピンチは視点操作) ----------
const raycaster = new THREE.Raycaster();
const pointers = new Map();
let tapCandidate = null;
canvas.addEventListener("pointerdown", (e) => {
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  tapCandidate = pointers.size === 1 ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() } : null;
});
canvas.addEventListener("pointermove", (e) => {
  if (tapCandidate && e.pointerId === tapCandidate.id && Math.hypot(e.clientX - tapCandidate.x, e.clientY - tapCandidate.y) > 8) tapCandidate = null;
});
const endPointer = (e) => {
  pointers.delete(e.pointerId);
  if (!tapCandidate || e.pointerId !== tapCandidate.id || e.type === "pointercancel") return;
  const c = tapCandidate;
  tapCandidate = null;
  if (performance.now() - c.t > 500) return;
  const rect = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = castTargets(raycaster.ray.origin, raycaster.ray.direction, 100);
  if (hits.length > 0) strikeAt(hits[0], raycaster.ray.direction, 1);
};
canvas.addEventListener("pointerup", endPointer);
canvas.addEventListener("pointercancel", endPointer);

// ---------- 攻撃するキャラ ----------
let fighter = null;
async function initFighter() {
  fighter = await createFighter({ scene, strike: strikeAt, cast: castTargets, scale: FIGHTER_SCALE });
  // 立つ位置: 一番届かない攻撃でも車の側面に手足が届くように、車の側面(z=車体の幅の半分)から離れて立つ
  const side = carSize * 0.17;
  const reach = Math.min(...Object.keys(fighter.anims).map((id) => fighter.measure(id).z));
  fighter.root.position.set(FIGHTER_X, 0, side + reach - 0.035);
  const box = document.getElementById("attacks");
  for (const [id, a] of Object.entries(fighter.ATTACKS)) {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = a.label; b.dataset.id = id;
    b.addEventListener("click", () => fighter.play(id));
    box.appendChild(b);
  }
  const sk = document.getElementById("skins");
  for (const [id, label] of [["default", "元"], ["blue", "青"], ["green", "緑"], ["pink", "ピンク"], ["black", "黒"], ["white", "白"], ["purple", "紫"]]) {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = label; if (id === "default") b.className = "on";
    b.addEventListener("click", () => { fighter.setSkin(id); for (const x of sk.querySelectorAll("button")) x.classList.toggle("on", x === b); });
    sk.appendChild(b);
  }
  const ey = document.getElementById("eyes");
  for (const [id, label] of [["default", "元"], ["blue", "青"], ["red", "赤"], ["brown", "茶"], ["grey", "灰眉"], ["brown2", "茶つり"], ["blue2", "青ぱち"], ["angry", "怒り"], ["purple", "紫"]]) {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = label; if (id === "default") b.className = "on";
    b.addEventListener("click", async () => { for (const x of ey.querySelectorAll("button")) x.classList.toggle("on", x === b); await fighter.setEyes(id); });
    ey.appendChild(b);
  }
  window.__dent.fighter = fighter;
  setupMove(reach - 0.035);
  // 車とキャラの両方が見える位置にカメラを置き直す
  controls.target.set(0.0, 0.14, 0.2);
  camera.position.copy(controls.target).add(new THREE.Vector3(0.95, 0.4, 0.55).normalize().multiplyScalar(carSize * (camera.aspect < 1 ? 1.25 : 1.0)));
  controls.update();
}
// ---------- キャラの移動(スティック / 矢印・WASDキー) ----------
const MOVE_SPEED = 0.35; // 1秒に進む距離(車の幅あたり)
let moveBox = null, moveGap = 0.1, moveVec = { x: 0, y: 0 }; // y: 上が正(画面の奥)
const keys = new Set();
function setupMove(gap) {
  moveGap = gap;
  moveBox = new THREE.Box3();
  for (const mm of carMeshes) { mm.updateMatrixWorld(true); moveBox.expandByObject(mm); }
  const joy = document.getElementById("joy"), knob = joy.firstElementChild, panel = document.getElementById("panel");
  const place = () => { joy.style.bottom = `${panel.offsetHeight + 28}px`; };
  place(); addEventListener("resize", place);
  let pid = null;
  const upd = (e) => {
    const r = joy.getBoundingClientRect(), R = r.width / 2;
    let dx = e.clientX - (r.left + R), dy = e.clientY - (r.top + R);
    const l = Math.hypot(dx, dy), k = l > R * 0.8 ? (R * 0.8) / l : 1; dx *= k; dy *= k;
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    moveVec.x = dx / (R * 0.8); moveVec.y = -dy / (R * 0.8);
  };
  const end = () => { pid = null; moveVec.x = moveVec.y = 0; knob.style.transform = ""; };
  joy.addEventListener("pointerdown", (e) => { pid = e.pointerId; joy.setPointerCapture(pid); upd(e); e.preventDefault(); });
  joy.addEventListener("pointermove", (e) => { if (e.pointerId === pid) upd(e); });
  joy.addEventListener("pointerup", end); joy.addEventListener("pointercancel", end);
  addEventListener("keydown", (e) => keys.add(e.key.toLowerCase())); addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
}
const _mf = new THREE.Vector3(), _mr = new THREE.Vector3();
function stepMove(dt) {
  if (!fighter || !moveBox) return;
  let ix = moveVec.x, iy = moveVec.y;
  if (keys.has("arrowleft") || keys.has("a")) ix -= 1; if (keys.has("arrowright") || keys.has("d")) ix += 1;
  if (keys.has("arrowup") || keys.has("w")) iy += 1; if (keys.has("arrowdown") || keys.has("s")) iy -= 1;
  const root = fighter.root, p = root.position, B = moveBox;
  const mag = Math.min(1, Math.hypot(ix, iy));
  if (mag > 0.05 && !fighter.busy) {
    // 画面の奥・右の向きをカメラから決める
    camera.getWorldDirection(_mf); _mf.y = 0; if (_mf.lengthSq() < 1e-6) _mf.set(0, 0, -1); _mf.normalize();
    _mr.set(-_mf.z, 0, _mf.x);
    const sp = MOVE_SPEED * carSize * dt / mag;
    p.x += (_mf.x * iy + _mr.x * ix) * sp; p.z += (_mf.z * iy + _mr.z * ix) * sp;
  }
  // 車の外側(手足が届く距離を保つ)・遠くへ行きすぎない
  const cx = Math.max(B.min.x, Math.min(B.max.x, p.x)), cz = Math.max(B.min.z, Math.min(B.max.z, p.z));
  let dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
  if (d < 1e-6) { // 箱の中: 一番近い面から押し出す
    const o = [p.x - B.min.x, B.max.x - p.x, p.z - B.min.z, B.max.z - p.z], i = o.indexOf(Math.min(...o));
    dx = [-1, 1, 0, 0][i]; dz = [0, 0, -1, 1][i]; d = 0;
  } else { dx /= d; dz /= d; }
  const dmax = moveGap + carSize * 0.12; // 離れすぎると攻撃が届かないので、車のまわりの帯の中だけ動ける
  const dd = Math.min(dmax, Math.max(moveGap, d));
  if (dd !== d) { p.x = cx + dx * dd; p.z = cz + dz * dd; }
  // カメラも一緒についていく
  if (stepMove.px !== undefined) { const mx = p.x - stepMove.px, mz = p.z - stepMove.pz; controls.target.x += mx; controls.target.z += mz; camera.position.x += mx; camera.position.z += mz; }
  stepMove.px = p.x; stepMove.pz = p.z;
  // 車の方を向く(なめらかに回る)
  const tx = Math.max(B.min.x, Math.min(B.max.x, p.x)) - p.x, tz = Math.max(B.min.z, Math.min(B.max.z, p.z)) - p.z;
  const want = Math.hypot(tx, tz) > 1e-4 ? Math.atan2(tx, tz) : root.rotation.y;
  let da = want - root.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da));
  root.rotation.y += da * Math.min(1, dt * 12);
}
const FIGHTER_SCALE = 0.22, FIGHTER_X = 0.0; // 車の高さ(約0.26)に対して、パンチが窓〜ドアの高さに届く大きさ

// ---------- 描画 ----------
let shake = 0;
const camOffset = new THREE.Vector3();
let lastT = performance.now();
let emaDt = 1 / 60, adaptT = 0;
function adaptResolution(rawDt, now) {
  // フレーム時間が長いときは解像度を下げ、余裕があるときは少しずつ戻す(スマホで滑らかに動かすため)
  emaDt += (rawDt - emaDt) * 0.1;
  if (now - adaptT < 700) return;
  adaptT = now;
  let pr = pixelRatio;
  if (emaDt > 1 / 38) pr = Math.max(0.6, pr * 0.85);
  else if (emaDt < 1 / 52) pr = Math.min(MAX_PIXEL_RATIO, pr * 1.06);
  if (Math.abs(pr - pixelRatio) > 0.02) { pixelRatio = pr; renderer.setPixelRatio(pr); resize(); }
}
function frame() {
  const now = performance.now(), rawDt = (now - lastT) / 1000, dt = Math.min(0.05, rawDt); lastT = now;
  if (rawDt < 0.5) adaptResolution(rawDt, now);
  if (fighter) { stepMove(dt); fighter.update(dt); }
  stepWheels(dt);
  stepShards(dt);
  controls.update();
  camOffset.set((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  camera.position.add(camOffset);
  renderer.render(scene, camera);
  camera.position.sub(camOffset);
  shake *= 0.82;
  if (shake < 1e-4) shake = 0;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// テスト用フック
window.__dent = { castTargets, fastRaycast, glass, wheels, hitWheel, scene, camera, controls, carMeshes, dentAt, raycaster, get count() { return dentCount; } };
