// HUMAN RIG LAB — procedural human body modeling + automatic rigging (Three.js)
import * as THREE from 'three';
import { OrbitControls } from './vendor/jsm/controls/OrbitControls.js';
import { TransformControls } from './vendor/jsm/controls/TransformControls.js';
import { GLTFExporter } from './vendor/jsm/exporters/GLTFExporter.js';

// =====================================================================
//  RENDERER / SCENE
// =====================================================================
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#151923');
scene.fog = new THREE.Fog('#151923', 6, 14);
const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 50);
camera.position.set(1.6, 1.35, 3.6);
const orbit = new OrbitControls(camera, canvas);
orbit.target.set(0, 0.95, 0);
orbit.enableDamping = true;
orbit.minDistance = 0.6; orbit.maxDistance = 9;

scene.add(new THREE.HemisphereLight('#cfd8ff', '#3a2e2a', 0.9));
const key = new THREE.DirectionalLight('#fff3e6', 2.4);
key.position.set(2.2, 4, 2.6); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -1.5, right: 1.5, top: 2.4, bottom: -0.4, near: 0.5, far: 10 });
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
scene.add(key);
const rim = new THREE.DirectionalLight('#7fd4ff', 1.2); rim.position.set(-2.5, 2.5, -2.5); scene.add(rim);

