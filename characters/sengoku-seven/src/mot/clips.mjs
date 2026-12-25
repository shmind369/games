// 7人共通の動き: 待機 / 歩き / 抜刀して斬る。長さの単位はm、向きは +Z が前、+X が本人の左
import { V, Q, tr, ss, clamp, RAD } from './rig.mjs'; import * as T from 'three';
export const FPS = 30, px = .00354;
const mm = a => V(a).multiplyScalar(px);
export function sword(ch) { const no = ch === 'nobunaga', sh = ch === 'katsuie' ? V(4 * px, 0, 3 * px) : V(); const Pm = mm(no ? [55, 318, 90] : [35, 314, 97]).add(sh), Ts = mm(no ? [61, 272, 45] : [74, 264, 56]).add(sh), En = mm(no ? [99, 184, -44] : [141, 152, -66]).add(sh);
  const d = Ts.clone().sub(Pm).normalize(), e = mm([3.5, 5, 0]); e.addScaledVector(d, -e.dot(d)).normalize(); const c = En.clone().sub(Ts), L = c.length(), u = c.clone().normalize(), bul = V(3.5, 5, 0); bul.addScaledVector(u, -bul.dot(u)); const h = bul.length() * px, up = bul.normalize(), R = L * L / (8 * h);
  // 鞘のそりに沿った円弧。s だけ引き出した時の位置と向き
  const mid = Ts.clone().add(En).multiplyScalar(.5).addScaledVector(up, h), C = mid.clone().addScaledVector(up, -R), ax = u.clone().cross(up).normalize();
  const out = s => { const q = Q().setFromAxisAngle(ax, s / R * 1), rot = v => v.clone().applyQuaternion(q); const f = o => o; return { s: 'h', p: Ts.clone().sub(C).applyQuaternion(q).add(C).toArray(), d: rot(d).toArray(), e: rot(e).toArray() }; };
  const chk = out(.1); if (V(chk.p).sub(Ts).dot(u) > 0) { ax.negate(); } return { Pm, Ts, En, d, e, L, out }; }
// 物を握る手: c=握る点, th=親指の向き, n=手のひらが向く先
const GR = [.078, .048], hold = (c, th, n, s, x = {}) => { th = V(th).normalize(); n = V(n); n.addScaledVector(th, -n.dot(th)).normalize(); const f = x.right ? n.clone().cross(th) : th.clone().cross(n); return { s, p: V(c).addScaledVector(f, -GR[0]).addScaledVector(n, -GR[1]).toArray(), f: f.toArray(), n: n.toArray(), c: 1, ...x }; };
const D0 = { spine: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], head: [0, 0, 0], breath: 0, lookW: 0, look: null, kL: null, kR: null, kLw: 1, kRw: 1, spin: 0, freeR: 1, wind: [0, 0, 0] };
const act = o => t => { const S = {}; for (const k in { ...D0, ...o }) { const v = o[k] ?? D0[k]; S[k] = ['hL', 'hR', 'wp', 'period'].includes(k) ? v : typeof v === 'function' ? v(t) : tr(v, t); } return S; };
const foot = (x, z, yaw, L = []) => { const K = [[-9, { p: [x, 0, z], yaw, pitch: 0 }]]; let c = K[0][1]; for (const [t, d, nx, nz, ny, h = .1] of L) { const n = { p: [nx, 0, nz], yaw: ny ?? c.yaw, pitch: 0 }; K.push([t, c], [t + d * .25, { p: [c.p[0] + (nx - c.p[0]) * .12, h * .6, c.p[2] + (nz - c.p[2]) * .12], yaw: c.yaw, pitch: 22 }], [t + d * .65, { p: [c.p[0] + (nx - c.p[0]) * .72, h, c.p[2] + (nz - c.p[2]) * .72], yaw: (c.yaw + n.yaw) / 2, pitch: -4 }], [t + d, n]); c = n; } return t => { const g = f => tr(K.map(k => [k[0], f(k[1])]), t); return { p: g(k => k.p), yaw: g(k => k.yaw), pitch: g(k => k.pitch), roll: 0, air: false }; }; };
const sn = (t, T_, ph = 0) => Math.sin(2 * Math.PI * (t / T_ + ph));

