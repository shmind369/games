// 殺陣の組み立て: 姿勢の名前と時刻、立ち位置の道すじから、骨の指定(act)を作る。足は自動で踏みかえる
import { act, u, G, Rg, OBI } from './motion.mjs'; import { V, E, ss, clamp, tr, RAD } from './rig.mjs';
export const b = (p, d, e) => ({ s: 'b', p, d, e }), r = (p, d, e) => ({ s: 'r', p, d, e }), w = (p, d, e) => ({ s: 'w', p, d, e });
const lerp = (a, c, k) => a.map((v, i) => v + (c[i] - v) * k), sn = Math.sin, cs = Math.cos;
const hb = (p, f, n, c, e) => ({ s: 'b', p, f, n, c, e });
// ---- 牛若丸の手
export const H = { ...u, lowL: hb([.22, 1.14, .38], [.12, .25, .95], [-.5, -.8, .2], .15, [.7, -.9, 0]), lowR: hb([-.36, 1.02, .02], [-.2, -.45, .7], [.8, -.3, 0], .85, [-.6, -.2, -1]),
  tL: hb([.42, .90, -.02], [.35, -.95, -.12], [-.6, -.3, .4], .22, [.5, .3, -1]), tR: hb([-.42, .90, -.02], [-.35, -.95, -.12], [.6, -.3, .4], .22, [-.5, .3, -1]), wL: hb([.58, 1.20, -.20], [.75, -.35, -.55], [-.2, -.9, .2], .22, [.3, .2, -1]), wR: hb([-.58, 1.20, -.20], [-.75, -.35, -.55], [.2, -.9, .2], .22, [-.3, .2, -1]),
  fL: hb([.42, 1.02, .24], [.35, -.75, .5], [-.6, -.5, 0], .2, [.8, 0, -.7]), fR: hb([-.42, 1.00, .22], [-.35, -.75, .5], [.6, -.5, 0], .2, [-.8, 0, -.7]),
  dkL: hb([.30, 1.20, .33], [.05, -.25, .95], [-.3, -.9, -.2], .25, [.95, -.1, -.3]), dkR: hb([-.42, 1.12, .28], [-.25, -.35, .9], [.3, -.9, -.2], .25, [-.95, -.1, -.3]),
  upR2: hb([-.20, 1.80, -.06], [.1, .85, -.4], [.95, .1, .1], .06, [-.9, .1, .2]), upL2: hb([.22, 1.72, .10], [-.1, .9, .1], [-.9, 0, .2], .06, [.9, .1, .2]), chop: hb([-.02, 1.20, .50], [.15, -.45, .9], [.9, .3, 0], .04, [-.7, -.4, 0]),
  oL: hb([.54, 1.30, .14], [.8, -.05, .45], [-.1, -.95, .2], .12, [.5, -.4, -.8]), oR: hb([-.54, 1.26, .02], [-.85, -.1, .2], [.1, -.95, .2], .12, [-.5, -.4, -.8]), mL: hb([.34, 1.36, .40], [.1, .8, .5], [-.3, -.4, .8], .1, [.8, -.8, 0]), mR: hb([-.36, 1.30, .34], [-.15, .8, .5], [.3, -.4, .8], .1, [-.8, -.8, 0]),
  chg: hb([-.30, 1.06, -.12], [.1, .1, 1], [.1, 1, 0], .10, [-.35, -.4, -1]), chP: hb([-.32, 1.08, -.04], [-.1, .85, .45], [.15, -.45, .85], .45, [-.4, -.3, -1]), chg2: hb([.02, 1.16, .30], [-.5, .1, .6], [.1, -1, .1], .08, [.8, -.7, .1]) };