// floor
const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 64), new THREE.MeshStandardMaterial({ color: '#1d2230', roughness: 0.95 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const grid = new THREE.PolarGridHelper(3, 12, 6, 64, '#2f3649', '#252b3a'); grid.position.y = 0.001; scene.add(grid);

function resize() {
  const v = document.getElementById('view');
  const w = v.clientWidth, h = v.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(document.getElementById('view'));

// =====================================================================
//  SIGNED DISTANCE PRIMITIVES
// =====================================================================
function ellipsoid(c, r, bone) {
  const [cx, cy, cz] = c, [rx, ry, rz] = r;
  const m = Math.max(rx, ry, rz);
  return {
    bone, kind: 'e', c, r, aabb: [cx - rx, cy - ry, cz - rz, cx + rx, cy + ry, cz + rz],
    f(px, py, pz) {
      const x = (px - cx) / rx, y = (py - cy) / ry, z = (pz - cz) / rz;
      const k0 = Math.sqrt(x * x + y * y + z * z);
      const x1 = x / rx, y1 = y / ry, z1 = z / rz;
      const k1 = Math.sqrt(x1 * x1 + y1 * y1 + z1 * z1);
      return k1 < 1e-9 ? -m : k0 * (k0 - 1) / k1;
    },
  };
}
// iq's round cone between two points
function cone(a, b, r1, r2, bone) {
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const l2 = bax * bax + bay * bay + baz * baz, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  const rm = Math.max(r1, r2);
  return {
    bone, kind: 'c', a, b, r1, r2, aabb: [Math.min(a[0], b[0]) - rm, Math.min(a[1], b[1]) - rm, Math.min(a[2], b[2]) - rm, Math.max(a[0], b[0]) + rm, Math.max(a[1], b[1]) + rm, Math.max(a[2], b[2]) + rm],
    f(px, py, pz) {
      const pax = px - a[0], pay = py - a[1], paz = pz - a[2];
      const y = pax * bax + pay * bay + paz * baz, z = y - l2;
      const qx = pax * l2 - bax * y, qy = pay * l2 - bay * y, qz = paz * l2 - baz * y;
      const x2 = qx * qx + qy * qy + qz * qz, y2 = y * y * l2, z2 = z * z * l2;
      const k = Math.sign(rr) * rr * rr * x2;
      if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
      if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
      return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
    },
  };
}
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// =====================================================================
//  BODY DEFINITION (proportions -> joints + shape primitives)
// =====================================================================
const BONES = [
  ['hips', null], ['spine', 'hips'], ['chest', 'spine'], ['neck', 'chest'], ['head', 'neck'],
  ['clavicle_L', 'chest'], ['upperArm_L', 'clavicle_L'], ['foreArm_L', 'upperArm_L'], ['hand_L', 'foreArm_L'],
  ['clavicle_R', 'chest'], ['upperArm_R', 'clavicle_R'], ['foreArm_R', 'upperArm_R'], ['hand_R', 'foreArm_R'],
  ['thigh_L', 'hips'], ['shin_L', 'thigh_L'], ['foot_L', 'shin_L'], ['toes_L', 'foot_L'],
  ['thigh_R', 'hips'], ['shin_R', 'thigh_R'], ['foot_R', 'shin_R'], ['toes_R', 'foot_R'],
];
const BI = Object.fromEntries(BONES.map(([n], i) => [n, i]));

const params = { height: 175, muscle: 0.45, fat: 0.25, fem: 0.2, shoulders: 1.0, legs: 1.0, head: 1.0, hair: 'short', skin: 1, outfit: 'sport' };

function defineBody(P) {
  const s = P.height / 175, m = P.muscle, f = P.fat, g = P.fem, Lr = P.legs, sw = P.shoulders, hs = P.head;
  const ankleY = 0.085 * s, kneeY = ankleY + 0.415 * s * Lr, hipJY = kneeY + 0.42 * s * Lr;
  const off = hipJY - 0.92 * s;
  const U = y => y * s + off;
  const hipHalf = (0.088 + 0.014 * g + 0.01 * f) * s;
  const shHalf = (0.172 + 0.02 * m - 0.014 * g) * s * sw;
  const J = {};
  J.hips = [0, U(0.97), 0];
  J.spine = [0, U(1.07), -0.012 * s];
  J.chest = [0, U(1.22), -0.012 * s];
  J.neck = [0, U(1.455), -0.018 * s];
  J.head = [0, U(1.565), -0.004 * s];
  const arm = 0.73; // A-pose angle from vertical (rad)
  for (const [S, sx] of [['L', 1], ['R', -1]]) {
    const dA = [sx * Math.sin(arm), -Math.cos(arm), 0];
    J['clavicle_' + S] = [sx * 0.025 * s, U(1.43), 0];
    J['upperArm_' + S] = [sx * shHalf, U(1.415), -0.012 * s];
    J['foreArm_' + S] = add(J['upperArm_' + S], mul(dA, 0.285 * s));
    J['hand_' + S] = add(J['foreArm_' + S], mul(dA, 0.255 * s));
    J['thigh_' + S] = [sx * hipHalf, hipJY, 0];
    J['shin_' + S] = [sx * (hipHalf * 0.92 + 0.004 * s), kneeY, 0.008 * s];
    J['foot_' + S] = [sx * (hipHalf * 0.92 + 0.008 * s), ankleY, -0.028 * s];
    J['toes_' + S] = [sx * (hipHalf * 0.92 + 0.014 * s), 0.024 * s, -0.028 * s + 0.152 * s];
  }

  const Pr = [];
  const E = (c, r, b) => Pr.push(ellipsoid(c, mul(r, s), b));
  const C = (a, b2, r1, r2, b) => Pr.push(cone(a, b2, r1 * s, r2 * s, b));
  const u = (x, y, z) => [x * s, U(y), z * s];
  // torso
  E(u(0, 0.955, -0.008), [0.148 + 0.035 * g + 0.028 * f, 0.105 + 0.01 * f, 0.088 + 0.026 * f], 'hips');
  for (const sx of [1, -1]) E(u(sx * 0.068, 0.915, -0.05), [0.082 + 0.012 * g + 0.016 * f, 0.088, 0.07 + 0.012 * g + 0.022 * f], 'hips');
  E(u(0, 0.885, 0.004), [0.085, 0.06, 0.07], 'hips');
  E(u(0, 1.1, -0.004 + 0.02 * f), [0.124 - 0.016 * g + 0.045 * f, 0.12, 0.082 + 0.05 * f], 'spine');
  E(u(0, 1.28, -0.012), [0.138 + 0.025 * m - 0.012 * g + 0.02 * f, 0.165, 0.1 + 0.012 * m + 0.015 * f], 'chest');
  for (const sx of [1, -1]) {
    E(u(sx * 0.062, 1.312, 0.05 + 0.01 * m), [0.064 + 0.012 * m, 0.046, 0.032 + 0.024 * m], 'chest');
    if (g > 0.15) E(u(sx * 0.074, 1.27, 0.068), [0.058 * g + 0.01 * f, 0.054 * g + 0.008 * f, 0.044 * g + 0.01 * f], 'chest');
    E(u(sx * 0.1, 1.24, -0.03), [0.055 + 0.03 * m, 0.11, 0.07], 'chest');
    // trapezius toward shoulder
    C(u(0, 1.44, -0.035), [sx * shHalf * 0.82, U(1.422), -0.02 * s], 0.05 + 0.022 * m, 0.04 + 0.01 * m, sx > 0 ? 'clavicle_L' : 'clavicle_R');
    // collar bone
    C(u(sx * 0.02, 1.435, 0.022), [sx * shHalf, U(1.428), 0], 0.024, 0.028, sx > 0 ? 'clavicle_L' : 'clavicle_R');
  }
  // neck & head
  C(u(0, 1.43, -0.022), u(0, 1.585, -0.006), 0.057 + 0.016 * m + 0.01 * f, 0.047, 'neck');
  const hc = U(1.665);
  const H = (x, y, z) => [x * s * hs, hc + (y - 1.665) * s * hs, z * s * hs];
  const EH = (c, r) => Pr.push(ellipsoid(c, mul(r, s * hs), 'head'));
  EH(H(0, 1.665, -0.01), [0.076, 0.1, 0.093]);
  EH(H(0, 1.62, 0.016), [0.06, 0.07, 0.064]);
  EH(H(0, 1.574, 0.052), [0.031, 0.024, 0.03]);
  // brows, cheekbones, nose, lips
  for (const sx of [1, -1]) {
    EH(H(sx * 0.031, 1.689, 0.072), [0.027, 0.009, 0.014]);
    EH(H(sx * 0.043, 1.638, 0.066), [0.022, 0.016, 0.02]);
    EH(H(sx * 0.0105, 1.625, 0.093), [0.0075, 0.0062, 0.0068]);
  }
  Pr.push(cone(H(0, 1.674, 0.084), H(0, 1.634, 0.102), 0.0068 * s * hs, 0.0085 * s * hs, 'head'));
  EH(H(0, 1.63, 0.101), [0.0098, 0.0092, 0.0092]);
  EH(H(0, 1.6045, 0.082), [0.019, 0.0055, 0.007]);
  EH(H(0, 1.594, 0.08), [0.017, 0.0058, 0.007]);
  for (const sx of [1, -1]) EH(H(sx * 0.077, 1.655, -0.008), [0.012, 0.028, 0.018]);
  // arms
  for (const [S, sx] of [['L', 1], ['R', -1]]) {
    const sh = J['upperArm_' + S], el = J['foreArm_' + S], wr = J['hand_' + S];
    const dA = [sx * Math.sin(arm), -Math.cos(arm), 0];
    E(add(add(sh, mul(dA, 0.035 * s)), [sx * 0.012 * s, 0, 0]), [0.054 + 0.02 * m + 0.01 * f, 0.062, 0.054 + 0.015 * m], 'upperArm_' + S);
    C(sh, el, 0.046 + 0.013 * m + 0.016 * f, 0.035 + 0.006 * m + 0.006 * f, 'upperArm_' + S);
    C(el, wr, 0.037 + 0.009 * m + 0.007 * f, 0.026, 'foreArm_' + S);
    for (const dz of [-0.02, 0, 0.02]) C(add(wr, [0, 0, dz * s]), add(add(wr, mul(dA, 0.08 * s)), [0, 0, dz * 1.15 * s]), 0.017, 0.018, 'hand_' + S);
    const kn = add(wr, mul(dA, 0.088 * s));
    [[-0.026, 0.06], [-0.009, 0.072], [0.009, 0.068], [0.026, 0.055]].forEach(([dz, len]) => {
      C(add(kn, [0, 0, dz * s]), add(add(kn, mul(dA, len * s)), [0, 0, dz * 1.1 * s]), 0.0105, 0.0085, 'hand_' + S);
    });
    const ta = add(add(wr, mul(dA, 0.02 * s)), [0, 0, 0.026 * s]);
    C(ta, add(ta, add(mul(dA, 0.045 * s), [0, 0, 0.032 * s])), 0.013, 0.0105, 'hand_' + S);
    // legs
    const hp = J['thigh_' + S], kn2 = J['shin_' + S], an = J['foot_' + S], to = J['toes_' + S];
    C(add(hp, [0, 0.03 * s, 0]), kn2, 0.084 + 0.02 * m + 0.032 * f + 0.012 * g, 0.057 + 0.008 * m + 0.006 * f, 'thigh_' + S);
    E(add(lerp3(hp, kn2, 0.42), [0, 0, 0.022 * s]), [0.062 + 0.02 * m + 0.012 * f, 0.15, 0.058 + 0.016 * m + 0.01 * f], 'thigh_' + S);
    E(add(kn2, [0, 0, 0.034 * s]), [0.038, 0.044, 0.03], 'shin_' + S);
    C(kn2, an, 0.05 + 0.006 * m + 0.006 * f, 0.033, 'shin_' + S);
    E(add(lerp3(kn2, an, 0.27), [0, 0, -0.028 * s]), [0.048 + 0.012 * m + 0.01 * f, 0.1, 0.048 + 0.012 * m + 0.008 * f], 'shin_' + S);
    const heel = [an[0], 0.038 * s, an[2] - 0.035 * s];
    const ball = [to[0], 0.03 * s, to[2]];
    C(heel, ball, 0.038, 0.034, 'foot_' + S);
    E([an[0] + sx * 0.002, 0.045 * s, an[2] + 0.04 * s], [0.042, 0.04, 0.085], 'foot_' + S);
    C(ball, [ball[0] + sx * 0.006 * s, 0.024 * s, ball[2] + 0.058 * s], 0.032, 0.021, 'toes_' + S);
  }
  // hair (separate rigid mesh)
  const hair = [];
  if (P.hair !== 'none') {
    const cap = ellipsoid(H(0, 1.672, -0.014), mul([0.083, 0.106, 0.1], s * hs), 'head');
    const n = new THREE.Vector3(0, -0.55, 0.84).normalize();
    const p0 = H(0, 1.695, 0.03);
    hair.push({
      bone: 'head', aabb: cap.aabb,
      f(px, py, pz) {
        const d = cap.f(px, py, pz);
        const plane = (px - p0[0]) * n.x + (py - p0[1]) * n.y + (pz - p0[2]) * n.z;
        const low = H(0, 1.6, 0)[1] - py; // nothing below the ears
        return Math.max(d, plane, low);
      },
    });
    if (P.hair === 'tail') {
      hair.push(ellipsoid(H(0, 1.69, -0.105), mul([0.03, 0.03, 0.03], s * hs), 'head'));
      hair.push(cone(H(0, 1.68, -0.12), H(0, 1.48, -0.13), 0.026 * s * hs, 0.012 * s * hs, 'head'));
    }
  }
  return { J, prims: Pr, hair, s };
}

// =====================================================================
//  MESHING: exponential smooth union + Surface Nets
// =====================================================================
function polygonize(prims, cell, k) {
  const margin = 6 * k;
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const p of prims) for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], p.aabb[i]); mx[i] = Math.max(mx[i], p.aabb[i + 3]); }
  mn = mn.map(v => v - margin - 2 * cell); mx = mx.map(v => v + margin + 2 * cell);
  const nx = Math.ceil((mx[0] - mn[0]) / cell) + 1, ny = Math.ceil((mx[1] - mn[1]) / cell) + 1, nz = Math.ceil((mx[2] - mn[2]) / cell) + 1;
  const N = nx * ny * nz, sum = new Float32Array(N);
  const sxy = nx * ny;
  for (const p of prims) {
    const i0 = Math.max(0, Math.floor((p.aabb[0] - margin - mn[0]) / cell)), i1 = Math.min(nx - 1, Math.ceil((p.aabb[3] + margin - mn[0]) / cell));
    const j0 = Math.max(0, Math.floor((p.aabb[1] - margin - mn[1]) / cell)), j1 = Math.min(ny - 1, Math.ceil((p.aabb[4] + margin - mn[1]) / cell));
    const k0 = Math.max(0, Math.floor((p.aabb[2] - margin - mn[2]) / cell)), k1 = Math.min(nz - 1, Math.ceil((p.aabb[5] + margin - mn[2]) / cell));
    for (let kz = k0; kz <= k1; kz++) {
      const z = mn[2] + kz * cell;
      for (let j = j0; j <= j1; j++) {
        const y = mn[1] + j * cell, base = kz * sxy + j * nx;
        for (let i = i0; i <= i1; i++) {
          const d = p.f(mn[0] + i * cell, y, z);
          if (d < margin) sum[base + i] += Math.exp(-d / k);
        }
      }
    }
  }
  const F = new Float32Array(N);
  for (let i = 0; i < N; i++) F[i] = sum[i] > 0 ? -k * Math.log(sum[i]) : margin;
  // ---- surface nets ----
  const vid = new Int32Array(N).fill(-1);
  const pos = [];
  const cornerOff = [];
  for (let c = 0; c < 8; c++) cornerOff.push([c & 1, (c >> 1) & 1, (c >> 2) & 1]);
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const v = new Float32Array(8);
  for (let kz = 0; kz < nz - 1; kz++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) {
      const o = cornerOff[c];
      v[c] = F[(kz + o[2]) * sxy + (j + o[1]) * nx + i + o[0]];
      if (v[c] < 0) mask |= 1 << c;
    }
    if (mask === 0 || mask === 255) continue;
    let ax = 0, ay = 0, az = 0, n = 0;
    for (const [a, b] of edges) {
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]), oa = cornerOff[a], ob = cornerOff[b];
      ax += oa[0] + (ob[0] - oa[0]) * t; ay += oa[1] + (ob[1] - oa[1]) * t; az += oa[2] + (ob[2] - oa[2]) * t; n++;
    }
    vid[kz * sxy + j * nx + i] = pos.length / 3;
    pos.push(mn[0] + (i + ax / n) * cell, mn[1] + (j + ay / n) * cell, mn[2] + (kz + az / n) * cell);
  }
  const idx = [];
  const quad = (a, b, c, d, axis, outward) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    // winding comes from grid topology (a,b,c,d always circle +axis), never from
    // the vertex positions, which can be skewed enough to flip a geometric test.
    // Split along the shorter diagonal for nicer triangles.
    const d2 = (p, q) => { const x = pos[p * 3] - pos[q * 3], y = pos[p * 3 + 1] - pos[q * 3 + 1], z = pos[p * 3 + 2] - pos[q * 3 + 2]; return x * x + y * y + z * z; };
    if (d2(a, c) <= d2(b, d)) { if (outward) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c); }
    else { if (outward) idx.push(a, b, d, b, c, d); else idx.push(a, d, b, b, d, c); }
  };
  for (let kz = 1; kz < nz - 1; kz++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const g = kz * sxy + j * nx + i, f0 = F[g] < 0;
    if (f0 !== (F[g + 1] < 0)) quad(vid[g], vid[g - nx], vid[g - nx - sxy], vid[g - sxy], 0, f0);
    if (f0 !== (F[g + nx] < 0)) quad(vid[g], vid[g - sxy], vid[g - 1 - sxy], vid[g - 1], 1, f0);
    if (f0 !== (F[g + sxy] < 0)) quad(vid[g], vid[g - 1], vid[g - 1 - nx], vid[g - nx], 2, f0);
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}

