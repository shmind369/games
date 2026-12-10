// VR-07S KAZE - a samurai-type virtual combat frame, built procedurally from faceted armour parts.
// The skeleton uses the NPC GENERATOR bone names (identity rest rotations, world-aligned axes; the frame faces +Z and its
// left is +X). Every armour part is a rigid mesh parented to a bone, so the frame animates like a real machine.
import { mergeGeometries } from '../car-dent/vendor/utils/BufferGeometryUtils.js';

export const JOINTS = {
  Hips: [null, [0, 1.02, 0]], Spine: ['Hips', [0, 1.12, 0]], Chest: ['Spine', [0, 1.3, 0]], Neck: ['Chest', [0, 1.6, 0]], Head: ['Neck', [0, 1.67, 0]],
  LeftShoulder: ['Chest', [0.08, 1.55, 0]], LeftArm: ['LeftShoulder', [0.3, 1.55, 0]], LeftForeArm: ['LeftArm', [0.33, 1.22, 0]], LeftHand: ['LeftForeArm', [0.35, 0.93, 0]],
  RightShoulder: ['Chest', [-0.08, 1.55, 0]], RightArm: ['RightShoulder', [-0.3, 1.55, 0]], RightForeArm: ['RightArm', [-0.33, 1.22, 0]], RightHand: ['RightForeArm', [-0.35, 0.93, 0]],
  LeftUpLeg: ['Hips', [0.12, 0.98, 0]], LeftLeg: ['LeftUpLeg', [0.14, 0.55, 0]], LeftFoot: ['LeftLeg', [0.15, 0.11, 0]],
  RightUpLeg: ['Hips', [-0.12, 0.98, 0]], RightLeg: ['RightUpLeg', [-0.14, 0.55, 0]], RightFoot: ['RightLeg', [-0.15, 0.11, 0]],
};
export const PALETTES = {
  standard: { white: 0xe6e7ee, navy: 0x2b2f6b, red: 0xc3262f, gold: 0xd9a42b, frame: 0x2b2d35, hand: 0x3b3d46 },
  red: { white: 0xb8262b, navy: 0x5e1418, red: 0xe9e3d8, gold: 0xd9a42b, frame: 0x26252a, hand: 0x35343a },
  navy: { white: 0x2e3570, navy: 0x1b1e44, red: 0x9aa0b8, gold: 0xd9a42b, frame: 0x24252d, hand: 0x33353e },
  green: { white: 0x6c7843, navy: 0xdcd8c6, red: 0x47502c, gold: 0xd9a42b, frame: 0x2a2c26, hand: 0x3a3c34 },
};

