// 空手家。構え・パンチ・回避の姿勢を、モデルの骨へ直接当てる(蹴りは kick.js、足さばきは footwork.js)
//  - 構えは assets/stance.json、パンチは assets/punch_*.json(30fps。姿勢は体の中心から見たもの)。
//    ジャブとストレートは、ワンツーのお手本の動きそのもの。フックとアッパーも同じ構え・腰の切り方・テンポで作ってある
//  - パンチは、当たるコマで拳がちょうどバッグに届くよう、前足から踏み込んで打つ。後ろ足はあとから寄せる
//  - 続けて打つときは、当たった次のコマで、今の姿勢から次のパンチへつなぐ(ワンツーは 6 コマ = 0.2 秒の間隔)
import * as THREE from 'three';
import { GLTFLoader } from '../hanging-sandbag-3d/vendor/loaders/GLTFLoader.js';
import { rotateBoneWorld, solveLegIK } from './ik.js';
import { Footwork } from './footwork.js';
import { KickMotion } from './kick.js';

export const BODY = {
  capsuleRadius: 0.22, capsuleHalf: 0.55, // 体の当たり判定(バッグがぶつかる)
  bagGap: 0.06,          // 体とバッグの間に必ず空ける隙間 [m]
  minDist: 0.5,          // バッグの吊り位置(真下)からの最小距離 [m]
  maxDist: 4.2,          // 最大距離 [m]
  ringHalf: 3.2,         // 道場の中で動ける範囲(中心から x / z それぞれ)[m]
  walk: 1.5,             // すり足の最高速 [m/s](スティックを倒しきったとき)
  accel: 13,             // 動き出し・止まりの速さ
  turnRate: 10,          // バッグへ向き直る速さ
  turnSlack: 0.26,       // 立っているとき、バッグの方向のずれをここまで許す [rad]
  room: 0.65,            // 歩いて近づけるのは、バッグの表面からこの距離まで [m]
  dodgeIn: 30, dodgeOut: 18, // 回避の姿勢へ入る速さ・戻る速さ
  comboMax: 5,           // 1回のコンビネーションで打てる最大数
  comboImpulse: 0.75,    // 2発目以降の撃力の倍率(つなぎのパンチは溜めが小さいぶん軽い)
};
// 当たるコマは strike。impulse: 撃力 [N·s]
const PUNCHES = {
  jab: { side: 'Left', impulse: 16 }, straight: { side: 'Right', impulse: 30 },
  hookL: { side: 'Left', impulse: 26, hook: 1 }, hookR: { side: 'Right', impulse: 28, hook: -1 },
  upperL: { side: 'Left', impulse: 24 }, upperR: { side: 'Right', impulse: 28 },
};
export const DODGES = { slipL: 'ヘッドスリップ(左)', slipR: 'ヘッドスリップ(右)', duck: 'ダッキング', sway: 'スウェー' };
const FPS = 30;
const NEXT_IN = 1, SAME_HAND = 3, KICK_IN = 2;  // 当たってから次を出すまでのコマ数(次のパンチ / 同じ手のときはさらに / 蹴り)
const MIX = 3;             // 今の姿勢から次の動きへ移るコマ数
const IN_MAX = 0.9, CHAIN_MAX = 0.45, BACK_MAX = 0.35, IN_MISS = 0.15; // 踏み込みの上限(1発目 / 続けて打つとき)、近すぎるときに下がる上限、届かないときの踏み込み [m]
const FIST_R = 0.05;       // 拳の厚み [m](表面で止める位置)
const FIST_AT = 0.085;     // 手首から拳の中心までの長さ [m]
const PRESS = 0.035;       // 当たるコマで、拳を表面より奥へ入れる深さ [m](実際はへこみの分だけ入って止まる)
const TOUCH = 0.015;        // 拳がこの距離まで近づいたら当たり [m]
const DUCK_RISE = 0.5;     // ダッキング中に打つとき、伸び上がる割合
const HEEL = 0.6;          // 脚が伸びきるとき、かかとを上げる角度の上限 [rad]
const SWING_W2 = 7.2;      // バッグの振り子の速さの2乗(位置の先読み用)
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const V = (...a) => new THREE.Vector3(...a), Q = (...a) => new THREE.Quaternion(...a), UP = V(0, 1, 0);
const _q = Q(), _q2 = Q(), _a = V(), _b = V(), _c = V(), _d = V();
const wrap = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;

