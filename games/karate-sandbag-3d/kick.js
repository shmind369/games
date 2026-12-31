// 回し蹴り(左右のハイ・ミドル・ロー)。空手家のモデルの骨へ直接重ねる。
//  軸足で立って腰を返し、膝をたたんで上げ、外から内へ振り抜いて、すね〜足の甲をバッグの横へ当てる → 膝をたたんで戻す。
//  向きは「蹴る側の座標」で書く: +X = 蹴る足の側(外)、+Y = 上、+Z = 正面(バッグ)。左右は X の符号だけで入れ替わる
import * as THREE from 'three';
import { rotateBoneWorld, solveLegIK } from './boxer.js';

const D = Math.PI / 180;
/**
 * h: 当てる高さ [m]、imp: 当たる時刻 [s]、dur: 全体の長さ [s]、reach: 股関節から当てる所までの長さ [m]
 * hip / torso: 腰・胸を返す角度(正面から)、lean: 上体を後ろへ倒す角度、rise: かかとを上げて伸び上がる量 [m]、impulse: 撃力 [N·s]
 */
const HEIGHTS = {
  high: { label: 'ハイキック', h: 1.6, imp: 0.31, dur: 0.76, reach: 0.86, hip: 84 * D, torso: 52 * D, lean: 34 * D, rise: 0.05, impulse: 38 },
  mid: { label: 'ミドルキック', h: 1.18, imp: 0.27, dur: 0.68, reach: 0.74, hip: 76 * D, torso: 44 * D, lean: 20 * D, rise: 0.035, impulse: 44 },
  low: { label: 'ローキック', h: 0.62, imp: 0.23, dur: 0.6, reach: 0.72, hip: 64 * D, torso: 36 * D, lean: 5 * D, rise: 0.0, impulse: 34 },
};
export const KICKS = {};
for (const k in HEIGHTS) for (const side of ['L', 'R']) {
  // 左(前足)は奥足より少し軽い
  KICKS[k + side] = { ...HEIGHTS[k], side, label: (side === 'L' ? '左' : '右') + HEIGHTS[k].label, impulse: HEIGHTS[k].impulse * (side === 'L' ? 0.88 : 1) };
}
const LEG_R = 0.058;                 // すねの太さ [m](バッグの表面で止める)
const STEP_MAX = 0.5, STEP_BACK = 0.2; // 間合いを合わせる軸足の踏み込み・引き足の最大 [m]
const UP = new THREE.Vector3(0, 1, 0);
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), quat = () => new THREE.Quaternion();
const smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const mix = (a, b, k) => a + (b - a) * k;

/** 2本の軸(向き a、直交する向き b)の組を、別の組へ回す回転 */
function frameTurn(a0, b0, a1, b1) {
  const basis = (a, b) => { const x = a.clone().normalize(), z = b.clone().projectOnPlane(x).normalize(); return new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z); };
  return quat().setFromRotationMatrix(basis(a1, b1).multiply(basis(a0, b0).transpose()));
}

export class KickMotion {
  /** body: Karateka */
  constructor(body) {
    this.b = body; this.now = null; this.next = null; this.hit = null;
    // 基準の姿勢(モデル全体の座標系)での脚の向き。基準ではひざの皿は正面(+Z)を向く
    const K = body.kb, at = (n) => K[n].getWorldPosition(v3());
    this.rest = {};
    for (const s of ['Left', 'Right']) {
      const q = (n) => K[s + n].getWorldQuaternion(quat());
      this.rest[s] = {
        thigh: at(s + 'LowerLeg').sub(at(s + 'UpperLeg')).normalize(), shin: at(s + 'Foot').sub(at(s + 'LowerLeg')).normalize(),
        q: [q('UpperLeg'), q('LowerLeg'), q('Foot')],
      };
    }
  }

