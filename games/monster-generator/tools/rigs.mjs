// Rig templates. Each rig owns its bones, its part slots and its own motions.
// World rest positions in metres, +Y up, +Z front. Slots place a part category on a bone;
// `on` + `anchor` nests a slot inside another slot's part (horns on the head, claws on limbs).
// Motions are parametric: value = off + amp * sin(2*PI*(cyc*u + ph))  ("w":"p" = one pulse sin(PI*u)).
const PI = Math.PI;
const B = (name, parent, position) => ({ name, parent, position });
const S = (id, cat, bone, pos, o = {}) => Object.assign({ id, cat, bone, pos }, o);
const A = (b, k, a, amp, o = {}) => Object.assign({ b, k, a, amp }, o);   // k: 'r' rotation / 'p' position
const mir = (s) => s;

function pair(f) { return [f('L', 1), f('R', -1)]; }

/* ---------------- 01 Humanoid ---------------- */
const humanoid = {
  id: 'humanoid', name: 'Humanoid', sub: '二足歩行', order: 1,
  bones: [
    B('Root', null, [0, 0, 0]), B('Hips', 'Root', [0, 0.88, 0]), B('Spine', 'Hips', [0, 1.0, 0]),
    B('Neck', 'Spine', [0, 1.5, 0]), B('Head', 'Neck', [0, 1.58, 0]),
    B('ArmL', 'Spine', [0.44, 1.42, 0]), B('ArmR', 'Spine', [-0.44, 1.42, 0]),
    B('LegL', 'Hips', [0.2, 0.9, 0]), B('LegR', 'Hips', [-0.2, 0.9, 0]),
    B('Tail', 'Hips', [0, 0.85, -0.25]),
    B('WingL', 'Spine', [0.18, 1.42, -0.3]), B('WingR', 'Spine', [-0.18, 1.42, -0.3]),
  ],
  slots: [
    S('torso', 'torso', 'Spine', [0, 1.02, 0], { scale: 1.05 }),
    S('neck', 'neck', 'Neck', [0, 1.5, 0], { scale: [1, 0.15, 1] }),
    S('head', 'head', 'Head', [0, 1.56, 0], { scale: 0.62 }),
    S('armL', 'arm', 'ArmL', [0.44, 1.42, 0], { scale: 0.9 }), S('armR', 'arm', 'ArmR', [-0.44, 1.42, 0], { scale: 0.9 }),
    S('legL', 'leg', 'LegL', [0.2, 0.9, 0], { scale: [1, 0.9, 1] }), S('legR', 'leg', 'LegR', [-0.2, 0.9, 0], { scale: [1, 0.9, 1] }),
    S('wingL', 'wing', 'WingL', [0.18, 1.42, -0.3], { rot: [0, 0.35, 0.45], scale: 0.95 }),
    S('wingR', 'wing', 'WingR', [-0.18, 1.42, -0.3], { rot: [0, -0.35, -0.45], scale: 0.95, flip: true }),
    S('tail', 'tail', 'Tail', [0, 0.85, -0.25], { rot: [0.15, 0, 0] }),
    S('horn', 'horn', null, null, { on: 'head', anchor: 'crown' }),
    S('fang', 'fang', null, null, { on: 'head', anchor: 'mouth' }),
    S('eye', 'eye', null, null, { on: 'head', anchor: 'eye' }),
    S('handClawL', 'claw', null, null, { on: 'armL', anchor: 'hand' }), S('handClawR', 'claw', null, null, { on: 'armR', anchor: 'hand' }),
    S('footClawL', 'claw', null, null, { on: 'legL', anchor: 'foot' }), S('footClawR', 'claw', null, null, { on: 'legR', anchor: 'foot' }),
    S('deco', 'deco', 'Spine', [0, 1.05, -0.37], { rot: [-PI / 2, 0, 0], scale: [1, 1, 0.9] }),
  ],
  anim: {
    idle: { duration: 3, motions: [
      A('Hips', 'p', 'y', 0.015, { cyc: 2 }), A('Spine', 'r', 'x', 0.03, { cyc: 2, ph: 0.1 }), A('Neck', 'r', 'x', 0.03, { cyc: 2, ph: 0.3 }),
      A('Head', 'r', 'y', 0.14), A('ArmL', 'r', 'z', 0.05, { cyc: 2, ph: 0.2 }), A('ArmR', 'r', 'z', -0.05, { cyc: 2, ph: 0.2 }),
      A('Tail', 'r', 'y', 0.22, { ph: 0.25 }), A('WingL', 'r', 'z', 0.08, { cyc: 2, ph: 0.3 }), A('WingR', 'r', 'z', -0.08, { cyc: 2, ph: 0.3 }) ] },
    move: { duration: 0.8, motions: [
      A('Hips', 'p', 'y', 0.045, { cyc: 2 }), A('Spine', 'r', 'y', 0.12), A('Spine', 'r', 'x', 0.07, { off: 0.07 }),
      A('LegL', 'r', 'x', 0.75), A('LegR', 'r', 'x', 0.75, { ph: 0.5 }), A('ArmL', 'r', 'x', 0.6, { ph: 0.5 }), A('ArmR', 'r', 'x', 0.6),
      A('Head', 'r', 'y', -0.1), A('Tail', 'r', 'y', 0.35), A('WingL', 'r', 'z', 0.35, { cyc: 2 }), A('WingR', 'r', 'z', -0.35, { cyc: 2 }) ] },
    attack: { duration: 1, motions: [
      A('Spine', 'r', 'x', 0.45, { w: 'p' }), A('Neck', 'r', 'x', 0.3, { w: 'p' }), A('Head', 'r', 'x', 0.35, { w: 'p' }),
      A('ArmL', 'r', 'x', -2.3, { w: 'p' }), A('ArmR', 'r', 'x', -2.3, { w: 'p' }), A('Hips', 'p', 'z', 0.18, { w: 'p' }),
      A('LegL', 'r', 'x', -0.35, { w: 'p' }), A('Tail', 'r', 'y', -0.7, { w: 'p' }),
      A('WingL', 'r', 'z', 0.6, { w: 'p' }), A('WingR', 'r', 'z', -0.6, { w: 'p' }) ] },
  },
};