function smoothPositions(pos, idx, iters, lam) {
  const nv = pos.length / 3;
  const nb = buildAdjacency(nv, idx);
  const tmp = new Float32Array(pos.length);
  for (let it = 0; it < iters; it++) {
    for (let v = 0; v < nv; v++) {
      let x = 0, y = 0, z = 0; const s = nb.start[v], e = nb.start[v + 1];
      for (let q = s; q < e; q++) { const w = nb.list[q]; x += pos[w * 3]; y += pos[w * 3 + 1]; z += pos[w * 3 + 2]; }
      const n = e - s || 1;
      tmp[v * 3] = pos[v * 3] + lam * (x / n - pos[v * 3]); tmp[v * 3 + 1] = pos[v * 3 + 1] + lam * (y / n - pos[v * 3 + 1]); tmp[v * 3 + 2] = pos[v * 3 + 2] + lam * (z / n - pos[v * 3 + 2]);
    }
    pos.set(tmp);
  }
  return nb;
}
function buildAdjacency(nv, idx) {
  const deg = new Uint32Array(nv + 1);
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { deg[idx[t + e]] += 2; }
  const start = new Uint32Array(nv + 1);
  for (let v = 0; v < nv; v++) start[v + 1] = start[v] + deg[v];
  const fill = start.slice(0, nv), list = new Uint32Array(start[nv]);
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = idx[t + e], b = idx[t + (e + 1) % 3], c = idx[t + (e + 2) % 3];
    list[fill[a]++] = b; list[fill[a]++] = c;
  }
  return { start, list };
}