  /** 蹴りの入力。蹴っている途中なら、次の1本だけ予約する */
  start(kind) {
    if (this.now) { this.next = kind; return; }
    const spec = KICKS[kind];
    this.now = { kind, spec, t: 0, landed: false, prev: null };
    this.b.onEvent?.('swing', 'hookKick');
  }
  advance(dt) {
    if (!this.now) return;
    this.now.t += dt;
    if (this.now.t >= this.now.spec.dur) { const n = this.next; this.now = this.next = null; if (n) this.start(n); }
  }

  /** 今の蹴りの、体(腰・胸・頭)の回転と軸足の動き。karateka.js が骨へ写す前に呼ぶ。蹴っていなければ null */
  frame(gq, dist, R, bottomY, topY) {
    const N = this.now; if (!N) return null;
    const S = N.spec, t = N.t, sx = S.side === 'L' ? 1 : -1, d = this.b.bones;
    // 体の返し: 当たる少し前に返しきり、当てたあと構えへ戻す
    const w = t < S.imp ? smooth(t / (S.imp * 0.92)) : 1 - smooth((t - S.imp - 0.1) / (S.dur - S.imp - 0.12));
    const facing = (bone) => { const f = v3(0, 0, 1).applyQuaternion(bone.getWorldQuaternion(quat()).premultiply(gq)); return Math.atan2(f.x, f.z); };
    const turn = (bone, yaw) => quat().setFromAxisAngle(UP, (-sx * yaw - facing(bone)) * w);
    const lean = (k) => quat().setFromUnitVectors(UP, v3(-sx * 0.12 * Math.sin(S.lean * k), Math.cos(S.lean * k), -Math.sin(S.lean * k)).normalize()).slerp(quat(), 1 - w);
    // 当てる高さ: 短いバッグでは、バッグに当たる所まで上げ下げする
    const h = THREE.MathUtils.clamp(S.h, bottomY + 0.1, topY - 0.1);
    return {
      S, t, sx, w, h, dist, R,
      hips: lean(0.55).multiply(turn(d.Hips, S.hip)), torso: lean(1).multiply(turn(d.Chest, S.torso)),
      neck: lean(0.7).multiply(turn(d.Chest, S.torso * 0.4 + facing(d.Neck) * -sx * 0.6)), head: lean(0.35),
    };
  }

  /** 腰の位置: 軸足の上へ体重を移し、バッグとの間合いを踏み込みで合わせる。hip: 今の腰、sup: 軸足の足首(どちらも空手家の座標) */
  place(F, hip, sup) {
    const { S, w, h, dist } = F, joint = 0.98 + S.rise, reach = Math.sqrt(Math.max(0.2, S.reach ** 2 - (h - joint) ** 2));
    const want = dist - reach - 0.06;                                   // 腰を置きたい前後の位置(返した腰の分だけ蹴る足の付け根が前へ出る)
    F.supZ = mix(sup.z, THREE.MathUtils.clamp(want, sup.z - STEP_BACK, sup.z + STEP_MAX), w);
    F.supMove = Math.abs(F.supZ - sup.z);
    hip.x = mix(hip.x, sup.x * 0.8, w); hip.z = mix(hip.z, F.supZ, w); hip.y = mix(hip.y, joint - 0.02, w);
  }

  /** 軸足: つま先の付け根を中心に、かかとをバッグの方へ返す。ankle / footQ を書き換える */
  support(F, ankle, footQ, toeLocal) {
    const { S, w, sx } = F, toe = toeLocal.clone().applyQuaternion(footQ).setY(0), yaw = Math.atan2(toe.x, toe.z);
    const r = quat().setFromAxisAngle(UP, (-sx * (S.hip + 12 * D) - yaw) * w);
    ankle.add(toe).sub(toe.clone().applyQuaternion(r));
    ankle.z += F.supZ - F.sup0; ankle.y += S.rise * w + 0.05 * Math.sin(Math.PI * w) * Math.min(1, F.supMove / 0.15); // 踏み込むときは足を浮かせて運ぶ
    footQ.premultiply(r);
  }

