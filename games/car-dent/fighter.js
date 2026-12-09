// 女の子キャラ(anime_girl.glb)に攻撃モーション(JSONのポーズアニメ)をつけて、手足の先が車に当たったら strike() を呼ぶ
// ・ポーズアニメは humanoid-gltf-exporter で作った形式({keyframes:[{time, pose:{ボーン名:[x,y,z,w]}, modelPosition}]})
// ・手足の先は毎フレーム「前フレームの位置→今の位置」の線分で車にレイキャストして当たり判定する
import * as THREE from "three";
import { GLTFLoader } from "./vendor/loaders/GLTFLoader.js";

const ATTACKS = {
  jab: { label: "ジャブ", file: "leftJab", tip: "LeftHand", end: 0.67, power: 1, speed: 1 },
  punch: { label: "ストレート", file: "leftPunch", tip: "LeftHand", end: 0.85, power: 1.5, speed: 1 },
  low: { label: "ローキック", file: "rightLowKick", tip: "RightFoot", end: 1.05, power: 2, speed: 1 },
  high: { label: "ハイキック", file: "rightHighKick", tip: "RightFoot", end: 1.33, power: 3, speed: 1 },
};
const BLEND_IN = 0.12, BLEND_OUT = 0.25;

export async function createFighter({ scene, strike, cast, scale = 0.4, onHit }) {
  const loadJson = (n) => fetch(`./assets/animations/${n}.json`).then((r) => r.json());
  const gltf = await new GLTFLoader().loadAsync("./assets/anime_girl.glb");
  const stance = (await loadJson("fightStance")).keyframes[0];
  const model = gltf.scene;
  const root = new THREE.Group();
  root.add(model);
  root.scale.setScalar(scale);
  root.rotation.y = Math.PI; // モデルは+zを向いているので、車(-z側)のほうへ向ける
  scene.add(root);
  const bones = {};
  model.traverse((o) => { if (o.isBone || o.name) bones[o.name] = o; });
  model.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; } });

  const anims = {};
  for (const [id, a] of Object.entries(ATTACKS)) {
    const json = await loadJson(a.file);
    // 構え → (ブレンド) → 攻撃 → (ブレンド) → 構え、になるようにキーフレーム列を組む
    const ks = [{ time: 0, pose: stance.pose, mp: stance.modelPosition }];
    for (const k of json.keyframes) if (k.time <= a.end + 1e-6) ks.push({ time: k.time + BLEND_IN, pose: k.pose, mp: k.modelPosition });
    const last = ks[ks.length - 1];
    ks.push({ time: last.time + BLEND_OUT, pose: stance.pose, mp: stance.modelPosition });
    anims[id] = { ...a, keys: ks, duration: ks[ks.length - 1].time };
  }

  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  const mpv = new THREE.Vector3();
  function applyPose(keys, t) {
    let i = 0;
    while (i < keys.length - 2 && keys[i + 1].time <= t) i++;
    const k0 = keys[i], k1 = keys[Math.min(i + 1, keys.length - 1)];
    const al = k1.time > k0.time ? Math.min(1, Math.max(0, (t - k0.time) / (k1.time - k0.time))) : 0;
    for (const name of Object.keys(k0.pose)) {
      const b = bones[name], p0 = k0.pose[name], p1 = k1.pose[name] || p0;
      if (!b) continue;
      qa.set(p0[0], p0[1], p0[2], p0[3]); qb.set(p1[0], p1[1], p1[2], p1[3]);
      b.quaternion.copy(qa.slerp(qb, al));
    }
    // modelPosition(モデル全体の移動)も、値のあるキー同士で補間
    const a0 = keys.slice(0, i + 1).reverse().find((k) => k.mp), a1 = keys.slice(i + 1).find((k) => k.mp);
    if (a0 && a1) { const d = a1.time - a0.time, f = d > 0 ? Math.min(1, Math.max(0, (t - a0.time) / d)) : 0; mpv.set(...a0.mp).lerp(new THREE.Vector3(...a1.mp), f); }
    else if (a0 || a1) mpv.set(...(a0 || a1).mp); else mpv.set(0, 0, 0);
    model.position.copy(mpv);
  }
  const stanceKeys = [{ time: 0, pose: stance.pose, mp: stance.modelPosition }, { time: 1, pose: stance.pose, mp: stance.modelPosition }];

  const tipPos = (id) => { // 手足の先のワールド座標
    const a = anims[id], b = bones[a.tip], v = new THREE.Vector3();
    b.getWorldPosition(v);
    return v;
  };

  // 各攻撃で手足の先がどこまで前へ届くかを測る(立つ位置を決めるため)
  function measure(id) {
    const a = anims[id], saved = { p: root.position.clone(), r: root.rotation.y, s: root.scale.x };
    root.position.set(0, 0, 0); root.rotation.y = 0; root.updateMatrixWorld(true);
    let best = { z: -1e9 };
    for (let t = 0; t <= a.duration; t += 1 / 60) {
      applyPose(a.keys, t); model.updateMatrixWorld(true);
      const p = tipPos(id);
      if (p.z > best.z) best = { z: p.z, x: p.x, y: p.y, t };
    }
    root.position.copy(saved.p); root.rotation.y = saved.r; root.updateMatrixWorld(true);
    return best;
  }

  let cur = null, prevTip = null, cooldown = 0, hitStop = 0;
  applyPose(stanceKeys, 0);

  function play(id) {
    if (cur) return false;
    cur = { id, t: 0, hit: false };
    prevTip = null;
    return true;
  }

  const dir = new THREE.Vector3();
  function update(dt) {
    if (hitStop > 0) { hitStop -= dt; return; }
    if (!cur) return;
    const a = anims[cur.id];
    cur.t += dt * a.speed;
    applyPose(a.keys, Math.min(cur.t, a.duration));
    root.updateMatrixWorld(true);
    const p = tipPos(cur.id);
    cooldown -= dt;
    if (prevTip && cooldown <= 0) {
      dir.copy(p).sub(prevTip);
      const len = dir.length();
      if (len > 1e-4) {
        dir.divideScalar(len);
        const hits = cast(prevTip, dir, len + 0.02);
        if (hits.length) {
          strike(hits[0], dir.clone(), a.power);
          cooldown = 0.3; hitStop = 0.06 + 0.02 * a.power;
          cur.hit = true;
          if (onHit) onHit(cur.id, hits[0]);
        }
      }
    }
    prevTip = p;
    if (cur.t >= a.duration) { applyPose(stanceKeys, 0); cur = null; prevTip = null; }
  }

  // コスチューム(テクスチャの色違い): body材質のmapを差し替える
  let bodyMat = null; model.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) if (m.map) bodyMat = m; });
  const origMap = bodyMat && bodyMat.map, skinCache = {};
  function setSkin(name) {
    if (!bodyMat) return;
    if (!name || name === "default") { bodyMat.map = origMap; bodyMat.needsUpdate = true; return; }
    if (!skinCache[name]) {
      const t = new THREE.TextureLoader().load(`./assets/skins/${name}.jpg`, () => { bodyMat.map = t; bodyMat.needsUpdate = true; });
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = origMap.wrapS; t.wrapT = origMap.wrapT;
      skinCache[name] = t;
    } else { bodyMat.map = skinCache[name]; bodyMat.needsUpdate = true; }
  }
  // 目のシール: 顔の表面の少し手前に、目の画像を貼った板を頭の骨に付ける(元のテクスチャの目は形がゆがんでいて差し替えられないため)
  const EYE_PX = 0.00052; // 画像1ピクセルあたりの大きさ(頭の骨の座標)
  const EYE_C = { x: 0.0445, y: 0.0677, z: 0.0441 }, EYE_N = { x: 0.49, y: -0.02, z: 0.87 }, EYE_OFF = 0.006;
  let eyeMeta = null; const eyeMeshes = [];
  async function setEyes(name) {
    for (const m of eyeMeshes) { m.parent && m.parent.remove(m); m.geometry.dispose(); m.material.dispose(); }
    eyeMeshes.length = 0;
    if (!name || name === "default" || !bones.Head) return;
    if (!eyeMeta) eyeMeta = await fetch("./assets/eyes/meta.json").then((r) => r.json());
    const meta = eyeMeta[name]; if (!meta) return;
    for (const side of ["L", "R"]) {
      const sx = side === "R" ? 1 : -1; // R: 頭の+x側(キャラの左目)
      const tex = await new THREE.TextureLoader().loadAsync(`./assets/eyes/${name}_${side}.png`);
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const [pw0, ph0, ax = 0.5, ay = 0.5, sc = 1] = meta[side], pw = pw0 * sc, ph = ph0 * sc; // sc: 大きさの倍率 // ax,ay: 画像の中で黒目(目の中心)がある位置(0〜1、上が0)
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(pw * EYE_PX, ph * EYE_PX), mat);
      const n = new THREE.Vector3(EYE_N.x * sx, EYE_N.y, EYE_N.z).normalize();
      const right = new THREE.Vector3(0, 1, 0).cross(n).normalize(), up = n.clone().cross(right);
      mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, n));
      // 眉毛つきの画像でも、黒目が元の目の位置に来るようにずらす
      mesh.position.set(EYE_C.x * sx, EYE_C.y, EYE_C.z).addScaledVector(n, EYE_OFF).addScaledVector(up, (ay - 0.5) * ph * EYE_PX).addScaledVector(right, (0.5 - ax) * pw * EYE_PX);
      mesh.renderOrder = 5; mesh.frustumCulled = false;
      bones.Head.add(mesh); eyeMeshes.push(mesh);
    }
  }
  return { root, model, bones, anims, ATTACKS, play, update, measure, setSkin, setEyes, get busy() { return !!cur; } };
}