export function clips(ch) { const W = sword(ch), KA = ch === 'katsuie', wx = KA ? 1.07 : 1, IN = W.out(0), arm = KA ? .03 : 0;
  // 左手は鞘の口もとを握る
  const gc = W.Ts.clone().addScaledVector(W.d, .095), Lsaya = hold(gc.toArray(), W.d.clone().negate().toArray(), [-.75, -.62, -.1], 'h', { e: [.75, -.35, -.8] });
  const Rrel = (dx = 0, dy = 0, dz = 0) => ({ s: 'b', p: [-.305 - arm + dx, .90 + dy, .05 + dz], f: [-.07, -1, .13 + dz * 1.4], n: [1, -.05, .1], c: .55, e: [-.5, -.1, -1] });
  const FX = .165 * wx, HY = .945;
  const idle = { T: 3, loop: true, S: act({ period: 3, hips: t => [0, HY - .004 + .005 * sn(t, 3, .25), .0], rot: t => [-7, 0, .35 * sn(t, 3)], spine: t => [.4 * sn(t, 3, .1), 2, 0], chest: t => [-1.3 * sn(t, 3, .15) - 1, 3, 0], head: t => [1 + .7 * sn(t, 3, 0), 2, 0], fL: foot(FX + .01, .075, 14), fR: foot(-FX - .02, -.06, -24), wp: [[0, IN]], wind: [.35, 0, -.9],
    hL: [[0, Lsaya]], hR: [[0, Rrel()], [1.5, Rrel(-.006, .008, .006)], [3, Rrel()]], x: t => ({ Blink: t > 2.2 && t < 2.32 ? 1 : 0 }) }) };
  // 歩き: その場。1周期で2歩
  const P = 1.06, st = .28, wf = (sg, ph) => t => { const f = wf0(sg, ph)(t); if (f.pitch < 0) f.p[1] += .245 * Math.sin(-f.pitch * RAD); return f; }, wf0 = (sg, ph) => t => { let u = ((t / P + ph) % 1 + 1) % 1; const G = .60, x = sg * .115 * wx; if (u < G) { const k = u / G, z = st - 2 * st * k; return { p: [x, 0, z], yaw: sg * 7, pitch: k < .16 ? -12 * (1 - k / .16) : k > .62 ? 34 * ss(.62, 1, k) : 0, roll: 0, air: false }; }
    const k = (u - G) / (1 - G), z = -st + 2 * st * (k * k * (3 - 2 * k)) , y = .085 * Math.sin(Math.PI * Math.min(1, k * 1.08)) ** .9; return { p: [x, Math.max(0, y || 0), z], yaw: sg * 7, pitch: 34 * (1 - ss(0, .45, k)) - 12 * ss(.45, 1, k), roll: 0, air: false }; };
  const wR = []; for (let i = -1; i <= 9; i++) wR.push([i * P / 2 - P * 0, i % 2 ? Rrel(.03, .03, .20) : Rrel(-.015, .035, -.20)]); // 右腕は左足と同じ向きに振る
  const walk = { T: P, loop: true, speed: 2 * st / (.60 * P), S: act({ period: P, hips: t => [.012 * sn(t, P, .02), HY - .034 + .012 * sn(t, P / 2, -.20), .02], rot: t => [-6 * Math.cos(2 * Math.PI * t / P), 2, 1.6 * sn(t, P, .02)], spine: t => [2, 5 * Math.cos(2 * Math.PI * t / P), -1 * sn(t, P)], chest: t => [1, 7 * Math.cos(2 * Math.PI * t / P), 0], head: t => [-3, -6 * Math.cos(2 * Math.PI * t / P), 0], fL: wf(1, 0), fR: wf(-1, .5), wp: [[0, IN]], wind: [0, 0, -2.2], hL: [[0, Lsaya]], hR: wR, x: () => ({}) }) };
  // 抜刀 → 横一文字 → 振りかぶり → 真っ向斬り → 残心
  const t0 = .62, t1 = .84, Ld = W.L * .97, g = (u, x = {}) => ({ s: 'g', u, c: 1, ...x }), gR = g(-.052, { e: [-.8, -.75, -.1] }), gL = g(ch === 'nobunaga' ? -.17 : -.19, { fix: 1, e: [.8, -.75, 0] });
  const wp = [[0, IN], [t0, IN]]; for (const [k, q] of [[.2, .06], [.4, .22], [.6, .47], [.8, .75], [1, 1]]) wp.push([t0 + (t1 - t0) * k, W.out(Ld * q)]);
  const r = (p, d, e) => ({ s: 'r', p, d, e });
  wp.push([.90, r([-.10, 1.33, .55], [.93, -.22, .30], [-.1, .75, .65])], [.96, r([-.17, 1.28, .56], [.45, .0, .89], [-.89, .05, .45])], [1.03, r([-.32, 1.26, .49], [-.45, .03, .89], [-.89, 0, -.45])], [1.12, r([-.50, 1.25, .36], [-.93, .06, .36], [-.36, 0, -.93])], [1.32, r([-.52, 1.24, .32], [-.95, .10, .28], [-.28, 0, -.95])],
    [1.48, r([-.42, 1.38, .32], [-.72, .66, .05], [-.66, -.72, -.1])], [1.62, r([-.22, 1.57, .27], [-.42, .85, -.25], [-.75, -.2, .6])], [1.80, r([-.01, 1.71, .20], [-.03, .86, -.50], [0, .50, .86])], [1.90, r([-.01, 1.71, .20], [-.03, .84, -.54], [0, .54, .84])], [1.98, r([-.005, 1.56, .36], [0, .80, .60], [0, -.60, .80])], [2.06, r([0, 1.27, .52], [0, -.02, 1], [0, -1, 0])], [2.14, r([0, 1.02, .50], [0, -.30, .95], [0, -.95, -.30])], [2.42, r([0, 1.00, .48], [0, -.27, .96], [0, -.96, -.27])], [2.85, r([0, 1.06, .44], [0, .33, .94], [0, -.94, .33])], [3.3, r([0, 1.06, .44], [0, .33, .94], [0, -.94, .33])]);
  const Ldn = { ...Lsaya };
  const draw = { T: 3.2, loop: false, S: act({ period: 3, hips: [[0, [0, HY, 0]], [.42, [0, HY - .085, .0]], [t0, [0, HY - .10, .02]], [t1, [0, HY - .10, .28]], [1.02, [0, HY - .135, .42]], [1.36, [0, HY - .13, .43]], [1.80, [0, HY - .035, .50]], [1.92, [0, HY - .04, .56]], [2.10, [0, HY - .17, .84]], [2.42, [0, HY - .165, .85]], [2.85, [0, HY - .10, .84]], [3.2, [0, HY - .10, .84]]],
    rot: [[0, [-7, 0, 0]], [.42, [6, 5, 0]], [t0, [8, 7, 0]], [t1, [22, 4, 0]], [1.03, [-6, 3, 0]], [1.14, [-24, 3, 0]], [1.36, [-26, 3, 0]], [1.80, [-4, -2, 0]], [1.92, [-2, -3, 0]], [2.10, [-4, 8, 0]], [2.42, [-4, 8, 0]], [2.85, [-10, 2, 0]], [3.2, [-10, 2, 0]]],
    spine: [[0, [0, 2, 0]], [.5, [5, 6, 0]], [t1, [4, 9, 0]], [1.12, [3, -9, 0]], [1.36, [3, -10, 0]], [1.80, [-7, 0, 0]], [1.92, [-8, 0, 0]], [2.10, [11, 0, 0]], [2.42, [10, 0, 0]], [2.85, [3, 0, 0]]],
    chest: [[0, [-1, 3, 0]], [.5, [5, 9, 0]], [t1, [2, 15, 0]], [1.12, [1, -16, 0]], [1.36, [1, -18, 0]], [1.80, [-9, -2, 0]], [1.92, [-10, -2, 0]], [2.10, [10, -4, 0]], [2.42, [9, -4, 0]], [2.85, [2, -4, 0]]],
    head: [[0, [1, 2, 0]], [.5, [-6, -20, 0]], [t1, [-4, -40, 0]], [1.12, [-3, 32, 0]], [1.36, [-3, 38, 0]], [1.80, [12, 5, 0]], [1.92, [14, 4, 0]], [2.10, [-14, 6, 0]], [2.42, [-13, 6, 0]], [2.85, [-3, 11, 0]]],
    fL: foot(FX + .01, .075, 14, [[1.44, .36, .13 * wx, .62, 10, .09]]), fR: foot(-FX - .02, -.06, -24, [[.62, .30, -.13 * wx, .60, -6, .10], [1.84, .24, -.12 * wx, 1.10, -4, .10]]), wp, wind: [0, 0, -.5],
    hR: [[0, Rrel()], [.16, { s: 'b', p: [-.24, .98, .28], f: [.45, -.35, .8], n: [.2, -.9, .1], c: .2, e: [-.8, -.6, -.3] }], [.42, gR], [3.3, gR]], hL: [[0, Ldn], [1.34, Ldn], [1.56, { s: 'b', p: [.14, 1.36, .34], f: [-.6, .55, .5], n: [-.4, -.5, .6], c: .3, e: [.9, -.6, 0] }], [1.74, gL], [3.3, gL]], x: t => ({ Angry: (t > .80 && t < 1.2) || (t > 1.94 && t < 2.45) ? 1 : 0 }) }) };
  return { W, Idle: idle, Walk: walk, Draw_Slash: draw }; }
