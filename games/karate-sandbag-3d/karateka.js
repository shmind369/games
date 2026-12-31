// 空手家の見た目。boxer.js が計算した骨格の動きを、空手家のモデル(assets/karateka.glb)の骨へ写す。
//  - 体と手足の向きは骨ごとに写し、足の裏は IK で床に合わせる(体格が違っても足が浮いたり滑ったりしない)
//  - 拳はバッグの表面で止める(当たり判定も、見えている拳の位置で行う)
import * as THREE from 'three';
import { GLTFLoader } from '../hanging-sandbag-3d/vendor/loaders/GLTFLoader.js';
import { Boxer, BOXER, rotateBoneWorld, solveLegIK } from './boxer.js';
import { DRIVER, FIST } from './rig.js';
import { KickMotion } from './kick.js';

const FIST_R = 0.05;       // 拳の厚み [m](表面で止める位置)
const BODY_GAP = 0.2;      // 踏み込んだとき、体の中心とバッグの表面の間に残す距離 [m]
const SQUAT = 0.3;         // これより深く沈むときは、沈み方を浅くする [m]
const NEXT = { UpperArm: 'Forearm', Forearm: 'Hand', UpperLeg: 'LowerLeg', LowerLeg: 'Foot' };
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _gq = new THREE.Quaternion();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();

export class Karateka extends Boxer {
  static async load(scene) {
    const json = (n) => fetch(`./assets/${n}.json`).then((r) => { if (!r.ok) throw new Error(n); return r.json(); });
    const [gltf, idle, jab, straight] = await Promise.all([
      new GLTFLoader().loadAsync('./assets/karateka.glb'), json('fightIdleUsa'), json('leftJabInPlace1'), json('rightStraight'),
    ]);
    return new Karateka(scene, gltf, idle, { jab, straight });
  }

