// 空手ガール(GiGirl)のモデルを、破球道場の動きに合わせて動かす。
//
// 元のゲームは「手・足・ひじ・ひざの位置」と「骨盤・胸・頭の向き」を毎フレーム計算し、
// 箱や円柱の人形で描いている。その人形は見えなくして当たり判定用に残し、
// 同じ位置・向きになるように、このモデルのボーンを曲げる。
//
// 正拳突きだけは、モーションエディタで作った punch.json(左の突き)を再生する。右は左右反転。
import * as THREE from "three";
import { GLTFLoader } from "./vendor/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "./vendor/utils/SkeletonUtils.js";

export const BODY = 1.2; // 体の大きさ(1 = 元の人形と同じ)。輪・当たり判定の位置は変えない
const SCALE = 1.36 * BODY; // モデル(m)→ゲームの単位。1.36で元の人形と頭の高さがそろう
const HIP_LIFT = 0.035 * BODY; // 脚が長いぶん、腰を少し上げる
const ANKLE = 0.057 * BODY; // 足首の高さの差(元の人形の足首 → このモデルの足首)
const OUTLINE = 0.0024; // 輪郭線の太さ(m)

// 突きの時間(秒)。ゲームの判定は、ほぼ HIT_AT〜HIT_END の間に当たる
const PUNCH_FRAME = 6; // punch.json で、腕が伸び切るキー
const HIT_AT = 0.068; // 球に当たり始める時刻。ここで腕が伸び切る
const HIT_END = 0.184; // ここまで伸ばしたまま。そのあとは punch.json の速さで戻る
const AIM = { x: 1.1, y: 1.46 }; // こぶしを当てる所(ゲームの単位)。中段の輪に来た球の、手前の面

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const UP = V(0, 1, 0);
const { clamp, lerp, smoothstep, degToRad } = THREE.MathUtils;
const SIDES = [
  ["Left", 1],
  ["Right", -1],
];

export async function loadGirl(url, onProgress) {
  const gltf = await new GLTFLoader().loadAsync(url, onProgress);
  return gltf.scene;
}

function outlineMaterial(color) {
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <begin_vertex>",
        `vec3 transformed = position + normalize(normal) * ${OUTLINE.toFixed(5)};`,
      )
      // 少し奥へずらし、布の折り目の中に黒い線が出ないようにする
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nmvPosition.z -= 0.025;\ngl_Position = projectionMatrix * mvPosition;",
      );
  };
  return mat;
}
const OUTLINES = { Skin: 0x5a2f22, Hair: 0x140a08, Gi_Jacket: 0x33302f, Gi_Pants: 0x33302f, Belt: 0x050505 };

// dir を y、bend(dirに垂直な成分)を z とする向き
const _x = V(),
  _y = V(),
  _z = V(),
  _m = new THREE.Matrix4();
