// 回し蹴り(左右のハイ・ミドル・ロー)と後ろ回し蹴り(左右)。回し蹴りの元の動きは assets/spinRoundhouseRight.json(右の回し蹴り → 振り抜いて1回転)。
//  - 左は左右反転、ミドルとローは、同じ動きの蹴り足の高さと上体の倒しを変えて作る
//  - 軸足は、床についている間はつま先の位置を動かさない。構えに戻るときは、軸足を基準に立ち位置を決めて蹴り足を下ろす
//  - 空振り: 元の動きのとおり振り抜いて1回転し、構えに戻る
//  - ヒット: 当たった瞬間に、伸びきった姿勢(STRIKE のコマ)で一瞬止まり、足を引いて構えに戻る。
//    すねの位置は、そのコマでバッグのへこみにちょうど収まるように決める
//  - ヒットしたときの引き足は、左が assets/leftKickReturn.json(膝を前に畳んで下ろす。ハイの動き)、
//    右が assets/rightKickReturn.json(体の横から回して後ろへ下ろす。ミドルの動き)。それぞれ3つの高さに使う
//  - 後ろ回し蹴り(KICKS の spinL / spinR)は assets/spinHookKickRight.json が元。左は左右反転。かかとで、回し蹴りとは反対の側から当てる。
//    ヒットしたら一瞬止まり、膝を畳んでバッグをかわしながら、同じ向きに回りきって着地する
//  - 飛び後ろ蹴り(KICKS の jumpL / jumpR)は assets/jumpBackKickRight.json が元。ダッキングから跳び、背中を向けて、かかとを正面から突き刺す。
//    空中(plantEnd〜land)では軸足を留めず、着地した所でまた留める
// 座標はモデル全体の座標系(+Z = 正面、+X = 本人の左、+Y = 上)
import * as THREE from 'three';
import { rotateBoneWorld, solveLegIK } from './boxer.js';

/** h: 当てる高さ [m](null = 元の動きのまま)、tilt: 上体の倒し(元の動き = 1)、impulse: 撃力 [N·s] */
const HEIGHTS = {
  high: { label: 'ハイキック', h: null, tilt: 1, impulse: 38 },
  mid: { label: 'ミドルキック', h: 1.12, tilt: 0.7, impulse: 44 },
  low: { label: 'ローキック', h: 0.62, tilt: 0.35, impulse: 34 },
  spin: { label: '後ろ回し蹴り', h: null, tilt: 1, impulse: 54, move: 'spin' },
  jump: { label: '飛び後ろ蹴り', h: null, tilt: 1, impulse: 62, move: 'jump' },
};
export const KICKS = {};
for (const k in HEIGHTS) for (const side of ['L', 'R']) {
  KICKS[k + side] = { ...HEIGHTS[k], height: k, side, label: (side === 'L' ? '左' : '右') + HEIGHTS[k].label, impulse: HEIGHTS[k].impulse * (side === 'L' ? 0.88 : 1) };
}
const FPS = 30;
/**
 * 元の動きごとのコマの割り当て。strike: 脚が伸びきって当たる、window: 当たりを調べる範囲、missOut: 空振りで構えへ戻し始める、
 * blend: 構えから入るコマ数(このあと軸足は plantEnd まで床についている)、rate: 入りの速さ(左は足の入れ替えがあるので遅い)、
 * land: 着地するコマ、fin: 当たってから、立ち位置を構えへ移し始めるまでのコマ、margin: バッグの下の端から、当てる所まで最低限あける長さ [m]、hop: バッグが近いとき、踏み切る前に下がらずに空中へ回す距離 [m]、
 * from: バッグの正面から見た当てる所の角度(省略 = angle)、heel: かかとで当てる、deep: 膝をいちばん深く畳むコマ、
 * r: 当てる所の太さ [m]、angle: 当たる瞬間の脚の、正面からの角度 [rad]、near: 前へ踏み込める限度 [m]、reaim: 蹴りの途中で狙いを直してよい距離 [m]、adapt: 高さを変える割合
 */