/* ---------------- 02 Quadruped ---------------- */
const quadruped = {
  id: 'quadruped', name: 'Quadruped', sub: '四足歩行', order: 2,
  bones: [
    B('Root', null, [0, 0, 0]), B('Spine', 'Root', [0, 0.85, 0]),
    B('Neck', 'Spine', [0, 0.95, 0.5]), B('Head', 'Neck', [0, 1.08, 0.78]),
    B('LegFL', 'Spine', [0.3, 0.8, 0.42]), B('LegFR', 'Spine', [-0.3, 0.8, 0.42]),
    B('WingL', 'Spine', [0.22, 1.12, 0.05]), B('WingR', 'Spine', [-0.22, 1.12, 0.05]),
    B('Hips', 'Spine', [0, 0.85, -0.4]),
    B('LegBL', 'Hips', [0.3, 0.8, -0.42]), B('LegBR', 'Hips', [-0.3, 0.8, -0.42]), B('Tail', 'Hips', [0, 0.9, -0.65]),
  ],
  slots: [
    S('torso', 'torso', 'Spine', [0, 0.88, 0], { rot: [PI / 2, 0, 0], scale: [1.1, 1.35, 1.05] }),
    S('neck', 'neck', 'Neck', [0, 0.95, 0.5], { rot: [1.05, 0, 0], scale: [1.2, 0.42, 1.2] }),
    S('head', 'head', 'Head', [0, 1.08, 0.78], { rot: [0.15, 0, 0], scale: 0.62 }),
    S('legFL', 'leg', 'LegFL', [0.3, 0.8, 0.42], { scale: [1, 0.8, 1] }), S('legFR', 'leg', 'LegFR', [-0.3, 0.8, 0.42], { scale: [1, 0.8, 1] }),
    S('legBL', 'leg', 'LegBL', [0.3, 0.8, -0.42], { scale: [1, 0.8, 1] }), S('legBR', 'leg', 'LegBR', [-0.3, 0.8, -0.42], { scale: [1, 0.8, 1] }),
    S('wingL', 'wing', 'WingL', [0.22, 1.12, 0.05], { rot: [0, 0.3, 0.4], scale: 0.95 }),
    S('wingR', 'wing', 'WingR', [-0.22, 1.12, 0.05], { rot: [0, -0.3, -0.4], scale: 0.95, flip: true }),
    S('tail', 'tail', 'Tail', [0, 0.9, -0.65], { rot: [0.25, 0, 0] }),
    S('horn', 'horn', null, null, { on: 'head', anchor: 'crown' }),
    S('fang', 'fang', null, null, { on: 'head', anchor: 'mouth' }),
    S('eye', 'eye', null, null, { on: 'head', anchor: 'eye' }),
    S('clawFL', 'claw', null, null, { on: 'legFL', anchor: 'foot' }), S('clawFR', 'claw', null, null, { on: 'legFR', anchor: 'foot' }),
    S('clawBL', 'claw', null, null, { on: 'legBL', anchor: 'foot' }), S('clawBR', 'claw', null, null, { on: 'legBR', anchor: 'foot' }),
    S('deco', 'deco', 'Spine', [0, 1.2, 0], { scale: [1, 1, 1.2] }),
  ],
  anim: {
    idle: { duration: 3, motions: [
      A('Spine', 'r', 'x', 0.02, { cyc: 2 }), A('Neck', 'r', 'x', 0.05, { cyc: 2, ph: 0.2 }), A('Head', 'r', 'y', 0.18),
      A('Tail', 'r', 'y', 0.3, { ph: 0.2 }), A('WingL', 'r', 'z', 0.08, { cyc: 2 }), A('WingR', 'r', 'z', -0.08, { cyc: 2 }) ] },
    move: { duration: 0.9, motions: [
      A('LegFL', 'r', 'x', 0.65), A('LegBR', 'r', 'x', 0.65), A('LegFR', 'r', 'x', 0.65, { ph: 0.5 }), A('LegBL', 'r', 'x', 0.65, { ph: 0.5 }),
      A('Spine', 'p', 'y', 0.04, { cyc: 2 }), A('Spine', 'r', 'z', 0.05), A('Hips', 'r', 'y', 0.1), A('Head', 'r', 'y', -0.1, { ph: 0.25 }),
      A('Tail', 'r', 'y', 0.4, { ph: 0.2 }), A('WingL', 'r', 'z', 0.3, { cyc: 2 }), A('WingR', 'r', 'z', -0.3, { cyc: 2 }) ] },
    attack: { duration: 1, motions: [
      A('Spine', 'p', 'z', 0.22, { w: 'p' }), A('Spine', 'r', 'x', -0.15, { w: 'p' }), A('Neck', 'r', 'x', 0.45, { w: 'p' }), A('Head', 'r', 'x', 0.7, { w: 'p' }),
      A('LegFL', 'r', 'x', -1, { w: 'p' }), A('LegFR', 'r', 'x', -0.7, { w: 'p' }), A('Tail', 'r', 'y', -0.6, { w: 'p' }),
      A('WingL', 'r', 'z', 0.5, { w: 'p' }), A('WingR', 'r', 'z', -0.5, { w: 'p' }) ] },
  },
};