function basis(dir, bend, out = Q()) {
  _y.copy(dir).normalize();
  _z.copy(bend).addScaledVector(_y, -bend.dot(_y)).normalize();
  _x.crossVectors(_y, _z);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

export async function loadPunch(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

export function createGirl(template, punchMotion, { giColor = null } = {}) {
  const root = cloneSkinned(template);
  root.scale.setScalar(SCALE);
  let face = null;
  const meshes = [];
  root.traverse((o) => o.isSkinnedMesh && meshes.push(o));
  for (const mesh of meshes) {
    const name = mesh.material.name;
    mesh.frustumCulled = false;
    mesh.material = mesh.material.clone();
    if (name === "Face") {
      face = mesh;
      mesh.renderOrder = 1;
      continue;
    }
    if (giColor !== null && name.startsWith("Gi_")) mesh.material.color.setHex(giColor);
    const line = new THREE.SkinnedMesh(mesh.geometry, outlineMaterial(OUTLINES[name] ?? 0));
    line.bind(mesh.skeleton, mesh.bindMatrix);
    line.frustumCulled = false;
    mesh.parent.add(line);
  }

  // ---- レスト姿勢を記録する(位置・向きはすべてモデル空間) ----
  root.updateMatrixWorld(true);
  const toModel = root.matrixWorld.clone().invert();
  const bones = {};
  const order = []; // 親が先
  root.traverse((o) => {
    if (!o.isBone || bones[o.name]) return;
    const m = toModel.clone().multiply(o.matrixWorld);
    const b = { node: o, parent: null, rp: V(), rq: Q(), p: V(), q: Q(), lp: V(), lq: Q() };
    m.decompose(b.rp, b.rq, V());
    b.parent = bones[o.parent.name] ?? null;
    b.p.copy(b.rp);
    b.q.copy(b.rq);
    if (b.parent) {
      const inv = b.parent.rq.clone().invert();
      b.lp.copy(b.rp).sub(b.parent.rp).applyQuaternion(inv);
      b.lq.copy(inv).multiply(b.rq);
    }
    bones[o.name] = b;
    order.push(b);
  });
  const _q = Q(),
    _q2 = Q();
  // 親の姿勢から位置を求め、向き(モデル空間)を与える
  function place(b, worldQ) {
    if (b.parent) b.p.copy(b.lp).applyQuaternion(b.parent.q).add(b.parent.p);
    b.q.copy(worldQ);
    if (b.parent) b.node.quaternion.copy(_q2.copy(b.parent.q).invert()).multiply(b.q);
  }
  const placeLocal = (b, localQ) => {
    b.p.copy(b.lp).applyQuaternion(b.parent.q).add(b.parent.p);
    b.q.copy(b.parent.q).multiply(localQ);
    b.node.quaternion.copy(localQ);
  };
  // レストからの回転 rot(モデル空間)を与える
  const turn = (b, rot) => place(b, _q.copy(rot).multiply(b.rq));

  // ---- 手足 ----
  const limbs = {};
  for (const [side, s] of SIDES) {
    const g = (n) => bones[side + n];
    const seg = (a, b) => b.rp.clone().sub(a.rp);
    const chain = (a, b, c, fold) => {
      const da = seg(a, b),
        db = seg(b, c);
      return {
        a,
        b,
        c,
        la: da.length(),
        lb: db.length(),
        ra: basis(da, fold).invert().multiply(a.rq),
        rb: basis(db, fold).invert().multiply(b.rq),
        pole: V(),
      };
    };
    const toe = seg(g("Foot"), g("Toe")).setY(0).normalize();
    const arm = chain(g("UpperArm"), g("Forearm"), g("Hand"), V(0, 0, 1));
    const leg = chain(
      g("UpperLeg"),
      g("LowerLeg"),
      g("Foot"),
      toe
        .clone()
        .negate()
        .add(V(0, 0, -0.4)),
    );
    // 手のひら(レストでは下向き)を基準にした前腕と手の向き
    const palm = V(0, -1, 0);
    const handDir = seg(g("Hand"), g("Middle1")).normalize();
    arm.rbPalm = basis(seg(g("Forearm"), g("Hand")), palm)
      .invert()
      .multiply(g("Forearm").rq);
    arm.rcPalm = basis(handDir, palm).invert().multiply(g("Hand").rq);
    leg.rc = basis(UP, toe).invert().multiply(g("Foot").rq);

    // こぶし: 指のボーンのローカル回転を1度だけ求める
    const curl = handDir.clone().cross(palm).normalize();
    const fist = [];
    const bend = (b, axis, angle) => {
      const rot = Q().setFromAxisAngle(axis, angle);
      const inv = b.parent.rq.clone().invert();
      fist.push({ b, q: inv.multiply(rot).multiply(b.rq) });
    };
    const knuckles = ["Index", "Middle", "Ring", "Little"].map((f) => g(f + "1"));
    for (const f of ["Index", "Middle", "Ring", "Little"]) {
      bend(g(f + "1"), curl, degToRad(84));
      bend(g(f + "2"), curl, degToRad(128));
    }
    {
      const t1 = g("Thumb1"),
        t2 = g("Thumb2"),
        near = knuckles[0].rp;
      const tip = seg(t1, t2).normalize();
      const reach = near.distanceTo(g("Hand").rp);
      const across = knuckles[3].rp.clone().sub(near);
      across.addScaledVector(handDir, -across.dot(handDir)).normalize();
      const aim1 = near
        .clone()
        .addScaledVector(palm, reach * 0.62)
        .addScaledVector(handDir, -reach * 0.05);
      aim1.sub(t1.rp).normalize();
      bend(t1, tip.clone().cross(aim1).normalize(), tip.angleTo(aim1));
      const undo = Q().setFromUnitVectors(tip, aim1).invert();
      const aim2 = across.addScaledVector(handDir, 0.15).normalize().applyQuaternion(undo);
      bend(t2, tip.clone().cross(aim2).normalize(), Math.min(degToRad(75), tip.angleTo(aim2)));
    }
    limbs[s] = { s, arm, leg, fist, shoulder: g("Shoulder"), foot: g("Foot"), toe: g("Toe") };
  }

  // 2本のボーンで目標へ届かせる。mid は元の人形のひじ・ひざの位置(曲がる向きに使う)
  const _d = V(),
    _p = V(),
    _e = V(),
    _f = V();
  function solve(chain, target, mid) {
    const { a, b, c, la, lb } = chain;
    a.p.copy(a.lp).applyQuaternion(a.parent.q).add(a.parent.p);
    _d.copy(target).sub(a.p);
    const dist = clamp(_d.length(), Math.abs(la - lb) + 0.02, (la + lb) * 0.998);
    _d.normalize();
    _p.copy(mid).sub(a.p);
    _p.addScaledVector(_d, -_p.dot(_d)); // 目標への線からのふくらみ
    chain.pole.addScaledVector(_d, -chain.pole.dot(_d));
    _p.addScaledVector(chain.pole, 0.03).normalize(); // 伸び切ったときは前の向きを保つ
    chain.pole.copy(_p);
    const along = (la * la - lb * lb + dist * dist) / (2 * dist);
    _e.copy(a.p)
      .addScaledVector(_d, along)
      .addScaledVector(_p, Math.sqrt(Math.max(0, la * la - along * along)));
    const fold = _f.copy(_p).negate();
    place(a, basis(_e.clone().sub(a.p), fold, _q).multiply(chain.ra));
    b.p.copy(_e);
    const end = V().copy(a.p).addScaledVector(_d, dist);
    place(b, basis(end.clone().sub(_e), fold, _q).multiply(chain.rb));
    c.p.copy(end);
    return end;
  }

  // ---- 髪と帯のゆれ ----
  const swings = [
    ["Pony1", "Pony2", "Pony3", "Pony4"],
    ["BeltL1", "BeltL2", "BeltL3"],
    ["BeltR1", "BeltR2", "BeltR3"],
  ].map((names) => {
    const list = names.map((n) => bones[n]);
    const pony = names[0] === "Pony1";
    return {
      pony,
      links: list.map((b, i) => {
        const next = list[i + 1];
        const dir = next ? next.rp.clone().sub(b.rp) : b.rp.clone().sub(list[i - 1].rp);
        const len = dir.length();
        return { b, len, rest: dir.normalize().applyQuaternion(b.rq.clone().invert()), pos: V(), vel: V() };
      }),
      ready: false,
    };
  });
  const _w = V(),
    _t = V(),
    _r = V();
  let yaw = 0,
    baseX = 0;
  const toWorld = (v) =>
    v
      .applyAxisAngle(UP, yaw)
      .multiplyScalar(SCALE)
      .setX(v.x + baseX);
  function swing(sim, dt) {
    const headC = _t
      .copy(V(0, 0.12, 0.005))
      .applyQuaternion(bones.Head.q)
      .add(bones.Head.p);
    toWorld(headC);
    const steps = dt > 0 ? Math.max(1, Math.ceil(dt * 120)) : 0;
    for (const [i, k] of sim.links.entries()) {
      if (i > 0 || k.b.parent) k.b.p.copy(k.b.lp).applyQuaternion(k.b.parent.q).add(k.b.parent.p);
      const base = _q.copy(k.b.parent.q).multiply(k.b.lq).clone();
      const aim = k.rest.clone().applyQuaternion(base); // ゆれないときの向き
      const from = toWorld(_w.copy(k.b.p)).clone();
      const len = k.len * SCALE;
      const goal = toWorld(_r.copy(k.b.p).addScaledVector(aim, k.len)).clone();
      if (!sim.ready || goal.distanceTo(k.pos) > 0.9) {
        k.pos.copy(goal);
        k.vel.set(0, 0, 0);
      }
      const h = steps ? dt / steps : 0;
      const stiff = sim.pony ? 95 - i * 18 : 170;
      for (let n = 0; n < steps; n++) {
        k.vel.addScaledVector(goal.clone().sub(k.pos), stiff * h);
        k.vel.y -= (sim.pony ? 2.2 : 3.5) * h;
        k.vel.multiplyScalar(Math.exp(-(sim.pony ? 6.5 : 10) * h));
        const before = k.pos.clone();
        k.pos.addScaledVector(k.vel, h);
        if (sim.pony) {
          const out = k.pos.clone().sub(headC),
            r = 0.125 * SCALE;
          if (out.length() < r) k.pos.copy(headC).addScaledVector(out.normalize(), r);
        }
        k.pos.sub(from).setLength(len).add(from);
        if (h > 0) k.vel.copy(k.pos).sub(before).divideScalar(h).clampLength(0, 9);
      }
      const dir = k.pos.clone().sub(from).applyAxisAngle(UP, -yaw).normalize();
      // 曲がりすぎて根元の面がつぶれないように角度を抑える
      const angle = aim.angleTo(dir),
        max = sim.pony ? 0.8 : 0.32;
      if (angle > max) dir.lerp(aim, 1 - max / angle).normalize();
      place(k.b, Q().setFromUnitVectors(aim, dir).multiply(base));
    }
    sim.ready = true;
  }

  // 表情は、絵のシートを頭の外へ出し入れするシェイプキー。途中の値では顔が消えるので、0か1で切り替える
  const setFace = (name) => {
    for (const [key, i] of Object.entries(face?.morphTargetDictionary ?? {}))
      face.morphTargetInfluences[i] = key === name ? 1 : 0;
  };

  // ---- 正拳突き(punch.json) ----
  const swinging = new Set(swings.flatMap((sim) => sim.links.map((k) => k.b)));
  const solid = order.filter((b) => !swinging.has(b)); // 髪と帯は、ゆれの計算にまかせる
  const posed = solid.filter((b) => b.node.name !== "Root" && !/Index|Middle|Ring|Little|Thumb/.test(b.node.name));
  const swap = (name) => name.replace(/^(Left|Right)/, (m) => (m === "Left" ? "Right" : "Left"));

  // 今の姿勢(ボーンのローカル回転と腰の位置)
  const snapshot = () => ({ hips: bones.Hips.p.clone(), q: new Map(solid.map((b) => [b, b.node.quaternion.clone()])) });
  // 姿勢 a → b の途中を、体に反映する。どちらにも無いボーンはそのまま
  function applyPose(a, b, t, shiftX = 0) {
    for (const bone of solid) {
      const qa = a.q.get(bone),
        qb = b.q.get(bone);
      if (qa && qb) bone.node.quaternion.slerpQuaternions(qa, qb, t);
      if (bone === bones.Hips) {
        bone.p.lerpVectors(a.hips, b.hips, t);
        bone.p.x += shiftX;
        const inv = Q();
        if (bone.parent) {
          inv.copy(bone.parent.q).invert();
          bone.node.position.copy(bone.p).sub(bone.parent.p).applyQuaternion(inv);
          bone.q.copy(bone.parent.q).multiply(bone.node.quaternion);
        }
      } else if (bone.parent) placeLocal(bone, bone.node.quaternion);
    }
  }

  // side: 1 = 画面の右を突く(右手)、-1 = 左を突く(punch.json のまま)
  function punchKeys(side) {
    return punchMotion.keyframes.map((key) => {
      const world = new Map();
      for (const b of order) {
        const [x, y, z, w] = key.pose[b.node.name];
        const q = Q().set(x, y, z, w).normalize();
        world.set(b, b.parent ? world.get(b.parent).clone().multiply(q) : q);
      }
      const facing = (b) => {
        if (side < 0) return world.get(b);
        const from = bones[swap(b.node.name)];
        const d = world.get(from).clone().multiply(from.rq.clone().invert());
        return d.set(d.x, -d.y, -d.z, d.w).multiply(b.rq); // 左右の面で反転
      };
      const hips = V(...key.modelPosition);
      hips.x *= -side;
      return {
        time: key.time,
        hips: hips.add(bones.Hips.rp),
        q: new Map(posed.map((b) => [b, (b.parent ? facing(b.parent).clone().invert() : Q()).multiply(facing(b))])),
      };
    });
  }
  const punches = {};
  for (const side of [1, -1]) {
    const keys = punchKeys(side);
    const hit = keys.find((k) => Math.abs(k.time * punchMotion.fps - PUNCH_FRAME) < 0.01);
    const arm = limbs[-side].arm;
    applyPose(hit, hit, 0);
    // こぶしが輪の高さで届くように、体を打つ方へ送る量と、腕を下げる角度を決める
    const knuckle = bones[(side > 0 ? "Right" : "Left") + "Middle1"].p;
    const reach = knuckle.clone().sub(arm.a.p);
    const y = AIM.y / SCALE - arm.a.p.y;
    const x = Math.sqrt(Math.max(0, reach.lengthSq() - reach.z ** 2 - y ** 2)) * side;
    punches[side] = {
      side,
      keys,
      hit: hit.time,
      end: keys.at(-1).time,
      shift: (AIM.x * side) / SCALE - (arm.a.p.x + x),
      aim: Q().setFromUnitVectors(reach.clone().normalize(), V(x, y, reach.z).normalize()),
    };
  }

  let punching = null; // 再生中の突き { ...punches[side], attack, age, from }
  let fade = null; // 途中で切り替わった技を、なめらかにつなぐ { pose, left }
  let last = null; // 前のフレームの姿勢
  const FADE = 0.06;

  // 構え(今の姿勢)の上に突きを重ねる。戻り値は、こぶしの伸び(0〜1)
  function playPunch(dt) {
    const p = punching;
    p.age = p.attack ? p.attack.age : p.age + dt;
    const t = p.age < HIT_AT ? (p.hit * p.age) / HIT_AT : p.hit + Math.max(0, p.age - HIT_END);
    if (t >= p.end) {
      punching = null;
      return 0;
    }
    // 最初のキーは直前の姿勢、最後のキーは今の構えに置きかえて、横向きの構えからも自然につなぐ
    const stance = snapshot();
    const i = p.keys.findIndex((k) => k.time > t);
    const a = p.keys[i - 1],
      b = p.keys[i];
    const lean = t < p.hit ? smoothstep(t, 0, p.hit) : 1 - smoothstep(t, p.hit, p.end);
    const out = t < p.hit ? smoothstep(t, p.hit * 0.5, p.hit) : 1 - smoothstep(t, p.hit, p.hit + 0.133);
    applyPose(
      i === 1 ? p.from : a,
      i === p.keys.length - 1 ? stance : b,
      (t - a.time) / (b.time - a.time),
      p.shift * lean,
    );
    const { arm, fist } = limbs[-p.side];
    place(arm.a, Q().identity().slerp(p.aim, out).multiply(arm.a.q));
    for (const c of [arm.b, arm.c, ...fist.map((f) => f.b)]) placeLocal(c, c.node.quaternion);
    for (const [n, s] of [1, -1].entries())
      shadowFeet[n].foot.position.copy(limbs[s].foot.p).multiplyScalar(SCALE).setY(Math.max(0, limbs[s].foot.p.y * SCALE - ANKLE));
    return out;
  }

  const model = (v) => V().copy(v).divideScalar(SCALE);
  const hipsOffset = bones.Hips.rp
    .clone()
    .sub(bones.LeftUpperLeg.rp.clone().add(bones.RightUpperLeg.rp).multiplyScalar(0.5));
  const mix = (a, b, t) => Q().slerpQuaternions(a, b, t);

  const shadowFeet = [{ foot: { position: V() } }, { foot: { position: V() } }]; // 床の影を置く足の位置

  // rig: 元の人形(pelvis, chest, head, limbs)。attack: { side, row, age } か null
  // 突き(row 1)のときは、rig には構えの姿勢を渡す(game.js の girlStance)
  let lastAttack = null;
  function update(rig, current, dt, { hurt = false } = {}) {
    if (current !== lastAttack) {
      if (current) {
        // 前の突きの戻りの途中で次の技を出したときは、その姿勢からつなぐ
        if (punching && current.row !== 1) fade = { pose: last, left: FADE };
        punching = null;
        if (current.row === 1 && last) punching = { ...punches[current.side], attack: current, age: 0, from: last };
      } else if (punching) punching.attack = null; // 技の判定が終わっても、動きは最後まで続ける
      lastAttack = current;
    }
    // 攻撃を受けて途中で止まった
    if (punching && (hurt || (!punching.attack && punching.age < 0.25))) {
      punching = null;
      fade = { pose: last, left: FADE };
    }
    const attack = current?.row === 1 ? null : current; // 以下は構えと蹴り
    const age = attack?.age ?? 0;
    const env = (a, b, c, d) => smoothstep(age, a, b) * (1 - smoothstep(age, c, d));
    const strike = attack ? env(0.026, 0.081, 0.184, 0.281) : 0;
    const open = attack ? env(0.009, 0.071, 0.184, 0.329) : 0;
    const pelvisQ = rig.pelvis.quaternion,
      chestQ = rig.chest.quaternion,
      headQ = rig.head.quaternion;

    // 目標(モデル空間)。体は BODY 倍にするが、打つ手足だけは元の人形と同じ所に当てる。
    // そのぶん体全体を後ろへずらし、手足が伸びた形を保つ
    const goals = {};
    const body = (v) => v.clone().multiplyScalar(BODY);
    let back = 0;
    if (attack) {
      const l = rig.limbs.find((l) => l.s === -attack.side);
      back = (1 - BODY) * l.foot.position.x * open;
    }
    for (const [i, l] of rig.limbs.entries()) {
      const footQ = l.foot.quaternion;
      const hitting = attack && l.s === -attack.side;
      const foot = body(l.foot.position),
        knee = body(l.knee.position),
        hand = body(l.hand.position),
        elbow = body(l.elbow.position);
      for (const v of [foot, knee, hand, elbow]) v.x += back;
      const up = 0.07 * BODY;
      hand.y += up;
      elbow.y += up;
      if (hitting) {
        knee.y += ((l.foot.position.y - foot.y) * open) / 2;
        foot.lerp(l.foot.position, open);
      }
      shadowFeet[i].foot.position.copy(foot);
      goals[l.s] = {
        foot: model(V(0, ANKLE, 0).applyQuaternion(footQ).add(foot)),
        footQ,
        knee: model(knee),
        hand: model(hand),
        elbow: model(elbow),
        hitting,
      };
    }

    // 体幹。腕や脚が届かないぶんは、腰を打つ方へ送る
    const base = model(body(rig.pelvis.position).add(V(back, 0, 0))).add(V(0, HIP_LIFT / SCALE, 0));
    const shift = V();
    const trunk = () => {
      bones.Root && turn(bones.Root, Q());
      const hips = bones.Hips;
      hips.p.copy(hipsOffset).applyQuaternion(pelvisQ).add(base).add(shift);
      hips.q.copy(pelvisQ).multiply(hips.rq);
      if (hips.parent) {
        const inv = Q().copy(hips.parent.q).invert();
        hips.node.quaternion.copy(inv).multiply(hips.q);
        hips.node.position.copy(hips.p).sub(hips.parent.p).applyQuaternion(inv);
      }
      turn(bones.Spine, mix(pelvisQ, chestQ, 0.45));
      turn(bones.Chest, chestQ);
      turn(bones.Neck, mix(chestQ, headQ, 0.5));
      turn(bones.Head, headQ);
      for (const s of [1, -1]) placeLocal(limbs[s].shoulder, limbs[s].shoulder.lq);
    };
    trunk();
    if (strike > 0) {
      const g = goals[-attack.side],
        L = limbs[-attack.side];
      for (let i = 0; i < 3; i++) {
        const c = L.leg;
        c.a.p.copy(c.a.lp).applyQuaternion(c.a.parent.q).add(c.a.parent.p);
        const to = g.foot.clone().sub(c.a.p);
        const over = to.length() - (c.la + c.lb) * 0.985;
        if (over <= 0) {
          // 蹴りは、近すぎると脚が曲がるので、腰を引いて伸ばす
          shift.x += to.normalize().x * over * strike;
          trunk();
          break;
        }
        to.normalize().multiplyScalar(over * strike);
        shift.add(to);
        shift.clampLength(0, 0.3);
        trunk();
      }
    }

    // 立っている脚が伸び切るときは、腰を落とし、残りは足を床の上ですべらせる
    let drop = 0;
    for (const s of [1, -1]) {
      const g = goals[s],
        c = limbs[s].leg;
      if (g.hitting) continue;
      c.a.p.copy(c.a.lp).applyQuaternion(c.a.parent.q).add(c.a.parent.p);
      const max = (c.la + c.lb) * 0.985;
      const flat = Math.hypot(g.foot.x - c.a.p.x, g.foot.z - c.a.p.z);
      const h = c.a.p.y - g.foot.y;
      if (flat * flat + h * h > max * max)
        drop = Math.max(drop, h - Math.sqrt(Math.max(0, max * max - flat * flat)));
    }
    if (drop > 0) {
      shift.y -= Math.min(drop, 0.05);
      trunk();
    }
    for (const s of [1, -1]) {
      const g = goals[s],
        L = limbs[s],
        c = L.leg;
      c.a.p.copy(c.a.lp).applyQuaternion(c.a.parent.q).add(c.a.parent.p);
      if (!g.hitting) {
        const max = (c.la + c.lb) * 0.985;
        const h = c.a.p.y - g.foot.y;
        const flat = Math.hypot(g.foot.x - c.a.p.x, g.foot.z - c.a.p.z);
        const room = Math.sqrt(Math.max(0.0001, max * max - h * h));
        if (flat > room) {
          g.foot.x = c.a.p.x + ((g.foot.x - c.a.p.x) * room) / flat;
          g.foot.z = c.a.p.z + ((g.foot.z - c.a.p.z) * room) / flat;
        }
      }
      solve(c, g.foot, g.knee);
      place(
        c.c,
        basis(V(0, 1, 0).applyQuaternion(g.footQ), V(0, 0, 1).applyQuaternion(g.footQ), _q).multiply(c.rc),
      );
      placeLocal(L.toe, L.toe.lq);

      const arm = L.arm;
      // 構えた手は、ひじが曲がる所まで体へ引き寄せる(元の人形より腕が短いため)
      const from = arm.a.p.copy(arm.a.lp).applyQuaternion(arm.a.parent.q).add(arm.a.parent.p);
      const reach = (arm.la + arm.lb) * lerp(rig.sideways && s > 0 ? 0.88 : 0.74, 0.96, open);
      g.hand.sub(from).clampLength(0, reach).add(from);
      const end = solve(arm, g.hand, g.elbow);
      const dir = end.clone().sub(arm.b.p).normalize();
      // 手のひらを内側・自分側へ向ける
      const palm = V(-s, 0, -0.55).applyQuaternion(chestQ);
      const full = basis(dir, palm).multiply(arm.rbPalm);
      const rolled = mix(arm.b.q, full, 0.55); // ひねりを前腕と手首で分ける
      place(arm.b, rolled);
      place(arm.c, basis(dir, palm, _q).multiply(arm.rcPalm));
      for (const f of L.fist) placeLocal(f.b, f.q);
    }

    const standX = bones.Hips.p.x;
    const thrust = punching ? playPunch(dt) : 0;
    if (fade) {
      const k = clamp(fade.left / FADE, 0, 1);
      applyPose(snapshot(), fade.pose, k * k * (3 - 2 * k));
      if ((fade.left -= dt) <= 0) fade = null;
    }
    last = snapshot();
    girl.slide = (bones.Hips.p.x - standX) * SCALE;

    yaw = rig.root.rotation.y;
    baseX = rig.root.position.x;
    for (const sim of swings) swing(sim, dt);

    setFace(hurt ? "Pain" : Math.max(strike, thrust) > 0.3 ? "Shout" : "");
  }
  // slide: 突きで体が横へ動いた量(ゲームの単位)。床の影を合わせる
  const girl = { root, update, bones, limbs, shadowFeet, slide: 0 };
  return girl;
}