  /** 蹴る腕の側を下へ振って釣り合いを取る(q: 上腕・前腕の向き、dir: 今の向き) */
  arm(F, part, q, dir) {
    const k = smooth(F.t / F.S.imp) * F.w * (F.S === KICKS.lowL || F.S === KICKS.lowR ? 0.75 : 1);
    const to = (part === 'UpperArm' ? v3(0.62 * F.sx, -0.74, -0.25) : v3(0.4 * F.sx, -0.72, 0.5)).normalize();
    return q.premultiply(quat().setFromUnitVectors(dir, to).slerp(quat(), 1 - k * 0.9));
  }

  /** 蹴り足。group: 空手家のグループ、surf: バッグの今の形 */
  leg(F, group, gq, surf, dt) {
    const { S, t, sx, h, dist, R } = F, N = this.now, side = S.side === 'L' ? 'Left' : 'Right', K = this.b.kb, rest = this.rest[side];
    const bones = [K[side + 'UpperLeg'], K[side + 'LowerLeg'], K[side + 'Foot']];
    // 当てる向き: 股関節 → バッグの横(蹴る足の側)
    const hip = group.worldToLocal(bones[0].getWorldPosition(v3()));
    const aim = v3(sx * (R + LEG_R) * 0.9, h, dist).sub(hip).normalize();
    const out = (a, y = 0) => { const p = aim.clone().applyAxisAngle(UP, sx * a); p.y += y; return p.normalize(); }; // 外へ a だけ開いた向き
    const low = S.h < 0.8, high = S.h > 1.4;
    // [時刻, 太ももの向き, ひざの皿の向き, ひざの曲げ, 足首の伸ばし]
    const keys = [
      [S.imp * 0.42, v3(0.62 * sx, low ? -0.45 : high ? 0.02 : -0.12, 0.66), v3(-0.35 * sx, 0.6, 0.62), low ? 1.55 : 1.95, 0.5],
      [S.imp * 0.74, out(44 * D, low ? 0.28 : high ? -0.06 : 0.02), v3(-0.72 * sx, 0.6, 0.35), low ? 1.35 : 1.75, 0.9],
      [S.imp, out(0), v3(-0.92 * sx, 0.38, 0.05), 0.1, 1.05],
      [S.imp + 0.06, out(-14 * D), v3(-0.94 * sx, 0.34, 0), 0.06, 1.05],
      [S.imp + 0.21, out(30 * D, low ? 0.15 : -0.08), v3(-0.6 * sx, 0.68, 0.4), 1.5, 0.8],
      [S.dur - 0.05, v3(0.3 * sx, -0.75, 0.5), v3(-0.1 * sx, 0.4, 0.9), 0.9, 0.2],
    ];
    let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
    const A = keys[i], B = keys[i + 1], u = Math.max(0, Math.min(1, (t - A[0]) / (B[0] - A[0])));
    const k = i === 1 ? u * u * (1.6 - 0.6 * u) : i === 2 ? 1 - (1 - u) ** 2 : smooth(u);   // 当たる直前がいちばん速い
    const T = A[1].clone().normalize().applyQuaternion(quat().setFromUnitVectors(A[1].clone().normalize(), B[1].clone().normalize()).slerp(quat(), 1 - k));
    const f = A[2].clone().normalize().lerp(B[2].clone().normalize(), k).projectOnPlane(T).normalize(), bend = mix(A[3], B[3], k), point = mix(A[4], B[4], k);
    const shin = T.clone().multiplyScalar(Math.cos(bend)).addScaledVector(f, -Math.sin(bend));
    const fs = f.clone().multiplyScalar(Math.cos(bend)).addScaledVector(T, Math.sin(bend));
    const toe = fs.clone().multiplyScalar(Math.cos(point)).addScaledVector(shin, Math.sin(point)), sole = shin.clone().multiplyScalar(Math.cos(point)).addScaledVector(fs, -Math.sin(point));
    const Z = v3(0, 0, 1), want = [
      frameTurn(rest.thigh, Z, T, f).multiply(rest.q[0]), frameTurn(rest.shin, Z, shin, fs).multiply(rest.q[1]), frameTurn(v3(0, -1, 0), Z, sole, toe).multiply(rest.q[2]),
    ];
    // 構えの足から蹴り足へ、蹴り足から構えへ
    const w = Math.min(smooth(t / (S.imp * 0.4)), smooth((S.dur - t) / (S.dur - S.imp - 0.21)));
    const base = bones.map((b) => b.getWorldQuaternion(quat()).premultiply(gq));
    bones.forEach((b, n) => {
      const q = base[n].slerp(want[n], w);
      b.quaternion.copy(b.parent.getWorldQuaternion(quat()).premultiply(gq).invert().multiply(q));
      b.updateMatrixWorld(true);
    });
    // 床にもぐらせない
    const ankle = group.worldToLocal(bones[2].getWorldPosition(v3())), floor = this.b.ankK + 0.02 * w;
    if (ankle.y < floor) { const q = bones[2].getWorldQuaternion(quat()); ankle.y = floor; solveLegIK(...bones, group.localToWorld(ankle)); bones[2].quaternion.copy(bones[1].getWorldQuaternion(quat()).invert().multiply(q)); bones[2].updateMatrixWorld(true); }
    if (surf) this._contact(N, side, bones, surf, dt);
  }