// =====================================================================
//  AUTO SKIN WEIGHTS
// =====================================================================
function computeWeights(pos, prims, nb, kw) {
  const nv = pos.length / 3, NB = BONES.length;
  const W = new Float32Array(nv * NB);
  const pad = 0.06;
  for (let v = 0; v < nv; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    let dmin = 1e9; const ds = [];
    for (const p of prims) {
      const a = p.aabb;
      if (x < a[0] - pad || x > a[3] + pad || y < a[1] - pad || y > a[4] + pad || z < a[2] - pad || z > a[5] + pad) continue;
      const d = p.f(x, y, z); ds.push([p, d]); if (d < dmin) dmin = d;
    }
    for (const [p, d] of ds) W[v * NB + BI[p.bone]] += Math.exp(-(d - dmin) / kw);
  }
  // normalise, then diffuse over the mesh graph to soften seams
  const norm = () => { for (let v = 0; v < nv; v++) { let s = 0; for (let b = 0; b < NB; b++) s += W[v * NB + b]; if (s > 0) for (let b = 0; b < NB; b++) W[v * NB + b] /= s; } };
  norm();
  const T = new Float32Array(W.length);
  for (let it = 0; it < 6; it++) {
    for (let v = 0; v < nv; v++) {
      const s = nb.start[v], e = nb.start[v + 1], n = e - s || 1;
      for (let b = 0; b < NB; b++) {
        let acc = 0; for (let q = s; q < e; q++) acc += W[nb.list[q] * NB + b];
        T[v * NB + b] = 0.5 * W[v * NB + b] + 0.5 * acc / n;
      }
    }
    W.set(T);
  }
  // keep the 4 strongest influences
  const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4);
  for (let v = 0; v < nv; v++) {
    const best = [];
    for (let b = 0; b < NB; b++) { const w = W[v * NB + b]; if (w > 1e-4) best.push([w, b]); }
    best.sort((p, q) => q[0] - p[0]);
    let s = 0; for (let i = 0; i < 4 && i < best.length; i++) s += best[i][0];
    for (let i = 0; i < 4; i++) { if (i < best.length) { si[v * 4 + i] = best[i][1]; sw[v * 4 + i] = best[i][0] / s; } }
  }
  return { si, sw };
}

// =====================================================================
//  BUILD CHARACTER
// =====================================================================
const SKINS = ['#f3cfb0', '#e3b08a', '#c98d64', '#9c6646', '#6f452f', '#4b2e22'];
const HAIR_COL = '#231a16';
const OUTFIT = { top: '#ff6b5a', bottom: '#2a3040', shoe: '#f0f2f7' };

let rig = null; // { group, mesh, bones, skeleton, J, colors, ... }
const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0, vertexColors: true });
const weightMat = new THREE.MeshLambertMaterial({ vertexColors: true });

function buildCharacter() {
  const t0 = performance.now();
  const { J, prims, hair, s } = defineBody(params);
  const cell = 0.0075 * s, k = 0.011 * s;
  const geo = polygonize(prims, cell, k);
  const nb = smoothPositions(geo.pos, geo.idx, 2, 0.4);
  const { si, sw } = computeWeights(geo.pos, prims, nb, 0.016 * s);

  // bones
  const bones = BONES.map(([n]) => { const b = new THREE.Bone(); b.name = n; return b; });
  BONES.forEach(([n, p], i) => {
    const w = J[n];
    if (p) { const pw = J[p]; bones[i].position.set(w[0] - pw[0], w[1] - pw[1], w[2] - pw[2]); bones[BI[p]].add(bones[i]); }
    else bones[i].position.set(w[0], w[1], w[2]);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(geo.pos, 3));
  g.setIndex(new THREE.BufferAttribute(geo.idx, 1));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.computeVertexNormals();
  const nv = geo.pos.length / 3;
  const colors = new Float32Array(nv * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mesh = new THREE.SkinnedMesh(g, bodyMat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.add(bones[0]);
  mesh.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  mesh.bind(skeleton);
  mesh.frustumCulled = false;

  const group = new THREE.Group();
  group.add(mesh);
  // dominant bone per vertex (for outfit regions)
  const dom = new Uint8Array(nv);
  for (let v = 0; v < nv; v++) dom[v] = si[v * 4];

  // hair: rigid child of head bone
  const head = bones[BI.head];
  const headW = new THREE.Vector3(...J.head);
  let hairMesh = null;
  if (hair.length) {
    const hg = polygonize(hair, cell * 0.85, k * 0.8);
    smoothPositions(hg.pos, hg.idx, 2, 0.4);
    for (let i = 0; i < hg.pos.length; i += 3) { hg.pos[i] -= headW.x; hg.pos[i + 1] -= headW.y; hg.pos[i + 2] -= headW.z; }
    const hgeo = new THREE.BufferGeometry();
    hgeo.setAttribute('position', new THREE.BufferAttribute(hg.pos, 3)); hgeo.setIndex(new THREE.BufferAttribute(hg.idx, 1)); hgeo.computeVertexNormals();
    hairMesh = new THREE.Mesh(hgeo, new THREE.MeshStandardMaterial({ color: HAIR_COL, roughness: 0.55 }));
    hairMesh.castShadow = true; hairMesh.name = 'hair';
    head.add(hairMesh);
  }
  // eyes: find the face surface by marching the body field
  const field = (x, y, z) => { let sum = 0; for (const p of prims) { const d = p.f(x, y, z); if (d < 0.08) sum += Math.exp(-d / k); } return sum > 0 ? -k * Math.log(sum) : 1; };
  const eyeY = J.head[1] + 0.103 * s * params.head;
  for (const sx of [1, -1]) {
    const ex = sx * 0.031 * s * params.head;
    let z = 0.0; while (z < 0.25 && field(ex, eyeY, z) < 0) z += 0.001;
    const eye = new THREE.Group(); eye.name = 'eye';
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.0118 * s * params.head, 20, 14), new THREE.MeshStandardMaterial({ color: '#f4f2ee', roughness: 0.25 }));
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0068 * s * params.head, 16, 12), new THREE.MeshStandardMaterial({ color: '#2b1d14', roughness: 0.2 }));
    iris.position.z = 0.0085 * s * params.head;
    eye.add(white, iris);
    eye.position.set(ex - headW.x, eyeY - headW.y, z - 0.0105 * s * params.head - headW.z);
    head.add(eye);
  }

  rig = { group, mesh, bones, skeleton, J, colors, dom, nv, si, sw, hairMesh, ms: Math.round(performance.now() - t0), prims: prims.length + hair.length };
  paintColors();
  return rig;
}

