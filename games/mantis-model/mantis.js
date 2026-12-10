// MANTIS - an original mantis-type bipedal combat robot: triangular head with faceted compound eyes and antennae,
// a long prothorax, raptorial forelegs ending in serrated scythes, folded wing covers, a segmented abdomen and
// reverse-jointed (digitigrade) legs. Same bone names as NPC GENERATOR (19 bones, identity rest rotations, faces +Z,
// its left is +X); every part is skinned rigidly to its bone.
import { mergeGeometries } from '../car-dent/vendor/utils/BufferGeometryUtils.js';

export const JOINTS = {
  Hips: [null, [0, 1.0, -0.02]], Spine: ['Hips', [0, 1.1, 0.0]], Chest: ['Spine', [0, 1.28, 0.04]], Neck: ['Chest', [0, 1.54, 0.11]], Head: ['Neck', [0, 1.72, 0.17]],
  LeftShoulder: ['Chest', [0.05, 1.46, 0.1]], LeftArm: ['LeftShoulder', [0.12, 1.46, 0.12]], LeftForeArm: ['LeftArm', [0.15, 1.18, 0.12]], LeftHand: ['LeftForeArm', [0.16, 0.86, 0.12]],
  RightShoulder: ['Chest', [-0.05, 1.46, 0.1]], RightArm: ['RightShoulder', [-0.12, 1.46, 0.12]], RightForeArm: ['RightArm', [-0.15, 1.18, 0.12]], RightHand: ['RightForeArm', [-0.16, 0.86, 0.12]],
  LeftUpLeg: ['Hips', [0.12, 0.98, -0.02]], LeftLeg: ['LeftUpLeg', [0.16, 0.6, 0.15]], LeftFoot: ['LeftLeg', [0.17, 0.2, -0.1]],
  RightUpLeg: ['Hips', [-0.12, 0.98, -0.02]], RightLeg: ['RightUpLeg', [-0.16, 0.6, 0.15]], RightFoot: ['RightLeg', [-0.17, 0.2, -0.1]],
};
export const PALETTES = {
  green: { shell: 0x7cb342, shell2: 0x4c7a2a, frame: 0x283222, blade: 0xcfd8c8, eye: 0x9cff4a, wing: 0xc4f08a },
  orchid: { shell: 0xf1d6e3, shell2: 0xd68fb5, frame: 0x4a3a44, blade: 0xf6f0f3, eye: 0xff6fae, wing: 0xffe6f2 },
  leaf: { shell: 0xa47a48, shell2: 0x6e4f2e, frame: 0x2f261d, blade: 0xdccaa8, eye: 0xffb347, wing: 0xe0c08f },
  steel: { shell: 0xb9bfc9, shell2: 0x565d6c, frame: 0x21242b, blade: 0xeef1f4, eye: 0xff3b3b, wing: 0xa8ccff },
};

