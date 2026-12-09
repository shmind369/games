// Auto-rig for the uploaded Tripo zombie: normalise (face +Z, 1.7 m, feet on y=0), build a humanoid
// skeleton (same bone names as NPC GENERATOR), compute skin weights, add Idle / Walk clips, export GLB.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// joint positions measured on the normalised model (metres)
export const JOINTS = {
  Hips: [null, [0, 0.84, -0.09]],
  Spine: ['Hips', [0, 0.97, -0.11]],
  Chest: ['Spine', [0, 1.13, -0.08]],
  Neck: ['Chest', [0, 1.34, -0.04]],
  Head: ['Neck', [0, 1.43, 0.07]],
  LeftShoulder: ['Chest', [0.06, 1.3, -0.05]], LeftArm: ['LeftShoulder', [0.2, 1.25, -0.05]],
  LeftForeArm: ['LeftArm', [0.291, 1.02, 0.008]], LeftHand: ['LeftForeArm', [0.372, 0.81, 0.11]],
  RightShoulder: ['Chest', [-0.06, 1.3, -0.05]], RightArm: ['RightShoulder', [-0.2, 1.25, -0.05]],
  RightForeArm: ['RightArm', [-0.299, 1.021, 0.066]], RightHand: ['RightForeArm', [-0.374, 0.813, 0.176]],
  LeftUpLeg: ['Hips', [0.09, 0.82, -0.08]], LeftLeg: ['LeftUpLeg', [0.196, 0.508, 0.065]], LeftFoot: ['LeftLeg', [0.271, 0.118, -0.125]],
  RightUpLeg: ['Hips', [-0.09, 0.82, -0.08]], RightLeg: ['RightUpLeg', [-0.146, 0.51, 0.061]], RightFoot: ['RightLeg', [-0.188, 0.118, -0.156]],
};
// end points of the leaf bones, and a thickness per bone (distance is measured to the bone's surface, not its axis)
const ENDS = { Head: [0, 1.66, 0.05], LeftHand: [0.36, 0.62, 0.13], RightHand: [-0.365, 0.62, 0.2], LeftFoot: [0.28, 0.02, 0.07], RightFoot: [-0.2, 0.02, 0.05] };
const RAD = { Hips: 0.13, Spine: 0.13, Chest: 0.14, Neck: 0.05, Head: 0.11, LeftShoulder: 0.05, RightShoulder: 0.05, LeftArm: 0.045, RightArm: 0.045,
  LeftForeArm: 0.035, RightForeArm: 0.035, LeftHand: 0.04, RightHand: 0.04, LeftUpLeg: 0.075, RightUpLeg: 0.075, LeftLeg: 0.05, RightLeg: 0.05, LeftFoot: 0.035, RightFoot: 0.035 };

export async function loadNormalised(url) {
  const ld = new GLTFLoader(); ld.setMeshoptDecoder(MeshoptDecoder);
  const gl = await ld.loadAsync(url);
  const src = gl.scene.getObjectByProperty('isMesh', true);
  src.updateWorldMatrix(true, false);
  // plain float attributes (the file is quantised / meshopt-compressed)
  const g0 = src.geometry, geo = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv']) {
    const a = g0.attributes[k], n = a.itemSize, arr = new Float32Array(a.count * n);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) arr[i * n + c] = a.getComponent ? a.getComponent(i, c) : [a.getX, a.getY, a.getZ][c].call(a, i);
    geo.setAttribute(k, new THREE.BufferAttribute(arr, n));
  }
  geo.setIndex(Array.from(g0.index.array));
  geo.applyMatrix4(src.matrixWorld);
  geo.rotateY(-Math.PI / 2); geo.scale(1.7, 1.7, 1.7);
  geo.computeBoundingBox(); const bb = geo.boundingBox;
  geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
  geo.attributes.normal.needsUpdate = true;
  return { geo, material: src.material };
}

function segDist(p, a, b) {
  const ab = b.clone().sub(a), t = THREE.MathUtils.clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
  return { d: p.distanceTo(a.clone().addScaledVector(ab, t)), t };
}