const MOVES = {
  round: { strike: 7, window: [6.1, 7.8], missOut: { L: 19, R: 19 }, blend: { L: 3, R: 3 }, plantEnd: 15, rate: { L: 0.7, R: 1 }, r: 0.058, angle: 0.3, near: -0.1, reaim: 0.18, adapt: (f) => smooth((f - 2) / 3) * (1 - smooth((f - 9) / 4)) },
  spin: { strike: 13, window: [11.7, 13.9], missOut: { L: 18, R: 24 }, blend: { L: 4, R: 3 }, plantEnd: 99, rate: { L: 0.5, R: 1 }, r: 0.045, angle: 0.15, heel: true, deep: 17, near: 0.12, reaim: 0.3, adapt: (f) => smooth((f - 6) / 5) * (1 - smooth((f - 16) / 4)) },
  jump: { strike: 10, window: [8.6, 10.9], missOut: { L: 18, R: 24 }, blend: { L: 4, R: 3 }, plantEnd: 6, land: 17, fin: 11.6, hop: 0.3, margin: 0.2, rate: { L: 0.5, R: 1 }, r: 0.045, angle: 0, from: Math.PI / 2, near: 0.15, reaim: 0.3, heel: true, deep: 13, adapt: (f) => smooth((f - 6) / 3) * (1 - smooth((f - 12) / 4)) },
};
/** 後ろ回し蹴りがヒットしたあと: [当たってからのコマ, 元の動きのコマ, 膝を余分に畳む割合]。左は、蹴り足を前に下ろすとそのまま構えになる */
const SPIN_BACK = [[0, 13, 0], [3.4, 13, 0], [5, 14, 0.55], [6.3, 15, 0.6], [7.6, 16, 0.4], [8.9, 17, 0], [10.2, 18, 0], [11.5, 19, 0], [12.8, 20, 0], [14.1, 21, 0], [15.4, 22, 0], [17, 24, 0]];
const SPIN_RETURN = { L: { low: 11, toStance: 21, keys: SPIN_BACK.slice(0, 7) }, R: { low: 14, toStance: 25, keys: SPIN_BACK } };
/** 飛び後ろ蹴りがヒットしたあと(形は SPIN_BACK と同じ)。足を引き戻して回り、軸足から着地する */
const JUMP_BACK = [[0, 10, 0], [3.4, 10, 0], [4.7, 11, 0], [5.9, 12, 0], [7, 13, 0], [8, 14, 0], [9, 15, 0], [10, 16, 0], [11, 17, 0], [12, 18, 0], [13.2, 19, 0], [14.4, 20, 0], [15.6, 21, 0], [16.8, 22, 0], [18.5, 24, 0]];
const JUMP_RETURN = { L: { low: 13, toStance: 22, keys: JUMP_BACK.slice(0, 10) }, R: { low: 16, toStance: 27, keys: JUMP_BACK } };
export const HIT_STOP = 0.07;                // ヒット: 空手家もバッグも止まる時間 [s]
const HOLD = HIT_STOP + 0.04;                // ヒット: 当たった姿勢を保つ時間 [s]
const SETTLE = 0.26, STEP = 0.16;            // 構えへ戻す時間、軸足を踏み直す時間 [s]
const RETURN_FIN = 4;                        // ヒット: 立ち位置を移し始めるコマ
const LEG_R = 0.058;                         // すねの太さ [m]
const SWING_W2 = 7.2;                        // バッグの振り子の速さの2乗(位置の先読み用)
const UP = new THREE.Vector3(0, 1, 0);
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), quat = () => new THREE.Quaternion();
const clamp = THREE.MathUtils.clamp, smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
/** 足を持ち上げる高さの形(すぐ上げて、最後に下ろす) */
const arc = (m) => Math.pow(Math.max(0, Math.sin(Math.PI * clamp(m, 0, 1))), 0.6);
/** 構えから蹴りへ入る割合。左は、前の足を引き始めから動かす */
const blendIn = (u, C, side) => (C === MOVES.round && side === 'L' && u < 1.4 ? (smooth(1.4 / C.blend.L) * u) / 1.4 : smooth(u / C.blend[side]));
const heading = (v) => Math.atan2(v.x, v.z);
const other = (n) => (n.startsWith('Left') ? 'Right' + n.slice(4) : n.startsWith('Right') ? 'Left' + n.slice(5) : /^Belt[LR]/.test(n) ? 'Belt' + (n[4] === 'L' ? 'R' : 'L') + n.slice(5) : n);