export function buildMantis(THREE) {
  const root = new THREE.Group(); root.name = 'MANTIS';
  const std = (name, o) => { const m = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.2, flatShading: true, ...o }); m.name = name; return m; };
  const M = {
    shell: std('shell', { roughness: 0.4 }), shell2: std('shell2'), frame: std('frame', { roughness: 0.6, metalness: 0.35 }),
    blade: std('blade', { metalness: 0.7, roughness: 0.25 }), eye: std('eye', { emissiveIntensity: 1.1, roughness: 0.2 }),
    wing: std('wing', { transparent: true, opacity: 0.55, roughness: 0.3, side: THREE.DoubleSide, depthWrite: false }),
  };
  /* ---------- skeleton ---------- */
  const bones = {}, W = {};
  for (const [name, [parent, p]] of Object.entries(JOINTS)) {
    const b = new THREE.Bone(); b.name = name; bones[name] = b; W[name] = new THREE.Vector3(...p);
    if (parent) { b.position.copy(W[name]).sub(W[parent]); bones[parent].add(b); } else { b.position.copy(W[name]); root.add(b); }
  }
  /* ---------- geometry helpers (faceted plates with an optional centre ridge, as in KAZE / PALADIN) ---------- */
  function clipX(pts, x0, keep) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], ina = (a[0] - x0) * keep >= -1e-9, inb = (b[0] - x0) * keep >= -1e-9;
      if (ina) out.push(a);
      if (ina !== inb) { const t = (x0 - a[0]) / (b[0] - a[0]); out.push([x0, a[1] + (b[1] - a[1]) * t]); }
    }
    return out;
  }
  function extrude(q, d) {
    const s = new THREE.Shape(); q.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath();
    const bev = Math.min(d * 0.2, 0.01);
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.002, d - bev * 2), bevelEnabled: true, bevelThickness: bev, bevelSize: bev * 0.8, bevelSegments: 1 });
    g.translate(0, 0, -(d - bev * 2) / 2); g.clearGroups(); return g;
  }
  function plate(pts, d, ridge) {
    if (!ridge) return extrude(pts, d);
    const hw = Math.max(...pts.map(p => Math.abs(p[0]))), a = hw * 0.5, geos = [];
    for (const [lo, hi] of [[-Infinity, -a], [-a, 0], [0, a], [a, Infinity]]) {
      let q = pts; if (lo > -Infinity) q = clipX(q, lo, 1); if (hi < Infinity) q = clipX(q, hi, -1);
      if (q.length >= 3) geos.push(extrude(q, d));
    }
    const g = mergeGeometries(geos), p = g.attributes.position;
    const f = x => { const u = Math.abs(x); return u < a ? ridge * (0.45 + 0.55 * (a - u) / a) : ridge * 0.45 * Math.max(0, hw - u) / (hw - a); };
    for (let i = 0; i < p.count; i++) if (p.getZ(i) > 1e-6) p.setZ(i, p.getZ(i) + f(p.getX(i)));
    return g;
  }
  function cbox(w, h, d, o = {}) {
    const c = Math.min(w, h) * (o.c ?? 0.22);
    const g = plate([[-w / 2 + c, -h / 2], [w / 2 - c, -h / 2], [w / 2, -h / 2 + c], [w / 2, h / 2 - c], [w / 2 - c, h / 2], [-w / 2 + c, h / 2], [-w / 2, h / 2 - c], [-w / 2, -h / 2 + c]], d, o.ridge);
    const tb = o.tb ?? 1, tt = o.tt ?? 1, tbz = o.tbz ?? tb, ttz = o.ttz ?? tt, p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + h / 2) / h, sx = tb + (tt - tb) * t, sz = tbz + (ttz - tbz) * t; p.setX(i, p.getX(i) * sx); p.setZ(i, p.getZ(i) * sz); }
    g.computeVertexNormals(); return g;
  }
  const poly = (pts, d, ridge = 0) => { const g = plate(pts, d, ridge); g.computeVertexNormals(); return g; };
  const cyl = (r0, r1, h, seg = 8) => new THREE.CylinderGeometry(r0, r1, h, seg);
  const sph = r => new THREE.IcosahedronGeometry(r, 1);
  const V = a => new THREE.Vector3(...a), UP = new THREE.Vector3(0, 1, 0);
  function part(bone, geo, mat, pos, rot, name) {
    const m = new THREE.Mesh(geo, M[mat]); m.name = name || bone + '_' + mat;
    m.position.copy(V(pos)).sub(W[bone]); if (rot) m.rotation.set(...rot); bones[bone].add(m); return m;
  }
  // a part stretched between two world points (its local +Y runs from a to b, its +Z face stays to the front)
  function seg(bone, a, b, geoFn, mat, name, roll = 0) {
    const A = V(a), B = V(b), dir = B.clone().sub(A), L = dir.length();
    const m = new THREE.Mesh(geoFn(L), M[mat]); m.name = name;
    m.quaternion.setFromUnitVectors(UP, dir.normalize()); if (roll) m.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(UP, roll));
    m.position.copy(A).add(B).multiplyScalar(0.5).sub(W[bone]); bones[bone].add(m); return m;
  }
  const J = n => W[n].toArray();

  /* ---------- head: inverted-triangle face, faceted compound eyes, mandibles, antennae ---------- */
  { const g = new THREE.Group(); g.name = 'HeadRig'; g.position.copy(V([0, 1.76, 0.21])).sub(W.Head); g.rotation.x = 0.35; bones.Head.add(g);
    const add = (geo, mat, pos, rot, name) => { const m = new THREE.Mesh(geo, M[mat]); m.name = name; m.position.set(...pos); if (rot) m.rotation.set(...rot); g.add(m); return m; };
    add(poly([[-0.13, 0.06], [-0.07, 0.09], [0.07, 0.09], [0.13, 0.06], [0.06, -0.05], [0.02, -0.12], [-0.02, -0.12], [-0.06, -0.05]], 0.09, 0.03), 'shell', [0, 0, 0], null, 'Face');
    add(poly([[-0.1, 0.05], [0.1, 0.05], [0.05, -0.04], [-0.05, -0.04]], 0.1), 'shell2', [0, 0.02, -0.06], null, 'Occiput');
    add(cbox(0.06, 0.035, 0.02, { ridge: 0.008 }), 'shell2', [0, 0.04, 0.055], null, 'Clypeus');
    for (const s of [-1, 1]) {
      const e = add(sph(0.05), 'eye', [s * 0.11, 0.055, 0.01], null, 'CompoundEye'); e.scale.set(0.9, 1.15, 1);
      add(cbox(0.018, 0.05, 0.012, { tb: 0.3 }), 'blade', [s * 0.022, -0.125, 0.03], [0.3, 0, s * 0.5], 'Mandible');
      add(sph(0.008), 'eye', [s * 0.018, 0.075, 0.05], null, 'Ocellus');
    }
  }
  for (const s of [-1, 1]) {   // antennae: two thin segments sweeping up and back
    const p0 = [s * 0.035, 1.84, 0.25], p1 = [s * 0.08, 2.0, 0.2], p2 = [s * 0.15, 2.1, 0.0];
    seg('Head', p0, p1, L => cyl(0.006, 0.009, L, 5), 'frame', 'Antenna');
    seg('Head', p1, p2, L => cyl(0.003, 0.006, L, 5), 'frame', 'Antenna');
    part('Head', sph(0.012), 'shell2', p0, null, 'AntennaBase');
  }
  /* ---------- neck and long prothorax ---------- */
  seg('Neck', J('Neck'), J('Head'), L => cyl(0.03, 0.04, L), 'frame', 'NeckFrame');
  seg('Neck', [0, 1.55, 0.09], [0, 1.68, 0.14], L => cbox(0.08, L, 0.07, { ridge: 0.015, tt: 0.8 }), 'shell2', 'NeckPlate');
  seg('Chest', J('Chest'), [0, 1.56, 0.11], L => cbox(0.15, L, 0.13, { ridge: 0.025, tb: 0.75, tt: 0.9 }), 'shell', 'Prothorax');
  seg('Chest', [0, 1.3, -0.03], [0, 1.54, 0.04], L => cbox(0.13, L, 0.05, { tt: 0.7 }), 'shell2', 'DorsalPlate');
  for (const s of [-1, 1]) part('Chest', cbox(0.06, 0.06, 0.1, { c: 0.35 }), 'frame', [s * 0.07, 1.46, 0.1], null, 'ShoulderMount');
  // wing covers (tegmina) folded over the back, a translucent hind wing peeking out under each
  for (const s of [-1, 1]) {
    const leaf = [[0, 0.03], [0.04, 0.0], [0.05, -0.3], [0.03, -0.6], [0.0, -0.68], [-0.025, -0.55], [-0.03, -0.25], [-0.02, 0.0]];
    const tg = new THREE.Group(); tg.name = 'Wing'; tg.position.copy(V([s * 0.045, 1.4, -0.07])).sub(W.Chest); tg.rotation.set(-0.45, s * -0.12, s * 0.1); bones.Chest.add(tg);
    const add = (geo, mat, pos, rot, name) => { const m = new THREE.Mesh(geo, M[mat]); m.name = name; m.position.set(...pos); if (rot) m.rotation.set(...rot); tg.add(m); return m; };
    add(poly(leaf.map(([x, y]) => [x * s, y]), 0.012), 'shell', [0, 0, -0.012], null, 'Tegmen');
    add(poly([[0, 0], [0.006, 0], [0.004, -0.58], [-0.002, -0.58]].map(([x, y]) => [x * s + s * 0.008, y]), 0.004), 'shell2', [0, 0, -0.019], null, 'WingVein');
    add(poly(leaf.map(([x, y]) => [x * s * 1.35 + s * 0.02, y * 0.92]), 0.004), 'wing', [0, -0.02, -0.002], null, 'HindWing');
  }
  /* ---------- mesothorax and pelvis ---------- */
  seg('Spine', J('Spine'), J('Chest'), L => cbox(0.12, L + 0.04, 0.12, { ridge: 0.02 }), 'shell2', 'Mesothorax');
  seg('Spine', J('Spine'), J('Chest'), L => cyl(0.045, 0.05, L + 0.02), 'frame', 'SpineFrame');
  part('Hips', cbox(0.24, 0.12, 0.17, { ridge: 0.02 }), 'frame', [0, 1.02, -0.02], null, 'Pelvis');
  part('Hips', cbox(0.16, 0.08, 0.1, { ridge: 0.02 }), 'shell', [0, 1.06, 0.06], null, 'PelvisPlate');
  /* ---------- segmented abdomen hanging behind ---------- */
  { const P = [[0, 1.04, -0.1], [0, 1.0, -0.22], [0, 0.93, -0.33], [0, 0.85, -0.42], [0, 0.76, -0.49], [0, 0.67, -0.53]];
    for (let k = 0; k < P.length - 1; k++) {
      const w = 0.2 - k * 0.025, dpt = 0.16 - k * 0.022;
      seg('Hips', P[k], P[k + 1], L => cbox(w, L + 0.03, dpt, { tb: 0.88, ridge: 0.015, c: 0.35 }), k % 2 ? 'shell2' : 'shell', 'Abdomen' + k, Math.PI);
    }
    seg('Hips', P[4], [0, 0.6, -0.55], L => cyl(0.004, 0.02, L, 6), 'shell2', 'Cercus'); }
  /* ---------- raptorial forelegs: coxa, spiked femur, serrated scythe ---------- */
  for (const s of [1, -1]) {
    const L = s > 0 ? 'Left' : 'Right';
    part(L + 'Arm', sph(0.04), 'frame', J(L + 'Arm'), null, 'CoxaJoint');
    seg(L + 'Arm', J(L + 'Arm'), J(L + 'ForeArm'), l => cbox(0.07, l, 0.075, { ridge: 0.015, tt: 1.1 }), 'shell', 'Coxa');
    part(L + 'ForeArm', sph(0.038), 'frame', J(L + 'ForeArm'), null, 'Trochanter');
    seg(L + 'ForeArm', J(L + 'ForeArm'), J(L + 'Hand'), l => cbox(0.075, l, 0.1, { ridge: 0.02, tb: 0.75, tt: 1.05 }), 'shell', 'Femur');
    seg(L + 'ForeArm', J(L + 'ForeArm'), J(L + 'Hand'), l => cbox(0.04, l * 0.8, 0.035), 'shell2', 'FemurStripe');
    // spikes along the back (-Z) of the femur, where the scythe folds onto it
    const [fx, fy0, fz] = J(L + 'ForeArm'), fy1 = J(L + 'Hand')[1];
    for (let k = 0; k < 5; k++) { const y = fy0 - 0.06 - k * (fy0 - fy1 - 0.1) / 4; part(L + 'ForeArm', cyl(0.0, 0.012, 0.045 + (k % 2) * 0.02, 4), 'blade', [fx + s * 0.005, y, fz - 0.065], [-Math.PI / 2 - 0.3, 0, 0], 'FemurSpike'); }
    part(L + 'Hand', sph(0.032), 'frame', J(L + 'Hand'), null, 'KneeJoint');
    // the scythe (tibia): drawn in its own (z, y) plane, hook and teeth on the -Z side
    const sc = [[0.03, 0.02], [0.038, -0.12], [0.032, -0.27], [0.012, -0.38], [-0.02, -0.44], [-0.055, -0.46], [-0.03, -0.41], [-0.018, -0.33], [-0.022, -0.18], [-0.02, -0.02]];
    const blade = part(L + 'Hand', poly(sc, 0.014, 0), 'blade', J(L + 'Hand'), [0, -Math.PI / 2, 0], 'Scythe');
    blade.position.x += 0;
    for (let k = 0; k < 6; k++) { const y = -0.07 - k * 0.048; part(L + 'Hand', cyl(0.0, 0.008, 0.03, 4), 'blade', [J(L + 'Hand')[0], J(L + 'Hand')[1] + y, J(L + 'Hand')[2] - 0.028], [-Math.PI / 2 + 0.4, 0, 0], 'ScytheTooth'); }
    seg(L + 'Hand', J(L + 'Hand'), [J(L + 'Hand')[0], J(L + 'Hand')[1] - 0.24, J(L + 'Hand')[2] + 0.025], l => cbox(0.026, l, 0.03), 'shell2', 'ScytheSpine');
  }
  /* ---------- reverse-jointed legs ---------- */
  for (const s of [1, -1]) {
    const L = s > 0 ? 'Left' : 'Right', x = v => s * v;
    part(L + 'UpLeg', sph(0.06), 'frame', J(L + 'UpLeg'), null, 'HipJoint');
    seg(L + 'UpLeg', J(L + 'UpLeg'), J(L + 'Leg'), l => cbox(0.11, l, 0.13, { ridge: 0.025, tb: 0.8 }), 'shell', 'Thigh');
    seg(L + 'UpLeg', J(L + 'UpLeg'), J(L + 'Leg'), l => cyl(0.03, 0.03, l), 'frame', 'ThighFrame');
    part(L + 'Leg', sph(0.05), 'frame', J(L + 'Leg'), null, 'Knee');
    part(L + 'Leg', cbox(0.08, 0.08, 0.05, { ridge: 0.025, tb: 0.5 }), 'shell2', [x(0.16), 0.61, 0.2], [-0.4, 0, 0], 'KneeCap');
    seg(L + 'Leg', J(L + 'Leg'), J(L + 'Foot'), l => cbox(0.075, l, 0.08, { ridge: 0.018, tt: 1.1 }), 'shell2', 'Shin');
    seg(L + 'Leg', [x(0.17), 0.55, 0.06], [x(0.17), 0.26, -0.13], l => cyl(0.012, 0.012, l, 6), 'blade', 'Piston');
    part(L + 'Foot', sph(0.04), 'frame', J(L + 'Foot'), null, 'Ankle');
    const ball = [x(0.17), 0.04, 0.04];
    seg(L + 'Foot', J(L + 'Foot'), ball, l => cbox(0.055, l, 0.06, { ridge: 0.012 }), 'shell', 'Metatarsus');
    part(L + 'Foot', sph(0.032), 'frame', ball, null, 'Ball');
    for (const dx of [-0.045, 0, 0.045]) seg(L + 'Foot', ball, [ball[0] + dx * 1.2, 0.012, ball[2] + 0.15 - Math.abs(dx)], l => cyl(0.004, 0.018, l, 5), 'blade', 'Toe');
    seg(L + 'Foot', ball, [ball[0], 0.012, ball[2] - 0.1], l => cyl(0.004, 0.016, l, 5), 'blade', 'Spur');
  }

  /* ---------- skinning (rigid weights, one SkinnedMesh per material) ---------- */
  root.updateMatrixWorld(true);
  const boneList = Object.keys(JOINTS).map(n => bones[n]), skeleton = new THREE.Skeleton(boneList), buckets = {}, rigid = [];
  root.traverse(o => { if (o.isMesh) rigid.push(o); });
  for (const m of rigid) {
    let bone = m.parent; while (!bone.isBone) bone = bone.parent;
    const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', src.attributes.position.clone()); g.setAttribute('normal', src.attributes.normal.clone());
    g.applyMatrix4(m.matrixWorld);
    if (m.matrixWorld.determinant() < 0) for (const k of ['position', 'normal']) { const a = g.attributes[k]; for (let i = 0; i < a.count; i += 3) for (let c = 0; c < 3; c++) { const t = a.array[(i + 1) * 3 + c]; a.array[(i + 1) * 3 + c] = a.array[(i + 2) * 3 + c]; a.array[(i + 2) * 3 + c] = t; } }
    const n = g.attributes.position.count, bi = boneList.indexOf(bone), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { si[i * 4] = bi; sw[i * 4] = 1; }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    (buckets[m.material.name] = buckets[m.material.name] || []).push(g);
  }
  for (const b of boneList) for (const c of [...b.children]) if (!c.isBone) b.remove(c);
  for (const mat in buckets) {
    const sm = new THREE.SkinnedMesh(mergeGeometries(buckets[mat]), M[mat]);
    sm.name = 'Mantis_' + mat; sm.castShadow = mat !== 'wing'; sm.frustumCulled = false; if (mat === 'wing') sm.renderOrder = 2;
    root.add(sm); sm.bind(skeleton);
  }
  function setPalette(key) { const P = PALETTES[key]; for (const k in P) M[k].color.setHex(P[k]); M.eye.emissive.setHex(P.eye); }
  setPalette('green');
  return { root, bones, skeleton, M, setPalette, hipsRest: W.Hips.toArray() };
}