// ---- 姿勢。home=足の置き場(向きの座標で 横, 前, 向き)
const hU = { L: [.12, .35, -4], R: [-.16, -.37, -48] }, hB = { L: [.20, .41, -8], R: [-.30, -.47, -58] };
export const POSE = { u: {
  guard: { y: .765, rot: [-24, 4, 0], spine: [5, 0, 0], chest: [3, -13, 0], hL: H.palmL, hR: H.chR, home: hU },
  low: { y: .62, rot: [-27, 13, 0], spine: [11, 0, 0], chest: [5, -11, 0], hL: H.lowL, hR: H.lowR, home: { L: [.14, .44, 0], R: [-.20, -.44, -50] } },
  stand: { y: .925, rot: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], hL: H.dnL, hR: H.dnR, home: { L: [.10, .02, 6], R: [-.10, 0, -8] } },
  set: { y: .56, rot: [-18, 26, 0], spine: [16, 0, 0], chest: [6, -16, 0], hL: H.fL, hR: H.tR, home: { L: [.13, .42, 0], R: [-.15, -.36, -20] } },
  run: { y: .70, rot: [0, 36, 0], spine: [14, 0, 0], chest: [4, 0, 0], hL: H.tL, hR: H.tR, home: { L: [.08, .16, 0], R: [-.08, .16, 0] } },
  rise: { y: .78, rot: [-10, 12, 0], spine: [6, 0, 0], chest: [2, -4, 0], hL: H.gL, hR: H.gR, home: { L: [.12, .28, 0], R: [-.15, -.28, -30] } },
  duck: { y: .45, rot: [12, 54, 7], spine: [25, 0, 0], chest: [13, 7, 0], hL: H.dkL, hR: H.dkR, home: { L: [.10, .36, 6], R: [-.20, -.42, -36] } },
  back: { y: .72, rot: [-16, -20, 0], spine: [-12, 0, 0], chest: [-12, -8, 0], hL: H.mL, hR: H.gR, home: { L: [.14, .40, 4], R: [-.18, -.42, -44] } },
  side: { y: .66, rot: [-62, 2, -14], spine: [4, 0, -10], chest: [2, -20, -8], hL: H.gL, hR: H.dkR, home: { L: [.05, .34, -30], R: [-.14, -.42, -70] } },
  side2: { y: .66, rot: [52, 4, 14], spine: [4, 0, 10], chest: [2, 16, 8], hL: H.dkL, hR: H.gR, home: { L: [.20, -.34, 50], R: [-.10, .36, 26] } },
  coil: { y: .70, rot: [-34, 10, 0], spine: [8, 0, 0], chest: [4, -28, 0], hL: H.gL, hR: H.chR, home: hU },
  coilL: { y: .72, rot: [10, 8, 0], spine: [6, 0, 0], chest: [4, 24, 0], hL: H.chL, hR: H.gR, home: { L: [.16, -.30, 40], R: [-.12, .34, 0] } },
  block: { y: .68, rot: [-6, 6, 0], spine: [10, 0, 0], chest: [6, 0, 0], hL: H.xL, hR: H.xR, home: { L: [.13, .30, 0], R: [-.16, -.40, -42] } },
  hurt: { y: .70, rot: [-8, -16, 0], spine: [-12, 0, 0], chest: [-10, 0, 0], hL: H.oL, hR: H.mR, home: { L: [.14, .34, 0], R: [-.18, -.40, -40] } },
  sprA: { y: .92, rot: [0, 8, 0], spine: [2, 0, 0], chest: [-4, 0, 0], hL: H.oL, hR: H.oR, home: hU }, tuck: { y: .92, rot: [0, 18, 0], spine: [30, 0, 0], chest: [8, 0, 0], hL: hb([.12, 1.16, .32], [-.25, .3, .9], [-.8, -.1, -.3], .8, [.7, -.6, 0]), hR: hb([-.12, 1.16, .32], [.25, .3, .9], [.8, -.1, -.3], .8, [-.7, -.6, 0]), home: hU },
  over: { y: .92, rot: [-22, 6, 0], spine: [-8, 0, 0], chest: [-8, -28, 0], hL: hb([.36, 1.32, .30], [.4, .1, .9], [-.4, -.7, .3], .12, [.9, -.3, 0]), hR: H.upR2, home: hU }, cut: { y: .82, rot: [14, 30, 0], spine: [20, 0, 0], chest: [8, 20, 0], hL: H.bkL, hR: H.chop, home: hU },
  land: { y: .50, rot: [-20, 36, 0], spine: [22, 0, 0], chest: [8, 0, 0], hL: hb([.34, 1.0, .42], [.25, -.6, .8], [-.3, -.7, -.6], .08, [.9, .1, -.5]), hR: hb([-.56, 1.34, -.16], [-.7, .3, -.5], [0, -.8, .4], .15, [-.2, .2, -1]), home: { L: [.16, .42, 0], R: [-.30, -.46, -50] } },
  charge: { y: .60, rot: [-40, 14, 0], spine: [12, 0, 0], chest: [6, -36, 0], hL: H.chg2, hR: H.chg, home: { L: [.14, .46, 0], R: [-.20, -.46, -54] } },
  palm: { y: .62, rot: [16, 12, 0], spine: [10, 0, 0], chest: [4, 34, 0], hL: hb([.32, 1.10, -.10], [0, -.1, 1], [-.2, 1, 0], 1, [.4, -.4, -1]), hR: null, home: { L: [.16, .50, 6], R: [-.18, -.50, -40] } } },