function paintColors() {
  const c = new THREE.Color(SKINS[params.skin]).convertSRGBToLinear();
  const top = new THREE.Color(OUTFIT.top).convertSRGBToLinear(), bot = new THREE.Color(OUTFIT.bottom).convertSRGBToLinear(), shoe = new THREE.Color(OUTFIT.shoe).convertSRGBToLinear();
  const { colors, dom, nv, mesh } = rig;
  const pos = mesh.geometry.attributes.position.array;
  const kneeY = rig.J.shin_L[1], neckY = rig.J.neck[1];
  for (let v = 0; v < nv; v++) {
    let col = c;
    if (params.outfit === 'sport') {
      const b = BONES[dom[v]][0], y = pos[v * 3 + 1];
      if ((b === 'hips' || b.startsWith('thigh')) && y > kneeY + 0.13) col = bot;
      else if ((b === 'spine' || b === 'chest') && y < neckY - 0.03) col = top;
      else if (b.startsWith('foot') || b.startsWith('toes')) col = shoe;
    }
    colors[v * 3] = col.r; colors[v * 3 + 1] = col.g; colors[v * 3 + 2] = col.b;
  }
  mesh.geometry.attributes.color.needsUpdate = true;
}

function paintWeights(boneIdx) {
  const { colors, si, sw, nv, mesh } = rig;
  const stops = ['#1b2a6b', '#2d8cff', '#3bff9d', '#ffe14d', '#ff3b3b'].map(h => new THREE.Color(h).convertSRGBToLinear());
  for (let v = 0; v < nv; v++) {
    let w = 0; for (let i = 0; i < 4; i++) if (si[v * 4 + i] === boneIdx) w += sw[v * 4 + i];
    const t = Math.min(0.999, w) * (stops.length - 1), i0 = Math.floor(t), f = t - i0;
    const a = stops[i0], b = stops[i0 + 1];
    colors[v * 3] = a.r + (b.r - a.r) * f; colors[v * 3 + 1] = a.g + (b.g - a.g) * f; colors[v * 3 + 2] = a.b + (b.b - a.b) * f;
  }
  mesh.geometry.attributes.color.needsUpdate = true;
}

// =====================================================================
//  RIG HELPERS: markers, skeleton lines, IK targets, gizmo
// =====================================================================
const markerMat = new THREE.MeshBasicMaterial({ color: '#4fd1c5', depthTest: false, transparent: true, opacity: 0.9 });
const markerSelMat = new THREE.MeshBasicMaterial({ color: '#ff6b5a', depthTest: false });
const markerGeo = new THREE.SphereGeometry(0.018, 14, 10);
let markers = [], skelHelper = null;
const ikTargets = {};
const ikMat = new THREE.MeshBasicMaterial({ color: '#ffd23f', depthTest: false });
for (const n of ['hand_L', 'hand_R', 'foot_L', 'foot_R']) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), ikMat);
  m.renderOrder = 10; m.userData.ik = n; m.visible = false; scene.add(m); ikTargets[n] = m;
}
const tc = new TransformControls(camera, canvas);
tc.setSize(0.75);
tc.addEventListener('dragging-changed', e => { orbit.enabled = !e.value; });
scene.add(tc);

function attachHelpers() {
  markers = rig.bones.map(b => {
    const m = new THREE.Mesh(markerGeo, markerMat); m.renderOrder = 9; m.userData.bone = b; b.add(m); return m;
  });
  if (skelHelper) scene.remove(skelHelper);
  skelHelper = new THREE.SkeletonHelper(rig.mesh);
  skelHelper.material.depthTest = false; skelHelper.material.transparent = true; skelHelper.material.opacity = 0.85;
  skelHelper.renderOrder = 8;
  scene.add(skelHelper);
}

