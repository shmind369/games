// ドール(アクションフィギュア体型)のモデリング&リギング。
// 参考画像(Tポーズ・大きな頭・分割された関節・ミトンの手・大きなブーツ)をもとに、
// 形はすべてコードで組み立て、ボクサーと同じボーン名・階層の骨格にスキニングしてGLBにする。
// 各パーツは1本のボーンだけに追従する(関節で分かれたフィギュアらしい作り)。
// 実行: node tools/build_doll.mjs  →  assets/doll_rigged.glb(index.html?model=doll で開ける)
import * as THREE from "three";
import { mergeVertices } from "../vendor/utils/BufferGeometryUtils.js";
import { GLTFExporter } from "../vendor/exporters/GLTFExporter.js";

const V3 = THREE.Vector3;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------------- 骨格(ワールド座標のレスト位置。+Zが正面、Leftは+X側) ---------------- */
const BONES = [
  ["Hips", null, [0, 0.74, 0]], ["Spine", "Hips", [0, 0.835, 0]], ["Chest", "Spine", [0, 0.94, 0]],
  ["Neck", "Chest", [0, 1.08, -0.005]], ["Head", "Neck", [0, 1.15, 0]],
];
for (const [s, x] of [["Left", 1], ["Right", -1]]) {
  BONES.push([s + "Shoulder", "Chest", [x * 0.05, 1.07, 0]], [s + "UpperArm", s + "Shoulder", [x * 0.155, 1.05, 0]],
    [s + "Forearm", s + "UpperArm", [x * 0.275, 1.05, 0]], [s + "Hand", s + "Forearm", [x * 0.45, 1.05, 0]]);
}
for (const [s, x] of [["Left", 1], ["Right", -1]]) {
  BONES.push([s + "UpperLeg", "Hips", [x * 0.088, 0.72, 0]], [s + "LowerLeg", s + "UpperLeg", [x * 0.1, 0.5, 0]],
    [s + "Foot", s + "LowerLeg", [x * 0.1, 0.1, 0]]);
}

/* ---------------- 材質 ---------------- */
const MATS = {
  Body: { color: 0xd9d2ce, roughness: 0.62 },
  Sole: { color: 0xbfb7b2, roughness: 0.7 },
  Eye: { color: 0x2c2d31, roughness: 0.25 },
  Brow: { color: 0x3a3a3e, roughness: 0.6 },
  EyeHi: { color: 0x8e8f96, roughness: 0.3 },
};

/* ---------------- テンプレート形状と配置(形はトポロジーを変えずに写像して作る) ---------------- */
const cache = {};
const weld = (g) => { g.deleteAttribute("uv"); g.deleteAttribute("normal"); return mergeVertices(g, 1e-5); };
const tplSphere = (w = 28, h = 20) => cache["s" + w + h] || (cache["s" + w + h] = weld(new THREE.SphereGeometry(1, w, h)));
const tplCyl = (seg, rings) => cache["c" + seg + "_" + rings] || (cache["c" + seg + "_" + rings] = weld(new THREE.CylinderGeometry(1, 1, 1, seg, rings, true)));
const vec = (a) => (a.isVector3 ? a.clone() : new V3(a[0], a[1], a[2]));
function basis(dir) {
  const d = dir.clone().normalize(), ref = Math.abs(d.z) < 0.9 ? new V3(0, 0, 1) : new V3(1, 0, 0);
  const u = new V3().crossVectors(d, ref).normalize(), w = new V3().crossVectors(u, d).normalize();
  return { d, u, w };
}
const prims = [];
function ellipsoid(mat, bone, c, r, rot, seg) {
  const e = new THREE.Euler(...(rot || [0, 0, 0]), "YXZ"), C = vec(c);
  prims.push({ tpl: tplSphere(...(seg || [28, 20])), mat, bone, map: (p) => new V3(p.x * r[0], p.y * r[1], p.z * r[2]).applyEuler(e).add(C) });
}
function capsule(mat, bone, a, b, r1, r2, seg) {
  const A = vec(a), B = vec(b), { d, u, w } = basis(B.clone().sub(A));
  prims.push({ tpl: tplSphere(seg || 24, 18), mat, bone, map: (p) => {
    let C, r;
    if (Math.abs(p.y) < 1e-6) { C = A.clone().lerp(B, 0.5); r = (r1 + r2) / 2; } else if (p.y > 0) { C = B; r = r2; } else { C = A; r = r1; }
    return C.clone().addScaledVector(d, p.y * r).addScaledVector(u, p.x * r).addScaledVector(w, p.z * r);
  } });
}
// 断面が楕円の筒(上→下の順に [y, rx, rz, zずれ])。両端は小さな輪で閉じる
function loft(mat, bone, rings, seg) {
  const n = rings.length;
  prims.push({ tpl: tplCyl(seg || 40, n - 1), mat, bone, map: (p) => {
    const R = rings[clamp(Math.round((0.5 - p.y) * (n - 1)), 0, n - 1)], th = Math.atan2(p.x, p.z);
    return new V3(R[1] * Math.sin(th) + (R[4] || 0), R[0], R[2] * Math.cos(th) + (R[3] || 0));
  } });
}
// 左右対称のパーツは、中心のx座標だけ反転し、Y/Z回転の符号を変えて作る(面の向きは保たれる)
const SIDES = [["Left", 1], ["Right", -1]];

