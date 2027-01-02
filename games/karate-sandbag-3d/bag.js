// サンドバッグの見た目: 質感(5種類)・大きさ・重さに合わせて作り直す
import * as THREE from 'three';

const DETAIL = 512; // 表面の凹凸(継ぎ目なく並ぶタイル)の解像度
/**
 * 質感。tile: 凹凸タイル1枚の実寸 [m]、bump: 凹凸の強さ、rough: 粗さ(小さいほど光る)、coat: 表面のつや
 * sound: 当たったときの表面の音(crack = 大きさ、pitch = 高さ)
 */
export const MATERIALS = {
  leather: { label: '本革', base: '#1b1816', ink: '#d8b36a', band: '#0f0d0c', thread: '#b98b45', tile: 0.11, bump: 0.9, rough: 0.46, env: 0.9, coat: 0.12, sound: { crack: 1, pitch: 1 } },
  vintage: { label: '古い革', base: '#6b3c20', ink: '#2a140a', band: '#4a2814', thread: '#d9b98a', tile: 0.15, bump: 1.0, rough: 0.68, env: 0.55, coat: 0, sound: { crack: 0.85, pitch: 0.85 } },
  canvas: { label: '帆布', base: '#cfc3a4', ink: '#23211d', band: '#4a4a3c', thread: '#6d654e', tile: 0.07, bump: 1.1, rough: 0.97, env: 0.25, coat: 0, sound: { crack: 0.55, pitch: 0.62 } },
  vinyl: { label: '合皮', base: '#a3161a', ink: '#ffffff', band: '#141416', thread: '#f3e6e0', tile: 0.34, bump: 0.55, rough: 0.24, env: 1.15, coat: 0.7, sound: { crack: 1.35, pitch: 1.3 } },
  tape: { label: 'テープ巻き', base: '#8e9294', ink: '#1c1c1c', band: '#2a2b2d', thread: '#5c5f61', tile: 0.06, bump: 1.0, rough: 0.5, env: 0.7, coat: 0, sound: { crack: 0.95, pitch: 1.12 } },
};

const rand = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

/** 端がつながる滑らかな雑音(格子 n×n) */
function noise(n, rnd) {
  const g = Float32Array.from({ length: n * n }, rnd), s = (t) => t * t * (3 - 2 * t);
  return (u, v) => {
    const x = u * n, y = v * n, x0 = Math.floor(x), y0 = Math.floor(y), fx = s(x - x0), fy = s(y - y0);
    const at = (i, j) => g[(((j % n) + n) % n) * n + (((i % n) + n) % n)];
    return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
  };
}
/** 革のシボ(石垣のような粒): いちばん近い点と2番目に近い点の距離の差 */
function pebble(n, rnd) {
  const px = Float32Array.from({ length: n * n }, rnd), py = Float32Array.from({ length: n * n }, rnd);
  return (u, v) => {
    const x = u * n, y = v * n, i0 = Math.floor(x), j0 = Math.floor(y); let a = 9, b = 9;
    for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) {
      const k = ((j + n) % n) * n + ((i + n) % n), dx = i + px[k] - x, dy = j + py[k] - y, d = dx * dx + dy * dy;
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    return Math.min(1, (Math.sqrt(b) - Math.sqrt(a)) * 2.6);
  };
}
/** 凹凸の高さ 0..1 を返す関数(u, v は 0..1 で繰り返す) */
function heightOf(kind) {
  const r = rand(kind.length * 7919 + 11), T = Math.PI * 2;
  if (kind === 'leather') { const p = pebble(26, r), n = noise(8, r); return (u, v) => p(u, v) * 0.8 + n(u, v) * 0.35; }
  if (kind === 'vintage') { // 粒がつぶれて、しわが入った革
    const p = pebble(24, r), n = noise(5, r), c = pebble(7, r), wx = noise(9, r), wy = noise(9, r);
    return (u, v) => p(u, v) * 0.35 * n(u, v) + Math.min(1, c(u + (wx(u, v) - 0.5) * 0.11, v + (wy(u, v) - 0.5) * 0.11) * 2.2 + 0.45) * 0.42 + n(u, v) * 0.25;
  }
  if (kind === 'canvas') { // 平織り: 縦糸と横糸が1目ごとに上下する
    const N = 22, n = noise(32, r);
    return (u, v) => { const x = u * N, y = v * N, over = (Math.floor(x) + Math.floor(y)) % 2 === 0; const w = Math.sin((x % 1) * Math.PI), h = Math.sin((y % 1) * Math.PI); return (over ? w * (0.55 + 0.45 * h) : h * (0.35 + 0.45 * w)) * 0.85 + n(u, v) * 0.18; };
  }
  if (kind === 'vinyl') { // 細かいシボと、張りのあるゆるいうねり
    const n = noise(4, r), f = noise(90, r);
    return (u, v) => n(u, v) * 0.9 + f(u, v) * 0.035;
  }
  const n = noise(40, r); // テープ: 1段ごとの重なりの段差と、布目
  return (u, v) => (v < 0.06 ? v / 0.06 : 1 - v * 0.25) * 0.7 + (Math.sin(u * T * 46) * Math.sin(v * T * 46) * 0.5 + 0.5) * 0.06 + n(u, v) * 0.08;
}
const normalCache = {};
function normalMap(kind) {
  if (normalCache[kind]) return normalCache[kind];
  const N = DETAIL, f = heightOf(kind), h = new Float32Array(N * N), c = makeCanvas(N, N), g = c.getContext('2d'), im = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = f(x / N, y / N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N]) * 5, dy = (h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x]) * 5;
    const l = Math.hypot(dx, dy, 1), i = (y * N + x) * 4;
    im.data[i] = (-dx / l * 0.5 + 0.5) * 255; im.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; im.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return (normalCache[kind] = t);
}