// =====================================================================
//  IK
// =====================================================================
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
function rotateBoneTo(bone, from, to) {
  if (from.lengthSq() < 1e-10 || to.lengthSq() < 1e-10) return;
  _q.setFromUnitVectors(from.clone().normalize(), to.clone().normalize());
  bone.getWorldQuaternion(_q2);
  const newWorld = _q.multiply(_q2);
  const pq = new THREE.Quaternion(); bone.parent.getWorldQuaternion(pq);
  bone.quaternion.copy(pq.invert().multiply(newWorld));
  bone.updateMatrixWorld(true);
}
function solveTwoBone(root, mid, end, target, pole) {
  root.getWorldPosition(_a); mid.getWorldPosition(_b); end.getWorldPosition(_c);
  const l1 = _a.distanceTo(_b), l2 = _b.distanceTo(_c);
  const toT = target.clone().sub(_a);
  const d = THREE.MathUtils.clamp(toT.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-4);
  const dir = toT.normalize();
  const perp = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir)));
  if (perp.lengthSq() < 1e-8) perp.set(0, 0, 1); perp.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const midNew = _a.clone().add(dir.clone().multiplyScalar(x)).add(perp.multiplyScalar(h));
  rotateBoneTo(root, _b.clone().sub(_a), midNew.clone().sub(_a));
  mid.getWorldPosition(_b); end.getWorldPosition(_c);
  const goal = _a.clone().add(dir.clone().multiplyScalar(d));
  rotateBoneTo(mid, _c.clone().sub(_b), goal.sub(_b));
}
function flattenFoot(foot, yaw) {
  const pq = new THREE.Quaternion(); foot.parent.getWorldQuaternion(pq);
  const want = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw || 0);
  foot.quaternion.copy(pq.invert().multiply(want));
  foot.updateMatrixWorld(true);
}
const B = n => rig.bones[BI[n]];
function solveLegs(targets, yaws) {
  const hq = new THREE.Quaternion(); B('hips').getWorldQuaternion(hq);
  for (const S of ['L', 'R']) {
    const pole = new THREE.Vector3(0, 0, 1).applyQuaternion(hq);
    solveTwoBone(B('thigh_' + S), B('shin_' + S), B('foot_' + S), targets[S], pole);
    flattenFoot(B('foot_' + S), yaws ? yaws[S] : 0);
  }
}
function solveArms(targets) {
  const cq = new THREE.Quaternion(); B('chest').getWorldQuaternion(cq);
  for (const S of ['L', 'R']) {
    const pole = new THREE.Vector3(S === 'L' ? 0.3 : -0.3, -0.4, -1).normalize().applyQuaternion(cq);
    solveTwoBone(B('upperArm_' + S), B('foreArm_' + S), B('hand_' + S), targets[S], pole);
  }
}

// =====================================================================
//  ANIMATION CLIPS (procedural)
// =====================================================================
const TAU = Math.PI * 2;
const E = new THREE.Euler();
function setRot(name, x, y, z) { E.set(x, y, z, 'XYZ'); B(name).quaternion.setFromEuler(E); }
function sym(name, x, y, z, side) { // define for left; mirror for right
  if (!side || side === 'L') setRot(name + '_L', x, y, z);
  if (!side || side === 'R') setRot(name + '_R', x, -y, -z);
}
function restPose() { for (const b of rig.bones) b.quaternion.identity(); const h = rig.J.hips; B('hips').position.set(h[0], h[1], h[2]); }
const CLIPS = {
  idle: { name: '待機', lock: true, f(t) {
    const br = Math.sin(TAU * t / 3.6);
    B('hips').position.x += 0.012 * Math.sin(TAU * t / 6);
    setRot('spine', 0.02 * br, 0, 0.015 * Math.sin(TAU * t / 6)); setRot('chest', -0.03 * br, 0, 0);
    setRot('head', 0.04, 0.25 * Math.sin(TAU * t / 8), 0);
    sym('upperArm', 0.05, 0, -0.58 + 0.02 * br); sym('foreArm', -0.18, 0, 0); sym('hand', 0, 0, -0.1);
  } },
  walk: { name: '歩く', lock: false, f(t) {
    const ph = TAU * t / 1.1, sn = Math.sin(ph), cs = Math.cos(ph);
    B('hips').position.y -= 0.022 * sn * sn;
    setRot('hips', 0, 0.12 * sn, 0.03 * cs); setRot('spine', 0.04, -0.08 * sn, 0); setRot('chest', 0.02, -0.08 * sn, 0);
    setRot('thigh_L', -0.45 * sn, 0, 0); setRot('thigh_R', 0.45 * sn, 0, 0);
    setRot('shin_L', 0.08 + 0.85 * Math.max(0, cs) ** 1.4, 0, 0); setRot('shin_R', 0.08 + 0.85 * Math.max(0, -cs) ** 1.4, 0, 0);
    setRot('foot_L', -0.2 * sn, 0, 0); setRot('foot_R', 0.2 * sn, 0, 0);
    setRot('upperArm_L', 0.35 * sn, 0, -0.62); setRot('upperArm_R', -0.35 * sn, 0, 0.62);
    sym('foreArm', -0.3, 0, 0); setRot('head', -0.03, 0.06 * sn, 0);
  } },
  run: { name: '走る', lock: false, f(t) {
    const ph = TAU * t / 0.68, sn = Math.sin(ph), cs = Math.cos(ph);
    B('hips').position.y += -0.04 + 0.045 * Math.abs(cs);
    setRot('hips', 0, 0.16 * sn, 0); setRot('spine', 0.18, -0.12 * sn, 0); setRot('chest', 0.06, -0.1 * sn, 0); setRot('head', -0.18, 0, 0);
    setRot('thigh_L', -0.85 * sn - 0.15, 0, 0); setRot('thigh_R', 0.85 * sn - 0.15, 0, 0);
    setRot('shin_L', 0.3 + 1.4 * Math.max(0, cs), 0, 0); setRot('shin_R', 0.3 + 1.4 * Math.max(0, -cs), 0, 0);
    setRot('foot_L', -0.3 * sn, 0, 0); setRot('foot_R', 0.3 * sn, 0, 0);
    setRot('upperArm_L', 0.7 * sn, 0, -0.55); setRot('upperArm_R', -0.7 * sn, 0, 0.55);
    sym('foreArm', -1.45, 0, 0); sym('hand', 0, 0, -0.2);
  } },
  wave: { name: '手を振る', lock: true, f(t) {
    CLIPS.idle.f(t);
    setRot('upperArm_R', -0.15, 0.2, -1.95); setRot('foreArm_R', 0, 0, -0.35 + 0.45 * Math.sin(TAU * t * 1.5));
    setRot('hand_R', 0, 0, 0.2 * Math.sin(TAU * t * 1.5 - 0.6)); setRot('head', 0.05, -0.25, 0.08); setRot('chest', 0, -0.1, 0.06);
  } },
  squat: { name: 'スクワット', lock: true, f(t) {
    const k = (1 - Math.cos(TAU * t / 2.8)) / 2;
    B('hips').position.y -= 0.36 * rig.J.hips[1] / 0.97 * k;
    B('hips').position.z -= 0.08 * k;
    setRot('hips', 0.25 * k, 0, 0); setRot('spine', 0.25 * k, 0, 0); setRot('chest', 0.05 * k, 0, 0); setRot('head', -0.3 * k, 0, 0);
    sym('upperArm', -1.35 * k, 0, -0.6 + 0.45 * k); sym('foreArm', -0.1, 0, 0);
  } },
  fight: { name: 'ファイト', lock: true, feet: { L: [0.06, 0.2], R: [-0.08, -0.17] }, yaw: { L: -0.15, R: -0.75 }, f(t) {
    const bob = Math.sin(TAU * t * 2.2);
    B('hips').position.y -= 0.075 - 0.012 * bob;
    setRot('hips', 0.04, -0.4, 0); setRot('spine', 0.08, 0.08, 0); setRot('chest', 0.04, 0.06, 0); setRot('head', 0.06, 0.24, 0);
  }, arms(t) { // hand targets in the neck bone's frame (metres at 175cm); solved with two-bone IK
    const ph = (t % 2.4) - 1.5;
    const jab = ph > 0 && ph < 0.36 ? Math.sin(Math.PI * ph / 0.36) : 0;
    const ph2 = ((t + 1.2) % 2.4) - 1.5;
    const cross = ph2 > 0 && ph2 < 0.42 ? Math.sin(Math.PI * ph2 / 0.42) : 0;
    return { L: [0.11 - 0.05 * jab, 0.0 + 0.11 * jab, 0.28 + 0.28 * jab], R: [-0.12 + 0.1 * cross, 0.02 + 0.09 * cross, 0.19 + 0.35 * cross] };
  } },
  dance: { name: 'ダンス', lock: true, f(t) {
    const ph = TAU * t / 1.0, sn = Math.sin(ph);
    B('hips').position.x += 0.05 * sn; B('hips').position.y -= 0.05 + 0.04 * Math.abs(Math.sin(ph * 2));
    setRot('hips', 0, 0.2 * sn, 0.1 * sn); setRot('spine', 0, -0.15 * sn, -0.12 * sn); setRot('chest', 0, -0.1 * sn, -0.08 * sn);
    setRot('head', 0.05, 0.2 * Math.sin(ph + 1), 0.15 * sn);
    setRot('upperArm_L', -0.2, 0, 1.2 + 0.7 * sn); setRot('upperArm_R', -0.2, 0, -1.2 + 0.7 * sn);
    setRot('foreArm_L', 0, 0, 0.9 + 0.5 * Math.sin(ph * 2)); setRot('foreArm_R', 0, 0, -0.9 + 0.5 * Math.sin(ph * 2));
  } },
};

