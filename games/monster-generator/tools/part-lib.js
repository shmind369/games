/*
 * MONSTER GENERATOR - part asset builder (runs in a browser page, see build-assets.html)
 *
 * Parts are rigid meshes authored in a "slot space" shared by every rig, so one library serves all rigs:
 *   head   origin = bottom centre of the head, nominal size 1, front +Z
 *   torso  origin = centre, upright (height 0.96, radius ~0.38)  - rigs rotate / scale it
 *   neck   origin = base, grows +Y, length 1
 *   arm/leg origin = joint, hangs -Y, length 1 (legs end in a foot toward +Z)
 *   wing   origin = shoulder, spreads +X in the XZ plane (rigs mirror it for the other side)
 *   tail   origin = base, grows -Z, length 1
 *   horn/fang/claw/deco  authored in the anchor space of the part they sit on (see "anchors")
 * Each part carries meta (id, name, anchors, prefer) in its node extras; assets/manifest.json is built from it.
 */
(function () {
  'use strict';
  const V = THREE.Vector3, PI = Math.PI;

  const MATS = {
    Skin: { color: 0x6fae5c }, Belly: { color: 0xe8d9a0 }, Horn: { color: 0xefe4c8 },
    Eye_White: { color: 0xffffff, emissive: 0x555555 }, Iris: { color: 0xf2b705 }, Pupil: { color: 0x14101a }, Mouth: { color: 0x3a1a25 },
    Highlight: { color: 0xffffff, emissive: 0xffffff }, Vein: { color: 0xc0202a }, Eye_Void: { color: 0xdfe3e6, emissive: 0x2a2c2e }, Eye_Cloud: { color: 0xf4f6f7, emissive: 0x3a3c3e },
    Wing: { color: 0x9a4fb8, side: THREE.DoubleSide }, WingGlass: { color: 0xbfe8ff, side: THREE.DoubleSide, transparent: true, opacity: 0.55 },
    Deco: { color: 0xe0643a, side: THREE.DoubleSide },
  };
  function makeMaterial(name) {
    const d = MATS[name];
    const m = new THREE.MeshStandardMaterial({ name, color: d.color, roughness: 0.78, metalness: 0, side: d.side || THREE.FrontSide,
      transparent: !!d.transparent, opacity: d.opacity == null ? 1 : d.opacity });
    if (d.emissive) m.emissive = new THREE.Color(d.emissive);
    return m;
  }

  /* ---------- tiny modelling kit: every primitive is transformed and merged per material ---------- */
  const arr3 = v => Array.isArray(v) ? v : [v, v, v];
  class Part {
    constructor() { this.items = {}; }
    put(mat, geo, p, r, s) {
      const m = new THREE.Matrix4().compose(new V(...(p || [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(r || [0, 0, 0]))), new V(...(s || [1, 1, 1])));
      geo.applyMatrix4(m); geo.deleteAttribute('uv');
      if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]);   // faceted shapes (icosahedra) come unindexed
      (this.items[mat] = this.items[mat] || []).push(geo); return this;
    }
    sph(mat, p, r, o = {}) { const seg = o.seg || 18; return this.put(mat, new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)), p, o.rot, arr3(r)); }
    cyl(mat, p, rt, rb, h, o = {}) { return this.put(mat, new THREE.CylinderGeometry(rt, rb, h, o.seg || 14, 1), p, o.rot); }
    cone(mat, p, r, h, o = {}) { return this.put(mat, new THREE.ConeGeometry(r, h, o.seg || 12, 1), p, o.rot); }
    // spherical cap around the origin (top cap of a sphere), used for eyelids that hug the eyeball
    cap(mat, r, theta, rot) { return this.put(mat, new THREE.SphereGeometry(r, 26, 10, 0, Math.PI * 2, 0, theta), [0, 0, 0], rot); }
    ico(mat, p, r, o = {}) { return this.put(mat, new THREE.IcosahedronGeometry(1, o.detail || 0), p, o.rot, arr3(r)); }
    box(mat, p, size, o = {}) { return this.put(mat, new THREE.BoxGeometry(...size), p, o.rot); }
    tor(mat, p, R, r, o = {}) { return this.put(mat, new THREE.TorusGeometry(R, r, 8, 24), p, o.rot); }
    // tapered cylinder from a to b (r1 at a, r2 at b)
    lim(mat, a, b, r1, r2, seg = 10) {
      const A = new V(...a), D = new V(...b).sub(A), len = D.length();
      const q = new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), D.clone().normalize());
      const g = new THREE.CylinderGeometry(r2, r1, len, seg, 1);
      return this.put(mat, g, A.clone().addScaledVector(D, 0.5).toArray(), new THREE.Euler().setFromQuaternion(q).toArray().slice(0, 3));
    }
    // chain of limbs joined by spheres; radii per point
    chain(mat, pts, radii, seg) {
      for (let i = 0; i < pts.length - 1; i++) this.lim(mat, pts[i], pts[i + 1], radii[i], radii[i + 1], seg);
      pts.forEach((p, i) => this.sph(mat, p, radii[i], { seg: 12 })); return this;
    }
    // flat polygon (convex fan around its centroid), double sided materials recommended
    poly(mat, pts) {
      const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length, a[2] + p[2] / pts.length], [0, 0, 0]);
      const pos = [...c], idx = [];
      pts.forEach(p => pos.push(...p));
      for (let i = 0; i < pts.length; i++) idx.push(0, 1 + i, 1 + ((i + 1) % pts.length));
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
      g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2));
      return this.put(mat, g);
    }
    // Heads no longer bake their eyes: each eye becomes an "eye" anchor (centre, gaze direction, size),
    // and the separate eye parts (normal / angry / mad / sleepy / gentle / menacing / empty) are attached there.
    eye(pos, r, dir = [0, 0, 1]) {
      const d = new V(...dir).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new V(0, 0, 1), d);
      const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
      (this.eyes = this.eyes || []).push({ p: pos.map(v => +v.toFixed(4)), r: [e.x, e.y, e.z].map(v => +v.toFixed(4)), s: r, flip: pos[0] < -1e-6 });
      return this;
    }
    group(meta) {
      const g = new THREE.Group(); g.name = 'Part';
      for (const m of Object.keys(this.items)) {
        const merged = THREE.BufferGeometryUtils.mergeBufferGeometries(this.items[m]);
        const mesh = new THREE.Mesh(merged, makeMaterial(m)); mesh.name = m; g.add(mesh);
      }
      g.userData.monsterPart = meta; return g;
    }
  }

  const PARTS = [];
  const def = (file, meta, build) => PARTS.push({ file, meta, build });
  const ALL = ['humanoid', 'quadruped', 'insect', 'serpentine'];

  /* ======================= HEADS ======================= */
  const head = (n, id, name, prefer, anchors, build) => def(`heads/${id}.glb`, { category: 'head', id, name, prefer, anchors }, p => build(p));
  head(1, 'head_01', 'ぷるぷる頭', ALL, { crown: { p: [0, 0.97, 0.05] }, mouth: { p: [0, 0.3, 0.46] } }, p => {
    p.sph('Skin', [0, 0.5, 0.05], [0.56, 0.5, 0.52], { seg: 22 });
    p.eye([0.22, 0.6, 0.4], 0.16, [0.5, 0.1, 1]); p.eye([-0.22, 0.6, 0.4], 0.16, [-0.5, 0.1, 1]);
    p.sph('Mouth', [0, 0.3, 0.5], [0.16, 0.035, 0.05]);
  });
  head(2, 'head_02', 'ドラゴン頭', ['humanoid', 'quadruped', 'serpentine'], { crown: { p: [0, 0.86, -0.05], s: [0.9, 1, 1] }, mouth: { p: [0, 0.2, 0.6] } }, p => {
    p.sph('Skin', [0, 0.5, -0.05], [0.4, 0.38, 0.45], { seg: 20 });
    p.lim('Skin', [0, 0.42, 0.15], [0, 0.38, 0.78], 0.27, 0.19); p.sph('Skin', [0, 0.38, 0.78], 0.19, { seg: 14 });
    p.lim('Belly', [0, 0.2, 0.18], [0, 0.21, 0.7], 0.15, 0.11);
    p.sph('Mouth', [0, 0.3, 0.74], [0.17, 0.02, 0.08]);
    p.sph('Skin', [0.07, 0.5, 0.86], 0.04, { seg: 8 }); p.sph('Skin', [-0.07, 0.5, 0.86], 0.04, { seg: 8 });
    p.eye([0.25, 0.64, 0.14], 0.1, [1, 0.2, 0.5]); p.eye([-0.25, 0.64, 0.14], 0.1, [-1, 0.2, 0.5]);
  });
  head(3, 'head_03', '一つ目', ['humanoid', 'quadruped', 'insect'], { crown: { p: [0, 1.08, 0] }, mouth: { p: [0, 0.22, 0.5] } }, p => {
    p.sph('Skin', [0, 0.55, 0], [0.58, 0.55, 0.52], { seg: 22 });
    p.eye([0, 0.62, 0.36], 0.32, [0, 0.05, 1]);
    p.cone('Skin', [0, 0.97, 0.3], 0.18, 0.2, { rot: [1.1, 0, 0] });
    p.sph('Mouth', [0, 0.25, 0.5], [0.26, 0.04, 0.05]);
  });
  head(4, 'head_04', 'くちばし頭', ['humanoid', 'insect', 'quadruped'], { crown: { p: [0, 0.94, 0] }, mouth: { p: [0, 0.34, 0.75] } }, p => {
    p.sph('Skin', [0, 0.5, 0], [0.48, 0.46, 0.46], { seg: 20 });
    p.cone('Horn', [0, 0.46, 0.6], 0.24, 0.56, { rot: [PI / 2, 0, 0] }); p.cone('Horn', [0, 0.3, 0.5], 0.17, 0.4, { rot: [PI / 2, 0, 0] });
    p.eye([0.28, 0.64, 0.28], 0.12, [1, 0.3, 0.6]); p.eye([-0.28, 0.64, 0.28], 0.12, [-1, 0.3, 0.6]);
  });
  head(5, 'head_05', 'ガマ頭', ['quadruped', 'serpentine', 'humanoid'], { crown: { p: [0, 0.74, -0.05], s: [1.5, 1, 1] }, mouth: { p: [0, 0.2, 0.4] } }, p => {
    p.sph('Skin', [0, 0.38, 0], [0.72, 0.38, 0.52], { seg: 22 });
    p.sph('Belly', [0, 0.2, 0.2], [0.55, 0.16, 0.34], { seg: 16 });
    p.sph('Mouth', [0, 0.28, 0.48], [0.46, 0.03, 0.04]);
    p.eye([0.34, 0.78, 0.1], 0.19, [0.3, 0.8, 0.5]); p.eye([-0.34, 0.78, 0.1], 0.19, [-0.3, 0.8, 0.5]);
  });
  head(6, 'head_06', '三つ目', ['insect', 'humanoid', 'serpentine'], { crown: { p: [0, 1.0, 0] }, mouth: { p: [0, 0.28, 0.45] } }, p => {
    p.sph('Skin', [0, 0.5, 0], [0.5, 0.5, 0.48], { seg: 20 });
    p.eye([0.22, 0.58, 0.4], 0.13, [0.6, 0.1, 1]); p.eye([-0.22, 0.58, 0.4], 0.13, [-0.6, 0.1, 1]); p.eye([0, 0.82, 0.34], 0.11, [0, 0.4, 1]);
    p.sph('Mouth', [0, 0.28, 0.46], [0.22, 0.04, 0.05]);
    for (const x of [-0.12, -0.04, 0.04, 0.12]) p.cone('Horn', [x, 0.27, 0.45], 0.025, 0.08, { rot: [PI, 0, 0] });
  });

  /* ======================= TORSOS (upright; belly faces +Z, back -Z) ======================= */
  const torso = (id, name, prefer, build) => def(`torsos/${id}.glb`, { category: 'torso', id, name, prefer }, build);
  const belly = p => p.sph('Belly', [0, -0.04, 0.2], [0.3, 0.38, 0.17], { seg: 18 });
  torso('torso_01', 'たまご胴', ALL, p => { p.sph('Skin', [0, 0, 0], [0.38, 0.48, 0.34], { seg: 24 }); belly(p); });
  torso('torso_02', 'たる胴', ['quadruped', 'serpentine', 'humanoid'], p => {
    p.cyl('Skin', [0, 0, 0], 0.36, 0.36, 0.7, { seg: 20 }); p.sph('Skin', [0, 0.35, 0], [0.36, 0.13, 0.34], { seg: 20 }); p.sph('Skin', [0, -0.35, 0], [0.36, 0.13, 0.34], { seg: 20 });
    p.sph('Belly', [0, 0, 0.26], [0.27, 0.4, 0.14], { seg: 18 });
  });
  torso('torso_03', 'とげ胴', ['quadruped', 'humanoid', 'insect'], p => {
    p.sph('Skin', [0, 0, 0], [0.38, 0.48, 0.34], { seg: 24 }); belly(p);
    [[0.3, 0.3], [0.12, 0.34], [-0.08, 0.34], [-0.28, 0.3]].forEach(([y, z], i) => p.cone('Horn', [0, y, -z - 0.04], 0.07, 0.3 - i * 0.02, { rot: [-1.9, 0, 0] }));
    [-1, 1].forEach(x => p.cone('Horn', [x * 0.36, 0.2, -0.05], 0.06, 0.24, { rot: [0, 0, -x * 1.3] }));
  });
  torso('torso_04', 'よろい胴', ['humanoid', 'insect', 'quadruped'], p => {
    p.sph('Skin', [0, 0, 0], [0.37, 0.48, 0.33], { seg: 24 });
    [0.28, 0.06, -0.16, -0.36].forEach((y, i) => p.tor('Belly', [0, y, 0.02], 0.34 - Math.abs(y) * 0.15 + 0.02, 0.04, { rot: [PI / 2, 0, 0] }));
  });

  /* ======================= NECKS ======================= */
  const neck = (id, name, prefer, build) => def(`necks/${id}.glb`, { category: 'neck', id, name, prefer }, build);
  neck('neck_01', 'ふとい首', ALL, p => p.cyl('Skin', [0, 0.5, 0], 0.22, 0.27, 1, { seg: 16 }));
  neck('neck_02', 'ながい首', ['quadruped', 'serpentine', 'humanoid'], p => { p.cyl('Skin', [0, 0.5, 0], 0.11, 0.15, 1, { seg: 14 }); p.cyl('Belly', [0.0, 0.5, 0.06], 0.07, 0.1, 1, { seg: 10 }); });
  neck('neck_03', 'わっか首', ['humanoid', 'insect', 'quadruped'], p => {
    p.cyl('Skin', [0, 0.5, 0], 0.18, 0.2, 1, { seg: 14 });
    [0.15, 0.35, 0.55, 0.75, 0.92].forEach(y => p.tor('Belly', [0, y, 0], 0.2 + (1 - y) * 0.03, 0.045, { rot: [PI / 2, 0, 0] }));
  });

  /* ======================= ARMS (hang -Y, hand at y=-1) ======================= */
  const HAND = { hand: { p: [0, -1.02, 0.04] } };
  const arm = (id, name, prefer, build) => def(`arms/${id}.glb`, { category: 'arm', id, name, prefer, anchors: HAND }, build);
  arm('arm_01', 'ひょろ腕', ['humanoid', 'insect'], p => { p.chain('Skin', [[0, 0, 0], [0, -0.5, 0.05], [0, -1, 0]], [0.1, 0.08, 0.06]); p.sph('Skin', [0, -1.03, 0.04], [0.11, 0.13, 0.08]); });
  arm('arm_02', 'ごつ腕', ['humanoid', 'quadruped'], p => {
    p.sph('Skin', [0, 0, 0], 0.2, { seg: 14 }); p.lim('Skin', [0, 0, 0], [0, -0.5, 0], 0.17, 0.14); p.sph('Skin', [0, -0.5, 0], 0.15, { seg: 12 });
    p.lim('Skin', [0, -0.5, 0], [0, -1, 0.02], 0.15, 0.17); p.sph('Skin', [0, -1.05, 0.04], [0.2, 0.2, 0.18], { seg: 14 });
  });
  arm('arm_03', '触手腕', ['serpentine', 'humanoid', 'insect'], p => {
    const pts = [[0, 0, 0], [0, -0.3, 0.12], [0.05, -0.6, 0.2], [0.1, -0.85, 0.12], [0.12, -1.02, 0.0]];
    p.chain('Skin', pts, [0.13, 0.11, 0.09, 0.07, 0.04]); [0.3, 0.6].forEach((y, i) => p.sph('Belly', [0.03 * i, -y, 0.13 + i * 0.07], 0.05, { seg: 8 }));
  });

  /* ======================= LEGS (hang -Y, foot toward +Z) ======================= */
  const FOOT = { foot: { p: [0, -1.03, 0.22] } };
  const leg = (id, name, prefer, build) => def(`legs/${id}.glb`, { category: 'leg', id, name, prefer, anchors: FOOT }, build);
  leg('leg_01', 'ずん脚', ['humanoid', 'quadruped'], p => { p.cyl('Skin', [0, -0.5, 0], 0.2, 0.16, 1, { seg: 14 }); p.sph('Skin', [0, 0, 0], 0.2, { seg: 12 }); p.sph('Skin', [0, -1, 0.1], [0.23, 0.1, 0.32], { seg: 14 }); });
  leg('leg_02', '棒脚', ['insect', 'humanoid'], p => {
    p.chain('Skin', [[0, 0, 0], [0.0, -0.48, -0.1], [0, -1, 0.02]], [0.1, 0.075, 0.055]); p.sph('Skin', [0, -1.0, 0.12], [0.1, 0.05, 0.2], { seg: 10 });
  });
  leg('leg_03', '肉球脚', ['quadruped', 'humanoid'], p => {
    p.lim('Skin', [0, 0, 0], [0, -0.95, 0], 0.27, 0.19); p.sph('Skin', [0, 0, 0], 0.27, { seg: 14 }); p.sph('Skin', [0, -0.98, 0.07], [0.27, 0.17, 0.3], { seg: 16 });
    p.sph('Belly', [0, -1.06, 0.2], [0.14, 0.07, 0.12], { seg: 10 });
  });

  /* ======================= WINGS (spread +X in the XZ plane) ======================= */
  const wing = (id, name, prefer, build) => def(`wings/${id}.glb`, { category: 'wing', id, name, prefer }, build);
  wing('wing_01', 'コウモリ翼', ALL, p => {
    const P0 = [0, 0, 0], P1 = [0.45, 0.1, 0.2], P2 = [1.0, 0.05, 0.1], F1 = [1.12, 0, -0.42], F2 = [0.82, 0, -0.62], F3 = [0.48, 0, -0.55], Bk = [0.05, 0, -0.38];
    p.poly('Wing', [P0, P1, P2, F1, F2, F3, Bk]);
    p.chain('Skin', [P0, P1, P2], [0.06, 0.045, 0.03]); [F1, F2, F3].forEach(f => p.lim('Skin', P2, f, 0.025, 0.012, 6));
  });
  wing('wing_02', '羽根翼', ['humanoid', 'quadruped', 'serpentine'], p => {
    p.lim('Skin', [0, 0, 0], [0.9, 0.08, 0.05], 0.06, 0.03);
    for (let i = 0; i < 7; i++) {
      const x = 0.12 + i * 0.13, len = 0.5 - Math.abs(i - 3) * 0.04 + (i > 3 ? 0 : 0.0);
      p.sph('Wing', [x + 0.03 * i, 0.02, -len * 0.5 - 0.02], [0.065, 0.014, len * 0.5], { seg: 10 }).sph('Wing', [x, 0.02, 0.1], [0.05, 0.012, 0.14], { seg: 8 });
    }
  });
  wing('wing_03', '透明翼', ['insect', 'serpentine', 'humanoid'], p => {
    p.sph('WingGlass', [0.5, 0, 0.05], [0.52, 0.012, 0.2], { seg: 16 }); p.sph('WingGlass', [0.4, 0, -0.26], [0.36, 0.012, 0.13], { seg: 14 });
    p.lim('Skin', [0, 0, 0], [0.95, 0, 0.06], 0.035, 0.012, 6); p.lim('Skin', [0.1, 0, 0.0], [0.7, 0, -0.3], 0.02, 0.01, 6);
  });

  /* ======================= TAILS (grow -Z) ======================= */
  const tail = (id, name, prefer, build) => def(`tails/${id}.glb`, { category: 'tail', id, name, prefer }, build);
  tail('tail_01', 'とがり尻尾', ALL, p => p.chain('Skin', [[0, 0, 0], [0, 0.04, -0.5], [0, 0.14, -1.0]], [0.17, 0.1, 0.02]));
  tail('tail_02', 'こん棒尻尾', ['quadruped', 'humanoid'], p => {
    p.chain('Skin', [[0, 0, 0], [0, 0.02, -0.5], [0, 0.04, -0.82]], [0.13, 0.09, 0.08]); p.sph('Deco', [0, 0.05, -0.97], 0.26, { seg: 16 });
    [[0.26, 0], [-0.26, 0], [0, 0.26], [0, -0.26]].forEach(([x, y]) => p.cone('Horn', [x * 1.05, 0.05 + y, -0.97], 0.06, 0.17, { rot: [y ? (y > 0 ? 0 : PI) : 0, 0, x ? (x > 0 ? -PI / 2 : PI / 2) : 0] }));
  });
  tail('tail_03', 'ひれ尻尾', ['serpentine', 'quadruped', 'humanoid'], p => {
    p.lim('Skin', [0, 0, 0], [0, 0.02, -0.9], 0.12, 0.04);
    p.poly('Deco', [[0, 0, -0.1], [0, 0.38, -0.55], [0, 0.12, -0.78], [0, 0.42, -1.05], [0, 0.0, -1.0], [0, -0.35, -1.05], [0, -0.12, -0.7], [0, -0.3, -0.5]]);
  });
  tail('tail_04', 'さそり尻尾', ['insect', 'humanoid', 'quadruped'], p => {
    p.chain('Skin', [[0, 0, 0], [0, 0.0, -0.4], [0, 0.18, -0.75], [0, 0.55, -0.82], [0, 0.78, -0.62]], [0.14, 0.12, 0.1, 0.09, 0.08]);
    p.cone('Horn', [0, 0.88, -0.52], 0.07, 0.28, { rot: [-0.9, 0, 0] });
  });

  /* ======================= HORNS (pair centred on the crown anchor, base at y=0) ======================= */
  const horn = (id, name, prefer, build) => def(`horns/${id}.glb`, { category: 'horn', id, name, prefer }, build);
  horn('horn_01', '二本角', ALL, p => [-1, 1].forEach(x => p.cone('Horn', [x * 0.28, 0.2, 0], 0.1, 0.5, { rot: [0, 0, -x * 0.28] })));
  horn('horn_02', '曲がり角', ['quadruped', 'humanoid', 'serpentine'], p => [-1, 1].forEach(x =>
    p.chain('Horn', [[x * 0.3, 0, 0], [x * 0.45, 0.14, -0.02], [x * 0.55, 0.36, -0.06], [x * 0.46, 0.54, -0.1]], [0.1, 0.075, 0.05, 0.012])));
  horn('horn_03', '一角', ['humanoid', 'quadruped', 'serpentine'], p => { p.cone('Horn', [0, 0.45, 0.1], 0.1, 0.9, { rot: [0.25, 0, 0] }); [0.2, 0.4, 0.6].forEach(y => p.tor('Deco', [0, y, 0.1 + y * 0.12], 0.09 - y * 0.08, 0.02, { rot: [PI / 2 + 0.25, 0, 0] })); });
  horn('horn_04', '鹿角', ['quadruped', 'humanoid', 'insect'], p => [-1, 1].forEach(x => {
    p.chain('Horn', [[x * 0.25, 0, 0], [x * 0.32, 0.25, 0], [x * 0.3, 0.55, 0]], [0.06, 0.05, 0.025]);
    p.chain('Horn', [[x * 0.31, 0.2, 0], [x * 0.5, 0.36, 0]], [0.04, 0.015]); p.chain('Horn', [[x * 0.32, 0.38, 0], [x * 0.52, 0.58, 0]], [0.035, 0.012]);
  }));

  /* ======================= FANGS (pair at the mouth anchor, hang -Y) ======================= */
  const fang = (id, name, prefer, build) => def(`fangs/${id}.glb`, { category: 'fang', id, name, prefer }, build);
  fang('fang_01', '小さな牙', ALL, p => [-1, 1].forEach(x => p.cone('Horn', [x * 0.15, -0.05, 0], 0.045, 0.2, { rot: [PI, 0, 0] })));
  fang('fang_02', '上向きの牙', ['quadruped', 'humanoid', 'serpentine'], p => [-1, 1].forEach(x => p.chain('Horn', [[x * 0.2, 0.0, 0.0], [x * 0.3, -0.12, 0.05], [x * 0.36, 0.05, 0.1], [x * 0.34, 0.25, 0.1]], [0.05, 0.045, 0.035, 0.008])));
  fang('fang_03', '長い牙', ['serpentine', 'humanoid', 'insect'], p => [-1, 1].forEach(x => p.cone('Horn', [x * 0.17, -0.25, 0], 0.05, 0.6, { rot: [PI, 0, 0] })));

  /* ======================= CLAWS (at the hand / foot anchor, pointing down-forward) ======================= */
  const claw = (id, name, prefer, build) => def(`claws/${id}.glb`, { category: 'claw', id, name, prefer }, build);
  claw('claw_01', '小さな爪', ALL, p => [-1, 0, 1].forEach(i => p.cone('Horn', [i * 0.09, -0.07, 0.07], 0.035, 0.17, { rot: [PI - 0.9, 0, 0] })));
  claw('claw_02', 'かぎ爪', ['humanoid', 'quadruped', 'insect'], p => [-1, 0, 1].forEach(i => p.chain('Horn', [[i * 0.1, 0, 0.05], [i * 0.1, -0.12, 0.14], [i * 0.1, -0.2, 0.0]], [0.045, 0.035, 0.006])));
  claw('claw_03', 'ごつ爪', ['quadruped', 'humanoid', 'serpentine'], p => [-2, -1, 0, 1, 2].forEach(i => p.cone('Horn', [i * 0.07, -0.06, 0.09 - Math.abs(i) * 0.015], 0.03, 0.14 + (2 - Math.abs(i)) * 0.03, { rot: [PI - 1.1, 0, i * 0.12] })));

  /* ======================= DECOS (spine decoration: length along Z, rising toward +Y) ======================= */
  const deco = (id, name, prefer, build) => def(`decos/${id}.glb`, { category: 'deco', id, name, prefer }, build);
  deco('deco_01', '背びれとげ', ALL, p => [-0.42, -0.25, -0.08, 0.1, 0.28, 0.44].forEach((z, i) => p.cone('Deco', [0, 0.1, z], 0.075, 0.34 - Math.abs(z) * 0.2, { seg: 8 })));
  deco('deco_02', 'こぶ', ['quadruped', 'humanoid', 'serpentine'], p => {
    [[-0.38, 0], [-0.2, 0.17], [-0.12, -0.16], [0, 0.05], [0.12, 0.2], [0.2, -0.17], [0.35, 0.02]].forEach(([z, x], i) => p.sph('Deco', [x, 0.02, z], 0.07 + (i % 3) * 0.02, { seg: 10 }));
  });
  deco('deco_03', 'ひれ飾り', ['serpentine', 'quadruped', 'humanoid'], p => p.poly('Deco', [[0, 0, 0.5], [0, 0.26, 0.36], [0, 0.12, 0.28], [0, 0.38, 0.1], [0, 0.16, 0.0], [0, 0.4, -0.2], [0, 0.14, -0.3], [0, 0.3, -0.5], [0, 0, -0.55]]));
  deco('deco_04', '甲羅', ['insect', 'quadruped', 'humanoid'], p => [-0.3, 0, 0.3].forEach((z, i) => p.sph('Deco', [0, 0.04, z], [0.36 - i * 0.02, 0.16, 0.2], { seg: 14 })));

  /* =====================================================================================
   *  v1.0 expansion: many more parts, all usable on every rig (prefer = ALL unless noted)
   *  "bulk" on a torso tells the app how much larger/longer it is than the nominal torso,
   *  so limbs, head and tail are pushed out to its surface instead of sinking into it.
   *  An anchor may be a list: horns/fangs are then attached to every head of a multi-head.
   * ===================================================================================== */
  let seed = 9;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

  /* ----- heads ----- */
  head(7, 'head_07', '複眼頭', ALL, { crown: { p: [0, 0.86, 0] }, mouth: { p: [0, 0.2, 0.42] } }, p => {
    p.sph('Skin', [0, 0.45, 0], [0.42, 0.4, 0.42], { seg: 20 });
    [-1, 1].forEach(x => {
      p.sph('Iris', [x * 0.3, 0.55, 0.2], [0.22, 0.26, 0.24], { seg: 7 }); p.sph('Pupil', [x * 0.33, 0.57, 0.25], [0.17, 0.21, 0.2], { seg: 6 });
      p.cone('Horn', [x * 0.12, 0.17, 0.44], 0.05, 0.22, { rot: [1.4, 0, x * 0.6] });
      p.chain('Skin', [[x * 0.1, 0.8, 0.22], [x * 0.24, 1.08, 0.36], [x * 0.38, 1.25, 0.5]], [0.03, 0.022, 0.015]); p.sph('Deco', [x * 0.38, 1.25, 0.5], 0.05, { seg: 8 });
    });
  });
  head(8, 'head_08', '触手頭', ALL, { crown: { p: [0, 1.13, 0] }, mouth: { p: [0, 0.32, 0.42] } }, p => {
    p.sph('Skin', [0, 0.62, 0], [0.48, 0.56, 0.46], { seg: 22 });
    p.eye([0.2, 0.7, 0.36], 0.11, [0.5, 0.1, 1]); p.eye([-0.2, 0.7, 0.36], 0.11, [-0.5, 0.1, 1]);
    for (let i = 0; i < 7; i++) {
      const a = -PI * 0.15 + (i / 6) * PI * 1.3 - PI * 0.5, cx = Math.cos(a) * 0.26, cz = Math.sin(a) * 0.22 + 0.12;
      p.chain('Skin', [[cx, 0.24, cz], [cx * 1.25, -0.05, cz * 1.2 + 0.05], [cx * 1.1, -0.38, cz + 0.12], [cx * 0.8, -0.62, cz + 0.02]], [0.075, 0.06, 0.04, 0.015]);
      p.sph('Belly', [cx * 1.22, -0.06, cz * 1.2 + 0.1], 0.025, { seg: 6 });
    }
  });
  head(9, 'head_09', 'ふたつ頭', ALL, {
    crown: [{ p: [0.4, 0.82, 0], s: 0.72 }, { p: [-0.4, 0.82, 0], s: 0.72 }],
    mouth: [{ p: [0.4, 0.24, 0.32], s: 0.72 }, { p: [-0.4, 0.24, 0.32], s: 0.72 }] }, p => {
    p.sph('Skin', [0, 0.18, 0], [0.42, 0.2, 0.3], { seg: 18 });
    [-1, 1].forEach(x => {
      p.sph('Skin', [x * 0.4, 0.48, 0], [0.36, 0.36, 0.36], { seg: 20 });
      p.eye([x * 0.4 + 0.13, 0.56, 0.28], 0.09, [0.4, 0.1, 1]); p.eye([x * 0.4 - 0.13, 0.56, 0.28], 0.09, [-0.4, 0.1, 1]);
      p.sph('Mouth', [x * 0.4, 0.33, 0.33], [0.12, 0.025, 0.04]);
    });
  });
  head(10, 'head_10', 'ゾウ頭', ALL, { crown: { p: [0, 1.04, -0.02] }, mouth: { p: [0, 0.32, 0.36] } }, p => {
    p.sph('Skin', [0, 0.55, 0], [0.5, 0.5, 0.48], { seg: 22 });
    p.chain('Skin', [[0, 0.45, 0.4], [0, 0.12, 0.62], [0, -0.28, 0.58], [0, -0.6, 0.66]], [0.17, 0.12, 0.09, 0.06]);
    [-1, 1].forEach(x => { p.sph('Skin', [x * 0.52, 0.52, -0.06], [0.05, 0.4, 0.34], { rot: [0, x * 0.35, 0], seg: 16 }); p.eye([x * 0.27, 0.7, 0.36], 0.075, [x * 0.6, 0.1, 1]); });
  });
  head(11, 'head_11', 'たてがみ頭', ALL, { crown: { p: [0, 0.93, 0.08] }, mouth: { p: [0, 0.27, 0.52] } }, p => {
    for (let i = 0; i < 14; i++) { const a = (i / 14) * PI * 2; p.sph('Deco', [Math.cos(a) * 0.43, 0.5 + Math.sin(a) * 0.43, -0.08], [0.17, 0.17, 0.2], { seg: 10 }); }
    p.sph('Deco', [0, 0.5, -0.22], [0.42, 0.42, 0.25], { seg: 16 });
    p.sph('Skin', [0, 0.5, 0.08], [0.38, 0.38, 0.36], { seg: 20 }); p.sph('Belly', [0, 0.36, 0.42], [0.2, 0.14, 0.12], { seg: 14 });
    p.sph('Mouth', [0, 0.44, 0.53], [0.07, 0.045, 0.04], { seg: 10 });
    [-1, 1].forEach(x => { p.eye([x * 0.15, 0.6, 0.38], 0.07, [x * 0.3, 0.1, 1]); p.sph('Skin', [x * 0.28, 0.86, 0.02], [0.08, 0.1, 0.05], { seg: 10 }); });
  });

  /* ----- torsos ----- */
  const torsoB = (id, name, bulk, build) => def(`torsos/${id}.glb`, { category: 'torso', id, name, prefer: ALL, bulk }, build);
  torsoB('torso_05', 'でっぷり胴', [1.32, 1.14, 1.32], p => { p.sph('Skin', [0, 0, 0], [0.52, 0.56, 0.5], { seg: 26 }); p.sph('Belly', [0, -0.06, 0.33], [0.42, 0.44, 0.2], { seg: 20 }); });
  torsoB('torso_06', 'ひょろ長胴', [0.78, 1.35, 0.78], p => { p.sph('Skin', [0, 0, 0], [0.28, 0.66, 0.26], { seg: 22 }); p.sph('Belly', [0, -0.04, 0.16], [0.2, 0.54, 0.12], { seg: 16 }); });
  torsoB('torso_07', '甲殻胴', [1.05, 1.05, 1.12], p => {
    p.sph('Skin', [0, 0, 0], [0.36, 0.47, 0.32], { seg: 22 });
    [-0.36, -0.18, 0, 0.18, 0.36].forEach((y, i) => p.sph('Deco', [0, y, -0.12], [0.42 - Math.abs(y) * 0.25, 0.12, 0.33], { rot: [0.25, 0, 0], seg: 16 }));
    [-0.3, -0.12, 0.06, 0.24].forEach(y => p.tor('Belly', [0, y, 0.05], 0.27, 0.035, { rot: [PI / 2, 0, 0] }));
  });
  torsoB('torso_08', '岩石胴', [1.12, 1.05, 1.12], p => {
    seed = 77;
    p.ico('Skin', [0, 0, 0], [0.36, 0.44, 0.33]);
    for (let i = 0; i < 16; i++) {
      const a = rnd() * PI * 2, y = (rnd() - 0.5) * 0.8, r = 0.3 * Math.sqrt(1 - (y / 0.5) ** 2) + 0.02;
      p.ico('Skin', [Math.cos(a) * r, y, Math.sin(a) * r], 0.1 + rnd() * 0.1, { rot: [rnd() * 3, rnd() * 3, rnd() * 3] });
    }
    for (let i = 0; i < 5; i++) { const a = PI * 0.6 + rnd() * PI * 0.8; p.cone('Horn', [Math.cos(a) * 0.32, (rnd() - 0.5) * 0.6, Math.sin(a) * 0.3], 0.06, 0.26, { rot: [-PI / 2 + Math.sin(a) * 0.6, 0, Math.cos(a) * -1.2], seg: 5 }); }
  });
  torsoB('torso_09', '樹木胴', [1.0, 1.1, 1.0], p => {
    p.cyl('Skin', [0, 0, 0], 0.3, 0.36, 0.92, { seg: 9 });
    p.sph('Skin', [0, 0.45, 0], [0.3, 0.1, 0.3], { seg: 9 }); p.sph('Skin', [0, -0.45, 0], [0.36, 0.1, 0.36], { seg: 9 });
    seed = 31;
    [[0.2, 0.3, -0.2], [-0.25, 0.2, -0.15], [0.05, 0.4, -0.3]].forEach(([x, y, z]) => {
      const tip = [x * 2.2, y + 0.35, z * 2.2];
      p.lim('Skin', [x, y, z], tip, 0.06, 0.025, 7);
      for (let k = 0; k < 4; k++) p.sph('Deco', [tip[0] + (rnd() - 0.5) * 0.2, tip[1] + (rnd() - 0.3) * 0.15, tip[2] + (rnd() - 0.5) * 0.2], 0.09 + rnd() * 0.05, { seg: 6 });
    });
    p.sph('Belly', [0, -0.05, 0.3], [0.12, 0.16, 0.06], { seg: 10 });
  });
  torsoB('torso_10', '多節胴', [1.0, 1.15, 1.0], p => {
    [[-0.36, 0.28], [0, 0.34], [0.36, 0.28]].forEach(([y, r]) => { p.sph('Skin', [0, y, 0], [r, r * 0.8, r * 0.95], { seg: 18 }); p.sph('Belly', [0, y, r * 0.65], [r * 0.7, r * 0.55, r * 0.35], { seg: 12 }); });
    [-0.18, 0.18].forEach(y => p.tor('Deco', [0, y, 0], 0.22, 0.05, { rot: [PI / 2, 0, 0] }));
  });
  torsoB('torso_11', '魚胴', [0.95, 1.12, 1.0], p => {
    p.sph('Skin', [0, 0, 0], [0.3, 0.52, 0.36], { seg: 22 }); p.sph('Belly', [0, -0.04, 0.2], [0.22, 0.42, 0.18], { seg: 16 });
    p.poly('Wing', [[0, 0.3, -0.32], [0, 0.18, -0.68], [0, -0.05, -0.62], [0, -0.25, -0.34]]);
    [-1, 1].forEach(x => p.poly('Wing', [[x * 0.28, 0.12, 0.05], [x * 0.62, -0.05, 0.0], [x * 0.55, -0.2, -0.05], [x * 0.27, -0.08, 0.0]]));
    for (let r = 0; r < 4; r++) for (let k = -2; k <= 2; k++) { const y = 0.3 - r * 0.2, a = k * 0.35 + PI; p.sph('Deco', [Math.sin(a) * 0.29 * Math.sqrt(1 - (y / 0.52) ** 2), y, Math.cos(a) * 0.35 * Math.sqrt(1 - (y / 0.52) ** 2)], [0.05, 0.035, 0.02], { seg: 6, rot: [0, a, 0] }); }
  });

  /* ----- arms / forelimbs (hang -Y) ----- */
  const armN = (id, name, anchors, build) => def(`arms/${id}.glb`, { category: 'arm', id, name, prefer: ALL, anchors }, build);
  armN('arm_04', 'おおづめ腕', HAND, p => {
    p.chain('Skin', [[0, 0, 0], [0, -0.45, 0.06], [0, -0.85, 0.04]], [0.15, 0.13, 0.14]); p.sph('Skin', [0, -0.92, 0.06], [0.17, 0.14, 0.16], { seg: 14 });
    [-1, 0, 1].forEach(i => p.chain('Horn', [[i * 0.09, -0.98, 0.1], [i * 0.13, -1.22, 0.3], [i * 0.11, -1.38, 0.12]], [0.06, 0.04, 0.008]));
  });
  armN('arm_05', 'カニのハサミ', {}, p => {
    p.chain('Skin', [[0, 0, 0], [0, -0.42, 0.14], [0, -0.78, 0.1]], [0.11, 0.09, 0.085]);
    p.sph('Deco', [0, -1.0, 0.13], [0.15, 0.22, 0.14], { seg: 16 });
    p.cone('Deco', [0, -1.28, 0.2], 0.08, 0.36, { rot: [PI - 0.25, 0, 0] }); p.cone('Deco', [0, -1.2, 0.0], 0.06, 0.3, { rot: [PI + 0.55, 0, 0] });
    [-1, 1].forEach(x => p.sph('Horn', [x * 0.05, -0.92, 0.24], 0.03, { seg: 8 }));
  });
  armN('arm_06', 'つばさ腕', HAND, p => {
    const A = [0, 0, 0], B = [0, -0.45, 0.15], C = [0, -1, 0.02];
    p.chain('Skin', [A, B, C], [0.08, 0.06, 0.045]);
    p.poly('Wing', [A, B, C, [0, -1.02, -0.3], [0, -0.75, -0.55], [0, -0.4, -0.55], [0, -0.05, -0.35]]);
    [[0, -1.02, -0.3], [0, -0.75, -0.55]].forEach(f => p.lim('Skin', C, f, 0.022, 0.01, 6));
  });
  armN('arm_07', 'かま腕', {}, p => {
    p.chain('Skin', [[0, 0, 0], [0, -0.5, 0.12]], [0.09, 0.07]);
    p.chain('Horn', [[0, -0.5, 0.12], [0, -0.42, 0.42], [0, -0.18, 0.62], [0, 0.1, 0.62]], [0.07, 0.055, 0.03, 0.004]);
    [0.25, 0.42].forEach(t => p.cone('Horn', [0, -0.5 + t * 0.6, 0.15 + t * 0.9], 0.02, 0.08, { rot: [0.9, 0, 0] }));
  });
  armN('arm_08', 'たて腕', HAND, p => {
    p.chain('Skin', [[0, 0, 0], [0, -0.5, 0.05], [0, -1, 0]], [0.1, 0.085, 0.07]); p.sph('Skin', [0, -1.04, 0.03], 0.1, { seg: 12 });
    p.sph('Deco', [0, -0.62, 0.17], [0.3, 0.4, 0.05], { rot: [0.08, 0, 0], seg: 20 }); p.sph('Horn', [0, -0.6, 0.22], 0.08, { seg: 12 });
  });

  /* ----- legs / feet (hang -Y, toes +Z) ----- */
  const legN = (id, name, anchors, build) => def(`legs/${id}.glb`, { category: 'leg', id, name, prefer: ALL, anchors }, build);
  legN('leg_04', 'ひづめ脚', {}, p => { p.chain('Skin', [[0, 0, 0], [0, -0.45, -0.06], [0, -0.88, 0.02]], [0.13, 0.08, 0.06]); p.cyl('Horn', [0, -0.95, 0.03], 0.08, 0.1, 0.12, { seg: 12 }); });
  legN('leg_05', 'とり脚', {}, p => {
    p.chain('Deco', [[0, 0, 0], [0, -0.35, 0.18]], [0.15, 0.1]); p.chain('Horn', [[0, -0.35, 0.18], [0, -0.95, -0.04]], [0.05, 0.04]);
    [[-0.14, 0.26], [0, 0.32], [0.14, 0.26], [0, -0.16]].forEach(([x, z]) => p.chain('Horn', [[0, -0.97, 0], [x, -1.0, z]], [0.03, 0.012]));
  });
  legN('leg_06', 'きょうりゅう脚', { foot: { p: [0, -1.03, 0.34] } }, p => {
    p.sph('Skin', [0, -0.22, 0], [0.22, 0.32, 0.25], { seg: 16 }); p.chain('Skin', [[0, -0.35, -0.04], [0, -0.7, -0.16], [0, -0.95, 0.03]], [0.13, 0.09, 0.08]);
    p.sph('Skin', [0, -0.99, 0.15], [0.16, 0.07, 0.24], { seg: 14 });
  });
  legN('leg_07', 'くも脚', { foot: { p: [0, -1.0, 0.48] } }, p => {
    p.chain('Skin', [[0, 0, 0], [0, 0.25, 0.3], [0, -0.35, 0.55], [0, -1, 0.48]], [0.065, 0.05, 0.04, 0.018]);
    [[0, 0.25, 0.3], [0, -0.35, 0.55]].forEach(q => p.sph('Deco', q, 0.06, { seg: 10 }));
  });
  legN('leg_08', 'でか足', { foot: { p: [0, -1.0, 0.62] } }, p => {
    p.chain('Skin', [[0, 0, 0], [0, -0.8, 0]], [0.14, 0.12]); p.sph('Skin', [0, -0.95, 0.2], [0.3, 0.12, 0.45], { seg: 18 });
    [-0.16, 0, 0.16].forEach(x => p.sph('Skin', [x, -0.96, 0.6], [0.08, 0.07, 0.08], { seg: 10 }));
  });
  legN('leg_09', 'たかんせつ脚', { foot: { p: [0, -1.02, 0.05] } }, p => {
    const pts = [[0, 0, 0], [0, -0.25, 0.18], [0, -0.45, -0.05], [0, -0.7, 0.15], [0, -1, 0.05]];
    p.chain('Skin', pts, [0.08, 0.065, 0.055, 0.045, 0.03]); pts.slice(1, 4).forEach(q => p.sph('Deco', q, 0.07, { seg: 10 }));
  });

  /* ----- tails (grow -Z) ----- */
  const tailN = (id, name, build) => def(`tails/${id}.glb`, { category: 'tail', id, name, prefer: ALL }, build);
  tailN('tail_05', 'ドラゴン尾', p => {
    const pts = [[0, 0, 0], [0, 0.05, -0.45], [0, 0.18, -0.9], [0, 0.12, -1.3]];
    p.chain('Skin', pts, [0.17, 0.12, 0.07, 0.03]);
    p.poly('Deco', [[0, 0.12, -1.25], [0.2, 0.12, -1.42], [0, 0.12, -1.7], [-0.2, 0.12, -1.42]]);
    [0.15, 0.35, 0.55, 0.75].forEach((t, i) => p.cone('Deco', [0, 0.14 + t * 0.12 + (0.14 - i * 0.03), -t * 1.25], 0.05 - i * 0.008, 0.16 - i * 0.02, { seg: 6 }));
  });
  tailN('tail_06', 'さかな尾', p => {
    p.chain('Skin', [[0, 0, 0], [0, 0.02, -0.6]], [0.14, 0.06]);
    p.poly('Wing', [[0, 0, -0.55], [0, 0.48, -1.0], [0, 0.22, -0.82], [0, 0, -0.78], [0, -0.22, -0.82], [0, -0.48, -1.0]]);
  });
  tailN('tail_07', 'ハンマー尾', p => {
    p.chain('Skin', [[0, 0, 0], [0, 0.04, -0.85]], [0.11, 0.08]);
    p.cyl('Horn', [0, 0.04, -0.95], 0.17, 0.17, 0.62, { rot: [0, 0, PI / 2], seg: 16 }); [-1, 1].forEach(x => p.cyl('Deco', [x * 0.32, 0.04, -0.95], 0.2, 0.2, 0.06, { rot: [0, 0, PI / 2], seg: 16 }));
  });
  tailN('tail_08', 'トゲ尾', p => {
    p.chain('Skin', [[0, 0, 0], [0, 0.06, -0.5], [0, 0.12, -1.0]], [0.16, 0.1, 0.03]);
    for (let i = 0; i < 12; i++) { const t = 0.12 + (i / 12) * 0.8, a = i * 2.2, r = 0.16 - t * 0.12; p.cone('Horn', [Math.cos(a) * r, 0.06 + t * 0.06 + Math.sin(a) * r, -t], 0.03, 0.14, { rot: [Math.sin(a) * -1.2 + 0.0, 0, -Math.cos(a) * 1.5 + 0], seg: 6 }); }
  });
  tailN('tail_09', 'みつまた尾', p => {
    [[-0.38, 0.1], [0, 0.3], [0.38, 0.05]].forEach(([x, y]) => p.chain('Skin', [[0, 0, 0], [x * 0.4, y * 0.4, -0.45], [x, y, -0.95]], [0.13, 0.08, 0.02]));
  });

  /* ----- extra horns, fangs, wings ----- */
  horn('horn_05', 'ねじれ角', ALL, p => [-1, 1].forEach(x =>
    p.chain('Horn', [[x * 0.3, 0, 0], [x * 0.5, 0.15, -0.1], [x * 0.64, 0.02, -0.26], [x * 0.58, -0.2, -0.16], [x * 0.47, -0.16, 0.04]], [0.11, 0.09, 0.07, 0.05, 0.015])));
  horn('horn_06', 'かんむり角', ALL, p => [-2, -1, 0, 1, 2].forEach(i => p.cone('Horn', [i * 0.14, 0.12 - Math.abs(i) * 0.03, 0.05 - Math.abs(i) * 0.04], 0.05, 0.26 - Math.abs(i) * 0.04, { rot: [0.1, 0, -i * 0.22] })));
  fang('fang_04', 'ぎっしり牙', ALL, p => { for (let i = 0; i < 8; i++) { const x = -0.24 + i * 0.068; p.cone('Horn', [x, -0.04, 0.02 - Math.abs(x) * 0.2], 0.025, 0.1, { rot: [PI, 0, 0], seg: 6 }); p.cone('Horn', [x + 0.034, -0.11, 0.01 - Math.abs(x) * 0.2], 0.02, 0.08, { seg: 6 }); } });
  fang('fang_05', 'マンモス牙', ALL, p => [-1, 1].forEach(x => p.chain('Horn', [[x * 0.2, 0, 0], [x * 0.36, -0.3, 0.35], [x * 0.3, -0.25, 0.75], [x * 0.14, 0.05, 0.95]], [0.08, 0.065, 0.045, 0.012])));
  wing('wing_04', 'ドラゴン翼', ALL, p => {
    const P0 = [0, 0, 0], P1 = [0.6, 0.2, 0.25], P2 = [1.35, 0.1, 0.15], F = [[1.55, 0, -0.55], [1.15, 0, -0.85], [0.7, 0, -0.78], [0.3, 0, -0.6]], Bk = [0.05, 0, -0.42];
    p.poly('Wing', [P0, P1, P2, ...F, Bk]);
    p.chain('Skin', [P0, P1, P2], [0.08, 0.06, 0.04]); F.forEach(f => p.lim('Skin', P2, f, 0.03, 0.012, 6));
    p.cone('Horn', [1.4, 0.15, 0.25], 0.04, 0.2, { rot: [0.5, 0, -0.6] });
  });

  /* ======================= EYES (unit eyeball r=1 at the eye anchor, looking +Z; authored as the creature's left eye) ======================= */
  const eyeDef = (id, name, eyeColor, build) => def(`eyes/${id}.glb`, Object.assign({ category: 'eye', id, name, prefer: ALL }, eyeColor ? { eyeColor } : {}), build);
  const ball = (p, iris, pupil) => {
    p.sph('Eye_White', [0, 0, 0], 1, { seg: 18 });
    if (iris) p.sph('Iris', [0, 0, iris.z || 0.55], iris.r || 0.62, { seg: 16 });
    if (pupil) p.sph('Pupil', [0, 0, pupil.z || 0.86], pupil.r || [0.34, 0.34, 0.34], { seg: 12 });
  };
  // eyelids are caps of a sphere slightly larger than the eyeball, so they always sit in front of it
  const lid = (p, edge, tilt) => p.cap('Skin', 1.07, Math.acos(Math.max(-0.99, Math.min(0.99, edge / 1.07))), [0, 0, tilt || 0]);   // upper lid, edge at height y=edge
  const lowLid = (p, edge) => p.cap('Skin', 1.05, Math.acos(Math.max(-0.99, Math.min(0.99, -edge / 1.05))), [PI, 0, 0]);          // lower lid, edge at y=edge
  const shine = (p, x, y, r) => p.sph('Highlight', [x, y, 0.98], r || 0.12, { seg: 8 });
  eyeDef('eye_01', 'ふつうの目', null, p => ball(p, {}, {}));
  eyeDef('eye_02', '怒りの目', '#E8501E', p => {             // burning iris, slit pupil, brow lid slanting down to the inner corner
    ball(p, { r: 0.68, z: 0.42 }, { r: [0.1, 0.5, 0.32], z: 0.9 });
    lid(p, 0.3, 0.42); lowLid(p, -0.62); shine(p, 0.22, 0.12, 0.09);
  });
  eyeDef('eye_03', '狂気の目', '#8A1A1A', p => {             // bloodshot: veins crawling over the white, pinprick pupil
    ball(p, { r: 0.3, z: 0.86 }, { r: [0.14, 0.14, 0.14], z: 1.0 });
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * PI * 2 + 0.3, pts = [];
      for (let k = 0; k <= 3; k++) {
        const t = 0.15 + k * 0.17, w = (k % 2 ? 0.16 : -0.12);
        const th = 1.25 - t * 1.7, ph = a + w;                 // polar angle from the gaze axis
        pts.push([Math.sin(th) * Math.cos(ph) * 1.012, Math.sin(th) * Math.sin(ph) * 1.012, Math.cos(th) * 1.012]);
      }
      for (let k = 0; k < 3; k++) p.lim('Vein', pts[k], pts[k + 1], 0.035 - k * 0.008, 0.028 - k * 0.008, 5);
    }
    shine(p, 0.25, 0.25, 0.08);
  });
  eyeDef('eye_04', '眠たげな目', '#7A5AB8', p => {           // heavy upper lid down to the middle
    ball(p, {}, {}); lid(p, 0.05, 0.05); lowLid(p, -0.72);
  });
  eyeDef('eye_05', '優しい目', '#3A8FE0', p => {             // big round iris, double catch-light, a smiling lower lid
    ball(p, { r: 0.74, z: 0.32 }, { r: [0.36, 0.36, 0.36], z: 0.8 });
    shine(p, 0.26, 0.3, 0.16); shine(p, -0.2, -0.22, 0.08); lowLid(p, -0.62);
  });
  eyeDef('eye_06', '威圧的な目', '#F0B020', p => {            // golden iris, razor slit, hard straight brow and a narrowed opening
    ball(p, { r: 0.7, z: 0.4 }, { r: [0.06, 0.55, 0.3], z: 0.92 });
    lid(p, 0.22, 0.18); lowLid(p, -0.45); shine(p, 0.28, 0.06, 0.07);
  });
  eyeDef('eye_07', '虚無の目', null, p => {                  // no iris, no pupil: a milky, clouded globe
    p.sph('Eye_Void', [0, 0, 0], 1, { seg: 18 }); p.sph('Eye_Cloud', [0, 0, 0.55], 0.6, { seg: 14 });
    lid(p, 0.6, 0);
  });

  /* ---------------- assembly ---------------- */
  function buildPartObject(d) {
    const p = new Part(); d.build(p);
    const meta = JSON.parse(JSON.stringify(d.meta));
    if (p.eyes) meta.anchors = Object.assign({}, meta.anchors, { eye: p.eyes });
    return p.group(meta);
  }
  function exportGLB(obj) { return new Promise((res, rej) => { try { new THREE.GLTFExporter().parse(obj, res, { binary: true }); } catch (e) { rej(e); } }); }
  window.MonsterParts = { PARTS, MATS, buildPartObject, exportGLB };
})();
