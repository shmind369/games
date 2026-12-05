// CAR DENT: 車のモデルをタップすると、その場所のボディが凹む(頂点を変形させる)デモ
// ・モデルは gltfpack で圧縮(EXT_meshopt_compression + KHR_mesh_quantization)されているので MeshoptDecoder で読み込む
// ・タップした点のまわり(半径r)の頂点を、叩いた方向(視線とその面の法線の間)へ、中心ほど深く押し込む
// ・頂点ごとに凹みの深さの上限を設けて、何度叩いても裏側へ突き抜けないようにする
// ・凹んだところは頂点カラーで少し暗くして、へこみの陰影を強調する
import * as THREE from "three";
import { GLTFLoader } from "./vendor/loaders/GLTFLoader.js";
import { OrbitControls } from "./vendor/controls/OrbitControls.js";
import { MeshoptDecoder } from "./vendor/libs/meshopt_decoder.module.js";

const canvas = document.getElementById("game");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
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
  if (!img || !g.attributes.uv) return w;
  const W = img.width, H = img.height;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  if (W === 2048 && H === 2048) paintPlates(ctx); // ナンバープレートを描き替え
  const tex = new THREE.CanvasTexture(cv);
  tex.flipY = mat.map.flipY; tex.colorSpace = mat.map.colorSpace; tex.wrapS = mat.map.wrapS; tex.wrapT = mat.map.wrapT;
  tex.anisotropy = mat.map.anisotropy; tex.needsUpdate = true;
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
  const uv = g.attributes.uv, flip = mat.map.flipY ? 1 : 0, o = 3;
  for (let i = 0; i < n; i++) {
    const x = uv.getX(i) * W, y = (flip ? 1 - uv.getY(i) : uv.getY(i)) * H;
    w[i] = (at(x, y) + at(x + o, y) + at(x - o, y) + at(x, y + o) + at(x, y - o)) / 5;
  }
  // 継ぎ目で分かれた頂点は同じ値(最小)にそろえ、すき間ができないようにする
  const mn = new Float32Array(groupCount).fill(1);
  for (let i = 0; i < n; i++) mn[group[i]] = Math.min(mn[group[i]], w[i]);
  for (let i = 0; i < n; i++) w[i] = mn[group[i]] < 0.15 ? 0 : mn[group[i]];
  return w;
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

function updateCount() {
  const off = wheels.filter((w) => w.userData.wheel.state !== "on").length;
  countEl.textContent = `凹み ${dentCount}` + (off ? ` / タイヤ ${off}` : "");
}

let carBaseY = 0, tiltX = 0, tiltZ = 0, tiltTargetX = 0, tiltTargetZ = 0;
const GRAV = 3.2;

function hitWheel(w) {
  const u = w.userData.wheel;
  if (u.state !== "on") return;
  u.hp--;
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
  g = mesh.geometry = subdivide(g, carSize * 0.012 / ((sc.x + sc.y + sc.z) / 3));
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
  const weight = makeDentWeights(mesh, g, group, key.size);
  if (location.search.includes("weights")) { const c = g.attributes.color; for (let i = 0; i < weight.length; i++) c.setXYZ(i, weight[i], weight[i], weight[i]); }
  mesh.userData.dent = {
    weight, // 0=凹まない(ガラス・タイヤなど) 〜 1=凹む(塗装ボディ)
    original: new Float32Array(pos.array), // 元の形(リセット・深さの上限に使う)
    originalNormal: new Float32Array(g.attributes.normal.array),
    depth: new Float32Array(pos.count), // 頂点ごとの凹みの深さ
    group, groupCount: key.size,
  };
  splitWheels(mesh);
  g.computeBoundingSphere();
  carMeshes.push(mesh);
}

// 法線の再計算(継ぎ目で分かれた頂点は同じ法線にして、凹みの陰影に筋が出ないようにする)
function recomputeNormals(mesh) {
  const g = mesh.geometry, d = mesh.userData.dent;
  g.computeVertexNormals();
  const n = g.attributes.normal, acc = new Float32Array(d.groupCount * 3);
  for (let i = 0; i < n.count; i++) { const k = d.group[i] * 3; acc[k] += n.getX(i); acc[k + 1] += n.getY(i); acc[k + 2] += n.getZ(i); }
  const v = new THREE.Vector3();
  for (let i = 0; i < n.count; i++) {
    const k = d.group[i] * 3;
    v.set(acc[k], acc[k + 1], acc[k + 2]);
    if (d.depth[i] > 0) { v.normalize(); n.setXYZ(i, v.x, v.y, v.z); } // 凹ませた所だけ更新(元の角のシャープさを保つ)
    else n.setXYZ(i, d.originalNormal[i * 3], d.originalNormal[i * 3 + 1], d.originalNormal[i * 3 + 2]);
  }
  n.needsUpdate = true;
}

// ---------- 凹ませる ----------
const strengthEl = document.getElementById("strength");
const radiusEl = document.getElementById("radius");
const countEl = document.getElementById("count");
let dentCount = 0;

function dentAt(hit, rayDir) {
  const mesh = hit.object, g = mesh.geometry, d = mesh.userData.dent;
  if (!d) return;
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
  const R = carSize * 0.07 * radiusK * toLocal; // 凹みの半径
  const depth = carSize * 0.018 * strength * toLocal; // 1回の深さ(中心)
  const maxDepth = carSize * 0.05 * toLocal; // 頂点ごとの深さの上限(突き抜け防止)
  const v = new THREE.Vector3();
  let touched = 0;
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
    touched++;
  }
  if (touched === 0) return;
  pos.needsUpdate = true;
  col.needsUpdate = true;
  recomputeNormals(mesh);
  g.computeBoundingSphere();
  dentCount++;
  updateCount();
  shake = 0.012 * strength;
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
  countEl.textContent = "凹み 0";
});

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
  const hits = raycaster.intersectObjects([...carMeshes, ...wheels.filter((w) => w.userData.wheel.state === "on")], false);
  if (hits.length > 0) { if (hits[0].object.userData.wheel) hitWheel(hits[0].object); else dentAt(hits[0], raycaster.ray.direction); }
};
canvas.addEventListener("pointerup", endPointer);
canvas.addEventListener("pointercancel", endPointer);

// ---------- 描画 ----------
let shake = 0;
const camOffset = new THREE.Vector3();
let lastT = performance.now();
function frame() {
  const now = performance.now(), dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  stepWheels(dt);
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
window.__dent = { wheels, hitWheel, scene, camera, controls, carMeshes, dentAt, raycaster, get count() { return dentCount; } };