export class KickMotion {
  /** body: Karateka、clip: 回し蹴りの動き、returns: 引き足の動き { L, R }、spin: 後ろ回し蹴りの動き、jump: 飛び後ろ蹴りの動き */
  constructor(body, clip, returns, spin, jump) {
    this.b = body; this.now = null; this.next = null; this.hit = null; this.prevBag = null;
    this.names = [...new Set([...clip.boneNames, ...Object.keys(returns.L.keyframes[0].pose)])].filter((n) => body.kb[n]);
    const both = (clip) => {
      const R = clip.keyframes.map((k) => ({ f: k.frame, pos: v3(...k.modelPosition), q: Object.fromEntries(this.names.map((n) => [n, k.pose[n] ? quat().set(...k.pose[n]).normalize() : body.kb[n].quaternion.clone()])) }));
      const L = R.map((k) => ({ f: k.f, pos: v3(-k.pos.x, k.pos.y, k.pos.z), q: Object.fromEntries(this.names.map((n) => { if (!clip.boneNames.includes(n)) return [n, k.q[n]]; const q = k.q[other(n)]; return [n, quat().set(q.x, -q.y, -q.z, q.w)]; })) }));
      return { L, R };
    };
    const { L, R } = both(clip);
    // 左の蹴り足の、畳んで持ち上げる途中の形を置きかえる
    for (const { frame, q } of returns.L.swing.keys) {
      let i = L.findIndex((k) => k.f >= frame);
      if (L[i].f !== frame) { const a = L[i - 1], b = L[i], t = (frame - a.f) / (b.f - a.f); L.splice(i, 0, { f: frame, pos: a.pos.clone().lerp(b.pos, t), q: Object.fromEntries(this.names.map((n) => [n, a.q[n].clone().slerp(b.q[n], t)])) }); }
      L[i].q[returns.L.swing.bone] = quat().set(...q).normalize();
    }
    // follow は、蹴りの高さに合わせて脚を上げ下げする割合
    // 引き足: pose があるコマはその姿勢、at だけのコマは、蹴りの動きのそのコマまで巻き戻した姿勢
    const poses = (ret) => ({ ...ret, keys: ret.keyframes.map((k) => (k.pose ? { f: k.frame, follow: k.follow, pos: v3(...k.modelPosition), q: Object.fromEntries(this.names.map((n) => [n, k.pose[n] ? quat().set(...k.pose[n]).normalize() : body.kb[n].quaternion.clone()])) } : { f: k.frame, at: k.at })) });
    this.src = { round: { L, R }, spin: both(spin), jump: both(jump) };
    this.ret = { round: { L: poses(returns.L), R: poses(returns.R) }, spin: SPIN_RETURN, jump: JUMP_RETURN };
    // かかとの位置(足の骨から見た位置): 足首の下・後ろ
    this.heel = {};
    for (const side of ['Left', 'Right']) {
      const foot = body.kb[side + 'Foot'], f = this._pos(body.kb[side + 'Toe']).sub(this._pos(foot)).setY(0).setLength(-0.05);
      this.heel[side] = f.setY(-0.06).applyQuaternion(this._rot(foot).invert());
    }
    // 構えでは動かさない骨(帯・つま先)の、もとの向き
    const driven = new Set(body.map.map((m) => m.name));
    this.loose = this.names.filter((n) => !driven.has(n)).map((n) => [body.kb[n], body.kb[n].quaternion.clone()]);
  }

  // ---- 骨の読み書き(モデル全体の座標系) ----
  _pos(bone) { return this.b.group.worldToLocal(bone.getWorldPosition(v3())); }
  _rot(bone) { return bone.getWorldQuaternion(quat()).premultiply(this.b.group.getWorldQuaternion(quat()).invert()); }
  _setHips(p, q) {
    const H = this.b.kb.Hips, g = this.b.group;
    H.position.copy(H.parent.worldToLocal(g.localToWorld(p.clone())));
    H.quaternion.copy(this._rot(H.parent).invert().multiply(q));
    H.updateMatrixWorld(true);
  }
  _setAnkle(side, p, q) {
    const K = this.b.kb, foot = K[side + 'Foot'];
    solveLegIK(K[side + 'UpperLeg'], K[side + 'LowerLeg'], foot, this.b.group.localToWorld(p.clone()));
    foot.quaternion.copy(this._rot(foot.parent).invert().multiply(q)); foot.updateMatrixWorld(true);
  }
  /** 蹴り足の、当てる所。回し蹴りはすね(ひざから7割)、後ろ回し蹴りと飛び後ろ蹴りはかかと */
  _shin(side, spec) { const K = this.b.kb; if (MOVES[spec.move]?.heel) return this.b.group.worldToLocal(this._heel(side)); return this._pos(K[side + 'LowerLeg']).lerp(this._pos(K[side + 'Foot']), 0.7); }

  /** かかと(世界座標) */
  _heel(side) { return this.b.kb[side + 'Foot'].localToWorld(this.heel[side].clone()); }

  /** 蹴りの入力。蹴っている途中なら、次の1本だけ予約する */
  start(kind) { if (this.now) this.next = kind; else this.now = { kind, spec: KICKS[kind], C: MOVES[KICKS[kind].move || 'round'], ret: this.ret[KICKS[kind].move || 'round'][KICKS[kind].side], u: 0, tau: 0, hitU: 0, landed: false, track: null, plant: null, fin: null, swung: false }; }

