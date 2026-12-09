/*
 * NPC GENERATOR - part asset builder (runs in a browser page, see build-assets.html)
 *
 * Every part is built from simple primitives that are mapped from shared templates,
 * so the "base" and "stout" versions of a part always have identical topology.
 * That lets clothes carry a "Stout" morph target that follows the body type.
 *
 * Every part is exported as a SkinnedMesh bound to the common rig (RIG below):
 * same bone names, same hierarchy, same rest pose. The app rebinds each part to its
 * own master skeleton by bone name, so any GLB built against this rig can be dropped in.
 */
(function () {
  'use strict';
  const V3 = THREE.Vector3;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  /* ---------------- common rig (world-space rest positions, metres, +Z = front) ---------------- */
  const RIG = { version: 1, bones: [
    ['Hips', null, [0, 0.74, 0]],
    ['Spine', 'Hips', [0, 0.84, 0]],
    ['Chest', 'Spine', [0, 0.97, 0]],
    ['Neck', 'Chest', [0, 1.12, 0]],
    ['Head', 'Neck', [0, 1.20, 0]],
    ['LeftShoulder', 'Chest', [0.06, 1.08, 0]],
    ['LeftArm', 'LeftShoulder', [0.165, 1.075, 0]],
    ['LeftForeArm', 'LeftArm', [0.19, 0.87, 0]],
    ['LeftHand', 'LeftForeArm', [0.213, 0.705, 0]],
    ['RightShoulder', 'Chest', [-0.06, 1.08, 0]],
    ['RightArm', 'RightShoulder', [-0.165, 1.075, 0]],
    ['RightForeArm', 'RightArm', [-0.19, 0.87, 0]],
    ['RightHand', 'RightForeArm', [-0.213, 0.705, 0]],
    ['LeftUpLeg', 'Hips', [0.075, 0.71, 0]],
    ['LeftLeg', 'LeftUpLeg', [0.08, 0.395, 0]],
    ['LeftFoot', 'LeftLeg', [0.08, 0.075, 0]],
    ['RightUpLeg', 'Hips', [-0.075, 0.71, 0]],
    ['RightLeg', 'RightUpLeg', [-0.08, 0.395, 0]],
    ['RightFoot', 'RightLeg', [-0.08, 0.075, 0]],
  ].map(([name, parent, position]) => ({ name, parent, position })) };

  /* ---------------- materials (names are the contract the app uses for colour slots) ---------------- */
  const MATS = {
    Skin: { color: 0xE8B995 },
    Blush: { color: 0xF08C7A, transparent: true, opacity: 0.45 },
    Mouth: { color: 0x8E4038 },
    Hair: { color: 0x563B2B },
    Eye_White: { color: 0xFFFFFF, emissive: 0x555555 },
    Iris: { color: 0x4A3326 },
    Highlight: { color: 0xFFFFFF, emissive: 0xFFFFFF },
    Lash: { color: 0x2A1D18 },
    Cloth_Main: { color: 0x4F7FB8, side: THREE.DoubleSide },
    Cloth_Sub: { color: 0xE6DCC4, side: THREE.DoubleSide },
    Leather: { color: 0x6B4A32, side: THREE.DoubleSide },
    Accent: { color: 0xD8B04A },
    Accent_Cloth: { color: 0xB8433A, side: THREE.DoubleSide },
  };
  // 絵の目(テクスチャ)用: 'Eye_Tex:<名前>' というキーで、画像は build-assets.html から TEXTURES に渡される
  const TEXTURES = {};
  function makeMaterial(name) {
    if (name.indexOf('Eye_Tex:') === 0) {
      return new THREE.MeshStandardMaterial({ name: 'Eye_Tex', map: TEXTURES[name.slice(8)], roughness: 0.85, metalness: 0, transparent: true, side: THREE.FrontSide });
    }
    const d = MATS[name];
    const m = new THREE.MeshStandardMaterial({ name, color: d.color, roughness: 0.85, metalness: 0,
      side: d.side || THREE.FrontSide, transparent: !!d.transparent, opacity: d.opacity == null ? 1 : d.opacity });
    if (d.emissive) m.emissive = new THREE.Color(d.emissive);
    return m;
  }

  /* ---------------- templates (unit shapes, merged so seams are welded) ---------------- */
  const tplCache = {};
  function weld(g) {
    g.deleteAttribute('uv'); g.deleteAttribute('normal');
    return THREE.BufferGeometryUtils.mergeVertices(g, 1e-5);
  }
  const tpl = {
    sphere: (w = 24, h = 16) => tplCache['s' + w + h] || (tplCache['s' + w + h] = weld(new THREE.SphereGeometry(1, w, h))),
    cyl: (seg, rings) => tplCache['c' + seg + '_' + rings] || (tplCache['c' + seg + '_' + rings] = weld(new THREE.CylinderGeometry(1, 1, 1, seg, rings, true))),
    plane: (w = 14, h = 10) => tplCache['p' + w + '_' + h] || (tplCache['p' + w + '_' + h] = weld(new THREE.PlaneGeometry(2, 2, w, h))),
    torus: () => tplCache.t || (tplCache.t = weld(new THREE.TorusGeometry(1, 0.14, 10, 48))),
  };

  /* ---------------- primitive mappers ---------------- */
  const v = (a) => new V3(a[0], a[1], a[2]);
  function basis(dir) {
    const d = dir.clone().normalize();
    const ref = Math.abs(d.z) < 0.9 ? new V3(0, 0, 1) : new V3(1, 0, 0);
    const u = new V3().crossVectors(d, ref).normalize();
    const w = new V3().crossVectors(u, d).normalize();      // right-handed: (u, d, w) ~ (x, y, z)
    return { d, u, w };
  }
  function ellipsoid(mat, bone, c, r, rot, seg) {
    const e = new THREE.Euler(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0, 'YXZ');
    return { tpl: tpl.sphere(seg ? seg[0] : 24, seg ? seg[1] : 16), mat, bone,
      map: p => new V3(p.x * r[0], p.y * r[1], p.z * r[2]).applyEuler(e).add(v(c)) };
  }
  function capsule(mat, bone, a, b, r1, r2) {
    const A = v(a), B = v(b), D = B.clone().sub(A), { d, u, w } = basis(D);
    return { tpl: tpl.sphere(20, 14), mat, bone, map: p => {
      let C, r;
      if (Math.abs(p.y) < 1e-6) { C = A.clone().lerp(B, 0.5); r = (r1 + r2) / 2; }
      else if (p.y > 0) { C = B; r = r2; } else { C = A; r = r1; }
      return C.clone().addScaledVector(d, p.y * r).addScaledVector(u, p.x * r).addScaledVector(w, p.z * r);
    } };
  }
  function tube(mat, bone, a, b, r1, r2, seg) {
    const A = v(a), B = v(b), D = B.clone().sub(A), { u, w } = basis(D);
    return { tpl: tpl.cyl(seg || 18, 2), mat, bone, map: p => {
      const t = 0.5 - p.y, r = lerp(r1, r2, t);
      return A.clone().addScaledVector(D, t).addScaledVector(u, p.x * r).addScaledVector(w, p.z * r);
    } };
  }
  // rings: [[y, rx, rz, zOffset], ...] from top to bottom
  function loft(mat, bone, rings, seg) {
    const n = rings.length;
    return { tpl: tpl.cyl(seg || 28, n - 1), mat, bone, map: p => {
      const i = clamp(Math.round((0.5 - p.y) * (n - 1)), 0, n - 1), R = rings[i];
      const th = Math.atan2(p.x, p.z);
      return new V3(R[1] * Math.sin(th), R[0], R[2] * Math.cos(th) + (R[3] || 0));
    } };
  }
  function torus(mat, bone, c, rx, rz, thick, rot) {
    const e = new THREE.Euler(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0, 'YXZ');
    const k = thick / 0.14;
    return { tpl: tpl.torus(), mat, bone, map: p => {
      // template ring lies in XY; rotate onto XZ (proper rotation: (x,y,z)->(x,-z,y))
      const ring = Math.hypot(p.x, p.y), ang = Math.atan2(p.y, p.x), tubeOff = ring - 1;
      const cx = Math.cos(ang), cz = Math.sin(ang);
      const base = new V3(cx * rx, 0, cz * rz);
      const outward = new V3(cx * rz, 0, cz * rx).normalize();
      const pt = base.addScaledVector(outward, tubeOff * k).add(new V3(0, -p.z * k, 0));
      return pt.applyEuler(e).add(v(c));
    } };
  }
  function custom(mat, bone, template, fn) { return { tpl: template, mat, bone, map: fn }; }

  /* ---------------- body shape (S.s: 0 = base, 1 = stout;  S.m: 0 = female build, 1 = male build) ---------------- */
  const K = (S, a, b) => lerp(a, b, S.s);
  const bump = (y, c, w) => Math.exp(-(((y - c) / w) ** 2));
  const TORSO = [ // bottom -> top : y, rx, rz, z
    [0.612, 0.035, 0.03, 0], [0.63, 0.095, 0.075, 0], [0.665, 0.125, 0.09, 0], [0.71, 0.137, 0.096, 0],
    [0.77, 0.131, 0.091, 0.002], [0.84, 0.119, 0.084, 0.006], [0.91, 0.122, 0.086, 0.009], [0.98, 0.134, 0.09, 0.009],
    [1.04, 0.142, 0.088, 0.002], [1.085, 0.132, 0.077, -0.004], [1.115, 0.1, 0.062, -0.005], [1.135, 0.05, 0.042, -0.005],
  ];
  function torsoAt(y, S) {
    let i = 0; while (i < TORSO.length - 2 && TORSO[i + 1][0] < y) i++;
    const a = TORSO[i], b = TORSO[i + 1], t = clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
    const bl = bump(y, 0.87, 0.11);
    const m = S.m || 0, sh = bump(y, 1.07, 0.06), rib = bump(y, 1.0, 0.09), hip = bump(y, 0.68, 0.05);
    let fx = (1 + S.s * (0.2 + 0.2 * bl)) * (1 + m * (0.1 * sh + 0.06 * rib + 0.03 * bl - 0.1 * hip));
    let fz = (1 + S.s * (0.24 + 0.42 * bl)) * (1 + m * (0.12 * rib + 0.05 * bl - 0.06 * hip));
    // optional (used by FIGHTER GENERATOR): S.mu = muscle (broad shoulders and chest, tight waist), S.fat = heavyweight belly
    const mu = S.mu || 0, fat = S.fat || 0;
    if (mu || fat) {
      fx *= (1 + mu * (0.16 * sh + 0.1 * rib - 0.05 * bl)) * (1 + fat * (0.14 * bl + 0.08 * hip + 0.05 * rib));
      fz *= (1 + mu * (0.16 * rib + 0.04 * sh - 0.02 * bl)) * (1 + fat * (0.32 * bl + 0.1 * rib));
    }
    return [y, lerp(a[1], b[1], t) * fx, lerp(a[2], b[2], t) * fz, lerp(a[3], b[3], t) + S.s * 0.03 * bl];
  }
  const inflate = (r, d) => [r[0], r[1] + d, r[2] + d, r[3]];
  const torsoW = p => {
    const y = p.y;
    if (y < 0.78) return [['Hips', 1]];
    if (y < 0.86) { const t = (y - 0.78) / 0.08; return [['Hips', 1 - t], ['Spine', t]]; }
    if (y < 0.94) return [['Spine', 1]];
    if (y < 0.99) { const t = (y - 0.94) / 0.05; return [['Spine', 1 - t], ['Chest', t]]; }
    return [['Chest', 1]];
  };
  const SIDES = [[1, 'Left'], [-1, 'Right']];
  const limb = S => {
    const m = S.m || 0, mu = S.mu || 0, fat = S.fat || 0;
    const a = (1 + 0.14 * m) * (1 + 0.32 * mu + 0.12 * fat), l = (1 + 0.07 * m) * (1 + 0.16 * mu + 0.16 * fat);
    return {
      upArm: [K(S, 0.042, 0.054) * a, K(S, 0.036, 0.046) * a], foreArm: [K(S, 0.035, 0.044) * a, K(S, 0.03, 0.037) * a],
      thigh: [K(S, 0.064, 0.085) * l, K(S, 0.048, 0.06) * l], shin: [K(S, 0.047, 0.06) * l, K(S, 0.036, 0.044) * l],
      shoulder: K(S, 0.056, 0.07) * (1 + 0.16 * m) * (1 + 0.3 * mu + 0.1 * fat), neck: K(S, 0.043, 0.052) * (1 + 0.3 * m) * (1 + 0.22 * mu + 0.15 * fat),
    };
  };
  const J = { sh: x => [x * 0.165, 1.075, 0], el: x => [x * 0.19, 0.87, 0], wr: x => [x * 0.213, 0.705, 0],
    hip: x => [x * 0.075, 0.72, 0], kn: x => [x * 0.08, 0.395, 0], an: x => [x * 0.08, 0.075, 0] };
  const shinR = (S, y) => { const L = limb(S).shin; return lerp(L[0], L[1], clamp((0.395 - y) / 0.32, 0, 1)); };
  const frontZ = (y, S, d) => { const r = torsoAt(y, S); return r[2] + r[3] + (d || 0); };
  const backZ = (y, S, d) => { const r = torsoAt(y, S); return -r[2] + r[3] - (d || 0); };

  function bodyPrims(S) {
    const L = limb(S), out = [];
    const rings = [];
    for (let i = TORSO.length - 1; i >= 0; i--) rings.push(torsoAt(TORSO[i][0], S));
    out.push(loft('Skin', torsoW, rings, 32));
    out.push(capsule('Skin', 'Neck', [0, 1.06, -0.005], [0, 1.27, -0.005], L.neck, L.neck));
    for (const [x, sd] of SIDES) {
      out.push(ellipsoid('Skin', sd + 'Arm', [x * 0.148, 1.072, -0.003], [L.shoulder, L.shoulder * 0.9, L.shoulder]));
      out.push(capsule('Skin', sd + 'Arm', J.sh(x), J.el(x), L.upArm[0], L.upArm[1]));
      out.push(capsule('Skin', sd + 'ForeArm', J.el(x), J.wr(x), L.foreArm[0], L.foreArm[1]));
      out.push(ellipsoid('Skin', sd + 'Hand', [x * 0.222, 0.648, 0.004], [K(S, 0.027, 0.031) * (1 + 0.1 * (S.m || 0)), 0.052 * (1 + 0.06 * (S.m || 0)), K(S, 0.04, 0.045) * (1 + 0.1 * (S.m || 0))]));
      out.push(ellipsoid('Skin', sd + 'Hand', [x * 0.207, 0.672, 0.036], [0.014, 0.026, 0.015], [0, 0, x * 0.4]));
      out.push(capsule('Skin', sd + 'UpLeg', J.hip(x), J.kn(x), L.thigh[0], L.thigh[1]));
      out.push(capsule('Skin', sd + 'Leg', J.kn(x), J.an(x), L.shin[0], L.shin[1]));
      out.push(ellipsoid('Skin', sd + 'Foot', [x * 0.08, 0.04, 0.032], [K(S, 0.044, 0.05), 0.042, 0.088]));
    }
    return out;
  }

  /* ---------------- head ---------------- */
  const HC = [0, 1.335, 0], HR = [0.148, 0.152, 0.142];
  const HEAD_DEFORM = {
    round: (u) => { const t = clamp((-u.y - 0.25) / 0.75, 0, 1); return new V3(u.x * HR[0] * (1 + 0.06 * Math.sin(Math.PI * t)), u.y * HR[1], u.z * HR[2]); },
    long: (u) => { const t = clamp((-u.y - 0.25) / 0.75, 0, 1); return new V3(u.x * HR[0] * (1 - 0.13 * t), u.y * HR[1] * (1 + 0.2 * t * t), u.z * HR[2] * (1 - 0.04 * t) + 0.008 * t * Math.max(0, u.z)); },
    square: (u) => { const t = clamp((-u.y - 0.25) / 0.75, 0, 1); return new V3(u.x * HR[0] * (1 + 0.11 * t), Math.max(u.y * HR[1] * (1 + 0.05 * t), -HR[1] * 0.93), u.z * HR[2] * (1 + 0.035 * t)); },
    // wide forehead, small pointed chin
    heart: (u) => { const t = clamp((-u.y - 0.1) / 0.9, 0, 1), top = clamp((u.y - 0.1) / 0.9, 0, 1);
      return new V3(u.x * HR[0] * (1 + 0.06 * top - 0.3 * t ** 1.6), u.y * HR[1] * (1 + 0.06 * t ** 2), u.z * HR[2] * (1 - 0.05 * t)); },
    // full, round cheeks and a short jaw
    chubby: (u) => { const t = clamp((-u.y - 0.05) / 0.95, 0, 1);
      return new V3(u.x * HR[0] * (1 + 0.17 * Math.sin(Math.PI * Math.min(1, t * 1.15))), Math.max(u.y * HR[1] * 0.96, -HR[1] * 0.9), u.z * HR[2] * (1 + 0.04 * t)); },
    // high cheekbones tapering to a sharp V chin
    sharp: (u) => { const t = clamp((-u.y - 0.1) / 0.9, 0, 1);
      return new V3(u.x * HR[0] * (1 + 0.05 * Math.sin(Math.PI * Math.min(1, t * 2)) - 0.34 * t ** 2), u.y * HR[1] * (1 + 0.16 * t ** 2.2), u.z * HR[2] * (1 - 0.06 * t)); },
  };
  // ゲームキャラ風のシャープな輪郭: 目より上(u.y > -0.25)は一切変えず、頬から下だけを
  // 「頬を少し狭く → あごへ向かって直線的に細く → 下あごに角 → あご先を細く尖らせて少し長く」に作り替える
  const SHARPEN = { round: 0.85, long: 0.6, square: 0.7, heart: 0.4, chubby: 0.75, sharp: 0.3 };
  for (const kind of Object.keys(HEAD_DEFORM)) {
    const base = HEAD_DEFORM[kind], k = SHARPEN[kind];
    HEAD_DEFORM[kind] = (u) => {
      const q = base(u), t = clamp((-u.y - 0.25) / 0.75, 0, 1);
      if (t <= 0) return q;
      const sm = t * t * (3 - 2 * t);                                   // 頬の横幅を少し狭く(なめらかに)
      const jaw = Math.pow(clamp((t - 0.18) / 0.82, 0, 1), 1.12);        // 頬から下あごへ、ほぼ直線的に細く(角度がつく)
      const tip = Math.pow(t, 4.5);                                      // あご先だけをさらに細く尖らせる
      const w = 1 - k * (0.06 * sm + 0.2 * jaw + 0.15 * tip);
      q.x = (q.x) * w;
      q.z = q.z * (1 - k * (0.04 * jaw + 0.07 * tip)) + k * 0.012 * tip * Math.max(0, u.z); // あご先を少し前へ
      q.y = q.y * (1 + k * (0.09 * t * t + 0.1 * tip));                  // 顔の縦を少し伸ばす(あごが下へ)
      return q;
    };
  }
  function surfaceFrame(deform, dir) {
    const u = v(dir).normalize(), p = deform(u);
    const n = new V3(p.x / (HR[0] ** 2), p.y / (HR[1] ** 2), p.z / (HR[2] ** 2)).normalize();
    return { p: p.add(v(HC)), n };
  }
  function eulerFromNormal(n, rz) { return [-Math.atan2(n.y, Math.hypot(n.x, n.z)), Math.atan2(n.x, n.z), rz || 0]; }
  function onSurface(mat, deform, dir, r, inset, rz) {
    const f = surfaceFrame(deform, dir);
    const c = f.p.addScaledVector(f.n, -inset);
    return ellipsoid(mat, 'Head', [c.x, c.y, c.z], r, eulerFromNormal(f.n, rz), [16, 10]);
  }
  function headPrims(kind, ear) {
    const D = HEAD_DEFORM[kind], C = v(HC), out = [];
    out.push(custom('Skin', 'Head', tpl.sphere(48, 36), p => D(p).add(C)));
    out.push(onSurface('Skin', D, [0, -0.2, 0.98], [0.019, 0.017, 0.018], 0.007));          // nose
    out.push(onSurface('Mouth', D, [0, -0.5, 0.86], [0.019, 0.0055, 0.006], 0.0035));       // mouth
    for (const [x] of SIDES) {
      out.push(onSurface('Blush', D, [x * 0.6, -0.33, 0.74], [0.024, 0.013, 0.005], 0.003)); // cheeks
      const e = ear;
      // 頭に沿って寝かせた小さな耳(板状)。上端だけ少し外・後ろへ傾けて、控えめな尖りを残す
      out.push(ellipsoid('Skin', 'Head', [x * e.out, HC[1] + e.y, -0.018], e.r, [e.pitch, -x * e.yaw, -x * e.tilt], [16, 12]));
    }
    return out;
  }
  // One standard ear for every head (size, shape and position are identical), so heads only differ by their face shape.
  const STD_EAR = { out: 0.152, y: 0.004, r: [0.011, 0.046, 0.026], pitch: 0.0, yaw: 0.35, tilt: 0.4 };
  const EARS = { pointed: STD_EAR, long: STD_EAR, small: STD_EAR, round: STD_EAR, big: STD_EAR };

  /* ---------------- eyes / brows (anchored on the shared upper-face surface) ---------------- */
  // Every head uses identical geometry above the cheek line, so eye/brow anchors fit all heads.
  function faceEl(mat, x, y, dx, dy, off, r, rz) {
    const z = HR[2] * Math.sqrt(Math.max(0, 1 - (x / HR[0]) ** 2 - (y / HR[1]) ** 2));
    const n = new V3(x / HR[0] ** 2, y / HR[1] ** 2, z / HR[2] ** 2).normalize();
    const rot = eulerFromNormal(n, rz);
    const e = new THREE.Euler(rot[0], rot[1], rot[2], 'YXZ');
    const c = new V3(x, y, z).add(new V3(dx, dy, off).applyEuler(e)).add(v(HC));
    return ellipsoid(mat, 'Head', [c.x, c.y, c.z], r, rot, [18, 12]);
  }
  const EYE_X = 0.052, EYE_Y = -0.005, EYE_SIZE = 1.32;
  const eyeEl = (mat, x, y, dx, dy, off, r, rz) => faceEl(mat, x, y, dx * EYE_SIZE, dy * EYE_SIZE, off, [r[0] * EYE_SIZE, r[1] * EYE_SIZE, r[2]], rz);
  const EYES = {
    big: x => [eyeEl('Eye_White', x * EYE_X, EYE_Y, 0, 0, -0.001, [0.024, 0.029, 0.008]),
      eyeEl('Iris', x * EYE_X, EYE_Y, 0, -0.002, 0.0015, [0.0175, 0.022, 0.008]),
      eyeEl('Highlight', x * EYE_X, EYE_Y, 0.006, 0.008, 0.0085, [0.0055, 0.0065, 0.003])],
    almond: x => [eyeEl('Eye_White', x * EYE_X, EYE_Y, 0, 0, -0.001, [0.028, 0.015, 0.008], x * 0.12),
      eyeEl('Iris', x * EYE_X, EYE_Y, 0, -0.001, 0.0015, [0.013, 0.0145, 0.008]),
      eyeEl('Lash', x * EYE_X, EYE_Y, 0, 0.013, 0.002, [0.031, 0.0042, 0.006], x * 0.12),
      eyeEl('Highlight', x * EYE_X, EYE_Y, 0.005, 0.005, 0.0085, [0.0042, 0.0045, 0.003])],
    dot: x => [eyeEl('Iris', x * EYE_X, EYE_Y, 0, -0.002, -0.0005, [0.012, 0.019, 0.008]),
      eyeEl('Highlight', x * EYE_X, EYE_Y, 0.004, 0.006, 0.0065, [0.004, 0.005, 0.003])],
    // outer corners drooping: a gentle, sleepy-kind look
    droop: x => [eyeEl('Eye_White', x * EYE_X, EYE_Y, 0, 0, -0.001, [0.025, 0.023, 0.008], -x * 0.28),
      eyeEl('Iris', x * EYE_X, EYE_Y, 0, -0.002, 0.0015, [0.0155, 0.018, 0.008], -x * 0.28),
      eyeEl('Lash', x * EYE_X, EYE_Y, 0, 0.0125, 0.002, [0.027, 0.0036, 0.006], -x * 0.28),
      eyeEl('Highlight', x * EYE_X, EYE_Y, 0.005, 0.005, 0.0085, [0.0045, 0.005, 0.003])],
    // heavy upper lids: the "unimpressed" half-open look
    sleepy: x => [eyeEl('Eye_White', x * EYE_X, EYE_Y, 0, -0.002, -0.001, [0.025, 0.017, 0.008]),
      eyeEl('Iris', x * EYE_X, EYE_Y, 0, -0.004, 0.0015, [0.0135, 0.0135, 0.008]),
      eyeEl('Skin', x * EYE_X, EYE_Y, 0, 0.0075, 0.003, [0.029, 0.0105, 0.008]),
      eyeEl('Lash', x * EYE_X, EYE_Y, 0, 0.0025, 0.0045, [0.029, 0.0028, 0.006])],
    // large shiny eyes with two catch-lights
    sparkle: x => [eyeEl('Eye_White', x * EYE_X, EYE_Y, 0, 0, -0.001, [0.0214, 0.0262, 0.008]),
      eyeEl('Iris', x * EYE_X, EYE_Y, 0, -0.0025, 0.0015, [0.0169, 0.0218, 0.008]),
      eyeEl('Highlight', x * EYE_X, EYE_Y, 0.0062, 0.0095, 0.0088, [0.0055, 0.0061, 0.003]),
      eyeEl('Highlight', x * EYE_X, EYE_Y, -0.0053, -0.0087, 0.0088, [0.003, 0.0033, 0.003]),
      eyeEl('Lash', x * EYE_X, EYE_Y, 0, 0.0233, 0.002, [0.0225, 0.0029, 0.006], x * 0.1)],
  };
  // 絵の目: 顔の表面(上顔の共通の楕円体)に沿って曲げた板に、目の絵(透過PNG)を貼る。黒目の位置(ax, ay)を元の目の位置に合わせる
  const TEX_EYES = {};  // name -> {L:[w,h,ax,ay], R:[...]}  (build-assets.html から設定)
  const TEX_K = 0.00068;  // 画像1ピクセルあたりの大きさ(頭部座標)
  function texEye(name, x) {
    const m = TEX_EYES[name][x > 0 ? 'R' : 'L'], pw = m[0] * TEX_K, ph = m[1] * TEX_K, ax = m[2], ay = m[3];
    const xe = x * EYE_X, ye = EYE_Y;
    return { tpl: tpl.plane(14, 10), mat: 'Eye_Tex:' + name + '_' + (x > 0 ? 'R' : 'L'), bone: 'Head',
      uv: p => [(p.x + 1) / 2, (p.y + 1) / 2],
      map: p => {
        const fx = xe + ((p.x + 1) / 2 - ax) * pw, fy = ye - ((1 - (p.y + 1) / 2) - ay) * ph;
        const z = HR[2] * Math.sqrt(Math.max(0, 1 - (fx / HR[0]) ** 2 - (fy / HR[1]) ** 2));
        const n = new V3(fx / HR[0] ** 2, fy / HR[1] ** 2, z / HR[2] ** 2).normalize();
        return new V3(fx, fy, z).addScaledVector(n, 0.0016).add(v(HC));
      } };
  }
  const BROWS = {
    thick: x => [faceEl('Hair', x * 0.055, 0.058, 0, 0, 0.0, [0.027, 0.0078, 0.007], x * -0.08)],
    thin: x => [faceEl('Hair', x * 0.057, 0.064, 0, 0, 0.0, [0.029, 0.0045, 0.005], x * 0.2)],
    droop: x => [faceEl('Hair', x * 0.055, 0.058, 0, 0, 0.0, [0.026, 0.0065, 0.006], -x * 0.3)],
    sharp: x => [faceEl('Hair', x * 0.054, 0.056, 0, 0, 0.0, [0.03, 0.0062, 0.006], x * 0.42)],
    short: x => [faceEl('Hair', x * 0.047, 0.06, 0, 0, 0.0, [0.017, 0.0095, 0.007], x * 0.05)],
  };

  /* ---------------- hair (a shell around the shared cranium; uncovered areas sink inside the head) ---------------- */
  const HAIR_C = [0, HC[1] + 0.008, -0.006], HAIR_R = [0.162, 0.166, 0.158];
  function hairShell(coverage, volume) {
    const C = v(HAIR_C);
    return custom('Hair', 'Head', tpl.sphere(56, 40), u => {
      const c = coverage(u), s = lerp(0.84, 1, c) * volume(u);
      return new V3(u.x * HAIR_R[0] * s, u.y * HAIR_R[1] * s, u.z * HAIR_R[2] * s).add(C);
    });
  }
  function tuft(dir, len, rad) {
    const d = v(dir).normalize(), C = v(HAIR_C).addScaledVector(d, 0.15);
    const q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d);
    const e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
    return ellipsoid('Hair', 'Head', [C.x, C.y, C.z], [rad, len, rad * 0.8], [e.x, e.y, e.z], [14, 10]);
  }
  const HAIR = {
    short: () => [
      hairShell(u => {
        const front = 0.37 + 0.05 * Math.cos(u.x * 22), line = lerp(-0.3, front, sstep(-0.15, 0.55, u.z));
        return sstep(line - 0.05, line + 0.05, u.y);
      }, u => 1 + 0.06 * Math.max(0, u.y) ** 2),
      tuft([0, 1, 0.35], 0.07, 0.04), tuft([0.4, 0.9, 0.2], 0.06, 0.035), tuft([-0.4, 0.9, 0.2], 0.06, 0.035),
      tuft([0.2, 0.8, -0.5], 0.065, 0.04), tuft([-0.2, 0.8, -0.5], 0.065, 0.04), tuft([0, 0.5, -0.85], 0.06, 0.04),
    ],
    spiky: () => [
      hairShell(u => { const l = lerp(-0.2, 0.34 + 0.07 * Math.cos(u.x * 16), sstep(-0.15, 0.55, u.z)); return sstep(l - 0.05, l + 0.05, u.y); }, u => 1 + 0.05 * Math.max(0, u.y) ** 2),
      ...[[0, 1, 0.45], [0.35, 0.95, 0.35], [-0.35, 0.95, 0.35], [0.65, 0.7, 0.2], [-0.65, 0.7, 0.2], [0.2, 1, -0.1], [-0.2, 1, -0.1], [0, 0.85, -0.55], [0.4, 0.75, -0.5], [-0.4, 0.75, -0.5]]
        .map(d => tuft(d, 0.11, 0.045)),
    ],
    buzz: () => [hairShell(u => { const l = lerp(-0.05, 0.46, sstep(-0.15, 0.55, u.z)); return sstep(l - 0.05, l + 0.05, u.y); }, () => 0.955)],
    ponytail: () => {
      const Y = HC[1];
      return [
        hairShell(u => {
          const front = 0.3 - 0.13 * u.x, line = lerp(-0.5, front, sstep(-0.15, 0.55, u.z));
          return sstep(line - 0.05, line + 0.05, u.y);
        }, u => 1 + 0.03 * Math.max(0, u.y)),
        ellipsoid('Leather', 'Head', [0, Y + 0.05, -0.158], [0.034, 0.034, 0.026]),
        capsule('Hair', 'Head', [0, Y + 0.045, -0.178], [0, Y - 0.11, -0.222], 0.05, 0.042),
        capsule('Hair', 'Head', [0, Y - 0.11, -0.222], [0, Y - 0.26, -0.2], 0.042, 0.012),
      ];
    },
    bob: () => [
      hairShell(u => {
        const w = sstep(0.1, 0.4, u.z) * (1 - sstep(0.66, 0.86, Math.abs(u.x)));
        const line = lerp(-0.62, 0.3 + 0.03 * Math.cos(u.x * 30), w);
        return sstep(line - 0.05, line + 0.05, u.y);
      }, u => (1 + 0.04 * Math.max(0, u.y)) * (1 + 0.1 * sstep(0, -0.55, u.y))),
      ellipsoid('Hair', 'Head', [0, HC[1] + 0.168, -0.05], [0.068, 0.062, 0.066]),
    ],
  };

  /* ---------------- clothes (built from the same body formulas, so they fit both body types) ---------------- */
  const cr = (y, S, d) => inflate(torsoAt(y, S), d);
  function scaleRing(r, y, fx, fz) { return [y, r[1] * fx, r[2] * fz, r[3]]; }
  function band(y0, y1, S, d, mat) {
    const top = cr(y1, S, d), bot = cr(y0, S, d), mid = cr((y0 + y1) / 2, S, d + 0.003);
    return loft(mat, torsoW, [cr(y1 + 0.004, S, d - 0.01), top, mid, bot, cr(y0 - 0.004, S, d - 0.01)]);
  }
  function sleeveUpper(S, x, sd, d, mat, toY) {
    const L = limb(S), out = [];
    out.push(ellipsoid(mat, sd + 'Arm', [x * 0.148, 1.075, -0.003], [L.shoulder + d, L.shoulder * 0.9 + d, L.shoulder + d]));
    if (toY == null) out.push(capsule(mat, sd + 'Arm', J.sh(x), J.el(x), L.upArm[0] + d, L.upArm[1] + d));
    else {
      const t = (1.075 - toY) / (1.075 - 0.87), end = [lerp(J.sh(x)[0], J.el(x)[0], t), toY, 0];
      out.push(tube(mat, sd + 'Arm', J.sh(x), end, L.upArm[0] + d, lerp(L.upArm[0], L.upArm[1], t) + d + 0.006));
    }
    return out;
  }
  function boots(S, x, sd, top) {
    const L = limb(S);
    return [
      tube('Leather', sd + 'Leg', [x * 0.08, top, 0], [x * 0.08, 0.05, 0], shinR(S, top) + 0.022, shinR(S, 0.05) + 0.016),
      tube('Leather', sd + 'Leg', [x * 0.08, top + 0.012, 0], [x * 0.08, top - 0.02, 0], shinR(S, top) + 0.03, shinR(S, top) + 0.026),
      ellipsoid('Leather', sd + 'Foot', [x * 0.08, 0.043, 0.036], [K(S, 0.044, 0.05) + 0.012, 0.05, 0.1]),
    ];
  }
  function tunicPrims(S) {
    const out = [], d = 0.014, dm = 0.035 * (S.m || 0), hip = cr(0.7, S, d + dm), mg = 1 + 0.12 * (S.m || 0);   // male hips are narrower but the thighs thicker: widen the skirt to keep them covered
    const sr = (y, fx, fz) => scaleRing(hip, y, fx * mg, fz * mg);
    out.push(loft('Cloth_Main', torsoW, [
      [1.145, K(S, 0.06, 0.068), K(S, 0.054, 0.062), -0.005], cr(1.12, S, d), cr(1.08, S, d), cr(1.03, S, d), cr(0.98, S, d),
      cr(0.92, S, d), cr(0.86, S, d), cr(0.8, S, d), cr(0.74, S, d + dm * 0.45), cr(0.69, S, d + dm),
      sr(0.63, 1.08, 1.15), sr(0.56, 1.22, 1.35), sr(0.49, 1.32, 1.5), sr(0.475, 1.33, 1.51),
    ], 36));
    out.push(band(0.775, 0.825, S, 0.024, 'Leather'));
    out.push(ellipsoid('Accent', 'Hips', [0, 0.8, frontZ(0.8, S, 0.03)], [0.022, 0.018, 0.008]));
    for (const [x, sd] of SIDES) {
      const L = limb(S);
      out.push(...sleeveUpper(S, x, sd, 0.013, 'Cloth_Main'));
      out.push(tube('Cloth_Main', sd + 'ForeArm', J.el(x), [x * 0.211, 0.718, 0], L.foreArm[0] + 0.014, L.foreArm[1] + 0.02));
      out.push(capsule('Cloth_Sub', sd + 'UpLeg', J.hip(x), J.kn(x), L.thigh[0] + 0.012, L.thigh[1] + 0.012));
      out.push(tube('Cloth_Sub', sd + 'Leg', [x * 0.08, 0.41, 0], [x * 0.08, 0.24, 0], shinR(S, 0.41) + 0.012, shinR(S, 0.24) + 0.012));
      out.push(...boots(S, x, sd, 0.29));
    }
    return out;
  }
  function shirtPrims(S) {      // short-sleeved shirt (tucked in) + trousers + boots
    const out = [], d = 0.012, L0 = limb(S), dp = 0.022;
    out.push(loft('Cloth_Main', torsoW, [
      [1.145, L0.neck + 0.014, L0.neck + 0.012, -0.005], cr(1.12, S, d), cr(1.08, S, d), cr(1.03, S, d), cr(0.98, S, d), cr(0.92, S, d), cr(0.86, S, d), cr(0.8, S, d + 0.004), cr(0.77, S, d + 0.006),
    ], 36));
    out.push(tube('Cloth_Sub', chainNeck(), [0, 1.125, -0.004], [0, 1.16, -0.004], L0.neck + 0.016, L0.neck + 0.011, 16));    // collar
    out.push(loft('Cloth_Sub', torsoW, [cr(0.81, S, dp), cr(0.77, S, dp), cr(0.73, S, dp), cr(0.69, S, dp), cr(0.65, S, dp), [0.612, 0.05, 0.045, 0]], 36));
    out.push(band(0.775, 0.825, S, 0.03, 'Leather'));
    out.push(ellipsoid('Accent', 'Hips', [0, 0.8, frontZ(0.8, S, 0.036)], [0.022, 0.018, 0.008]));
    for (const [x, sd] of SIDES) {
      out.push(...sleeveUpper(S, x, sd, 0.013, 'Cloth_Main', 0.93));
      out.push(capsule('Cloth_Sub', sd + 'UpLeg', J.hip(x), J.kn(x), L0.thigh[0] + 0.016, L0.thigh[1] + 0.016));
      out.push(tube('Cloth_Sub', sd + 'Leg', [x * 0.08, 0.41, 0], [x * 0.08, 0.2, 0], shinR(S, 0.41) + 0.016, shinR(S, 0.2) + 0.018));
      out.push(...boots(S, x, sd, 0.2));
    }
    return out;
  }
  const chainNeck = () => 'Neck';
  function dressRings(S) {
    const d = 0.012, hip = cr(0.7, S, d);
    return [
      [1.13, K(S, 0.075, 0.085), K(S, 0.06, 0.068), -0.004], cr(1.1, S, d), cr(1.06, S, d), cr(1.0, S, d), cr(0.94, S, d),
      cr(0.88, S, d), cr(0.82, S, d), cr(0.76, S, d), cr(0.71, S, d),
      scaleRing(hip, 0.66, 1.1, 1.14), scaleRing(hip, 0.55, 1.3, 1.42), scaleRing(hip, 0.42, 1.5, 1.68),
      scaleRing(hip, 0.28, 1.64, 1.86), scaleRing(hip, 0.16, 1.74, 1.98), scaleRing(hip, 0.15, 1.75, 1.99),
    ];
  }
  function ringAt(rings, y) {
    for (let i = 0; i < rings.length - 1; i++) {
      const a = rings[i], b = rings[i + 1];
      if (y <= a[0] && y >= b[0]) { const t = (a[0] - y) / (a[0] - b[0]); return a.map((q, k) => lerp(q, b[k], t)); }
    }
    return rings[rings.length - 1];
  }
  function dressPrims(S) {
    const out = [], rings = dressRings(S);
    out.push(loft('Cloth_Main', torsoW, rings, 40));
    out.push(band(0.8, 0.85, S, 0.022, 'Cloth_Sub'));
    for (const [x, sd] of SIDES) {
      const L = limb(S);
      out.push(ellipsoid('Cloth_Main', sd + 'Arm', [x * 0.165, 1.055, 0], [K(S, 0.07, 0.083), 0.07, K(S, 0.07, 0.082)]));
      out.push(ellipsoid('Leather', sd + 'Foot', [x * 0.08, 0.042, 0.034], [K(S, 0.044, 0.05) + 0.008, 0.046, 0.096]));
    }
    return out;
  }
  // ----- long robe: straight, wide sleeves, sash, gold trim -----
  function robePrims(S) {
    const out = [], d = 0.016, L0 = limb(S), hip = cr(0.7, S, d + 0.03 * (S.m || 0)), mg = 1 + 0.1 * (S.m || 0);
    const sr = (y, fx, fz) => scaleRing(hip, y, fx * mg, fz * mg);
    out.push(loft('Cloth_Main', torsoW, [
      [1.15, L0.neck + 0.016, L0.neck + 0.014, -0.005], cr(1.12, S, d), cr(1.08, S, d), cr(1.03, S, d), cr(0.98, S, d), cr(0.92, S, d), cr(0.86, S, d), cr(0.8, S, d), cr(0.74, S, d),
      sr(0.66, 1.12, 1.2), sr(0.5, 1.28, 1.42), sr(0.34, 1.42, 1.62), sr(0.2, 1.52, 1.78), sr(0.1, 1.58, 1.88), sr(0.085, 1.58, 1.88),
    ], 40));
    out.push(loft('Accent', torsoW, [sr(0.12, 1.585, 1.89), sr(0.1, 1.595, 1.9), sr(0.08, 1.595, 1.9), sr(0.065, 1.585, 1.89)], 40));       // hem trim
    out.push(band(0.78, 0.84, S, 0.03, 'Leather'));                                                                                   // sash
    out.push(tube('Accent', 'Neck', [0, 1.1, -0.004], [0, 1.15, -0.004], L0.neck + 0.024, L0.neck + 0.018, 18));                          // collar trim
    for (const [x, sd] of SIDES) {
      const Jp = [J.el(x), [x * 0.211, 0.7, 0]];
      out.push(...sleeveUpper(S, x, sd, 0.016, 'Cloth_Main'));
      out.push(tube('Cloth_Main', sd + 'ForeArm', Jp[0], Jp[1], L0.foreArm[0] + 0.02, L0.foreArm[1] + 0.058));                              // flared sleeve
      out.push(tube('Accent', sd + 'ForeArm', [x * 0.2095, 0.708, 0], Jp[1], L0.foreArm[1] + 0.06, L0.foreArm[1] + 0.058));
      out.push(ellipsoid('Leather', sd + 'Foot', [x * 0.08, 0.042, 0.034], [K(S, 0.044, 0.05) + 0.008, 0.046, 0.096]));
    }
    return out;
  }
  // ----- shirt + vest + trousers -----
  function vestPrims(S) {
    const out = [], d = 0.012, dv = 0.026, L0 = limb(S), dp = 0.022;
    out.push(loft('Cloth_Sub', torsoW, [
      [1.145, L0.neck + 0.014, L0.neck + 0.012, -0.005], cr(1.12, S, d), cr(1.08, S, d), cr(1.03, S, d), cr(0.98, S, d), cr(0.92, S, d), cr(0.86, S, d), cr(0.8, S, d), cr(0.76, S, d),
    ], 36));
    out.push(tube('Cloth_Sub', 'Neck', [0, 1.125, -0.004], [0, 1.16, -0.004], L0.neck + 0.018, L0.neck + 0.012, 16));
    out.push(loft('Cloth_Main', torsoW, [cr(1.33, S, dv - 0.01), cr(1.3, S, dv), cr(1.2, S, dv), cr(1.1, S, dv), cr(1.0, S, dv), cr(0.92, S, dv), cr(0.84, S, dv), cr(0.79, S, dv - 0.004)], 36));
    out.push(loft('Leather', torsoW, [cr(0.82, S, dp), cr(0.77, S, dp), cr(0.73, S, dp), cr(0.69, S, dp), cr(0.65, S, dp), [0.612, 0.05, 0.045, 0]], 36));
    const zf = y => frontZ(y, S, dv);
    for (let i = 0; i < 3; i++) out.push(ellipsoid('Accent', 'Chest', [0, 1.22 - i * 0.12, zf(1.22 - i * 0.12) + 0.004], [0.01, 0.01, 0.006]));
    for (const [x, sd] of SIDES) {
      out.push(...sleeveUpper(S, x, sd, 0.013, 'Cloth_Sub'));
      out.push(tube('Cloth_Sub', sd + 'ForeArm', J.el(x), [x * 0.211, 0.712, 0], L0.foreArm[0] + 0.014, L0.foreArm[1] + 0.02));
      out.push(capsule('Cloth_Main', 'Chest', [x * 0.07, 1.3, zf(1.3) - 0.002], [x * 0.1, 1.38, -0.004], 0.014, 0.014));              // shoulder strap
      out.push(capsule('Cloth_Main', 'Chest', [x * 0.1, 1.38, -0.004], [x * 0.08, 1.28, backZ(1.28, S, dv) + 0.002], 0.014, 0.014));
      out.push(capsule('Leather', sd + 'UpLeg', J.hip(x), J.kn(x), L0.thigh[0] + 0.016, L0.thigh[1] + 0.016));
      out.push(tube('Leather', sd + 'Leg', [x * 0.08, 0.41, 0], [x * 0.08, 0.2, 0], shinR(S, 0.41) + 0.016, shinR(S, 0.2) + 0.018));
      out.push(...boots(S, x, sd, 0.2));
    }
    return out;
  }
  // ----- poncho over trousers -----
  function ponchoPrims(S) {
    const out = [], d = 0.012, L0 = limb(S), m = S.m || 0;
    const pr = (y, f, g) => { const r = torsoAt(y, S); return [r[0], r[1] * f + 0.02 * m, r[2] * (g || f), r[3]]; };
    out.push(loft('Cloth_Main', torsoW, [
      [1.15, L0.neck + 0.018, L0.neck + 0.016, -0.005], pr(1.13, 1.3, 1.3), pr(1.09, 1.55, 1.45), pr(1.0, 1.75, 1.6), pr(0.9, 1.95, 1.72), pr(0.8, 2.1, 1.84), pr(0.72, 2.2, 1.92), pr(0.66, 2.26, 1.96),
    ], 40));
    out.push(loft('Accent', torsoW, [pr(0.72, 2.205, 1.925), pr(0.69, 2.235, 1.945), pr(0.665, 2.265, 1.965), pr(0.64, 2.28, 1.975)], 40));
    out.push(loft('Cloth_Sub', torsoW, [cr(0.83, S, 0.02), cr(0.77, S, 0.022), cr(0.73, S, 0.022), cr(0.69, S, 0.022), cr(0.65, S, 0.022), [0.612, 0.05, 0.045, 0]], 36));
    for (const [x, sd] of SIDES) {
      out.push(capsule('Cloth_Sub', sd + 'UpLeg', J.hip(x), J.kn(x), L0.thigh[0] + 0.016, L0.thigh[1] + 0.016));
      out.push(tube('Cloth_Sub', sd + 'Leg', [x * 0.08, 0.41, 0], [x * 0.08, 0.2, 0], shinR(S, 0.41) + 0.016, shinR(S, 0.2) + 0.018));
      out.push(...boots(S, x, sd, 0.2));
    }
    return out;
  }
  // ----- sleeveless top + shorts + sandals -----
  function tankPrims(S) {
    const out = [], d = 0.012, L0 = limb(S), dp = 0.022;
    out.push(loft('Cloth_Main', torsoW, [cr(1.31, S, d - 0.004), cr(1.28, S, d), cr(1.2, S, d), cr(1.12, S, d), cr(1.04, S, d), cr(0.96, S, d), cr(0.9, S, d), cr(0.84, S, d), cr(0.8, S, d + 0.004)], 36));
    out.push(loft('Cloth_Sub', torsoW, [cr(0.84, S, dp), cr(0.8, S, dp), cr(0.76, S, dp), cr(0.72, S, dp), cr(0.68, S, dp), cr(0.64, S, dp), [0.612, 0.05, 0.045, 0]], 36));
    out.push(band(0.8, 0.85, S, 0.03, 'Leather'));
    for (const [x, sd] of SIDES) {
      out.push(capsule('Cloth_Main', 'Chest', [x * 0.065, 1.29, frontZ(1.29, S, d) - 0.002], [x * 0.1, 1.4, -0.004], 0.012, 0.012));
      out.push(capsule('Cloth_Main', 'Chest', [x * 0.1, 1.4, -0.004], [x * 0.075, 1.28, backZ(1.28, S, d) + 0.002], 0.012, 0.012));
      const ul = J.hip(x), kn = J.kn(x), mid = [ul[0] + (kn[0] - ul[0]) * 0.6, ul[1] + (kn[1] - ul[1]) * 0.6, 0];
      out.push(capsule('Cloth_Sub', sd + 'UpLeg', ul, mid, L0.thigh[0] + 0.02, L0.thigh[0] * 0.86 + 0.02));
      out.push(ellipsoid('Leather', sd + 'Foot', [x * 0.08, 0.034, 0.04], [K(S, 0.044, 0.05) + 0.012, 0.03, 0.1]));
      out.push(tube('Leather', sd + 'Foot', [x * 0.08, 0.075, 0.0], [x * 0.08, 0.06, 0.0], 0.044, 0.046, 14, 1));
    }
    return out;
  }
  function overallPrims(S) {
    const out = [], ds = 0.012, dm = 0.026, hip = cr(0.7, S, dm);
    out.push(loft('Cloth_Sub', torsoW, [
      [1.14, K(S, 0.06, 0.068), K(S, 0.054, 0.062), -0.005], cr(1.12, S, ds), cr(1.08, S, ds), cr(1.03, S, ds), cr(0.98, S, ds),
      cr(0.92, S, ds), cr(0.86, S, ds), cr(0.8, S, ds), cr(0.74, S, ds),
    ], 32));
    out.push(loft('Cloth_Main', torsoW, [
      cr(0.985, S, dm - 0.012), cr(0.98, S, dm), cr(0.92, S, dm), cr(0.86, S, dm), cr(0.8, S, dm), cr(0.74, S, dm), cr(0.69, S, dm),
      scaleRing(hip, 0.645, 0.9, 0.92), scaleRing(hip, 0.62, 0.55, 0.6), scaleRing(hip, 0.612, 0.2, 0.2),
    ], 32));
    const zf = y => frontZ(y, S, dm), zb = y => backZ(y, S, dm);
    out.push(ellipsoid('Cloth_Main', 'Chest', [0, 1.005, zf(1.0) - 0.002], [0.078, 0.062, 0.008], [-0.1, 0, 0]));
    for (const [x, sd] of SIDES) {
      const L = limb(S);
      out.push(...sleeveUpper(S, x, sd, 0.013, 'Cloth_Sub', 0.95));
      out.push(capsule('Cloth_Main', 'Chest', [x * 0.06, 1.05, zf(1.05) - 0.002], [x * 0.088, 1.125, 0], 0.011, 0.011));
      out.push(capsule('Cloth_Main', 'Chest', [x * 0.088, 1.125, 0], [x * 0.07, 0.99, zb(0.99) + 0.002], 0.011, 0.011));
      out.push(ellipsoid('Accent', 'Chest', [x * 0.06, 1.045, zf(1.045) + 0.006], [0.011, 0.011, 0.006]));
      out.push(capsule('Cloth_Main', sd + 'UpLeg', J.hip(x), J.kn(x), L.thigh[0] + dm, L.thigh[1] + dm));
      out.push(tube('Cloth_Main', sd + 'Leg', [x * 0.08, 0.42, 0], [x * 0.08, 0.17, 0], shinR(S, 0.42) + 0.024, shinR(S, 0.17) + 0.026));
      out.push(tube('Cloth_Main', sd + 'Leg', [x * 0.08, 0.2, 0], [x * 0.08, 0.16, 0], shinR(S, 0.2) + 0.034, shinR(S, 0.16) + 0.034));
      out.push(...boots(S, x, sd, 0.17));
    }
    return out;
  }

  /* ---------------- accessories ---------------- */
  function bandanaPrims() {
    const Y = HC[1];
    return [
      torus('Accent_Cloth', 'Head', [0, Y + 0.072, -0.008], 0.17, 0.166, 0.02, [-0.22, 0, 0]),
      ellipsoid('Accent_Cloth', 'Head', [0, Y + 0.045, -0.178], [0.03, 0.024, 0.022]),
      ellipsoid('Accent_Cloth', 'Head', [0.03, Y - 0.01, -0.19], [0.018, 0.05, 0.008], [0.35, 0, -0.35]),
      ellipsoid('Accent_Cloth', 'Head', [-0.025, Y - 0.005, -0.188], [0.018, 0.045, 0.008], [0.35, 0, 0.3]),
    ];
  }
  function beardPrims() {
    const Y = HC[1];
    return [
      ellipsoid('Hair', 'Head', [0, Y - 0.136, 0.07], [0.078, 0.05, 0.068]),
      ellipsoid('Hair', 'Head', [0.062, Y - 0.1, 0.03], [0.034, 0.055, 0.075], [0, 0, 0.15]), ellipsoid('Hair', 'Head', [-0.062, Y - 0.1, 0.03], [0.034, 0.055, 0.075], [0, 0, -0.15]),
      ellipsoid('Hair', 'Head', [0.03, Y - 0.05, 0.128], [0.036, 0.012, 0.014], [0, 0, 0.22]), ellipsoid('Hair', 'Head', [-0.03, Y - 0.05, 0.128], [0.036, 0.012, 0.014], [0, 0, -0.22]),
    ];
  }
  function scarfPrims(S) {
    const zf = frontZ(1.0, S, 0.03);
    return [
      torus('Accent_Cloth', 'Neck', [0, 1.13, -0.004], K(S, 0.078, 0.09), K(S, 0.07, 0.082), 0.026, [0.12, 0, 0]),
      capsule('Accent_Cloth', 'Chest', [0.04, 1.11, K(S, 0.07, 0.085)], [0.065, 0.95, zf + 0.006], 0.026, 0.03),
    ];
  }

  /* ---------------- part catalogue ---------------- */
  const PARTS = [
    { file: 'body/body_01.glb', meta: { category: 'body', id: 'body_01', name: '女性・標準', fit: {} }, prims: () => bodyPrims({ s: 0 }) },
    { file: 'body/body_02.glb', meta: { category: 'body', id: 'body_02', name: '女性・がっしり', fit: { Stout: 1 } }, prims: () => bodyPrims({ s: 1 }) },
    { file: 'body/body_03.glb', meta: { category: 'body', id: 'body_03', name: '男性・標準', fit: { Male: 1 } }, prims: () => bodyPrims({ s: 0, m: 1 }) },
    { file: 'body/body_04.glb', meta: { category: 'body', id: 'body_04', name: '男性・がっしり', fit: { Male: 1, Stout: 1 } }, prims: () => bodyPrims({ s: 1, m: 1 }) },
    { file: 'heads/head_01.glb', meta: { category: 'head', id: 'head_01', name: 'まる顔' }, prims: () => headPrims('round', EARS.pointed) },
    { file: 'heads/head_02.glb', meta: { category: 'head', id: 'head_02', name: '面長' }, prims: () => headPrims('long', EARS.long) },
    { file: 'heads/head_03.glb', meta: { category: 'head', id: 'head_03', name: '角あご' }, prims: () => headPrims('square', EARS.small) },
    { file: 'heads/head_04.glb', meta: { category: 'head', id: 'head_04', name: 'ハート顔' }, prims: () => headPrims('heart', EARS.round) },
    { file: 'heads/head_05.glb', meta: { category: 'head', id: 'head_05', name: 'ほおぶくれ' }, prims: () => headPrims('chubby', EARS.big) },
    { file: 'heads/head_06.glb', meta: { category: 'head', id: 'head_06', name: 'シャープ顔' }, prims: () => headPrims('sharp', EARS.pointed) },
    { file: 'eyes/eyes_01.glb', meta: { category: 'eyes', id: 'eyes_01', name: 'ぱっちり' }, prims: () => [...EYES.big(1), ...EYES.big(-1)] },
    { file: 'eyes/eyes_02.glb', meta: { category: 'eyes', id: 'eyes_02', name: 'きりっと' }, prims: () => [...EYES.almond(1), ...EYES.almond(-1)] },
    { file: 'eyes/eyes_03.glb', meta: { category: 'eyes', id: 'eyes_03', name: 'つぶら' }, prims: () => [...EYES.dot(1), ...EYES.dot(-1)] },
    { file: 'eyes/eyes_04.glb', meta: { category: 'eyes', id: 'eyes_04', name: 'たれ目' }, prims: () => [...EYES.droop(1), ...EYES.droop(-1)] },
    { file: 'eyes/eyes_05.glb', meta: { category: 'eyes', id: 'eyes_05', name: 'ジト目' }, prims: () => [...EYES.sleepy(1), ...EYES.sleepy(-1)] },
    { file: 'eyes/eyes_07.glb', meta: { category: 'eyes', id: 'eyes_07', name: '絵・茶つり目' }, prims: () => [texEye('brown2', 1), texEye('brown2', -1)] },
    { file: 'eyes/eyes_08.glb', meta: { category: 'eyes', id: 'eyes_08', name: '絵・青ぱっちり' }, prims: () => [texEye('blue2', 1), texEye('blue2', -1)] },
    { file: 'eyes/eyes_09.glb', meta: { category: 'eyes', id: 'eyes_09', name: '絵・怒り目' }, prims: () => [texEye('angry', 1), texEye('angry', -1)] },
    { file: 'eyes/eyes_10.glb', meta: { category: 'eyes', id: 'eyes_10', name: '絵・紫の目' }, prims: () => [texEye('purple', 1), texEye('purple', -1)] },
    { file: 'eyes/eyes_06.glb', meta: { category: 'eyes', id: 'eyes_06', name: 'きらきら' }, prims: () => [...EYES.sparkle(1), ...EYES.sparkle(-1)] },
    { file: 'brows/brows_01.glb', meta: { category: 'brows', id: 'brows_01', name: '太眉' }, prims: () => [...BROWS.thick(1), ...BROWS.thick(-1)] },
    { file: 'brows/brows_02.glb', meta: { category: 'brows', id: 'brows_02', name: '細眉' }, prims: () => [...BROWS.thin(1), ...BROWS.thin(-1)] },
    { file: 'brows/brows_03.glb', meta: { category: 'brows', id: 'brows_03', name: 'たれ眉' }, prims: () => [...BROWS.droop(1), ...BROWS.droop(-1)] },
    { file: 'brows/brows_04.glb', meta: { category: 'brows', id: 'brows_04', name: 'きりっと眉' }, prims: () => [...BROWS.sharp(1), ...BROWS.sharp(-1)] },
    { file: 'brows/brows_05.glb', meta: { category: 'brows', id: 'brows_05', name: 'ちょん眉' }, prims: () => [...BROWS.short(1), ...BROWS.short(-1)] },
    { file: 'hair/hair_01.glb', meta: { category: 'hair', id: 'hair_01', name: 'ショート' }, prims: HAIR.short },
    { file: 'hair/hair_02.glb', meta: { category: 'hair', id: 'hair_02', name: 'ポニーテール' }, prims: HAIR.ponytail },
    { file: 'hair/hair_03.glb', meta: { category: 'hair', id: 'hair_03', name: 'ボブ＋おだんご' }, prims: HAIR.bob },
    { file: 'hair/hair_04.glb', meta: { category: 'hair', id: 'hair_04', name: 'ツンツン' }, prims: HAIR.spiky },
    { file: 'hair/hair_05.glb', meta: { category: 'hair', id: 'hair_05', name: '刈り上げ' }, prims: HAIR.buzz },
    { file: 'clothes/clothes_01.glb', meta: { category: 'clothes', id: 'clothes_01', name: '旅人のチュニック' }, prims: tunicPrims, shaped: true },
    { file: 'clothes/clothes_02.glb', meta: { category: 'clothes', id: 'clothes_02', name: '村娘のワンピース', excludes: { body: ['body_03', 'body_04'] } }, prims: dressPrims, shaped: true },
    { file: 'clothes/clothes_03.glb', meta: { category: 'clothes', id: 'clothes_03', name: '農夫のオーバーオール' }, prims: overallPrims, shaped: true },
    { file: 'clothes/clothes_04.glb', meta: { category: 'clothes', id: 'clothes_04', name: '旅の若者のシャツ' }, prims: shirtPrims, shaped: true },
    { file: 'clothes/clothes_05.glb', meta: { category: 'clothes', id: 'clothes_05', name: '賢者のローブ' }, prims: robePrims, shaped: true },
    { file: 'clothes/clothes_06.glb', meta: { category: 'clothes', id: 'clothes_06', name: 'ベストとシャツ' }, prims: vestPrims, shaped: true },
    { file: 'clothes/clothes_07.glb', meta: { category: 'clothes', id: 'clothes_07', name: '旅人のケープ' }, prims: ponchoPrims, shaped: true },
    { file: 'clothes/clothes_08.glb', meta: { category: 'clothes', id: 'clothes_08', name: '夏のタンクトップ' }, prims: tankPrims, shaped: true },
    { file: 'accessories/acc_01.glb', meta: { category: 'accessory', id: 'acc_01', name: 'バンダナ', excludes: { hair: ['hair_03'] } }, prims: bandanaPrims },
    { file: 'accessories/acc_03.glb', meta: { category: 'accessory', id: 'acc_03', name: 'あごひげ', excludes: { body: ['body_01', 'body_02'] } }, prims: beardPrims },
    { file: 'accessories/acc_02.glb', meta: { category: 'accessory', id: 'acc_02', name: 'マフラー' }, prims: scarfPrims, shaped: true },
  ];

  /* ---------------- geometry assembly ---------------- */
  // Everything bound to the Head bone (skull, face, hair, accessories) is scaled about the chin,
  // so the head can be resized without touching the body or any other part's fit.
  const HEAD_SCALE = 0.84, HEAD_PIVOT = new V3(0, 1.18, 0);
  function primPositions(prim) {
    const src = prim.tpl.attributes.position, out = new Float32Array(src.count * 3), p = new V3();
    const isHead = prim.bone === 'Head';
    for (let i = 0; i < src.count; i++) {
      p.fromBufferAttribute(src, i);
      const q = prim.map(p.clone());
      if (isHead) q.sub(HEAD_PIVOT).multiplyScalar(HEAD_SCALE).add(HEAD_PIVOT);
      out[i * 3] = q.x; out[i * 3 + 1] = q.y; out[i * 3 + 2] = q.z;
    }
    return out;
  }
  function buildGeometry(prims0, variants) {
    const boneIdx = {}; RIG.bones.forEach((b, i) => boneIdx[b.name] = i);
    const matOrder = [];
    prims0.forEach(p => { if (!matOrder.includes(p.mat)) matOrder.push(p.mat); });
    const order = []; matOrder.forEach(m => prims0.forEach((p, i) => { if (p.mat === m) order.push(i); }));
    const P = [], N = [], UV = [], SI = [], SW = [], M = variants.map(() => []), IDX = [], groups = [], used = variants.map(() => false);
    let vbase = 0;
    for (const m of matOrder) {
      const gStart = IDX.length;
      for (const i of order) {
        const pr = prims0[i]; if (pr.mat !== m) continue;
        const pos0 = primPositions(pr), vpos = variants.map(va => primPositions(va.prims[i]));
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos0, 3)); g.setIndex(pr.tpl.index.clone());
        g.computeVertexNormals();
        const nrm = g.attributes.normal.array, idx = pr.tpl.index.array, n = pos0.length / 3;
        for (let k = 0; k < n; k++) {
          const x = pos0[k * 3], y = pos0[k * 3 + 1], z = pos0[k * 3 + 2];
          P.push(x, y, z); N.push(nrm[k * 3], nrm[k * 3 + 1], nrm[k * 3 + 2]);
          if (pr.uv) { const t = pr.tpl.attributes.position, q = pr.uv(new V3(t.getX(k), t.getY(k), t.getZ(k))); UV.push(q[0], q[1]); }
          variants.forEach((va, vi) => {
            const d0 = vpos[vi][k * 3] - x, d1 = vpos[vi][k * 3 + 1] - y, d2 = vpos[vi][k * 3 + 2] - z;
            if (Math.abs(d0) + Math.abs(d1) + Math.abs(d2) > 1e-6) used[vi] = true;
            M[vi].push(d0, d1, d2);
          });
          let w = typeof pr.bone === 'function' ? pr.bone(new V3(x, y, z)) : [[pr.bone, 1]];
          w = w.filter(e => e[1] > 1e-4).slice(0, 4);
          const sum = w.reduce((a, e) => a + e[1], 0);
          for (let j = 0; j < 4; j++) {
            if (w[j]) { if (!(w[j][0] in boneIdx)) throw new Error('unknown bone ' + w[j][0]); SI.push(boneIdx[w[j][0]]); SW.push(w[j][1] / sum); }
            else { SI.push(0); SW.push(0); }
          }
        }
        for (let k = 0; k < idx.length; k++) IDX.push(idx[k] + vbase);
        vbase += n;
      }
      groups.push([gStart, IDX.length - gStart, groups.length]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    if (UV.length) geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
    geo.setIndex(IDX);
    groups.forEach(g => geo.addGroup(g[0], g[1], g[2]));
    const morphNames = [];
    if (used.some(Boolean)) {
      geo.morphAttributes.position = [];
      variants.forEach((va, vi) => { if (!used[vi]) return; const a = new THREE.Float32BufferAttribute(M[vi], 3); a.name = va.name; geo.morphAttributes.position.push(a); morphNames.push(va.name); });
      geo.morphTargetsRelative = true;
    }
    return { geo, matOrder, morphNames };
  }
  function makeSkeleton() {
    const bones = {}, list = [];
    for (const b of RIG.bones) {
      const bone = new THREE.Bone(); bone.name = b.name;
      const p = v(b.position);
      if (b.parent) { bone.position.copy(p.sub(v(RIG.bones.find(x => x.name === b.parent).position))); bones[b.parent].add(bone); }
      else bone.position.copy(p);
      bones[b.name] = bone; list.push(bone);
    }
    return { root: list[0], list };
  }
  const MESH_NAMES = { body: 'Body_Mesh', head: 'Head_Mesh', eyes: 'Eye_Mesh', brows: 'Brow_Mesh', hair: 'Hair_Mesh', clothes: 'Clothing_Mesh', accessory: 'Accessory_Mesh' };
  function buildPartObject(def) {
    // shaped parts (clothes, scarf) follow the body type through morph targets: Stout and Male
    const prims0 = def.prims({ s: 0, m: 0 }), variants = def.shaped ? [{ name: 'Stout', prims: def.prims({ s: 1, m: 0 }) }, { name: 'Male', prims: def.prims({ s: 0, m: 1 }) }] : [];
    const { geo, matOrder, morphNames } = buildGeometry(prims0, variants);
    const sk = makeSkeleton();
    const root = new THREE.Group(); root.name = 'Part';
    root.add(sk.root); root.updateMatrixWorld(true);
    const mesh = new THREE.SkinnedMesh(geo, matOrder.map(makeMaterial));
    mesh.name = MESH_NAMES[def.meta.category] || 'Part_Mesh';
    if (morphNames.length) { mesh.updateMorphTargets(); mesh.morphTargetDictionary = {}; morphNames.forEach((n, i) => mesh.morphTargetDictionary[n] = i); }
    root.add(mesh);
    mesh.bind(new THREE.Skeleton(sk.list), new THREE.Matrix4());
    root.userData.npcPart = Object.assign({}, def.meta, morphNames.length ? { morphs: morphNames } : {});
    return root;
  }
  function exportGLB(obj) {
    return new Promise((res, rej) => {
      try { new THREE.GLTFExporter().parse(obj, r => res(r), { binary: true }); } catch (e) { rej(e); }
    });
  }
  // building blocks shared with other generators (FIGHTER GENERATOR builds its own parts from these)
  const lib = { V3, lerp, clamp, sstep, v, K, ellipsoid, capsule, tube, loft, torus, custom, tpl, torsoAt, cr, scaleRing, band, limb, J, SIDES, torsoW,
    shinR, frontZ, backZ, sleeveUpper, boots, bodyPrims, HC, HR, headPrims, EARS, EYES, BROWS, HAIR, HAIR_C, HAIR_R, hairShell, tuft, texEye,
    beardPrims, bandanaPrims, buildGeometry, makeSkeleton, MESH_NAMES, makeMaterial };
  window.NPCParts = { RIG, PARTS, MATS, TEXTURES, TEX_EYES, buildPartObject, exportGLB, lib };
})();