/* ---------------- 03 Insect ---------------- */
const legsOf = [['L1', 0.22], ['L2', 0.02], ['L3', -0.2]];
const insect = {
  id: 'insect', name: 'Insect', sub: '多脚歩行', order: 3,
  bones: [
    B('Root', null, [0, 0, 0]), B('Spine', 'Root', [0, 0.68, 0.15]),
    B('Neck', 'Spine', [0, 0.7, 0.5]), B('Head', 'Neck', [0, 0.64, 0.6]),
    B('Abdomen', 'Spine', [0, 0.66, -0.4]), B('Tail', 'Abdomen', [0, 0.6, -1.2]),
    B('ArmL', 'Spine', [0.2, 0.8, 0.5]), B('ArmR', 'Spine', [-0.2, 0.8, 0.5]),
    B('WingL', 'Spine', [0.1, 0.95, 0]), B('WingR', 'Spine', [-0.1, 0.95, 0]),
    ...legsOf.flatMap(([n, z]) => [B('Leg' + n + 'L', 'Spine', [0.22, 0.62, z]), B('Leg' + n + 'R', 'Spine', [-0.22, 0.62, z])]),
  ],
  slots: [
    S('torso', 'torso', 'Spine', [0, 0.68, 0.15], { rot: [PI / 2, 0, 0], scale: [0.8, 0.85, 0.8] }),
    S('abdomen', 'torso', 'Abdomen', [0, 0.66, -0.55], { rot: [PI / 2, 0, 0], scale: [1.05, 1.25, 1.05] }),
    S('neck', 'neck', 'Neck', [0, 0.7, 0.5], { rot: [0.6, 0, 0], scale: [1, 0.2, 1] }),
    S('head', 'head', 'Head', [0, 0.64, 0.6], { scale: 0.5 }),
    ...legsOf.flatMap(([n, z]) => [
      S('leg' + n + 'L', 'leg', 'Leg' + n + 'L', [0.22, 0.62, z], { rot: [0, 0, 0.85], scale: [0.9, 0.95, 0.9] }),
      S('leg' + n + 'R', 'leg', 'Leg' + n + 'R', [-0.22, 0.62, z], { rot: [0, 0, -0.85], scale: [0.9, 0.95, 0.9] }),
    ]),
    S('armL', 'arm', 'ArmL', [0.2, 0.8, 0.5], { rot: [-0.5, 0, 0.2], scale: 0.75 }), S('armR', 'arm', 'ArmR', [-0.2, 0.8, 0.5], { rot: [-0.5, 0, -0.2], scale: 0.75 }),
    S('wingL', 'wing', 'WingL', [0.1, 0.95, 0], { rot: [0, 0.2, 0.35], scale: 0.95 }),
    S('wingR', 'wing', 'WingR', [-0.1, 0.95, 0], { rot: [0, -0.2, -0.35], scale: 0.95, flip: true }),
    S('tail', 'tail', 'Tail', [0, 0.6, -1.2], { rot: [0.5, 0, 0], scale: 0.55 }),
    S('horn', 'horn', null, null, { on: 'head', anchor: 'crown' }),
    S('fang', 'fang', null, null, { on: 'head', anchor: 'mouth' }),
    S('eye', 'eye', null, null, { on: 'head', anchor: 'eye' }),
    S('handClawL', 'claw', null, null, { on: 'armL', anchor: 'hand' }), S('handClawR', 'claw', null, null, { on: 'armR', anchor: 'hand' }),
    S('deco', 'deco', 'Spine', [0, 1.0, -0.2], { scale: [1, 1, 1.9] }),
  ],
  anim: {
    idle: { duration: 2.4, motions: [
      A('Head', 'r', 'y', 0.22, { cyc: 2 }), A('Head', 'r', 'x', 0.06, { cyc: 3, ph: 0.2 }), A('Abdomen', 'r', 'x', 0.05, { cyc: 2 }), A('Tail', 'r', 'x', 0.15, { cyc: 2, ph: 0.2 }),
      A('ArmL', 'r', 'x', 0.12, { cyc: 2 }), A('ArmR', 'r', 'x', 0.12, { cyc: 2, ph: 0.5 }),
      A('WingL', 'r', 'z', 0.12, { cyc: 4 }), A('WingR', 'r', 'z', -0.12, { cyc: 4 }) ] },
    move: { duration: 0.7, motions: [
      ...legsOf.flatMap(([n], i) => [
        A('Leg' + n + 'L', 'r', 'x', 0.5, { ph: i % 2 ? 0.5 : 0 }), A('Leg' + n + 'R', 'r', 'x', 0.5, { ph: i % 2 ? 0 : 0.5 }) ]),
      A('Spine', 'p', 'y', 0.025, { cyc: 2 }), A('Abdomen', 'r', 'y', 0.12), A('Head', 'r', 'y', -0.12), A('Tail', 'r', 'y', 0.2),
      A('ArmL', 'r', 'x', 0.2, { cyc: 2 }), A('ArmR', 'r', 'x', 0.2, { cyc: 2, ph: 0.5 }),
      A('WingL', 'r', 'z', 0.4, { cyc: 6 }), A('WingR', 'r', 'z', -0.4, { cyc: 6 }) ] },
    attack: { duration: 0.9, motions: [
      A('ArmL', 'r', 'x', -1.7, { w: 'p' }), A('ArmR', 'r', 'x', -1.7, { w: 'p' }), A('Head', 'r', 'x', 0.35, { w: 'p' }),
      A('Abdomen', 'r', 'x', -0.35, { w: 'p' }), A('Tail', 'r', 'x', -0.6, { w: 'p' }), A('Spine', 'p', 'z', 0.15, { w: 'p' }),
      A('WingL', 'r', 'z', 0.7, { w: 'p' }), A('WingR', 'r', 'z', -0.7, { w: 'p' }) ] },
  },
};