  /** 元の動きから、高さ h に当てる蹴りの全コマを作る */
  _bake(spec, h) {
    const { b } = this, K = b.kb, side = spec.side === 'L' ? 'Left' : 'Right', sup = other(side), hipBone = K[side + 'UpperLeg'];
    const move = spec.move || 'round', { strike: STRIKE, adapt: amount } = MOVES[move];
    const lay = (k, e = amount(k.f)) => { // 1コマの姿勢を作る(上体の倒しを弱めても、軸足は元の位置に残す)
      for (const n of this.names) K[n].quaternion.copy(k.q[n]);
      K.Hips.updateMatrixWorld(true);
      const q = this._rot(K.Hips), p = b.hipK.clone().add(k.pos);
      this._setHips(p, q);
      const foot = this._pos(K[sup + 'Foot']), footQ = this._rot(K[sup + 'Foot']);
      const twist = quat().set(0, q.y, 0, q.w).normalize(), swing = q.clone().multiply(twist.clone().invert());
      this._setHips(p, quat().slerp(swing.w < 0 ? swing.set(-swing.x, -swing.y, -swing.z, -swing.w) : swing, 1 - (1 - spec.tilt) * e).multiply(twist));
      if (e > 0 && spec.tilt < 1) this._setAnkle(sup, foot, footQ);
      return e;
    };
    const keys = this.src[move][spec.side];
    lay(keys.find((k) => k.f === STRIKE));
    const o = this._pos(hipBone), s = this._shin(side, spec).sub(o), len = s.length();
    const pitch = h == null ? 0 : Math.asin(clamp((h - o.y) / len, -0.95, 0.95)) - Math.asin(s.y / len);
    const make = (k, amt) => {
      const e = lay(k, amt);
      if (e > 0) { // 蹴り足の高さを変える
        const d = this._pos(K[side + 'LowerLeg']).add(this._pos(K[side + 'Foot'])).multiplyScalar(0.5).sub(this._pos(hipBone)).setY(0).normalize();
        const axis = v3().crossVectors(d, UP).transformDirection(b.group.matrixWorld);
        rotateBoneWorld(hipBone, quat().setFromAxisAngle(axis, pitch * e)); hipBone.updateMatrixWorld(true);
      }
      const out = { f: k.f, q: {}, hip: this._pos(K.Hips), hipQ: this._rot(K.Hips), foot: {} };
      for (const n of this.names) out.q[n] = K[n].quaternion.clone();
      for (const x of ['Left', 'Right']) out.foot[x] = { p: this._pos(K[x + 'Foot']), q: this._rot(K[x + 'Foot']) };
      if (k.f === STRIKE) { out.o = this._pos(hipBone); out.s = this._shin(side, spec); }
      return out;
    };
    const track = keys.map((k) => make(k));
    const ret = this.ret[move][spec.side], hit = track.find((k) => k.f === STRIKE);
    if (MOVES[move].deep) {
      // 膝を畳む: すねの向きを、いちばん深く畳むコマへ寄せる
      const shin = side + 'LowerLeg', deep = track.find((t) => t.f === MOVES[move].deep).q[shin]; track.fold = deep;
      track.back = ret.keys.map(([f, at, fold]) => {
        const k = track.find((t) => t.f === at); if (!fold) return { ...k, f };
        const q = { ...k.q, [shin]: k.q[shin].clone().slerp(deep, fold) };
        for (const n of this.names) K[n].quaternion.copy(q[n]);
        this._setHips(k.hip, k.hipQ);
        return { ...k, f, q, foot: { ...k.foot, [side]: { p: this._pos(K[side + 'Foot']), q: this._rot(K[side + 'Foot']) } } };
      });
      return track;
    }
    track.back = ret.keys.map((k) => {
      if (k.at == null) return make(k, k.follow ?? (k.f < ret.low && spec.side === 'L' ? 1 : 0));
      const i = track.findIndex((t) => t.f > k.at) - 1, a = track[i], c = track[i + 1], t = (k.at - a.f) / (c.f - a.f), foot = {};
      for (const x of ['Left', 'Right']) foot[x] = { p: a.foot[x].p.clone().lerp(c.foot[x].p, t), q: a.foot[x].q.clone().slerp(c.foot[x].q, t) };
      return { f: k.f, q: Object.fromEntries(this.names.map((n) => [n, a.q[n].clone().slerp(c.q[n], t)])), hip: a.hip.clone().lerp(c.hip, t), hipQ: a.hipQ.clone().slerp(c.hipQ, t), foot };
    });
    if (ret.strike) { // 当たる瞬間の蹴り足の向きを直す(バッグが短くて高さを変えたときは、そのまま)
      const S = ret.strike;
      if (S.height === spec.height && h === spec.h) {
        const turn = (k, amt) => {
          for (const n of this.names) K[n].quaternion.copy(k.q[n]);
          this._setHips(k.hip, k.hipQ); K[S.bone].quaternion.multiply(quat().slerp(quat().set(...S.turn), amt)); K[S.bone].updateMatrixWorld(true);
          k.q[S.bone] = K[S.bone].quaternion.clone(); k.foot[side] = { p: this._pos(K[side + 'Foot']), q: this._rot(K[side + 'Foot']) };
          if (k.f === STRIKE) { k.o = this._pos(hipBone); k.s = this._shin(side, spec); }
        };
        turn(hit, 1); const next = track[track.indexOf(hit) + 1]; if (next) turn(next, 0.5);
      }
      track.back.unshift({ ...hit, f: 0 }, { ...hit, f: S.hold });
    }
    return track;
  }

