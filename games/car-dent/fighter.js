// 空手ガール(GiGirl)が車を攻撃する。突きと蹴りは「破球道場 空手ガール版」と同じモーションと速さ
// ・モーションは assets/motions/*.json(モーションエディタの形式)。突きは左、蹴りは右の技で、反対側は左右反転して作る
// ・ファイルの技は「横」へ打つので、技の間だけ体の向きを90度回して、打つ先を車のほうへ合わせる
// ・当たる瞬間に手足の先が車の表面へ届くよう、技ごとに体を前後へ送る
import * as THREE from "three";
import { GLTFLoader } from "./vendor/loaders/GLTFLoader.js";

// 技の時間(秒)。破球道場と同じ
const HIT_AT = 0.068; // ここで手足が伸び切る(振りかぶりの速さをこれに合わせる)
const HIT_END = 0.184; // ここまで伸ばしたまま。そのあとはファイルの速さで戻る

// side: ファイルがどちら側の技か(1 = 右の手足、-1 = 左)  hit: 伸び切るキーのフレーム
// y: 当てる高さ(m)  z: 当てる所の左右のずれ(m)。無ければファイルのまま
// yMin: 当てる所が無いとき(ボンネットの上や割れた窓)に、狙いを下げてよい高さ  power: 車へのダメージ
const MOVES = {
  punch: { file: "punch", side: -1, hit: 6, kick: false, y: 0.95, yMin: 0.72, power: 1.5 },
  low: { file: "lowkick", side: 1, hit: 3, kick: true, y: 0.45, yMin: 0.25, z: 0.21, power: 2 },
  high: { file: "highkick", side: 1, hit: 4, kick: true, y: 1.02, yMin: 0.6, z: 0.21, power: 3 },
};
const ATTACKS = {
  punchL: { label: "左 突き", move: "punch", side: -1 },
  lowL: { label: "左 下段", move: "low", side: -1 },
  highL: { label: "左 上段", move: "high", side: -1 },
  punchR: { label: "右 突き", move: "punch", side: 1 },
  lowR: { label: "右 下段", move: "low", side: 1 },
  highR: { label: "右 上段", move: "high", side: 1 },
};
const STAND = 0.74; // 車の表面から立つ位置までの距離(m)
const LOOK = 0.75; // 立つ距離より、どれだけ奥の面までねらうか(m)
const FAR = 1.2; // 体を前へ送る上限(m)
const DIG = 0.03; // 当たる瞬間に、手足の先が車へめり込む深さ(m)
const OUTLINE = 0.0024; // 輪郭線の太さ(m)
const OUTLINES = { Skin: 0x5a2f22, Hair: 0x140a08, Gi_Jacket: 0x33302f, Gi_Pants: 0x33302f, Belt: 0x050505 };

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const { clamp, smoothstep } = THREE.MathUtils;
const swap = (name) => name.replace(/^(Left|Right)/, (m) => (m === "Left" ? "Right" : "Left"));

function outlineMaterial(color, scale) {
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <begin_vertex>", `vec3 transformed = position + normalize(normal) * ${OUTLINE.toFixed(5)};`)
      // 少し奥へずらし、布の折り目の中に黒い線が出ないようにする
      .replace("#include <project_vertex>", `#include <project_vertex>\nmvPosition.z -= ${(0.015 * scale).toFixed(5)};\ngl_Position = projectionMatrix * mvPosition;`);
  };
  return mat;
}

