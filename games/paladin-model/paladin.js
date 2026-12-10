// VR-09K PALADIN - a knight-type combat frame, built procedurally from faceted armour parts and skinned to a skeleton
// with the NPC GENERATOR bone names (same rig and motions as KAZE MODEL; faces +Z, its left is +X).
import { mergeGeometries } from '../car-dent/vendor/utils/BufferGeometryUtils.js';
import { JOINTS } from '../kaze-model/kaze.js';
export { makeClips } from '../kaze-model/kaze.js';

export const PALETTES = {
  standard: { armor: 0xd4d6de, cloth: 0x252b5e, gold: 0xd3a542, frame: 0x2a2c33, hand: 0x3a3c44, plume: 0xc8222a },
  navy: { armor: 0x3d4477, cloth: 0x1a1e3e, gold: 0xc8ceda, frame: 0x24262e, hand: 0x33353e, plume: 0xc8222a },
  red: { armor: 0xd4d6de, cloth: 0x8e1d24, gold: 0xd3a542, frame: 0x2a2c33, hand: 0x3a3c44, plume: 0xd02028 },
  black: { armor: 0x2d2e35, cloth: 0x17181d, gold: 0xd3a542, frame: 0x1b1c21, hand: 0x26272d, plume: 0xc8222a },
};

