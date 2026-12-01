/*
 * FIGHTER GENERATOR - part asset builder (runs in a browser page, see build-assets.html)
 *
 * One humanoid rig (A-pose rest, Unity-Humanoid style bone names) shared by every part.
 * Body build = bone rest offsets (in rig.json, linear in each body parameter) + a morph target
 * per parameter on every skinned part. A morph only stores the shape change that the moved bones
 * do NOT already produce, so joints, skinning and shared motions stay correct for every body.
 * Parts are generated parametrically: geometry(P) for P = 0 and for each unit parameter.
 */
(function () {
  'use strict';
  const V3 = THREE.Vector3, PI = Math.PI;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const bump = (y, c, w) => Math.exp(-(((y - c) / w) ** 2));

  /* ---------------- body parameters ---------------- */
  const PARAMS = ['height', 'shoulder', 'chest', 'arm', 'leg', 'muscle', 'mass'];
  const FITS = ['Torso_V', 'Torso_Stocky'];
  const P0 = () => { const p = {}; PARAMS.concat(FITS).forEach(k => p[k] = 0); return p; };

  /* ---------------- rig: canonical A-pose (world positions, metres, +Z front) ---------------- */
  const s45 = Math.SQRT1_2;
  const CANON = [
    ['Hips', null, [0, 0.98, 0]], ['Spine', 'Hips', [0, 1.08, 0]], ['Chest', 'Spine', [0, 1.25, 0]],
    ['Neck', 'Chest', [0, 1.46, 0]], ['Head', 'Neck', [0, 1.56, 0]],
  ];
  for (const [s, x] of [['Left', 1], ['Right', -1]]) {
    const ua = [x * 0.18, 1.42, 0], la = [ua[0] + x * 0.28 * s45, ua[1] - 0.28 * s45, 0], hd = [la[0] + x * 0.255 * s45, la[1] - 0.255 * s45, 0];
    CANON.push([s + 'Shoulder', 'Chest', [x * 0.035, 1.41, 0]], [s + 'UpperArm', s + 'Shoulder', ua], [s + 'LowerArm', s + 'UpperArm', la], [s + 'Hand', s + 'LowerArm', hd]);
  }
  for (const [s, x] of [['Left', 1], ['Right', -1]]) {
    CANON.push([s + 'UpperLeg', 'Hips', [x * 0.095, 0.93, 0]], [s + 'LowerLeg', s + 'UpperLeg', [x * 0.1, 0.51, 0.005]],
      [s + 'Foot', s + 'LowerLeg', [x * 0.1, 0.085, -0.01]], [s + 'Toes', s + 'Foot', [x * 0.1, 0.018, 0.11]]);
  }
  const armShift = P => 0.045 * P.shoulder + 0.012 * P.chest + 0.012 * P.arm + 0.02 * P.muscle + 0.025 * P.mass;
  const legShift = P => 0.008 * P.muscle + 0.02 * P.mass;
  const mapY = (y, P) => y + 0.07 * P.height * y + 0.1 * P.leg * Math.min(y, 0.98);
  function J(P) {      // joint world positions for body parameters P (linear in P)
    const out = {};
    for (const [name, , [x, y, z]] of CANON) {
      const side = x > 0 ? 1 : -1;
      let dx = 0;
      if (/Shoulder$/.test(name)) dx = 0.4 * armShift(P);
      else if (/(UpperArm|LowerArm|Hand)$/.test(name)) dx = armShift(P);
      else if (/(UpperLeg|LowerLeg|Foot|Toes)$/.test(name)) dx = legShift(P);
      out[name] = new V3(x + side * dx, mapY(y, P), z);
    }
    return out;
  }
  const J0 = J(P0());
  function rigJSON() {
    const deltas = {};
    for (const pid of PARAMS) {
      const P = P0(); P[pid] = 1; const Jp = J(P);
      for (const [name] of CANON) {
        const d = Jp[name].clone().sub(J0[name]);
        if (d.lengthSq() > 1e-12) ((deltas[name] = deltas[name] || {})[pid] = d.toArray().map(v => +v.toFixed(5)));
      }
    }
    return { version: 1, rest: 'A-pose', params: PARAMS, bones: CANON.map(([name, parent, position]) => ({ name, parent, position })), deltas };
  }

  /* ---------------- materials ---------------- */
  const MATS = {
    Skin: { color: 0xD9A07A }, Mouth: { color: 0x8A3F38 }, Hair: { color: 0x2B2220 },
    Eye_White: { color: 0xF4F1EC, emissive: 0x333333 }, Iris: { color: 0x4A3326 }, Highlight: { color: 0xFFFFFF, emissive: 0xFFFFFF }, Lash: { color: 0x1F1712 },
    Cloth_Main: { color: 0xF2F2EE, side: THREE.DoubleSide }, Cloth_Sub: { color: 0x1E1E24, side: THREE.DoubleSide },
    Leather: { color: 0x7A1F24, side: THREE.DoubleSide }, Accent: { color: 0xD8B04A },
  };
  function makeMaterial(name) {
    const d = MATS[name];
    const m = new THREE.MeshStandardMaterial({ name, color: d.color, roughness: 0.7, metalness: 0, side: d.side || THREE.FrontSide });
    if (d.emissive) m.emissive = new THREE.Color(d.emissive);
    return m;
  }

  /* ---------------- templates + mappers (topology never depends on P) ---------------- */
  const tplCache = {};
  const weld = g => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); return THREE.BufferGeometryUtils.mergeVertices(g, 1e-5); };
  const tpl = {
    sphere: (w = 20, h = 14) => tplCache['s' + w + '_' + h] || (tplCache['s' + w + '_' + h] = weld(new THREE.SphereGeometry(1, w, h))),
    cyl: (seg, rings) => tplCache['c' + seg + '_' + rings] || (tplCache['c' + seg + '_' + rings] = weld(new THREE.CylinderGeometry(1, 1, 1, seg, rings, true))),
  };
  const v = a => a.isVector3 ? a.clone() : new V3(a[0], a[1], a[2]);
  function basis(dir) {
    const d = dir.clone().normalize(), ref = Math.abs(d.z) < 0.9 ? new V3(0, 0, 1) : new V3(1, 0, 0);
    const u = new V3().crossVectors(d, ref).normalize(), w = new V3().crossVectors(u, d).normalize();
    return { d, u, w };
  }
  function ellipsoid(mat, bone, c, r, rot, seg) {
    const e = new THREE.Euler(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0, 'YXZ'), C = v(c);
    return { tpl: tpl.sphere(seg ? seg[0] : 20, seg ? seg[1] : 14), mat, bone, map: p => new V3(p.x * r[0], p.y * r[1], p.z * r[2]).applyEuler(e).add(C) };
  }
  // ellipsoid in a local frame given by a matrix (used for hands)
  function ellipsoidM(mat, bone, m4, c, r, rot, seg) {
    const e = new THREE.Euler(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0, 'YXZ'), C = v(c);
    return { tpl: tpl.sphere(seg ? seg[0] : 14, seg ? seg[1] : 10), mat, bone, map: p => new V3(p.x * r[0], p.y * r[1], p.z * r[2]).applyEuler(e).add(C).applyMatrix4(m4) };
  }
  function capsule(mat, bone, a, b, r1, r2, seg) {
    const A = v(a), B = v(b), { d, u, w } = basis(B.clone().sub(A));
    return { tpl: tpl.sphere(seg || 18, 14), mat, bone, map: p => {
      let C, r;
      if (Math.abs(p.y) < 1e-6) { C = A.clone().lerp(B, 0.5); r = (r1 + r2) / 2; } else if (p.y > 0) { C = B; r = r2; } else { C = A; r = r1; }
      return C.clone().addScaledVector(d, p.y * r).addScaledVector(u, p.x * r).addScaledVector(w, p.z * r);
    } };
  }
  function tube(mat, bone, a, b, r1, r2, seg, rings) {
    const A = v(a), B = v(b), D = B.clone().sub(A), { u, w } = basis(D);
    return { tpl: tpl.cyl(seg || 18, rings || 2), mat, bone, map: p => {
      const t = 0.5 - p.y, r = lerp(r1, r2, t);
      return A.clone().addScaledVector(D, t).addScaledVector(u, p.x * r).addScaledVector(w, p.z * r);
    } };
  }
  function loft(mat, bone, rings, seg) {   // rings top -> bottom: [y, rx, rz, z, x]
    const n = rings.length;
    return { tpl: tpl.cyl(seg || 36, n - 1), mat, bone, map: p => {
      const R = rings[clamp(Math.round((0.5 - p.y) * (n - 1)), 0, n - 1)], th = Math.atan2(p.x, p.z);
      return new V3(R[1] * Math.sin(th) + (R[4] || 0), R[0], R[2] * Math.cos(th) + (R[3] || 0));
    } };
  }
  function custom(mat, bone, template, fn) { return { tpl: template, mat, bone, map: fn }; }

  /* ---------------- skin weights ---------------- */
  // weights along a joint chain, blended over `blend` metres around interior joints (measured in the canonical pose)
  function chainW(names, bones, blend) {
    const pts = names.map(n => J0[n]);
    return p => {
      let best = 0, bd = 1e9, bt = 0;
      for (let k = 0; k < bones.length; k++) {
        const a = pts[k], ab = pts[k + 1].clone().sub(a), L2 = ab.lengthSq();
        const t = p.clone().sub(a).dot(ab) / L2, q = a.clone().addScaledVector(ab, clamp(t, 0, 1)), d = q.distanceTo(p);
        if (d < bd - 1e-9) { bd = d; best = k; bt = t; }
      }
      const len = pts[best + 1].distanceTo(pts[best]);
      const toEnd = (1 - bt) * len, fromStart = bt * len;
      if (best < bones.length - 1 && toEnd < blend) { const w = 0.5 * (1 - toEnd / blend); return [[bones[best], 1 - w], [bones[best + 1], w]]; }
      if (best > 0 && fromStart < blend) { const w = 0.5 * (1 - fromStart / blend); return [[bones[best], 1 - w], [bones[best - 1], w]]; }
      return [[bones[best], 1]];
    };
  }
  const torsoW = p => {
    const y = p.y, side = p.x >= 0 ? 'Left' : 'Right', ax = Math.abs(p.x);
    let w;
    if (y < 1.02) w = [['Hips', 1]];
    else if (y < 1.1) { const t = (y - 1.02) / 0.08; w = [['Hips', 1 - t], ['Spine', t]]; }
    else if (y < 1.18) w = [['Spine', 1]];
    else if (y < 1.26) { const t = (y - 1.18) / 0.08; w = [['Spine', 1 - t], ['Chest', t]]; }
    else if (y < 1.44) w = [['Chest', 1]];
    else { const t = clamp((y - 1.44) / 0.05, 0, 1); w = [['Chest', 1 - t], ['Neck', t]]; }
    // shoulder caps follow the upper arm, the crotch follows the thighs
    const sh = sstep(0.12, 0.19, ax) * sstep(1.3, 1.4, y), lg = sstep(0.94, 0.86, y) * sstep(0.02, 0.1, ax) * 0.6;
    const extra = sh > 0 ? [side + 'UpperArm', sh * 0.7] : lg > 0 ? [side + 'UpperLeg', lg] : null;
    if (extra) { w = w.map(([b, x]) => [b, x * (1 - extra[1])]); w.push(extra); }
    return w;
  };
  const neckW = p => { const t = sstep(1.53, 1.59, p.y), c = sstep(1.47, 1.43, p.y); return c > 0 ? [['Neck', 1 - c], ['Chest', c]] : [['Neck', 1 - t], ['Head', t]]; };
  const armW = s => chainW([s + 'UpperArm', s + 'LowerArm', s + 'Hand'], [s + 'UpperArm', s + 'LowerArm'], 0.05);
  const legW = s => chainW([s + 'UpperLeg', s + 'LowerLeg', s + 'Foot', s + 'Toes'], [s + 'UpperLeg', s + 'LowerLeg', s + 'Foot'], 0.05);
  const footW = s => p => p.z > 0.07 ? [[s + 'Toes', 1]] : p.z > 0.03 ? [[s + 'Foot', 0.5], [s + 'Toes', 0.5]] : [[s + 'Foot', 1]];
  const SIDES = [['Left', 1], ['Right', -1]];

  /* ---------------- torso shapes (3 types, blended by fit weights) ---------------- */
  const TY = [0.855, 0.88, 0.93, 1.0, 1.06, 1.12, 1.2, 1.28, 1.35, 1.4, 1.435, 1.46];
  const TZ = [0, 0, 0, 0, 0.004, 0.006, 0.008, 0.008, 0.004, 0, -0.004, -0.006];
  const TT = {
    std: { rx: [0.05, 0.125, 0.16, 0.158, 0.142, 0.138, 0.152, 0.168, 0.174, 0.168, 0.12, 0.065], rz: [0.045, 0.095, 0.108, 0.104, 0.098, 0.1, 0.108, 0.113, 0.108, 0.098, 0.075, 0.055] },
    V: { rx: [0.05, 0.12, 0.152, 0.15, 0.13, 0.128, 0.155, 0.182, 0.195, 0.19, 0.13, 0.065], rz: [0.045, 0.092, 0.104, 0.1, 0.092, 0.095, 0.11, 0.12, 0.115, 0.102, 0.078, 0.055] },
    stocky: { rx: [0.055, 0.13, 0.17, 0.172, 0.17, 0.168, 0.172, 0.178, 0.178, 0.17, 0.122, 0.066], rz: [0.05, 0.1, 0.118, 0.12, 0.122, 0.122, 0.122, 0.12, 0.112, 0.1, 0.076, 0.056] },
  };
  function torsoAt(y, P) {     // y canonical -> [mappedY, rx, rz, z]
    let i = 0; while (i < TY.length - 2 && TY[i + 1] < y) i++;
    const t = clamp((y - TY[i]) / (TY[i + 1] - TY[i]), 0, 1);
    const pick = (k, arr) => lerp(arr[i], arr[i + 1], t);
    const rxOf = T => pick(0, T.rx), rzOf = T => pick(0, T.rz);
    let rx = rxOf(TT.std) + P.Torso_V * (rxOf(TT.V) - rxOf(TT.std)) + P.Torso_Stocky * (rxOf(TT.stocky) - rxOf(TT.std));
    let rz = rzOf(TT.std) + P.Torso_V * (rzOf(TT.V) - rzOf(TT.std)) + P.Torso_Stocky * (rzOf(TT.stocky) - rzOf(TT.std));
    const c = bump(y, 1.28, 0.1), w = bump(y, 1.08, 0.09), hp = bump(y, 0.96, 0.08), sh = sstep(1.28, 1.4, y) * (1 - sstep(1.42, 1.465, y));
    const fx = 1 + 0.06 * P.chest * c + 0.08 * P.muscle * c + 0.25 * P.mass * (w + 0.5 * c + 0.6 * hp);
    const fz = 1 + 0.25 * P.chest * c + 0.12 * P.muscle * c + 0.35 * P.mass * (w + 0.4 * c);
    rx = rx * fx + armShift(P) * sh * 0.85 + legShift(P) * sstep(1.02, 0.9, y);
    rz = rz * fz;
    return [mapY(y, P), rx, rz, lerp(TZ[i], TZ[i + 1], t) + 0.03 * P.mass * w + 0.01 * P.chest * c];
  }
  const inflate = (r, d) => [r[0], r[1] + d, r[2] + d, r[3]];
  const torsoRings = (P, ys, d) => ys.map(y => inflate(torsoAt(y, P), d || 0));
  const limb = P => {
    const a = 1 + 0.25 * P.arm + 0.3 * P.muscle + 0.2 * P.mass, l = 1 + 0.32 * P.mass + 0.2 * P.muscle;
    return { a, l, neck: 0.056 * (1 + 0.3 * P.muscle + 0.25 * P.mass) };
  };

  /* ---------------- BODY PARTS ---------------- */
  const TORSO_YS = [1.46, 1.435, 1.4, 1.35, 1.28, 1.2, 1.12, 1.06, 1.0, 0.93, 0.88, 0.855];
  function torsoPrims(P) {
    const Jp = J(P), L = limb(P), out = [loft('Skin', torsoW, torsoRings(P, TORSO_YS), 40)];
    out.push(capsule('Skin', neckW, Jp.Neck.clone().setY(Jp.Neck.y - 0.03), Jp.Head.clone().setY(Jp.Head.y + 0.07), L.neck, L.neck * 0.92));
    return out;
  }
  function armPrims(kind) {
    return P => {
      const Jp = J(P), L = limb(P), out = [];
      const k = { std: [0.05, 0.044, 0.042, 0.032], muscle: [0.058, 0.05, 0.05, 0.036], lean: [0.043, 0.038, 0.036, 0.028] }[kind];
      for (const [s, x] of SIDES) {
        const ua = Jp[s + 'UpperArm'], la = Jp[s + 'LowerArm'], hd = Jp[s + 'Hand'], W = armW(s);
        out.push(ellipsoid('Skin', torsoW, ua.toArray(), [0.066 * L.a, 0.06 * L.a, 0.062 * L.a]));   // deltoid
        out.push(capsule('Skin', W, ua, la, k[0] * L.a, k[1] * L.a));
        out.push(capsule('Skin', W, la, hd.clone().lerp(la, 0.04), k[2] * L.a, k[3] * L.a));
        if (kind === 'muscle') {
          const mid = ua.clone().lerp(la, 0.45), fm = la.clone().lerp(hd, 0.25);
          out.push(ellipsoid('Skin', W, [mid.x, mid.y, mid.z + 0.022 * L.a], [0.045 * L.a, 0.075, 0.04 * L.a], [0, 0, x * PI / 4]));
          out.push(ellipsoid('Skin', W, [fm.x, fm.y, fm.z + 0.01], [0.047 * L.a, 0.07, 0.04 * L.a], [0, 0, x * PI / 4]));
        }
      }
      return out;
    };
  }
  function legPrims(kind) {
    return P => {
      const Jp = J(P), L = limb(P), out = [];
      const k = { std: [0.085, 0.06, 0.058, 0.04], thick: [0.1, 0.07, 0.068, 0.044], lean: [0.075, 0.052, 0.05, 0.036] }[kind];
      for (const [s] of SIDES) {
        const ul = Jp[s + 'UpperLeg'], ll = Jp[s + 'LowerLeg'], ft = Jp[s + 'Foot'], W = legW(s);
        out.push(capsule('Skin', W, ul.clone().setY(ul.y + 0.02), ll, k[0] * L.l, k[1] * L.l, 20));
        out.push(capsule('Skin', W, ll, ft, k[2] * L.l, k[3] * L.l));
        const calf = ll.clone().lerp(ft, 0.28);
        out.push(ellipsoid('Skin', W, [calf.x, calf.y, calf.z - 0.018], [k[2] * L.l * 0.95, 0.11, k[2] * L.l * 0.9]));
        if (kind === 'thick') { const q = ul.clone().lerp(ll, 0.45); out.push(ellipsoid('Skin', W, [q.x, q.y, q.z + 0.03], [0.07 * L.l, 0.15, 0.06 * L.l])); }
        out.push(ellipsoid('Skin', footW(s), [ft.x, 0.045, 0.045], [0.048 * (1 + 0.1 * P.mass), 0.042, 0.115]));
      }
      return out;
    };
  }
  function handFrame(Jp, s, x) {
    const la = Jp[s + 'LowerArm'], hd = Jp[s + 'Hand'], dir = hd.clone().sub(la).normalize();
    const th = Math.atan2(dir.x, -dir.y);
    return new THREE.Matrix4().makeRotationZ(th).setPosition(hd);
  }
  // hand local frame: fingers toward -Y, palm faces -X (toward the body), thumb toward +Z
  function handPrims(kind) {
    return P => {
      const Jp = J(P), out = [], sc = 1 + 0.08 * P.mass + 0.06 * P.muscle;
      for (const [s, x] of SIDES) {
        const M = handFrame(Jp, s, x), b = s + 'Hand';
        // mirror by flipping the local x of centres and the y/z rotations (keeps triangle winding intact)
        const E = (c, r, rot) => out.push(ellipsoidM('Skin', b, M, [c[0] * x * sc, c[1] * sc, c[2] * sc], r.map(q => q * sc), rot ? [rot[0], rot[1] * x, rot[2] * x] : null));
        E([0, -0.055, 0], [0.026, 0.055, 0.044]);
        if (kind === 'fist') {
          [-0.03, -0.01, 0.01, 0.03].forEach((z, i) => E([-0.012, -0.1 + Math.abs(i - 1.5) * 0.003, z], [0.028, 0.02, 0.012]));
          E([-0.03, -0.075, 0.02], [0.012, 0.03, 0.012], [0, 0, 0.9]);
        } else {
          [-0.03, -0.01, 0.01, 0.03].forEach((z, i) => E([-0.004, -0.14 + Math.abs(i - 1.5) * 0.008, z * 1.15], [0.011, 0.045, 0.0105], [z * 1.5, 0, 0]));
          E([-0.012, -0.07, 0.052], [0.012, 0.035, 0.012], [-0.6, 0, 0.2]);
        }
      }
      return out;
    };
  }

  /* ---------------- HEAD / FACE (rigid on the Head bone) ---------------- */
  const HR = [0.096, 0.118, 0.106], HOFF = [0, 0.104, 0.012];
  const HC = P => J(P).Head.clone().add(v(HOFF));
  const HEAD = {
    square: u => { const t = clamp((-u.y - 0.2) / 0.8, 0, 1); return new V3(u.x * HR[0] * (1 + 0.1 * t), Math.max(u.y * HR[1] * (1 + 0.05 * t), -HR[1] * 0.97), u.z * HR[2] * (1 + 0.05 * t)); },
    oval: u => { const t = clamp((-u.y - 0.2) / 0.8, 0, 1); return new V3(u.x * HR[0] * (1 - 0.12 * t), u.y * HR[1] * (1 + 0.14 * t * t), u.z * HR[2] * (1 - 0.02 * t) + 0.01 * t * Math.max(0, u.z)); },
    round: u => { const t = clamp((-u.y - 0.2) / 0.8, 0, 1); return new V3(u.x * HR[0] * (1 + 0.07 * Math.sin(PI * t)), u.y * HR[1] * 0.97, u.z * HR[2]); },
  };
  const eulerN = (n, rz) => [-Math.atan2(n.y, Math.hypot(n.x, n.z)), Math.atan2(n.x, n.z), rz || 0];
  function surf(D, C, dir) { const u = v(dir).normalize(), p = D(u); const n = new V3(p.x / HR[0] ** 2, p.y / HR[1] ** 2, p.z / HR[2] ** 2).normalize(); return { p: p.add(C), n }; }
  function onSurf(mat, D, C, dir, r, inset, rz) { const f = surf(D, C, dir), c = f.p.addScaledVector(f.n, -inset); return ellipsoid(mat, 'Head', c.toArray(), r, eulerN(f.n, rz), [14, 10]); }
  function headPrims(kind) {
    return P => {
      const D = HEAD[kind], C = HC(P), out = [custom('Skin', 'Head', tpl.sphere(44, 32), p => D(p).add(C))];
      out.push(onSurf('Skin', D, C, [0, -0.15, 0.99], [0.016, 0.026, 0.02], 0.004));                   // nose
      out.push(onSurf('Skin', D, C, [0, -0.08, 0.99], [0.012, 0.03, 0.012], 0.004));                    // bridge
      out.push(onSurf('Mouth', D, C, [0, -0.47, 0.88], [0.022, 0.0045, 0.006], 0.003));
      if (kind === 'square') out.push(onSurf('Skin', D, C, [0, -0.86, 0.5], [0.03, 0.018, 0.02], 0.008)); // chin
      for (const [, x] of SIDES) {
        out.push(onSurf('Skin', D, C, [x * 0.55, 0.1, 0.83], [0.032, 0.012, 0.02], 0.01));                // brow ridge
        const e = surf(D, C, [x, -0.05, -0.05]);
        out.push(ellipsoid('Skin', 'Head', e.p.clone().addScaledVector(e.n, 0.002).toArray(), [0.01, 0.028, 0.02], [0, x * 0.3, 0], [12, 10]));
      }
      return out;
    };
  }
  // eyes & brows sit on the shared upper face (identical on all heads above the cheek line)
  function faceEl(mat, P, x, y, dx, dy, off, r, rz) {
    const z = HR[2] * Math.sqrt(Math.max(0, 1 - (x / HR[0]) ** 2 - (y / HR[1]) ** 2));
    const n = new V3(x / HR[0] ** 2, y / HR[1] ** 2, z / HR[2] ** 2).normalize(), rot = eulerN(n, rz);
    const c = new V3(x, y, z).add(new V3(dx, dy, off).applyEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'YXZ'))).add(HC(P));
    return ellipsoid(mat, 'Head', c.toArray(), r, rot, [16, 10]);
  }
  const EX = 0.036, EY = 0.012;
  const EYES = {
    sharp: (P, x) => [faceEl('Eye_White', P, x * EX, EY, 0, 0, -0.002, [0.0165, 0.0075, 0.006], x * 0.12), faceEl('Iris', P, x * EX, EY, -x * 0.001, 0, 0.0005, [0.0075, 0.0075, 0.006]),
      faceEl('Lash', P, x * EX, EY, 0, 0.0072, 0.0012, [0.018, 0.0025, 0.005], x * 0.14)],
    round: (P, x) => [faceEl('Eye_White', P, x * EX, EY, 0, 0, -0.002, [0.0145, 0.011, 0.006]), faceEl('Iris', P, x * EX, EY, 0, -0.0008, 0.0006, [0.0088, 0.0094, 0.006]),
      faceEl('Highlight', P, x * EX, EY, 0.003, 0.004, 0.0048, [0.0025, 0.0028, 0.002]), faceEl('Lash', P, x * EX, EY, 0, 0.0102, 0.0008, [0.0155, 0.0024, 0.005])],
    fierce: (P, x) => [faceEl('Eye_White', P, x * EX, EY, 0, 0, -0.002, [0.016, 0.0088, 0.006], -x * 0.06), faceEl('Iris', P, x * EX, EY, 0, -0.001, 0.0005, [0.0078, 0.0082, 0.006]),
      faceEl('Skin', P, x * EX, EY, 0, 0.0075, 0.0004, [0.019, 0.0062, 0.0065], x * 0.22)],
  };
  const BROWS = {
    angry: (P, x) => [faceEl('Hair', P, x * 0.037, 0.04, 0, 0, 0.003, [0.022, 0.0055, 0.006], x * 0.28)],
    straight: (P, x) => [faceEl('Hair', P, x * 0.037, 0.042, 0, 0, 0.003, [0.023, 0.0058, 0.006], x * 0.04)],
    thin: (P, x) => [faceEl('Hair', P, x * 0.037, 0.045, 0, 0, 0.003, [0.022, 0.0032, 0.005], -x * 0.12)],
  };

  /* ---------------- HAIR (shell around the shared cranium) ---------------- */
  function hairShell(P, coverage, volume, R) {
    const C = HC(P).add(new V3(0, 0.006, -0.004)), HRR = R || [HR[0] * 1.1, HR[1] * 1.07, HR[2] * 1.07];
    return custom('Hair', 'Head', tpl.sphere(52, 38), u => {
      const c = coverage(u), s = lerp(0.84, 1, c) * volume(u);
      return new V3(u.x * HRR[0] * s, u.y * HRR[1] * s, u.z * HRR[2] * s).add(C);
    });
  }
  function tuft(P, dir, len, rad) {
    const d = v(dir).normalize(), C = HC(P).addScaledVector(d, 0.11);
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d), 'YXZ');
    return ellipsoid('Hair', 'Head', C.toArray(), [rad, len, rad * 0.8], [e.x, e.y, e.z], [12, 8]);
  }
  const line = (u, back, front) => lerp(back, front, sstep(-0.15, 0.55, u.z));
  const cov = (u, l) => sstep(l - 0.05, l + 0.05, u.y);
  const HAIR = {
    spiky: P => [hairShell(P, u => cov(u, line(u, -0.25, 0.42 + 0.06 * Math.cos(u.x * 20))), u => 1 + 0.05 * Math.max(0, u.y)),
      ...[[0, 1, 0.3], [0.45, 0.85, 0.15], [-0.45, 0.85, 0.15], [0.25, 0.75, -0.55], [-0.25, 0.75, -0.55], [0, 0.6, -0.8], [0.15, 0.9, 0.45], [-0.15, 0.9, 0.45]]
        .map(d => tuft(P, d, 0.05, 0.025))],
    buzz: P => [hairShell(P, u => cov(u, line(u, -0.35, 0.5)), () => 1, [HR[0] * 1.04, HR[1] * 1.03, HR[2] * 1.03])],
    topknot: P => { const C = HC(P); return [hairShell(P, u => cov(u, line(u, -0.45, 0.44)), () => 1.0, [HR[0] * 1.06, HR[1] * 1.05, HR[2] * 1.05]),
      ellipsoid('Hair', 'Head', [C.x, C.y + 0.125, C.z - 0.04], [0.032, 0.03, 0.034]), ellipsoid('Leather', 'Head', [C.x, C.y + 0.1, C.z - 0.04], [0.026, 0.012, 0.028]),
      capsule('Hair', 'Head', [C.x, C.y + 0.14, C.z - 0.06], [C.x, C.y + 0.08, C.z - 0.16], 0.022, 0.012)]; },
    mohawk: P => [hairShell(P, u => cov(u, line(u, -0.3, 0.45)) * (1 - sstep(0.18, 0.3, Math.abs(u.x))),
      u => 1 + 0.42 * Math.max(0, u.y) * (1 - sstep(0.1, 0.25, Math.abs(u.x))) + 0.15 * Math.max(0, -u.z) * (1 - sstep(0.1, 0.25, Math.abs(u.x))), [HR[0] * 1.03, HR[1] * 1.06, HR[2] * 1.06])],
  };

  /* ---------------- COSTUMES (skinned on the same rig, carry the same body + torso-fit morphs) ---------------- */
  function sleeve(P, s, d, mat, toT, flare) {   // upper arm + part of the forearm
    const Jp = J(P), L = limb(P), ua = Jp[s + 'UpperArm'], la = Jp[s + 'LowerArm'], hd = Jp[s + 'Hand'], W = armW(s);
    const out = [ellipsoid(mat, torsoW, ua.toArray(), [0.066 * L.a + d, 0.06 * L.a + d, 0.062 * L.a + d]), capsule(mat, W, ua, la, 0.058 * L.a + d, 0.05 * L.a + d)];
    if (toT > 0) out.push(tube(mat, W, la, la.clone().lerp(hd, toT), 0.05 * L.a + d, 0.04 * L.a + d + (flare || 0)));
    return out;
  }
  function pants(P, s, d, mat, toY, bottomFlare) {
    const Jp = J(P), L = limb(P), ul = Jp[s + 'UpperLeg'], ll = Jp[s + 'LowerLeg'], ft = Jp[s + 'Foot'], W = legW(s);
    const out = [capsule(mat, W, ul.clone().setY(ul.y + 0.02), ll, 0.1 * L.l + d, 0.07 * L.l + d, 20)];
    if (toY != null) { const t = (ll.y - mapY(toY, P)) / (ll.y - ft.y); out.push(tube(mat, W, ll, ll.clone().lerp(ft, t), 0.07 * L.l + d, 0.05 * L.l + d + (bottomFlare || 0), 20, 3)); }
    return out;
  }
  function shoes(P, s, mat, top, sole) {
    const Jp = J(P), ll = Jp[s + 'LowerLeg'], ft = Jp[s + 'Foot'], W = legW(s), out = [];
    if (top) { const t = (ll.y - mapY(top, P)) / (ll.y - ft.y); out.push(tube(mat, W, ll.clone().lerp(ft, t), ft.clone().setY(ft.y - 0.02), 0.058, 0.056, 18, 3)); }
    out.push(ellipsoid(mat, footW(s), [ft.x, 0.05, 0.045], [0.06 * (1 + 0.1 * P.mass), 0.055, 0.13]));
    if (sole) out.push(ellipsoid(sole, footW(s), [ft.x, 0.014, 0.045], [0.064 * (1 + 0.1 * P.mass), 0.016, 0.135]));
    return out;
  }
  function belt(P, y0, y1, d, mat) {
    const r = y => inflate(torsoAt(y, P), d);
    return loft(mat, torsoW, [inflate(torsoAt(y1 + 0.006, P), d - 0.01), r(y1), r((y0 + y1) / 2), r(y0), inflate(torsoAt(y0 - 0.006, P), d - 0.01)]);
  }
  const flareRing = (P, y, fx, fz, d) => { const r = inflate(torsoAt(0.93, P), d); return [mapY(y, P), r[1] * fx, r[2] * fz, r[3]]; };
  const COSTUME = {
    gi: P => {
      const out = [loft('Cloth_Main', torsoW, [...torsoRings(P, [1.47, 1.44, 1.4, 1.34, 1.26, 1.18, 1.1, 1.02, 0.95], 0.028), flareRing(P, 0.88, 1.12, 1.18, 0.03), flareRing(P, 0.8, 1.18, 1.25, 0.03)], 40)];
      const r = torsoAt(1.3, P);
      for (const [s, x] of SIDES) {
        out.push(...sleeve(P, s, 0.022, 'Cloth_Main', 0.55, 0.02), ...pants(P, s, 0.03, 'Cloth_Main', 0.12, 0.012));
        out.push(ellipsoid('Cloth_Main', 'Chest', [x * 0.045, r[0] + 0.02, r[3] + r[2] + 0.034], [0.022, 0.13, 0.008], [0, 0, x * 0.42]));  // lapels
      }
      out.push(belt(P, 0.98, 1.03, 0.045, 'Cloth_Sub'));
      const f = torsoAt(1.0, P);
      out.push(ellipsoid('Cloth_Sub', 'Hips', [0.03, f[0] - 0.01, f[3] + f[2] + 0.05], [0.025, 0.02, 0.012]),
        capsule('Cloth_Sub', 'Hips', [0.03, f[0] - 0.02, f[3] + f[2] + 0.05], [0.055, f[0] - 0.16, f[3] + f[2] + 0.06], 0.016, 0.016),
        capsule('Cloth_Sub', 'Hips', [0.03, f[0] - 0.02, f[3] + f[2] + 0.05], [0.0, f[0] - 0.15, f[3] + f[2] + 0.065], 0.016, 0.016));
      return out;
    },
    trunks: P => {
      const out = [loft('Cloth_Main', torsoW, [...torsoRings(P, [1.06, 1.02, 0.96, 0.9, 0.87], 0.022), inflate(torsoAt(0.855, P), 0.02)], 40)];
      out.push(belt(P, 1.0, 1.06, 0.03, 'Cloth_Sub'));
      for (const [s] of SIDES) {
        const Jp = J(P), L = limb(P), ul = Jp[s + 'UpperLeg'], ll = Jp[s + 'LowerLeg'];
        out.push(tube('Cloth_Main', legW(s), ul.clone().setY(ul.y + 0.03), ul.clone().lerp(ll, 0.38), 0.11 * L.l + 0.02, 0.095 * L.l + 0.03, 22, 3));
        out.push(...shoes(P, s, 'Leather', 0.3, 'Accent'));
      }
      return out;
    },
    kungfu: P => {
      const out = [loft('Cloth_Main', torsoW, [...torsoRings(P, [1.45, 1.42, 1.38, 1.32, 1.26, 1.18, 1.1, 1.03, 0.96], 0.024), flareRing(P, 0.9, 1.1, 1.14, 0.03), flareRing(P, 0.86, 1.13, 1.17, 0.03)], 40)];
      const Jp = J(P), L = limb(P), n = Jp.Neck;
      out.push(tube('Cloth_Sub', chainW(['Neck', 'Head'], ['Neck'], 0.01), [n.x, n.y - 0.035, n.z], [n.x, n.y + 0.025, n.z], L.neck + 0.014, L.neck + 0.01, 22));
      for (let i = 0; i < 5; i++) { const r = torsoAt(1.38 - i * 0.085, P); out.push(ellipsoid('Accent', torsoW, [0, r[0], r[3] + r[2] + 0.026], [0.018, 0.007, 0.007])); }
      for (const [s] of SIDES) {
        out.push(...sleeve(P, s, 0.022, 'Cloth_Main', 0.88, 0.025));
        const la = Jp[s + 'LowerArm'], hd = Jp[s + 'Hand'];
        out.push(tube('Cloth_Sub', armW(s), la.clone().lerp(hd, 0.8), la.clone().lerp(hd, 0.95), 0.04 * L.a + 0.045, 0.04 * L.a + 0.045));
        out.push(...pants(P, s, 0.04, 'Cloth_Main', 0.13, -0.012));
        const ft = Jp[s + 'Foot'], ll = Jp[s + 'LowerLeg'], t = (ll.y - mapY(0.15, P)) / (ll.y - ft.y);
        out.push(tube('Cloth_Sub', legW(s), ll.clone().lerp(ft, t), ll.clone().lerp(ft, t + 0.06), 0.06, 0.062));
        out.push(...shoes(P, s, 'Cloth_Sub', null, null));
      }
      out.push(belt(P, 0.97, 1.04, 0.045, 'Cloth_Sub'));
      return out;
    },
    street: P => {
      const out = [loft('Cloth_Main', torsoW, [...torsoRings(P, [1.38, 1.36, 1.3, 1.22, 1.14, 1.06, 1.0, 0.97], 0.014)], 40)];
      const Jp = J(P), L = limb(P);
      for (const [s, x] of SIDES) {
        const r = torsoAt(1.3, P), b = torsoAt(1.3, P);
        out.push(capsule('Cloth_Main', 'Chest', [x * 0.08, r[0] + 0.06, r[3] + r[2] * 0.82], [x * 0.1, mapY(1.45, P), 0], 0.016, 0.016));
        out.push(capsule('Cloth_Main', 'Chest', [x * 0.1, mapY(1.45, P), 0], [x * 0.085, b[0] + 0.06, b[3] - b[2] * 0.85], 0.016, 0.016));
        out.push(...pants(P, s, 0.035, 'Cloth_Sub', 0.13, 0.004));
        const ul = Jp[s + 'UpperLeg'], ll = Jp[s + 'LowerLeg'], pk = ul.clone().lerp(ll, 0.55);
        out.push(ellipsoid('Cloth_Sub', legW(s), [pk.x + x * (0.1 * L.l + 0.03), pk.y, pk.z], [0.018, 0.06, 0.05]));
        const la = Jp[s + 'LowerArm'], hd = Jp[s + 'Hand'];
        out.push(tube('Accent', armW(s), la.clone().lerp(hd, 0.62), la.clone().lerp(hd, 0.97), 0.033 * L.a + 0.01, 0.03 * L.a + 0.008));
        out.push(...shoes(P, s, 'Leather', 0.13, 'Cloth_Main'));
      }
      out.push(loft('Cloth_Sub', torsoW, [...torsoRings(P, [1.03, 1.0, 0.95, 0.9, 0.87], 0.03), inflate(torsoAt(0.855, P), 0.028)], 40));
      return out;
    },
  };

  /* ---------------- catalogue ---------------- */
  const ALLP = PARAMS, CLOTHP = PARAMS.concat(FITS);
  const both = f => P => [...f(P, 1), ...f(P, -1)];
  const PARTS = [
    { file: 'heads/head_01.glb', meta: { category: 'head', id: 'head_01', name: '角ばった顔' }, prims: headPrims('square'), morphs: ALLP },
    { file: 'heads/head_02.glb', meta: { category: 'head', id: 'head_02', name: '面長' }, prims: headPrims('oval'), morphs: ALLP },
    { file: 'heads/head_03.glb', meta: { category: 'head', id: 'head_03', name: '丸顔' }, prims: headPrims('round'), morphs: ALLP },
    { file: 'eyes/eyes_01.glb', meta: { category: 'eyes', id: 'eyes_01', name: 'するどい目' }, prims: both(EYES.sharp), morphs: ALLP },
    { file: 'eyes/eyes_02.glb', meta: { category: 'eyes', id: 'eyes_02', name: 'まるい目' }, prims: both(EYES.round), morphs: ALLP },
    { file: 'eyes/eyes_03.glb', meta: { category: 'eyes', id: 'eyes_03', name: 'にらみ目' }, prims: both(EYES.fierce), morphs: ALLP },
    { file: 'brows/brows_01.glb', meta: { category: 'brows', id: 'brows_01', name: 'つり眉' }, prims: both(BROWS.angry), morphs: ALLP },
    { file: 'brows/brows_02.glb', meta: { category: 'brows', id: 'brows_02', name: 'まっすぐ眉' }, prims: both(BROWS.straight), morphs: ALLP },
    { file: 'brows/brows_03.glb', meta: { category: 'brows', id: 'brows_03', name: '細眉' }, prims: both(BROWS.thin), morphs: ALLP },
    { file: 'hair/hair_01.glb', meta: { category: 'hair', id: 'hair_01', name: 'ツンツン' }, prims: HAIR.spiky, morphs: ALLP },
    { file: 'hair/hair_02.glb', meta: { category: 'hair', id: 'hair_02', name: '坊主' }, prims: HAIR.buzz, morphs: ALLP },
    { file: 'hair/hair_03.glb', meta: { category: 'hair', id: 'hair_03', name: '結い髪' }, prims: HAIR.topknot, morphs: ALLP },
    { file: 'hair/hair_04.glb', meta: { category: 'hair', id: 'hair_04', name: 'モヒカン' }, prims: HAIR.mohawk, morphs: ALLP },
    { file: 'torso/torso_01.glb', meta: { category: 'torso', id: 'torso_01', name: '標準胴', fit: {} }, prims: torsoPrims, morphs: ALLP },
    { file: 'torso/torso_02.glb', meta: { category: 'torso', id: 'torso_02', name: '逆三角', fit: { Torso_V: 1 } }, prims: torsoPrims, morphs: ALLP, base: { Torso_V: 1 } },
    { file: 'torso/torso_03.glb', meta: { category: 'torso', id: 'torso_03', name: 'ずんどう', fit: { Torso_Stocky: 1 } }, prims: torsoPrims, morphs: ALLP, base: { Torso_Stocky: 1 } },
    { file: 'arms/arm_01.glb', meta: { category: 'arm', id: 'arm_01', name: '標準の腕' }, prims: armPrims('std'), morphs: ALLP },
    { file: 'arms/arm_02.glb', meta: { category: 'arm', id: 'arm_02', name: '剛腕' }, prims: armPrims('muscle'), morphs: ALLP },
    { file: 'arms/arm_03.glb', meta: { category: 'arm', id: 'arm_03', name: '細腕' }, prims: armPrims('lean'), morphs: ALLP },
    { file: 'legs/leg_01.glb', meta: { category: 'leg', id: 'leg_01', name: '標準の脚' }, prims: legPrims('std'), morphs: ALLP },
    { file: 'legs/leg_02.glb', meta: { category: 'leg', id: 'leg_02', name: '太もも' }, prims: legPrims('thick'), morphs: ALLP },
    { file: 'legs/leg_03.glb', meta: { category: 'leg', id: 'leg_03', name: 'すらり脚' }, prims: legPrims('lean'), morphs: ALLP },
    { file: 'hands/hand_01.glb', meta: { category: 'hand', id: 'hand_01', name: '拳' }, prims: handPrims('fist'), morphs: ALLP },
    { file: 'hands/hand_02.glb', meta: { category: 'hand', id: 'hand_02', name: '開手' }, prims: handPrims('open'), morphs: ALLP },
    { file: 'outfits/outfit_01.glb', meta: { category: 'outfit', id: 'outfit_01', name: '道着', styles: ['karate', 'judo'] }, prims: COSTUME.gi, morphs: CLOTHP },
    { file: 'outfits/outfit_02.glb', meta: { category: 'outfit', id: 'outfit_02', name: 'トランクス', styles: ['boxing', 'kickboxing', 'wrestling'] }, prims: COSTUME.trunks, morphs: CLOTHP },
    { file: 'outfits/outfit_03.glb', meta: { category: 'outfit', id: 'outfit_03', name: 'カンフー服', styles: ['kungfu'] }, prims: COSTUME.kungfu, morphs: CLOTHP },
    { file: 'outfits/outfit_04.glb', meta: { category: 'outfit', id: 'outfit_04', name: 'ストリート', styles: ['original', 'kickboxing', 'wrestling'] }, prims: COSTUME.street, morphs: CLOTHP },
  ];

  /* ---------------- geometry assembly: base + one morph per parameter (minus what the bones already do) ---------------- */
  const BONE_INDEX = {}; CANON.forEach(([n], i) => BONE_INDEX[n] = i);
  function positions(prim) {
    const src = prim.tpl.attributes.position, out = new Float32Array(src.count * 3), p = new V3();
    for (let i = 0; i < src.count; i++) { p.fromBufferAttribute(src, i); const q = prim.map(p.clone()); out[i * 3] = q.x; out[i * 3 + 1] = q.y; out[i * 3 + 2] = q.z; }
    return out;
  }
  function buildGeometry(def) {
    const base = Object.assign(P0(), def.base || {});
    const prims0 = def.prims(base);
    const variants = def.morphs.filter(id => !(def.base && def.base[id])).map(id => {
      const P = Object.assign({}, base); P[id] = (P[id] || 0) + 1;
      const Jd = PARAMS.includes(id) ? J(Object.assign(P0(), { [id]: 1 })) : J0;
      const bd = {}; for (const [n] of CANON) bd[n] = Jd[n].clone().sub(J0[n]);
      return { id, prims: def.prims(P), bd };
    });
    const matOrder = []; prims0.forEach(p => { if (!matOrder.includes(p.mat)) matOrder.push(p.mat); });
    const Pa = [], Na = [], SI = [], SW = [], IDX = [], groups = [], M = variants.map(() => []);
    let vbase = 0;
    for (const m of matOrder) {
      const g0 = IDX.length;
      prims0.forEach((pr, i) => {
        if (pr.mat !== m) return;
        const pos0 = positions(pr), g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos0, 3)); g.setIndex(pr.tpl.index.clone()); g.computeVertexNormals();
        const nrm = g.attributes.normal.array, n = pos0.length / 3, idx = pr.tpl.index.array;
        const vp = variants.map(va => positions(va.prims[i]));
        for (let k = 0; k < n; k++) {
          const x = pos0[k * 3], y = pos0[k * 3 + 1], z = pos0[k * 3 + 2];
          Pa.push(x, y, z); Na.push(nrm[k * 3], nrm[k * 3 + 1], nrm[k * 3 + 2]);
          let w = typeof pr.bone === 'function' ? pr.bone(new V3(x, y, z)) : [[pr.bone, 1]];
          w = w.filter(e => e[1] > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
          const sum = w.reduce((a, e) => a + e[1], 0);
          for (let j = 0; j < 4; j++) {
            if (w[j]) { if (!(w[j][0] in BONE_INDEX)) throw new Error('unknown bone ' + w[j][0]); SI.push(BONE_INDEX[w[j][0]]); SW.push(w[j][1] / sum); } else { SI.push(0); SW.push(0); }
          }
          variants.forEach((va, vi) => {
            let dx = vp[vi][k * 3] - x, dy = vp[vi][k * 3 + 1] - y, dz = vp[vi][k * 3 + 2] - z;
            for (const [b, wt] of w) { const t = va.bd[b]; dx -= t.x * wt / sum; dy -= t.y * wt / sum; dz -= t.z * wt / sum; }
            M[vi].push(dx, dy, dz);
          });
        }
        for (let k = 0; k < idx.length; k++) IDX.push(idx[k] + vbase);
        vbase += n;
      });
      groups.push([g0, IDX.length - g0, groups.length]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(Pa, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(Na, 3));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4)); geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
    geo.setIndex(IDX); groups.forEach(g => geo.addGroup(g[0], g[1], g[2]));
    const morphs = [];
    variants.forEach((va, vi) => {
      let mx = 0; for (const q of M[vi]) { const a = Math.abs(q); if (a > mx) mx = a; }
      if (mx < 2e-4) return;     // the bones already do all of it
      const a = new THREE.Float32BufferAttribute(M[vi], 3); a.name = va.id; morphs.push(a);
    });
    if (morphs.length) { geo.morphAttributes.position = morphs; geo.morphTargetsRelative = true; }
    return { geo, matOrder, morphNames: morphs.map(a => a.name) };
  }
  const MESH_NAMES = { head: 'Head_Mesh', eyes: 'Eye_Mesh', brows: 'Brow_Mesh', hair: 'Hair_Mesh', torso: 'Body_Mesh', arm: 'Arm_Mesh', leg: 'Leg_Mesh', hand: 'Hand_Mesh', outfit: 'Outfit_Mesh' };
  function buildPartObject(def) {
    const { geo, matOrder, morphNames } = buildGeometry(def);
    const bones = {}, list = [];
    for (const [name, parent, pos] of CANON) {
      const b = new THREE.Bone(); b.name = name; const p = v(pos);
      if (parent) { b.position.copy(p.sub(v(CANON.find(c => c[0] === parent)[2]))); bones[parent].add(b); } else b.position.copy(p);
      bones[name] = b; list.push(b);
    }
    const root = new THREE.Group(); root.name = 'Part'; root.add(list[0]); root.updateMatrixWorld(true);
    const mesh = new THREE.SkinnedMesh(geo, matOrder.map(makeMaterial)); mesh.name = MESH_NAMES[def.meta.category] || 'Part_Mesh';
    if (morphNames.length) { mesh.updateMorphTargets(); mesh.morphTargetDictionary = {}; morphNames.forEach((n, i) => mesh.morphTargetDictionary[n] = i); }
    root.add(mesh); mesh.bind(new THREE.Skeleton(list), new THREE.Matrix4());
    root.userData.fighterPart = Object.assign({}, def.meta, morphNames.length ? { morphs: morphNames } : {});
    return root;
  }
  function exportGLB(obj) { return new Promise((res, rej) => { try { new THREE.GLTFExporter().parse(obj, res, { binary: true }); } catch (e) { rej(e); } }); }
  window.FighterParts = { PARTS, rigJSON, buildPartObject, exportGLB };
})();