export async function createFighter({ scene, strike, cast, scale = 0.22, onHit }) {
  const loadMotion = async (n) => {
    const res = await fetch(`./assets/motions/${n}.json`);
    if (!res.ok) throw new Error(`${n}.json: ${res.status}`);
    return res.json();
  };
  const [gltf, idleFile, ...files] = await Promise.all([
    new GLTFLoader().loadAsync("./assets/karate_girl.glb"),
    loadMotion("idle"),
    ...Object.values(MOVES).map((m) => loadMotion(m.file)),
  ]);
  const model = gltf.scene;
  const root = new THREE.Group(); // 位置と、車のほうを向く向き(+z が正面)
  const turner = new THREE.Group(); // 技の間の、体の向きと前後の送り
  root.add(turner);
  turner.add(model);

  // ---- 見た目 ----
  let face = null;
  const giMats = [], meshes = [];
  model.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
  for (const mesh of meshes) {
    const name = mesh.material.name;
    mesh.frustumCulled = false;
    if (name === "Face") { face = mesh; mesh.renderOrder = 1; continue; }
    if (name.startsWith("Gi_")) giMats.push(mesh.material);
    const line = new THREE.SkinnedMesh(mesh.geometry, outlineMaterial(OUTLINES[name] ?? 0, scale));
    line.bind(mesh.skeleton, mesh.bindMatrix);
    line.frustumCulled = false;
    mesh.parent.add(line);
  }

  // ---- レスト姿勢(モデル空間) ----
  root.updateMatrixWorld(true);
  const bones = {}, order = []; // order: 親が先
  const rest = new Map();
  model.traverse((o) => {
    if (!o.isBone) return;
    const p = V(), q = Q();
    o.matrixWorld.decompose(p, q, V());
    bones[o.name] = o;
    order.push(o);
    rest.set(o, { p, q, lq: o.quaternion.clone() });
  });
  const swinging = /^(Pony|Belt)/; // 髪と帯は、ゆれの計算で動かす
  const posed = order.filter((b) => b !== bones.Root && !swinging.test(b.name));
  const hipsParentInv = bones.Hips.parent.matrixWorld.clone().invert();

  // モーションのキーを、ボーンのローカル回転と腰の位置にする。mirror: 左右反転する
  function motionKeys(motion, mirror) {
    return motion.keyframes.map((key) => {
      const world = new Map();
      for (const b of order) {
        const q = Q().fromArray(key.pose[b.name] ?? rest.get(b).lq.toArray()).normalize();
        world.set(b, world.has(b.parent) ? world.get(b.parent).clone().multiply(q) : q);
      }
      const facing = (b) => {
        if (b === bones.Root) return rest.get(b).q; // Rootの傾きは腰に含める
        if (!mirror) return world.get(b);
        const from = bones[swap(b.name)];
        const d = world.get(from).clone().multiply(rest.get(from).q.clone().invert());
        return d.set(d.x, -d.y, -d.z, d.w).multiply(rest.get(b).q);
      };
      const R = rest.get(bones.Root), H = rest.get(bones.Hips);
      const tilt = world.get(bones.Root).clone().multiply(R.q.clone().invert());
      const hips = H.p.clone().sub(R.p).applyQuaternion(tilt).add(R.p).add(V(...key.modelPosition));
      if (mirror) hips.x *= -1;
      return {
        time: key.time,
        hips,
        q: new Map(posed.map((b) => [b, facing(b.parent).clone().invert().multiply(facing(b))])),
      };
    });
  }
  const hipsAt = V();
  const snapshot = () => ({ hips: hipsAt.clone(), q: new Map(posed.map((b) => [b, b.quaternion.clone()])) });
  function applyPose(a, b, t) {
    for (const bone of posed) bone.quaternion.slerpQuaternions(a.q.get(bone), b.q.get(bone), t);
    hipsAt.lerpVectors(a.hips, b.hips, t);
    bones.Hips.position.copy(hipsAt).applyMatrix4(hipsParentInv);
  }
  // 手足の付け根から、モデル空間で rot だけ回す
  const _pq = Q(), _mq = Q();
  function turnLimb(bone, rot) {
    model.updateMatrixWorld(true);
    model.getWorldQuaternion(_mq);
    bone.parent.getWorldQuaternion(_pq).premultiply(_mq.invert());
    bone.quaternion.premultiply(_pq.clone().invert().multiply(rot).multiply(_pq));
  }

  // ---- 技 ----
  const attacks = {};
  const names = Object.keys(MOVES);
  for (const [id, { move, side }] of Object.entries(ATTACKS)) {
    const M = MOVES[move], file = files[names.indexOf(move)];
    const keys = motionKeys(file, side !== M.side);
    const hit = keys[file.keyframes.findIndex((k) => k.frame === M.hit)];
    const S = side > 0 ? "Right" : "Left";
    applyPose(hit, hit, 0);
    root.updateMatrixWorld(true);
    const at = (n) => bones[S + n].getWorldPosition(V());
    const limb = bones[S + (M.kick ? "UpperLeg" : "UpperArm")];
    const from = limb.getWorldPosition(V());
    const tip = M.kick ? at("Foot").lerp(at("Toe"), 0.5) : at("Middle1");
    attacks[id] = {
      id, keys, side, limb, from, power: M.power, kick: M.kick,
      hit: hit.time,
      end: keys.at(-1).time,
      y: M.y,
      yMin: M.yMin,
      arm: tip.clone().sub(from), // 付け根 → 手足の先(伸び切ったとき)
      lateral: M.z === undefined ? 0 : M.z - tip.z,
      tipZ: M.z === undefined ? tip.z : M.z,
      turnIn: keys[1].time, // 体の向きを回し終える・戻し始める時刻
      turnOut: keys.at(-2).time,
    };
  }
  // 高さ y に当てるときの、手足の先の前後(m)と、付け根から傾ける回転(手足の長さは変えない)
  function aimAt(a, y) {
    const dy = y - a.from.y;
    const x = Math.sqrt(Math.max(0, a.arm.lengthSq() - a.arm.z ** 2 - dy ** 2)) * a.side;
    return {
      y,
      reach: (a.from.x + x) * a.side,
      aim: Q().setFromUnitVectors(a.arm.clone().normalize(), V(x, dy, a.arm.z).normalize()),
    };
  }
  // ---- 待機(motions/idle.json) ----
  // 2つのキーの間を行き来する。0フレーム目は体が横を向き、足も床から浮いているので、
  // 2つ目のキー(車を向いた構え)の向きと足の位置にそろえ、腰の上下と傾きだけを動かす
  const idle = (() => {
    const [k0, k1] = motionKeys(idleFile, false);
    const legs = ["Left", "Right"].map((S) => ["UpperLeg", "LowerLeg", "Foot"].map((n) => bones[S + n]));
    const at = (b) => b.getWorldPosition(V());
    const look = (k) => {
      applyPose(k, k, 0);
      root.updateMatrixWorld(true);
      return { hip: bones.Hips.getWorldQuaternion(Q()), feet: legs.map((l) => at(l[2])), footQ: legs.map((l) => l[2].getWorldQuaternion(Q())) };
    };
    const A = look(k0), B = look(k1);
    const d = B.hip.clone().multiply(A.hip.clone().invert());
    const yaw = Q().set(0, d.y, 0, d.w).normalize(); // k0 → k1 の体の向きの差
    const mid = (o) => o.feet[0].clone().add(o.feet[1]).multiplyScalar(0.5);
    const hips0 = k0.hips.clone().sub(mid(A)).applyQuaternion(yaw).add(mid(B)); // 足に対する腰の位置
    const hipQ0 = k1.q.get(bones.Hips).clone().multiply(B.hip.clone().invert().multiply(yaw).multiply(A.hip));
    const pose = (u) => { // u: 0 = k1 の姿勢、1 = k0 の姿勢
      const hips = k1.hips.clone().lerp(hips0, u);
      const q = new Map(k1.q);
      for (const [b, v] of q) if (k0.q.has(b)) q.set(b, v.clone().slerp(k0.q.get(b), u));
      q.set(bones.Hips, k1.q.get(bones.Hips).clone().slerp(hipQ0, u));
      for (const l of legs) for (const b of l) q.set(b, k1.q.get(b).clone());
      applyPose({ hips, q }, { hips, q }, 0);
      for (const [n, [a, b, c]] of legs.entries()) { // 足首を床の同じ所に置いたまま、ひざを曲げる
        root.updateMatrixWorld(true);
        const pa = at(a), pb = at(b), pc = at(c), goal = B.feet[n];
        const up = pa.clone().sub(pb), low = pc.clone().sub(pb), la = up.length(), lb = low.length();
        const dist = Math.min(pa.distanceTo(goal), (la + lb) * 0.995);
        const want = Math.acos(clamp((la * la + lb * lb - dist * dist) / (2 * la * lb), -1, 1));
        turnLimb(b, Q().setFromAxisAngle(up.clone().cross(low).normalize(), want - up.angleTo(low)));
        root.updateMatrixWorld(true);
        turnLimb(a, Q().setFromUnitVectors(at(c).sub(pa).normalize(), goal.clone().sub(pa).normalize()));
        root.updateMatrixWorld(true);
        c.quaternion.copy(b.getWorldQuaternion(Q()).invert().multiply(B.footQ[n]));
      }
      return snapshot();
    };
    const N = 8, poses = Array.from({ length: N + 1 }, (_, i) => pose(i / N));
    const down = idleFile.keyframes.at(-1).time, total = idleFile.durationSeconds;
    let t = down;
    return {
      step(dt) { t = (t + dt) % total; },
      // 今の姿勢を、キー2つぶん(a, b)と割合で返す
      now() {
        const w = t < down ? 1 - t / down : (t - down) / (total - down);
        const u = w * w * (3 - 2 * w) * N, i = Math.min(N - 1, Math.floor(u));
        return [poses[i], poses[i + 1], u - i];
      },
    };
  })();
  applyPose(...idle.now());

  // ---- 髪と帯のゆれ(長さはm) ----
  const headC = V();
  const sims = [["Pony1", "Pony2", "Pony3", "Pony4"], ["BeltL1", "BeltL2", "BeltL3"], ["BeltR1", "BeltR2", "BeltR3"]].map((list, n) => ({
    pony: n === 0,
    links: list.map((name, i) => {
      const b = bones[name], next = bones[list[i + 1]], R = rest.get(b);
      const d = next ? rest.get(next).p.clone().sub(R.p) : R.p.clone().sub(rest.get(bones[list[i - 1]]).p);
      const len = d.length();
      return { b, len, dir: d.normalize().applyQuaternion(R.q.clone().invert()), lq: R.lq, pos: V(), vel: V() };
    }),
    ready: false,
  }));
  function swing(dt) {
    root.updateMatrixWorld(true);
    bones.Head.localToWorld(headC.set(0, 0, 0)).divideScalar(scale);
    headC.y += 0.12;
    const steps = Math.max(1, Math.ceil(dt * 120)), h = dt / steps;
    for (const sim of sims) {
      for (const [i, k] of sim.links.entries()) {
        const pq = k.b.parent.getWorldQuaternion(Q());
        const base = pq.clone().multiply(k.lq);
        const aim = k.dir.clone().applyQuaternion(base);
        const from = k.b.getWorldPosition(V()).divideScalar(scale);
        const goal = from.clone().addScaledVector(aim, k.len);
        if (!sim.ready || goal.distanceTo(k.pos) > 0.6) { k.pos.copy(goal); k.vel.set(0, 0, 0); }
        const stiff = sim.pony ? 95 - i * 18 : 170;
        for (let n = 0; n < steps && h > 0; n++) {
          k.vel.addScaledVector(goal.clone().sub(k.pos), stiff * h);
          k.vel.y -= (sim.pony ? 1.4 : 2.2) * h;
          k.vel.multiplyScalar(Math.exp(-(sim.pony ? 6.5 : 10) * h));
          const before = k.pos.clone();
          k.pos.addScaledVector(k.vel, h);
          if (sim.pony) {
            const out = k.pos.clone().sub(headC);
            if (out.length() < 0.125) k.pos.copy(headC).addScaledVector(out.normalize(), 0.125);
          }
          k.pos.sub(from).setLength(k.len).add(from);
          k.vel.copy(k.pos).sub(before).divideScalar(h).clampLength(0, 5.5);
        }
        const dir = k.pos.clone().sub(from).normalize();
        const angle = aim.angleTo(dir), max = sim.pony ? 0.8 : 0.32; // 曲がりすぎて根元の面がつぶれないように
        if (angle > max) dir.lerp(aim, 1 - max / angle).normalize();
        k.b.quaternion.copy(pq.invert()).multiply(Q().setFromUnitVectors(aim, dir)).multiply(base);
        k.b.updateMatrixWorld(true);
      }
      sim.ready = true;
    }
  }

  // ---- 表情(絵のシートを出し入れするので、0か1で切り替える) ----
  let mood = "", shown = null;
  function showFace(name) {
    if (!face || shown === name) return;
    shown = name;
    for (const [key, i] of Object.entries(face.morphTargetDictionary)) face.morphTargetInfluences[i] = key === name ? 1 : 0;
  }
  const setMood = (name) => { mood = name; };
  function setGiColor(hex) { for (const m of giMats) m.color.setHex(hex); }

  // ---- 再生 ----
  let cur = null, hitStop = 0;
  let turn = 0; // 体の向き(ラジアン)
  const slide = V(); // 体の送り(root の座標、m)
  const fwd = V(), org = V(), side3 = V();

  // root の正面にある車の表面までの距離(m)。無ければ null
  function gapAhead(x, y) {
    root.updateMatrixWorld(true);
    fwd.set(0, 0, 1).applyQuaternion(root.quaternion);
    org.set(x, y, -0.2);
    const hits = cast(root.localToWorld(org), fwd, (STAND + LOOK + 0.2) * scale);
    return hits.length ? hits[0].distance / scale - 0.2 : null;
  }

  function play(id) {
    const a = attacks[id];
    if (!a || (cur && cur.age < HIT_END + 0.1)) return false; // 戻りの途中からは次の技を出せる
    // 打つ先の左右の位置(root の座標。体を90度回したので、ファイルの z が左右になる)
    const x = -a.side * a.tipZ;
    // 手前の面のうち、いちばん高い所をねらう(ボンネット越しに奥の窓をねらうと届かない)。
    // 車の角で外れるときは、左右にもずらす
    let y = a.y, gap = null, aside = 0;
    for (const d of [0, -x, -x - 0.2, -x + 0.2, -x - 0.4, -x + 0.4, -x - 0.6, -x + 0.6]) {
      const found = [];
      for (let h = a.y; h >= a.yMin; h -= 0.04) {
        const g = gapAhead(x + d, h);
        if (g !== null) found.push([h, g]);
      }
      if (!found.length) continue;
      const near = Math.min(...found.map((f) => f[1]));
      [y, gap] = found.find((f) => f[1] < near + 0.35);
      aside = d;
      break;
    }
    if (gap === null) gap = STAND; // どこにも届かないときは空振り
    const aim = aimAt(a, y);
    cur = {
      a, x: x + aside, aim, age: 0, struck: false,
      from: snapshot(), turn0: turn, slide0: slide.clone(),
      push: V(aside - a.side * a.lateral, 0, clamp(gap + DIG - aim.reach, -0.95, FAR)),
    };
    return true;
  }

  function hitCar() {
    const { a, x, aim } = cur;
    root.updateMatrixWorld(true);
    fwd.set(0, 0, 1).applyQuaternion(root.quaternion);
    const far = aim.reach + cur.push.z + 0.06;
    org.set(x, aim.y, -0.2);
    const hits = cast(root.localToWorld(org), fwd, (far + 0.2) * scale);
    if (!hits.length) return;
    // 蹴りは回し込むぶん、少し横向きに当てる
    side3.set(a.kick ? a.side * 0.5 : 0, 0, 1).normalize().applyQuaternion(root.quaternion);
    strike(hits[0], side3.clone(), a.power);
    hitStop = 0.05 + 0.02 * a.power;
    if (onHit) onHit(a.id, hits[0]);
  }

  function update(dt) {
    if (hitStop > 0) { hitStop -= dt; swing(0); return; }
    let out = 0;
    if (cur) {
      const { a, from, aim } = cur, before = cur.age;
      cur.age += dt;
      if (before < HIT_AT && cur.age > HIT_AT) cur.age = HIT_AT; // 伸び切る瞬間は必ず1コマ見せる
      const t = cur.age < HIT_AT ? (a.hit * cur.age) / HIT_AT : a.hit + Math.max(0, cur.age - HIT_END);
      if (t >= a.end) {
        cur = null; turn = 0; slide.set(0, 0, 0);
        applyPose(...idle.now());
      } else {
        const i = a.keys.findIndex((k) => k.time > t), k0 = a.keys[i - 1], k1 = a.keys[i];
        const f = (t - k0.time) / (k1.time - k0.time);
        // 最初のキーは直前の姿勢、最後のキーは待機の姿勢に置きかえて、自然につなぐ
        if (i === a.keys.length - 1) { applyPose(...idle.now()); applyPose(k0, snapshot(), f); }
        else applyPose(i === 1 ? from : k0, k1, f);
        out = t < a.hit ? smoothstep(t, a.hit * 0.5, a.hit) : 1 - smoothstep(t, a.hit, a.hit + 0.133);
        const goal = (-a.side * Math.PI) / 2;
        if (t < a.hit) {
          turn = THREE.MathUtils.lerp(cur.turn0, goal, smoothstep(t, 0, a.turnIn));
          slide.lerpVectors(cur.slide0, cur.push, smoothstep(t, 0, a.hit));
        } else {
          turn = goal * (1 - smoothstep(t, a.turnOut, a.end));
          slide.copy(cur.push).multiplyScalar(1 - smoothstep(t, a.hit, a.end));
        }
        turnLimb(a.limb, Q().slerp(aim.aim, out));
      }
    } else {
      idle.step(dt);
      applyPose(...idle.now());
    }
    turner.rotation.y = turn;
    turner.position.copy(slide);
    swing(dt);
    showFace(cur && out > 0.3 ? "Shout" : mood);
    if (cur && !cur.struck && cur.age >= HIT_AT) { cur.struck = true; hitCar(); }
  }

  // 手足の先(テスト用)
  function tipPos(id) {
    const a = attacks[id], S = a.side > 0 ? "Right" : "Left";
    const at = (n) => bones[S + n].getWorldPosition(V());
    return a.kick ? at("Foot").lerp(at("Toe"), 0.5) : at("Middle1");
  }

  root.scale.setScalar(scale);
  root.rotation.y = Math.PI; // モデルは+zを向いているので、車(-z側)のほうへ向ける
  scene.add(root);
  update(0);
  return {
    root, model, bones, ATTACKS, stand: STAND * scale, play, update, setGiColor, setMood, tipPos,
    get busy() { return !!cur; },
    get age() { return cur ? cur.age : null; },
  };
}