export function buildRig(geo) {
  const names = Object.keys(JOINTS), idx = {}; names.forEach((n, i) => idx[n] = i);
  const pos = n => new THREE.Vector3(...JOINTS[n][1]);
  const childOf = {}; for (const n of names) { const p = JOINTS[n][0]; if (p && !(p in childOf)) childOf[p] = n; }
  childOf.Hips = 'Spine'; childOf.Chest = 'Neck';
  const segs = names.map(n => ({ n, a: pos(n), b: ENDS[n] ? new THREE.Vector3(...ENDS[n]) : pos(childOf[n]) }));
  // Hips covers the pelvis: from the hip line down to the crotch
  segs[idx.Hips].a = new THREE.Vector3(0, 0.78, -0.09); segs[idx.Hips].b = new THREE.Vector3(0, 0.97, -0.11);

  const P = geo.attributes.position, n = P.count, SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4), p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(P, i);
    const cand = [];
    for (const s of segs) {
      const side = s.n.startsWith('Left') ? 1 : s.n.startsWith('Right') ? -1 : 0;
      if (side && p.x * side < -0.02) continue;                    // never cross to the other side
      // legs only below the waist, arms only outside the torso / above the hands
      if (/UpLeg|Leg|Foot/.test(s.n) && p.y > 0.9) continue;
      if (/Arm|Hand|Shoulder/.test(s.n) && p.y < 0.55) continue;
      let { d } = segDist(p, s.a, s.b);
      d = Math.max(0.004, d - RAD[s.n] * 0.6);
      cand.push([idx[s.n], d]);
    }
    cand.sort((a, b) => a[1] - b[1]);
    const dmin = cand[0][1], top = cand.slice(0, 4).map(([b, d]) => [b, Math.pow(dmin / d, 7)]).filter(e => e[1] > 0.02);
    const sum = top.reduce((a, e) => a + e[1], 0);
    for (let k = 0; k < 4; k++) { SI[i * 4 + k] = top[k] ? top[k][0] : 0; SW[i * 4 + k] = top[k] ? top[k][1] / sum : 0; }
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
  // smooth weights a little over the mesh (2 passes of neighbour averaging) so joints bend softly
  smoothWeights(geo, names.length, 2);

  const bones = {}, list = [];
  for (const nme of names) {
    const b = new THREE.Bone(); b.name = nme; const par = JOINTS[nme][0];
    b.position.copy(par ? pos(nme).sub(pos(par)) : pos(nme));
    if (par) bones[par].add(b);
    bones[nme] = b; list.push(b);
  }
  return { bones, list, root: bones.Hips };
}

function smoothWeights(geo, nb, passes) {
  const n = geo.attributes.position.count, I = geo.index.array, SI = geo.attributes.skinIndex.array, SW = geo.attributes.skinWeight.array;
  // weld by position so seams (uv splits) share weights
  const key = i => { const P = geo.attributes.position; return Math.round(P.getX(i) * 2e3) + ',' + Math.round(P.getY(i) * 2e3) + ',' + Math.round(P.getZ(i) * 2e3); };
  const grp = new Map(), gid = new Int32Array(n);
  for (let i = 0; i < n; i++) { const k = key(i); if (!grp.has(k)) grp.set(k, grp.size); gid[i] = grp.get(k); }
  const G = grp.size, nbr = Array.from({ length: G }, () => new Set());
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = gid[I[t + e]], b = gid[I[t + (e + 1) % 3]]; nbr[a].add(b); nbr[b].add(a); }
  let W = Array.from({ length: G }, () => new Float32Array(nb));
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) W[gid[i]][SI[i * 4 + k]] = Math.max(W[gid[i]][SI[i * 4 + k]], SW[i * 4 + k]);
  for (let pss = 0; pss < passes; pss++) {
    const W2 = W.map((w, g) => { const o = new Float32Array(nb); for (let b = 0; b < nb; b++) o[b] = w[b] * 2; let c = 2; for (const q of nbr[g]) { for (let b = 0; b < nb; b++) o[b] += W[q][b]; c++; } for (let b = 0; b < nb; b++) o[b] /= c; return o; });
    W = W2;
  }
  for (let i = 0; i < n; i++) {
    const w = W[gid[i]], top = Array.from(w).map((v, b) => [b, v]).sort((a, b) => b[1] - a[1]).slice(0, 4).filter(e => e[1] > 0.01);
    const s = top.reduce((a, e) => a + e[1], 0);
    for (let k = 0; k < 4; k++) { SI[i * 4 + k] = top[k] ? top[k][0] : 0; SW[i * 4 + k] = top[k] ? top[k][1] / s : 0; }
  }
}