b: {
  guard: { y: .86, rot: [-34, 5, 0], spine: [8, 0, 0], chest: [6, -22, 0], wp: b([-.32, 1.23, .29], [.87, .21, .42], [.2, -1, 0]), home: hB },
  lowg: { y: .88, rot: [-34, 4, 0], spine: [6, 0, 0], chest: [4, -20, 0], wp: b([-.36, 1.13, .24], [.86, -.12, .46], [.1, -1, 0]), home: hB },
  point: { y: .86, rot: [-38, 5, 0], spine: [8, 0, 0], chest: [5, 14, 0], f: [[.22, 1.17, .34], [-.02, -.02, 1], [0, -1, 0]], home: { L: [.18, .46, -6], R: [-.32, -.48, -64] } },
  pull: { y: .88, rot: [-46, 2, 0], spine: [4, 0, 0], chest: [0, -4, 0], f: [[.12, 1.24, -.02], [.02, .02, 1], [0, -1, 0]], home: hB },
  stab: { y: .80, rot: [-22, 10, 0], spine: [12, 0, 0], chest: [6, 18, 0], f: [[.12, 1.18, .66], [-.03, -.03, 1], [0, -1, 0]], home: { L: [.20, .62, -6], R: [-.30, -.50, -60] } },
  bar: { y: .86, rot: [-10, 6, 0], spine: [6, 0, 0], chest: [4, 0, 0], wp: b([-.25, 1.32, .48], [.99, .08, 0], [0, -1, .3]), home: { L: [.20, .34, -4], R: [-.28, -.44, -52] } },
  barUp: { y: .82, rot: [-10, -4, 0], spine: [-2, 0, 0], chest: [-8, 0, 0], wp: b([-.27, 1.76, .36], [.99, .06, 0], [0, .3, 1]), home: { L: [.24, .40, -4], R: [-.30, -.46, -52] } },
  barLo: { y: .74, rot: [-10, 16, 0], spine: [14, 0, 0], chest: [6, 0, 0], wp: b([-.25, 1.10, .46], [.99, -.04, 0], [0, -1, .3]), home: { L: [.24, .36, -4], R: [-.30, -.46, -52] } },
  shove: { y: .80, rot: [-6, 15, 0], spine: [12, 0, 0], chest: [8, 0, 0], wp: b([-.24, 1.36, .58], [.99, .06, 0], [0, -1, .3]), home: { L: [.20, .58, -4], R: [-.30, -.46, -50] } },
  pain: { y: .82, rot: [6, 20, 0], spine: [20, 0, 0], chest: [12, 0, 0], wp: b([-.27, 1.34, .50], [.90, .42, .05], [0, -1, .3]), home: { L: [.22, .30, 0], R: [-.30, -.40, -46] } },
  reel: { y: .88, rot: [-4, -12, 0], spine: [-10, 0, 0], chest: [-8, 0, 0], wp: b([-.30, 1.24, .30], [.90, .32, .20], [0, -1, .3]), home: { L: [.22, .26, 0], R: [-.30, -.46, -46] } },
  tired: { y: .82, rot: [-30, 11, 0], spine: [14, 0, 0], chest: [10, -8, 0], wp: b([-.34, 1.02, .28], [.84, -.34, .40], [.1, -1, 0]), home: hB } } };