  constructor(scene, gltf, idle, clips) {
    super(scene, idle, clips);
    const body = this.body = gltf.scene, K = this.kb = {};
    body.traverse((o) => {
      if (o.isBone) K[o.name] = o;
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; o.material.roughness = Math.max(0.75, o.material.roughness); }
    });
    for (const n in FIST) if (K[n]) K[n].quaternion.set(...FIST[n]);
    // 基準の姿勢を覚える(向きは空手家のモデル全体の座標系)
    body.updateMatrixWorld(true);
    this.group.updateMatrixWorld(true);
    const at = (b) => b.getWorldPosition(new THREE.Vector3());
    this.map = DRIVER.map(([name]) => {
      const key = Object.keys(NEXT).find((k) => name.endsWith(k)), side = name.startsWith('Left') ? 'Left' : 'Right';
      const rest = K[name].getWorldQuaternion(new THREE.Quaternion());
      const align = new THREE.Quaternion();
      // T字の腕などを、動きの骨格の腕の向きに合わせる
      const seg = key ? [name, side + NEXT[key]] : name.endsWith('Hand') ? [side + 'Forearm', name] : null;
      if (seg) align.setFromUnitVectors(at(K[seg[1]]).sub(at(K[seg[0]])).normalize(), at(this.bones[seg[1]]).sub(at(this.bones[seg[0]])).normalize());
      return { name, leg: /Leg|Foot/.test(name), k: K[name], d: this.bones[name], rest: align.multiply(rest) };
    });
    const legOf = (B) => at(B.LeftUpperLeg).distanceTo(at(B.LeftLowerLeg)) + at(B.LeftLowerLeg).distanceTo(at(B.LeftFoot));
    this.scale = legOf(K) / legOf(this.bones);               // 脚の長さの比
    this.hipK = at(K.Hips); this.hipD = at(this.bones.Hips);
    this.ankK = at(K.LeftFoot).y; this.ankD = at(this.bones.LeftFoot).y;
    this.group.add(body);
    this.kick = new KickMotion(this);
    this.surface = null;                                      // { p, q, R, H } 今のバッグ(main.js が毎フレーム入れる)
  }

  /** 蹴る(kind は kick.js の KICKS の名前)。突きの途中なら受け付けない */
  throwKick(kind) { if (!this.punch) this.kick.start(kind); }
  throwPunch(kind) { if (!this.kick.now) super.throwPunch(kind); }

  update(dt, now, move, bag) {
    this.kick.advance(dt);
    if (this.kick.now) { move = { x: 0, z: 0 }; this.setDodge(null); } // 蹴っている間は、その場で蹴りきる
    super.update(dt, now, move, bag);
  }

  _pose(now, speed) {
    super._pose(now, speed);
    const K = this.kb, s = this.scale;
    this.group.updateMatrixWorld(true);
    this.group.getWorldQuaternion(_gq).invert();
    // ---- 蹴り: 体の返しと軸足の動き ----
    let F = null;
    if (this.kick.now) {
      const S = this.surface, d = S ? Math.hypot(S.p.x - this.pos.x, S.p.z - this.pos.y) : 0.9;
      F = this.kick.frame(_gq, d, S ? S.R : 0.18, S ? S.p.y - S.H / 2 : 0, S ? S.p.y + S.H / 2 : 3);
    }
    // ---- 踏み込みで体がバッグにめり込まないよう、必要な分だけ下げる ----
    let back = 0;
    if (this.surface) {
      const dist = Math.hypot(this.surface.p.x - this.pos.x, this.surface.p.z - this.pos.y);
      this.group.worldToLocal(this.bones.Hips.getWorldPosition(_a));
      back = Math.max(0, _a.z * s - (dist - this.surface.R - BODY_GAP));
    }
    this.body.position.set(0, 0, -back);
    this.body.updateMatrixWorld(true);
    // ---- 腰の位置 ----
    this.group.worldToLocal(this.bones.Hips.getWorldPosition(_a));
    let drop = (this.hipD.y - _a.y) * s;
    if (F) back = 0;                                                            // 蹴りの間合いは軸足の踏み込みで合わせる
    if (drop > SQUAT) drop = SQUAT + (drop - SQUAT) * 0.35;                    // 深いダッキングでも、尻が床に付かない深さで止める
    _a.set(this.hipK.x + _a.x * s, this.hipK.y - drop, this.hipK.z + _a.z * s - back);
    if (F) {
      const sup = this.group.worldToLocal(this.bones[(F.S.side === 'L' ? 'Right' : 'Left') + 'Foot'].getWorldPosition(new THREE.Vector3())).multiplyScalar(s);
      F.sup0 = sup.z; this.kick.place(F, _a, sup);
    }
    K.Hips.position.copy(K.Hips.parent.worldToLocal(this.group.localToWorld(_a)));
    const kickSide = F && (F.S.side === 'L' ? 'Left' : 'Right');
    // ---- 骨の向き(親から順に) ----
    for (const m of this.map) {
      m.d.getWorldQuaternion(_q).premultiply(_gq).multiply(m.rest);         // モデル全体の座標系での向き
      if (F && !m.leg) {
        _q.premultiply(m.name === 'Hips' ? F.hips : m.name === 'Neck' ? F.neck : m.name === 'Head' ? F.head : F.torso);
        const part = m.name === kickSide + 'UpperArm' ? 'UpperArm' : m.name === kickSide + 'Forearm' ? 'Forearm' : null;
        if (part) this.kick.arm(F, part, _q, _a.set(0, 1, 0).applyQuaternion(_q));   // この骨は +Y が手先の向き
      }
      m.k.parent.getWorldQuaternion(_q2).premultiply(_gq).invert();
      m.k.quaternion.copy(_q2.multiply(_q));
      m.k.updateWorldMatrix(false, false);
    }
    this.body.updateMatrixWorld(true);
    // ---- 足を床に合わせる(浮かせるのは、ステップで跳ぶとき・踏み込む前足・蹴る後ろ足のかかとだけ) ----
    const drive = Math.max(this.punch ? this._punchEnv(this.punch) : 0, this.prevPunch ? this._punchEnv(this.prevPunch) : 0);
    for (const side of ['Left', 'Right']) {
      this.group.worldToLocal(this.bones[side + 'Foot'].getWorldPosition(_a));
      const lift = this.hopY + 0.1 * this.hopLegs + 0.05 * (side === 'Left' ? this.footLift || 0 : drive);
      _a.set(_a.x * s, this.ankK + THREE.MathUtils.clamp(_a.y - this.ankD, 0, lift) * s, _a.z * s - back);
      const foot = K[side + 'Foot'];
      foot.getWorldQuaternion(_q);
      if (F && side !== kickSide) { _q.premultiply(_gq); this.kick.support(F, _a, _q, K[side + 'Toe'].position); _q.premultiply(this.group.getWorldQuaternion(_q2)); }
      solveLegIK(K[side + 'UpperLeg'], K[side + 'LowerLeg'], foot, this.group.localToWorld(_a));
      this._kneeOut(side, _q, THREE.MathUtils.clamp((drop - 0.12) / 0.16, F && side !== kickSide ? F.w : 0, 1));
      foot.quaternion.copy(foot.parent.getWorldQuaternion(_q2).invert().multiply(_q));
    }
    if (F) this.kick.leg(F, this.group, _gq, this.surface, this._dt || 1 / 60);
    this.body.updateMatrixWorld(true);
    this._stopFists();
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
        hand.getWorldPosition(_a); fore.getWorldPosition(_b);
        _c.copy(_a).sub(_b).normalize().multiplyScalar(BOXER.gloveReach).add(_a);            // 拳の中心
        _d.copy(_c).sub(S.p).applyQuaternion(_q2);
        const r = Math.hypot(_d.x, _d.z), min = S.R + FIST_R;
        if (r >= min || Math.abs(_d.y) > S.H / 2 + FIST_R) break;
        const push = _d.set(_d.x / (r || 1) * (min - r), 0, _d.z / (r || 1) * (min - r)).applyQuaternion(S.q);
        hand.getWorldQuaternion(_q);
        solveLegIK(this.kb[side + 'UpperArm'], fore, hand, _a.add(push));
        hand.quaternion.copy(fore.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(_q));
        hand.updateMatrixWorld(true);
      }
    }
  }

  /** 当たり判定は、見えている空手家の拳で行う */
  checkHit(...args) {
    if (this.kick.now || this.kick.hit) return this.kick.takeHit();
    const own = this.bones;
    this.bones = this.kb;
    try { return super.checkHit(...args); } finally { this.bones = own; }
  }
}