/* ======================= 頭(Head) ======================= */
// 大きな頭蓋と、下に向かって細くなるあご。目は顔の下寄り(デフォルメ体型)
const HC = new V3(0, 1.315, 0.005), HR = [0.145, 0.155, 0.145];
const lowT = (uy) => clamp((-uy - 0.05) / 0.95, 0, 1);
function headMap(u) {
  const t = lowT(u.y);
  return new V3(u.x * HR[0] * (1 - 0.3 * t ** 2), u.y * HR[1] * (u.y < 0 ? 1 + 0.1 * t : 1), u.z * HR[2] * (1 - 0.12 * t) + 0.01 * t * Math.max(0, u.z));
}
// 頭の表面上の点(正面側)を、目標のx・yから求める(写像はyがu.yだけで決まるので二分法で解ける)
function headSurface(x, y) {
  const ly = y - HC.y;
  let lo = -1, hi = 1;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (headMap(new V3(0, m, 0)).y < ly) lo = m; else hi = m; }
  const uy = (lo + hi) / 2, t = lowT(uy);
  const ux = clamp(x / (HR[0] * (1 - 0.3 * t ** 2)), -0.999, 0.999);
  const uz = Math.sqrt(Math.max(0, 1 - ux * ux - uy * uy));
  const p = headMap(new V3(ux, uy, uz)).add(HC);
  // 法線は数値微分で求める
  const e = 1e-3, pu = headMap(new V3(ux + e, uy, Math.sqrt(Math.max(0, 1 - (ux + e) ** 2 - uy * uy)))), pv = headMap(new V3(ux, uy + e, Math.sqrt(Math.max(0, 1 - ux * ux - (uy + e) ** 2))));
  const n = new V3().crossVectors(pu.sub(headMap(new V3(ux, uy, uz))), pv.sub(headMap(new V3(ux, uy, uz)))).normalize();
  if (n.z < 0) n.negate();
  return { p, n };
}
const eulerFromNormal = (n, rz) => [-Math.atan2(n.y, Math.hypot(n.x, n.z)), Math.atan2(n.x, n.z), rz || 0];
function onFace(mat, x, y, r, sink, rz) {
  const { p, n } = headSurface(x, y);
  ellipsoid(mat, "Head", p.addScaledVector(n, -sink).toArray(), r, eulerFromNormal(n, rz), [20, 14]);
}
prims.push({ tpl: tplSphere(56, 40), mat: "Body", bone: "Head", map: (p) => headMap(p).add(HC) });
for (const [, x] of SIDES) {
  onFace("Eye", x * 0.064, 1.232, [0.023, 0.036, 0.008], 0.001, x * 0.04);           // 大きな黒目(縦長のだ円)
  onFace("EyeHi", x * 0.058, 1.248, [0.0075, 0.009, 0.004], -0.0055);                // 黒目の小さなハイライト
  onFace("Eye", x * 0.083, 1.262, [0.022, 0.0042, 0.006], 0.0005, x * 0.32);         // 上まつ毛(目尻が少し上がる)
  onFace("Brow", x * 0.066, 1.296, [0.028, 0.0038, 0.005], 0, x * 0.1);              // 細い眉
  ellipsoid("Body", "Head", [x * 0.13, 1.235, -0.01], [0.011, 0.028, 0.02], [0, x * 0.3, 0], [18, 14]); // 耳
}
onFace("Body", 0, 1.175, [0.009, 0.011, 0.009], 0.005);                              // 小さな鼻