// ---- 薙刀の技。tc=刃が正面を通る瞬間
const ry = (v, a) => { const c = cs(a * RAD), s = sn(a * RAD); return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c]; };
const toR = (f, yaw) => r(ry(f[0], -yaw), ry(f[1], -yaw), ry(f[2], -yaw));
export const TECH = {
  // 右から左への横なぎ h=高さの足し引き
  swR: (h = 0) => ({ y: [[-.28, .93], [.12, .81], [.5, .85]], rot: [[-.62, [-36, 4, 0]], [-.28, [-56, 0, 0]], [.02, [4, 7, 0]], [.34, [32, 5, 0]], [.78, [38, 6, 0]]], spine: [[-.28, [0, 0, 0]], [.04, [10, 0, 0]], [.78, [10, 0, 0]]], chest: [[-.62, [6, -24, 0]], [-.28, [-4, -36, 0]], [.02, [4, 8, 0]], [.34, [5, 28, 0]], [.78, [9, 30, 0]]],
    wp: [[-.62, POSE.b.guard.wp], [-.28, b([-.26, 1.52, .16], [-.30, .90, -.05], [-.8, -.2, .5])], [-.12, r([-.28, 1.46 + h * .4, .30], [-.84, .40, .46], [.4, -.1, .9])], [0, r([-.16, 1.31 + h, .44], [-.05, .06, 1], [1, -.1, 0])], [.14, r([.00, 1.27 + h, .38], [.80, -.02, .58], [.5, 0, -.8])], [.34, r([.10, 1.22 + h * .6, .28], [.96, -.18, .05], [0, 0, -1])], [.73, r([.10, 1.06, .30], [.90, -.36, -.12], [0, -.2, -1])]], sw: [-.24, .40] }),
  // 左から右への返し
  swL: (h = 0) => ({ y: [[-.43, .92], [.02, .80], [.36, .84]], rot: [[-.80, [40, 6, 0]], [-.43, [52, 2, 0]], [-.27, [46, 3, 0]], [0, [-14, 8, 0]], [.28, [-48, 5, 0]], [.66, [-50, 4, 0]]], spine: [[-.40, [3, 0, 0]], [0, [11, 0, 0]], [.7, [8, 0, 0]]], chest: [[-.80, [4, 34, 0]], [-.40, [-2, 40, 0]], [-.25, [0, 34, 0]], [0, [5, -8, 0]], [.28, [5, -32, 0]], [.75, [6, -34, 0]]],
    wp: [[-.80, r([.12, 1.16, .26], [.92, -.20, -.26], [0, 0, 1])], [-.43, r([.16, 1.30, .18], [.86, .22, -.46], [.3, 0, 1])], [-.25, r([.14, 1.26 + h * .5, .26], [.98, .08, .10], [-.1, 0, 1])], [-.11, r([.02, 1.18 + h, .40], [.72, 0, .69], [-.7, 0, .7])], [0, r([-.14, 1.15 + h, .46], [-.02, 0, 1], [-1, -.1, 0])], [.13, r([-.26, 1.18 + h, .36], [-.80, .04, .60], [-.6, 0, -.8])], [.33, r([-.32, 1.24, .22], [-.96, .14, .02], [0, 0, -1])], [.70, r([-.32, 1.26, .20], [-.93, .22, -.10], [0, 0, -1])]], sw: [-.34, .38] }),
  // 縦の斬り下ろし
  chop: (h = 0) => ({ y: [[-.32, 1.0], [0, .74], [.28, .74]], rot: [[-.75, [-24, 0, 0]], [-.32, [-8, -6, 0]], [0, [0, 26, 0]], [.28, [-2, 24, 0]]], spine: [[-.32, [-8, 0, 0]], [0, [22, 0, 0]], [.3, [20, 0, 0]]], chest: [[-.32, [-10, 0, 0]], [0, [12, 0, 0]], [.3, [11, 0, 0]]],
    wp: [[-.77, r([-.24, 1.38, .30], [.40, .70, .50], [.1, -.6, .8])], [-.36, r([-.14, 1.92, .10], [.05, .62, -.78], [0, .78, .62])], [-.20, r([-.12, 1.90, .26], [.02, .98, .20], [0, -.2, .98])], [-.10, r([-.10, 1.52, .46], [0, .38, .92], [0, -.92, .38])], [0, r([-.08, .88 + h, .52], [0, -.56, .80], [0, -.8, -.6])], [.28, r([-.08, .88 + h, .52], [0, -.56, .80], [0, -.8, -.6])]], sw: [-.34, .06] }),
  // 突き
  thr: (h = 0) => { const P = POSE.b.pull, S = POSE.b.stab, k = (o, n) => o[n]; const f = (F, dy) => [[F[0][0], F[0][1] + dy, F[0][2]], [F[1][0], F[1][1] + dy * .25, F[1][2]], F[2]]; return { y: [[-.30, P.y], [0, S.y], [.12, S.y]], rot: [[-.30, P.rot], [0, S.rot], [.12, S.rot]], spine: [[-.30, P.spine], [0, S.spine], [.12, S.spine]], chest: [[-.30, P.chest], [0, S.chest], [.12, S.chest]], wp: [[-.30, toR(f(P.f, h), P.rot[0])], [0, toR(f(S.f, h), S.rot[0])], [.10, toR(f(S.f, h), S.rot[0])]], sw: [-.10, .10], home: S.home }; } };
