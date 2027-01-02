// すり足の足さばき。両足のつま先を床の1点ずつに留めておき、体が動いたら片足ずつ、床すれすれに滑らせて置き直す
//  - 前へは前足から、後ろへは後ろ足から、横へは進む側の足から出す。もう片方の足が、あとから同じだけ寄る(寄り足)
//  - 足が着いている間は、つま先は床の上で動かない。腰の高さも変えない(跳ねない)
const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const wrap = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
export const STEP = {
  time: 0.15,        // 片足を運ぶ時間 [s]
  overlap: 0.85,     // 片足がここまで進んだら、もう片方を出し始める(1 = 着いてから)
  lift: 0.008,       // 足の浮き [m](床をこする高さ)
  off: 0.025,        // 止まっているとき、足の位置がこれより構えからずれたら直す [m]
  hurry: 0.45,       // 踏み込みが大きいときは、前の足がここまで進んだら後ろの足を寄せ始める
  steer: 2.5,        // 運んでいる途中で行き先が変わったとき、直せる速さ [m/s](残りは次の一歩で直す)
  turn: 0.22,        // 足の向きがこれより体とずれたら直す [rad]
};
const SIDES = ['Left', 'Right'];

export class Footwork {
  /** stand: 構えたときのつま先の位置(体の中心から見た [x, z])、low: しゃがんだときの位置 */
  constructor(stand, low) { this.stand = stand; this.lowAt = low; this.home = { ...stand }; this.foot = { Left: {}, Right: {} }; this.last = 'Right'; }
  /** しゃがむ度合い k(0〜1)に合わせて、足の置き場所を寄せる */
  squat(k) { this.sit = k > 0.3; for (const s of SIDES) this.home[s] = this.stand[s].map((v, i) => v + (this.lowAt[s][i] - v) * k); }
  /** 体が pos・yaw にあるときの、構えのつま先の位置 */
  spot(side, pos, yaw) { const [x, z] = this.home[side], c = Math.cos(yaw), s = Math.sin(yaw); return { x: pos.x + x * c + z * s, z: pos.y - x * s + z * c }; }
  /** 両足を構えの位置に置く */
  reset(pos, yaw) { for (const s of SIDES) this.foot[s] = { ...this.spot(s, pos, yaw), yaw, step: null, y: 0 }; }

  /**
   * vel: 体の動く速さ [m/s] (x, z) / goal: 踏み込みで体が行き着く所(なければ今の位置から先読みする)
   * lead: 先に出す足、time: その足を運ぶ時間(踏み込みのとき)
   */
  update(dt, pos, yaw, vel, goal = null, lead = null, time = STEP.time) {
    const speed = goal ? 0 : Math.hypot(vel.x, vel.z);
    const aim = (side, rest, hold) => this.spot(side, goal || { x: pos.x + vel.x * (rest + hold), y: pos.y + vel.z * (rest + hold) }, yaw);   // 着いたあと止まっている間の、真ん中で構えの位置になるように先へ置く
    for (const side of SIDES) {
      const F = this.foot[side], S = F.step; if (!S) continue;
      S.t += dt;
      const k = Math.min(1, S.t / S.time), e = smooth(k), to = aim(side, S.time - Math.min(S.t, S.time), speed > 0.05 ? STEP.time / 2 : 0);
      if (S.to) { const dx = to.x - S.to.x, dz = to.z - S.to.z, d = Math.hypot(dx, dz), m = Math.min(1, (STEP.steer * dt) / (d || 1)); to.x = S.to.x + dx * m; to.z = S.to.z + dz * m; }
      S.to = to;
      F.x = S.x + (to.x - S.x) * e; F.z = S.z + (to.z - S.z) * e; F.yaw = S.yaw + wrap(yaw - S.yaw) * e; F.y = STEP.lift * Math.sin(Math.PI * k);
      if (k >= 1) { F.step = null; F.y = 0; }
    }
    const far = (goal || this.sit) && SIDES.some((s) => { const h = this.spot(s, goal || pos, yaw), F = this.foot[s]; return Math.hypot(h.x - F.x, h.z - F.z) > (goal ? 0.2 : 0.1); });
    const busy = SIDES.filter((s) => this.foot[s].step);
    if (busy.length > 1 || (busy.length && this.foot[busy[0]].step.t < this.foot[busy[0]].step.time * (far ? (this.sit && !goal ? 0.1 : STEP.hurry) : STEP.overlap))) return;
    // 次に出す足: 構えの位置から、進む向きにいちばん遅れている足
    let best = null;
    for (const side of SIDES) {
      const F = this.foot[side]; if (F.step) continue;
      const h = this.spot(side, goal || pos, yaw), dx = h.x - F.x, dz = h.z - F.z, off = Math.hypot(dx, dz), turn = Math.abs(wrap(yaw - F.yaw));
      let late;
      if (speed > 0.05) { // 歩き始めは進む側の足から
        const [x, z] = this.home[side], c = Math.cos(yaw), s = Math.sin(yaw);
        late = (dx * vel.x + dz * vel.z) / speed + 0.02 * Math.sign(((x * c + z * s) * vel.x + (z * c - x * s) * vel.z)) + (side === this.last ? -0.03 : 0);
      } else { if (off < STEP.off && turn < STEP.turn) continue; late = off + turn * 0.3 + (side === lead ? 10 : 0); }
      if (!best || late > best.late) best = { side, late };
    }
    if (!best) return;
    const F = this.foot[best.side]; this.last = best.side;
    F.step = { t: 0, time: best.side === lead ? time : goal ? Math.max(0.1, time * 0.85) : this.sit ? 0.11 : STEP.time, x: F.x, z: F.z, yaw: F.yaw };
  }
  get moving() { return !!(this.foot.Left.step || this.foot.Right.step); }
}