/* ======================= 首・胴(Neck / Chest / Spine / Hips) ======================= */
capsule("Body", "Neck", [0, 1.05, -0.006], [0, 1.18, -0.006], 0.031, 0.029);
// 胸のパーツ(短いトップスのような分割パーツ。下端は腹部より少し張り出す)
loft("Body", "Chest", [
  [1.112, 0.04, 0.035, -0.006], [1.104, 0.085, 0.055, -0.004], [1.09, 0.112, 0.064, 0], [1.065, 0.12, 0.07, 0.004],
  [1.03, 0.125, 0.076, 0.008], [0.995, 0.115, 0.075, 0.01], [0.965, 0.1, 0.07, 0.008], [0.945, 0.098, 0.066, 0.006], [0.935, 0.09, 0.06, 0.005],
], 44);
for (const x of [-1, 1]) ellipsoid("Body", "Chest", [x * 0.046, 1.012, 0.046], [0.056, 0.042, 0.034], [0, x * 0.25, 0]);   // 胸のふくらみ
// 腹部(細いくびれと腹筋)
loft("Body", "Spine", [[0.952, 0.08, 0.054, 0.004], [0.93, 0.078, 0.056, 0.004], [0.89, 0.072, 0.054, 0.004], [0.85, 0.08, 0.056, 0.002], [0.828, 0.09, 0.06, 0]], 40);
for (const y of [0.916, 0.888, 0.86]) for (const x of [-1, 1]) ellipsoid("Body", "Spine", [x * 0.019, y, 0.043], [0.017, 0.012, 0.01], null, [14, 10]);
// 骨盤(ショーツ型のパーツ)
loft("Body", "Hips", [
  [0.838, 0.09, 0.062, 0], [0.82, 0.112, 0.07, 0], [0.79, 0.135, 0.078, -0.002], [0.755, 0.155, 0.084, -0.004], [0.725, 0.152, 0.082, -0.004],
  [0.7, 0.128, 0.074, -0.002], [0.682, 0.09, 0.062, 0], [0.668, 0.045, 0.04, 0], [0.66, 0.012, 0.012, 0],
], 44);

for (const x of [-1, 1]) ellipsoid("Body", "Hips", [x * 0.058, 0.728, -0.042], [0.072, 0.072, 0.058]);     // お尻の丸み

/* ======================= 腕(Tポーズ。手のひらは下向き) ======================= */
for (const [s, x] of SIDES) {
  ellipsoid("Body", s + "UpperArm", [x * 0.158, 1.05, 0], [0.048, 0.046, 0.047]);                           // 肩の球関節
  capsule("Body", s + "UpperArm", [x * 0.175, 1.05, 0], [x * 0.255, 1.05, 0], 0.048, 0.042);               // 上腕
  ellipsoid("Body", s + "UpperArm", [x * 0.192, 1.056, 0.0], [0.04, 0.05, 0.05]);                         // 肩まわりのふくらみ
  ellipsoid("Body", s + "Forearm", [x * 0.276, 1.05, 0], [0.028, 0.038, 0.038], null, [20, 14]);             // ひじ関節
  capsule("Body", s + "Forearm", [x * 0.298, 1.05, 0], [x * 0.43, 1.05, 0], 0.047, 0.037);                   // 前腕
  ellipsoid("Body", s + "Hand", [x * 0.452, 1.05, 0], [0.024, 0.029, 0.031], null, [16, 12]);               // 手首
  ellipsoid("Body", s + "Hand", [x * 0.52, 1.048, 0.004], [0.078, 0.024, 0.047]);                          // ミトン型の手
  ellipsoid("Body", s + "Hand", [x * 0.592, 1.046, 0.004], [0.034, 0.016, 0.038], null, [18, 12]);           // 指先(平たく細る)
  capsule("Body", s + "Hand", [x * 0.48, 1.044, 0.04], [x * 0.525, 1.04, 0.068], 0.016, 0.013, 14);        // 親指
}