export class Karateka {
  static async load(scene) {
    const json = (n) => fetch(`./assets/${n}.json`).then((r) => { if (!r.ok) throw new Error(n); return r.json(); });
    const kinds = Object.keys(PUNCHES);
    const [gltf, stance, kick, L, R, spin, jump, ...clips] = await Promise.all([
      new GLTFLoader().loadAsync('./assets/karateka.glb'), ...['stance', 'spinRoundhouseRight', 'leftKickReturn', 'rightKickReturn', 'spinHookKickRight', 'jumpBackKickRight', ...kinds.map((k) => 'punch_' + k)].map(json),
    ]);
    return new Karateka(scene, gltf, stance, Object.fromEntries(kinds.map((k, i) => [k, clips[i]])), [kick, { L, R }, spin, jump]);
  }

  constructor(scene, gltf, stance, clips, kicks) {
    const body = this.body = gltf.scene, K = this.kb = {};
    this.group = new THREE.Group(); scene.add(this.group); this.group.add(body);
    body.traverse((o) => {
      if (o.isBone) K[o.name] = o;
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; o.material.roughness = Math.max(0.75, o.material.roughness); }
    });
    this.group.updateMatrixWorld(true);
    this.hipK = K.Hips.getWorldPosition(V()); this.ankK = K.LeftFoot.getWorldPosition(V()).y;   // もとの姿勢の腰の位置・足首の高さ
    const names = this.names = Object.keys(stance.stance.pose).filter((n) => K[n]);
    // ---- 姿勢の読み込み: { q: 骨の向き, hip: 腰の位置, foot: 足の向き(モデル全体の座標系) } ----
    const read = (k, rest) => {
      const p = { q: {}, hip: this.hipK.clone().add(V(...k.modelPosition)), foot: {} };
      for (const n of names) p.q[n] = k.pose[n] ? Q(...k.pose[n]).normalize() : rest.q[n];
      this._show(p); for (const s of ['Left', 'Right']) p.foot[s] = this._rot(K[s + 'Foot']);
      return p;
    };
    const S = this.stance = read(stance.stance);
    const toe = (s) => this._pos(K[s + 'Toe']);
    this._show(S); this.toeY = { Left: toe('Left').y, Right: toe('Right').y };
    this.feet = new Footwork({ Left: [toe('Left').x, toe('Left').z], Right: [toe('Right').x, toe('Right').z] }, stance.dodge.duck.toes);
    this.dodges = Object.fromEntries(Object.entries(stance.dodge).map(([n, k]) => { const p = read(k, S); for (const b of names) if (/Leg|Foot|Toe/.test(b)) p.q[b] = S.q[b]; return [n, { ...p, foot: S.foot }]; }));   // 回避では足を動かさない(膝の向きは _kneeOut)
    this.clips = Object.fromEntries(Object.entries(clips).map(([n, c]) => {
      const keys = c.keyframes.map((k) => read(k, S)), at = PUNCHES[n];
      this._show(keys[c.strike]);
      return [n, { keys, strike: c.strike, end: keys.length - 1, fist: this.group.worldToLocal(this._fist(at.side)) }];
    }));
    this._show(S);