// ---- 役者
export function actor(who, o) { // o: path [[t,x,z]], face, acts [[t,名前,上書き]|[t,'技',高さ]], air [{t:[t0,t1],h,flip,off}], kick [{t:[t0,tc,t1],foot,p}], hand [{t,side,p,f,hold}]
  const isU = who === 'u', L0 = POSE[who], base = isU ? 0 : 180, face = t => o.face ? tr(o.face, t) : base, pos = t => tr(o.path.map(k => [k[0], [k[1], k[2]]]), t), T = o.T;
  const K = { y: [], rot: [], spine: [], chest: [], hL: [], hR: [], wp: [], home: [] }, sw = [];
  // 技の前後の「ため」と「流れ」は、隣の動きとぶつかる時だけ省く
  const lead = i => { const [t, n] = o.acts[i]; if (!TECH[n]) return t; const p = o.acts[i - 1], e = p ? (TECH[p[1]] ? p[0] + .36 : p[0]) : -9; return n === 'thr' ? t - .30 : t - .80 > e + .12 ? t - .80 : t - .43; };
  for (let i = 0; i < o.acts.length; i++) { const [t, n, x] = o.acts[i]; if (TECH[n]) { const q = TECH[n](x || 0), full = lead(i) < t - .5, nx = i + 1 < o.acts.length ? lead(i + 1) : 99; for (const k of ['y', 'rot', 'spine', 'chest', 'wp']) for (const [d, v] of q[k]) if ((d > -.45 || full) && (d < .4 || t + d < nx - .2) && (d < .15 || t + d < nx - .06)) K[k].push([t + d, v]); K.home.push([t - .4, hB], [t - .05, q.home || hB]); if (t + .3 < nx - .05) K.home.push([t + .3, q.home || hB]); sw.push([t + q.sw[0], t + q.sw[1], t, n]); continue; }
    const p = { ...L0[n], ...(x || {}) }; for (const k of ['y', 'rot', 'spine', 'chest', 'hL', 'hR', 'home']) if (p[k] !== undefined && p[k] !== null) K[k].push([t, p[k]]); if (p.f || p.wp) K.wp.push([t, p.f ? toR(p.f, p.rot[0]) : p.wp]); }
  for (const h of o.hand || []) { const k = 'h' + h.side, sg = h.side === 'L' ? 1 : -1, F = h.f || [0, .05, 1], v = { s: h.s || 'w', p: h.p, f: F, n: h.n || [0, -1, 0], c: h.c ?? 1, e: [sg * .6, -.7, 0] }; const d = h.pre ?? .10; K[k] = K[k].filter(([t]) => t < h.t - d || t > h.t + (h.hold ?? .07) + .02); if (h.wind !== 0) K[k].push([h.t - d, h.from || H['ch' + h.side]]); K[k].push([h.t, v], [h.t + (h.hold ?? .07), v]); }
  for (const k in K) K[k].sort((a, c) => a[0] - c[0]);
  if (o.wp) K.wp = o.wp; if (o.extra) o.extra(K);
  const air = (o.air || []).map(a => ({ ...a, y0: a.y0 ?? 0, y1: a.y1 ?? 0 })), inAir = t => air.find(a => t > a.t[0] && t < a.t[1]), flipAt = t => { const a = inAir(t); return a && a.flip ? a.flip * ss(a.t[0] + (a.t[1] - a.t[0]) * (a.f0 ?? .12), a.t[1] - (a.t[1] - a.t[0]) * (a.f1 ?? .10), t) : 0; };
  const floorY = t => { let y = 0; for (const a of air) if (t >= a.t[1]) y = a.y1; return y; };
  const hips = t => { const [x, z] = pos(t), a = inAir(t); let y = tr(K.y, t); if (a) { const v = (t - a.t[0]) / (a.t[1] - a.t[0]); y += a.y0 + (a.y1 - a.y0) * v + 4 * a.h * v * (1 - v); } else y += floorY(t); return [x, y + (o.bob ? o.bob(t) : 0), z]; };
  const homeAt = (t, s) => { const h = tr(K.home.map(k => [k[0], k[1][s]]), t), a = face(t) * RAD, [x, z] = pos(t); return [x + h[0] * cs(a) + h[1] * sn(a), z - h[0] * sn(a) + h[1] * cs(a), face(t) + h[2]]; };
  // 自動の踏みかえ
  const step = o.step || {}, sg = { L: [], R: [] }, st = {}; for (const s of ['L', 'R']) { const h = homeAt(0, s); st[s] = { p: h, busy: -9 }; }
  const fixed = { L: [], R: [] }; for (const a of air) for (const s of ['L', 'R']) fixed[s].push({ t0: a.t[0] - (s === (a.first || 'L') ? 0 : .03), t1: a.t[1] + (s === (a.first || 'L') ? 0 : .05), air: a }); for (const k of o.kick || []) fixed[k.foot].push({ t0: k.t[0], t1: k.t[2], kick: k });
  let last = 'R'; const spd = t => { const p = pos(t - .06), q = pos(t + .06); return Math.hypot(q[0] - p[0], q[1] - p[1]) / .12; };
  const thr = step.thr ?? .20; for (let i = -6; i < T * 60; i++) { const t = i / 60;
    for (const s of ['L', 'R']) { const f = fixed[s].find(f => !f.done && t >= f.t0 - 1e-6); if (f) { f.done = 1; const h = homeAt(f.t1, s); sg[s].push({ t0: f.t0, t1: f.t1, a: st[s].p, b: f.land || h, air: f.air, kick: f.kick }); st[s] = { p: h, busy: f.t1 }; } }
    const v = spd(t + .08), err = s => { const h = homeAt(t + .10, s), p = st[s].p; return Math.hypot(h[0] - p[0], h[1] - p[1]) + Math.abs(((h[2] - p[2] + 540) % 360) - 180) * .0035; }, free = s => st[s].busy <= t && !fixed[s].some(f => !f.done && f.t0 < t + .30 && f.t0 > t - .01);
    const eL = free('L') ? err('L') : 0, eR = free('R') ? err('R') : 0; let s = eL > eR ? 'L' : 'R'; const e = Math.max(eL, eR); if (e < thr) continue; const q = s === 'L' ? 'R' : 'L'; if (st[q].busy > t + (v > 2 ? .10 : v > 1.2 ? .03 : 0)) continue; if (inAir(t + .02)) continue;
    const d = clamp(.36 - .035 * v, .21, .36), tl = t + d, lead = v > .8 ? .07 : .0, h = homeAt(Math.min(T + .3, tl + lead), s); sg[s].push({ t0: t, t1: tl, a: st[s].p, b: h, run: v > 1.7, far: Math.hypot(h[0] - st[s].p[0], h[1] - st[s].p[1]) }); st[s] = { p: h, busy: tl }; last = s; }
  const foot = s => t => { const L = sg[s]; let c = null; for (const q of L) if (t >= q.t0) c = q; else break; const pl = (p, y = 0) => ({ p: [p[0], y, p[1]], yaw: p[2], pitch: 0, roll: 0, air: false }); if (!c) return pl(L[0] ? L[0].a : homeAt(0, s), 0); if (t >= c.t1) return pl(c.b, floorY(t)); const x = (t - c.t0) / (c.t1 - c.t0), d = c.t1 - c.t0;
    let dy = c.b[2] - c.a[2]; dy = ((dy + 540) % 360) - 180; const yw = k => c.a[2] + dy * k;
    if (c.air) { const a = c.air, h = hips(t), fl = flipAt(t), rt = tr(K.rot, t), off = tr((a.off || AIR.tuck)[s].map(([k, v]) => [k, v]), x), q = E(0, face(t), 0).multiply(E(fl + rt[1] * .35, 0, 0)), pp = V(off).applyQuaternion(q).add(V(h)); const kw = clamp(.13 / d, .16, .36), k0 = ss(0, kw, x), k1 = 1 - ss(1 - kw, 1, x), g0 = [c.a[0], a.y0, c.a[1]], g1 = [c.b[0], a.y1, c.b[1]]; let p = [pp.x, pp.y - .11, pp.z]; p = lerp(g0, p, k0); p = lerp(g1, p, k1); if (a.flip) p[1] = Math.max(p[1], Math.min(a.y0, a.y1) + .20 * k0 * k1); return { p, yaw: yw(ss(.2, .8, x)), pitch: fl + (a.toe ?? 38) * Math.min(k0, k1), roll: 0, air: true }; }
    if (c.kick) { const k = c.kick, u1 = (k.t[1] - k.t[0]) / d, hp = hips(t), fc = face(t) * RAD, sd = s === 'L' ? .1 : -.1, ch = [hp[0] + sd * cs(fc) + sn(fc) * .28, Math.max(.25, hp[1] - .38), hp[2] - sd * sn(fc) + cs(fc) * .28], tg = [k.p[0], k.p[1] - .11, k.p[2]], A = [c.a[0], 0, c.a[1]], B = [c.b[0], 0, c.b[1]], pc = k.pitch ?? -50; const KK = [[0, [...A, 0]], [u1 * .55, [...ch, 20]], [u1, [...tg, pc]], [u1 + .09 / d, [...tg, pc]], [u1 + (1 - u1) * .55, [...ch, 10]], [1, [...B, 0]]], v = tr(KK, x); return { p: v.slice(0, 3), yaw: k.yaw !== undefined && x > .1 && x < .9 ? face(t) + k.yaw * ss(.1, u1, x) * (1 - ss(u1 + .1, .9, x)) : yw(x), pitch: v[3], roll: (k.roll || 0) * ss(.1, u1, x) * (1 - ss(u1 + .1, .9, x)), air: true }; }
    const m = (k, y) => [c.a[0] + (c.b[0] - c.a[0]) * k, y, c.a[1] + (c.b[1] - c.a[1]) * k], fy = floorY(t), far = c.far || 0, h = step.h ?? (isU ? 1 : 1.2), KK = c.run ? [[0, [...m(0, 0), 0]], [.20, [...m(.08, .06), 34]], [.50, [...m(.46, .28), 40]], [.78, [...m(.86, .15), 8]], [1, [...m(1, 0), 0]]] : far < .10 ? [[0, [...m(0, 0), 0]], [.5, [...m(.5, .03), 6]], [1, [...m(1, 0), 0]]] : [[0, [...m(0, 0), 0]], [.24, [...m(.10, .035 * h), 20]], [.6, [...m(.66, (.05 + .05 * Math.min(1, far)) * h), 4]], [1, [...m(1, 0), 0]]], v = tr(KK, x); v[1] += fy; return { p: v.slice(0, 3), yaw: yw(ss(.15, .9, x)), pitch: v[3], roll: 0, air: false }; };
  const bend = t => ss(46, 78, tr(K.rot, t)[1] + tr(K.spine, t)[0] + tr(K.chest, t)[0]);
  const gripL = G(.46, { e: [.7, -.9, 0] }), S = { ...(isU ? OBI : {}), breathT: o.breathT ?? (isU ? 2.1 : 2.4), breath: o.breath ?? (isU ? 1 : 1.8), wind: o.wind || (isU ? t => { const v = Math.max(0, spd(t) - 1); return [-.35, .2 - .35 * Math.min(v, 4), -1.5 - .9 * Math.min(v, 4)]; } : [-.5, 0, .3]), hips, rot: t => { const q = tr(K.rot, t).slice(); q[0] += face(t); q[1] += flipAt(t); return q; }, spine: K.spine, chest: K.chest, fL: foot('L'), fR: foot('R'), look: o.look, lookW: o.lookW ?? 1, head: o.head || (isU ? t => [-34 * bend(t), 0, 0] : [0, 0, 0]), neck: [0, 0, 0] };
  if (o.lookW === undefined) S.lookW = t => { const a = inAir(t), m = isU ? 1 - bend(t) : 1; return m * (a && a.flip ? 1 - ss(a.t[0] + .02, a.t[0] + .16, t) * (1 - ss(a.t[1] - .14, a.t[1], t)) : 1); };
  if (isU) { S.hL = K.hL; S.hR = K.hR; } else { S.wp = K.wp; S.hL = o.hL || [[0, gripL]]; S.hR = o.hR || [[0, Rg]]; if (o.freeR) S.freeR = o.freeR; }
  for (const k of ['kL', 'kR', 'kLw', 'kRw']) if (o[k]) S[k] = o[k];
  const ex = t => { for (const [a, c, e] of o.x || []) if (t >= a && t < c) return { [e]: 1 }; if (!isU) for (const q of sw) if (t > q[2] - .34 && t < q[2] + .28) return { Shout: 1 }; return o.x0 === null ? {} : { [o.x0 || 'Focus']: 1 }; };
  const f = act(S, t => ({ x: ex(t), ...(o.live ? o.live(t) : {}) })); return { f, pos, hips, face, sw, sg, air, homeAt }; }