/** 表面の色・縫い目・帯・文字を描く(1周 × 高さ) */
function paint(c, kind, spec) {
  const M = MATERIALS[kind], g = c.getContext('2d'), W = c.width, H = c.height, k = W / (Math.PI * spec.diameter); // k: 1mあたりの画素
  const r = rand(97 + kind.length);
  g.globalAlpha = 1; g.fillStyle = M.base; g.fillRect(0, 0, W, H);
  // 色むら(左右の端がつながるように、はみ出した分は反対側にも描く)
  const blot = (x, y, rad, col) => { for (const ox of [-W, 0, W]) { if (x + ox + rad < 0 || x + ox - rad > W) continue; const q = g.createRadialGradient(x + ox, y, 0, x + ox, y, rad); q.addColorStop(0, col); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x + ox - rad, y - rad, rad * 2, rad * 2); } };
  const tone = kind === 'vintage' ? [70, 0.2] : kind === 'canvas' ? [46, 0.09] : kind === 'tape' ? [26, 0.08] : [26, 0.1];
  for (let i = 0; i < tone[0]; i++) blot(r() * W, r() * H, (0.05 + r() * 0.16) * k, i % 2 ? `rgba(0,0,0,${tone[1]})` : `rgba(255,${kind === 'vintage' ? '205,150' : '240,215'},${tone[1] * 0.6})`);
  if (kind === 'canvas') { // 糸の太さのむら
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${i % 2 ? '70,60,35' : '255,250,230'},${0.05 + r() * 0.07})`; if (i % 4 < 2) g.fillRect(r() * W, r() * H, (0.05 + r() * 0.2) * k, 1.5); else g.fillRect(r() * W, r() * H, 1.5, (0.05 + r() * 0.2) * k); }
  }
  if (kind === 'tape') { // 巻いたテープの段(凹凸タイル1枚 = 1段)と、上から重ねた黒いテープ
    const n = Math.max(1, Math.round(spec.length / M.tile)), s = H / n;
    for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${i % 3 ? '255,255,255' : '20,24,28'},${0.03 + r() * 0.08})`; g.fillRect(0, i * s, W, s); g.fillStyle = 'rgba(20,20,22,0.4)'; g.fillRect(0, (i + 1) * s - 2, W, 2); }
    const m = Math.max(2, Math.round(n * 0.22)), y0 = Math.round(n * 0.5 - m / 2); g.fillStyle = 'rgba(24,25,28,0.86)'; g.fillRect(0, y0 * s, W, m * s);
    for (let i = 0; i <= m; i++) { g.fillStyle = 'rgba(200,205,210,0.18)'; g.fillRect(0, (y0 + i) * s, W, 2); }
  }
  if (kind === 'vintage' || kind === 'leather') { // 打たれてすれた跡
    const n = kind === 'vintage' ? 220 : 40;
    for (let i = 0; i < n; i++) {
      const x = r() * W, y = H * (0.5 + (r() + r() - 1) * 0.42), a = (r() - 0.5) * 1.2, l = (0.01 + r() * 0.05) * k;
      g.strokeStyle = kind === 'vintage' ? `rgba(${r() < 0.6 ? '226,176,120' : '35,16,6'},${0.08 + r() * 0.2})` : `rgba(150,130,110,${0.04 + r() * 0.08})`; g.lineWidth = 1 + r() * 2;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    if (kind === 'vintage') for (let i = 0; i < 9; i++) blot(r() * W, H * (0.36 + r() * 0.28), (0.07 + r() * 0.08) * k, 'rgba(222,168,112,0.28)');
  }
  // 上下の補強の帯と縫い目
  const bh = 0.055 * k, stitch = (x0, y0, x1, y1) => { g.setLineDash([0.009 * k, 0.005 * k]); g.lineWidth = Math.max(1.5, 0.0028 * k); g.strokeStyle = M.thread; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.setLineDash([]); };
  if (kind !== 'tape') {
    for (const y of [0.012 * k, H - bh - 0.012 * k]) {
      g.fillStyle = M.band; g.globalAlpha = 0.92; g.fillRect(0, y, W, bh); g.globalAlpha = 1;
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, y + bh, W, 3); g.fillRect(0, y - 3, W, 3);
      stitch(0, y + 0.008 * k, W, y + 0.008 * k); stitch(0, y + bh - 0.008 * k, W, y + bh - 0.008 * k);
    }
    // 縦の合わせ目
    for (const x of [W * 0.02, W * 0.52]) { g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(x - 1.5, 0, 3, H); stitch(x - 0.009 * k, 0, x - 0.009 * k, H); stitch(x + 0.009 * k, 0, x + 0.009 * k, H); }
  }
  // 文字(前後2か所): 鍛錬 + 重さと大きさ
  const fs = Math.min(0.17, spec.length * 0.17, spec.diameter * 0.42) * k;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = kind === 'tape' ? '#e9e6dc' : M.ink;
  for (const x of [W * 0.27, W * 0.77]) {
    g.globalAlpha = kind === 'vintage' ? 0.72 : 0.94;
    g.font = `900 ${fs}px "Hiragino Mincho ProN","Yu Mincho","Noto Serif CJK JP","Noto Serif JP",serif`;
    g.fillText('鍛', x, H / 2 - fs * 0.72); g.fillText('錬', x, H / 2 + fs * 0.34);
    g.font = `700 ${fs * 0.26}px system-ui, sans-serif`;
    g.fillText(`${spec.mass}kg`, x, H / 2 + fs * 1.12);
  }
  g.globalAlpha = 1;
  if (kind === 'vintage') for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(107,60,32,${0.3 + r() * 0.4})`; g.fillRect(r() * W, H / 2 + (r() - 0.5) * fs * 2.6, 2 + r() * 14, 1 + r() * 3); } // 文字のかすれ
}

// ---- 打たれたときの変形 ----
const DENT_MAX = 0.1;                        // へこみの上限 [m]
export const RISE = 0.02;                     // いちばん深くなるまでの時間 [s]
/** へこみの時間変化: すぐへこみ、少し遅れて戻る */
const dentEnv = (t) => (t < RISE ? t / RISE : Math.exp(-(t - RISE) / 0.18));
/** 曲がりの時間変化: くの字に折れて、少し行き過ぎてから真っすぐに戻る */
const bendEnv = (t) => (t < RISE ? t / RISE : Math.exp(-(t - RISE) / 0.14) * Math.cos((t - RISE) * 10));
const HIT_LIFE = 0.8;

export class BagView {
  constructor(scene, envMap) {
    this.envMap = envMap;
    this.bag = new THREE.Group(); this.chain = new THREE.Group();
    scene.add(this.bag, this.chain);
    this.metal = new THREE.MeshStandardMaterial({ color: 0xc3c8ce, metalness: 0.95, roughness: 0.28, envMap });
    this.strapMat = new THREE.MeshStandardMaterial({ color: 0x1c1b1a, roughness: 0.85 });
    this.canvas = makeCanvas(1024, 1024);
    this.mat = new THREE.MeshPhysicalMaterial({ envMap, clearcoatRoughness: 0.25, vertexColors: true });
    this.mesh = null;
    this.hits = [];
  }

  /**
   * 打たれた所を変形させる。point / dir: バッグの座標での、当たった点と力の向き。impulse [N·s]
   * slope: へこみの傾き(すねの向き)。leg: 蹴り足の [ひざ, 足首, つま先]。kick: 'high' / 'mid' / 'low' / 'spin' / 'jump'(蹴り)。蹴りは横に長くへこみ、バッグ全体がくの字に曲がる
   */
  dent(point, dir, impulse, kick, slope = 0, leg = null) {
    const L = this.spec.length;
    const a = Math.atan2(point.x, point.z), n = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), d = dir.clone().setY(0).normalize();
    this.hits.push({
      t: 0, leg, carve: null, a, y: point.y, n, d, c: Math.cos(slope), s: Math.sin(slope), ...this._size(impulse, kick),
      w: kick === 'jump' ? 0.125 : kick ? 0.18 : 0.095, h: kick ? 0.085 : 0.09,          // へこみの広がり(横・縦) [m]
      y0: THREE.MathUtils.clamp(point.y, -L * 0.28, L * 0.28),  // くの字の折れ目の高さ
    });
    if (this.hits.length > 6) this.hits.shift();
  }

  /** へこみの深さと曲がりの大きさ [m]。重いバッグほど小さい */
  _size(impulse, kick) {
    const { mass, length: L, diameter } = this.spec, soft = THREE.MathUtils.clamp(Math.pow(30 / mass, 0.25), 0.72, 1.15);
    return {
      depth: Math.min(DENT_MAX, (0.05 + impulse * 0.0016) * Math.sqrt(soft), diameter * 0.26) * (kick ? 0.68 : 1),
      bend: kick ? { high: 0.085, mid: 0.125, low: 0.095, spin: 0.1, jump: 0.135 }[kick] * soft * Math.min(1.25, Math.max(0.6, L)) : 0,
    };
  }
  /** 蹴りが高さ y(バッグの座標)に当たったとき、いちばん深くなった所の深さ [m] */
  peak(kick, impulse, y) {
    const L = this.spec.length, z = this._size(impulse, kick);
    return z.depth + z.bend * 0.95 * this._bendAt({ y0: THREE.MathUtils.clamp(y, -L * 0.28, L * 0.28) }, THREE.MathUtils.clamp(y, -L / 2, L / 2));
  }

  /** 曲がり: 上端と下端を残して、折れ目の高さがいちばん押される(折れ目は少し丸い)。0〜1 */
  _bendAt(h, y) {
    const L = this.spec.length, x = y > h.y0 ? (y - h.y0) / (L / 2 - h.y0) : (h.y0 - y) / (h.y0 + L / 2), c = 0.16;
    return 1 - (Math.sqrt(x * x + c * c) - c) / (Math.sqrt(1 + c * c) - c);
  }

  /** いちばん新しい打撃の所が、今どれだけ内側へ下がっているか [m] */
  get sink() {
    const h = this.hits[this.hits.length - 1]; if (!h) return 0;
    return Math.max(0, h.depth * dentEnv(h.t) + h.bend * bendEnv(h.t) * this._bendAt(h, h.y) * -h.d.dot(h.n));
  }

  /** 変形を進めて、面の形に反映する */
  update(dt) {
    if (!this.hits.length) return;
    for (const h of this.hits) h.t += dt;
    this.hits = this.hits.filter((h) => h.t < HIT_LIFE);
    const pos = this.mesh.geometry.attributes.position, P = pos.array, B = this.rest, L = this.spec.length, R = this.spec.diameter / 2;
    const col = this.mesh.geometry.attributes.color, C = col.array;
    P.set(B); C.fill(1);
    for (const h of this.hits) {
      const dent = h.depth * dentEnv(h.t), bend = h.bend * bendEnv(h.t);
      for (let i = 0; i < P.length; i += 3) {
        const x = B[i], y = B[i + 1], z = B[i + 2], r = Math.hypot(x, z);
        if (bend) { const k = bend * this._bendAt(h, y); P[i] += h.d.x * k; P[i + 2] += h.d.z * k; }
        if (r < 1e-4) continue;
        let da = Math.atan2(x, z) - h.a; da -= Math.round(da / (Math.PI * 2)) * Math.PI * 2;
        const e = da * R, f = y - h.y, u = (e * h.c + f * h.s) / h.w, v = (f * h.c - e * h.s) / h.h, q = u * u + v * v;
        if (q > 9) continue;
        const k = -dent * (1 - 0.3 * q) * Math.exp(-q * 0.8) * (r / R) * Math.min(1, (L / 2 - Math.abs(y)) / 0.05 + 0.2); // まわりは少しふくらむ
        const s = 1 - 0.5 * Math.min(1, dent / 0.05) * Math.exp(-q * 1.3); C[i] *= s; C[i + 1] *= s; C[i + 2] *= s; // へこみの奥は暗い
        P[i] += h.n.x * k; P[i + 2] += h.n.z * k;
      }
    }
    for (const h of this.hits) if (h.leg) {
      h.carve ||= this._carve(P, h);
      const k = dentEnv(h.t);
      for (let i = 0; i < h.carve.length; i++) if (h.carve[i]) { P[i * 3] += h.d.x * h.carve[i] * k; P[i * 3 + 2] += h.d.z * h.carve[i] * k; }
    }
    pos.needsUpdate = col.needsUpdate = true;
    this._normals();
  }

  /** 蹴り足の形に沿って、面を力の向きへ押しのける量 [m](当たった瞬間に1度だけ計算する)。足がバッグに埋まって見えないようにする */
  _carve(P, h) {
    const out = new Float32Array(P.length / 3), d = h.d, flat = (v) => v.clone().addScaledVector(d, -v.dot(d)), p = new THREE.Vector3();
    for (const [A, B, rA, rB] of [[h.leg[0], h.leg[1], 0.075, 0.066], [h.leg[1], h.leg[2], 0.06, 0.045]]) {
      const a = flat(A), ab = flat(B).sub(a), len2 = ab.lengthSq(), da = A.dot(d), db = B.dot(d);
      for (let i = 0; i < out.length; i++) {
        p.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); const depth = p.dot(d); p.addScaledVector(d, -depth);
        const s = THREE.MathUtils.clamp(p.clone().sub(a).dot(ab) / len2, 0, 1), e = p.distanceTo(ab.clone().multiplyScalar(s).add(a)), r = rA + (rB - rA) * s;
        if (e > r * 1.15) continue;
        out[i] = Math.max(out[i], da + (db - da) * s + r - e * e / (2 * r) - depth);
      }
    }
    // まわりへなだらかに広げて、折り目やしわが出ないようにする(縦 m 点 × 1周 n 列。両端の列は同じ場所)
    const m = this.rows, n = out.length / m - 1, base = out.slice(), next = new Float32Array(out.length);
    for (let pass = 0; pass < 36; pass++) {
      for (let c = 0; c < n; c++) for (let j = 0; j < m; j++) {
        const i = c * m + j, up = c * m + Math.min(m - 1, j + 1), down = c * m + Math.max(0, j - 1), l = ((c + n - 1) % n) * m + j, q = ((c + 1) % n) * m + j;
        next[i] = Math.max(base[i], (out[up] + out[down] + out[l] + out[q]) * 0.245);
      }
      for (let j = 0; j < m; j++) next[n * m + j] = next[j];
      out.set(next);
    }
    return out;
  }

  /** 面の向きを計算し直す(1周のつなぎ目は、両端をそろえる) */
  _normals() {
    const g = this.mesh.geometry, m = this.rows; g.computeVertexNormals();
    const N = g.attributes.normal, last = N.count - m;
    for (let j = 0; j < m; j++) {
      const x = N.getX(j) + N.getX(last + j), y = N.getY(j) + N.getY(last + j), z = N.getZ(j) + N.getZ(last + j), l = Math.hypot(x, y, z) || 1;
      N.setXYZ(j, x / l, y / l, z / l); N.setXYZ(last + j, x / l, y / l, z / l);
    }
  }

  /** spec: { material, mass [kg], length [m], diameter [m] }、cfg: 物理の設定(チェーンの長さなど) */
  build(spec, cfg) {
    for (const g of [this.bag, this.chain]) { g.traverse((o) => o.geometry?.dispose()); g.clear(); }
    this.spec = { ...spec }; this.hits = [];
    const M = MATERIALS[spec.material], R = cfg.bagRadius, L = cfg.bagHeight, round = Math.PI * spec.diameter;
    // ---- 表面 ----
    const h = Math.min(2048, Math.round(1024 * L / round));
    if (this.canvas.height !== h || !this.map) { // 大きさが変わったら、テクスチャも作り直す
      this.canvas.height = h; this.map?.dispose();
      this.map = new THREE.CanvasTexture(this.canvas); this.map.colorSpace = THREE.SRGBColorSpace; this.map.wrapS = THREE.RepeatWrapping; this.map.anisotropy = 8;
    }
    paint(this.canvas, spec.material, spec);
    this.map.needsUpdate = true;
    const n = normalMap(spec.material);
    n.repeat.set(Math.max(1, Math.round(round / M.tile)), Math.max(1, Math.round(L / M.tile)));
    Object.assign(this.mat, { map: this.map, normalMap: n, roughness: M.rough, metalness: 0, envMapIntensity: M.env, clearcoat: M.coat });
    this.mat.normalScale.set(M.bump, M.bump);
    this.mat.needsUpdate = true;
    // ---- 形: 上下の角を丸め、下は少しふくらむ円筒。縦の位置に合わせて模様を貼る ----
    const e = Math.min(0.035, R * 0.3), pts = [];
    const add = (r, y) => pts.push(new THREE.Vector2(r, y));
    add(0, -L / 2 - 0.012); add((R - e) * 0.6, -L / 2 - 0.008);
    for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI / 2; add(R - e + Math.sin(a) * e, -L / 2 + e - Math.cos(a) * e); }
    const rows = Math.max(16, Math.round(L / 0.03)); // へこみが滑らかに見える細かさ
    for (let i = 1; i < rows; i++) { const t = i / rows; add(R + Math.sin(t * Math.PI) * 0.004 * (1.4 - t), -L / 2 + e + (L - 2 * e) * t); }
    for (let i = 6; i >= 0; i--) { const a = i / 6 * Math.PI / 2; add(R - e + Math.sin(a) * e, L / 2 - e + Math.cos(a) * e); }
    add((R - e) * 0.6, L / 2 - 0.004); add(0, L / 2 - 0.008);
    const geo = new THREE.LatheGeometry(pts, 64), p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setY(i, THREE.MathUtils.clamp(p.getY(i) / L + 0.5, 0.001, 0.999));
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.rest = p.array.slice(); this.rows = pts.length; p.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage));
    geo.computeBoundingSphere(); geo.boundingSphere.radius += 0.2;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.bag.add(this.mesh);
    // ---- 吊りベルト4本と金具(剛体バッグの一部として動く) ----
    const top = L / 2, swivel = new THREE.Vector3(0, top + cfg.strapLength, 0), up = new THREE.Vector3(0, 1, 0);
    const put = (g, m, pos) => { const o = new THREE.Mesh(g, m); if (pos) o.position.copy(pos); o.castShadow = true; this.bag.add(o); return o; };
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2 + Math.PI / 4, dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const low = dir.clone().multiplyScalar(R + 0.004).setY(top - 0.09), edge = dir.clone().multiplyScalar(R - 0.004).setY(top + 0.012);
      const tab = put(new THREE.BoxGeometry(0.034, 0.105, 0.006), this.strapMat, low.clone().lerp(edge, 0.5)); tab.rotation.y = Math.PI / 2 - a;
      for (const y of [-0.022, 0.012]) { put(new THREE.SphereGeometry(0.006, 8, 6), this.metal, low.clone().setY(top - 0.05 + y).addScaledVector(dir, 0.004)); }
      const ring = put(new THREE.TorusGeometry(0.018, 0.0035, 8, 18), this.metal, edge.clone().setY(top + 0.022)); ring.rotation.y = Math.PI / 2 - a;
      const from = edge.clone().setY(top + 0.036), d = swivel.clone().sub(from), n2 = Math.max(3, Math.round(d.length() / 0.034)), link = new THREE.TorusGeometry(0.0135, 0.0032, 6, 12); link.scale(0.62, 1.35, 1);
      const q = new THREE.Quaternion().setFromUnitVectors(up, d.clone().normalize());
      for (let j = 0; j < n2; j++) { const o = put(link, this.metal, from.clone().addScaledVector(d, (j + 0.5) / n2)); o.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(up, j % 2 ? Math.PI / 2 : 0)); }
    }
    put(new THREE.SphereGeometry(0.02, 14, 10), this.metal, swivel);
    const eye = put(new THREE.TorusGeometry(0.02, 0.005, 8, 18), this.metal, swivel.clone().setY(swivel.y + 0.02)); eye.rotation.y = 0.4;
    // ---- チェーン(長さはバッグの長さで変わる) ----
    const C = cfg.chainLength, count = Math.max(3, Math.round(C / 0.05)), link = new THREE.TorusGeometry(C / count * 0.42, 0.0058, 8, 14); link.scale(0.62, 1.32, 1);
    for (let i = 0; i < count; i++) { const o = new THREE.Mesh(link, this.metal); o.position.y = C / 2 - C / count * (i + 0.5); o.rotation.y = i % 2 ? Math.PI / 2 : 0; o.castShadow = true; this.chain.add(o); }
  }
}