/* ---------- motions (hand-set keys, 5 to 8 per clip) ---------- */
export function makeClips(THREE, hipsRest) {
  const BONES = Object.keys(JOINTS);
  const q = e => new THREE.Quaternion().setFromEuler(new THREE.Euler(e[0], e[1], e[2], 'XYZ')).toArray();
  function clip(name, keys) {
    const times = keys.map(k => k[0]), tracks = [];
    for (const b of BONES) tracks.push(new THREE.QuaternionKeyframeTrack(b + '.quaternion', times, keys.flatMap(k => q(k[1][b] || [0, 0, 0]))));
    tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, keys.flatMap(k => { const o = k[1].hips || [0, 0, 0]; return [hipsRest[0] + o[0], hipsRest[1] + o[1], hipsRest[2] + o[2]]; })));
    return new THREE.AnimationClip(name, times[times.length - 1], tracks);
  }
  const add = (a, b) => { const o = { ...a }; for (const k in b) o[k] = (a[k] || [0, 0, 0]).map((v, i) => v + b[k][i]); return o; };
  // the praying pose: forelegs raised and folded, scythes closed against the femurs
  const arms = (arm, fore, hand, spread = 0.12) => ({ LeftArm: [arm, 0, -spread], RightArm: [arm, 0, spread], LeftForeArm: [fore, 0, 0], RightForeArm: [fore, 0, 0], LeftHand: [hand, 0, 0], RightHand: [hand, 0, 0] });
  const PRAY = { ...arms(-0.75, -1.85, 2.75), Spine: [0.05, 0, 0], Chest: [0.05, 0, 0], Neck: [-0.1, 0, 0], Head: [0.1, 0, 0], hips: [0, -0.02, 0],
    LeftUpLeg: [0, 0, 0.06], RightUpLeg: [0, 0, -0.06], LeftLeg: [0.05, 0, 0], RightLeg: [0.05, 0, 0], LeftFoot: [-0.05, 0, -0.06], RightFoot: [-0.05, 0, 0.06] };
  // Idle: swaying like a leaf, the head tilting from side to side (5 keys)
  const idleK = (sw, tilt) => add(PRAY, { hips: [0.01 * sw, 0, 0], Hips: [0, 0, 0.02 * sw], Chest: [0, 0.04 * sw, -0.03 * sw], Head: [0, 0.12 * tilt, 0.32 * tilt], LeftForeArm: [0.05 * sw, 0, 0], RightForeArm: [-0.05 * sw, 0, 0] });
  const idle = clip('Idle', [[0, idleK(0, 0)], [0.9, idleK(1, 1)], [1.8, idleK(0, 0.2)], [2.7, idleK(-1, -1)], [3.6, idleK(0, 0)]]);
  // Walk: reverse-jointed stride, forelegs held up (7 keys, the last equals the first)
  const walkK = a => {
    const s = Math.sin(a), c = Math.cos(a), lift = t => Math.max(0, Math.sin(t));
    return add(PRAY, {
      hips: [0.015 * s, 0.025 * Math.abs(c) - 0.02, 0], Hips: [0, 0.07 * s, -0.03 * s], Chest: [0, -0.06 * s, 0.02 * s], Head: [0, -0.05 * s, 0],
      LeftUpLeg: [-0.38 * s - 0.25 * lift(a + 0.6), 0, 0], RightUpLeg: [0.38 * s - 0.25 * lift(a + Math.PI + 0.6), 0, 0],
      LeftLeg: [0.55 * lift(a + 0.6), 0, 0], RightLeg: [0.55 * lift(a + Math.PI + 0.6), 0, 0],
      LeftFoot: [0.3 * s - 0.25 * lift(a + 0.6), 0, 0], RightFoot: [-0.3 * s - 0.25 * lift(a + Math.PI + 0.6), 0, 0],
      LeftForeArm: [0.08 * s, 0, 0], RightForeArm: [-0.08 * s, 0, 0],
    });
  };
  const walk = clip('Walk', [0, 1, 2, 3, 4, 5, 6].map(k => [Math.round(k / 6 * 1300) / 1000, walkK(k / 6 * Math.PI * 2)]));
  // Strike: cock back, shoot both scythes out open, snap them shut, return (6 keys)
  const COCK = add(PRAY, { ...{}, Spine: [-0.15, 0, 0], Chest: [-0.12, 0, 0], Head: [0.15, 0, 0], hips: [0, -0.03, -0.03] });
  Object.assign(COCK, arms(-1.35, -2.1, 2.9, 0.18));
  const STRIKE = add(PRAY, { Spine: [0.3, 0, 0], Chest: [0.2, 0, 0], Neck: [0.1, 0, 0], Head: [0.25, 0, 0], hips: [0, -0.06, 0.06], LeftUpLeg: [-0.25, 0, 0], RightUpLeg: [0.15, 0, 0], LeftLeg: [0.3, 0, 0] });
  Object.assign(STRIKE, arms(-1.45, -0.2, 0.55, 0.05));
  const SNAP = { ...STRIKE }; Object.assign(SNAP, arms(-1.3, -0.65, 2.5, 0.06));
  const strike = clip('Strike', [[0, PRAY], [0.28, COCK], [0.42, STRIKE], [0.56, SNAP], [0.95, add(SNAP, { Spine: [-0.15, 0, 0], hips: [0, 0.02, -0.03] })], [1.35, PRAY]]);
  return [idle, walk, strike];
}