// animation clips: rotations are offsets from the (already hunched) bind pose
export function makeClips(hipsPos) {
  const q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ')).toArray();
  function clip(name, dur, frames, poseAt) {
    const times = [], tr = {};
    for (let i = 0; i <= frames; i++) {
      const t = i / frames, pose = poseAt(t * Math.PI * 2); times.push(t * dur);
      for (const b in pose) (tr[b] = tr[b] || []).push(...(b === 'Hips.position' ? pose[b] : q(...pose[b])));
    }
    return new THREE.AnimationClip(name, dur, Object.keys(tr).map(k => k === 'Hips.position'
      ? new THREE.VectorKeyframeTrack(k, times, tr[k]) : new THREE.QuaternionKeyframeTrack(k + '.quaternion', times, tr[k])));
  }
  const s = Math.sin, c = Math.cos, [hx, hy, hz] = hipsPos;
  const idle = clip('Idle', 4, 32, a => ({
    'Hips.position': [hx + 0.008 * s(a), hy - 0.006 + 0.004 * s(2 * a), hz],
    Hips: [0, 0.03 * s(a), 0.025 * s(a)],
    Spine: [0.03 * s(2 * a), 0, -0.03 * s(a)], Chest: [0.03 + 0.03 * s(2 * a), 0, -0.02 * s(a)],
    Neck: [0.04 * s(2 * a + 0.5), 0, 0.05 * s(a + 1)], Head: [0.05 * s(2 * a + 1), 0.1 * s(a * 0.5 + 1) , 0.12 * s(a + 0.3)],
    LeftArm: [-0.06 * s(a), 0, 0.04 * s(a + 1)], RightArm: [0.06 * s(a + 0.6), 0, -0.04 * s(a)],
    LeftForeArm: [-0.08 - 0.06 * s(a + 0.4), 0, 0], RightForeArm: [-0.08 - 0.06 * s(a + 1), 0, 0],
    LeftHand: [0.1 * s(a + 1.4), 0, 0], RightHand: [0.1 * s(a + 2), 0, 0],
    LeftUpLeg: [0, 0, -0.025 * s(a)], RightUpLeg: [0, 0, -0.025 * s(a)],
    LeftLeg: [0, 0, 0], RightLeg: [0, 0, 0], LeftFoot: [0, 0, 0.025 * s(a)], RightFoot: [0, 0, 0.025 * s(a)],
  }));
  // shambling walk: the right leg drags, the arms reach forward
  const walk = clip('Walk', 2.4, 48, a => {
    const l = s(a), r = s(a + Math.PI);
    return {
      'Hips.position': [hx + 0.025 * s(a), hy - 0.01 + 0.012 * Math.abs(c(a)), hz],
      Hips: [0, 0.1 * s(a), 0.05 * s(a)],
      Spine: [0.05, -0.06 * s(a), -0.04 * s(a)], Chest: [0.04, -0.06 * s(a), -0.03 * s(a)],
      Neck: [0.03, 0, 0.05 * s(a)], Head: [-0.05, 0, 0.15 + 0.08 * s(a + 0.5)],
      LeftArm: [-0.75 + 0.12 * r, 0, 0.05], RightArm: [-0.6 + 0.12 * l, 0, -0.05],
      LeftForeArm: [0.25 - 0.1 * s(a + 1), 0, 0], RightForeArm: [0.2 - 0.1 * s(a), 0, 0],
      LeftHand: [0.25, 0, 0], RightHand: [0.3, 0, 0],
      LeftUpLeg: [-0.45 * l, 0, 0], RightUpLeg: [-0.22 * r, 0, 0],
      LeftLeg: [0.45 * Math.max(0, c(a + 0.4)) - 0.05, 0, 0], RightLeg: [0.15 * Math.max(0, c(a + Math.PI + 0.4)), 0, 0],
      LeftFoot: [-0.12 * Math.max(0, -l), 0, 0], RightFoot: [0.1, 0, 0],
    };
  });
  return [idle, walk];
}

export async function buildGLB(url) {
  const { geo, material } = await loadNormalised(url);
  const sk = buildRig(geo);
  const root = new THREE.Group(); root.name = 'Zombie';
  root.add(sk.root); root.updateMatrixWorld(true);
  material.name = 'Zombie_Mat';
  const mesh = new THREE.SkinnedMesh(geo, material); mesh.name = 'Zombie_Mesh';
  root.add(mesh); mesh.bind(new THREE.Skeleton(sk.list), new THREE.Matrix4());
  const clips = makeClips(JOINTS.Hips[1]);
  const buf = await new GLTFExporter().parseAsync(root, { binary: true, animations: clips });
  return { buf, root, mesh, clips };
}