export function buildPaladin(THREE) {
  const root = new THREE.Group(); root.name = 'PALADIN';
  const std = (name, o) => { const m = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.25, flatShading: true, ...o }); m.name = name; return m; };
  const M = {
    armor: std('armor', { metalness: 0.35, roughness: 0.32 }), cloth: std('cloth', { roughness: 0.85, metalness: 0 }), gold: std('gold', { metalness: 0.6, roughness: 0.3 }),
    frame: std('frame', { roughness: 0.6, metalness: 0.3 }), hand: std('hand', { roughness: 0.55, metalness: 0.3 }), plume: std('plume', { roughness: 0.9, metalness: 0 }),
    eye: std('eye', { color: 0x9ff8ff, emissive: 0x2fe0ff, emissiveIntensity: 1.6, flatShading: false }),
    beam: std('beam', { color: 0xc8fbff, emissive: 0x38a8ff, emissiveIntensity: 2.2, transparent: true, opacity: 0.92, flatShading: false }),
  };
  /* ---------- skeleton ---------- */
  const bones = {}, W = {};
  for (const [name, [parent, p]] of Object.entries(JOINTS)) {
    const b = new THREE.Bone(); b.name = name; bones[name] = b; W[name] = new THREE.Vector3(...p);
    if (parent) { b.position.copy(W[name]).sub(W[parent]); bones[parent].add(b); } else { b.position.copy(W[name]); root.add(b); }
  }
  /* ---------- geometry helpers ---------- */
  function shapeGeo(s, d) {
    const bev = Math.min(d * 0.2, 0.012);
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.002, d - bev * 2), bevelEnabled: true, bevelThickness: bev, bevelSize: bev * 0.8, bevelSegments: 1 });
    g.translate(0, 0, -(d - bev * 2) / 2); return g;
  }
  // Centre ridge: the plate is cut into four vertical strips (at x = 0 and x = ±half/2) and the front face of each strip is
  // tilted, so seen from the front there is a sharp ridge down the middle and a second, shallower fold on each side.
  // ridge = how far the centre line stands out (m); the offset is linear inside each strip, so every facet stays flat.
  function clipX(pts, x0, keep) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], ina = (a[0] - x0) * keep >= -1e-9, inb = (b[0] - x0) * keep >= -1e-9;
      if (ina) out.push(a);
      if (ina !== inb) { const t = (x0 - a[0]) / (b[0] - a[0]); out.push([x0, a[1] + (b[1] - a[1]) * t]); }
    }
    return out;
  }
  function plate(pts, d, ridge) {
    const mk = q => { const s = new THREE.Shape(); q.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return shapeGeo(s, d); };
    if (!ridge) return mk(pts);
    const hw = Math.max(...pts.map(p => Math.abs(p[0]))), a = hw * 0.5, geos = [];
    for (const [lo, hi] of [[-Infinity, -a], [-a, 0], [0, a], [a, Infinity]]) {
      let q = pts; if (lo > -Infinity) q = clipX(q, lo, 1); if (hi < Infinity) q = clipX(q, hi, -1);
      if (q.length >= 3) geos.push(mk(q));
    }
    const g = mergeGeometries(geos.map(x => { const y = x.index ? x.toNonIndexed() : x; y.clearGroups(); return y; })), p = g.attributes.position;
    const f = x => { const u = Math.abs(x); return u < a ? ridge * (0.45 + 0.55 * (a - u) / a) : ridge * 0.45 * Math.max(0, hw - u) / (hw - a); };
    for (let i = 0; i < p.count; i++) if (p.getZ(i) > 1e-6) p.setZ(i, p.getZ(i) + f(p.getX(i)));
    g.computeVertexNormals(); return g;
  }
  function cbox(w, h, d, o = {}) {
    const c = Math.min(w, h) * (o.c ?? 0.22);
    const g = plate([[-w / 2 + c, -h / 2], [w / 2 - c, -h / 2], [w / 2, -h / 2 + c], [w / 2, h / 2 - c], [w / 2 - c, h / 2], [-w / 2 + c, h / 2], [-w / 2, h / 2 - c], [-w / 2, -h / 2 + c]], d, o.ridge);
    const tb = o.tb ?? 1, tt = o.tt ?? 1, tbz = o.tbz ?? tb, ttz = o.ttz ?? tt, p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + h / 2) / h, sx = tb + (tt - tb) * t, sz = tbz + (ttz - tbz) * t; p.setX(i, p.getX(i) * sx); p.setZ(i, p.getZ(i) * sz + (o.lean || 0) * (t - 0.5) * h); }
    g.computeVertexNormals(); return g;
  }
  // a flat plate from a polygon (points in the XY plane), extruded by d
  const poly = (pts, d, k = 1, ridge = 0) => plate(pts.map(([x, y]) => [x * k, y * k]), d, ridge);
  const PENT = (w, h, tip) => [[-w / 2, h / 2], [w / 2, h / 2], [w / 2, h / 2 - tip], [0, -h / 2], [-w / 2, h / 2 - tip]];
  const KITE = [[-0.2, 0.3], [0.2, 0.3], [0.21, 0.05], [0.0, -0.33], [-0.21, 0.05]];
  const cyl = (r0, r1, h, seg = 10) => new THREE.CylinderGeometry(r0, r1, h, seg);
  const sph = r => new THREE.SphereGeometry(r, 12, 9);
  function part(bone, geo, mat, pos, rot, name) {
    const m = new THREE.Mesh(geo, M[mat]); m.name = name || bone + '_' + mat;
    m.position.set(...pos).sub(W[bone]); if (rot) m.rotation.set(...rot); bones[bone].add(m); return m;
  }
  function grp(bone, pivot, rot, name) {
    const g = new THREE.Group(); g.name = name; g.position.set(...pivot).sub(W[bone]); if (rot) g.rotation.set(...rot); bones[bone].add(g);
    return adder(g);
  }
  function adder(g) { g.add$ = (geo, mat, pos, r) => { const m = new THREE.Mesh(geo, M[mat]); m.position.set(...pos); if (r) m.rotation.set(...r); g.add(m); return m; }; return g; }
  // gold fleur-de-lis, simplified into five faceted pieces (added to a group, facing +Z)
  function fleur(g, x, y, z, k) {
    g.add$(poly([[0, 0.06], [0.018, 0.02], [0.012, -0.03], [-0.012, -0.03], [-0.018, 0.02]], 0.012, k), 'gold', [x, y, z]);
    for (const s of [-1, 1]) g.add$(poly([[0, 0.02], [s * 0.045, 0.04], [s * 0.05, 0.0], [s * 0.025, -0.015], [s * 0.008, 0.0]].map(([a, b]) => [a, b]), 0.012, k), 'gold', [x, y, z]);
    g.add$(cbox(0.07 * k, 0.012 * k, 0.014), 'gold', [x, y - 0.022 * k, z]);
    g.add$(poly([[0, -0.02], [0.014, -0.06], [-0.014, -0.06]], 0.012, k), 'gold', [x, y, z]);
  }

  /* ---------- head: knight's armet, visor with a glowing slit, crest fin and red plume ---------- */
  part('Neck', cyl(0.045, 0.055, 0.12), 'frame', [0, 1.63, 0]);
  part('Neck', cbox(0.2, 0.06, 0.19, { tt: 0.85 }), 'armor', [0, 1.64, -0.01], null, 'Gorget');
  part('Head', cbox(0.165, 0.17, 0.2, { tt: 0.72, ttz: 0.8, c: 0.3, ridge: 0.025 }), 'armor', [0, 1.77, -0.015], null, 'Helmet');
  { const g = grp('Head', [0, 1.745, 0.075], [-0.12, 0, 0], 'Visor');
    g.add$(cbox(0.145, 0.11, 0.06, { tb: 0.45, c: 0.3, lean: 0.25, ridge: 0.03 }), 'armor', [0, 0, 0]);
    // the eye slit and the breaths follow the two centre facets of the visor
    for (const s of [-1, 1]) {
      const tilt = s * Math.atan2(0.03 * 0.55, 0.036), seg = (w, y, z, m) => g.add$(new THREE.BoxGeometry(w, m === 'eye' ? 0.014 : 0.006, 0.01), m, [s * w / 2, y, z], [0, tilt, 0]);
      seg(0.052, 0.012, 0.058, 'eye'); seg(0.05, 0.032, 0.056, 'frame'); seg(0.03, -0.008, 0.056, 'frame');
      for (let k = 0; k < 3; k++) g.add$(new THREE.BoxGeometry(0.006, 0.006, 0.01), 'frame', [s * 0.014 + s * k * 0.01, -0.038, 0.048 - k * 0.004]);
    } }
  part('Head', cbox(0.018, 0.16, 0.2, { tt: 0.12, ttz: 0.35 }), 'armor', [0, 1.89, 0.03], [-0.25, 0, 0], 'CrestFin');
  part('Head', cbox(0.02, 0.06, 0.03), 'gold', [0, 1.85, -0.07], null, 'PlumeHolder');
  { // the plume: tapered segments sweeping up, back and down
    const pts = [[1.86, -0.07], [1.93, -0.11], [1.95, -0.19], [1.91, -0.27], [1.83, -0.33], [1.73, -0.36]];
    for (let k = 0; k < pts.length - 1; k++) {
      const [y0, z0] = pts[k], [y1, z1] = pts[k + 1], len = Math.hypot(y1 - y0, z1 - z0) + 0.03, w = 0.075 - k * 0.01;
      part('Head', cbox(0.03 + 0.004 * (4 - k), len, w, { tt: 0.8, c: 0.45 }), 'plume', [0, (y0 + y1) / 2, (z0 + z1) / 2], [Math.atan2(z1 - z0, y1 - y0), 0, 0], 'Plume');
    }
  }
  for (const s of [-1, 1]) part('Head', cyl(0.018, 0.018, 0.012, 8), 'gold', [s * 0.083, 1.75, 0.02], [0, 0, Math.PI / 2], 'VisorPivot');
  /* ---------- torso: pointed breastplate with a fleur-de-lis ---------- */
  part('Chest', cbox(0.38, 0.26, 0.25, { tb: 0.76, tbz: 0.85, ridge: 0.035 }), 'armor', [0, 1.44, 0.0], null, 'Cuirass');
  part('Chest', cbox(0.31, 0.06, 0.23, { ridge: 0.02 }), 'armor', [0, 1.575, -0.005], null, 'Collar');
  part('Chest', cbox(0.3, 0.24, 0.06, { tb: 0.8 }), 'armor', [0, 1.43, -0.14], null, 'Backplate');
  { const g = grp('Chest', [0, 1.45, 0.125], [-0.06, 0, 0], 'Breastplate');
    g.add$(poly(PENT(0.27, 0.27, 0.11), 0.03, 1, 0.03), 'gold', [0, 0, -0.004]);
    g.add$(poly(PENT(0.25, 0.25, 0.1), 0.036, 1, 0.035), 'armor', [0, 0.004, 0.002]);
    fleur(g, 0, -0.005, 0.056, 1.1); }
  for (const s of [-1, 1]) part('Chest', cbox(0.09, 0.15, 0.2, { tb: 0.8 }), 'armor', [s * 0.165, 1.4, 0.0], null, 'Flank');
  part('Spine', cbox(0.22, 0.17, 0.16, { tb: 0.9, tt: 1.1 }), 'frame', [0, 1.24, 0], null, 'Abdomen');
  for (let k = 0; k < 2; k++) part('Spine', cbox(0.27 - k * 0.02, 0.055, 0.21 - k * 0.01, { tb: 0.95, ridge: 0.025 }), 'armor', [0, 1.25 - k * 0.055, 0.005], null, 'Fauld');
  /* ---------- waist: armoured front plate, navy cloth tabard and tassets with gold borders ---------- */
  part('Hips', cbox(0.26, 0.13, 0.18), 'frame', [0, 1.03, 0], null, 'Pelvis');
  part('Hips', cbox(0.31, 0.03, 0.22), 'gold', [0, 1.12, 0], null, 'Belt');
  { const g = grp('Hips', [0, 1.1, 0.115], [-0.1, 0, 0], 'Tabard');
    g.add$(poly(PENT(0.2, 0.2, 0.08), 0.03, 1, 0.022), 'gold', [0, -0.1, -0.004]);
    g.add$(poly(PENT(0.18, 0.18, 0.07), 0.036, 1, 0.025), 'armor', [0, -0.095, 0.002]);
    g.add$(cbox(0.15, 0.3, 0.012, { tb: 1.1, c: 0.05 }), 'gold', [0, -0.3, -0.016]);
    g.add$(cbox(0.13, 0.29, 0.014, { tb: 1.1, c: 0.05 }), 'cloth', [0, -0.3, -0.014]); }
  for (const s of [-1, 1]) {
    const g = grp('Hips', [s * 0.15, 1.1, 0.04], [-0.08, s * 0.45, s * 0.28], 'Tasset');
    g.add$(cbox(0.17, 0.11, 0.03, { tb: 1.08, ridge: 0.015 }), 'armor', [0, -0.05, 0.02]);
    g.add$(cbox(0.17, 0.1, 0.03, { tb: 1.1, ridge: 0.015 }), 'armor', [0, -0.13, 0.01]);
    g.add$(cbox(0.17, 0.3, 0.012, { tb: 1.12, c: 0.04 }), 'gold', [0, -0.3, -0.004]);
    g.add$(cbox(0.15, 0.29, 0.014, { tb: 1.12, c: 0.04 }), 'cloth', [0, -0.3, -0.002]);
  }
  { const g = grp('Hips', [0, 1.1, -0.1], [0.14, 0, 0], 'RearSkirt');
    g.add$(cbox(0.27, 0.14, 0.03, { tb: 1.1 }), 'armor', [0, -0.07, 0]);
    g.add$(cbox(0.24, 0.3, 0.012, { tb: 1.12, c: 0.04 }), 'gold', [0, -0.26, -0.004]);
    g.add$(cbox(0.22, 0.29, 0.014, { tb: 1.12, c: 0.04 }), 'cloth', [0, -0.26, -0.006]); }
  /* ---------- arms: layered pauldrons with a heraldic panel, vambraces, gauntlets ---------- */
  for (const s of [1, -1]) {
    const L = s > 0 ? 'Left' : 'Right', x = v => s * v;
    part(L + 'Shoulder', cyl(0.04, 0.04, 0.16, 8), 'frame', [x(0.2), 1.55, 0], [0, 0, Math.PI / 2], 'ShoulderAxle');
    part(L + 'Arm', sph(0.065), 'frame', [x(0.3), 1.55, 0], null, 'ShoulderJoint');
    const p = grp(L + 'Arm', [x(0.31), 1.64, 0], [0, 0, x(-0.25)], 'Pauldron');
    p.add$(cbox(0.22, 0.1, 0.27, { tt: 0.75, ttz: 0.85, c: 0.35 }), 'armor', [x(0.03), 0.0, 0]);
    for (let k = 0; k < 3; k++) p.add$(cbox(0.07, 0.11, 0.28 - k * 0.012, { tb: 1.12, tbz: 1.05, c: 0.3 }), 'armor', [x(0.115 + k * 0.018), -0.06 - k * 0.07, 0], [0, 0, x(0.22 + k * 0.06)]);
    p.add$(cbox(0.012, 0.19, 0.19, { c: 0.08 }), 'gold', [x(0.175), -0.15, 0], [0, 0, x(0.3)]);
    p.add$(cbox(0.014, 0.17, 0.17, { c: 0.08 }), 'cloth', [x(0.18), -0.15, 0], [0, 0, x(0.3)]);
    { const e = adder(new THREE.Group()); e.position.set(x(0.187), -0.15, 0); e.rotation.set(0, x(Math.PI / 2), 0); e.rotation.order = 'ZYX'; e.rotation.z = x(0.3); p.add(e); fleur(e, 0, 0.0, 0.0, 1.05); }
    part(L + 'Arm', cyl(0.045, 0.04, 0.3, 8), 'frame', [x(0.315), 1.37, 0], null, 'UpperArmFrame');
    part(L + 'Arm', cbox(0.11, 0.16, 0.12, { tb: 0.85, ridge: 0.015 }), 'armor', [x(0.318), 1.37, 0], null, 'Rerebrace');
    part(L + 'ForeArm', sph(0.05), 'frame', [x(0.33), 1.22, 0], null, 'Elbow');
    part(L + 'ForeArm', cbox(0.1, 0.1, 0.06, { tt: 0.3 }), 'armor', [x(0.33), 1.22, -0.06], [0.3, 0, 0], 'Couter');
    part(L + 'ForeArm', cbox(0.125, 0.24, 0.135, { tt: 0.85, tb: 0.92, ridge: 0.02 }), 'armor', [x(0.337), 1.07, 0], null, 'Vambrace');
    part(L + 'ForeArm', cbox(0.135, 0.02, 0.145), 'gold', [x(0.337), 1.13, 0], null, 'VambraceTrim');
    part(L + 'ForeArm', cbox(0.14, 0.05, 0.15, { tb: 1.15 }), 'armor', [x(0.338), 0.955, 0], null, 'GauntletCuff');
    part(L + 'Hand', cbox(0.06, 0.09, 0.09), 'hand', [x(0.35), 0.875, 0.005], null, 'Palm');
    part(L + 'Hand', cbox(0.07, 0.05, 0.085, { c: 0.35 }), 'hand', [x(0.345), 0.835, 0.025], null, 'Fingers');
    part(L + 'Hand', cbox(0.035, 0.045, 0.03), 'hand', [x(0.33), 0.87, 0.06], [0, 0, x(0.3)], 'Thumb');
    part(L + 'Hand', cbox(0.066, 0.05, 0.08), 'armor', [x(0.37), 0.885, 0.0], null, 'Knuckles');
  }
  /* ---------- legs: cuisses, pointed poleyns, long greaves, pointed sabatons ---------- */
  for (const s of [1, -1]) {
    const L = s > 0 ? 'Left' : 'Right', x = v => s * v;
    part(L + 'UpLeg', sph(0.065), 'frame', [x(0.12), 0.98, 0], null, 'HipJoint');
    part(L + 'UpLeg', cyl(0.06, 0.05, 0.4, 8), 'frame', [x(0.13), 0.77, 0], null, 'ThighFrame');
    part(L + 'UpLeg', cbox(0.165, 0.32, 0.185, { tb: 0.78, tbz: 0.82, ridge: 0.025 }), 'armor', [x(0.137), 0.76, 0.0], null, 'Cuisse');
    part(L + 'Leg', sph(0.06), 'frame', [x(0.14), 0.55, 0], null, 'KneeJoint');
    part(L + 'Leg', cbox(0.13, 0.17, 0.09, { tb: 0.35, tt: 0.55, ridge: 0.03 }), 'armor', [x(0.145), 0.56, 0.07], [-0.1, 0, 0], 'Poleyn');
    for (const z of [-1, 1]) part(L + 'Leg', cbox(0.02, 0.07, 0.07, { c: 0.4 }), 'armor', [x(0.145) + z * 0.07, 0.555, 0.02], null, 'PoleynWing');
    part(L + 'Leg', cbox(0.165, 0.38, 0.2, { tt: 0.82, tb: 1.06, ttz: 0.85, tbz: 1.08, ridge: 0.03 }), 'armor', [x(0.148), 0.31, -0.012], null, 'Greave');
    part(L + 'Leg', cbox(0.012, 0.3, 0.012), 'gold', [x(0.148), 0.32, 0.112], [-0.07, 0, 0], 'GreaveTrim');
    part(L + 'Leg', cbox(0.02, 0.22, 0.13), 'frame', [x(0.065), 0.31, -0.01], null, 'GreaveInner');
    part(L + 'Foot', sph(0.045), 'frame', [x(0.15), 0.11, 0], null, 'Ankle');
    part(L + 'Foot', cbox(0.12, 0.08, 0.17, { tt: 0.75, ridge: 0.02 }), 'armor', [x(0.152), 0.07, 0.02], null, 'Sabaton');
    part(L + 'Foot', cbox(0.11, 0.05, 0.08), 'armor', [x(0.152), 0.035, 0.12], null, 'SabatonToe');
    part(L + 'Foot', cyl(0.0, 0.06, 0.09, 4), 'armor', [x(0.152), 0.035, 0.2], [Math.PI / 2, Math.PI / 4, 0], 'ToePoint');
    part(L + 'Foot', cbox(0.1, 0.08, 0.06, { tt: 0.7 }), 'frame', [x(0.152), 0.05, -0.08], null, 'Heel');
    part(L + 'Foot', cbox(0.13, 0.02, 0.3, { c: 0.4 }), 'frame', [x(0.152), 0.01, 0.05], null, 'Sole');
  }
  /* ---------- weapons ---------- */
  const rifle = grp('RightHand', [-0.352, 0.85, 0.03], null, 'BeamRifle');
  rifle.add$(cbox(0.07, 0.52, 0.1), 'frame', [0, -0.1, 0.01]);
  rifle.add$(cbox(0.075, 0.32, 0.07), 'armor', [0, 0.0, 0.055]);
  rifle.add$(cbox(0.012, 0.16, 0.012), 'eye', [0, 0.02, 0.092]);
  rifle.add$(cbox(0.05, 0.14, 0.05), 'armor', [0, -0.3, -0.05]);
  rifle.add$(cyl(0.026, 0.026, 0.34, 8), 'frame', [0, -0.5, 0.0]);
  rifle.add$(cyl(0.035, 0.035, 0.05, 8), 'frame', [0, -0.68, 0.0]);
  rifle.add$(cbox(0.05, 0.2, 0.08), 'armor', [0, 0.22, -0.01]);
  rifle.add$(cbox(0.035, 0.03, 0.09), 'frame', [0, 0.0, -0.06], [0.4, 0, 0]);
  // beam sword: navy grip, golden cross-guard and pommel, straight cyan blade
  const sword = grp('RightHand', [-0.35, 0.87, 0.03], [Math.PI / 2 + 0.5, 0, 0.15], 'BeamSword');
  sword.add$(cyl(0.017, 0.017, 0.18, 8), 'cloth', [0, 0, 0]);
  sword.add$(sph(0.025), 'gold', [0, -0.1, 0]);
  sword.add$(cbox(0.2, 0.025, 0.03, { c: 0.4 }), 'gold', [0, 0.1, 0]);
  for (const s of [-1, 1]) sword.add$(cbox(0.03, 0.04, 0.035, { c: 0.4 }), 'gold', [s * 0.1, 0.1, 0]);
  sword.add$(cbox(0.03, 0.05, 0.035, { tt: 0.5 }), 'gold', [0, 0.135, 0]);
  sword.add$(cbox(0.05, 0.72, 0.012, { tt: 0.8, c: 0.05 }), 'beam', [0, 0.52, 0]);
  sword.add$(poly([[-0.02, 0], [0.02, 0], [0, 0.08]], 0.012), 'beam', [0, 0.88, 0]);
  // kite shield on the left forearm, facing outwards
  const shield = grp('LeftForeArm', [0.43, 1.05, 0.02], [0, Math.PI / 2, 0], 'Shield');
  shield.add$(poly(KITE, 0.03, 1.08), 'gold', [0, 0, -0.006]);
  shield.add$(poly(KITE, 0.04, 1.0), 'cloth', [0, 0, 0.002]);
  shield.add$(cbox(0.04, 0.46, 0.012, { c: 0.1 }), 'gold', [0, -0.02, 0.026]);
  shield.add$(cbox(0.28, 0.04, 0.012, { c: 0.1 }), 'gold', [0, 0.12, 0.026]);
  for (const [px, py, r] of [[0, 0.21, 0], [0.14, 0.12, -Math.PI / 2], [-0.14, 0.12, Math.PI / 2]]) shield.add$(poly([[-0.04, 0.03], [0.04, 0.03], [0.015, -0.01], [-0.015, -0.01]], 0.012), 'gold', [px, py, 0.027], [0, 0, r]);
  shield.add$(cbox(0.07, 0.12, 0.05), 'frame', [0, 0.02, -0.035]);

  /* ---------- skinning (rigid weights; one SkinnedMesh per weapon set and material) ---------- */
  root.updateMatrixWorld(true);
  const boneList = Object.keys(JOINTS).map(n => bones[n]), skeleton = new THREE.Skeleton(boneList);
  const setOf = o => { for (let p = o; p; p = p.parent) { if (p === rifle) return 'Rifle'; if (p === sword) return 'Sword'; if (p === shield) return 'Shield'; } return 'Body'; };
  const buckets = {}, rigid = [];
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
    const key = setOf(m) + '|' + m.material.name; (buckets[key] = buckets[key] || []).push(g);
  }
  for (const b of boneList) for (const c of [...b.children]) if (!c.isBone) b.remove(c);
  const sets = { Body: [], Rifle: [], Sword: [], Shield: [] };
  for (const key in buckets) {
    const [set, mat] = key.split('|'), sm = new THREE.SkinnedMesh(mergeGeometries(buckets[key]), M[mat]);
    sm.name = set + '_' + mat; sm.castShadow = true; sm.frustumCulled = false; root.add(sm); sm.bind(skeleton); sets[set].push(sm);
  }
  function setPalette(key) { const P = PALETTES[key]; for (const k in P) M[k].color.setHex(P[k]); }
  function setWeapon(w) { const v = { Rifle: w === 'rifle', Sword: w === 'sword', Shield: w === 'sword' || w === 'rifle+shield' }; for (const k in v) for (const m of sets[k]) m.visible = v[k]; }
  setPalette('standard'); setWeapon('rifle');
  return { root, bones, skeleton, M, setPalette, setWeapon, hipsRest: W.Hips.toArray() };
}
