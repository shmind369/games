// ZOMBIE HIT - every motion of the zombie, as hand-set keyframes (5 to 8 keys per motion).
// Bones rest at identity rotation in the (hunched) bind pose, so each key is a set of euler offsets [x, y, z]
// per bone; 'hips' is an offset of the Hips position in metres. Bones a key leaves out are at rest.
//   x < 0 swings a limb forward, x > 0 backward; on the spine x > 0 leans forward.
//   Arm z > 0 lifts the left arm outward (the right arm needs z < 0).
export function makeClips(THREE, hipsRest) {
  const BONES = ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm',
    'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];
  const q = e => new THREE.Quaternion().setFromEuler(new THREE.Euler(e[0], e[1], e[2], 'XYZ')).toArray();
  // keys: [[time, pose], ...]; every bone gets a track so a motion always fully defines the pose
  function clip(name, keys) {
    if (keys.length < 5 || keys.length > 8) throw new Error(name + ': ' + keys.length + ' keys');
    const times = keys.map(k => k[0]), tracks = [];
    for (const b of BONES) tracks.push(new THREE.QuaternionKeyframeTrack(b + '.quaternion', times, keys.flatMap(k => q(k[1][b] || [0, 0, 0]))));
    tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, keys.flatMap(k => { const o = k[1].hips || [0, 0, 0]; return [hipsRest[0] + o[0], hipsRest[1] + o[1], hipsRest[2] + o[2]]; })));
    return new THREE.AnimationClip(name, times[times.length - 1], tracks);
  }
  const scale = (pose, w) => { const o = {}; for (const b in pose) o[b] = pose[b].map(v => v * w); return o; };
  const mix = (a, b, t) => { const o = {}; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const x = a[k] || [0, 0, 0], y = b[k] || [0, 0, 0]; o[k] = x.map((v, i) => v + (y[i] - v) * t); } return o; };
  const side = (s, L, R) => (s > 0 ? L : R);

  /* ---------- Idle: swaying on the spot (4 s loop, 5 keys) ---------- */
  const idleK = (sx, br) => ({
    hips: [0.008 * sx, -0.006 + 0.004 * br, 0], Hips: [0, 0.03 * sx, 0.025 * sx],
    Spine: [0.03 * br, 0, -0.03 * sx], Chest: [0.03 + 0.03 * br, 0, -0.02 * sx],
    Neck: [0.04 * br, 0, 0.05 * sx], Head: [0.05 * br, 0.08 * sx, 0.12 * sx],
    LeftArm: [-0.06 * sx, 0, 0.03], RightArm: [0.06 * sx, 0, -0.03],
    LeftForeArm: [-0.08 - 0.05 * sx, 0, 0], RightForeArm: [-0.08 + 0.05 * sx, 0, 0],
    LeftHand: [0.08 * br, 0, 0], RightHand: [-0.08 * br, 0, 0],
    LeftUpLeg: [0, 0, -0.025 * sx], RightUpLeg: [0, 0, -0.025 * sx], LeftFoot: [0, 0, 0.025 * sx], RightFoot: [0, 0, 0.025 * sx],
  });
  const idle = clip('Idle', [[0, idleK(0, 1)], [1, idleK(1, 0)], [2, idleK(0, -1)], [3, idleK(-1, 0)], [4, idleK(0, 1)]]);

  /* ---------- Walk: shambling, the right leg drags, arms reach forward (2.4 s loop, 7 keys) ---------- */
  const walkK = a => {
    const s = Math.sin, c = Math.cos, l = s(a), r = s(a + Math.PI);
    return {
      hips: [0.025 * s(a), -0.01 + 0.012 * Math.abs(c(a)), 0], Hips: [0, 0.1 * s(a), 0.05 * s(a)],
      Spine: [0.05, -0.06 * s(a), -0.04 * s(a)], Chest: [0.04, -0.06 * s(a), -0.03 * s(a)],
      Neck: [0.03, 0, 0.05 * s(a)], Head: [-0.05, 0, 0.15 + 0.08 * s(a + 0.5)],
      LeftArm: [-0.75 + 0.12 * r, 0, 0.05], RightArm: [-0.6 + 0.12 * l, 0, -0.05],
      LeftForeArm: [0.25 - 0.1 * s(a + 1), 0, 0], RightForeArm: [0.2 - 0.1 * s(a), 0, 0],
      LeftHand: [0.25, 0, 0], RightHand: [0.3, 0, 0],
      LeftUpLeg: [-0.45 * l, 0, 0], RightUpLeg: [-0.22 * r, 0, 0],
      LeftLeg: [0.45 * Math.max(0, c(a + 0.4)) - 0.05, 0, 0], RightLeg: [0.15 * Math.max(0, c(a + Math.PI + 0.4)), 0, 0],
      LeftFoot: [-0.12 * Math.max(0, -l), 0, 0], RightFoot: [0.1, 0, 0],
    };
  };
  const walk = clip('Walk', [0, 1, 2, 3, 4, 5, 6].map(k => [Math.round(k * 400) / 1000, walkK(k / 6 * Math.PI * 2)]));

  /* ---------- hit reactions (played once, layered on top of Walk / Idle) ---------- */
  const HEAD = { Spine: [-0.32, 0, 0], Chest: [-0.4, 0, 0], Neck: [-0.35, 0, 0], Head: [-0.7, 0, 0.15],
    LeftArm: [0.35, 0, 0.3], RightArm: [0.35, 0, -0.3], LeftForeArm: [-0.25, 0, 0], RightForeArm: [-0.25, 0, 0],
    LeftUpLeg: [0.15, 0, 0], RightUpLeg: [0.15, 0, 0], hips: [0, -0.02, -0.05] };
  const hitHead = clip('HitHead', [[0, {}], [0.1, scale(HEAD, 1.1)], [0.25, HEAD], [0.6, scale(HEAD, 0.9)], [0.95, scale(HEAD, 0.35)], [1.3, {}]]);

  const ARM = s => ({ Hips: [0, -s * 0.25, 0], Spine: [-0.08, -s * 0.38, s * 0.07], Chest: [-0.1, -s * 0.45, s * 0.12], Neck: [0, s * 0.2, -s * 0.05], Head: [-0.05, s * 0.25, -s * 0.12],
    [side(s, 'LeftShoulder', 'RightShoulder')]: [0.25, 0, s * 0.2], [side(s, 'LeftArm', 'RightArm')]: [0.75, 0, s * 0.25], [side(s, 'LeftForeArm', 'RightForeArm')]: [-0.35, 0, 0],
    [side(s, 'RightArm', 'LeftArm')]: [-0.3, 0, s * 0.12], hips: [0, -0.01, -0.03] });
  const hitArm = s => clip(side(s, 'HitArmL', 'HitArmR'), [[0, {}], [0.1, ARM(s)], [0.35, scale(ARM(s), 0.95)], [0.65, scale(ARM(s), 0.4)], [1.0, {}]]);

  const BODY = { Spine: [-0.18, 0, 0], Chest: [-0.24, 0, 0], Neck: [0.12, 0, 0], Head: [0.15, 0, 0], LeftArm: [0.25, 0, 0.15], RightArm: [0.25, 0, -0.15] };
  const hitBody = clip('HitBody', [[0, {}], [0.07, BODY], [0.16, scale(BODY, 0.8)], [0.3, scale(BODY, 0.3)], [0.5, {}]]);

  // kneel on the hit side, stay down, get back up (6 keys)
  const KNEEL = s => {
    const H = side(s, 'Left', 'Right'), O = side(s, 'Right', 'Left');
    return { [H + 'UpLeg']: [0.25, 0, 0], [H + 'Leg']: [1.25, 0, 0], [H + 'Foot']: [0.5, 0, 0],
      [O + 'UpLeg']: [-0.95, 0, 0], [O + 'Leg']: [0.75, 0, 0], [O + 'Foot']: [0.25, 0, 0],
      Spine: [0.12, 0, 0], Chest: [0.1, 0, 0], Neck: [-0.15, 0, 0], Head: [-0.2, 0, s * 0.1],
      LeftArm: [-0.25, 0, 0.1], RightArm: [-0.25, 0, -0.1], hips: [0, -0.33, 0.04] };
  };
  const BUCKLE = s => mix(scale(KNEEL(s), 0.5), { Spine: [0.3, 0, 0], Chest: [0.2, 0, 0], Head: [0.2, 0, 0] }, 0.4);
  const RISE = s => mix(scale(KNEEL(s), 0.45), { Spine: [0.35, 0, 0], Chest: [0.25, 0, 0], LeftArm: [-0.4, 0, 0.1], RightArm: [-0.4, 0, -0.1] }, 0.4);
  const kneel = s => clip(side(s, 'KneelL', 'KneelR'), [[0, {}], [0.15, BUCKLE(s)], [0.32, KNEEL(s)],
    [1.7, mix(KNEEL(s), { Head: [0.1, 0, -s * 0.1] }, 0.5)], [2.1, RISE(s)], [2.6, {}]]);

  /* ---------- Attack: rear up, lunge with both arms, grab and bite (1.6 s, 6 keys) ---------- */
  const WIND = { Spine: [-0.15, 0, 0], Chest: [-0.18, 0, 0], Neck: [-0.1, 0, 0], Head: [-0.25, 0, 0],
    LeftArm: [-1.7, 0, 0.35], RightArm: [-1.7, 0, -0.35], LeftForeArm: [-0.5, 0, 0], RightForeArm: [-0.5, 0, 0],
    LeftHand: [-0.3, 0, 0], RightHand: [-0.3, 0, 0], LeftUpLeg: [0.1, 0, 0], RightUpLeg: [0.1, 0, 0], hips: [0, 0.01, -0.05] };
  const LUNGE = { Spine: [0.18, 0, 0], Chest: [0.15, 0, 0], Neck: [0.05, 0, 0], Head: [-0.1, 0, 0],
    LeftArm: [-1.35, 0, -0.05], RightArm: [-1.35, 0, 0.05], LeftForeArm: [-0.2, 0, 0], RightForeArm: [-0.2, 0, 0],
    LeftHand: [0.35, 0, 0], RightHand: [0.35, 0, 0],
    LeftUpLeg: [-0.4, 0, 0], LeftLeg: [0.35, 0, 0], RightUpLeg: [0.3, 0, 0], RightLeg: [0.1, 0, 0], RightFoot: [-0.25, 0, 0], hips: [0, -0.04, 0.2] };
  const GRAB = mix(LUNGE, { LeftArm: [-1.2, 0, -0.3], RightArm: [-1.2, 0, 0.3], LeftForeArm: [-0.75, 0, 0], RightForeArm: [-0.75, 0, 0],
    Head: [0.3, 0, 0.12], Neck: [0.18, 0, 0], LeftHand: [0.6, 0, 0], RightHand: [0.6, 0, 0] }, 1);
  const attack = clip('Attack', [[0, {}], [0.35, WIND], [0.55, LUNGE], [0.75, GRAB], [1.05, mix(GRAB, LUNGE, 0.4)], [1.6, {}]]);

  return [idle, walk, hitHead, hitArm(1), hitArm(-1), hitBody, kneel(1), kneel(-1), attack];
}
// moment in the Attack clip when the bite lands (seconds)
export const ATTACK_HIT_TIME = 0.72;