  /** 蹴り始め: バッグの位置を先読みして、当たる瞬間のすねがバッグの横に来るように、動き全体の向きと位置を決める */
  _begin(N, surf) {
    const S = N.spec, C = N.C, sx = this._from(S), g = this.b.group;
    const low = surf.p.y - surf.H / 2 + (C.margin ?? 0.1), top = surf.p.y + surf.H / 2 - 0.1, strike = (t) => t.find((k) => k.f === C.strike);
    N.G = g.matrixWorld.clone(); N.GQ = g.getWorldQuaternion(quat());                    // 蹴り始めの体の位置と向き。動きはここを基準に置く
    N.track = this._bake(S, S.h == null ? null : clamp(S.h, low, top));
    N.h = strike(N.track).s.y;
    if (N.h < low || N.h > top) { N.h = clamp(N.h, low, top); N.track = this._bake(S, N.h); } // 短いバッグでは、当たる高さまで上げ下げする
    const bag = this._predict(N, surf), K = N.key = strike(N.track);
    N.dir = clamp(heading(bag), -0.7, 0.7);
    N.yaw = quat().setFromAxisAngle(UP, N.dir + sx * C.angle - heading(K.s.clone().sub(K.o)));
    N.move = this._moveTo(N, surf, bag); N.first = N.move.clone();
  }

  /** バッグのどちら側に当てるか(1 = 本人の左側)。後ろ回し蹴りは、回し蹴りの反対側 */
  _from(S) { return (S.side === 'L' ? 1 : -1) * (S.move === 'spin' ? -1 : 1); }

  /** 当たる瞬間のバッグの位置(蹴る高さでの中心)の先読み */
  _predict(N, surf) {
    const at = (s) => v3(0, N.h - s.p.y, 0).applyQuaternion(s.q).add(s.p), c = at(surf), w = Math.sqrt(SWING_W2);
    const T = Math.max(0, N.C.strike - 0.4 - N.u + Math.max(0, N.C.blend[N.spec.side] - N.u) * (1 / N.C.rate[N.spec.side] - 1)) / FPS;
    if (this.prevBag) { const v = c.clone().sub(at(this.prevBag)).divideScalar(this.prevBag.dt); c.multiplyScalar(Math.cos(w * T)).addScaledVector(v, Math.sin(w * T) / w); }
    return c.setY(0).applyMatrix4(N.G.clone().invert()).setY(0);
  }
  /** すねがバッグの横に当たる、動き全体の位置 */
  _moveTo(N, surf, bag) {
    const sx = this._from(N.spec), A = N.C.from ?? N.C.angle;
    const m = v3(sx * Math.cos(A), 0, -Math.sin(A)).multiplyScalar(surf.R + N.C.r - surf.peak(N.spec.height, N.spec.impulse, N.h - surf.p.y)).applyAxisAngle(UP, N.dir).add(bag).sub(N.key.s.clone().applyQuaternion(N.yaw)).setY(0);
    m.x = clamp(m.x, -0.45, 0.45); m.z = clamp(m.z, -1.15, N.C.near);   // 踏み込める範囲。これより遠いバッグには届かない
    return m;
  }

  /** 時間を進める(体の位置を動かす前に呼ぶ) */
  advance(dt, moving = false) {
    const N = this.now; if (!N) return;
    if (!N.track) return;
    if (N.landed && N.tau * FPS > N.ret.low && (this.next || moving)) dt *= 2;
    if (N.fin) { // 構えへ戻す: 立ち位置と向きを、軸足に合わせた所へ移していく
      const F = N.fin, k = smooth((F.t += dt) / SETTLE);
      this.b.pos.set(F.p0.x + (F.p1.x - F.p0.x) * k, F.p0.y + (F.p1.y - F.p0.y) * k); this.b.yaw = F.y0 + F.dy * k;
      if (F.t >= F.end) { const n = this.next; this.now = this.next = null; if (n) this.start(n); return; }
    }
    if (N.landed) N.tau += dt;
    else {
      N.from = N.u; N.u += dt * FPS * (N.u < N.C.blend[N.spec.side] ? N.C.rate[N.spec.side] : 1);
      if (!N.swung && N.u > N.C.strike - 2.5) { N.swung = true; this.b.onEvent?.('swing', 'kick'); }
      if (N.C.land && N.from < N.C.plantEnd && N.u >= N.C.plantEnd) this.b.onEvent?.('push');   // 踏み切り
    }
  }

