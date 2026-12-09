/*
 * FIGHTER GENERATOR - part definitions.
 * Reuses the NPC GENERATOR building blocks (../../npc-generator/tools/part-lib.js: rig, primitives,
 * body/head formulas, eyes, brows, hair) and adds fighter bodies and gear for three styles.
 *
 * Body types are all male. Gear carries two morph targets so it follows every body type:
 *   Muscle = muscular build, Heavy = heavyweight build (a lean build is Muscle at 0.5).
 */
(function () {
  'use strict';
  const P = window.NPCParts, L = P.lib;
  const { V3, lerp, clamp, sstep, v, ellipsoid, capsule, tube, loft, torus, cr, scaleRing, band, limb, J, SIDES, torsoW,
    shinR, frontZ, backZ, sleeveUpper, HC, headPrims, EARS, EYES, BROWS, HAIR, HAIR_C, hairShell, tuft, texEye, beardPrims } = L;

  /* ---------- extra materials (names are the colour-slot contract) ---------- */
  Object.assign(P.MATS, {
    Belt: { color: 0x1A1A1A },
    Glove: { color: 0xC0281F },
    Headband: { color: 0xF2F2EE },
    Shoe: { color: 0x22201E },
    Trim: { color: 0xF2F2EE },
  });

  /* ---------- body shapes ---------- */
  const BASE = { s: 0, m: 1 };
  const SHAPES = {
    standard: BASE,
    lean: { s: 0, m: 1, mu: 0.5 },
    muscle: { s: 0.25, m: 1, mu: 1 },
    heavy: { s: 1, m: 1, fat: 1 },
  };
  const MORPHS = [{ name: 'Muscle', S: SHAPES.muscle }, { name: 'Heavy', S: SHAPES.heavy }];

  /* ---------- hair ---------- */
    const FHAIR = {
    // a strip of upright tufts from the forehead to the nape, shaved sides
    mohawk: () => [
      hairShell(u => { const l = lerp(-0.05, 0.46, sstep(-0.15, 0.55, u.z)); return sstep(l - 0.05, l + 0.05, u.y) * (1 - sstep(0.16, 0.26, Math.abs(u.x))); }, () => 0.955),
      ...[[0, 0.62, 0.78], [0, 0.88, 0.48], [0, 1, 0.12], [0, 0.95, -0.25], [0, 0.78, -0.6], [0, 0.5, -0.86]].map(d => tuft(d, 0.12, 0.045)),
    ],
    // queue: shaved crown front, hair at the back gathered into a long braid
    queue: () => {
      const Y = HC[1], out = [hairShell(u => sstep(-0.05, 0.3, -u.z) * sstep(-0.5, -0.32, u.y), () => 0.97)];
      out.push(ellipsoid('Hair', 'Head', [0, Y + 0.02, -0.165], [0.04, 0.045, 0.03]));
      for (let i = 0; i < 7; i++) {
        const t = i / 6, y = Y - 0.02 - t * 0.36, z = -0.19 - 0.03 * Math.sin(t * Math.PI);
        out.push(ellipsoid('Hair', 'Head', [0, y, z], [0.024 - 0.008 * t, 0.032, 0.022 - 0.006 * t]));
      }
      out.push(ellipsoid('Belt', 'Head', [0, Y - 0.4, -0.19], [0.014, 0.02, 0.012]));
      return out;
    },
    // short top, slicked back
    slick: () => [hairShell(u => { const l = lerp(-0.25, 0.42, sstep(-0.15, 0.55, u.z)); return sstep(l - 0.04, l + 0.04, u.y); }, u => 1 + 0.07 * Math.max(0, u.y) ** 2 * (1 - u.z * 0.5))],
  };

  /* ---------- gear helpers ---------- */
  const legsWide = (S, x, sd, mat, d, bottom, flare) => {
    const L0 = limb(S);
    return [capsule(mat, sd + 'UpLeg', J.hip(x), J.kn(x), L0.thigh[0] + d, L0.thigh[1] + d),
      tube(mat, sd + 'Leg', [x * 0.08, 0.42, 0], [x * 0.08, bottom, 0], shinR(S, 0.42) + d, shinR(S, bottom) + d + flare)];
  };
  const hipsCover = (S, mat, d, top) => loft(mat, torsoW, [cr(top, S, d - 0.004), cr(top - 0.02, S, d), cr(0.77, S, d), cr(0.73, S, d), cr(0.69, S, d), cr(0.65, S, d), [0.612, 0.05, 0.045, 0]], 36);
  const barefoot = () => [];
  const flatShoes = (S, x, sd) => [ellipsoid('Shoe', sd + 'Foot', [x * 0.08, 0.036, 0.034], [0.056, 0.036, 0.098])];

  /* ---------- karate: gi jacket + wide trousers + belt, barefoot ---------- */
  function karatePrims(S, rolled) {
    const out = [], d = 0.02, L0 = limb(S), hip = cr(0.7, S, d + 0.02);
    const sr = (y, fx, fz) => scaleRing(hip, y, fx, fz);
    out.push(loft('Cloth_Main', torsoW, [
      [1.15, L0.neck + 0.02, L0.neck + 0.018, -0.006], cr(1.12, S, d), cr(1.08, S, d), cr(1.03, S, d), cr(0.98, S, d), cr(0.92, S, d), cr(0.86, S, d + 0.002), cr(0.8, S, d + 0.004), cr(0.74, S, d + 0.01),
      sr(0.69, 1.02, 1.04), sr(0.64, 1.07, 1.1), sr(0.62, 1.08, 1.11),
    ], 40));
    // crossing lapels
    const zf = y => frontZ(y, S, d);
    for (const [x] of SIDES) {
      const a = [x * 0.055, 1.14, zf(1.13) - 0.012], b = [-x * 0.03, 0.85, zf(0.85) + 0.004];
      out.push(capsule('Cloth_Main', 'Chest', a, [lerp(a[0], b[0], 0.55), lerp(a[1], b[1], 0.55), zf(lerp(a[1], b[1], 0.55)) + 0.006], 0.012, 0.012));
    }
    // belt with knot and hanging ends
    out.push(band(0.8, 0.85, S, 0.032, 'Belt'));
    const bz = frontZ(0.825, S, 0.036);
    out.push(ellipsoid('Belt', 'Hips', [0.008, 0.825, bz + 0.004], [0.022, 0.02, 0.012]));
    out.push(capsule('Belt', 'Hips', [0.0, 0.815, bz + 0.006], [-0.03, 0.69, bz + 0.012], 0.011, 0.011));
    out.push(capsule('Belt', 'Hips', [0.016, 0.815, bz + 0.006], [0.05, 0.7, bz + 0.012], 0.011, 0.011));
    out.push(hipsCover(S, 'Cloth_Main', 0.018, 0.75));   // trousers top stays inside the jacket
    for (const [x, sd] of SIDES) {
      out.push(...sleeveUpper(S, x, sd, 0.02, 'Cloth_Main', rolled ? 0.9 : null));
      if (!rolled) out.push(tube('Cloth_Main', sd + 'ForeArm', J.el(x), [x * 0.205, 0.76, 0], L0.foreArm[0] + 0.022, L0.foreArm[1] + 0.034));
      out.push(...legsWide(S, x, sd, 'Cloth_Main', 0.016, 0.12, 0.01));
    }
    return out;
  }

  /* ---------- boxing: trunks with waistband, high-top shoes, gloves ---------- */
  function boxingPrims(S, long) {
    const out = [], L0 = limb(S), d = 0.03;
    out.push(loft('Cloth_Main', torsoW, [cr(0.9, S, d - 0.006), cr(0.88, S, d), cr(0.83, S, d + 0.004), cr(0.78, S, d + 0.008), cr(0.73, S, d + 0.01), cr(0.69, S, d + 0.012), cr(0.65, S, d + 0.012), [0.612, 0.06, 0.05, 0]], 36));
    out.push(band(0.84, 0.905, S, 0.036, 'Belt'));
    for (const [x, sd] of SIDES) {
      const ul = J.hip(x), kn = J.kn(x), t = long ? 0.92 : 0.55, end = [lerp(ul[0], kn[0], t), lerp(ul[1], kn[1], t), 0];
      out.push(tube('Cloth_Main', sd + 'UpLeg', [ul[0], ul[1] + 0.02, 0], end, L0.thigh[0] + 0.034, lerp(L0.thigh[0], L0.thigh[1], t) + 0.05));
      out.push(tube('Trim', sd + 'UpLeg', [end[0], end[1] + 0.012, 0], [end[0], end[1] - 0.004, 0], lerp(L0.thigh[0], L0.thigh[1], t) + 0.05, lerp(L0.thigh[0], L0.thigh[1], t) + 0.052));
      // side stripe
      out.push(capsule('Trim', sd + 'UpLeg', [x * (0.075 + L0.thigh[0] + 0.03), ul[1] + 0.06, 0], [x * (0.08 + lerp(L0.thigh[0], L0.thigh[1], t) + 0.045), end[1] + 0.02, 0], 0.007, 0.007));
      // high-top shoes
      out.push(tube('Cloth_Sub', sd + 'Leg', [x * 0.08, 0.22, 0], [x * 0.08, 0.05, 0], shinR(S, 0.22) + 0.016, shinR(S, 0.05) + 0.018));
      out.push(tube('Trim', sd + 'Leg', [x * 0.08, 0.232, 0], [x * 0.08, 0.212, 0], shinR(S, 0.22) + 0.02, shinR(S, 0.22) + 0.02));
      out.push(ellipsoid('Cloth_Sub', sd + 'Foot', [x * 0.08, 0.042, 0.034], [0.058, 0.046, 0.1]));
      // gloves: a big padded fist and a cuff over the wrist
      const hs = 1 + 0.25 * (S.mu || 0) + 0.15 * (S.fat || 0);
      out.push(ellipsoid('Glove', sd + 'Hand', [x * 0.226, 0.64, 0.016], [0.058 * hs, 0.072 * hs, 0.066 * hs]));
      out.push(ellipsoid('Glove', sd + 'Hand', [x * 0.21, 0.668, 0.06], [0.03 * hs, 0.034 * hs, 0.03 * hs]));
      out.push(tube('Glove', sd + 'ForeArm', [x * 0.207, 0.765, 0], [x * 0.216, 0.69, 0.004], L0.foreArm[1] + 0.022, L0.foreArm[1] + 0.03));
      out.push(tube('Trim', sd + 'ForeArm', [x * 0.207, 0.772, 0], [x * 0.207, 0.758, 0], L0.foreArm[1] + 0.025, L0.foreArm[1] + 0.025));
    }
    return out;
  }

  /* ---------- kung fu: mandarin-collar jacket with frog buttons, sash, loose trousers, flat shoes ---------- */
  function kungfuPrims(S, sleeveless) {
    const out = [], d = 0.02, L0 = limb(S), hip = cr(0.7, S, d + 0.02);
    const sr = (y, fx, fz) => scaleRing(hip, y, fx, fz);
    const top = sleeveless ? [cr(1.31, S, d - 0.006), cr(1.28, S, d)] : [];
    out.push(loft('Cloth_Main', torsoW, [
      ...(sleeveless ? [] : [[1.15, L0.neck + 0.02, L0.neck + 0.018, -0.006]]), ...top, cr(1.12, S, d), cr(1.08, S, d), cr(1.03, S, d), cr(0.98, S, d), cr(0.92, S, d), cr(0.86, S, d), cr(0.8, S, d + 0.004), cr(0.74, S, d + 0.01),
      sr(0.69, 1.03, 1.05), sr(0.64, 1.08, 1.11), sr(0.625, 1.09, 1.12),
    ], 40));
    out.push(tube('Cloth_Main', 'Neck', [0, 1.11, -0.005], [0, 1.175, -0.005], L0.neck + 0.024, L0.neck + 0.016, 18));     // mandarin collar
    out.push(tube('Trim', 'Neck', [0, 1.178, -0.005], [0, 1.168, -0.005], L0.neck + 0.017, L0.neck + 0.017, 18));
    const zf = y => frontZ(y, S, d);
    out.push(capsule('Trim', 'Chest', [0, 1.11, zf(1.11) + 0.001], [0, 0.66, zf(0.66) + 0.012], 0.004, 0.004));               // centre opening
    for (let i = 0; i < 5; i++) { const y = 1.08 - i * 0.055; out.push(ellipsoid('Trim', y > 0.96 ? 'Chest' : 'Spine', [0, y, zf(y) + 0.004], [0.026, 0.006, 0.006])); out.push(ellipsoid('Trim', y > 0.96 ? 'Chest' : 'Spine', [0.026, y, zf(y) + 0.004], [0.006, 0.006, 0.006])); }
    out.push(band(0.78, 0.835, S, 0.034, 'Belt'));                                                                              // sash
    const bz = frontZ(0.8, S, 0.04);
    out.push(capsule('Belt', 'Hips', [0.06, 0.8, bz], [0.075, 0.66, bz + 0.012], 0.016, 0.02));
    out.push(hipsCover(S, 'Cloth_Sub', 0.018, 0.75));
    for (const [x, sd] of SIDES) {
      if (!sleeveless) {
        out.push(...sleeveUpper(S, x, sd, 0.02, 'Cloth_Main'));
        out.push(tube('Cloth_Main', sd + 'ForeArm', J.el(x), [x * 0.211, 0.72, 0], L0.foreArm[0] + 0.024, L0.foreArm[1] + 0.03));
        out.push(tube('Trim', sd + 'ForeArm', [x * 0.2105, 0.73, 0], [x * 0.212, 0.712, 0], L0.foreArm[1] + 0.03, L0.foreArm[1] + 0.03));      // white cuff
      }
      out.push(...legsWide(S, x, sd, 'Cloth_Sub', 0.03, 0.13, 0.016));
      out.push(tube('Cloth_Sub', sd + 'Leg', [x * 0.08, 0.15, 0], [x * 0.08, 0.085, 0], shinR(S, 0.15) + 0.046, shinR(S, 0.085) + 0.012));   // gathered at the ankle
      out.push(...flatShoes(S, x, sd));
    }
    return out;
  }

  /* ---------- accessories ---------- */
  function headbandPrims() {
    const Y = HC[1];
    return [
      torus('Headband', 'Head', [0, Y + 0.06, -0.008], 0.168, 0.164, 0.022, [-0.18, 0, 0]),
      ellipsoid('Headband', 'Head', [0, Y + 0.035, -0.176], [0.028, 0.024, 0.02]),
      ellipsoid('Headband', 'Head', [0.028, Y - 0.04, -0.196], [0.016, 0.06, 0.007], [0.3, 0, -0.25]),
      ellipsoid('Headband', 'Head', [-0.022, Y - 0.03, -0.194], [0.016, 0.055, 0.007], [0.3, 0, 0.22]),
    ];
  }
  function mustachePrims() {
    const Y = HC[1];
    return [ellipsoid('Hair', 'Head', [0.026, Y - 0.052, 0.13], [0.03, 0.009, 0.012], [0, 0, 0.3]), ellipsoid('Hair', 'Head', [-0.026, Y - 0.052, 0.13], [0.03, 0.009, 0.012], [0, 0, -0.3])];
  }
  function wrapsPrims(S) {   // hand wraps (kung fu / karate)
    const out = [], L0 = limb(S);
    for (const [x, sd] of SIDES) {
      out.push(tube('Trim', sd + 'ForeArm', [x * 0.21, 0.73, 0], [x * 0.214, 0.69, 0.002], L0.foreArm[1] + 0.008, L0.foreArm[1] + 0.006));
      out.push(ellipsoid('Trim', sd + 'Hand', [x * 0.222, 0.655, 0.006], [0.031 * (1 + 0.1 * (S.mu || 0)), 0.03, 0.044 * (1 + 0.1 * (S.mu || 0))]));
    }
    return out;
  }

  /* ---------- catalogue ---------- */
  const K_ = ['karate'], B_ = ['boxing'], F_ = ['kungfu'];
  const PARTS = [
    { file: 'body/body_01.glb', meta: { category: 'body', id: 'body_01', name: '標準', fit: {} }, prims: () => L.bodyPrims(SHAPES.standard) },
    { file: 'body/body_02.glb', meta: { category: 'body', id: 'body_02', name: '細マッチョ', fit: { Muscle: 0.5 } }, prims: () => L.bodyPrims(SHAPES.lean) },
    { file: 'body/body_03.glb', meta: { category: 'body', id: 'body_03', name: '筋肉質', fit: { Muscle: 1 } }, prims: () => L.bodyPrims(SHAPES.muscle) },
    { file: 'body/body_04.glb', meta: { category: 'body', id: 'body_04', name: '重量級', fit: { Heavy: 1 } }, prims: () => L.bodyPrims(SHAPES.heavy) },
    { file: 'heads/head_01.glb', meta: { category: 'head', id: 'head_01', name: '角あご' }, prims: () => headPrims('square', EARS.small) },
    { file: 'heads/head_02.glb', meta: { category: 'head', id: 'head_02', name: '面長' }, prims: () => headPrims('long', EARS.long) },
    { file: 'heads/head_03.glb', meta: { category: 'head', id: 'head_03', name: 'シャープ顔' }, prims: () => headPrims('sharp', EARS.pointed) },
    { file: 'heads/head_04.glb', meta: { category: 'head', id: 'head_04', name: 'まる顔' }, prims: () => headPrims('round', EARS.pointed) },
    { file: 'eyes/eyes_01.glb', meta: { category: 'eyes', id: 'eyes_01', name: 'きりっと' }, prims: () => [...EYES.almond(1), ...EYES.almond(-1)] },
    { file: 'eyes/eyes_02.glb', meta: { category: 'eyes', id: 'eyes_02', name: 'ジト目' }, prims: () => [...EYES.sleepy(1), ...EYES.sleepy(-1)] },
    { file: 'eyes/eyes_03.glb', meta: { category: 'eyes', id: 'eyes_03', name: 'たれ目' }, prims: () => [...EYES.droop(1), ...EYES.droop(-1)] },
    { file: 'eyes/eyes_04.glb', meta: { category: 'eyes', id: 'eyes_04', name: '絵・怒り目', weight: 1.5 }, prims: () => [texEye('angry', 1), texEye('angry', -1)] },
    { file: 'eyes/eyes_05.glb', meta: { category: 'eyes', id: 'eyes_05', name: '絵・つり目', weight: 1.5 }, prims: () => [texEye('brown2', 1), texEye('brown2', -1)] },
    { file: 'brows/brows_01.glb', meta: { category: 'brows', id: 'brows_01', name: 'きりっと眉' }, prims: () => [...BROWS.sharp(1), ...BROWS.sharp(-1)] },
    { file: 'brows/brows_02.glb', meta: { category: 'brows', id: 'brows_02', name: '太眉' }, prims: () => [...BROWS.thick(1), ...BROWS.thick(-1)] },
    { file: 'brows/brows_03.glb', meta: { category: 'brows', id: 'brows_03', name: 'ちょん眉' }, prims: () => [...BROWS.short(1), ...BROWS.short(-1)] },
    { file: 'brows/brows_04.glb', meta: { category: 'brows', id: 'brows_04', name: '細眉' }, prims: () => [...BROWS.thin(1), ...BROWS.thin(-1)] },
    { file: 'hair/hair_01.glb', meta: { category: 'hair', id: 'hair_01', name: '坊主' }, prims: () => HAIR.buzz() },
    { file: 'hair/hair_02.glb', meta: { category: 'hair', id: 'hair_02', name: '短髪' }, prims: () => HAIR.short() },
    { file: 'hair/hair_03.glb', meta: { category: 'hair', id: 'hair_03', name: 'ツンツン' }, prims: () => HAIR.spiky() },
    { file: 'hair/hair_04.glb', meta: { category: 'hair', id: 'hair_04', name: 'オールバック' }, prims: () => FHAIR.slick() },
    { file: 'hair/hair_05.glb', meta: { category: 'hair', id: 'hair_05', name: 'モヒカン', styles: ['boxing', 'karate'] }, prims: () => FHAIR.mohawk() },
    { file: 'hair/hair_06.glb', meta: { category: 'hair', id: 'hair_06', name: '辮髪', styles: F_, weight: 2 }, prims: () => FHAIR.queue() },
    { file: 'clothes/gear_01.glb', meta: { category: 'clothes', id: 'gear_01', name: '空手着', styles: K_, weight: 2 }, shaped: true, prims: S => karatePrims(S, false) },
    { file: 'clothes/gear_02.glb', meta: { category: 'clothes', id: 'gear_02', name: '空手着・半袖', styles: K_ }, shaped: true, prims: S => karatePrims(S, true) },
    { file: 'clothes/gear_03.glb', meta: { category: 'clothes', id: 'gear_03', name: 'トランクス', styles: B_, weight: 2 }, shaped: true, prims: S => boxingPrims(S, false) },
    { file: 'clothes/gear_04.glb', meta: { category: 'clothes', id: 'gear_04', name: 'ロングトランクス', styles: B_ }, shaped: true, prims: S => boxingPrims(S, true) },
    { file: 'clothes/gear_05.glb', meta: { category: 'clothes', id: 'gear_05', name: '功夫服', styles: F_, weight: 2 }, shaped: true, prims: S => kungfuPrims(S, false) },
    { file: 'clothes/gear_06.glb', meta: { category: 'clothes', id: 'gear_06', name: '功夫服・袖なし', styles: F_ }, shaped: true, prims: S => kungfuPrims(S, true) },
    { file: 'accessories/acc_01.glb', meta: { category: 'accessory', id: 'acc_01', name: '鉢巻', styles: ['karate', 'kungfu'] }, prims: headbandPrims },
    { file: 'accessories/acc_02.glb', meta: { category: 'accessory', id: 'acc_02', name: 'バンテージ', styles: ['karate', 'kungfu'] }, shaped: true, prims: wrapsPrims },
    { file: 'accessories/acc_03.glb', meta: { category: 'accessory', id: 'acc_03', name: 'あごひげ' }, prims: beardPrims },
    { file: 'accessories/acc_04.glb', meta: { category: 'accessory', id: 'acc_04', name: '口ひげ' }, prims: mustachePrims },
  ];

  /* ---------- build one part (gear follows the body through the Muscle / Heavy morphs) ---------- */
  function buildPart(def) {
    const prims0 = def.prims(BASE), variants = def.shaped ? MORPHS.map(m => ({ name: m.name, prims: def.prims(m.S) })) : [];
    const { geo, matOrder, morphNames } = L.buildGeometry(prims0, variants);
    const sk = L.makeSkeleton();
    const root = new THREE.Group(); root.name = 'Part';
    root.add(sk.root); root.updateMatrixWorld(true);
    const mesh = new THREE.SkinnedMesh(geo, matOrder.map(L.makeMaterial));
    mesh.name = L.MESH_NAMES[def.meta.category] || 'Part_Mesh';
    if (morphNames.length) { mesh.updateMorphTargets(); mesh.morphTargetDictionary = {}; morphNames.forEach((n, i) => mesh.morphTargetDictionary[n] = i); }
    root.add(mesh);
    mesh.bind(new THREE.Skeleton(sk.list), new THREE.Matrix4());
    root.userData.npcPart = Object.assign({}, def.meta, morphNames.length ? { morphs: morphNames } : {});
    return root;
  }
  window.FighterParts = { PARTS, buildPart, SHAPES };
})();