  /** すね〜足の甲とバッグの当たり。初めて触れたら撃力を記録し、めり込む分は脚を外へ戻して表面で止める */
  _contact(N, side, bones, surf, dt) {
    const S = N.spec, sx = S.side === 'L' ? 1 : -1, qi = surf.q.clone().invert(), toe = this.b.kb[side + 'Toe'];
    const points = () => {
      const a = bones[1].getWorldPosition(v3()), b = bones[2].getWorldPosition(v3()), c = toe.getWorldPosition(v3()), out = [];
      for (let i = 0; i <= 8; i++) out.push(a.clone().lerp(b, i / 8));
      for (let i = 1; i <= 4; i++) out.push(b.clone().lerp(c, i / 4));
      return out;
    };
    const depth = (p) => { const l = p.clone().sub(surf.p).applyQuaternion(qi); return Math.abs(l.y) > surf.H / 2 + 0.03 ? -1 : surf.R + LEG_R - Math.hypot(l.x, l.z); };
    let pts = points(), deep = pts.map(depth), max = Math.max(...deep);
    if (max > 0 && !N.landed && N.prev && N.t > S.imp * 0.55 && N.t < S.imp + 0.12) {
      const i = deep.indexOf(max), v = pts[i].clone().sub(N.prev[i]).divideScalar(Math.max(dt, 1e-3));
      const l = pts[i].clone().sub(surf.p).applyQuaternion(qi), n = v3(l.x, 0, l.z).normalize();
      if (v.length() > 1.5 && v.clone().applyQuaternion(qi).dot(n) < 0) {
        N.landed = true;
        const point = v3(n.x * surf.R, THREE.MathUtils.clamp(l.y, -surf.H / 2, surf.H / 2), n.z * surf.R).applyQuaternion(surf.q).add(surf.p);
        v.y *= 0.4;
        this.hit = { point, dir: v.normalize(), normal: n.applyQuaternion(surf.q), impulse: S.impulse, kind: N.kind };
      }
    }
    const step = quat().setFromAxisAngle(UP, sx * 0.03);
    for (let i = 0; i < 40 && max > 0.004; i++) { rotateBoneWorld(bones[0], step); max = Math.max(...points().map(depth)); }
    N.prev = pts;
  }
  takeHit() { const h = this.hit; this.hit = null; return h; }
}
