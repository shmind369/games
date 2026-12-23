// 破球道場 空手ガール版: ゲーム部分(操作・判定・得点・CPU・音)は games/dojo-break/ と同じ。
// 元のビルド済み game.js から three.js を除いた部分を取り出して整形したもの(変数名は短縮されたまま)。
// 変えたのは「girl」と書かれた所だけで、人形の代わりに girl.js のモデルを表示する。
import {
  CanvasTexture as xs,
  SRGBColorSpace as Xe,
  MeshBasicMaterial as Tn,
  Group as Pe,
  Mesh as oe,
  PlaneGeometry as Hn,
  MathUtils as Gn,
  MeshStandardMaterial as di,
  CylinderGeometry as fi,
  TorusGeometry as Ar,
  Vector3 as B,
  SphereGeometry as Zi,
  ShaderMaterial as $e,
  Color as zt,
  Object3D as Se,
  Quaternion as cn,
  BoxGeometry as ui,
  Scene as wr,
  OrthographicCamera as $i,
  WebGLRenderer as br,
  HemisphereLight as Cr,
  DirectionalLight as vs,
  CircleGeometry as Er,
  PerspectiveCamera as Ce,
} from "three";
import { loadGirl, loadMotions, createGirl, BODY } from "./girl.js?v=4";

const girlLoading = document.getElementById("loading");
const girlTemplate = await loadGirl("girl.glb?v=1", (e) => {
  if (e.total)
    girlLoading.textContent = "読み込み中… " + Math.min(100, Math.round((e.loaded / e.total) * 100)) + "%";
}).catch((e) => {
  girlLoading.textContent = "モデルを読み込めませんでした。通信を確認して、ページを開き直してください";
  throw e;
});
const girlMotions = await loadMotions("motions", 1).catch((e) => {
  girlLoading.textContent = "モーションを読み込めませんでした。通信を確認して、ページを開き直してください";
  throw e;
});
// 突きと蹴りは motions/*.json を再生するので、空手ガールには構えの姿勢を渡す(当たり判定は元の人形のまま)
const girlStance = (pose, attack, t, guard) => attack && pose(t, null, 0, 0, guard);