/* ======================= 脚 ======================= */
for (const [s, x] of SIDES) {
  ellipsoid("Body", s + "UpperLeg", [x * 0.086, 0.712, 0], [0.08, 0.076, 0.08]);                           // 股関節
  capsule("Body", s + "UpperLeg", [x * 0.09, 0.69, 0], [x * 0.1, 0.535, 0.004], 0.088, 0.056);                 // 太もも
  ellipsoid("Body", s + "UpperLeg", [x * 0.097, 0.625, 0.02], [0.07, 0.09, 0.062]);                       // 太ももの前のふくらみ
  ellipsoid("Body", s + "LowerLeg", [x * 0.1, 0.498, 0], [0.05, 0.052, 0.05], null, [20, 14]);             // ひざ関節
  ellipsoid("Body", s + "LowerLeg", [x * 0.1, 0.5, 0.04], [0.046, 0.054, 0.026], null, [20, 14]);         // ひざ当て
  capsule("Body", s + "LowerLeg", [x * 0.1, 0.47, 0], [x * 0.1, 0.21, 0.004], 0.052, 0.04);                // すね
  ellipsoid("Body", s + "LowerLeg", [x * 0.1, 0.4, -0.016], [0.054, 0.075, 0.052]);                         // ふくらはぎ
  // ブーツ(太い筒と、つま先が丸く張り出した靴)
  capsule("Body", s + "Foot", [x * 0.1, 0.2, 0], [x * 0.1, 0.07, 0.006], 0.064, 0.066);
  ellipsoid("Body", s + "Foot", [x * 0.1, 0.203, 0], [0.067, 0.013, 0.067], null, [24, 10]);                // 筒の上端のふち
  ellipsoid("Body", s + "Foot", [x * 0.1, 0.062, 0.05], [0.07, 0.064, 0.122]);
  ellipsoid("Body", s + "Foot", [x * 0.1, 0.054, 0.125], [0.066, 0.054, 0.068]);                               // つま先
  ellipsoid("Sole", s + "Foot", [x * 0.1, 0.011, 0.052], [0.074, 0.011, 0.142]);                            // 靴底
}

/* ---------------- 組み立て(パーツごとに1本のボーンへ100%スキニング) ---------------- */
function build() {
  const boneIdx = {}; BONES.forEach(([n], i) => (boneIdx[n] = i));
  const matOrder = []; prims.forEach((p) => { if (!matOrder.includes(p.mat)) matOrder.push(p.mat); });
  const P = [], N = [], SI = [], SW = [], IDX = [], groups = [];
  let vbase = 0;
  for (const m of matOrder) {
    const g0 = IDX.length;
    for (const pr of prims) {
      if (pr.mat !== m) continue;
      const src = pr.tpl.attributes.position, pos = new Float32Array(src.count * 3), q = new V3();
      for (let i = 0; i < src.count; i++) { q.fromBufferAttribute(src, i); const w = pr.map(q.clone()); pos[i * 3] = w.x; pos[i * 3 + 1] = w.y; pos[i * 3 + 2] = w.z; }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setIndex(pr.tpl.index.clone()); g.computeVertexNormals();
      const nrm = g.attributes.normal.array, idx = pr.tpl.index.array, n = src.count;
      for (let k = 0; k < n * 3; k++) { P.push(pos[k]); N.push(nrm[k]); }
      for (let k = 0; k < n; k++) { SI.push(boneIdx[pr.bone], 0, 0, 0); SW.push(1, 0, 0, 0); }
      for (let k = 0; k < idx.length; k++) IDX.push(idx[k] + vbase);
      vbase += n;
    }
    groups.push([g0, IDX.length - g0, groups.length]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(SI, 4));
  geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(SW, 4));
  geo.setIndex(IDX);
  groups.forEach(([s, c, mi]) => geo.addGroup(s, c, mi));

  const bones = {}, list = [];
  for (const [name, parent, pos] of BONES) {
    const b = new THREE.Bone(); b.name = name;
    const p = new V3(...pos);
    if (parent) { b.position.copy(p.sub(new V3(...BONES.find((x) => x[0] === parent)[2]))); bones[parent].add(b); } else b.position.copy(p);
    bones[name] = b; list.push(b);
  }
  const root = new THREE.Group(); root.name = "Doll";
  root.add(list[0]); root.updateMatrixWorld(true);
  const materials = matOrder.map((m) => new THREE.MeshStandardMaterial(Object.assign({ name: m, metalness: 0 }, MATS[m])));
  const mesh = new THREE.SkinnedMesh(geo, materials); mesh.name = "Doll_Body";
  root.add(mesh);
  mesh.bind(new THREE.Skeleton(list), new THREE.Matrix4());
  return { root, vertices: vbase, triangles: IDX.length / 3 };
}

window.buildDoll = async () => {
  const { root, vertices, triangles } = build();
  const buf = await new Promise((res, rej) => new GLTFExporter().parse(root, res, rej, { binary: true }));
  let bin = ""; const u8 = new Uint8Array(buf);
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return { b64: btoa(bin), vertices, triangles, bones: BONES.length };
};
window.dollReady = true;