// 宙での足(腰から見た位置。割合, [横, 上下, 前])
export const AIR = { tuck: { L: [[0, [.12, -.62, .05]], [.45, [.12, -.36, .24]], [.8, [.12, -.55, .18]], [1, [.12, -.7, .2]]], R: [[0, [-.12, -.62, -.10]], [.45, [-.12, -.34, .16]], [.8, [-.13, -.58, -.10]], [1, [-.14, -.7, -.25]]] },
  leap: { L: [[0, [.10, -.72, -.05]], [.4, [.10, -.42, .34]], [.75, [.12, -.56, .28]], [1, [.12, -.7, .25]]], R: [[0, [-.10, -.74, -.20]], [.4, [-.12, -.55, -.42]], [.75, [-.13, -.62, -.38]], [1, [-.14, -.7, -.25]]] },
  open: { L: [[0, [.12, -.7, .0]], [.5, [.16, -.60, .22]], [1, [.14, -.68, .25]]], R: [[0, [-.12, -.7, -.1]], [.5, [-.20, -.58, -.30]], [1, [-.16, -.68, -.3]]] } };
// 横からのカメラ。2人の間を追い、開きに合わせて画角を変える
export const side = (A, o = {}) => t => { const n = o.n ?? 12, av = (f, i) => { let q = 0; for (let k = -n; k <= n; k++) q += f(t + k * .05)[i]; return q / (2 * n + 1); }; const uz = av(A.u.pos, 1), bz = av(A.b.pos, 1), mid = (uz + bz) / 2 + (o.dz || 0), g = v => typeof v === 'function' ? v(t) : v, need = Math.max(Math.abs(uz - bz) + (g(o.pad) ?? 2.0), g(o.min) ?? 3.5), d = g(o.d) ?? 5.4; const fv = clamp(2 * Math.atan(need / 2 / d / (16 / 9)) * 57.3, o.f0 ?? 20, o.f1 ?? 40); return [[-d, g(o.h) ?? .62, mid + (g(o.cz) ?? 0)], [0, g(o.at) ?? 1.05, mid + (g(o.az) ?? 0)], fv]; };
export const shaken = (cam, L) => (t, A) => { let s = 0; for (const [h, k] of L) if (t >= h && t < h + .4) s += Math.exp(-(t - h) * 10) * k * .02; const c = cam(t, A); return [[c[0][0], c[0][1] + s * cs(t * 83) * .5, c[0][2] + s * sn(t * 95)], [c[1][0], c[1][1] + s * cs(t * 83), c[1][2] + s * sn(t * 95)], c[2]]; };