    this.pos = new THREE.Vector2(-0.69, 0.37);  // 床の上の位置 (x, z)
    this.yaw = 0; this.vel = { x: 0, z: 0 };
    this.dodgeW = { slipL: 0, slipR: 0, duck: 0, sway: 0 }; this.dodgeTarget = { ...this.dodgeW };
    this.punch = null; this.queue = []; this.combo = 0; // punch: { kind, t(コマ), from(始めたときの姿勢), hit, ... }
    this.after = null;                                  // 予約中の技(パンチ → 蹴り、蹴り → パンチ)
    this.keepDist = BODY.capsuleRadius + 0.18 + BODY.bagGap;
    this.onEvent = null;                                // 効果音などのための通知 (type, data)
    this.surface = null;                                // { p, q, R, H, sink, peak } 今のバッグ(main.js が毎フレーム入れる)
    this.prevBag = null; this.moveW = 0; this.stepW = 0;
    this.map = names.map((name) => ({ name }));         // kick.js 用: 構えで動かす骨
    this.kick = new KickMotion(this, ...kicks);
    this.feet.reset(this.pos, this.yaw);
  }

  // ---- 骨の読み書き(モデル全体の座標系) ----
  _pos(bone) { return this.group.worldToLocal(bone.getWorldPosition(V())); }
  _rot(bone) { return bone.getWorldQuaternion(Q()).premultiply(this.group.getWorldQuaternion(Q()).invert()); }
  _fist(side, out = V()) { // 拳の中心(世界座標)
    const K = this.kb; K[side + 'Hand'].getWorldPosition(out); K[side + 'Forearm'].getWorldPosition(_b);
    return out.addScaledVector(_b.subVectors(out, _b).normalize(), FIST_AT);
  }
  _show(p) {
    const K = this.kb, H = K.Hips;
    for (const n of this.names) if (n !== 'Hips') K[n].quaternion.copy(p.q[n]);
    H.position.copy(H.parent.worldToLocal(this.group.localToWorld(p.hip.clone())));
    H.quaternion.copy(this._rot(H.parent).invert().multiply(p.q.Hips));
    this.group.updateMatrixWorld(true);
  }

  // ---- 入力 ----
  /** 蹴る(kind は kick.js の KICKS の名前)。パンチの途中なら、そのパンチが当たったあとにつなぐ */
  throwKick(kind) { if (this.punch) this.after = { kick: kind }; else { this.after = null; this.kick.start(kind); } }
  /** パンチ。打っている途中なら予約する。蹴りの途中なら、構えに戻りしだい打つ(予約は、最後に入力した1つだけ) */
  throwPunch(kind) {
    if (this.kick.now) { this.kick.next = null; this.after = { punch: kind }; return; }
    if (this.after) return;
    if (!this.punch) { this.combo = 0; this._startPunch(kind); } else if (this.combo + this.queue.length < BODY.comboMax) this.queue.push(kind);
  }
  setDodge(targets) { for (const k in this.dodgeTarget) this.dodgeTarget[k] = targets?.[k] || 0; }
  _startAfter() {
    const A = this.after, P = this.punch; if (!A) return;
    if (A.punch) { if (!this.kick.now) { this.after = null; this.throwPunch(A.punch); } }
    else if (!P || (!this.queue.length && P.t >= P.C.strike + KICK_IN)) { this.after = null; P && (P.done = true); this.kick.start(A.kick); }
  }
  _startPunch(kind) {
    const C = this.clips[kind], first = !this.punch;
    this.combo++;
    this.punch = { kind, C, spec: PUNCHES[kind], t: 0, rate: 1, hit: false, prev: null, combo: this.combo, from: first ? null : this.pose, p0: this.pos.clone(), goal: null, lead: null };
    this._aim(this.punch, true);
    this.onEvent?.('swing', kind);
  }

  /** バッグの、高さ y での中心の位置(t 秒後の先読み) */
  _bagAt(y, t) {
    const S = this.surface, at = (s) => V(0, y - s.p.y, 0).applyQuaternion(s.q).add(s.p), c = at(S), w = Math.sqrt(SWING_W2);
    if (this.prevBag) { const v = c.clone().sub(at(this.prevBag)).divideScalar(this.prevBag.dt); c.multiplyScalar(Math.cos(w * t)).addScaledVector(v, Math.sin(w * t) / w); }
    return c;
  }
  /** 拳を当てる高さ(短いバッグでは、バッグのある高さへ合わせる) */
  _height(P) { const S = this.surface; return clamp(P.C.fist.y - this.duckDrop, S.p.y - S.H / 2 + 0.08, Math.max(S.p.y - S.H / 2 + 0.08, S.p.y + S.H / 2 - 0.08)); }
  /** 当たるコマで拳がバッグに届く立ち位置を決める(当たる直前まで、揺れているバッグに合わせて直す) */
  _aim(P, first = false) {
    const S = this.surface, C = P.C; if (!S) { P.goal = P.p0.clone(); return; }
    const c = this._bagAt(this._height(P), Math.max(0, C.strike - P.t) / FPS / P.rate), r = S.R + FIST_R - PRESS, side = P.spec.hook ? 0.7 : Math.min(0.5, Math.abs(C.fist.x) / r);
    const reach = C.fist.z + r * Math.sqrt(1 - side * side);                 // バッグの中心から、この距離に立てば当たる
    const dx = c.x - P.p0.x, dz = c.z - P.p0.y, d = Math.hypot(dx, dz) || 1, max = P.combo > 1 ? CHAIN_MAX : IN_MAX;
    let go = d - reach;
    if (first) P.miss = go > max + 0.1;
    go = P.miss ? IN_MISS : clamp(go, -BACK_MAX, max);
    if (first) { P.rate = 1 / (1 + Math.max(0, go - 0.25) * 1.5); P.lead = go >= 0 ? 'Left' : 'Right'; }   // 遠くへ踏み込むときは、その分ゆっくり
    P.goal = new THREE.Vector2(P.p0.x + (dx / d) * go, P.p0.y + (dz / d) * go); P.face = Math.atan2(c.x - P.goal.x, c.z - P.goal.y);
  }

  /** move: ワールドの移動入力 {x, z}(長さ0〜1) / bag: バッグの現在位置 */
  update(dt, now, move, bag) {
    const wants = !!(move.x || move.z);
    this._startAfter();
    this.kick.advance(dt, wants || !!this.after);
    const kicking = !!this.kick.now;
    if (kicking) this.setDodge(null);
    // ---- パンチの進行 ----
    let P = this.punch;
    if (P) {
      P.t += dt * FPS * P.rate;
      const S = P.C.strike, next = this.queue[0];
      if (P.t >= S) P.rate = 1;
      if (next && !kicking && P.t >= S + NEXT_IN + (PUNCHES[next].side === P.spec.side ? SAME_HAND : 0)) { this.queue.shift(); this._startPunch(next); P = this.punch; }
      else if (P.t >= P.C.end) { P = this.punch = null; this.combo = 0; }
      else if (P.t < S && !kicking) this._aim(P);
    }
    // ---- 立ち位置 ----
    const step = P && !kicking && !P.done && P.t < P.C.strike + NEXT_IN ? P : null;       // 踏み込んでいる間は、スティックの移動より優先
    const want = kicking || step ? { x: 0, z: 0 } : move, acc = Math.min(1, BODY.accel * dt);
    this.vel.x += (want.x * BODY.walk - this.vel.x) * acc; this.vel.z += (want.z * BODY.walk - this.vel.z) * acc;
    if (!want.x && !want.z && Math.hypot(this.vel.x, this.vel.z) < 0.03) this.vel.x = this.vel.z = 0;
    if (kicking || step) this.vel.x = this.vel.z = 0;
    if (step) { const k = smooth(P.t / (P.C.strike + 0.5)); this.pos.lerpVectors(P.p0, P.goal, k); } else { this.pos.x += this.vel.x * dt; this.pos.y += this.vel.z * dt; }
    this._bounds(dt, bag, kicking, !!step);
    // ---- 常にバッグの方を向く(立っているだけのときは、小さな揺れを追って回らない) ----
    if (!kicking) {
      let e = wrap((step ? P.face : Math.atan2(bag.x - this.pos.x, bag.z - this.pos.y)) - this.yaw);
      if (!P && !wants) e = Math.sign(e) * Math.max(0, Math.abs(e) - BODY.turnSlack);
      this.yaw += e * Math.min(1, (step ? 1.8 : 1) * BODY.turnRate * dt);
    }
    // ---- 足さばき ----
    const N = this.kick.now;
    this.feet.squat(this.dodgeTarget.duck * (P ? 0.35 : 1));                                            // ダッキングでは、足を寄せてしゃがむ
    if (N && (N.landed || N.fin || N.u >= N.C.blend[N.spec.side])) this.feet.reset(this.pos, this.yaw);       // 蹴りのあとは、構えの足の位置から
    else if (!N) this.feet.update(dt, this.pos, this.yaw, this.vel, step ? P.goal : null, step ? P.lead : null, step ? Math.max(0.1, (P.C.strike - 0.5) / FPS / P.rate) : undefined);
    this.moveW += ((Math.hypot(this.vel.x, this.vel.z) > 0.2 ? 1 : 0) - this.moveW) * Math.min(1, dt * 10);
    for (const k in this.dodgeW) { const a = this.dodgeTarget[k], b = this.dodgeW[k]; this.dodgeW[k] += (a - b) * Math.min(1, (a > b ? BODY.dodgeIn : BODY.dodgeOut) * dt); }
    this.group.position.set(this.pos.x, 0, this.pos.y); this.group.rotation.y = this.yaw; this.group.updateMatrixWorld(true);
    this._compose(now);
    this.kick.apply(this.surface, dt);
    if (!this.kick.now) this._stopFists();
    if (this.surface) this.prevBag = { p: this.surface.p.clone(), q: this.surface.q.clone(), dt: Math.max(dt, 1e-3) };
  }

  /** 動ける範囲。歩いて近づけるのは room まで。バッグのほうが迫ってきたときは keepDist まで許す */
  _bounds(dt, bag, kicking, stepping) {
    const p = this.pos, r = p.length();
    if (r < BODY.minDist) p.multiplyScalar(BODY.minDist / Math.max(r, 1e-4));
    if (r > BODY.maxDist) p.multiplyScalar(BODY.maxDist / r);
    p.x = clamp(p.x, -BODY.ringHalf, BODY.ringHalf); p.y = clamp(p.y, -BODY.ringHalf, BODY.ringHalf);
    const bx = p.x - bag.x, bz = p.y - bag.z, d = Math.hypot(bx, bz) || 1, room = (this.surface?.R ?? 0.18) + BODY.room;
    let out = Math.max(0, this.keepDist - d);
    const near = -(this.vel.x * bx + this.vel.z * bz) / d;                         // バッグへ近づく速さ
    if (!kicking && !stepping && near > 0 && d < room) out = Math.max(out, Math.min(room - d, near * dt));   // 歩いては、これより近くへ入れない
    if (out > 0) { p.x += (bx / d) * out; p.y += (bz / d) * out; }
  }

  /** 構え → 回避 → パンチ の順に姿勢を重ね、足を床へ、拳をバッグへ合わせる */
  _compose(now) {
    const S = this.stance, P = this.punch, K = this.kb, D = this.dodgeW;
    const punching = P ? smooth(P.t / MIX) * smooth((P.C.end - P.t) / 5) : 0;
    const out = { q: {}, hip: S.hip.clone(), foot: {} }, w = {};
    let sum = 0; for (const k in D) { w[k] = D[k] * (k === 'duck' ? 1 - DUCK_RISE * punching : 1); sum += w[k]; }
    for (const k in D) { if (sum > 1) w[k] /= sum; out.hip.addScaledVector(_a.subVectors(this.dodges[k].hip, S.hip), w[k]); }
    this.duckDrop = S.hip.y - out.hip.y;
    let A = null, B = null, k = 0;
    if (P) { const i = Math.min(Math.floor(P.t), P.C.end - 1); A = P.C.keys[i]; B = P.C.keys[i + 1]; k = clamp(P.t - i, 0, 1); out.hip.add(_a.lerpVectors(A.hip, B.hip, k).sub(S.hip)); }
    for (const n of this.names) {
      const q = out.q[n] = S.q[n].clone(); let acc = 1 - Math.min(1, sum);
      for (const d in w) if (w[d] > 1e-3) { acc += w[d]; q.slerp(this.dodges[d].q[n], w[d] / acc); }
      if (P) q.slerp(_q.copy(A.q[n]).slerp(B.q[n], k), sum > 1e-3 ? punching : 1);
    }
    for (const s of ['Left', 'Right']) { out.foot[s] = S.foot[s].clone(); if (P) out.foot[s].copy(A.foot[s]).slerp(B.foot[s], k); }
    // 呼吸と、ごくわずかな重心の移動(跳ねない)
    const calm = (1 - punching) * (1 - Math.min(1, sum)), br = Math.sin(now * 2.4);
    out.q.Chest.multiply(_q.setFromAxisAngle(_a.set(1, 0, 0), -0.014 * br * calm)); out.hip.z += 0.007 * Math.sin(now * 1.7) * calm; out.hip.y -= 0.003 * (1 + br) * calm + 0.012 * this.moveW;
    // 続けて打つとき: 前の姿勢から移る
    if (P?.from && P.t < MIX) { const e = smooth(P.t / MIX), F = P.from; for (const n of this.names) out.q[n].slerp(F.q[n], 1 - e); out.hip.lerp(F.hip, 1 - e); for (const s of ['Left', 'Right']) out.foot[s].slerp(F.foot[s], 1 - e); }
    this.pose = out;
    out.hip.y -= this._sink(out);
    this._show(out);
    // ---- 足: つま先を、足さばきで決めた床の位置へ ----
    const drop = S.hip.y - out.hip.y;
    for (const side of ['Left', 'Right']) {
      const F = this.feet.foot[side], ul = K[side + 'UpperLeg'], ll = K[side + 'LowerLeg'], foot = K[side + 'Foot'], toe = K[side + 'Toe'].position;
      const at = this.group.worldToLocal(V(F.x, 0, F.z)).setY(this.toeY[side] + F.y), q = out.foot[side].clone().premultiply(_q.setFromAxisAngle(UP, wrap(F.yaw - this.yaw)));
      const hip = this._pos(ul), len = ll.position.length() + foot.position.length() - 0.006, ank = V(), axis = V(1, 0, 0).applyAxisAngle(UP, F.yaw - this.yaw);
      for (let i = 0; i < HEEL / 0.05; i++) { ank.copy(toe).applyQuaternion(q).negate().add(at); if (ank.distanceTo(hip) <= len) break; q.premultiply(_q.setFromAxisAngle(axis, 0.05)); }   // 脚が伸びきるときは、かかとを上げる
      solveLegIK(ul, ll, foot, this.group.localToWorld(ank));
      this._kneeOut(side, this.group.getWorldQuaternion(Q()).multiply(q), clamp((drop - 0.12) / 0.16, 0, 1));
      foot.quaternion.copy(this._rot(ll).invert().multiply(q)); foot.updateMatrixWorld(true);
    }
    // ---- 拳: 当たるコマで、ねらった点にちょうど届くように腕を合わせる ----
    if (P && this.surface && !P.miss && !P.done) {
      const C = P.C, e = smooth((P.t - (C.strike - 2.5)) / 2.5) * (1 - smooth((P.t - C.strike - 1) / 4));
      if (e > 0) {
        const R = this.surface.R + FIST_R - PRESS, side = P.spec.side, y = this._height(P), c = this._bagAt(y, 0), f = this._fist(side), sx = P.spec.hook || 0;
        if (!P.hit && P.t <= C.strike + 1) { // ねらい: 正面(フックは斜め前)のバッグの表面
          const dir = Math.atan2(this.pos.x - c.x, this.pos.y - c.z) - sx * 0.775; P.to = V(c.x + Math.sin(dir) * R, y, c.z + Math.cos(dir) * R);
          const k0 = C.fist; P.off = P.to.clone().sub(this.group.localToWorld(V(k0.x, k0.y - this.duckDrop, k0.z))); P.off.y = clamp(P.off.y, -0.3, 0.35); const h = Math.hypot(P.off.x, P.off.z); if (h > 0.16) { P.off.x *= 0.16 / h; P.off.z *= 0.16 / h; }
          if (P.t > C.strike - 0.05) P.off.add(P.to.clone().sub(f).sub(P.off).clampLength(0, 0.1));   // 当たる直前に、残りのずれ(しゃがんで打つときなど)を合わせる
        }
        if (P.off) { const hand = K[side + 'Hand'], fore = K[side + 'Forearm']; hand.getWorldQuaternion(_q2); const ds = _q2.clone().premultiply(fore.getWorldQuaternion(Q()).invert());
          solveLegIK(K[side + 'UpperArm'], fore, hand, hand.getWorldPosition(V()).addScaledVector(P.off, e)); hand.quaternion.copy(ds); hand.updateMatrixWorld(true); }
      }
    }
  }

  /** 足を大きく開いて脚が届かないときに、腰を落とす量 [m] */
  _sink(p) {
    const K = this.kb; let low = 0;
    for (const side of ['Left', 'Right']) {
      const F = this.feet.foot[side], at = this.group.worldToLocal(V(F.x, 0, F.z)).setY(this.toeY[side] + F.y), hip = K[side + 'UpperLeg'].position.clone().applyQuaternion(p.q.Hips).add(p.hip);
      const q = p.foot[side].clone().premultiply(_q.setFromAxisAngle(UP, wrap(F.yaw - this.yaw))).premultiply(_q.setFromAxisAngle(_a.set(1, 0, 0).applyAxisAngle(UP, F.yaw - this.yaw), HEEL * 0.8));
      const ank = K[side + 'Toe'].position.clone().applyQuaternion(q).negate().add(at), len = K[side + 'LowerLeg'].position.length() + K[side + 'Foot'].position.length() - 0.008, flat = Math.hypot(hip.x - ank.x, hip.z - ank.z);
      if (flat < len) low = Math.max(low, hip.y - ank.y - Math.sqrt(len * len - flat * flat));
    }
    return Math.min(low, 0.14);
  }

  /** 深く沈むときは、膝をつま先の向きへ開く(k: 0〜1)。股関節と足首を結ぶ軸のまわりに脚を回すので、足の位置は変わらない */
  _kneeOut(side, footQ, k) {
    if (k <= 0) return;
    const K = this.kb, ul = K[side + 'UpperLeg'], toe = K[side + 'Toe'].position;
    ul.getWorldPosition(_a); K[side + 'LowerLeg'].getWorldPosition(_b); K[side + 'Foot'].getWorldPosition(_c);
    const axis = _c.sub(_a).normalize(), knee = _b.sub(_a).projectOnPlane(axis).normalize();
    const want = _d.copy(toe).applyQuaternion(footQ).setY(0).projectOnPlane(axis).normalize();
    const angle = Math.atan2(_a.crossVectors(knee, want).dot(axis), knee.dot(want));
    rotateBoneWorld(ul, _q2.setFromAxisAngle(axis, angle * k));
  }

  /** 拳の中心がバッグの中に入ったら、腕を曲げて表面で止める */
  _stopFists() {
    const S = this.surface; if (!S) return;
    _q2.copy(S.q).invert();
    for (const side of ['Left', 'Right']) {
      const hand = this.kb[side + 'Hand'], fore = this.kb[side + 'Forearm'];
      for (let i = 0; i < 2; i++) {
        this._fist(side, _c); _d.copy(_c).sub(S.p).applyQuaternion(_q2);
        const r = Math.hypot(_d.x, _d.z), min = S.R + FIST_R - (S.sink || 0);
        if (r >= min || Math.abs(_d.y) > S.H / 2 + FIST_R) break;
        const push = V((_d.x / (r || 1)) * (min - r), 0, (_d.z / (r || 1)) * (min - r)).applyQuaternion(S.q);
        hand.getWorldQuaternion(_q);
        solveLegIK(this.kb[side + 'UpperArm'], fore, hand, hand.getWorldPosition(V()).add(push));
        hand.quaternion.copy(fore.getWorldQuaternion(Q()).invert().multiply(_q)); hand.updateMatrixWorld(true);
      }
    }
  }

  /** 当たり: 拳の通り道をバッグの円筒と照合し、触れたら { point, dir, normal, impulse, kind } を返す(蹴りは kick.js) */
  checkHit(dt) {
    if (this.kick.now || this.kick.hit) return this.kick.takeHit();
    const P = this.punch, S = this.surface; if (!P || P.hit || !S) return null;
    const fist = this._fist(P.spec.side), prev = P.prev; P.prev = fist.clone();
    if (!prev || P.t < P.C.strike - 2.5 || P.t > P.C.strike + 3) return null;
    const vel = fist.clone().sub(prev), pressed = P.t >= P.C.strike && !P.miss;                       // 近すぎて初めから触れているときは、当たるコマで当たりにする
    if (!pressed && vel.length() / Math.max(dt, 1e-3) < 0.5) return null;                             // 拳が進んでいない
    const qi = S.q.clone().invert(), a = prev.sub(S.p).applyQuaternion(qi), b = fist.sub(S.p).applyQuaternion(qi), n = Math.max(1, Math.ceil(a.distanceTo(b) / 0.02));
    for (let i = 1; i <= n; i++) {
      const c = a.clone().lerp(b, i / n), r = Math.hypot(c.x, c.z);
      if (r > S.R + FIST_R + TOUCH || Math.abs(c.y) > S.H / 2 + 0.03 || (!pressed && (b.x - a.x) * c.x + (b.z - a.z) * c.z >= 0)) continue;
      P.hit = true;
      const nx = c.x / (r || 1), nz = c.z / (r || 1), dir = vel.clone(), out = V(nx, 0, nz).applyQuaternion(S.q); if (vel.dot(out) >= 0) dir.copy(out).negate(); dir.y *= 0.4;
      return { point: V(nx * S.R, clamp(c.y, -S.H / 2, S.H / 2), nz * S.R).applyQuaternion(S.q).add(S.p), dir: dir.normalize(), normal: V(nx, 0, nz).applyQuaternion(S.q).normalize(), impulse: P.spec.impulse * (P.combo > 1 ? BODY.comboImpulse : 1), kind: P.kind };
    }
    return null;
  }
}