/* ---------------- 04 Serpentine ---------------- */
const SEG = 7, segZ = i => 0.5 - i * 0.38, segS = [1.0, 1.1, 1.1, 1.0, 0.85, 0.65, 0.45];
const segs = [...Array(SEG).keys()];
const serpentine = {
  id: 'serpentine', name: 'Serpentine', sub: '蛇型・連続胴体', order: 4,
  bones: [
    B('Root', null, [0, 0, 0]),
    ...segs.map(i => B('S' + i, i ? 'S' + (i - 1) : 'Root', [0, 0.38, segZ(i)])),
    B('Head', 'S0', [0, 0.12, 0.78]),
    B('WingL', 'S1', [0.2, 0.62, segZ(1)]), B('WingR', 'S1', [-0.2, 0.62, segZ(1)]),
    B('Tail', 'S' + (SEG - 1), [0, 0.35, -1.95]),
  ],
  slots: [
    ...segs.map(i => S('seg' + i, 'torso', 'S' + i, [0, 0.38, segZ(i)], { rot: [PI / 2, 0, 0], scale: [segS[i], 0.5, segS[i]] })),
    S('head', 'head', 'Head', [0, 0.12, 0.78], { scale: 0.8 }),
    S('wingL', 'wing', 'WingL', [0.2, 0.62, segZ(1)], { rot: [0, 0.3, 0.4], scale: 1.0 }),
    S('wingR', 'wing', 'WingR', [-0.2, 0.62, segZ(1)], { rot: [0, -0.3, -0.4], scale: 1.0, flip: true }),
    S('tail', 'tail', 'Tail', [0, 0.35, -1.95], { rot: [0.15, 0, 0], scale: 0.8 }),
    S('horn', 'horn', null, null, { on: 'head', anchor: 'crown' }),
    S('fang', 'fang', null, null, { on: 'head', anchor: 'mouth' }),
    S('eye', 'eye', null, null, { on: 'head', anchor: 'eye' }),
    ...[1, 3, 5].map(i => S('deco' + i, 'deco', 'S' + i, [0, 0.38 + 0.34 * segS[i], segZ(i)], { scale: [0.9, 0.9, 0.5] })),
  ],
  anim: {
    idle: { duration: 3, motions: [
      ...segs.map(i => A('S' + i, 'r', 'y', 0.1, { ph: -i * 0.09 })), A('Head', 'r', 'y', 0.1, { ph: 0.3 }), A('Head', 'r', 'x', 0.04, { cyc: 2 }),
      A('WingL', 'r', 'z', 0.1, { cyc: 2 }), A('WingR', 'r', 'z', -0.1, { cyc: 2 }) ] },
    move: { duration: 1.2, motions: [
      ...segs.map(i => A('S' + i, 'r', 'y', 0.34, { cyc: 1, ph: -i * 0.11 })), A('Head', 'r', 'y', -0.2, { ph: 0.3 }),
      A('WingL', 'r', 'z', 0.3, { cyc: 2 }), A('WingR', 'r', 'z', -0.3, { cyc: 2 }) ] },
    attack: { duration: 1, motions: [
      ...segs.slice(0, 4).map(i => A('S' + i, 'r', 'x', -0.3, { w: 'p' })), A('Head', 'r', 'x', 0.9, { w: 'p' }),
      ...segs.slice(4).map(i => A('S' + i, 'r', 'y', 0.4, { w: 'p' })), A('Tail', 'r', 'y', 0.6, { w: 'p' }),
      A('WingL', 'r', 'z', 0.6, { w: 'p' }), A('WingR', 'r', 'z', -0.6, { w: 'p' }) ] },
  },
};

export const RIGS = [humanoid, quadruped, insect, serpentine];