// =====================================================================
//  STATE / UI
// =====================================================================
const state = { mode: 'anim', clip: 'idle', speed: 1, t: 0, view: 'skin', bones: true, sel: null };
const restFeet = () => ({ L: new THREE.Vector3(...rig.J.foot_L), R: new THREE.Vector3(...rig.J.foot_R) });

function applyAnimation(dt) {
  state.t += dt * state.speed;
  restPose();
  const clip = CLIPS[state.clip];
  clip.f(state.t);
  rig.mesh.updateMatrixWorld(true);
  if (clip.lock) {
    const f = restFeet();
    if (clip.feet) for (const S of ['L', 'R']) { f[S].x += clip.feet[S][0] * rig.J.hips[1]; f[S].z += clip.feet[S][1] * rig.J.hips[1]; }
    solveLegs(f, clip.yaw);
  }
  if (clip.arms) {
    const a = clip.arms(state.t), sc = params.height / 175, nk = B('neck');
    rig.mesh.updateMatrixWorld(true);
    const tg = {}; for (const S of ['L', 'R']) tg[S] = nk.localToWorld(new THREE.Vector3(...a[S]).multiplyScalar(sc));
    solveArms(tg);
    sym('hand', 0.1, 0, 0.15);
  }
}
function applyIK() {
  rig.mesh.updateMatrixWorld(true);
  solveLegs({ L: ikTargets.foot_L.position, R: ikTargets.foot_R.position });
  solveArms({ L: ikTargets.hand_L.position, R: ikTargets.hand_R.position });
}
function placeIKTargets() {
  rig.mesh.updateMatrixWorld(true);
  for (const n in ikTargets) B(n).getWorldPosition(ikTargets[n].position);
}

function setMode(m) {
  state.mode = m;
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  document.getElementById('modeAnim').hidden = m !== 'anim';
  document.getElementById('modePose').hidden = m !== 'pose';
  document.getElementById('modeIK').hidden = m !== 'ik';
  tc.detach(); select(null);
  if (m === 'ik') placeIKTargets();
  for (const n in ikTargets) ikTargets[n].visible = m === 'ik';
  updateMarkers();
}
function updateMarkers() {
  const show = state.mode !== 'anim' || state.view === 'weights';
  for (const mk of markers) {
    const n = mk.userData.bone.name;
    mk.visible = show && (state.mode !== 'ik' || n === 'hips' || state.view === 'weights');
    mk.material = state.sel === mk.userData.bone ? markerSelMat : markerMat;
  }
  if (skelHelper) skelHelper.visible = state.bones;
}
function select(obj) {
  state.sel = obj;
  document.getElementById('selName').textContent = obj ? (obj.userData.ik ? 'IKターゲット ' + obj.userData.ik : obj.name) : 'なし';
  if (state.view === 'weights' && obj && obj.isBone) paintWeights(BI[obj.name]);
  updateMarkers();
}
function setView(v) {
  state.view = v;
  document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  const m = rig.mesh;
  bodyMat.wireframe = v === 'wire';
  bodyMat.transparent = v === 'xray'; bodyMat.opacity = v === 'xray' ? 0.35 : 1; bodyMat.depthWrite = v !== 'xray';
  if (v === 'weights') { m.material = weightMat; paintWeights(state.sel && state.sel.isBone ? BI[state.sel.name] : BI.upperArm_L); if (!state.sel) select(B('upperArm_L')); }
  else { m.material = bodyMat; paintColors(); }
  document.getElementById('legend').style.display = v === 'weights' ? 'block' : 'none';
  updateMarkers();
}

// pointer picking
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let downAt = null;
canvas.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', e => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5 || tc.dragging) return;
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const cands = [...markers.filter(m => m.visible), ...Object.values(ikTargets).filter(m => m.visible)];
  // screen-space nearest (markers are small)
  let best = null, bd = 0.045;
  for (const m of cands) {
    const p = m.getWorldPosition(new THREE.Vector3()).project(camera);
    const d = Math.hypot(p.x - ndc.x, (p.y - ndc.y) * r.height / r.width);
    if (d < bd) { bd = d; best = m; }
  }
  if (!best) return;
  if (best.userData.ik) { select(best); tc.setMode('translate'); tc.setSpace('world'); tc.attach(best); return; }
  const bone = best.userData.bone;
  select(bone);
  if (state.mode === 'pose') { tc.setMode(gizmoMode); tc.setSpace('local'); tc.attach(bone); if (gizmoMode === 'translate' && bone.name !== 'hips') { tc.setMode('rotate'); } }
  else if (state.mode === 'ik' && bone.name === 'hips') { tc.setMode('translate'); tc.setSpace('world'); tc.attach(bone); }
});
let gizmoMode = 'rotate';

