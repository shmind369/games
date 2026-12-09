/*
 * ZOMBIE MODEL - one rigged zombie built from the NPC GENERATOR building blocks
 * (../../npc-generator/tools/part-lib.js: same rig, primitives and body / head formulas).
 * Gaunt male body, long head with sunken glowing eyes and an open mouth, messy hair,
 * a torn shirt and cropped torn trousers with stains, bare feet.  Ships with two animation clips: Idle, Walk.
 */
(function () {
  'use strict';
  const P = window.NPCParts, L = P.lib;
  const { V3, lerp, clamp, sstep, v, ellipsoid, capsule, tube, custom, tpl, cr, scaleRing, limb, J, SIDES, torsoW,
    shinR, HC, HR, headPrims, EARS, BROWS, hairShell, tuft, bodyPrims } = L;

  /* ---------- colours ---------- */
  Object.assign(P.MATS, {
    Skin: { color: 0x9DAC86 },
    Socket: { color: 0x56634A },
    Bruise: { color: 0x6E7C5C },
    Wound: { color: 0x5B2222 },
    Mouth: { color: 0x2A1414 },
    Lip: { color: 0x5F6150 },
    Teeth: { color: 0xD9D2B4 },
    Hair: { color: 0x2F2C2B },
    Eye_White: { color: 0xF4F4EA, emissive: 0x8A8A80 },
    Iris: { color: 0x2A2A26 },
    Cloth_Main: { color: 0xCBBBA8, side: THREE.DoubleSide },   // shirt
    Cloth_Sub: { color: 0x56547E, side: THREE.DoubleSide },    // trousers
    Stain: { color: 0x84553F },
    Worn: { color: 0x7E7C98 },
  });

  /* ---------- helpers ---------- */
  function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  // ragged edge: a zigzag whose tooth size varies around the ring
  const rag = (amp, teeth, ph) => th => {
    const f = (th / (2 * Math.PI)) * teeth + ph, tri = Math.abs((f % 1 + 1) % 1 - 0.5) * 2;
    return amp * tri * (0.55 + 0.45 * Math.sin(th * 3 + ph * 7)) ;
  };
  // loft whose last (bottom) ring is torn
  function ragLoft(mat, bone, rings, seg, jag) {
    const n = rings.length;
    return custom(mat, bone, tpl.cyl(seg, n - 1), p => {
      const i = clamp(Math.round((0.5 - p.y) * (n - 1)), 0, n - 1), R = rings[i], th = Math.atan2(p.x, p.z);
      return new V3(R[1] * Math.sin(th), R[0] + (i === n - 1 ? jag(th) : 0), R[2] * Math.cos(th) + (R[3] || 0));
    });
  }
  // tube whose end is torn (the tears run back up the tube)
  function ragTube(mat, bone, a, b, r1, r2, jag) {
    const A = v(a), B = v(b), D = B.clone().sub(A), len = D.length(), d = D.clone().normalize();
    const ref = Math.abs(d.z) < 0.9 ? new V3(0, 0, 1) : new V3(1, 0, 0);
    const u = new V3().crossVectors(d, ref).normalize(), w = new V3().crossVectors(u, d).normalize();
    return custom(mat, bone, tpl.cyl(40, 4), p => {
      const t = 0.5 - p.y, r = lerp(r1, r2, t), th = Math.atan2(p.x, p.z);
      return A.clone().addScaledVector(d, t * len - jag(th) * t ** 3).addScaledVector(u, p.x * r).addScaledVector(w, p.z * r);
    });
  }
  // a flat patch lying on an elliptical ring (torso) at angle th
  function ringPatch(mat, bone, ring, th, r, rz) {
    const c = [ring[1] * Math.sin(th), ring[0], ring[2] * Math.cos(th) + (ring[3] || 0)];
    const nx = Math.sin(th) / ring[1], nz = Math.cos(th) / ring[2];
    return ellipsoid(mat, bone, c, [r[0], r[1], 0.004], [0, Math.atan2(nx, nz), rz || 0], [12, 8]);
  }
  // a flat patch on a (near vertical) limb: centre c of the limb, radius rad, angle th
  function limbPatch(mat, bone, c, rad, th, r, rz) {
    return ellipsoid(mat, bone, [c[0] + rad * Math.sin(th), c[1], c[2] + rad * Math.cos(th)], [r[0], r[1], 0.004], [0, th, rz || 0], [12, 8]);
  }

  /* ---------- body: gaunt male, bigger clawed hands, bare feet ---------- */
  const S = { s: 0, m: 1, mu: -0.35 };
  function zBody() {
    const out = bodyPrims(S), L0 = limb(S);
    for (const [x, sd] of SIDES) {
      // fingers hang down, slightly curled forward and spread
      [-0.026, -0.009, 0.008, 0.024].forEach((z, i) => {
        const len = [0.05, 0.058, 0.056, 0.046][i];
        out.push(capsule('Skin', sd + 'Hand', [x * 0.224, 0.616, z], [x * 0.228, 0.616 - len, z + 0.012 + 0.004 * i], 0.0085, 0.0062));
      });
      out.push(capsule('Skin', sd + 'Hand', [x * 0.21, 0.652, 0.038], [x * 0.222, 0.608, 0.056], 0.009, 0.007));   // thumb
      out.push(ellipsoid('Skin', sd + 'Foot', [x * 0.08, 0.026, 0.104], [0.046, 0.026, 0.04]));                    // long toes
      out.push(ellipsoid('Socket', sd + 'Foot', [x * 0.08, 0.005, 0.03], [0.046, 0.006, 0.11]));                   // dirty soles
      // knobbly knees
      out.push(ellipsoid('Skin', sd + 'Leg', [x * 0.08, 0.39, 0.03], [0.034, 0.036, 0.02]));
    }
    // bruises and wounds on the exposed skin
    const R = rng(7);
    for (const [x, sd] of SIDES) {
      for (let i = 0; i < 3; i++) {
        const t = 0.2 + 0.6 * R(), c = [lerp(J.el(x)[0], J.wr(x)[0], t), lerp(0.87, 0.705, t), 0], rad = lerp(L0.foreArm[0], L0.foreArm[1], t) + 0.001;
        out.push(limbPatch(i ? 'Bruise' : 'Wound', sd + 'ForeArm', c, rad, x * (0.6 + 2.2 * R()), [0.012 + 0.012 * R(), 0.008 + 0.01 * R()], R() * 3));
      }
      for (let i = 0; i < 2; i++) {
        const y = 0.12 + 0.08 * R();
        out.push(limbPatch('Bruise', sd + 'Leg', [x * 0.08, y, 0], shinR(S, y) + 0.001, x * (2.5 * R() - 0.5), [0.014, 0.01], R() * 3));
      }
    }
    out.push(limbPatch('Wound', 'Neck', [0, 1.1, -0.005], L0.neck + 0.001, 0.9, [0.014, 0.009], 0.5));
    out.push(limbPatch('Bruise', 'Neck', [0, 1.14, -0.005], L0.neck + 0.001, -0.6, [0.016, 0.012], 1.2));
    return out;
  }

  /* ---------- head: long gaunt face, sunken glowing eyes, open mouth ---------- */
  function zHead() {
    const base = headPrims('long', EARS.small), skull = base[0];
    const out = base.filter(p => p.mat !== 'Blush' && p.mat !== 'Mouth');
    const surf = (dir, r, inset, rz, mat) => {
      const u = v(dir).normalize(), p = skull.map(u.clone());
      const q = p.clone().sub(v(HC)), n = new V3(q.x / HR[0] ** 2, q.y / HR[1] ** 2, q.z / HR[2] ** 2).normalize();
      const c = p.addScaledVector(n, -inset);
      return ellipsoid(mat, 'Head', [c.x, c.y, c.z], r, [-Math.atan2(n.y, Math.hypot(n.x, n.z)), Math.atan2(n.x, n.z), rz || 0], [18, 12]);
    };
    const eyeDir = x => { const ex = x * 0.052, ey = -0.012, ez = HR[2] * Math.sqrt(1 - (ex / HR[0]) ** 2 - (ey / HR[1]) ** 2); return [ex / HR[0], ey / HR[1], ez / HR[2]]; };
    for (const [x] of SIDES) {
      const d = eyeDir(x);
      out.push(surf(d, [0.036, 0.03, 0.008], 0.0055, x * 0.15, 'Socket'));             // dark sunken socket
      out.push(surf([d[0], d[1] - 0.17, d[2]], [0.028, 0.007, 0.006], 0.0035, -x * 0.25, 'Socket')); // bag under the eye
      out.push(surf(d, [0.0215, 0.021, 0.009], 0.0045, 0, 'Eye_White'));               // round glowing eye
      out.push(surf([d[0] + x * 0.01, d[1] + 0.01, d[2]], [0.0042, 0.0042, 0.003], -0.0048, 0, 'Iris')); // tiny pupil
      out.push(surf([d[0] * 1.02, d[1] + 0.28, d[2]], [0.034, 0.011, 0.012], 0.006, x * 0.32, 'Skin')); // heavy brow ridge
      out.push(surf([x * 0.62, -0.42, 0.7], [0.03, 0.022, 0.006], 0.005, x * 0.5, 'Socket'));         // hollow cheeks
    }
    // open, slack mouth with ragged teeth
    out.push(surf([0, -0.56, 0.83], [0.04, 0.034, 0.01], 0.0065, 0, 'Lip'));
    out.push(surf([0, -0.56, 0.83], [0.032, 0.027, 0.01], 0.0045, 0, 'Mouth'));
    [-0.02, -0.007, 0.007, 0.02].forEach((tx, i) => {
      out.push(surf([tx * 7, -0.44 - (i % 3) * 0.008, 0.88], [0.006, 0.0075, 0.004], 0.0005, 0, 'Teeth'));
      out.push(surf([tx * 6.5, -0.7 + (i % 2) * 0.01, 0.73], [0.0055, 0.007, 0.004], 0.0005, 0, 'Teeth'));
    });
    out.push(...BROWS.sharp(1), ...BROWS.sharp(-1));
    return out;
  }

  /* ---------- messy hair ---------- */
  function zHair() {
    const out = [hairShell(u => {
      const line = lerp(-0.25, 0.36 + 0.08 * Math.cos(u.x * 19), sstep(-0.15, 0.55, u.z));
      return sstep(line - 0.05, line + 0.05, u.y);
    }, u => 1 + 0.07 * Math.max(0, u.y) ** 2)];
    const R = rng(11);
    for (let i = 0; i < 26; i++) {
      const a = R() * Math.PI * 2, up = 0.35 + 0.65 * R();
      const d = [Math.cos(a) * (1 - up * 0.6), up, Math.sin(a) * (1 - up * 0.6)];
      if (d[2] > 0.45 && d[1] < 0.6) continue;   // keep the face clear
      out.push(tuft(d, 0.07 + 0.06 * R(), 0.03 + 0.016 * R()));
    }
    // a few strands falling over the forehead
    out.push(tuft([0.25, 0.55, 0.85], 0.07, 0.024), tuft([-0.15, 0.6, 0.85], 0.065, 0.022), tuft([0.05, 0.62, 0.86], 0.06, 0.02));
    return out;
  }

  /* ---------- torn shirt (untucked, short ragged sleeves) ---------- */
  function zShirt() {
    const out = [], d = 0.022, L0 = limb(S), hip = cr(0.7, S, d + 0.016);
    const sr = (y, fx, fz) => scaleRing(hip, y, fx, fz);
    out.push(ragLoft('Cloth_Main', torsoW, [
      [1.15, L0.neck + 0.02, L0.neck + 0.022, -0.002], cr(1.12, S, d), cr(1.08, S, d + 0.004), cr(1.03, S, d + 0.006), cr(0.98, S, d + 0.01),
      cr(0.92, S, d + 0.01), cr(0.86, S, d + 0.012), cr(0.8, S, d + 0.014), cr(0.74, S, d + 0.016),
      sr(0.69, 1.01, 1.02), sr(0.65, 1.03, 1.05), sr(0.61, 1.05, 1.07),
    ], 64, rag(0.075, 9, 0.3)));
    for (const [x, sd] of SIDES) {
      out.push(ellipsoid('Cloth_Main', sd + 'Arm', [x * 0.148, 1.075, -0.003], [L0.shoulder + 0.022, L0.shoulder * 0.9 + 0.022, L0.shoulder + 0.022]));
      const toY = 0.93, t = (1.075 - toY) / (1.075 - 0.87), end = [lerp(J.sh(x)[0], J.el(x)[0], t), toY, 0];
      out.push(ragTube('Cloth_Main', sd + 'Arm', J.sh(x), end, L0.upArm[0] + 0.024, lerp(L0.upArm[0], L0.upArm[1], t) + 0.04, rag(0.05, 5, x > 0 ? 0.1 : 0.6)));
    }
    // stains: front and back
    const R = rng(3);
    for (let i = 0; i < 22; i++) {
      const y = 0.68 + 0.42 * R(), th = (R() < 0.5 ? 0 : Math.PI) + (R() - 0.5) * 2.4;
      const ring = y > 0.74 ? cr(y, S, d + 0.016 * sstep(1.05, 0.8, y) + 0.003) : sr(y, 1.02, 1.04).map((e, k) => k === 1 || k === 2 ? e + 0.003 : e);
      // an irregular blotch: a few overlapping smears
      const n = 1 + Math.floor(R() * 3), sz = 0.6 + 0.8 * R();
      for (let k = 0; k < n; k++) {
        const ty = clamp(y + (R() - 0.5) * 0.03 * sz, 0.64, 1.1), rr = ty > 0.74 ? cr(ty, S, d + 0.016 * sstep(1.05, 0.8, ty) + 0.003 + k * 0.0006) : ring;
        out.push(ringPatch(k ? 'Stain' : 'Stain', torsoW, rr, th + (R() - 0.5) * 0.25 * sz, [(0.008 + 0.014 * R()) * sz, (0.005 + 0.01 * R()) * sz], R() * 3));
      }
    }
    return out;
  }

  /* ---------- cropped torn trousers ---------- */
  function zPants() {
    const out = [], L0 = limb(S), dp = 0.026;
    out.push(L.loft('Cloth_Sub', torsoW, [cr(0.8, S, dp - 0.006), cr(0.77, S, dp), cr(0.73, S, dp), cr(0.69, S, dp), cr(0.65, S, dp), [0.612, 0.05, 0.045, 0]], 36));
    const R = rng(5);
    for (const [x, sd] of SIDES) {
      out.push(capsule('Cloth_Sub', sd + 'UpLeg', J.hip(x), J.kn(x), L0.thigh[0] + 0.03, L0.thigh[1] + 0.034));
      const bottom = x > 0 ? 0.2 : 0.23;
      out.push(ragTube('Cloth_Sub', sd + 'Leg', [x * 0.08, 0.43, 0], [x * 0.08, bottom, 0], shinR(S, 0.43) + 0.036, shinR(S, bottom) + 0.05, rag(0.07, 7, x > 0 ? 0.2 : 0.75)));
      // worn patches and holes on the thighs and shins
      for (let i = 0; i < 4; i++) {
        const t = 0.15 + 0.7 * R(), c = [lerp(J.hip(x)[0], J.kn(x)[0], t), lerp(0.72, 0.395, t), 0], rad = lerp(L0.thigh[0], L0.thigh[1], t) + 0.03 + 0.003;
        out.push(limbPatch(i === 0 ? 'Skin' : 'Worn', sd + 'UpLeg', c, rad, (R() - 0.5) * 4 + (i % 2 ? Math.PI : 0), [0.014 + 0.014 * R(), 0.012 + 0.016 * R()], R() * 3));
      }
      const y = 0.3 + 0.08 * R();
      out.push(limbPatch('Worn', sd + 'Leg', [x * 0.08, y, 0], shinR(S, y) + 0.036 + lerp(0, 0.014, (0.43 - y) / 0.2) + 0.003, x * 0.8, [0.016, 0.02], R()));
    }
    return out;
  }

  /* ---------- assemble one skinned mesh ---------- */
  function buildZombie() {
    const prims = [...zBody(), ...zHead(), ...zHair(), ...zShirt(), ...zPants()];
    const { geo, matOrder } = L.buildGeometry(prims, []);
    const sk = L.makeSkeleton();
    const root = new THREE.Group(); root.name = 'Zombie';
    root.add(sk.root); root.updateMatrixWorld(true);
    const mesh = new THREE.SkinnedMesh(geo, matOrder.map(L.makeMaterial));
    mesh.name = 'Zombie_Mesh';
    root.add(mesh);
    mesh.bind(new THREE.Skeleton(sk.list), new THREE.Matrix4());
    return { root, clips: makeClips() };
  }

  /* ---------- animation clips (bones rest at identity rotation) ---------- */
  function makeClips() {
    const q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'XYZ')).toArray();
    function clip(name, dur, frames, poseAt) {
      const times = [], tracks = {};
      for (let i = 0; i <= frames; i++) {
        const t = i / frames, pose = poseAt(t * Math.PI * 2);
        times.push(t * dur);
        for (const b in pose) (tracks[b] = tracks[b] || []).push(...(b === 'Hips.position' ? pose[b] : q(...pose[b])));
      }
      return new THREE.AnimationClip(name, dur, Object.keys(tracks).map(k => k === 'Hips.position'
        ? new THREE.VectorKeyframeTrack(k, times, tracks[k]) : new THREE.QuaternionKeyframeTrack(k + '.quaternion', times, tracks[k])));
    }
    const hipY = 0.74, s = Math.sin, c = Math.cos;
    const idle = clip('Idle', 4, 32, a => ({
      'Hips.position': [0.006 * s(a), hipY - 0.008, 0],
      Hips: [0, 0, 0.025 * s(a)],
      Spine: [0.12, 0, -0.03 * s(a)],
      Chest: [0.1 + 0.02 * s(2 * a), 0, -0.02 * s(a)],
      Neck: [0.14, 0, 0.04 * s(a + 1)],
      Head: [-0.04 + 0.04 * s(2 * a), 0.12 * s(a * 0.5) * 0, 0.2 + 0.06 * s(a)],
      LeftShoulder: [0, 0, -0.06], RightShoulder: [0, 0, 0.06],
      LeftArm: [-0.25 - 0.06 * s(a), 0, 0.14], RightArm: [-0.2 + 0.06 * s(a + 0.6), 0, -0.12],
      LeftForeArm: [-0.4 - 0.05 * s(a + 0.4), 0, 0], RightForeArm: [-0.32 - 0.05 * s(a + 1), 0, 0],
      LeftHand: [-0.2, 0, 0.1], RightHand: [-0.25, 0, -0.1],
      LeftUpLeg: [-0.08, 0, 0.03], RightUpLeg: [-0.06, 0, -0.03],
      LeftLeg: [0.16, 0, 0], RightLeg: [0.12, 0, 0],
      LeftFoot: [-0.08, 0, -0.03], RightFoot: [-0.06, 0, 0.03],
    }));
    // shambling walk: the right leg drags, arms reach forward
    const walk = clip('Walk', 2.4, 48, a => {
      const l = s(a), r = s(a + Math.PI);
      return {
        'Hips.position': [0.02 * s(a), hipY - 0.012 + 0.01 * Math.abs(c(a)), 0],
        Hips: [0, 0.08 * s(a), 0.05 * s(a)],
        Spine: [0.18, -0.05 * s(a), -0.04 * s(a)],
        Chest: [0.12, -0.05 * s(a), -0.03 * s(a)],
        Neck: [0.18, 0, 0.05 * s(a)],
        Head: [-0.1, 0, 0.22 + 0.08 * s(a + 0.5)],
        LeftShoulder: [0, 0, -0.04], RightShoulder: [0, 0, 0.04],
        LeftArm: [-1.05 + 0.12 * r, 0, 0.12], RightArm: [-0.85 + 0.12 * l, 0, -0.16],
        LeftForeArm: [-0.25 - 0.1 * s(a + 1), 0, 0], RightForeArm: [-0.35 - 0.1 * s(a), 0, 0],
        LeftHand: [0.15, 0, 0.1], RightHand: [0.2, 0, -0.1],
        LeftUpLeg: [-0.42 * l - 0.06, 0, 0.03], RightUpLeg: [-0.22 * r - 0.04, 0, -0.03],
        LeftLeg: [0.25 + 0.4 * Math.max(0, c(a + 0.4)), 0, 0], RightLeg: [0.12 + 0.12 * Math.max(0, c(a + Math.PI + 0.4)), 0, 0],
        LeftFoot: [-0.1 - 0.15 * Math.max(0, -l), 0, -0.03], RightFoot: [0.12, 0, 0.06],
      };
    });
    return [idle, walk];
  }

  window.ZombieModel = { buildZombie };
})();