  /** 構えへ戻し始める: 構えたときの軸足が、今ついている所に来るように、立ち位置とバッグへの向きを決める */
  _finish(N, sup, base) {
    const b = this.b, F = base.foot[sup], a = b.kb[sup + 'Toe'].position.clone().applyQuaternion(F.q).add(F.p), p = new THREE.Vector2(b.pos.x, b.pos.y);
    let yaw = b.yaw;
    for (let i = 0; i < 8; i++) {
      p.set(N.plant.x - a.x * Math.cos(yaw) - a.z * Math.sin(yaw), N.plant.z + a.x * Math.sin(yaw) - a.z * Math.cos(yaw));
      const d = p.length(), min = b.keepDist + 0.02; if (d < min) p.multiplyScalar(min / Math.max(d, 1e-3));   // バッグに近すぎる所には立たない
      yaw = Math.atan2(-p.x, -p.y);
    }
    const x = p.x + a.x * Math.cos(yaw) + a.z * Math.sin(yaw), z = p.y - a.x * Math.sin(yaw) + a.z * Math.cos(yaw), far = Math.hypot(x - N.plant.x, z - N.plant.z);
    let dy = yaw - b.yaw; dy -= Math.round(dy / (Math.PI * 2)) * Math.PI * 2;
    N.fin = { t: 0, p0: b.pos.clone(), p1: p, y0: b.yaw, dy, far, to: v3(x, N.plant.y, z), end: N.landed ? N.ret.toStance / FPS - N.tau : SETTLE + (far > 0.03 ? STEP - 0.03 : 0) };
  }

  /** コマ u の姿勢を、構え(base)と混ぜて骨へ書く。w: 蹴りの割合 */
  _write(N, u, w, base, T = N.track) {
    const b = this.b, K = b.kb; let i = 0; while (i < T.length - 2 && u >= T[i + 1].f) i++;
    const A = T[i], B = T[i + 1], k = clamp((u - A.f) / (B.f - A.f), 0, 1);
    const toG = b.group.matrixWorld.clone().invert().multiply(N.G), turn = b.group.getWorldQuaternion(quat()).invert().multiply(N.GQ).multiply(N.yaw);
    const hop = N.C.hop && T === N.track ? clamp(-N.move.z, 0, N.C.hop) * (1 - smooth((u - N.C.plantEnd) / (N.C.strike - N.C.plantEnd))) : 0;
    const place = (p) => { p.applyQuaternion(N.yaw).add(N.move).z += hop; return p.applyMatrix4(toG); };
    for (const n of this.names) if (n !== 'Hips') K[n].quaternion.copy(base.q[n]).slerp(A.q[n].clone().slerp(B.q[n], k), w);
    const hip = place(A.hip.clone().lerp(B.hip, k)), hipQ = A.hipQ.clone().slerp(B.hipQ, k).premultiply(turn);
    this._setHips(base.hip.clone().lerp(hip, w), base.hipQ.clone().slerp(hipQ, w));
    const kickSide = N.spec.side === 'L' ? 'Left' : 'Right', sup = other(kickSide), F = N.fin;
    for (const side of ['Left', 'Right']) {
      const f0 = A.foot[side], f1 = B.foot[side], p = place(f0.p.clone().lerp(f1.p, k)), q = f0.q.clone().slerp(f1.q, k).premultiply(turn), o = base.foot[side];
      const toe = K[side + 'Toe'].position, tq = o.q.clone().slerp(q, w), rest = toe.clone().applyQuaternion(o.q).add(o.p);   // 構えたときのつま先
      if (side === sup && N.plant) { // 軸足: つま先を床の1点に留めて、そこを支点に回す
        const at = b.group.worldToLocal(N.plant.clone());
        let hold = 1, lift = 0;
        if (F) { const m = clamp((F.t - (F.end - STEP)) / STEP, 0, 1); at.lerp(T === N.track.back ? rest : b.group.worldToLocal(F.to.clone()), smooth(m)); lift = arc(m) * 0.06 * Math.min(1, F.far / 0.08); }
        else if (!N.landed && !N.replant) hold = 1 - smooth((u - N.C.plantEnd) / 1.5);      // 空振り: 元の動きの踏みかえへ
        if (hold > 0) {
          const own = toe.clone().applyQuaternion(q).add(p).y;
          at.y = (T === N.track.back ? Math.min(own, at.y + 0.005) : own) * (F ? w : 1) + (F ? rest.y * (1 - w) : 0) + lift;
          this._setAnkle(side, p.lerp(at.sub(toe.clone().applyQuaternion(tq)), hold), tq); continue;
        }
      }
      if (T === N.track.back && !N.track.fold) { // 引き足: 動きのとおりに下ろす(床より下へは行かせない)
        const at = this._pos(K[side + 'Foot']); if (at.y < b.ankK - 0.012) this._setAnkle(side, at.setY(b.ankK - 0.012), this._rot(K[side + 'Foot']));
        continue;
      }
      if (w >= 1 && p.y >= b.ankK - 0.02) continue;
      // 足を置き直すときは、持ち上げて運び、横の動きが終わってから下ろす
      const m = 1 - w, far = Math.hypot(p.x - o.p.x, p.z - o.p.z), h = smooth(Math.min(1, m / 0.8)), at = p.clone().lerp(o.p, h);
      at.y = Math.max(b.ankK - 0.012, p.y + (o.p.y - p.y) * m + 0.07 * arc(m) * Math.min(1, far / 0.12));
      this._setAnkle(side, at, tq);
    }
  }