// UI wiring
const shapeDefs = [
  ['height', '身長', 150, 200, 1, v => v + 'cm'],
  ['muscle', '筋肉', 0, 1, 0.01, v => Math.round(v * 100)],
  ['fat', '体脂肪', 0, 1, 0.01, v => Math.round(v * 100)],
  ['fem', '体つき', 0, 1, 0.01, v => v < 0.35 ? '男性的' : v > 0.65 ? '女性的' : '中間'],
  ['shoulders', '肩幅', 0.85, 1.15, 0.01, v => v.toFixed(2)],
  ['legs', '脚の長さ', 0.9, 1.1, 0.01, v => v.toFixed(2)],
  ['head', '頭の大きさ', 0.85, 1.2, 0.01, v => v.toFixed(2)],
];
const shapeBox = document.getElementById('shape');
shapeBox.innerHTML = shapeDefs.map(([k, l, a, b, st]) => `<div class="row"><label for="p_${k}">${l}</label><input id="p_${k}" type="range" min="${a}" max="${b}" step="${st}" value="${params[k]}"><output id="o_${k}"></output></div>`).join('');
let rebuildTimer = null;
for (const [k, , , , , fmt] of shapeDefs) {
  const el = document.getElementById('p_' + k), out = document.getElementById('o_' + k);
  out.textContent = fmt(params[k]);
  el.addEventListener('input', () => { params[k] = +el.value; out.textContent = fmt(params[k]); scheduleRebuild(); });
}
document.getElementById('hair').addEventListener('change', e => { params.hair = e.target.value; scheduleRebuild(); });
document.getElementById('outfit').addEventListener('change', e => { params.outfit = e.target.value; if (state.view !== 'weights') paintColors(); });
document.getElementById('skins').innerHTML = SKINS.map((c, i) => `<button class="sw${i === params.skin ? ' on' : ''}" data-skin="${i}" style="background:${c}" aria-label="肌の色 ${i + 1}"></button>`).join('');
document.getElementById('skins').addEventListener('click', e => {
  const b = e.target.closest('[data-skin]'); if (!b) return;
  params.skin = +b.dataset.skin;
  document.querySelectorAll('.sw').forEach(x => x.classList.toggle('on', x === b));
  if (state.view !== 'weights') paintColors();
});
document.getElementById('clips').innerHTML = Object.entries(CLIPS).map(([k, c]) => `<button data-clip="${k}" class="${k === state.clip ? 'on' : ''}">${c.name}</button>`).join('');
document.getElementById('clips').addEventListener('click', e => {
  const b = e.target.closest('[data-clip]'); if (!b) return;
  state.clip = b.dataset.clip; state.t = 0;
  document.querySelectorAll('[data-clip]').forEach(x => x.classList.toggle('on', x === b));
  if (state.mode !== 'anim') setMode('anim');
});
const spd = document.getElementById('speed');
spd.addEventListener('input', () => { state.speed = +spd.value; spd.nextElementSibling.textContent = state.speed.toFixed(1) + '×'; });
document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
document.getElementById('bonesBtn').addEventListener('click', e => { state.bones = !state.bones; e.target.classList.toggle('on', state.bones); updateMarkers(); });
document.getElementById('gzRot').addEventListener('click', () => { gizmoMode = 'rotate'; tc.setMode('rotate'); tc.setSpace('local'); document.getElementById('gzRot').classList.add('on'); document.getElementById('gzMove').classList.remove('on'); });
document.getElementById('gzMove').addEventListener('click', () => {
  gizmoMode = 'translate'; document.getElementById('gzMove').classList.add('on'); document.getElementById('gzRot').classList.remove('on');
  select(B('hips')); tc.setMode('translate'); tc.setSpace('world'); tc.attach(B('hips'));
});
document.getElementById('resetPose').addEventListener('click', () => { restPose(); });
document.getElementById('resetIK').addEventListener('click', () => { restPose(); placeIKTargets(); });
document.getElementById('export').addEventListener('click', () => {
  const ex = new GLTFExporter();
  ex.parse(rig.group, res => {
    const blob = new Blob([res], { type: 'model/gltf-binary' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'human-rig.glb'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, err => alert('書き出しに失敗しました: ' + err), { binary: true });
});

function scheduleRebuild() {
  clearTimeout(rebuildTimer);
  document.getElementById('busy').style.display = 'block';
  rebuildTimer = setTimeout(rebuild, 220);
}
function rebuild() {
  // remember the current pose so editing the body does not reset it
  const saved = rig ? rig.bones.map(b => [b.quaternion.clone(), b.position.clone()]) : null;
  const hipsDelta = rig ? B('hips').position.clone().sub(new THREE.Vector3(...rig.J.hips)) : null;
  const selName = state.sel && state.sel.isBone ? state.sel.name : null;
  tc.detach();
  if (rig) { scene.remove(rig.group); rig.mesh.geometry.dispose(); }
  buildCharacter();
  scene.add(rig.group);
  attachHelpers();
  if (saved) {
    rig.bones.forEach((b, i) => b.quaternion.copy(saved[i][0]));
    B('hips').position.add(hipsDelta);
  }
  state.sel = selName ? B(selName) : null;
  setView(state.view);
  if (state.mode === 'ik') placeIKTargets();
  setMode(state.mode);
  const g = rig.mesh.geometry;
  document.getElementById('stV').textContent = (g.attributes.position.count).toLocaleString();
  document.getElementById('stT').textContent = (g.index.count / 3).toLocaleString();
  document.getElementById('stB').textContent = rig.bones.length;
  document.getElementById('stP').textContent = rig.prims;
  document.getElementById('stMs').textContent = rig.ms;
  document.getElementById('busy').style.display = 'none';
}

// =====================================================================
//  LOOP
// =====================================================================
rebuild();
resize();
const clock = new THREE.Clock();
function loop() {
  if (state.manual) { requestAnimationFrame(loop); return; } // frames driven externally (video capture)
  const dt = Math.min(0.05, clock.getDelta());
  if (state.mode === 'anim') applyAnimation(dt);
  else if (state.mode === 'ik') applyIK();
  orbit.update();
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
loop();

function step(dt) { // advance and draw one frame by hand (used when state.manual is set)
  if (state.mode === 'anim') applyAnimation(dt);
  else if (state.mode === 'ik') applyIK();
  orbit.update();
  renderer.render(scene, camera);
}
window.__RIG = { state, params, setMode, setView, select, B: n => B(n), rig: () => rig, ikTargets, camera, orbit, CLIPS, renderer,
  THREE, scene, step, rebuild, defineBody, restPose, placeIKTargets, updateMarkers, paintColors, paintWeights, BI, bodyMat };