export function buildKaze(THREE) {
  const root = new THREE.Group(); root.name = 'KAZE';
  /* ---------- materials ---------- */
  const std = (name, o) => { const m = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.15, flatShading: true, ...o }); m.name = name; return m; };
  const M = {
    white: std('white', { roughness: 0.4 }), navy: std('navy', { roughness: 0.45 }), red: std('red'), gold: std('gold', { metalness: 0.6, roughness: 0.3 }),
    frame: std('frame', { roughness: 0.6, metalness: 0.3 }), hand: std('hand', { roughness: 0.55, metalness: 0.3 }),
    eye: std('eye', { color: 0x9ff8ff, emissive: 0x2fe0ff, emissiveIntensity: 1.6, flatShading: false }),
    beam: std('beam', { color: 0xc8fbff, emissive: 0x38c8ff, emissiveIntensity: 2.2, transparent: true, opacity: 0.92, flatShading: false }),
    wrap: std('wrap', { color: 0x8a1c24, roughness: 0.8 }),
  };
  /* ---------- skeleton ---------- */
  const bones = {}, W = {};
  for (const [name, [parent, p]] of Object.entries(JOINTS)) {
    const b = new THREE.Bone(); b.name = name; bones[name] = b; W[name] = new THREE.Vector3(...p);
    if (parent) { b.position.copy(W[name]).sub(W[parent]); bones[parent].add(b); } else { b.position.copy(W[name]); root.add(b); }
  }
  /* ---------- geometry helpers ---------- */
  // faceted armour block: rectangle with chamfered corners, extruded with a bevel; optional taper (scale at the bottom / top)
  // o.ridge: centre ridge (m). The plate is cut into four vertical strips (x = 0, ±half/2) and the front of each strip is
  // tilted, so from the front there is a sharp ridge down the middle and a shallower fold either side; every facet stays flat.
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
    const bev = Math.min(d * 0.2, 0.012);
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
    for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + h / 2) / h, sx = tb + (tt - tb) * t, sz = tbz + (ttz - tbz) * t; p.setX(i, p.getX(i) * sx); p.setZ(i, p.getZ(i) * sz + (o.lean || 0) * (t - 0.5) * h); }
    g.computeVertexNormals(); return g;
  }
  const cyl = (r0, r1, h, seg = 10) => new THREE.CylinderGeometry(r0, r1, h, seg);
  const sph = r => new THREE.SphereGeometry(r, 12, 9);
  // a part placed at a world (rest) position, parented to a bone
  function part(bone, geo, mat, pos, rot, name) {
    const m = new THREE.Mesh(geo, M[mat]); m.name = name || (bone + '_' + mat);
    m.position.set(pos[0], pos[1], pos[2]).sub(W[bone]); if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    m.castShadow = true; bones[bone].add(m); return m;
  }
  // a group of parts around a pivot (world position), parented to a bone
  function grp(bone, pivot, rot, name) {
    const g = new THREE.Group(); g.name = name; g.position.set(...pivot).sub(W[bone]); if (rot) g.rotation.set(...rot); bones[bone].add(g);
    g.add$ = (geo, mat, pos, r) => { const m = new THREE.Mesh(geo, M[mat]); m.position.set(...pos); if (r) m.rotation.set(...r); m.castShadow = true; g.add(m); return m; };
    return g;
  }

  /* ---------- head: navy helmet, white face mask, cyan visor, golden V horns ---------- */
  part('Neck', cyl(0.045, 0.055, 0.12), 'frame', [0, 1.63, 0]);
  part('Head', cbox(0.17, 0.15, 0.19, { tb: 0.9, tt: 0.85, ridge: 0.025 }), 'navy', [0, 1.77, -0.015], null, 'Helmet');
  part('Head', cbox(0.19, 0.05, 0.2, { c: 0.3 }), 'navy', [0, 1.725, -0.02], null, 'HelmetBrim');
  part('Head', cbox(0.11, 0.1, 0.05, { tb: 0.55, tt: 1, ridge: 0.018 }), 'white', [0, 1.715, 0.07], null, 'FaceMask');
  part('Head', cbox(0.15, 0.035, 0.08, { tb: 1, tt: 0.7, c: 0.4, ridge: 0.03 }), 'navy', [0, 1.785, 0.065], [0.25, 0, 0], 'Brow');
  // the visor follows the two centre facets of the face mask
  for (const s of [-1, 1]) part('Head', cbox(0.056, 0.022, 0.012, { c: 0.4 }), 'eye', [s * 0.027, 1.752, 0.104], [0, s * Math.atan2(0.018 * 0.55, 0.0275), 0], 'Visor');
  for (const s of [-1, 1]) {
    part('Head', cbox(0.03, 0.075, 0.1, { tb: 0.8, tt: 0.9 }), 'white', [s * 0.075, 1.705, 0.03], [0, s * 0.25, s * 0.1], 'Cheek');
    part('Head', cbox(0.03, 0.08, 0.13, { tb: 1.3 }), 'navy', [s * 0.095, 1.7, -0.07], [0.35, s * 0.4, s * 0.35], 'NeckGuard');
    part('Head', cbox(0.03, 0.045, 0.06, { tt: 0.7 }), 'white', [s * 0.1, 1.755, -0.01], [0, 0, s * -0.2], 'Ear');
  }
  for (let k = 0; k < 3; k++) part('Head', new THREE.BoxGeometry(0.008, 0.035, 0.012), 'frame', [(k - 1) * 0.022, 1.69, k === 1 ? 0.106 : 0.1], null, 'MouthSlit');
  part('Head', cbox(0.05, 0.06, 0.02, { tb: 0.4 }), 'gold', [0, 1.815, 0.088], [-0.2, 0, 0], 'Crest');
  {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0); sh.lineTo(0.035, -0.014); sh.lineTo(0.2, 0.07); sh.lineTo(0.3, 0.2); sh.lineTo(0.315, 0.27); sh.lineTo(0.285, 0.255); sh.lineTo(0.2, 0.125); sh.lineTo(0, 0.045); sh.closePath();
    const hg = new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 }); hg.translate(0, 0, -0.006);
    for (const s of [-1, 1]) { const m = part('Head', hg, 'gold', [s * 0.01, 1.8, 0.09], [-0.25, s * -0.15, 0], 'Horn'); m.scale.x = s; }
  }
  /* ---------- torso ---------- */
  part('Chest', cbox(0.36, 0.25, 0.24, { tb: 0.78, tbz: 0.85, ridge: 0.02 }), 'navy', [0, 1.44, 0.005], null, 'ChestCore');
  part('Chest', cbox(0.22, 0.14, 0.04, { tb: 0.7, ridge: 0.035 }), 'navy', [0, 1.43, 0.13], [-0.08, 0, 0], 'ChestPlate');
  for (const s of [-1, 1]) {
    part('Chest', cbox(0.15, 0.1, 0.23), 'white', [s * 0.15, 1.54, 0], [0, 0, s * -0.12], 'Collar');
    part('Chest', cbox(0.05, 0.035, 0.02), 'gold', [s * 0.1, 1.5, 0.137], [0, s * 0.15, s * 0.3], 'ChestVent');
    part('Chest', cbox(0.08, 0.16, 0.2, { tb: 0.8 }), 'white', [s * 0.16, 1.4, 0.0], null, 'Flank');
    part('Chest', cyl(0.03, 0.04, 0.06, 8), 'frame', [s * 0.06, 1.38, -0.2], [Math.PI / 2, 0, 0], 'Thruster');
  }
  part('Chest', cbox(0.24, 0.22, 0.08), 'navy', [0, 1.42, -0.15], null, 'Backpack');
  part('Chest', cbox(0.18, 0.04, 0.09), 'white', [0, 1.54, -0.15], null, 'BackpackTop');
  part('Spine', cbox(0.22, 0.17, 0.16, { tb: 0.9, tt: 1.1 }), 'frame', [0, 1.24, 0], null, 'Abdomen');
  for (let k = 0; k < 2; k++) part('Spine', cbox(0.13, 0.05, 0.03), 'frame', [0, 1.2 + k * 0.065, 0.085], null, 'AbsPlate');
  /* ---------- waist and samurai skirt (kusazuri) ---------- */
  part('Hips', cbox(0.26, 0.13, 0.18), 'frame', [0, 1.03, 0], null, 'Pelvis');
  part('Hips', cbox(0.32, 0.055, 0.22, { ridge: 0.02 }), 'white', [0, 1.11, 0], null, 'Belt');
  part('Hips', cbox(0.05, 0.04, 0.02), 'gold', [0, 1.11, 0.134], null, 'Buckle');
  { const g = grp('Hips', [0, 1.08, 0.12], [-0.12, 0, 0], 'Tabard');
    g.add$(cbox(0.19, 0.26, 0.03, { tb: 1.2, ridge: 0.025 }), 'navy', [0, -0.13, 0]); g.add$(cbox(0.23, 0.03, 0.035, { c: 0.1, ridge: 0.027 }), 'red', [0, -0.265, 0]);
    g.add$(cbox(0.03, 0.02, 0.01), 'gold', [0.05, -0.04, 0.03]); }
  for (const s of [-1, 1]) {
    const g = grp('Hips', [s * 0.17, 1.09, 0.0], [0, 0, s * 0.3], 'SideSkirt');
    g.add$(cbox(0.035, 0.24, 0.22, { tb: 1.1, tbz: 1.15 }), 'white', [s * 0.02, -0.12, 0]);
    g.add$(cbox(0.012, 0.18, 0.16, { tb: 1, tbz: 1.1 }), 'navy', [s * 0.04, -0.11, 0]);
    g.add$(cbox(0.04, 0.025, 0.24, { c: 0.1 }), 'red', [s * 0.022, -0.245, 0]);
  }
  { const g = grp('Hips', [0, 1.08, -0.11], [0.15, 0, 0], 'RearSkirt'); g.add$(cbox(0.26, 0.22, 0.03, { tb: 1.15 }), 'white', [0, -0.11, 0]); g.add$(cbox(0.18, 0.15, 0.01), 'navy', [0, -0.1, -0.02]); }
  /* ---------- arms ---------- */
  for (const s of [1, -1]) {
    const L = s > 0 ? 'Left' : 'Right', x = v => s * v;
    part(L + 'Shoulder', cyl(0.04, 0.04, 0.16, 8), 'frame', [x(0.2), 1.55, 0], [0, 0, Math.PI / 2], 'ShoulderAxle');
    part(L + 'Arm', sph(0.065), 'frame', [x(0.3), 1.55, 0], null, 'ShoulderJoint');
    part(L + 'Arm', cbox(0.17, 0.12, 0.2, { tt: 0.85, ridge: 0.02 }), 'white', [x(0.32), 1.6, 0], [0, 0, x(-0.15)], 'ShoulderCap');
    // the large sode (shoulder shield): navy plate, red top band, gold lower edge
    const sode = grp(L + 'Arm', [x(0.39), 1.66, 0], [0, 0, x(0.3)], 'Sode');
    sode.add$(cbox(0.045, 0.27, 0.27, { tbz: 1.1 }), 'navy', [x(0.03), -0.14, 0]);
    sode.add$(cbox(0.052, 0.05, 0.275, { c: 0.1 }), 'red', [x(0.032), -0.02, 0]);
    sode.add$(cbox(0.05, 0.025, 0.3, { c: 0.1 }), 'gold', [x(0.03), -0.275, 0]);
    sode.add$(cbox(0.05, 0.012, 0.2), 'red', [x(0.034), -0.16, 0]);
    part(L + 'Arm', cyl(0.045, 0.04, 0.3, 8), 'frame', [x(0.315), 1.37, 0], null, 'UpperArmFrame');
    part(L + 'Arm', cbox(0.11, 0.17, 0.12, { tb: 0.85, ridge: 0.015 }), 'white', [x(0.318), 1.36, 0], null, 'UpperArm');
    part(L + 'ForeArm', sph(0.05), 'frame', [x(0.33), 1.22, 0], null, 'Elbow');
    part(L + 'ForeArm', cbox(0.08, 0.06, 0.1), 'white', [x(0.33), 1.235, -0.045], [0.4, 0, 0], 'ElbowGuard');
    part(L + 'ForeArm', cbox(0.13, 0.25, 0.14, { tt: 0.82, tb: 0.9, ridge: 0.02 }), 'white', [x(0.337), 1.065, 0], null, 'ForeArm');
    part(L + 'ForeArm', cbox(0.012, 0.15, 0.07), 'red', [x(0.405), 1.08, 0], null, 'ForeArmStripe');
    part(L + 'ForeArm', cbox(0.12, 0.035, 0.13), 'navy', [x(0.338), 0.955, 0], null, 'Cuff');
    // fist
    part(L + 'Hand', cbox(0.06, 0.09, 0.09), 'hand', [x(0.35), 0.875, 0.005], null, 'Palm');
    part(L + 'Hand', cbox(0.07, 0.05, 0.085, { c: 0.35 }), 'hand', [x(0.345), 0.835, 0.025], null, 'Fingers');
    part(L + 'Hand', cbox(0.035, 0.045, 0.03), 'hand', [x(0.33), 0.87, 0.06], [0, 0, x(0.3)], 'Thumb');
    part(L + 'Hand', cbox(0.065, 0.045, 0.075), 'white', [x(0.37), 0.885, 0.0], null, 'HandGuard');
  }
  /* ---------- legs ---------- */
  for (const s of [1, -1]) {
    const L = s > 0 ? 'Left' : 'Right', x = v => s * v;
    part(L + 'UpLeg', sph(0.065), 'frame', [x(0.12), 0.98, 0], null, 'HipJoint');
    part(L + 'UpLeg', cyl(0.06, 0.05, 0.4, 8), 'frame', [x(0.13), 0.77, 0], null, 'ThighFrame');
    part(L + 'UpLeg', cbox(0.17, 0.34, 0.19, { tb: 0.75, tbz: 0.8, ridge: 0.025 }), 'white', [x(0.137), 0.77, 0.0], null, 'Thigh');
    part(L + 'UpLeg', cbox(0.07, 0.07, 0.02, { tb: 0.3, ridge: 0.012 }), 'red', [x(0.137), 0.645, 0.088], [-0.1, 0, 0], 'ThighMark');
    part(L + 'Leg', sph(0.06), 'frame', [x(0.14), 0.55, 0], null, 'KneeJoint');
    part(L + 'Leg', cbox(0.12, 0.14, 0.08, { tb: 0.7, ridge: 0.03 }), 'white', [x(0.145), 0.56, 0.07], [-0.1, 0, 0], 'KneeCap');
    part(L + 'Leg', cbox(0.17, 0.39, 0.2, { tt: 0.82, tb: 1.08, ttz: 0.85, tbz: 1.1, ridge: 0.03 }), 'white', [x(0.148), 0.31, -0.012], null, 'Shin');
    part(L + 'Leg', cbox(0.08, 0.15, 0.02, { tb: 0.35, ridge: 0.015 }), 'red', [x(0.148), 0.42, 0.1], [-0.12, 0, 0], 'ShinMark');
    part(L + 'Leg', cbox(0.02, 0.22, 0.13), 'frame', [x(0.065), 0.31, -0.01], null, 'ShinInner');
    part(L + 'Leg', cbox(0.15, 0.08, 0.05), 'navy', [x(0.148), 0.17, -0.105], null, 'CalfFin');
    part(L + 'Foot', sph(0.045), 'frame', [x(0.15), 0.11, 0], null, 'Ankle');
    part(L + 'Foot', cbox(0.12, 0.075, 0.2, { tt: 0.8, ridge: 0.02 }), 'white', [x(0.152), 0.07, 0.035], null, 'FootTop');
    part(L + 'Foot', cbox(0.125, 0.06, 0.1, { tt: 0.6, c: 0.4, ridge: 0.025 }), 'navy', [x(0.152), 0.035, 0.165], null, 'Toe');
    part(L + 'Foot', cbox(0.115, 0.09, 0.08, { tt: 0.7 }), 'red', [x(0.152), 0.05, -0.065], null, 'Heel');
    part(L + 'Foot', cbox(0.135, 0.025, 0.34, { c: 0.4 }), 'frame', [x(0.152), 0.0125, 0.05], null, 'Sole');
  }
  /* ---------- weapons ---------- */
  // beam rifle, hanging muzzle-down from the right hand
  const rifle = grp('RightHand', [-0.352, 0.85, 0.03], [0, 0, 0], 'BeamRifle');
  rifle.add$(cbox(0.07, 0.5, 0.1), 'navy', [0, -0.1, 0.01]);
  rifle.add$(cbox(0.075, 0.3, 0.07), 'white', [0, 0.0, 0.055]);
  rifle.add$(cbox(0.06, 0.06, 0.06), 'red', [0, -0.33, 0.03]);
  rifle.add$(cbox(0.05, 0.14, 0.05), 'white', [0, -0.3, -0.05]);
  rifle.add$(cyl(0.024, 0.024, 0.34, 8), 'frame', [0, -0.5, 0.0]);
  rifle.add$(cyl(0.033, 0.033, 0.05, 8), 'frame', [0, -0.68, 0.0]);
  rifle.add$(cbox(0.05, 0.2, 0.08), 'white', [0, 0.22, -0.01]);
  rifle.add$(cbox(0.05, 0.05, 0.1), 'frame', [0, 0.34, -0.01]);
  rifle.add$(cbox(0.03, 0.1, 0.03), 'frame', [0, 0.05, 0.09]);
  rifle.add$(cbox(0.035, 0.03, 0.09), 'frame', [0, 0.0, -0.06], [0.4, 0, 0]);
  // beam katana: hilt with red wrap and golden guard; the cyan blade is only lit when drawn
  function katana(name) {
    const g = new THREE.Group(); g.name = name;
    const add = (geo, mat, pos, r) => { const m = new THREE.Mesh(geo, M[mat]); m.position.set(...pos); if (r) m.rotation.set(...r); m.castShadow = true; g.add(m); return m; };
    add(cyl(0.017, 0.017, 0.2, 8), 'wrap', [0, 0, 0]);
    for (let k = 0; k < 5; k++) add(cbox(0.026, 0.012, 0.026, { c: 0.4 }), 'frame', [0, -0.08 + k * 0.04, 0], [0, 0.78, 0]);
    add(cyl(0.02, 0.02, 0.02, 8), 'gold', [0, -0.105, 0]);
    add(cyl(0.045, 0.045, 0.012, 12), 'gold', [0, 0.106, 0]);
    add(cyl(0.022, 0.02, 0.03, 8), 'frame', [0, 0.126, 0]);
    const bg = new THREE.BoxGeometry(0.012, 0.75, 0.034, 1, 12, 1), p = bg.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + 0.375) / 0.75; p.setZ(i, p.getZ(i) * (1 - 0.6 * t * t) - 0.06 * t * t); }
    bg.computeVertexNormals(); bg.translate(0, 0.375 + 0.14, 0);
    const blade = add(bg, 'beam', [0, 0, 0]); blade.name = 'Blade';
    return g;
  }
  const kDrawn = katana('BeamKatana');   // in the right fist
  kDrawn.position.set(0, -0.06, 0.03); kDrawn.rotation.set(Math.PI / 2 + 0.5, 0, -0.15); bones.RightHand.add(kDrawn);
  const kSheathed = katana('KatanaHilt'); kSheathed.getObjectByName('Blade').visible = false;
  kSheathed.position.set(0.255, 1.08, 0.115).sub(W.Hips); kSheathed.rotation.set(Math.PI + 0.9, 0, 0.12); bones.Hips.add(kSheathed);
  // scabbard on the left hip
  const sc = grp('Hips', [0.26, 1.0, 0.02], [0.9, 0, -0.12], 'Scabbard'); sc.add$(cbox(0.04, 0.6, 0.05, { c: 0.4 }), 'navy', [0, -0.32, 0]); sc.add$(cbox(0.045, 0.03, 0.055), 'gold', [0, -0.03, 0]);

  /* ---------- skinning: every part is baked into SkinnedMeshes (one per material and weapon set) bound to the
     skeleton, each vertex weighted 100% to the bone its part hangs from (rigid skinning, like a real machine) ---------- */
  root.updateMatrixWorld(true);
  const boneList = Object.keys(JOINTS).map(n => bones[n]), skeleton = new THREE.Skeleton(boneList);
  const setOf = o => { for (let p = o; p; p = p.parent) { if (p === rifle) return 'Rifle'; if (p === kDrawn) return 'Katana'; if (p === kSheathed) return 'KatanaHilt'; } return 'Body'; };
  const buckets = {}, rigid = [];
  root.traverse(o => { if (o.isMesh) { if (o.visible) rigid.push(o); else o.parent.remove(o); } });   // (the sheathed blade is never shown)
  for (const m of rigid) {
    let bone = m.parent; while (!bone.isBone) bone = bone.parent;
    const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', src.attributes.position); g.setAttribute('normal', src.attributes.normal);
    g.applyMatrix4(m.matrixWorld);
    if (m.matrixWorld.determinant() < 0) {   // mirrored part: restore the triangle winding
      for (const k of ['position', 'normal']) { const a = g.attributes[k]; for (let i = 0; i < a.count; i += 3) for (let c = 0; c < 3; c++) { const t = a.array[(i + 1) * 3 + c]; a.array[(i + 1) * 3 + c] = a.array[(i + 2) * 3 + c]; a.array[(i + 2) * 3 + c] = t; } }
    }
    const n = g.attributes.position.count, bi = boneList.indexOf(bone), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { si[i * 4] = bi; sw[i * 4] = 1; }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    const key = setOf(m) + '|' + m.material.name; (buckets[key] = buckets[key] || []).push(g);
  }
  // drop the rigid parts and their (now empty) holder groups, keep only the bones
  for (const b of boneList) for (const c of [...b.children]) if (!c.isBone) b.remove(c);
  const sets = { Body: [], Rifle: [], Katana: [], KatanaHilt: [] };
  for (const key in buckets) {
    const [set, mat] = key.split('|'), sm = new THREE.SkinnedMesh(mergeGeometries(buckets[key]), M[mat]);
    sm.name = set + '_' + mat; sm.castShadow = true; sm.frustumCulled = false;
    root.add(sm); sm.bind(skeleton); sets[set].push(sm);
  }
  function setPalette(key) { const P = PALETTES[key]; for (const k in P) M[k].color.setHex(P[k]); }
  function setWeapon(w) { const v = { Rifle: w === 'rifle', Katana: w === 'katana', KatanaHilt: w !== 'katana' }; for (const k in v) for (const m of sets[k]) m.visible = v[k]; }
  setPalette('standard'); setWeapon('rifle');
  return { root, bones, skeleton, M, setPalette, setWeapon, hipsRest: W.Hips.toArray() };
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
  // Idle: wide heroic stance, slow breathing (5 keys)
  const idleK = b => ({
    hips: [0, -0.015 - 0.006 * b, 0], Spine: [-0.02 - 0.015 * b, 0, 0], Chest: [-0.03 - 0.02 * b, 0, 0], Head: [0.04 + 0.02 * b, 0.05 * b, 0],
    LeftArm: [0.02, 0, 0.1 + 0.02 * b], RightArm: [0.02, 0, -0.08 - 0.02 * b], LeftForeArm: [-0.15, 0, 0], RightForeArm: [-0.12, 0, 0],
    LeftUpLeg: [0, 0, 0.13], RightUpLeg: [0, 0, -0.13], LeftLeg: [0.03 + 0.02 * b, 0, 0], RightLeg: [0.03 + 0.02 * b, 0, 0],
    LeftFoot: [0, 0, -0.13], RightFoot: [0, 0, 0.13],
  });
  const idle = clip('Idle', [[0, idleK(0)], [0.9, idleK(1)], [1.8, idleK(0.3)], [2.6, idleK(1)], [3.4, idleK(0)]]);
  // Walk: heavy mechanical stride (7 keys, the last equals the first)
  const walkK = a => {
    const s = Math.sin(a), c = Math.cos(a);
    return {
      hips: [0, -0.03 + 0.02 * Math.abs(c), 0], Hips: [0, 0.08 * s, 0], Spine: [0.04, -0.05 * s, 0], Chest: [0.02, -0.06 * s, 0], Head: [0, 0.1 * s, 0],
      LeftArm: [0.3 * s, 0, 0.1], RightArm: [-0.3 * s, 0, -0.1], LeftForeArm: [-0.25 - 0.15 * Math.max(0, -s), 0, 0], RightForeArm: [-0.25 - 0.15 * Math.max(0, s), 0, 0],
      LeftUpLeg: [-0.42 * s, 0, 0.03], RightUpLeg: [0.42 * s, 0, -0.03],
      LeftLeg: [0.05 + 0.55 * Math.max(0, Math.sin(a + 0.9)), 0, 0], RightLeg: [0.05 + 0.55 * Math.max(0, Math.sin(a + Math.PI + 0.9)), 0, 0],
      LeftFoot: [0.25 * s * 0.6, 0, -0.03], RightFoot: [-0.25 * s * 0.6, 0, 0.03],
    };
  };
  const walk = clip('Walk', [0, 1, 2, 3, 4, 5, 6].map(k => [Math.round(k / 6 * 1400) / 1000, walkK(k / 6 * Math.PI * 2)]));
  return [idle, walk];
}