  _toe(side) { return this.b.kb[side + 'Toe'].getWorldPosition(v3()); }

  /** すね〜つま先の点(世界座標) */
  _points(side) {
    const K = this.b.kb, at = (n) => K[side + n].getWorldPosition(v3()), a = at('LowerLeg'), b = at('Foot'), c = at('Toe'), out = [];
    for (let i = 2; i <= 8; i++) out.push(a.clone().lerp(b, i / 8));
    for (let i = 1; i <= 3; i++) out.push(b.clone().lerp(c, i / 3));
    if (this.now?.C.heel) out.push(this._heel(side));
    return out;
  }
  /** いちばん深くめり込んだ点: { d: 深さ [m], i, p: 点, l: バッグの座標での点 } */
  _deepest(side, surf) {
    const qi = surf.q.clone().invert(); let best = { d: -1 };
    this._points(side).forEach((p, i) => {
      const l = p.clone().sub(surf.p).applyQuaternion(qi), d = Math.abs(l.y) > surf.H / 2 + 0.03 ? -1 : surf.R + LEG_R - Math.hypot(l.x, l.z);
      if (d > best.d) best = { d, i, p, l };
    });
    return best;
  }

  /** 構えの姿勢ができたあとに呼ぶ。蹴りの姿勢を重ね、当たりを調べる */
  apply(surf, dt) {
    const N = this.now, K = this.b.kb;
    for (const [bone, q] of this.loose) bone.quaternion.copy(q);
    if (N && surf) {
      const base = { q: {}, hip: this._pos(K.Hips), hipQ: this._rot(K.Hips), foot: {} };
      for (const n of this.names) base.q[n] = K[n].quaternion.clone();
      for (const x of ['Left', 'Right']) base.foot[x] = { p: this._pos(K[x + 'Foot']), q: this._rot(K[x + 'Foot']) };
      if (!N.track) this._begin(N, surf);
      else if (!N.landed && N.u < N.C.strike - 1) { // 揺れているバッグに合わせて、当たる直前まで少しだけ狙いを直す
        const to = this._moveTo(N, surf, this._predict(N, surf)).sub(N.first).clampLength(0, N.C.reaim).add(N.first);
        N.move.lerp(to, 0.3);
      }
      const side = N.spec.side === 'L' ? 'Left' : 'Right', sup = other(side);
      if (!N.fin && (N.landed ? N.tau >= (N.C.fin ?? RETURN_FIN) / FPS : N.u >= N.C.missOut[N.spec.side])) { if (!N.landed) N.plant = N.lastToe; this._finish(N, sup, base); }
      const back = N.landed && N.track.back, lastF = back && back[back.length - 1].f;
      const back1 = back && clamp((N.tau * FPS - lastF) / (N.ret.toStance - lastF), 0, 1);
      const out = back ? 1 - (N.track.fold ? smooth(back1) : back1) : N.fin ? 1 - smooth(N.fin.t / SETTLE) : 1;
      if (!N.landed) {
        // 振っている間は、1フレームの動きを細かく刻んで、触れた瞬間を見つける
        if (N.u > N.C.window[0] && N.from < N.C.window[1]) {
          let u = Math.max(N.from, N.C.window[0]), prev = null; const end = Math.min(N.u, N.C.window[1]);
          for (; !N.landed; u = Math.min(end, u + 0.1)) {
            this._write(N, u, 1, base);
            const c = this._deepest(side, surf), pts = this._points(side);
            if (c.d > 0) {
              if (!prev) { this._write(N, u - 0.1, 1, base); prev = this._points(side); this._write(N, u, 1, base); }
              const v = c.p.clone().sub(prev[c.i]), qi = surf.q.clone().invert(), n = v3(c.l.x, 0, c.l.z).normalize();
              if (v.clone().applyQuaternion(qi).dot(n) < 0) { this._land(N, u, c, v, n, surf, side); this._write(N, N.u, 1, base); }
            }
            prev = pts;
            if (u >= end) break;
          }
        }
        if (!N.landed) this._write(N, N.u, blendIn(N.u, N.C, N.spec.side) * out, base);
        if (!N.plant && N.u >= N.C.blend[N.spec.side]) N.plant = this._toe(sup);
        if (N.C.land && !N.replant && N.u >= N.C.land) { N.plant = this._toe(sup); N.replant = true; this.b.onEvent?.('land'); }   // 着地
      } else {
        // 当たった姿勢で止まる → 足を引く
        this._write(N, Math.min(N.tau * FPS, lastF), out, base, back);
        if (N.C.land && !N.plant && N.tau * FPS >= N.ret.keys.find((k) => k[1] === N.C.land)[0]) { N.plant = this._toe(sup); this.b.onEvent?.('land'); }   // 着地
        if (N.tau >= HOLD && N.track.fold) {
          // 後ろ回し蹴り: バッグに当たらなくなるまで、膝を深く畳む
          const shin = K[side + 'LowerLeg'], own = shin.quaternion.clone();
          for (let i = 1; i <= 12 && this._deepest(side, surf).d > (surf.sink || 0) + 0.02; i++) { shin.quaternion.copy(own).slerp(N.track.fold, (i / 12) * out); shin.updateMatrixWorld(true); }
        } else if (N.tau >= HOLD) {
          // 戻ってきたバッグに脚がめり込むなら、外へよける
          const step = quat().setFromAxisAngle(UP, (side === 'Left' ? 1 : -1) * 0.03);
          for (let i = 0; i < 30 * out && this._deepest(side, surf).d > (surf.sink || 0) + 0.02; i++) { rotateBoneWorld(K[side + 'UpperLeg'], step); K[side + 'UpperLeg'].updateMatrixWorld(true); }
        }
      }
    }
    if (N?.track) N.lastToe = this._toe(N.spec.side === 'L' ? 'Right' : 'Left');
    if (surf) this.prevBag = { p: surf.p.clone(), q: surf.q.clone(), dt: Math.max(dt, 1e-3) };
  }