function Vc(i) {
  let t = document.createElement("canvas"),
    e = 128,
    n = (t.width = 16 * e),
    s = (t.height = (i ? 18 : 10) * e),
    r = t.getContext("2d"),
    a = (g, y, m, d, w) => {
      ((r.fillStyle = w), r.fillRect(g, y, m, d));
    },
    o = r.createLinearGradient(0, 0, 0, s);
  ((i
    ? ["#807f7b", "#bcbab1", "#d1cec4", "#afaead", "#80848c"]
    : ["#777b82", "#a8a7a1", "#dad5ca", "#c9c5bb", "#9d9a92"]
  ).forEach((g, y) => o.addColorStop(y / 4, g)),
    a(0, 0, n, s, o));
  for (let g = 0; g < n; g += e * 3) {
    let y = i ? 4 * e : s - 2.8 * e,
      m = r.createRadialGradient(g, y, 0, g, y, e * 2.6);
    (m.addColorStop(0, i ? "#fff8e93a" : "#fff9e46b"),
      m.addColorStop(1, "#fffbe900"),
      a(g - e * 3, 0, e * 6, s, m));
  }
  let c = 21,
    h = () => (c = (Math.imul(c, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let g = 0; g < n; g += e)
    for (let y = 0; y < s; y += e) {
      (a(g, y, e, e, h() > 0.5 ? "#20263506" : "#ffffff0a"),
        a(g, y, e, 1.6, "#38393487"),
        a(g, y, 1.6, e, "#38393487"),
        a(g + 2, y + 2, e, 1, "#ffffff68"),
        a(g + 2, y + 2, 1, e, "#ffffff68"));
      for (let m of [0, 64])
        for (let d of [0, 64]) {
          let w = g + m,
            x = y + d;
          (a(w - 7, x - 1, 14, 2, "#343737aa"), a(w - 1, x - 7, 2, 14, "#343737aa"));
        }
    }
  let u = r.getImageData(0, 0, n, s),
    f = u.data;
  for (let g = 0; g < f.length; g += 4) {
    let y = (h() - 0.5) * 11;
    ((f[g] += y), (f[g + 1] += y), (f[g + 2] += y));
  }
  if ((r.putImageData(u, 0, 0), a(n / 2 - 4, 0, 8, s, "#35383a"), i)) {
    a(0, 4 * e - 2, n, 4, "#383d42");
    for (let g = -50; g <= 50; g++) {
      let y = n / 2 + (g * e) / 10;
      a(y - 1, 4 * e, 2, g % 5 ? 10 : 24, "#30363b");
    }
    for (let g = 0; g < s; g += 16) a(n / 2 - 4, g, 8, 3, "#ceccc7");
  } else (a(0, s - 8, n, 8, "#535354"), a(0, s - 10, n, 2, "#eee9d9"));
  let p = new xs(t);
  return ((p.colorSpace = Xe), (p.anisotropy = i ? 4 : 1), new Tn({ map: p }));
}
function Gc(i) {
  let t = new Pe();
  i.add(t);
  let e = new oe(new Hn(16, 10, 8, 5), Vc(!1));
  e.position.set(0, 5, -4);
  let n = new oe(new Hn(16, 18, 16, 18), Vc(!0));
  ((n.rotation.x = -Math.PI / 2), n.position.set(0, 0, 5), t.add(e, n));
  let s = document.createElement("canvas");
  s.width = s.height = 96;
  let r = s.getContext("2d"),
    a = r.createRadialGradient(48, 48, 0, 48, 48, 48);
  (a.addColorStop(0, "#201c21f0"),
    a.addColorStop(0.55, "#201c2190"),
    a.addColorStop(1, "#201c2100"),
    (r.fillStyle = a),
    r.fillRect(0, 0, 96, 96));
  let o = new xs(s);
  function l(u, f, p) {
    let g = new oe(new Hn(u, f), new Tn({ map: o, opacity: p, transparent: !0, depthWrite: !1 }));
    return ((g.rotation.x = -Math.PI / 2), t.add(g), g);
  }
  let c = [0, 1].map(() => [l(1.94, 0.78, 0.48), l(0.44, 0.65, 0.87), l(0.44, 0.65, 0.87)]);
  function h(u, f, p) {
    let [g, ...y] = c[u];
    (g.position.set(f.position.x, 0.004, -0.06),
      y.forEach((m, d) => {
        let w = p[d].foot.position;
        (m.position.copy(w).applyQuaternion(f.quaternion).add(f.position),
          (m.position.y = 0.006),
          (m.material.opacity = 0.88 * Math.max(0, 1 - (w.y - 0.085) * 2.8)));
      }));
  }
  return { root: t, ground: h };
}
function Wc(i, t, e, n, s, r) {
  let a = Math.max(7, (8 * e) / (4.23 * s));
  (i.position.set(t, 1.62, a),
    (i.aspect = e / n),
    (i.fov = Gn.radToDeg(2 * Math.atan(n / (2 * a * s)))),
    i.updateProjectionMatrix(),
    (i.projectionMatrix.elements[9] = (2 * (r - i.position.y * s)) / n - 1),
    i.projectionMatrixInverse.copy(i.projectionMatrix).invert());
}
var Ze = [
    { startup: 0.19, active: 0.072, reach: 1.76, recovery: 0.28, damage: 18 },
    { startup: 0.075, active: 0.065, reach: 1.48, recovery: 0.095, damage: 11 },
    { startup: 0.135, active: 0.07, reach: 1.69, recovery: 0.195, damage: 13 },
  ],
  Rn = { width: 6.84, separation: 1.17, minView: 3.46, maxView: 9.14 },
  ve = {
    duration: 0.2,
    height: 2.29,
    fraction: 0.4,
    cooldown: 0.3,
    doubleTap: 0.25,
    stagger: 0.23,
    lift: 0.095,
    evadeChance: 0.55,
    entryChance: 0.56,
  },
  Ms = { response: 10, margin: 1, padding: 2.27, lookAhead: 0.11 },
  gi = (i, t, e) => Math.max(t, Math.min(e, i)),
  Ur = Math.max(...Ze.map((i) => i.reach));
function Xc(i) {
  return {
    x: i,
    dash: null,
    cool: 0,
    facing: i < 0 ? 1 : -1,
    hp: 100,
    attack: null,
    lock: 0,
    hurt: 0,
    push: 0,
    guard: { stride: 0, lift: 0, orthodox: !0, spread: 0, lead: 0, rear: 0 },
    phase: 0,
  };
}
function qc(i = Math.random) {
  let t = Xc(-0.98),
    e = Xc(0.98),
    n = Rn.width / 2,
    s = 0.32,
    r = 0.54,
    a = 0,
    o = null,
    l = null,
    c = !1;
  function h(x, b) {
    if (!b || x.cool > 0 || x.dash || x.lock || x.attack || x.hurt || !t.hp || !e.hp) return !1;
    let R = Math.sign(b),
      E = R === x.facing ? Math.abs(e.x - t.x) - Rn.separation : n - R * x.x;
    return E < 0.025
      ? !1
      : ((x.dash = { sign: R, t: 0, distance: Math.min(E, ve.height * ve.fraction), progress: 0 }),
        (x.cool = ve.cooldown),
        !0);
  }
  function u(x) {
    return ((t.facing = Math.sign(e.x - t.x)), h(t, x));
  }
  function f(x, b) {
    if (x.dash || x.lock > 0 || x.hurt > 0 || x.attack || !t.hp || !e.hp) return !1;
    let R = Ze[b];
    return (
      (x.attack = { row: b, side: 1, age: 0, t: 0, hit: !1 }),
      (x.lock = R.startup + 0.27 + R.recovery),
      !0
    );
  }
  function p(x) {
    return f(t, x);
  }
  function g(x, b) {
    ((a = 0), (o = { row: x, delay: b ? 0.045 + i() * 0.055 : 0.075 + i() * 0.12 }));
  }
  function y(x, b) {
    ((s -= x), (r -= x));
    let R = -e.facing * e.x >= n - 0.09;
    if (e.dash || e.hurt || e.attack || e.lock > 0) {
      a = 0;
      return;
    }
    if (o) {
      (o.delay -= x) <= 0 && (f(e, o.row), (o = null), (r = 0.65 + i() * 0.39), (s = 0.1), (c = !0));
      return;
    }
    if (s > 0 && !(a > 0 && R)) return;
    s = 0.095 + i() * 0.13;
    let E = t.attack,
      T = b < 1.33;
    if (
      E !== l &&
      (!E || E.t > 0.052) &&
      ((l = E), E && !R && E.t > 0.052 && E.t < Ze[E.row].startup && b < Ze[E.row].reach + 0.12 && i() < 0.6)
    ) {
      if (i() < ve.evadeChance && h(e, -e.facing)) {
        ((a = 0), (s = ve.duration), (r = 0));
        return;
      }
      ((a = 1.75), (s = 0.105 + i() * 0.09));
      return;
    }
    let D = !t.hurt && t.lock > 0 && (!E || E.t >= Ze[E.row].startup + Ze[E.row].active);
    if (
      b > Ur + 0.18 &&
      b < Ur + ve.height * ve.fraction + 0.45 &&
      i() < (D ? 0.88 : ve.entryChance) &&
      h(e, e.facing)
    ) {
      ((a = 0), (s = ve.duration), (r = 0), (c = !1));
      return;
    }
    if ((D || (R && b < 1.45)) && b < Ur + 0.36 && i() < (E && !E.hit ? 0.86 : 0.68)) {
      if (((c = !1), b > Ze[2].reach - 0.03)) {
        ((a = -1.32), (s = 0.085));
        return;
      }
      g(b <= Ze[1].reach ? 1 : 2, !0);
      return;
    }
    if (b > Ur) {
      ((a = -1.15), (c = !1));
      return;
    }
    if (!R && (T || c) && b < 1.6) {
      ((c = !1), (a = 1), (s = 0.12 + i() * 0.12));
      return;
    }
    if (((c = !1), r <= 0 && (R || i() < 0.72))) {
      let L = [0, 1, 2].filter((_) => Ze[_].reach >= b);
      g(R && b < 1.43 && i() < 0.65 ? 1 : L[Math.floor(i() * L.length)], !1);
    } else a = R || b > 1.6 || i() < 0.52 ? -0.7 : 0.72;
  }
  function m(x, b, R) {
    if (
      ((x.hurt = Math.max(0, x.hurt - R)),
      (x.lock = Math.max(0, x.lock - R)),
      (x.cool = Math.max(0, x.cool - R)),
      x.dash)
    ) {
      let L = x.dash,
        _ = x.guard;
      L.t = Math.min(ve.duration, L.t + R);
      let M = L.t / ve.duration,
        F = (Z) => ((Z = gi(Z, 0, 1)), Z * Z * (3 - 2 * Z)),
        N = F(M / (1 - ve.stagger)),
        k = F((M - ve.stagger) / (1 - ve.stagger)),
        G = (N + k) / 2;
      ((x.x = gi(x.x + L.sign * L.distance * (G - L.progress), -n, n)),
        (L.progress = G),
        (_.stride = _.lift = 0),
        (_.spread = ((N - k) * L.distance) / 2));
      let O = L.sign === x.facing;
      ((_.lead = ve.lift * Math.sin(Math.PI * (O ? N : k))),
        (_.rear = ve.lift * Math.sin(Math.PI * (O ? k : N))),
        M >= 1 - 1e-9 && ((x.dash = null), (_.spread = _.lead = _.rear = 0)));
      return;
    }
    let E = x.attack;
    if (E) {
      let L = Ze[E.row].startup;
      ((E.t += R), (E.age = E.t < L ? (0.08 * E.t) / L : 0.08 + E.t - L), E.age >= 0.35 && (x.attack = null));
    }
    let T = x.hurt ? 0 : b * (x.attack ? 0.3 : x.lock ? 0.42 : 1);
    ((x.x = gi(x.x + (T + x.push) * R, -n, n)), (x.push *= Math.exp(-11 * R)), (x.phase += R * 14));
    let D = x.guard;
    ((D.stride += (Math.sin(x.phase) * x.facing * T * 0.65 - D.stride) * R * 17),
      (D.lift += (Math.cos(x.phase) * x.facing * T * 0.65 - D.lift) * R * 17));
  }
  function d(x, b) {
    let R = x.attack;
    if (!R || R.hit) return !1;
    let E = Ze[R.row];
    return R.t >= E.startup && R.t < E.startup + E.active && b <= E.reach;
  }
  function w(x, b) {
    if (!t.hp || !e.hp) return;
    let R = e.x >= t.x ? 1 : -1;
    ((t.facing = R), (e.facing = -R));
    let E = R === 1 ? t : e,
      T = R === 1 ? e : t,
      D = E.x,
      L = T.x;
    (y(x, L - D), m(t, b * 1.45, x), m(e, a * R * 1.1, x));
    let _ = Rn.separation - (T.x - E.x);
    if (_ > 0) {
      let W = Math.max(0, E.x - D),
        st = Math.max(0, L - T.x),
        et = E.x - _ * (W + st > 0 ? W / (W + st) : 0.5);
      ((E.x = gi(et, -n, n - Rn.separation)), (T.x = E.x + Rn.separation));
    }
    let M = T.x - E.x,
      F = d(t, M),
      N = d(e, M);
    if (!F && !N) return;
    let k = F && (!N || t.attack.age >= e.attack.age),
      G = k ? t : e,
      O = k ? e : t,
      Z = G.attack;
    return (
      (Z.hit = !0),
      (O.hp = Math.max(0, O.hp - Ze[Z.row].damage)),
      (O.dash = null),
      (O.guard.spread = O.guard.lead = O.guard.rear = 0),
      (O.attack = null),
      (O.hurt = 0.235),
      (O.push = G.facing * 2.75),
      k && ((c = !1), (a = 0), (o = null), (s = 0.235 + i() * 0.02), (r = Math.min(r, s))),
      { row: Z.row, x: O.x - G.facing * [0.2, 0.22, 0.36][Z.row], y: [1.84, 1.38, 0.78][Z.row], right: k }
    );
  }
  return { you: t, cpu: e, input: p, step: w, dash: u };
}
function G0(i, t, e, n, s = t, r = e) {
  if (n <= 0) return;
  let a = e - t,
    o = gi(r - s + Ms.padding, Rn.minView, Rn.maxView),
    l = 1 - Math.exp(-n * Ms.response);
  i.width = Math.max(a + 2 * Ms.margin, i.width + (o - i.width) * l);
  let c = i.width / 2 - Ms.margin,
    h = (s + r) / 2,
    u = Math.max(0, (Rn.width - Rn.separation) / 2);
  i.x = gi(gi(i.x + (h - i.x) * l, e - c, t + c), -u, u);
}
function Yc(i, t, e) {
  let n = t.you.x < t.cpu.x ? t.you : t.cpu,
    s = n === t.you ? t.cpu : t.you;
  function r(a) {
    let o = a.dash;
    if (!o) return a.x;
    let l = Math.min(1 - o.progress, Ms.lookAhead / ve.duration);
    return a.x + o.sign * o.distance * l;
  }
  G0(i, n.x, s.x, e, r(n), r(s));
}
function $c(i, t, e = () => {}) {
  let n = null,
    s = 0,
    r = 0;
  function a(l) {
    if (l.pointerId !== n) return;
    let c = i.getBoundingClientRect(),
      h = Math.max(-1, Math.min(1, ((l.clientX - c.left) / c.width - 0.5) * 2.9));
    ((s = Math.sign(h) * Math.max(0, (Math.abs(h) - 0.12) / 0.88)),
      Math.abs(s) < 0.15 && (r = 0),
      Math.abs(s) > 0.48 && Math.sign(s) !== r && ((r = Math.sign(s)), e(r, l.timeStamp / 1e3)),
      i.style.setProperty("--dx", h * 53 + "%"));
  }
  function o(l) {
    (l && l.pointerId !== n) || ((n = null), (s = 0), (r = 0), i.style.setProperty("--dx", "0%"));
  }
  return (
    (i.onpointerdown = (l) => {
      !t() || n !== null || (l.preventDefault(), (n = l.pointerId), i.setPointerCapture(n), a(l));
    }),
    (i.onpointermove = a),
    (i.onpointerup = i.onpointercancel = i.onlostpointercapture = o),
    window.addEventListener("blur", () => o()),
    {
      stop: o,
      get axis() {
        return s;
      },
    }
  );
}
function Zc(i, t, e, n) {
  let s = n.position.x - 1.08 + Math.min(0, 2.38 * Math.sin(n.rotation.z));
  return Math.min(s, Math.max(-1.08, i + t * e * 1.45));
}
function Jc(i, t) {
  let e = 0,
    n = -1 / 0;
  return (s, r) => {
    s && s === e && r >= n && r - n <= i + 1e-9 ? ((e = 0), t(s)) : ((e = s), (n = r));
  };
}
var Qo = 0.272,
  Nr = 2.08,
  W0 = 0.3,
  jo = W0 + Nr / 2,
  Kc = Gn.clamp;
function Qc(i) {
  let t = new di({ color: 1074149, roughness: 0.46 }),
    e = new di({ color: 8557223, metalness: 0.34 }),
    n = new Pe();
  (i.add(n), n.position.set(0.94, 2.55, 0.215));
  function s(x, b, R) {
    let E = new oe(x, b);
    return (n.add(E), (E.position.y = R), E);
  }
  for (let x of [-1, 1]) {
    let b = s(new fi(0.019, 0.026, 0.37, 6), e, -0.16);
    ((b.position.x = x * 0.087), (b.rotation.z = x * 0.52));
  }
  s(new Ar(0.057, 0.019, 6, 12), e, 0);
  let r = new fi(Qo, Qo, Nr, 24, 32),
    a = s(r, t, -jo),
    o = r.attributes.position;
  for (let x = 0; x < o.count; x++) {
    let b = Math.abs(o.getY(x)) > Nr / 2 - 0.04 ? 0.84 : 1;
    o.setXYZ(x, o.getX(x) * b, o.getY(x), o.getZ(x) * b);
  }
  let l = o.array.slice(),
    c = new B(),
    h = new B(),
    u,
    f,
    p,
    g;
  function y() {
    for (let x = 0; x < l.length; x += 3) {
      let b = l[x],
        R = l[x + 1],
        E = l[x + 2],
        T = 1 - g * Math.max(0, 1 - ((b - h.x) ** 2 + (R - h.y) ** 2 + (E - h.z) ** 2) / 0.078) ** 2;
      ((o.array[x] = b * T), (o.array[x + 2] = E * T));
    }
    o.needsUpdate = !0;
  }
  function m() {
    ((u = f = p = g = 0), n.rotation.set(0, 0, 0), (a.rotation.y = 0.7854), y());
  }
  m();
  function d(x) {
    let b = n.rotation;
    ((u = (u - 10 * Math.sin(b.z) * x) * Math.exp(-1.25 * x)),
      (f = (f - 10 * Math.sin(b.x) * x) * Math.exp(-1.55 * x)),
      (p = (p - 18 * (a.rotation.y - 0.7854) * x) * Math.exp(-2.6 * x)),
      (b.z += u * x),
      (b.x += f * x),
      (a.rotation.y += p * x),
      Math.abs(b.z) > 0.32 && ((b.z = Math.sign(b.z) * 0.32), (u *= -0.32)),
      g > 0 && ((g = Math.max(0, g - x * 3.2)), y()));
  }
  function w(x, b, R) {
    let E = b !== 1,
      T = E ? 0.078 : 0.093;
    for (let D = 0; D < (E ? 3 : 1); D++) {
      (x.localToWorld(c.set(0, -D * 0.014, D * 0.078)), n.worldToLocal(c));
      let L = Math.hypot(c.x, c.z);
      if (Math.max(0, L - Qo) ** 2 + Math.max(0, Math.abs(c.y + jo) - Nr / 2) ** 2 > T * T) continue;
      let _ = Kc(-c.y, 0.3, 2.38),
        M = E ? 1.03 : 0.78;
      return (
        (u += M * _ * 0.61),
        (f += M * _ * Kc(c.z * 1.5, -0.3, 0.3)),
        (p += M * (c.z * 5 + (E ? 0.7 : -0.35))),
        R && R.copy(c).applyMatrix4(n.matrixWorld),
        h.copy(c),
        (h.y += jo),
        h.applyAxisAngle(new B(0, 1, 0), -a.rotation.y),
        (g = 0.37),
        y(),
        !0
      );
    }
    return !1;
  }
  return { pivot: n, reset: m, step: d, contact: w };
}
var Dr;
function tl(i) {
  if (!i) return;
  if (!Dr) {
    Dr = i.createBuffer(1, Math.floor(i.sampleRate * 0.11), i.sampleRate);
    let e = Dr.getChannelData(0),
      n = 137,
      s = 0;
    for (let r = 0; r < e.length; r++) {
      n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
      let a = n / 2147483648 - 1,
        o = r / i.sampleRate;
      ((s += 0.19 * (a - s)),
        (e[r] = (0.31 * a * Math.exp(-120 * o) + 0.85 * s * Math.exp(-49 * o)) * Math.min(1, o * 1200)));
    }
  }
  let t = i.createBufferSource();
  ((t.buffer = Dr), t.connect(i.destination), t.start());
}
function jc(i, t, e, n, s) {
  let r = s / 0.115;
  if (!(r >= 1)) {
    (i.save(), i.translate(t, e), i.scale(n, n), (i.globalAlpha = 1 - r));
    for (let a = 0; a < 9; a++) {
      i.rotate((2 * Math.PI) / 9);
      let o = 0.04 + 0.19 * r;
      (i.beginPath(),
        i.moveTo(o, -0.022),
        i.lineTo(o + 0.09 + (a % 3) * 0.05, 0),
        i.lineTo(o, 0.022),
        (i.fillStyle = a % 2 ? "#ffbd36" : "#fffad4"),
        i.fill());
    }
    i.restore();
  }
}
var q0 = new Zi(0.197, 28, 18),
  Y0 = [16716603, 35839, 16756736],
  $0 = Y0.map(
    (i) =>
      new $e({
        transparent: !0,
        depthWrite: !1,
        uniforms: { tint: { value: new zt(i) } },
        vertexShader: `varying vec3 N;
 void main(){N=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec3 N;uniform vec3 tint;
 void main(){
  vec3 n=normalize(N);vec2 uv=n.xy;
  float rim=pow(1.-max(0.,n.z),1.5);
  float band=smoothstep(-.07,.03,n.y);
  vec3 c=tint*(.38+.45*band)+vec3(.09,.14,.17)*band;
  c+=tint*.95*exp(-10.*abs(n.y+.62));
  c=mix(c,vec3(.85,1.,1.),rim*.87);
  vec2 p=uv-vec2(-.34,.48);
  float lamp=length(vec2(p.x*.8,p.y+.42*p.x));
  c+=vec3(1.)*(1.-smoothstep(.105,.20,lamp))+.47*exp(-13.*dot(p,p));
  c+=vec3(.95)*exp(-330.*dot(uv-vec2(.48,-.48),uv-vec2(.48,-.48)));
  c+=vec3(.45)*smoothstep(.75,1.,n.y);
  gl_FragColor=vec4(c,clamp(.72+rim+abs(n.y)*.29+.4*(1.-smoothstep(.16,.3,lamp)),0.,1.));
  #include <colorspace_fragment>
 }`,
      }),
  ),
  th = (i) => new oe(q0, $0[i]);
function ih(i, t, e) {
  for (let n = 0; n < 29; n++) {
    let s = (Math.random() - 0.5) * 2.76 + (n % 6 === 0 ? Math.PI : 0),
      r = 1.45 + Math.random() * 4.3,
      a = 0.18 + Math.random() * 0.2;
    i.push({
      cx: t.side * t.x,
      cy: t.mesh.position.y,
      x: t.side * (t.x + Math.cos(s) * r * 0.061),
      y: t.mesh.position.y + Math.sin(s) * r * 0.061,
      vx: Math.cos(s) * r * t.side,
      vy: Math.sin(s) * r + 0.62,
      t: a,
      life: a,
      size: 0.048 + Math.random() * 0.114,
      spin: Math.random() * 25 - 12,
      col: n % 3 ? e[t.row] : "#ffffff",
    });
  }
}
function sh(i, t, e, n, s) {
  for (let r of t) {
    let a = r.life - r.t,
      o = r.size * n;
    (i.save(),
      i.translate(e / 2 + r.x * n, s - r.y * n),
      i.rotate(r.spin * (a + 0.5)),
      (i.globalAlpha = Math.min(1, r.t * 10)),
      i.scale(o, o),
      (i.fillStyle = r.col + "bb"),
      (i.strokeStyle = "white"),
      (i.lineWidth = 0.085),
      i.beginPath(),
      i.moveTo(-0.5, -0.3),
      i.lineTo(0.84, 0),
      i.lineTo(-0.29, 0.48 * Math.sin(7 + a * r.spin)),
      i.closePath(),
      i.fill(),
      i.stroke(),
      i.restore());
  }
}
function rh(i) {
  let t = new Uint32Array(1);
  function e() {
    return crypto.getRandomValues(t)[0] / 4294967296;
  }
  let n = (f) => f * f * (3 - 2 * f),
    s = 0,
    r = 0,
    a = 1,
    o = 0,
    l = 0,
    c = 0,
    h = !1;
  function u(f, p) {
    let g = Math.abs(f);
    for (let { white: y, pupil: m, glint: d, lid: w, s: x } of i)
      ((y.scale.y = 0.057 * p),
        (m.position.x = x * 0.098 + f * 0.016),
        (m.position.y = 0.002 + 0.002 * p),
        m.scale.set(0.036 - 0.004 * g, (0.052 - 0.011 * g) * p, 0.012),
        (d.position.x = x * 0.089 + f * 0.016),
        (d.position.y = 0.002 + (0.021 - 0.004 * g) * p),
        (d.scale.y = 0.012 * p),
        (w.position.y = 0.002 + 0.047 * p),
        (w.position.z = 0.246 + 0.02 * (1 - p)),
        (w.rotation.z = x * 0.19 * p),
        (y.visible = m.visible = d.visible = p > 0.04));
  }
  return (f, p) => {
    if (!p) {
      (h && u(0, 1), (h = !1));
      return;
    }
    (h || ((h = !0), (s = r = l = 0), (a = 1), (o = 0.5 + 0.5 * e()), (c = 1.6 + 2 * e())),
      a < 1
        ? (a = Math.min(1, a + f / 0.09))
        : (o -= f) <= 0 &&
          ((s = r),
          (r = s === 0 ? (e() < 0.5 ? -1 : 1) : e() < 0.6 ? 0 : -s),
          (a = 0),
          (o = 0.5 + 0.5 * e())));
    let g = 1;
    ((l > 0 || (c -= f) <= 0) &&
      ((l += f),
      l >= 0.18
        ? ((l = 0), (c = 2.1 + 3 * e()))
        : (g = l < 0.06 ? 1 - n(l / 0.06) : n(Math.max(0, (l - 0.08) / 0.1)))),
      u(s + (r - s) * n(a), g));
  };
}
var nl = {
  Hips: [null, [0, 0.973, 0]],
  LeftUpperLeg: ["Hips", [0.133, 0, 0]],
  LeftLowerLeg: ["LeftUpperLeg", [0.24816456838596593, -0.4392044625396906, 0.1657552022804376]],
  LeftFoot: ["LeftLowerLeg", [0.14922370322129414, -0.474802692067754, -0.12435308601774508]],
  RightUpperLeg: ["Hips", [-0.133, 0, 0]],
  RightLowerLeg: ["RightUpperLeg", [-0.24816456838596593, -0.4392044625396906, 0.1657552022804376]],
  RightFoot: ["RightLowerLeg", [-0.13453096924551722, -0.42805308396300934, -0.2486784583023197]],
  Chest: ["Hips", [0, 0.144, 0]],
  LeftUpperArm: ["Chest", [0.26, 0.375, 0]],
  LeftForearm: ["LeftUpperArm", [0.17807262358327966, -0.30977226947979775, 0.14337462045809615]],
  LeftHand: ["LeftForearm", [-0.07400949396024095, 0.26975423032237356, 0.23447867712637088]],
  RightUpperArm: ["Chest", [-0.26, 0.375, 0]],
  RightForearm: ["RightUpperArm", [-0.18746227340527127, -0.3227180228888958, 0.09453027955321752]],
  RightHand: ["RightForearm", [0.09948712212324733, 0.26405927741123597, 0.2315167608288653]],
  Head: ["Chest", [0, 0.749, 0.012]],
};
var il = {
  formatVersion: 1,
  type: "humanoid-pose-animation",
  name: "HighRoundhouse_Right",
  fps: 30,
  totalFrames: 60,
  durationSeconds: 2,
  boneNames: [
    "Hips",
    "Chest",
    "Head",
    "RightUpperLeg",
    "RightLowerLeg",
    "RightFoot",
    "RightUpperArm",
    "RightForearm",
    "RightHand",
    "LeftUpperLeg",
    "LeftLowerLeg",
    "LeftFoot",
    "LeftUpperArm",
    "LeftForearm",
    "LeftHand",
  ],
  keyframes: [
    {
      frame: 0,
      time: 0,
      pose: {
        Hips: [0, 0, 0, 1],
        Chest: [0.02996513433754444, 0.04496457055211067, 0.001349342055618763, 0.9985381364822388],
        Head: [-0.054669518023729324, 0.014976756647229195, -0.00576148834079504, 0.9983755350112915],
        RightUpperArm: [-0.13212740421295166, 0.009653467684984207, -0.02565121091902256, 0.9908537864685059],
        RightForearm: [-0.01518022920936346, 0.008041988126933575, -0.002649157540872693, 0.9998489022254944],
        RightHand: [0.11846742779016495, -0.06276016682386398, 0.02067418582737446, 0.9907568693161011],
        LeftUpperArm: [-0.26044216752052307, -0.14931699633598328, 0.04328073188662529, 0.952890932559967],
        LeftForearm: [0.12754154205322266, 0.06000089272856712, -0.02877109870314598, 0.9895985126495361],
        LeftHand: [0.10377493500709534, 0.04882008209824562, -0.023409774526953697, 0.9931260347366333],
        RightUpperLeg: [0.017886145040392876, -0.008340096101164818, 0.00467979209497571, 0.9997943043708801],
        RightLowerLeg: [
          -0.053640205413103104, 0.025011789053678513, -0.014034607447683811, 0.9981483817100525,
        ],
        RightFoot: [0.03687898442149162, -0.33955812454223633, -0.0027374927885830402, 0.9398578405380249],
        LeftUpperLeg: [-0.039608705788850784, -0.01651720516383648, 0.015535243786871433, 0.9989579319953918],
        LeftLowerLeg: [0.05517207086086273, 0.02300727553665638, -0.021639473736286163, 0.9979771971702576],
        LeftFoot: [-0.016725920140743256, 0.31784194707870483, 0.0007327243220061064, 0.9479959011077881],
      },
      modelPosition: [0, -10013580298284808e-24, 0],
    },
    {
      frame: 4,
      time: 0.13333333333333333,
      pose: {
        Hips: [-0.11728109982050351, 0.28544392396009327, -0.126623436344282, 0.9427265856373857],
        Chest: [-0.01029306117719328, 0.3407857048230367, -0.131665311665278, 0.9308186632166771],
        Head: [-0.05466951863398901, 0.014976757305712162, -0.005761488516314406, 0.9983755465156258],
        RightUpperLeg: [0.12397650827362525, 0.03271572560844693, 0.21323647377325883, 0.9685503201659946],
        RightLowerLeg: [-0.09294243680246544, 0.02554555177465067, -0.01303781311090035, 0.9952583346991501],
        RightFoot: [0.5132782310854923, -0.31194657396450926, 0.267162002105811, 0.7535643772928677],
        RightUpperArm: [
          -0.013639525192561633, 0.021799386151809003, -0.043907007167460065, 0.9987046339543421,
        ],
        RightForearm: [0.11742920480714429, 0.007620085701092995, -0.003691329459868033, 0.9930451518239953],
        RightHand: [0.11846742840848937, -0.06276016728083547, 0.020674186082873233, 0.9907568799162794],
        LeftUpperLeg: [-0.036738975241886365, 0.02919465282227786, 0.027254473009437064, 0.9985264638616512],
        LeftLowerLeg: [0.021449255153506055, 0.02372470178837211, -0.02085042083218837, 0.9992709069683212],
        LeftFoot: [-0.016725920140743256, 0.31784194707870483, 0.0007327243220061064, 0.9479959011077881],
        LeftUpperArm: [-0.26044216752052307, -0.14931699633598328, 0.04328073188662529, 0.952890932559967],
        LeftForearm: [0.12754154420728936, 0.060000894229159704, -0.028771098358384383, 0.9895985298338956],
        LeftHand: [0.10377493585462914, 0.04882008234900816, -0.02340977454793093, 0.9931260421961827],
      },
      modelPosition: [0.5166622375449808, 0.2427207154741034, 0.06909768512080441],
      morph: { HandRelax: 0, HandGrip: 0 },
    },
    {
      frame: 6,
      time: 0.2,
      pose: {
        Hips: [-0.35694377795069154, 0.8183658240036155, -0.15348761033452143, 0.4234501989124212],
        Chest: [0.09486795605306113, -0.39943869371816315, 0.1992876741237586, 0.8897939086826147],
        Head: [-0.05466951840347979, 0.014976759699073233, -0.005761489048049456, 0.9983755441048788],
        RightUpperLeg: [-0.48318393889255257, 0.13279204234198072, -0.3019061744085301, 0.8110192595954899],
        RightLowerLeg: [-0.2928240357851128, 0.027658586339047286, -0.007586988836274978, 0.9557361286535503],
        RightFoot: [-0.06773272395390198, 0.6649932245497581, -0.37851362320669296, -0.6402528876762758],
        RightUpperArm: [0.5476536658053891, 0.07443295473210763, -0.12066231383481539, 0.8246064847930684],
        RightForearm: [-0.9019377736411242, -0.000955455288355327, 0.0084130091362103, -0.4317829776795071],
        RightHand: [0.11846742495626184, -0.06276016609897553, 0.020674186218375856, 0.9907568781901945],
        LeftUpperLeg: [-0.021292870108865235, 0.254741303772453, 0.0844188318797212, 0.9630819919235851],
        LeftLowerLeg: [-0.14676265669722668, 0.026890868568106394, -0.016567520600737858, 0.988667368771748],
        LeftFoot: [-0.016725920140743256, 0.31784194707870483, 0.0007327243220061064, 0.9479959011077881],
        LeftUpperArm: [-0.26044216752052307, -0.14931699633598328, 0.04328073188662529, 0.952890932559967],
        LeftForearm: [0.1275415434495662, 0.06000089630884102, -0.028771094034052397, 0.9895985263091679],
        LeftHand: [0.10377493603520288, 0.04882008169419313, -0.023409773737608774, 0.9931260406675315],
      },
      modelPosition: [0.8150386072591143, 0.28349039940759485, 0.023556029018456243],
      morph: { HandRelax: 0, HandGrip: 0 },
    },
    {
      frame: 8,
      time: 0.26666666666666666,
      pose: {
        Hips: [-0.3103080148797164, 0.7114439067154008, -0.13343399874197276, 0.6162401086254162],
        Chest: [0.08334474768451591, -0.31523709251864557, 0.16223697654131106, 0.9313207686609937],
        Head: [-0.05466951852612747, 0.014976760223974516, -0.005761489172180572, 0.9983755467044357],
        RightUpperLeg: [-0.39269216570195226, 0.10718984090897263, -0.24675419028674572, 0.8794404965907061],
        RightLowerLeg: [
          -0.24592822281795998, 0.027256236590953657, -0.008925076452395191, 0.9688636466492675,
        ],
        RightFoot: [-0.06317541996097371, 0.615482459301333, -0.30882766939054157, -0.722368121713988],
        RightUpperArm: [0.42379767553506953, 0.06361562754579769, -0.10530585725638261, 0.897362410590952],
        RightForearm: [-0.5831878560354207, -0.00488323478809505, 0.006917053528997725, -0.8122931837247627],
        RightHand: [0.118467424602299, -0.06276016604086106, 0.020674186304197213, 0.9907568806590216],
        LeftUpperLeg: [-0.026680479718603035, 0.22263250901755255, 0.07044720478326864, 0.9719877031555805],
        LeftLowerLeg: [-0.10659305913413371, 0.026197676728431808, -0.017643220624087727, 0.9938009604687734],
        LeftFoot: [-0.016725920140743256, 0.31784194707870483, 0.0007327243220061064, 0.9479959011077881],
        LeftUpperArm: [-0.26044216752052307, -0.14931699633598328, 0.04328073188662529, 0.952890932559967],
        LeftForearm: [0.1275415438907906, 0.060000897003640724, -0.028771093302904106, 0.9895985302035344],
        LeftHand: [0.1037749362799322, 0.04882008166137116, -0.02340977362260407, 0.9931260423582426],
      },
      modelPosition: [0.6520308869881551, 0.22679231792905702, 0.018844823214764994],
      morph: { HandRelax: 0, HandGrip: 0 },
    },
    {
      frame: 11,
      time: 0.36666666666666664,
      pose: {
        Hips: [-4387902138697883e-26, 17839700326495808e-24, 5853249976604799e-25, 0.9999999999999998],
        Chest: [0.029965134242791742, 0.04496455456444304, 0.0013493431131952054, 0.9985381372035953],
        Head: [-0.054669517802922195, 0.014976761991059222, -0.005761489540785991, 0.9983755349363029],
        RightUpperArm: [
          -0.13212739697055345, 0.009653459737963378, -0.025651218473745883, 0.9908537873160936,
        ],
        RightForearm: [
          -0.015180229419023819, 0.008041991165242127, -0.002649150857230534, 0.9998489022155921,
        ],
        RightHand: [0.1184674207661663, -0.06276016452621726, 0.020674186225110417, 0.9907568702932337],
        LeftUpperArm: [-0.26044216685905525, -0.14931700267295633, 0.04328072042208563, 0.9528909322684758],
        LeftForearm: [0.12754154139196827, 0.06000089777700666, -0.028771089416491938, 0.9895985126986744],
        LeftHand: [0.10377493575830875, 0.048820080824166015, -0.02340977282409003, 0.9931260347609133],
        RightUpperLeg: [0.017886088486034873, -0.00834007646324795, 0.004679802304965973, 0.9997943054986457],
        RightLowerLeg: [0.05364011172253277, -0.025011747802049556, 0.01403462933525369, -0.9981483874708836],
        RightFoot: [0.0368789718780816, -0.3395581000791975, -0.0027374778690971843, 0.9398578499118312],
        LeftUpperLeg: [-0.03960870760967598, -0.016517226983163377, 0.015535234847403835, 0.9989579317014564],
        LeftLowerLeg: [0.05517207220554243, 0.023007278673950693, -0.021639463854591968, 0.9979771972378487],
        LeftFoot: [-0.016725918717328498, 0.31784193265187916, 0.0007327224333082403, 0.9479959059713492],
      },
      modelPosition: [5904318738726247e-24, -7985094252482838e-24, 0],
    },
  ],
};
var ah = {
  formatVersion: 1,
  type: "humanoid-pose-animation",
  name: "LowRoundhouse_Right",
  fps: 30,
  totalFrames: 60,
  durationSeconds: 2,
  boneNames: [
    "Hips",
    "Chest",
    "Head",
    "RightUpperLeg",
    "RightLowerLeg",
    "RightFoot",
    "RightUpperArm",
    "RightForearm",
    "RightHand",
    "LeftUpperLeg",
    "LeftLowerLeg",
    "LeftFoot",
    "LeftUpperArm",
    "LeftForearm",
    "LeftHand",
  ],
  keyframes: [
    {
      frame: 0,
      time: 0,
      pose: {
        Hips: [0, 0, 0, 1],
        Chest: [0.02996513433754444, 0.04496457055211067, 0.001349342055618763, 0.9985381364822388],
        Head: [-0.054669518023729324, 0.014976756647229195, -0.00576148834079504, 0.9983755350112915],
        RightUpperArm: [-0.13212740421295166, 0.009653467684984207, -0.02565121091902256, 0.9908537864685059],
        RightForearm: [-0.01518022920936346, 0.008041988126933575, -0.002649157540872693, 0.9998489022254944],
        RightHand: [0.11846742779016495, -0.06276016682386398, 0.02067418582737446, 0.9907568693161011],
        LeftUpperArm: [-0.26044216752052307, -0.14931699633598328, 0.04328073188662529, 0.952890932559967],
        LeftForearm: [0.12754154205322266, 0.06000089272856712, -0.02877109870314598, 0.9895985126495361],
        LeftHand: [0.10377493500709534, 0.04882008209824562, -0.023409774526953697, 0.9931260347366333],
        RightUpperLeg: [0.017886145040392876, -0.008340096101164818, 0.00467979209497571, 0.9997943043708801],
        RightLowerLeg: [
          -0.053640205413103104, 0.025011789053678513, -0.014034607447683811, 0.9981483817100525,
        ],
        RightFoot: [0.03687898442149162, -0.33955812454223633, -0.0027374927885830402, 0.9398578405380249],
        LeftUpperLeg: [-0.039608705788850784, -0.01651720516383648, 0.015535243786871433, 0.9989579319953918],
        LeftLowerLeg: [0.05517207086086273, 0.02300727553665638, -0.021639473736286163, 0.9979771971702576],
        LeftFoot: [-0.016725920140743256, 0.31784194707870483, 0.0007327243220061064, 0.9479959011077881],
      },
      modelPosition: [0, -10013580298284808e-24, 0],
    },
    {
      frame: 1,
      time: 0.03333333333333333,
      pose: {
        Hips: [-0.04913579823308855, 0.19157337400916655, -0.03905483942909431, 0.9794692620087214],
        Chest: [0.01302737914648884, 0.39615086187371634, 0.05588354171015184, 0.9163906245699103],
        Head: [-0.054669518307499526, 0.014976757132130997, -0.005761488434827695, 0.9983755403761707],
        RightUpperLeg: [-0.038531382661371266, 0.07496334913647303, -0.0445132509063001, 0.9954468426808203],
        RightLowerLeg: [
          -0.10855013865574017, 0.025747015619311496, -0.012635306858592531, 0.9936771732668798,
        ],
        RightFoot: [0.028090940940757703, -0.3626171539273342, 0.038410080478699, 0.930722509140361],
        RightUpperArm: [-0.13212740421295166, 0.009653467684984207, -0.02565121091902256, 0.9908537864685059],
        RightForearm: [
          -0.015180229310038257, 0.008041988408819041, -0.002649157028124428, 0.9998489083102557,
        ],
        RightHand: [0.11846742779439863, -0.06276016693485899, 0.02067418595215191, 0.9907568743021602],
        LeftUpperLeg: [-0.06713490439557, -0.044681550015946134, 0.03582059766282832, 0.996099051743335],
        LeftLowerLeg: [0.04545496455176738, 0.02321682793093486, -0.021414491344960394, 0.9984669634945103],
        LeftFoot: [-0.016725920140743256, 0.31784194707870483, 0.0007327243220061064, 0.9479959011077881],
        LeftUpperArm: [-0.26044216752052307, -0.14931699633598328, 0.04328073188662529, 0.952890932559967],
        LeftForearm: [0.1275415430386602, 0.06000089361760251, -0.028771098204499305, 0.9895985206681115],
        LeftHand: [0.10377493545724445, 0.048820082178946705, -0.023409774477713228, 0.9931260382144838],
      },
      modelPosition: [0.177644367350154, 0.029591186333855622, -0.011429635550792416],
      morph: { HandRelax: 0, HandGrip: 0 },
    },
    {
      frame: 4,
      time: 0.13333333333333333,
      pose: {
        Hips: [-0.17686097814312507, 0.689555385926824, -0.14057524963542523, 0.6880931356578874],
        Chest: [0.07854144627396197, 0.012523646958206763, -0.013185331557178277, 0.9967449667708408],
        Head: [-0.05466951869374387, 0.014976758459431132, -0.005761488667913446, 0.9983755479777612],
        RightUpperLeg: [-0.336159113594201, 0.3414327113954603, 0.18868214432637084, 0.8572163170296289],
        RightLowerLeg: [0.5076997038635593, 0.013065894117255755, -0.02553120049882328, 0.8610565964211462],
        RightFoot: [0.001409346094696064, -0.42639446312186763, 0.16091172361092265, 0.8901085377995014],
        RightUpperArm: [-0.5020262069516424, 0.018752813048929826, -0.01998764775327762, 0.8644180496939978],
        RightForearm: [0.34914482006430186, 0.00652981401016245, -0.0053900968072329745, 0.937030517484814],
        RightHand: [0.11846742687976809, -0.06276016677657408, 0.02067418616465222, 0.9907568815049559],
        LeftUpperLeg: [-0.1487041653937992, -0.12842526476464228, 0.09609400994791564, 0.9757868375051284],
        LeftLowerLeg: [0.016281488230249948, 0.02383220735976537, -0.020727455705433925, 0.9993684671027803],
        LeftFoot: [-0.016725920140743256, 0.31784194707870483, 0.0007327243220061064, 0.9479959011077881],
        LeftUpperArm: [-0.26044216752052307, -0.14931699633598328, 0.04328073188662529, 0.952890932559967],
        LeftForearm: [0.1275415443613271, 0.06000089551617319, -0.02877109634003793, 0.9895985320483333],
        LeftHand: [0.1037749362327591, 0.04882008215057754, -0.02340977420029727, 0.9931260431459303],
      },
      modelPosition: [0.46397231257817606, 0.0864612903613009, 0.09436346765719839],
      morph: { HandRelax: 0, HandGrip: 0 },
    },
    {
      frame: 6,
      time: 0.2,
      pose: {
        Hips: [-0.22871745252826856, 0.8917362829391368, -0.18179257698733742, 0.3456098776817207],
        Chest: [0.06116694528532633, -0.48801834340001277, 0.2438263516274154, 0.8358500988053613],
        Head: [-0.05466951846197937, 0.014976759210264525, -0.0057614887717419416, 0.998375544110602],
        RightUpperLeg: [0.22155626885270793, 0.4368288548019356, -0.31137954038667526, 0.8143317358834579],
        RightLowerLeg: [-0.37486356373241925, 0.02821378597467861, -0.005151900508678588, 0.9266362674388408],
        RightFoot: [-0.016430633745827913, -0.4639115059414506, 0.24082290279277418, 0.8523617261130844],
        RightUpperArm: [-0.13212740421295166, 0.009653467684984207, -0.02565121091902256, 0.9908537864685059],
        RightForearm: [-0.6741671491055942, -0.004040940430747017, 0.007440592469440743, -0.7385302582853301],
        RightHand: [0.11846742529443968, -0.06276016615422322, 0.02067418613606796, 0.9907568781479748],
        LeftUpperLeg: [-0.20170795940952352, -0.1830808869447709, 0.13539558070053548, 0.95260868418345],
        LeftLowerLeg: [
          -0.0031767454715038793, 0.024231201789440195, -0.020259575786340543, 0.9994960488981878,
        ],
        LeftFoot: [-0.016725920140743256, 0.31784194707870483, 0.0007327243220061064, 0.9479959011077881],
        LeftUpperArm: [-0.26044216752052307, -0.14931699633598328, 0.04328073188662529, 0.952890932559967],
        LeftForearm: [0.12754154352447133, 0.060000895973369536, -0.028771094709370577, 0.9895985263002188],
        LeftHand: [0.10377493614492618, 0.04882008184712139, -0.023409773878911574, 0.9931260406452171],
      },
      modelPosition: [0.6548576093968574, 0.12437469304626442, 0.16489220312919228],
      morph: { HandRelax: 0, HandGrip: 0 },
    },
    {
      frame: 7,
      time: 0.23333333333333334,
      pose: {
        Hips: [-0.20164931206119574, 0.7862015208966203, -0.16027787842879856, 0.561725667182345],
        Chest: [0.05647021908767572, -0.3901037548116045, 0.19997336596600063, 0.8970177309140718],
        Head: [-0.05466951858983466, 0.014976759831604921, -0.005761488877558891, 0.9983755467085329],
        RightUpperLeg: [-0.2482458804947693, 0.5896791979343761, -0.36231235001178463, 0.6777773998669537],
        RightLowerLeg: [-0.3127955778158386, 0.027811554963888437, -0.007005499022849394, 0.9493873724667934],
        RightFoot: [-0.005734573241836661, -0.441910172065624, 0.19310342263578537, 0.8760100489460498],
        RightUpperArm: [-0.13212740421295166, 0.009653467684984207, -0.02565121091902256, 0.9908537864685059],
        RightForearm: [
          -0.015180229472968347, 0.008041989967004148, -0.0026491536413139733, 0.9998489155241214,
        ],
        RightHand: [0.11846742474067962, -0.06276016601746234, 0.020674186218044864, 0.9907568806457545],
        LeftUpperLeg: [-0.1700698984259793, -0.1504332627247194, 0.11192298515770376, 0.9674292192946441],
        LeftLowerLeg: [0.008498522569078047, 0.023992898240603418, -0.020541234621288786, 0.9994649589955091],
        LeftFoot: [-0.016725920140743256, 0.31784194707870483, 0.0007327243220061064, 0.9479959011077881],
        LeftUpperArm: [-0.26044216752052307, -0.14931699633598328, 0.04328073188662529, 0.952890932559967],
        LeftForearm: [0.12754154395722286, 0.060000896789593694, -0.028771093768832502, 0.9895985301944036],
        LeftHand: [0.10377493644603766, 0.048820081800039036, -0.023409773729705, 0.9931260423315442],
      },
      modelPosition: [0.5238860886983496, 0.09949975283999268, 0.13191376250335382],
      morph: { HandRelax: 0, HandGrip: 0 },
    },
    {
      frame: 9,
      time: 0.3,
      pose: {
        Hips: [-0.11409835183478874, 0.4448529917773594, -0.09068933341061326, 0.8836644310035658],
        Chest: [0.010509290122781373, 0.13105390841754783, 0.11249512175840906, 0.9849158634405327],
        Head: [-0.05466951858227821, 0.014976761002163493, -0.005761489061447714, 0.9983755470966083],
        RightUpperLeg: [-0.12617636124559964, 0.3184204144987451, -0.19588824601130556, 0.9188665693977627],
        RightLowerLeg: [0.11097403921849844, 0.022367977956438943, -0.017950849443899963, 0.9934093885319725],
        RightFoot: [0.015679832938450808, -0.39343459840338035, 0.09584080385778022, 0.9142089008319416],
        RightUpperArm: [-0.13212740421295166, 0.009653467684984207, -0.02565121091902256, 0.9908537864685059],
        RightForearm: [
          -0.01518022950379181, 0.008041990641561022, -0.0026491521193790146, 0.9998489159812456,
        ],
        RightHand: [0.11846742310821104, -0.06276016546584007, 0.02067418629038799, 0.990756881251109],
        LeftUpperLeg: [-0.10543722397978886, -0.08395132202410847, 0.06409257074352401, 0.9888009386866048],
        LeftLowerLeg: [0.031843986948271875, 0.02350650289244846, -0.021096105925970512, 0.9989936826909784],
        LeftFoot: [-0.016725920140743256, 0.31784194707870483, 0.0007327243220061064, 0.9479959011077881],
        LeftUpperArm: [-0.26044216752052307, -0.14931699633598328, 0.04328073188662529, 0.952890932559967],
        LeftForearm: [0.1275415438979437, 0.060000897986985616, -0.02877109167914199, 0.9895985308073609],
        LeftHand: [0.10377493672279983, 0.04882008155276392, -0.023409773357873705, 0.993126042589539],
      },
      modelPosition: [0.26194304730133416, 0.049749872427449215, 0.06595688125167691],
      morph: { HandRelax: 0, HandGrip: 0 },
    },
    {
      frame: 11,
      time: 0.36666666666666664,
      pose: {
        Hips: [-4387902138697883e-26, 17839700326495808e-24, 5853249976604799e-25, 0.9999999999999998],
        Chest: [0.029965134312525434, 0.04496455454795342, 0.0013493425688923515, 0.9985381372029808],
        Head: [-0.054669517887459836, 0.014976761984446075, -0.005761489172907654, 0.998375534933896],
        RightUpperArm: [
          -0.13212739645266003, 0.009653459320039394, -0.025651218083411136, 0.9908537873993298,
        ],
        RightForearm: [
          -0.01518022931870825, 0.008041991201737394, -0.0026491505597654066, 0.9998489022176098,
        ],
        RightHand: [0.11846742010535785, -0.06276016418823285, 0.020674186123580244, 0.9907568703957768],
        LeftUpperArm: [-0.2604421671864049, -0.14931700316891883, 0.043280720601495175, 0.9528909320931396],
        LeftForearm: [0.12754154142450877, 0.06000089804865732, -0.02877108904486112, 0.9895985126888143],
        LeftHand: [0.10377493614994268, 0.048820080905792256, -0.023409772794383457, 0.9931260347166778],
        RightUpperLeg: [
          0.017886108467054736, -0.008340083628134215, 0.004679816876367963, 0.9997943050132163,
        ],
        RightLowerLeg: [-0.05364015260243588, 0.02501176242531142, -0.014034646327286623, 0.998148384668661],
        RightFoot: [0.03687899243923648, -0.33955810680789883, -0.002737480391416393, 0.9398578466666974],
        LeftUpperLeg: [-0.03960870760967598, -0.016517226983163377, 0.015535234847403835, 0.9989579317014564],
        LeftLowerLeg: [0.05517207220554243, 0.023007278673950693, -0.021639463854591968, 0.9979771972378487],
        LeftFoot: [-0.016725918717328498, 0.31784193265187916, 0.0007327224333082403, 0.9479959059713492],
      },
      modelPosition: [5904318738726247e-24, -7985094252482838e-24, 0],
    },
  ],
};
var ts = {};
for (let [i, [t, e]] of Object.entries(nl)) {
  let n = new Se();
  (n.position.fromArray(e), t && ts[t].add(n), (ts[i] = n));
}
var Q0 = new cn();
function j0(i, t = il.keyframes) {
  let e = Math.max(
      1,
      t.findIndex((a) => a.frame >= Math.min(i, t.at(-1).frame)),
    ),
    n = t[e - 1],
    s = t[e],
    r = Gn.clamp((i - n.frame) / (s.frame - n.frame), 0, 1);
  for (let [a, o] of Object.entries(ts))
    o.quaternion.fromArray(n.pose[a]).normalize().slerp(Q0.fromArray(s.pose[a]).normalize(), r);
  return (
    (ts.Hips.position.fromArray(n.modelPosition).lerp(new B().fromArray(s.modelPosition), r).y +=
      nl.Hips[1][1]),
    ts.Hips.updateMatrixWorld(!0),
    ts
  );
}
function oh(i, t, e, n, s, r, a, o) {
  let l = i < 0.08 ? (6 * i) / 0.08 : i < 0.205 ? 6 + (i - 0.08) / 0.125 : 7 + (4 * (i - 0.205)) / 0.145,
    c = j0(l, e === 2 ? ah.keyframes : il.keyframes),
    h = 0.53 - c.LeftFoot.matrixWorld.elements[12];
  function u(p, g) {
    (p.position.setFromMatrixPosition(g.matrixWorld),
      (p.position.x = t * (p.position.x + h)),
      p.quaternion.setFromRotationMatrix(g.matrixWorld),
      t < 0 && ((p.quaternion.y *= -1), (p.quaternion.z *= -1)));
  }
  (u(n, c.Hips), u(s, c.Chest), u(r, c.Head));
  let f = new B();
  for (let p of a) {
    let g = p.s * t < 0 ? "Right" : "Left";
    (f.setFromMatrixPosition(c[g + "UpperLeg"].matrixWorld),
      (f.x = t * (f.x + h)),
      u(p.knee, c[g + "LowerLeg"]),
      u(p.foot, c[g + "Foot"]),
      u(p.shoulder, c[g + "UpperArm"]),
      u(p.elbow, c[g + "Forearm"]),
      u(p.hand, c[g + "Hand"]));
    let y = p.knee.position,
      m = p.foot.position,
      d = p.elbow.position,
      w = p.hand.position;
    (o(p.sleeve, p.shoulder.position, d), o(p.forearm, d, w), o(p.cuff, d, d.clone().lerp(w, 0.39)));
    let x = y.clone().lerp(m, 0.69);
    (o(p.thigh, f, y), o(p.leg, y, x), o(p.calf, x, m), o(p.hem, x, y.clone().lerp(m, 0.62)));
  }
}
var _i = [2.09, 1.38, 0.53],
  Wn = 1.22;
function lh(i) {
  let t = 1 + Math.floor(i / 15);
  return { level: t, speed: Math.min(3, 1.32 + 0.13 * (t - 1)), gap: Math.max(0.59, 1.55 - 0.105 * (t - 1)) };
}
function ch(i, t, e) {
  if (
    ((i.x -= e * i.speed),
    t &&
      t.side === i.side &&
      t.row === i.row &&
      t.age >= 0.068 &&
      t.age <= 0.205 &&
      Math.abs(i.x - Wn) < 0.328)
  )
    return "hit";
  if (i.x < 0.42) return "damage";
}
function hh({ level: i, speed: t, gap: e }) {
  return {
    remaining: i >= 5 ? 3 : i >= 3 ? 2 : 1,
    speed: t,
    gap: e,
    spacing: Math.max(0.4, 0.58 - 0.04 * (i - 3)),
    lastLane: -1,
  };
}
function uh(i, t = Math.random) {
  let e = (t() < 0.5 ? 0 : 3) + Math.floor(t() * 3);
  return (
    e === i.lastLane && (e = (e + 1 + Math.floor(t() * 5)) % 6),
    (i.lastLane = e),
    i.remaining--,
    { side: e < 3 ? -1 : 1, row: e % 3, speed: i.speed, delay: i.remaining ? i.spacing : i.gap }
  );
}
var re = (...i) => new B(...i),
  fh = re(0, 1, 0),
  bs = Gn.smoothstep;
function sl(i, t = []) {
  function l(L) {
    let _ = new Pe();
    return (L.add(_), _);
  }
  let c = new Map();
  function h(L, _, M, F = 0, N = 0, k = 0) {
    c.has(M) || c.set(M, new di({ color: M, flatShading: !0, roughness: 0.82 }));
    let G = new oe(_, c.get(M));
    return (L.add(G), G.position.set(F, N, k), G);
  }
  let u = new Zi(1, 12, 9),
    f = new ui();
  function p(L, _, M, F, N, k, G, O) {
    let Z = h(L, u, _, M, F, N);
    return (Z.scale.set(k, G, O), Z);
  }
  function g(L, _, M, F, N, k, G, O, Z = 0) {
    let W = h(L, f, _, M, F, N);
    return (W.scale.set(k, G, O), (W.rotation.z = Z), W);
  }
  function y(L, _, M, F, N, k, G = 1) {
    let O = h(L, new fi(F, N, k, 12), _, 0, M, 0);
    return ((O.scale.z = G), O);
  }
  let m = l(i),
    d = l(i),
    w = l(i);
  (y(m, 16316671, 0.016, 0.203, 0.31, 0.255, 0.84),
    y(m, 1513253, 0.148, 0.225, 0.235, 0.096, 0.9),
    p(m, 1513253, 0, 0.142, 0.205, 0.066, 0.06, 0.045),
    y(d, 16316671, 0.19, 0.284, 0.201, 0.404, 0.82),
    y(d, 16316671, 0.44, 0.123, 0.285, 0.11, 0.82),
    y(d, 16756352, 0.505, 0.085, 0.092, 0.18));
  let x = [],
    b = [];
  for (let L of [-1, 1])
    (x.push(g(m, 1513253, 0.079 * L, -0.018, 0.26, 0.06, 0.35, 0.032, L * 0.35)),
      g(d, 12699615, L * 0.079, 0.34, 0.202, 0.073, 0.361, 0.027, -L * 0.47),
      g(d, 16316671, L * 0.082, 0.347, 0.218, 0.052, 0.365, 0.025, -L * 0.47));
  (p(w, 16756352, 0, 0, 0.017, 0.243, 0.256, 0.238), p(w, 2693413, 0, 0.056, -0.05, 0.28, 0.289, 0.259));
  let R = l(w);
  (R.position.set(0, 0.279, -0.154), p(R, 11540784, 0, 0, 0, 0.087, 0.083, 0.095));
  for (let L = 0; L < 3; L++)
    ((p(
      R,
      L === 1 ? 4597813 : 2693413,
      -0.18 - L * 0.05,
      0.028 - L * 0.041,
      -0.08,
      0.244,
      0.097,
      0.112,
    ).rotation.z = 0.35 + L * 0.25),
      (p(R, 2693413, -0.37 - L * 0.046, -0.177, -0.09, 0.086, 0.232, 0.09).rotation.z = -0.46));
  for (let L of [-1, 1]) {
    (p(w, 16756352, L * 0.235, -0.02, 0.026, 0.04, 0.063, 0.038),
      (p(w, 2693413, L * 0.218, 0.04, 0.126, 0.046, 0.195, 0.074).rotation.z = L * 0.14));
    let _ = p(w, 16775921, L * 0.103, 0.002, 0.232, 0.062, 0.057, 0.019),
      M = p(w, 4333867, L * 0.098, 0.004, 0.248, 0.036, 0.052, 0.012),
      F = p(w, 16777215, L * 0.089, 0.023, 0.26, 0.012, 0.012, 0.005),
      N = g(w, 2693413, L * 0.105, 0.049, 0.246, 0.131, 0.018, 0.014, L * 0.19);
    (b.push({ white: _, pupil: M, glint: F, lid: N, s: L }),
      g(w, 2693413, L * 0.102, 0.08, 0.231, 0.109, 0.015, 0.012, L * 0.22));
  }
  for (let L = -2; L <= 2; L++) {
    let _ = p(
      w,
      L % 2 ? 2693413 : 4597813,
      L * 0.084,
      0.195 - 0.012 * Math.abs(L),
      0.173,
      0.076,
      0.14,
      0.075,
    );
    _.rotation.z = 0.5 - L * 0.26;
  }
  p(w, 10042690, 0, -0.107, 0.234, 0.036, 0.009, 0.008);
  function E(L, _, M) {
    let F = M.clone().sub(_);
    (L.position.copy(_).lerp(M, 0.5),
      (L.scale.y = F.length() + 0.018),
      L.quaternion.setFromUnitVectors(fh, F.normalize()));
  }
  let T = (L, _, M) => y(i, L, 0, M, _, 1);
  for (let L of [-1, 1]) {
    let _ = l(i),
      M = l(i);
    (p(_, 16756352, 0, -0.014, 0.054, 0.082, 0.07, 0.153), p(_, 16756352, 0, 0.034, 0, 0.072, 0.086, 0.077));
    for (let F = 0; F < 4; F++)
      p(_, 16756352, L * (F - 1.5) * 0.038, -0.032, 0.192 - F * 0.008, 0.023, 0.033, 0.043);
    (p(M, 16756352, 0, 0, 0, 0.091, 0.098, 0.088),
      p(M, 16756352, -L * 0.059, -0.017, 0.052, 0.043, 0.054, 0.046));
    for (let F = 0; F < 4; F++) p(M, 16756352, L * (F - 1.5) * 0.036, 0.034, 0.058, 0.025, 0.05, 0.035);
    t.push({
      s: L,
      foot: _,
      hand: M,
      thigh: T(16316671, 0.16, 0.143),
      leg: T(16316671, 0.153, 0.118),
      calf: T(16756352, 0.082, 0.062),
      hem: T(12699615, 0.123, 0.125),
      knee: p(i, 16316671, 0, 0, 0, 0.148, 0.148, 0.14),
      shoulder: p(i, 16316671, 0, 0, 0, 0.133, 0.128, 0.133),
      sleeve: T(16316671, 0.137, 0.119),
      elbow: p(i, 16316671, 0, 0, 0, 0.12, 0.12, 0.12),
      cuff: T(16316671, 0.12, 0.105),
      forearm: T(16756352, 0.08, 0.06),
    });
  }
  let D = rh(b);
  const girlPose = (L, _, M, F = 0, N = null) => {
    girlPose.rig.sideways = !!N; // girl: 横向きの構え(サンドバッグ・CPU対戦)
    _ || M || F < 0 ? D(0, !1) : F > 0 && D(F, !0);
    let k = _?.age || 0,
      G = _?.side || 1,
      O = _?.row ?? 1,
      Z = O !== 1,
      W = O === 0,
      st = (it, ht, Bt, Ut) => bs(k, it, ht) * (1 - bs(k, Bt, Ut)),
      et = st(0, 0.049, 0.201, 0.342),
      at = st(0.009, 0.071, 0.184, 0.329),
      Ot = st(0.026, 0.081, 0.184, 0.281),
      kt = bs(k, 0, 0.048) * (1 - bs(k, 0.041, 0.083)),
      q = st(0.187, 0.257, 0.257, 0.347),
      K = N ? 1 - et : 0,
      pt = (it, ht) => (N ? ht.applyQuaternion(it.quaternion).add(it.position) : it.localToWorld(ht)),
      ct = 0.017 * Math.sin(4 * L),
      Rt = G * (Z ? (W ? 0.56 : 0.27) * at : -0.16 * at) + 0.32 * M;
    if (
      (m.position.set((Z ? 0.326 : 0.175) * G * et - 0.126 * M, 0.973 + ct + (Z ? 0.112 : -0.069) * et, 0),
      m.rotation.set(0, K * 0.29 + G * ((Z ? 1.97 : 0.78) * et - 0.22 * kt), Z ? G * 0.31 * at : 0, "ZXY"),
      d.position.copy(m.position).add(re(0, 0.144, 0)),
      d.rotation.set(
        0.06 - 0.16 * Math.abs(M),
        G * ((Z ? 1.39 : 1.22) * at - 0.19 * kt) + 0.09 * (1 - et) + K * 0.43,
        Rt,
        "ZXY",
      ),
      w.position.copy(pt(d, re(0, 0.749, 0.012))),
      w.rotation.set(-0.05, 0.12 * (1 - et) + K * 0.94 + G * 0.91 * et, Rt * 0.32),
      (R.rotation.z = Math.sin(L * 4) * 0.048 + 0.38 * (kt - q) - 0.24 * at),
      x.forEach((it, ht) => {
        it.rotation.z = (ht ? 1 : -1) * 0.35 + G * (kt - 0.6 * q) * 0.56;
      }),
      _ && Z)
    ) {
      if ((oh(k, G, O, m, d, w, t, E), N)) {
        let it = re(0, 0, 1).applyQuaternion(w.quaternion);
        w.rotateOnWorldAxis(fh, Math.max(0, 1.06 - Math.atan2(it.x, it.z)));
      }
      return;
    }
    for (let it of t) {
      let ht = it.s,
        Bt = G === ht,
        Ut = pt(m, re(0.133 * ht, 0, 0)),
        C = pt(d, re(0.26 * ht, 0.375, 0)),
        Yt = re(0.53 * ht, 0.084, 0.067 * ht * (1 - et)),
        wt = re(0.398 * ht, 0.504, 0.177),
        It = re(0.307 * ht, 1.56 + ct + 0.053 * ht, 0.418 + 0.045 * ht),
        yt = re(0.414 * ht, 1.223 + ct, 0.124),
        Vt = ht * 0.66,
        Et = 0,
        A = 0;
      if (K) {
        let z = ht * N.stride * K;
        (N.orthodox &&
          ((Yt.x += ht * N.spread),
          (Yt.y += ht > 0 ? N.lead : N.rear),
          (wt.x += ht * N.spread * 0.55),
          (wt.y += (ht > 0 ? N.lead : N.rear) * 0.68),
          (Yt.z -= ht * 0.19 * K)),
          (Yt.x += z * 0.105),
          (Yt.y += Math.max(0, ht * N.lift) * 0.073 * K),
          (wt.x += z * 0.07),
          (Vt += (1.15 - Vt) * K),
          (It.x += K * (ht < 0 ? 0.34 : 0.21)),
          (It.z -= K * (ht < 0 ? 0.08 : 0.36)),
          (yt.x += K * 0.28),
          (yt.z += K * (ht < 0 ? 0.16 : -0.22)));
      }
      if (Z) {
        if (Bt)
          ((Yt.z = 0.067 * ht),
            (Vt -= G * 1.78 * et),
            wt.lerp(
              Ut.clone()
                .lerp(Yt, 0.54)
                .add(re(-0.066 * G, 0, 0.08)),
              et,
            ));
        else {
          let z = kt + q,
            Y = 1.18 - 2.06 * bs(k, 0.042, 0.218);
          (Yt.lerp(re(0.041 * G, W ? 0.974 : 0.448, 0.49), z),
            Yt.lerp(
              re(
                G * (Wn - 0.132 - 0.36 * (1 - Math.cos(Y))),
                _i[O] - (W ? 0.103 : -0.061),
                0.13 + 0.69 * Math.sin(Y),
              ),
              Ot,
            ),
            wt.lerp(re(G * 0.49, W ? 1.524 : 1.005, 0.568), z),
            wt.lerp(
              Ut.clone()
                .lerp(Yt, 0.53)
                .add(re(0.045 * G, 0.079, 0.074)),
              Ot,
            ),
            (Vt += (G * 1.54 - Vt) * et),
            (Et = G * (W ? 0.84 : -0.47) * Ot),
            (A = 0.72 * z));
        }
        Bt
          ? (It.lerp(re(0.03 * ht, 1.56, 0.482), at), yt.lerp(re(0.201 * ht, 1.29, 0.39), at))
          : (It.lerp(re(ht * 0.68, 1.372, 0.24), at), yt.lerp(re(ht * 0.79, 1.116, 0.059), at));
      } else
        ((Yt.x += G * (Bt ? 0.094 : 0.09) * et),
          (Yt.z += (Bt ? -0.12 : 0.12) * et),
          (Vt += (G * 1.28 - Vt) * et),
          wt.lerp(
            Ut.clone()
              .lerp(Yt, 0.53)
              .add(re(0.124 * G, 0, 0.12)),
            et,
          ),
          Bt
            ? (It.lerp(re(G * 0.094, 1.141, -0.224), at), yt.lerp(re(-G * 0.241, 1.148, -0.255), at))
            : (It.lerp(re(G * Wn, _i[1], 0.15), Ot),
              yt.lerp(
                C.clone()
                  .lerp(It, 0.48)
                  .add(re(0, -0.034, 0.045)),
                Ot,
              )));
      ((It.y -= 0.22 * Math.abs(M)),
        it.hand.position.copy(It),
        (it.hand.rotation.z = -G * Ot * 1.43),
        it.foot.position.copy(Yt),
        it.foot.rotation.set(A, Vt, Et, "ZXY"),
        it.shoulder.position.copy(C),
        it.elbow.position.copy(yt),
        it.knee.position.copy(wt),
        E(it.sleeve, C, yt),
        E(it.forearm, yt, It),
        E(it.cuff, yt, yt.clone().lerp(It, 0.39)));
      let v = wt.clone().lerp(Yt, 0.69);
      (E(it.thigh, Ut, wt), E(it.leg, wt, v), E(it.calf, v, Yt), E(it.hem, v, wt.clone().lerp(Yt, 0.62)));
    }
  };
  // girl: 人形は見えなくして(位置は当たり判定と動きの元に使う)、骨盤・胸・頭の位置と向きを渡す
  for (const part of i.children) part.visible = !1;
  girlPose.rig = { root: i, pelvis: m, chest: d, head: w, limbs: t };
  return girlPose;
}
function dh(i, t, e, n, s, r = !0) {
  let a = (h, ...u) => {
      ((i.fillStyle = h), i.fillRect(...u));
    },
    o = (h, ...u) => {
      ((i.fillStyle = h), i.beginPath(), u.forEach(([f, p]) => i.lineTo(f, p)), i.closePath(), i.fill());
    },
    l = (h, u, f, p, g) => {
      ((i.fillStyle = h), i.beginPath(), i.ellipse(u, f, p, g, 0, 0, 7), i.fill());
    },
    c = i.createLinearGradient(0, 0, 0, s);
  (c.addColorStop(0, "#2874b6"),
    c.addColorStop(0.68, "#a7ecff"),
    c.addColorStop(1, "#fff5be"),
    a(c, 0, 0, t, e),
    l("#fff7cb", 0.73 * t, e * 0.315, 0.095 * t, 0.095 * t));
  for (let [h, u] of [
    [0.1, 0.32],
    [0.88, 0.4],
    [0.45, 0.46],
  ])
    for (let f = 0; f < 5; f++) l("#ffffffa0", h * t + f * 19 - 36, e * u, 34, 10 + (f % 3) * 5);
  for (let h = 0; h < 6; h++) {
    let u = h * 0.23 * t,
      f = e * (0.375 + 0.05 * Math.sin(5 * h));
    (o(
      h % 2 ? "#86bbd0" : "#689aba",
      [u - 0.37 * t, s],
      [u - 0.12 * t, f + e * 0.095],
      [u, f],
      [u + 0.13 * t, f + e * 0.11],
      [u + 0.36 * t, s],
    ),
      o(
        "#fff9e6",
        [u - 0.085 * t, f + e * 0.068],
        [u, f],
        [u + 0.091 * t, f + 0.077 * e],
        [u + 0.027 * t, f + 0.041 * e],
        [u, f + 0.06 * e],
        [u - 0.034 * t, f + 0.042 * e],
      ));
  }
  for (let h = 0; h < 42; h++) {
    let u = (t * h) / 41,
      f = s - e * (0.22 + 0.07 * Math.cos(h * 0.13) + 0.035 * Math.sin(h * 11));
    (o("#247372", [u - 27, s], [u, f], [u + 27, s]), l("#408d72", u, f + 41, 22, 24));
  }
  a("#a44c39", 0, s - e * 0.144, t, e * 0.15);
  for (let h = 0; h < 19; h++) a("#733339", (t * h) / 18, s - e * 0.144, 3, e * 0.15);
  a("#353f53", 0, s - e * 0.15, t, 8);
  for (let h of [-1, 1]) {
    let u = t * (0.5 + 0.42 * h);
    (a("#902f24", u - 9, s - e * 0.5, 18, e * 0.5),
      a("#e66031", u - 6, s - e * 0.5, 9, e * 0.5),
      a("#303346", u - 12, s - 25, 24, 25));
  }
  (a("#b24329", 0, s - e * 0.431, t, 9),
    a("#e86130", 0, s - e * 0.505, t, 14),
    a("#2e3444", 0, s - e * 0.51, t, 7),
    a("#d89558", 0, s - 0.14 * n, t, e));
  for (let h = 0; h < 12; h++) {
    let u = s - 0.14 * n + h * n * 0.16;
    (a("#ffcb82", 0, u, t, 2), a("#a85d3e", 0, u + 2, t, 1));
    for (let f = 0; f < 4; f++) a("#b57049", ((f + (h % 2) * 0.5) * t) / 3, u, 1, n * 0.16);
  }
  // girl: 床の影は、体に付いて動くように Ps で描く(元は球のモードだけ背景に描いていた)
}
var ns = ["#ff664e", "#26dcff", "#ffcf3a"],
  ph = ["#c03932", "#006da6", "#ad650e"],
  dt = (i) => document.getElementById(i),
  Ke = new wr(),
  Br = new $i(-2, 2, 4, -1, 0.1, 20),
  ws = new br({ canvas: dt("view"), antialias: !0, alpha: !0 });
Br.position.z = 6;
Ke.add(new Cr(16775935, 16767167, 1.78));
var _h = new vs(16773839, 2.3);
_h.position.set(-3, 5, 4);
Ke.add(_h);
var xh = new vs(11206655, 2.2);
xh.position.set(3, 2, -3);
Ke.add(xh);
var ee = null,
  un,
  vh,
  de = !1,
  Xn,
  ll = 0,
  zr = 0,
  Ps = new oe(new Er(1, 24), new Tn({ color: 4727857, transparent: !0, opacity: 0.45, depthWrite: !1 }));
// girl: 球のモードでも使う
Ps.scale.set(0.73 * BODY, 0.091 * BODY, 1); // girl
Ke.add(Ps);
var kr = new B(),
  fn = new Pe(),
  qn = { stride: 0, lift: 0 };
Ke.add(fn);
var Gr = Jc(ve.doubleTap, (i) => ee?.dash(i)),
  As = $c(
    dt("pad"),
    () => de && ae === "play",
    (i, t) => {
      ee && Ne <= 0 && Gr(i, t);
    },
  ),
  cl = [],
  rl = sl(fn, cl),
  Ft = dt("fx").getContext("2d"),
  ge,
  Ie,
  Ht,
  Je,
  ae = "ready",
  dn = 0,
  Hr = 0,
  Ts = 3,
  es = 0,
  Es = 1,
  Or = null,
  al = 0.4,
  jt = null,
  Ve = 0,
  Ne = 0,
  be = 0,
  yh = 1,
  xi = [],
  vi = [],
  yi = !1,
  on,
  Yn = null,
  Wr = document.querySelector("header"),
  He = dt("app"),
  is = { x: 0, width: 4.23 },
  Vr,
  Mh = new Ce(35, 1, 0.1, 60),
  Sh = [];
var girlYou = createGirl(girlTemplate, girlMotions), // girl
  girlCpu = null;
fn.add(girlYou.root);
function tg(i) {
  Yc(is, ee, i);
  let t = Wr.offsetHeight + 5;
  ((Ht = Math.min(ge / is.width, (Ie - t) / 2.98)),
    (Je = t + (Ie - t + 2.44 * Ht) / 2),
    Wc(Mh, is.x, ge, Ie, Ht, Je));
}
function bh(i) {
  i.cancelable && i.preventDefault();
}
for (let i of [dt("keys"), dt("pad")])
  for (let t of ["touchstart", "touchend", "dblclick"]) i.addEventListener(t, bh, { passive: !1 });
for (let i of ["touchmove", "gesturestart", "gesturechange"])
  document.addEventListener(i, bh, { passive: !1 });
function eg() {
  let i = dt("viewport"),
    t = getComputedStyle(i),
    e = window.visualViewport,
    n = parseFloat(t.paddingLeft),
    s = parseFloat(t.paddingTop),
    r = Math.min(i.clientWidth, e?.width || innerWidth) - n - parseFloat(t.paddingRight),
    a = Math.min(i.clientHeight, e?.height || innerHeight) - s - parseFloat(t.paddingBottom);
  if (r <= 0 || a <= 0) return 0;
  let o = Math.min(r / He.offsetWidth, a / He.offsetHeight),
    l = (e?.offsetLeft || 0) + n + (r - He.offsetWidth * o) / 2,
    c = (e?.offsetTop || 0) + s + (a - He.offsetHeight * o) / 2;
  return (
    (He.style.transform = "translate(" + l + "px," + c + "px) scale(" + o + ")"),
    (He.style.visibility = "visible"),
    o
  );
}
window.addEventListener("pageshow", ss);
function wh() {
  let i = He.clientHeight,
    t = eg(),
    e = dt("arena");
  if (!t) return;
  (He.classList.toggle("compact", i < 750), (ge = e.clientWidth), (Ie = e.clientHeight));
  let n = Wr.offsetHeight + 4;
  dt("banner").style.top = n + "px";
  let s = n + dt("banner").offsetHeight + 5,
    r = Ie - (dt("menu").offsetHeight + Math.max(9, Ie * 0.03) + 8);
  ((Ht = Math.max(1, Math.min(ge / 4.42, (r - s) / 2.66))),
    (Je = s + 2.53 * Ht + Math.max(0, r - s - 2.66 * Ht) * 0.58),
    de && ((Ht = Math.min(ge / 3.94, (Ie - n - 12) / 2.96)), (Je = n + (Ie - n + 2.44 * Ht) / 2)));
  let a = Math.min(devicePixelRatio, 2) * t;
  ((ws.getPixelRatio() !== a ||
    ws.domElement.width !== Math.floor(ge * a) ||
    ws.domElement.height !== Math.floor(Ie * a)) &&
    ws.setDrawingBufferSize(ge, Ie, a),
    Object.assign(Br, { left: -ge / 2 / Ht, right: ge / 2 / Ht, top: Je / Ht, bottom: (Je - Ie) / Ht }),
    Br.updateProjectionMatrix());
  for (let o of [dt("fx"), dt("bg")])
    ((o.width = ge * a), (o.height = Ie * a), o.getContext("2d").scale(a, a));
  (ee || dh(dt("bg").getContext("2d"), ge, Ie, Ht, Je, !de),
    innerWidth > innerHeight && ae === "play" && ul());
}
var ol = !1;
function ss() {
  ol = !0;
}
window.addEventListener("resize", ss);
window.visualViewport?.addEventListener("resize", ss);
window.visualViewport?.addEventListener("scroll", ss);
if (window.ResizeObserver) {
  let i = new ResizeObserver(ss);
  i.observe(dt("viewport"));
  for (let t of [He, Wr, dt("arena"), dt("menu")]) i.observe(t, { box: "border-box" });
}
wh();
function Is() {
  (!window.AudioContext && !window.webkitAudioContext) ||
    ((on ??= new (window.AudioContext || window.webkitAudioContext)()), on.resume());
}
function $n(i, t, e, n) {
  if (!on || yi) return;
  let s = on.createOscillator(),
    r = on.createGain(),
    a = on.currentTime;
  ((s.type = "triangle"),
    s.frequency.setValueAtTime(i, a),
    s.frequency.exponentialRampToValueAtTime(t, a + e),
    r.gain.setValueAtTime(n, a),
    r.gain.exponentialRampToValueAtTime(0.001, a + e),
    s.connect(r).connect(on.destination),
    s.start(),
    s.stop(a + e));
}
var ng = [
  "M27 19L19 30L31 43M19 30L5 12M27 19L12 24M26 20L40 26",
  "M27 18L26 31L16 43M26 31L39 43M26 19H4M26 19L38 27L42 18",
  "M29 17L22 29L34 43M22 29L4 38M28 19L15 22L12 16M28 19L42 29",
];
for (let i = 0; i < 3; i++)
  for (let t of [-1, 1]) {
    let e = document.createElement("button");
    ((e.className = "key"),
      (e.style = "--base:" + ph[i] + ";--tone:" + ns[i] + ";--edge:" + ph[i] + "88"),
      (e.innerHTML =
        '<svg viewBox="0 0 48 48"><circle fill="white" stroke="none" cx="29" cy="8" r="6"/><path d="' +
        ng[i] +
        '"/></svg><span><small>' +
        ["\u4E0A\u6BB5", "\u4E2D\u6BB5", "\u4E0B\u6BB5"][i] +
        "</small>" +
        ["\u56DE\u3057\u8E74\u308A", "\u6B63\u62F3\u9006\u7A81\u304D", "\u56DE\u3057\u8E74\u308A"][i] +
        "</span>"),
      (e.ariaLabel = (t < 0 ? "\u5DE6" : "\u53F3") + e.textContent),
      (e.onpointerdown = (n) => {
        if ((n.preventDefault(), Is(), ae === "ready" && Cs(), ae !== "play" || (de && t < 0))) return;
        if ((e.classList.add("active"), setTimeout(() => e.classList.remove("active"), 105), ee)) {
          Ne <= 0 && ee.input(i);
          return;
        }
        let s = { side: t, row: i, age: 0 };
        Ve > 0.14 || (jt && jt.age < 0.125) ? (Yn = s) : hl(s);
      }),
      dt("keys").appendChild(e));
  }
function hl(i) {
  ((jt = i), (Yn = null), de && (ll++, Rs()), $n(270, 65, 0.095, 0.12));
}
function Rs() {
  if (de) {
    ((dt("score").textContent = ll), (dt("life").textContent = zr));
    return;
  }
  ((dt("score").textContent = String(Hr).padStart(5, "0")),
    (dt("life").textContent = "\u2665".repeat(Ts) + "\u2661".repeat(3 - Ts)),
    (dt("level").textContent = String(Es).padStart(2, "0")));
}
function ig(i) {
  ((de = !!i),
    (ee = i === "vs" ? qc() : null),
    He.classList.toggle("duel", !!ee),
    He.classList.remove("finished"),
    ee &&
      ((is.x = 0),
      (is.width = 4.23),
      un ||
        ((un = new Pe()),
        (un.rotation.y = Math.PI),
        (vh = sl(un, Sh)),
        (girlCpu = createGirl(girlTemplate, girlMotions, { giColor: 13777737 })), // girl: CPUは元と同じ赤い道着
        un.add(girlCpu.root),
        (Vr = Gc(Ke)),
        Ke.add(un)),
      Eh()),
    un && (un.visible = Vr.root.visible = !!ee),
    (dt("bg").hidden = !!ee),
    (Ps.visible = !ee), // girl
    As.stop(),
    Gr(0, 0),
    (fn.rotation.y = 0),
    (fn.position.x = de ? -0.54 : 0),
    (qn.stride = qn.lift = 0),
    de && !ee && (Xn ??= Qc(Ke)),
    Xn && ((Xn.pivot.visible = de && !ee), Xn.reset()),
    (ll = zr = 0),
    He.classList.toggle("training", de));
  let t = Wr.querySelectorAll("small");
  ((t[0].textContent = de ? "\u653B\u6483\u56DE\u6570" : "SCORE"),
    (t[1].textContent = de ? "\u547D\u4E2D" : "LIFE"),
    (dt("reset").hidden = !de),
    dt("menu").classList.remove("select"),
    (dt("other").textContent = "\u30BF\u30A4\u30C8\u30EB\u3078"),
    ss());
}
function Cs(i = !1) {
  (ig(i),
    vi.forEach((t) => Ke.remove(t.mesh)),
    (vi = []),
    (xi = []),
    (dn = Hr = be = Ne = Ve = es = 0),
    (jt = Yn = null),
    (Ts = 3),
    (Es = 1),
    (Or = null),
    (al = 0.26),
    Rs(),
    (ae = "play"),
    (dt("menu").hidden = !0),
    (dt("banner").textContent = ""),
    (dt("pause").textContent = "\u2161"),
    (dt("message").textContent = de
      ? ""
      : "\u30AC\u30E9\u30B9\u7389\u304C\u8F2A\u306B\u5165\u308B\u77AC\u9593\u306B\u540C\u3058\u5074\u30FB\u9AD8\u3055\u3092\u30BF\u30C3\u30D7"));
}
dt("versus").onclick = () => {
  (Is(), Cs("vs"));
};
dt("other").onclick = () => {
  if ((Is(), ae === "ready")) {
    Cs(!0);
    return;
  }
  (Cs(),
    (ae = "ready"),
    (dt("menu").hidden = !1),
    dt("menu").classList.add("select"),
    (dt("banner").textContent = "DOJO BREAK"),
    (dt("go").textContent = "\u25B6 \u901A\u5E38\u30E2\u30FC\u30C9"),
    (dt("other").textContent = "\u30B5\u30F3\u30C9\u30D0\u30C3\u30B0"));
};
dt("reset").onclick = () => {
  de && (Xn.reset(), (jt = Yn = null), (Ne = be = 0), ae === "play" && (dt("banner").textContent = ""));
};
function ul() {
  ae === "play" &&
    (As.stop(),
    Gr(0, 0),
    document.hidden && (Ne = 0),
    (ae = "paused"),
    (dt("menu").hidden = !1),
    (dt("go").textContent = "\u25B6\u3000\u518D\u958B"),
    (dt("banner").textContent = "PAUSE"),
    (dt("pause").textContent = "\u25B6"));
}
dt("go").onclick = () => {
  (Is(),
    ae === "paused"
      ? ((ae = "play"),
        (dt("menu").hidden = !0),
        (dt("banner").textContent = ""),
        (dt("pause").textContent = "\u2161"))
      : Cs(ee ? "vs" : !1));
};
dt("pause").onclick = () => {
  ae === "paused" ? dt("go").click() : ul();
};
dt("audio").onclick = () => {
  (Is(), (yi = !yi), (dt("audio").textContent = yi ? "SOUND OFF" : "SOUND ON"), $n(550, 800, 0.1, 0.2));
};
document.onvisibilitychange = () => {
  document.hidden && ul();
};
function Eh() {
  for (let [i, t] of [
    ["p", ee.you],
    ["c", ee.cpu],
  ])
    ((dt(i + "hp").style.width = t.hp + "%"), (dt(i + "val").textContent = t.hp));
}
function sg(i) {
  ((dn += i), (be = Math.max(0, be - i)));
  let t = Math.max(1, Math.ceil(i * 120));
  for (let e = 0; e < t; e++) {
    let n = ee.step(i / t, As.axis);
    if (n) {
      (kr.set(n.x, n.y, 0),
        Eh(),
        (be = 0.29),
        (Ne = 0.046),
        $n(n.row === 1 ? 154 : 125, 42, 0.19, 0.52),
        $n(420, 68, 0.065, 0.24),
        yi || tl(on),
        (!ee.you.hp || !ee.cpu.hp) &&
          ((ae = "end"),
          As.stop(),
          Gr(0, 0),
          He.classList.add("finished"),
          (dt("banner").textContent = n.right ? "KO  \u2022  YOU WIN" : "KO  \u2022  CPU WINS"),
          (dt("menu").hidden = !1),
          (dt("go").textContent = "\u518D\u6226"),
          (dt("pause").textContent = "\u2161")));
      break;
    }
  }
}
function mh(i, t, e, n) {
  ((t.rotation.y = i.facing === 1 ? 0 : Math.PI), (t.position.x = i.x));
  let s = i.hp ? i.hurt / 0.235 : 1;
  e(dn, i.attack, s, ae === "play" && Ne <= 0 ? n : 0, i.guard);
}
function rg(i) {
  ((dn += i), Xn.step(i));
  let t = fn.position.x;
  fn.position.x = Zc(t, As.axis, i, Xn.pivot);
  let e = Math.abs(fn.position.x - t) > 1e-4,
    n = Math.min(1, i * 18);
  ((qn.stride += ((e ? Math.sin(13 * dn) : 0) - qn.stride) * n),
    (qn.lift += ((e ? Math.cos(13 * dn) : 0) - qn.lift) * n),
    (be = Math.max(0, be - i)),
    be || (dt("banner").textContent = ""),
    jt && (jt.age += i) > 0.35 && (jt = null),
    Yn && (!jt || jt.age >= 0.125) && hl(Yn));
}
function ag() {
  if (!jt || jt.hit || jt.age > 0.205) return;
  let { row: i } = jt,
    t = cl[0];
  Xn.contact(i === 1 ? t.hand : t.foot, i, kr) &&
    ((jt.hit = !0),
    zr++,
    Rs(),
    (Ne = 0.034),
    (be = 0.29),
    (dt("banner").textContent = "HIT \xD7 " + zr),
    $n(i === 1 ? 154 : 125, 42, 0.19, 0.52),
    $n(420, 68, 0.065, 0.24),
    yi || tl(on));
}
function og({ speed: i, side: t, row: e }) {
  let n = th(e);
  (Ke.add(n), vi.push({ side: t, row: e, x: ge / (2 * Ht) + 0.2, speed: i, mesh: n }));
}
function lg(i) {
  dn += i;
  let t = lh(dn);
  if ((Es !== t.level && ((Es = t.level), Rs()), (al -= i) <= 0)) {
    Or?.remaining || (Or = hh(t));
    let e = uh(Or);
    (og(e), (al = e.delay));
  }
  ((be = Math.max(0, be - i)),
    (Ve = Math.max(0, Ve - i)),
    jt && (jt.age += i) > 0.35 && (jt = null),
    Yn && Ve <= 0.14 && (!jt || jt.age >= 0.125) && hl(Yn));
  for (let e = vi.length - 1; e >= 0; e--) {
    let n = vi[e],
      s = ch(n, jt, i);
    ((n.mesh.rotation.z += i * 5 * n.side),
      (n.mesh.rotation.y += i * 4),
      n.mesh.position.set(n.side * n.x, _i[n.row], 0.38),
      s &&
        (Ke.remove(n.mesh),
        vi.splice(e, 1),
        s === "hit"
          ? (es++,
            (Hr += 100 + 10 * Math.min(10, es - 1)),
            (Ne = 0.057),
            (be = 0.68),
            // girl: 球を割った音は、サンドバッグを叩いた音と同じ(元はガラスの割れる音)
            $n(n.row === 1 ? 154 : 125, 42, 0.19, 0.52),
            $n(420, 68, 0.065, 0.24),
            yi || tl(on),
            ih(xi, n, ns))
          : (Ts--,
            (es = 0),
            (jt = null),
            (Ve = 0.31),
            (yh = n.side),
            $n(135, 30, 0.36, 0.53),
            Ts ||
              ((ae = "end"),
              (dt("menu").hidden = !1),
              (dt("go").textContent = "\u3082\u3046\u4E00\u5EA6"),
              (dt("banner").textContent = "GAME OVER"),
              (dt("message").textContent = "SCORE\u3000" + Hr + "\u3000 /\u3000 LEVEL " + Es))),
        Rs()));
  }
  ae === "play" && (dt("banner").textContent = be && es ? es + " COMBO" : "");
}
function cg() {
  if ((Ft.clearRect(0, 0, ge, Ie), de)) {
    be && jc(Ft, ge / 2 + (kr.x - (ee ? is.x : 0)) * Ht, Je - kr.y * Ht, Ht, 0.29 - be);
    return;
  }
  for (let i of [-1, 1])
    _i.forEach((t, e) => {
      let n = ge / 2 + Wn * Ht * i,
        s = Je - t * Ht;
      (Ft.beginPath(),
        Ft.arc(n, s, 0.245 * Ht, 0, 7),
        (Ft.strokeStyle = "#14203399"),
        (Ft.lineWidth = 5),
        Ft.stroke(),
        (Ft.lineWidth = 2.6),
        (Ft.strokeStyle = ns[e]),
        Ft.stroke());
    });
  for (let i of vi) {
    let t = ge / 2 + i.x * i.side * Ht,
      e = Je - _i[i.row] * Ht;
    Ft.save();
    let n = Ft.createLinearGradient(t, e, t + i.side * Ht * 0.77, e);
    (n.addColorStop(0, ns[i.row]), n.addColorStop(1, ns[i.row] + "00"), (Ft.fillStyle = n));
    for (let s = -1; s <= 1; s++)
      Ft.fillRect(
        t + i.side * Ht * 0.18,
        e + s * 0.086 * Ht - 0.016 * Ht,
        i.side * Ht * (0.61 - 0.14 * Math.abs(s)),
        0.036 * Ht,
      );
    (Math.abs(i.x - Wn) < 0.32 &&
      ((Ft.shadowColor = "#fff"),
      (Ft.shadowBlur = 12),
      Ft.beginPath(),
      Ft.arc(ge / 2 + Wn * i.side * Ht, e, 0.26 * Ht, 0, 7),
      (Ft.lineWidth = 3),
      (Ft.strokeStyle = "white"),
      Ft.stroke()),
      Ft.restore(),
      Ft.beginPath(),
      Ft.arc(t, e, 0.195 * Ht, 0, 7),
      (Ft.strokeStyle = ns[i.row]),
      (Ft.lineWidth = 1.6),
      Ft.stroke());
  }
  if (Ne > 0 && xi.length) {
    let i = xi.at(-1);
    (Ft.save(),
      Ft.translate(ge / 2 + Ht * i.cx, Je - Ht * i.cy),
      (Ft.fillStyle = "#ffffff"),
      (Ft.shadowColor = "#b8eeff"),
      (Ft.shadowBlur = 11),
      Ft.beginPath());
    for (let t = 0; t < 20; t++) {
      let e = (t * Math.PI) / 10,
        n = Ht * (t % 2 ? 0.065 : 0.385);
      Ft.lineTo(n * Math.cos(e), n * Math.sin(e));
    }
    (Ft.fill(), Ft.restore());
  }
  (sh(Ft, xi, ge, Ht, Je),
    Ve && ((Ft.fillStyle = "rgba(255,33,22," + Ve * 0.78 + ")"), Ft.fillRect(0, 0, ge, Ie)));
}
var gh = performance.now();
function Ah(i) {
  (requestAnimationFrame(Ah), ol && ((ol = !1), wh()));
  let t = Math.min(0.05, (i - gh) / 1e3);
  if (((gh = i), ae === "play"))
    if (Ne > 0) Ne -= t;
    else {
      if (ee) sg(t);
      else if (de) {
        let e = jt ? Math.max(1, Math.ceil(t * 120)) : 1;
        for (
          let n = 0;
          n < e && (rg(t / e), !(jt && !jt.hit && jt.age <= 0.205 && (rl(dn, jt, 0, 0, qn), ag(), jt.hit)));
          n++
        );
      } else lg(t);
      xi = xi.filter((e) => ((e.x += e.vx * t), (e.y += e.vy * t), (e.vy -= 10 * t), (e.t -= t) > 0));
    }
  (ae === "end" && (Ve = Math.max(0, Ve - t)),
    ee
      ? (ae === "end" && (be = Math.max(0, be - t)),
        tg(ae === "play" && Ne <= 0 ? t : 0),
        mh(ee.you, fn, rl, t),
        mh(ee.cpu, un, vh, t),
        girlStance(rl, ee.you.attack, dn, ee.you.guard),
        girlStance(vh, ee.cpu.attack, dn, ee.cpu.guard),
        girlYou.update(rl.rig, ee.you.attack, ae === "paused" || (ae === "play" && Ne > 0) ? 0 : t, {
          hurt: ee.you.hurt > 0 || !ee.you.hp,
        }),
        girlCpu.update(vh.rig, ee.cpu.attack, ae === "paused" || (ae === "play" && Ne > 0) ? 0 : t, {
          hurt: ee.cpu.hurt > 0 || !ee.cpu.hp,
        }),
        Vr.ground(0, fn, girlYou.shadowFeet),
        Vr.ground(1, un, girlCpu.shadowFeet))
      : (rl(
          ae === "ready" ? i / 1e3 : dn,
          jt,
          yh * Math.sin(Ve * 7) * Ve * 3.6,
          ae === "paused" ? 0 : Ve || ae === "end" ? -1 : Ne > 0 ? 0 : t,
          de ? qn : null,
        ),
        girlStance(rl, jt, dn, de ? qn : null),
        girlYou.update(rl.rig, jt, ae === "paused" || (ae === "play" && Ne > 0) ? 0 : t, {
          hurt: Ve > 0 || (ae === "end" && !ee),
        })),
    ee || Ps.position.set((de ? fn.position.x : 0) + girlYou.slide, 0, -1), // girl
    ws.render(Ke, ee ? Mh : Br),
    cg());
}
girlLoading.remove();
requestAnimationFrame(Ah);
