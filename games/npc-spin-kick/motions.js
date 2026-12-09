// NPC SPIN KICK - hand-set keyframes (5 to 8 per motion) for the NPC GENERATOR rig.
// Every bone rests at identity rotation with world-aligned axes (model faces +Z, its left is +X), so a key is a set of
// euler offsets [x, y, z] per bone and 'hips' is an offset of the Hips position in metres. Bones a key leaves out rest.
//   legs / arms: x < 0 swings forward, x > 0 backward; on shins x > 0 bends the knee; forearm x < 0 bends the elbow.
//   left limbs: z > 0 lifts outward; right limbs: z < 0 lifts outward. Spine / chest: x > 0 leans forward,
//   z < 0 leans to the model's left. Hips y < 0 turns the body to its right (clockwise seen from above).
export function makeClips(THREE, hipsRest) {
  const BONES = ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm',
    'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];
  const q = e => new THREE.Quaternion().setFromEuler(new THREE.Euler(e[0], e[1], e[2], 'XYZ')).toArray();
  function clip(name, keys) {
    if (keys.length < 5 || keys.length > 8) throw new Error(name + ': ' + keys.length + ' keys');
    const times = keys.map(k => k[0]), tracks = [];
    for (const b of BONES) tracks.push(new THREE.QuaternionKeyframeTrack(b + '.quaternion', times, keys.flatMap(k => q(k[1][b] || [0, 0, 0]))));
    tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, keys.flatMap(k => { const o = k[1].hips || [0, 0, 0]; return [hipsRest[0] + o[0], hipsRest[1] + o[1], hipsRest[2] + o[2]]; })));
    return new THREE.AnimationClip(name, times[times.length - 1], tracks);
  }
  const add = (a, b) => { const o = { ...a }; for (const k in b) o[k] = (a[k] || [0, 0, 0]).map((v, i) => v + b[k][i]); return o; };

  /* ---------- fighting stance: left foot forward, guard up, body turned a little to its right ---------- */
  const YAW = -0.6;
  const STANCE = {
    hips: [0, -0.05, 0], Hips: [0, YAW, 0],
    Spine: [0.05, 0.1, 0], Chest: [0.05, 0.15, 0], Neck: [0, 0.2, 0], Head: [-0.05, 0.3, 0],
    LeftArm: [-0.95, 0, 0.25], LeftForeArm: [-1.5, 0, 0], LeftHand: [0, 0, 0.15],
    RightArm: [-0.7, 0, -0.35], RightForeArm: [-2.0, 0, 0], RightHand: [0, 0, -0.15],
    LeftUpLeg: [-0.4, 0.15, 0.08], LeftLeg: [0.45, 0, 0], LeftFoot: [-0.05, 0, 0],
    RightUpLeg: [0.3, 0.2, -0.12], RightLeg: [0.35, 0, 0], RightFoot: [0.2, 0, 0],
  };
  const bounce = (d, s) => add(STANCE, { hips: [0, -0.012 * d, 0], Spine: [0.02 * d, 0, 0], Chest: [0, 0.03 * s, 0], LeftForeArm: [-0.05 * d, 0, 0], RightForeArm: [0.05 * d, 0, 0], LeftLeg: [0.05 * d, 0, 0], RightLeg: [0.05 * d, 0, 0], LeftUpLeg: [-0.03 * d, 0, 0], RightUpLeg: [-0.02 * d, 0, 0] });
  const stance = clip('Stance', [[0, bounce(0, 0)], [0.4, bounce(1, 1)], [0.8, bounce(0, 0)], [1.2, bounce(1, -1)], [1.6, bounce(0, 0)]]);

  /* ---------- spinning kick (after the reference video): a full turn to the right on the left foot,
     the right leg chambers, whips round high while the body leans away, sweeps through and lands back in stance ---------- */
  const GUARD_TIGHT = { LeftArm: [-0.8, 0, 0.15], LeftForeArm: [-2.0, 0, 0], RightArm: [-0.8, 0, -0.15], RightForeArm: [-2.1, 0, 0] };
  const spin = clip('SpinKick', [
    [0.0, STANCE],
    // 1 wind-up: pivot on the front foot, sink, look over the right shoulder
    [0.22, { ...GUARD_TIGHT, hips: [0, -0.08, 0], Hips: [0, -1.6, 0], Spine: [0.15, -0.15, 0], Chest: [0.1, -0.2, 0], Neck: [0, 0.45, 0], Head: [0, 0.6, 0],
      LeftUpLeg: [-0.25, 0.2, 0.05], LeftLeg: [0.5, 0, 0], LeftFoot: [-0.15, 0, 0],
      RightUpLeg: [0.45, 0, -0.15], RightLeg: [0.6, 0, 0], RightFoot: [0.35, 0, 0] }],
    // 2 chamber: back to the target, right knee up, head already whipped round to spot the target
    [0.42, { ...GUARD_TIGHT, hips: [0, -0.04, 0], Hips: [0, -3.0, -0.12], Spine: [0.2, -0.2, -0.1], Chest: [0.15, -0.2, -0.1], Neck: [0, -0.45, 0], Head: [0.05, -0.55, 0.1],
      LeftUpLeg: [-0.1, 0, 0.12], LeftLeg: [0.25, 0, 0], LeftFoot: [-0.05, 0, 0],
      RightUpLeg: [-1.3, 0, -0.55], RightLeg: [1.9, 0, 0], RightFoot: [0.5, 0, 0] }],
    // 3 impact: the leg snaps out high to the side, the body leans far away from it, arms swing out for balance
    [0.6, { hips: [0, 0.0, 0], Hips: [0, -4.55, -0.5], Spine: [0.35, -0.1, -0.35], Chest: [0.25, -0.1, -0.3], Neck: [-0.15, -0.5, 0.2], Head: [-0.2, -0.6, 0.25],
      LeftArm: [-0.3, 0, 0.9], LeftForeArm: [-1.2, 0, 0], RightArm: [-0.6, 0, -0.6], RightForeArm: [-1.7, 0, 0],
      LeftUpLeg: [-0.05, 0, 0.4], LeftLeg: [0.12, 0, 0], LeftFoot: [0, 0, -0.3],
      RightUpLeg: [-0.2, 0, -1.7], RightLeg: [0.08, 0, 0], RightFoot: [0.35, 0, 0] }],
    // 4 follow-through: the leg sweeps on round and drops, the body starts to come upright
    [0.85, { hips: [0, -0.03, 0], Hips: [0, -5.4, -0.25], Spine: [0.25, -0.1, -0.2], Chest: [0.2, -0.1, -0.15], Neck: [0, -0.35, 0.1], Head: [-0.05, -0.45, 0.1],
      LeftArm: [-0.5, 0, 0.6], LeftForeArm: [-1.5, 0, 0], RightArm: [-0.7, 0, -0.4], RightForeArm: [-1.9, 0, 0],
      LeftUpLeg: [-0.1, 0, 0.25], LeftLeg: [0.3, 0, 0], LeftFoot: [0, 0, -0.2],
      RightUpLeg: [0.15, 0, -0.75], RightLeg: [0.9, 0, 0], RightFoot: [0.3, 0, 0] }],
    // 5 landing: the right foot comes down behind, knees soak it up, guard coming back
    [1.12, { ...GUARD_TIGHT, hips: [0, -0.09, 0], Hips: [0, -6.1, 0], Spine: [0.15, 0, 0], Chest: [0.1, 0.05, 0], Neck: [0, 0.0, 0], Head: [0, 0.05, 0],
      LeftUpLeg: [-0.45, 0, 0.08], LeftLeg: [0.65, 0, 0], LeftFoot: [-0.15, 0, 0],
      RightUpLeg: [0.35, 0.1, -0.2], RightLeg: [0.55, 0, 0], RightFoot: [0.25, 0, 0] }],
    // 6 back in stance (one full turn later)
    [1.5, { ...STANCE, Hips: [0, YAW - Math.PI * 2, 0] }],
  ]);
  return { stance, spin };
}