  _land(N, u, c, v, n, surf, side) {
    N.landed = true; N.hitU = u; if (N.C.land) N.plant = null; N.u = Math.max(u, N.C.strike); N.tau = 0;   // 触れたら、伸びきったコマの姿勢にそろえる
    // へこみの傾き: すねの向きを、バッグの面に沿った座標(横, 縦)で表す
    const K = this.b.kb, leg = K[side + 'Foot'].getWorldPosition(v3()).sub(K[side + 'LowerLeg'].getWorldPosition(v3())).applyQuaternion(surf.q.clone().invert());
    const slope = N.C.from ? Math.PI / 2 : Math.atan2(leg.y, leg.x * n.z - leg.z * n.x);
    const point = v3(n.x * surf.R, clamp(c.l.y, -surf.H / 2, surf.H / 2), n.z * surf.R).applyQuaternion(surf.q).add(surf.p), normal = n.clone().applyQuaternion(surf.q);
    const dir = v.normalize().addScaledVector(normal, -0.6); dir.y *= 0.3;
    this.hit = { point, dir: dir.normalize(), normal, impulse: N.spec.impulse, kind: N.kind, slope };
  }
  /** 当たりを1回だけ渡す。leg: その瞬間の [ひざ, 足首, つま先](世界座標) */
  takeHit() {
    const h = this.hit; this.hit = null;
    if (h) {
      const side = h.kind.endsWith('L') ? 'Left' : 'Right';
      h.leg = ['LowerLeg', 'Foot', 'Toe'].map((n) => this.b.kb[side + n].getWorldPosition(v3()));
      if (KICKS[h.kind].move === 'spin') h.leg[2] = this._heel(side);
      if (KICKS[h.kind].move === 'jump') h.leg = [h.leg[1], this._heel(side), h.leg[2]];   // 足の裏の形
    }
    return h;
  }
}
