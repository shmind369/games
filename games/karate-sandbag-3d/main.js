// 空手サンドバッグ 3D: 道場でサンドバッグだけを打つモード。
// 操作・動き・物理はサンドバッグ3D(../hanging-sandbag-3d/)と同じ。バッグの質感・重さ・大きさを変えられる
import * as THREE from 'three';
import RAPIER from '../hanging-sandbag-3d/vendor/rapier3d-compat.es.js';
import { bagConfig, createSim } from './physics.js';
import { BOXER, DODGES } from './boxer.js';
import { Karateka } from './karateka.js';
import { KICKS, HIT_STOP } from './kick.js';
import { StickModes } from './stickModes.js';
import { Sfx } from './sound.js';
import { buildDojo } from './dojo.js';
import { BagView, MATERIALS, RISE } from './bag.js';

const $ = (id) => document.getElementById(id);
const fail = (e) => { console.error(e); const l = $('loading'); if (l) l.textContent = '読み込みに失敗しました。電波の良い所でページを開き直してください。'; };
addEventListener('unhandledrejection', (e) => fail(e.reason));

// ============================================================
//  バッグの設定(質感・重さ・長さ・太さ)。端末に保存する
// ============================================================
const DEFAULT = { material: 'leather', mass: 30, len: 100, dia: 36 }; // kg / cm / cm
const SAVE_KEY = 'karateSandbag.bag';
const RANGE = { mass: [10, 100], len: [60, 180], dia: [24, 50] };
const setting = { ...DEFAULT };
try {
  const s = JSON.parse(localStorage.getItem(SAVE_KEY)) || {};
  if (Object.hasOwn(MATERIALS, s.material)) setting.material = s.material;
  for (const k in RANGE) if (Number.isFinite(s[k])) setting[k] = Math.min(RANGE[k][1], Math.max(RANGE[k][0], s[k]));
} catch { /* 保存できない設定のブラウザ */ }
const spec = () => ({ material: setting.material, mass: setting.mass, length: setting.len / 100, diameter: setting.dia / 100 });

await RAPIER.init();
let sim = createSim(RAPIER, bagConfig(spec()));
let cfg = sim.cfg;

// ============================================================
//  描画セットアップ
// ============================================================
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1d1610);
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 40);
const dojo = buildDojo(scene, cfg.ceilingY);
// 道場の景色をバッグと金具に映り込ませる
const pmrem = new THREE.PMREMGenerator(renderer);
const envMap = pmrem.fromScene(scene, 0.02, 0.1, 20).texture;
pmrem.dispose();
const view = new BagView(scene, envMap);
view.build(spec(), cfg);

/** 設定が変わったら、物理と見た目を作り直す(揺れは止まる) */
function rebuildBag() {
  sim.world.free();
  sim = createSim(RAPIER, bagConfig(spec())); cfg = sim.cfg;
  view.build(spec(), cfg);
  if (karateka) setupBody();
  prevState = readState(); currState = readState(); accumulator = 0;
}

// 効果音(sound.js)。iOS は最初のタッチまで音を出せないので、最初の操作で有効にする
const sfx = new Sfx();
// iOS は「指を離した / タップ / キー」の中でしか音を有効にできないので、それらのイベントで毎回呼ぶ(止められても次の操作で戻る)
for (const ev of ['touchend', 'pointerup', 'click', 'keydown', 'pointerdown']) window.addEventListener(ev, () => sfx.unlock(), { capture: true, passive: true });

// 空手家(karateka.js)
let karateka = null;
function setupBody() {
  karateka.keepDist = BOXER.capsuleRadius + cfg.bagRadius + BOXER.bagGap + 0.1; // 腕が長い分だけ、少し離れて立つ
  sim.addBoxerBody(BOXER.capsuleRadius, BOXER.capsuleHalf, karateka.pos.x, karateka.pos.y);
}
/** ダッキング中のパンチの狙いの高さ。短いバッグでは、下端より上を狙う */
const aimY = () => Math.max(1.15, sim.bagCenterY - cfg.bagHeight / 2 + 0.15);

// 衝撃の可視化(矢印+波紋)
const fx = [];
function spawnHitFx(point, dir, strength, normal) {
  const len = 0.25 + strength / 100 * 0.5;
  const from = point.clone().addScaledVector(dir, -len);
  const arrow = new THREE.ArrowHelper(dir, from, len, 0xffd166, 0.08, 0.05);
  scene.add(arrow);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.02, 0.035, 24),
    new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, side: THREE.DoubleSide, depthTest: false })
  );
  ring.position.copy(point).addScaledVector(normal, 0.003);
  ring.lookAt(point.clone().add(normal));
  scene.add(ring);
  fx.push({ arrow, ring, t: 0 });
}
function updateFx(dt) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i];
    f.t += dt;
    const k = f.t / 0.6;
    f.ring.scale.setScalar(1 + k * 4);
    f.ring.material.opacity = Math.max(0, 1 - k);
    f.arrow.visible = k < 0.6;
    if (k >= 1) {
      scene.remove(f.arrow); scene.remove(f.ring);
      f.ring.geometry.dispose(); f.ring.material.dispose(); f.arrow.dispose?.();
      fx.splice(i, 1);
    }
  }
}

// ============================================================
//  カメラ(自機とバッグの全身が映る横寄りの構図。ドラッグで回せる)
// ============================================================
const target = new THREE.Vector3(0, 1.0, 0);
const orbit = { yaw: 0.35, pitch: 0.12, dist: 4.2 };
const MAX_DIST = 5; // 道場の中に収まる距離
const CAM_SIDE_ANGLE = 1.0;    // 自機の真後ろから右手側へ回す角度 [rad](約57°。背中が少し見える)
const CAM_PITCH = 0.12;        // 少し見下ろす
const CAM_MARGIN = 0.75;       // 横の余白 [m]
const CAM_HEIGHT_HALF = 1.25;  // 縦に収める高さの半分 [m](床〜バッグ上端)
const CAM_MIN_DIST = 3.0;      // 低めを注視して、足元までプレイ領域(操作領域より上)に収める
function applyCamera() {
  const cp = Math.cos(orbit.pitch);
  camera.position.set(
    target.x + Math.sin(orbit.yaw) * cp * orbit.dist,
    Math.max(0.12, target.y + Math.sin(orbit.pitch) * orbit.dist),
    target.z + Math.cos(orbit.yaw) * cp * orbit.dist
  );
  camera.lookAt(target);
  dojo.update(camera);
}
let lastUserOrbit = -1e9; // 最後に手で視点を回した時刻(自動追従を少し止める)
const FOLLOW_PAUSE_MS = 2500;
const CTRL_BAND_H = 236; // 下部の操作領域の高さ [px](index.html の #ctrlBand と合わせる)。その上をプレイ領域にする
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  camera.aspect = w / h;
  camera.fov = w < h ? 62 : 50;
  camera.setViewOffset(w, h, 0, Math.min(CTRL_BAND_H * 0.5, h * 0.3), w, h);
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ============================================================
//  バッグをタップ → その位置に衝撃
// ============================================================
const TAP_STRENGTH = 35; // [N·s]
const _q = new THREE.Quaternion(), raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();
let hitStop = 0;
const hitBag = (point, dir, strength, normal, heavy, kind, slope, leg) => {
  const inv = view.bag.quaternion.clone().invert();
  view.dent(point.clone().sub(view.bag.position).applyQuaternion(inv), dir.clone().applyQuaternion(inv), strength, KICKS[kind]?.height, slope, leg?.map((p) => p.clone().sub(view.bag.position).applyQuaternion(inv)));
  view.update(RISE);                       // 当たったその場面から、へこんだ形で見せる
  if (KICKS[kind]) hitStop = HIT_STOP;     // 蹴りが当たった瞬間は、バッグも一瞬止める
  sim.hit(point, { x: dir.x * strength, y: dir.y * strength, z: dir.z * strength });
  spawnHitFx(point, dir, strength, normal);
  const surface = MATERIALS[setting.material].sound;
  if (KICKS[kind]) sfx.kick(strength, surface, setting.mass); else sfx.hit(strength, heavy, surface, setting.mass);
  stats.hits++;
};
function tapAt(clientX, clientY) {
  ndc.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const h = raycaster.intersectObject(view.mesh, false)[0];
  if (!h) return;
  const normal = h.face.normal.clone().applyQuaternion(view.bag.getWorldQuaternion(_q)).normalize();
  const dir = raycaster.ray.direction.clone(); dir.y = 0;
  if (dir.lengthSq() > 1e-6) hitBag(h.point, dir.normalize(), TAP_STRENGTH, normal, true);
}

// ============================================================
//  操作: スティック・6つのボタン・キーボード(サンドバッグ3Dと同じ配置)
// ============================================================
const bStick = document.getElementById('bStick'), bNub = document.getElementById('bNub');
const stickIn = { id: null, cx: 0, cy: 0, x: 0, y: 0 };
const STICK_R = 70; // スティックの可動半径 [px](CSS の #bStick 168px と合わせる。以前の 58px の1.2倍)
bStick.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (stickIn.id !== null) return;
  try { bStick.setPointerCapture(e.pointerId); } catch (_) { /* 合成イベント等 */ }
  const r = bStick.getBoundingClientRect();
  Object.assign(stickIn, { id: e.pointerId, cx: r.left + r.width / 2, cy: r.top + r.height / 2 });
  moveStick(e);
});
function moveStick(e) {
  if (e.pointerId !== stickIn.id) return;
  let dx = e.clientX - stickIn.cx, dy = e.clientY - stickIn.cy;
  const l = Math.hypot(dx, dy);
  if (l > STICK_R) { dx *= STICK_R / l; dy *= STICK_R / l; }
  // デッドゾーンなどはかけずに生の倒し量を渡す(待機/回避/移動の判定は StickModes が行う)
  stickIn.x = dx / STICK_R; stickIn.y = -dy / STICK_R;
  bNub.style.transform = `translate(${dx}px, ${dy}px)`;
}
bStick.addEventListener('pointermove', moveStick);
const endStick = (e) => {
  if (e.pointerId !== stickIn.id) return;
  Object.assign(stickIn, { id: null, x: 0, y: 0 });
  bNub.style.transform = '';
};
bStick.addEventListener('pointerup', endStick);
bStick.addEventListener('pointercancel', endStick);
// ---- 攻撃は 6 つのボタン。パンチモードとキックモードで、同じ位置のボタンの技が入れ替わる ----
const ATTACKS = { // [ボタン, パンチ, パンチの表示, キック, キックの表示]
  ljabBtn: ['jab', 'L JAB', 'highL', 'L\nHIGH'], rjabBtn: ['straight', 'R JAB', 'highR', 'R\nHIGH'],
  lhookBtn: ['hookL', 'L HOOK', 'midL', 'L\nMIDDLE'], rhookBtn: ['hookR', 'R HOOK', 'midR', 'R\nMIDDLE'],
  lupBtn: ['upperL', 'L UPPER', 'lowL', 'L\nLOW'], rupBtn: ['upperR', 'R UPPER', 'lowR', 'R\nLOW'],
};
const ATTACK_KEYS = { KeyJ: 'ljabBtn', KeyZ: 'ljabBtn', KeyK: 'rjabBtn', KeyX: 'rjabBtn', KeyU: 'lhookBtn', KeyI: 'rhookBtn', KeyN: 'lupBtn', KeyM: 'rupBtn' };
const MODE_KEY = 'karateSandbag.mode';
let kickMode = false;
try { kickMode = localStorage.getItem(MODE_KEY) === 'kick'; } catch { /* 保存できない設定のブラウザ */ }
const attack = (id) => { const [punch, , kick] = ATTACKS[id]; if (kickMode) karateka?.throwKick(kick); else karateka?.throwPunch(punch); };
let tipTimer = 0;
const hideTip = () => { clearTimeout(tipTimer); $('tip').hidden = true; };
function showMode() {
  document.body.classList.toggle('kick', kickMode);
  for (const id in ATTACKS) { $(id).textContent = ATTACKS[id][kickMode ? 3 : 1]; if (kickMode) $(id).setAttribute('aria-label', KICKS[ATTACKS[id][2]].label + (ATTACKS[id][2].startsWith('high') ? '(長押しで後ろ回し蹴り)' : '')); else $(id).removeAttribute('aria-label'); }
  for (const b of $('modeSwitch').children) b.setAttribute('aria-pressed', (b.dataset.mode === 'kick') === kickMode);
}
function setKickMode(on) {
  if (on === kickMode) return;
  cancelHolds(); kickMode = on; showMode(); hideTip();
  if (on && setting.len < 130) { $('tip').hidden = false; tipTimer = setTimeout(hideTip, 7000); }
  try { localStorage.setItem(MODE_KEY, on ? 'kick' : 'punch'); } catch { /* 保存できない設定のブラウザ */ }
}
for (const b of $('modeSwitch').children) b.addEventListener('click', () => setKickMode(b.dataset.mode === 'kick'));
$('tipBtn').addEventListener('click', () => { change({ len: 150 }); hideTip(); });
showMode();
// ---- キックモードのハイキックは、長押しで後ろ回し蹴り。短く押したときは、指を離した瞬間にハイキックを出す ----
const HOLD_MS = 280, SPIN = { ljabBtn: 'spinL', rjabBtn: 'spinR' };
const holds = {}; // 押している途中のボタン: { timer }
function press(id) {
  if (!kickMode || !SPIN[id]) { attack(id); return; }
  if (holds[id]) return;
  $(id).classList.add('hold');
  holds[id] = { timer: setTimeout(() => { endHold(id); karateka?.throwKick(SPIN[id]); }, HOLD_MS) };
}
function endHold(id) { const h = holds[id]; if (!h) return false; clearTimeout(h.timer); delete holds[id]; $(id).classList.remove('hold'); return true; }
const release = (id) => { if (endHold(id)) attack(id); };
const cancelHolds = () => { for (const id in holds) endHold(id); };
for (const id in ATTACKS) {
  const b = $(id);
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    try { b.setPointerCapture(e.pointerId); } catch { /* 合成イベント等 */ }
    press(id);
  });
  b.addEventListener('pointerup', () => release(id));
  b.addEventListener('pointercancel', () => endHold(id));
  b.addEventListener('contextmenu', (e) => e.preventDefault());
}
const keys = new Set();
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return; // バッグ設定のつまみの操作中
  keys.add(e.code);
  if (!e.repeat && ATTACK_KEYS[e.code]) press(ATTACK_KEYS[e.code]);
  if (!e.repeat && e.code === 'KeyC') setKickMode(!kickMode);
  if (e.code.startsWith('Arrow') && e.target.tagName !== 'INPUT') e.preventDefault();
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (ATTACK_KEYS[e.code]) release(ATTACK_KEYS[e.code]);
});
window.addEventListener('blur', () => { keys.clear(); cancelHolds(); });
// ---- スティックの倒し量で 待機 / 回避 / 移動 を切り替える(stickModes.js) ----
const stickModes = new StickModes();
let stickState = { mode: 'neutral', depth: 0, speed: 0, big: false };
/** スティック/キーの向き(上 = カメラの向いている方向)をワールドの (x, z) に */
function camToWorld(x, y) {
  const fx = -Math.sin(orbit.yaw), fz = -Math.cos(orbit.yaw), rx = Math.cos(orbit.yaw), rz = -Math.sin(orbit.yaw);
  return { x: fx * y + rx * x, z: fz * y + rz * x };
}
/**
 * 毎フレームの操作: { move: ワールドの移動入力, dodgeDir: 回避の向き(ワールド)か null, depth: 回避の深さ 0..1 }
 *  スティック: 0〜12% 待機 / 12〜82% 回避(強さで深さが連続的に変わる) / 82%〜 移動(強さで速さが変わる)
 *  PC: WASD = 移動(従来どおり) / 矢印キー = 大きな回避
 */
function boxerControl(frameDt) {
  const touching = stickIn.id !== null;
  stickState = stickModes.update(touching, stickIn.x, stickIn.y, frameDt);
  let move = { x: 0, z: 0 }, dodgeDir = null, depth = 0;
  if (stickState.mode === 'move') {
    const w = camToWorld(stickState.dirX, stickState.dirY);
    move = { x: w.x * stickState.speed, z: w.z * stickState.speed };
  } else if (stickState.mode === 'dodge') {
    dodgeDir = { x: stickState.dirX, y: stickState.dirY }; // 回避はスティックの向きそのまま(カメラの向きに関係なく)
    depth = stickState.depth;
  }
  if (!touching) {
    let x = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    let y = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
    const l = Math.hypot(x, y);
    if (l > 0) { const w = camToWorld(x / l, y / l); move = { x: w.x, z: w.z }; }
    const ax = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
    const ay = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
    if (ax || ay) { const l = Math.hypot(ax, ay); dodgeDir = { x: ax / l, y: ay / l }; depth = 1; }
  }
  return { move, dodgeDir, depth };
}
// 回避の向き → 各回避の重み。方向はすべて「相手(バッグ)基準」:
//   上(相手へ向かう)= ダッキング / 下(相手から離れる)= スウェー / 左 = ヘッドスリップ左 / 右 = ヘッドスリップ右
//   (ボクサー操作中はカメラが背中側にあるので、画面の上下 = 相手へ向かう/離れる)
//   斜めは隣どうしを cos² で混ぜる(向きを回しても姿勢が急に変わらない)
const DODGE_ANGLES = { duck: 0, slipL: Math.PI / 2, sway: Math.PI, slipR: -Math.PI / 2 };
function dodgeWeights(dir, depth) {
  // スティックの上 = 相手へ向かう(ダッキング) / 下 = 離れる(スウェー) / 左右 = 本人の左右(スリップ)。
  // カメラが横からでも割り当ては変わらない
  const th = Math.atan2(-dir.x, dir.y), out = {};
  for (const k in DODGE_ANGLES) { const c = Math.max(0, Math.cos(th - DODGE_ANGLES[k])); out[k] = c * c * depth; }
  return out;
}
const bStickEl = document.getElementById('bStick'), bModeEl = document.getElementById('bMode');
let prevStickMode = 'neutral'; // 回避に入った瞬間だけ風切り音を鳴らすため
// 音のオン/オフ(操作領域の右上。設定は端末に保存)
const sndBtn = document.getElementById('sndBtn');
const showSnd = () => {
  sndBtn.textContent = sfx.muted ? '🔇 Sound OFF' : '🔊 Sound ON';
  sndBtn.classList.toggle('off', sfx.muted);
  sndBtn.setAttribute('aria-label', sfx.muted ? 'Sound ON' : 'Sound OFF');
};
// 切り替えは click(iOS で音を有効にできるイベント)で行う
sndBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
sndBtn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); sfx.unlock(); sfx.setMuted(!sfx.muted); showSnd(); if (!sfx.muted) setTimeout(() => sfx.hit(18, false, MATERIALS[setting.material].sound, setting.mass), 60); });
showSnd();
function showStickMode(dw) {
  bStickEl.dataset.mode = stickState.mode;
  let txt = '待機';
  if (stickState.mode === 'move') txt = `移動 ${Math.round(stickState.speed * 100)}%`;
  else if (dw) {
    let best = null;
    for (const k in dw) if (!best || dw[k] > dw[best]) best = k;
    txt = `${stickState.big ? '大きな' : '小さな'}回避: ${DODGES[best].label}`;
  }
  if (karateka?.punch && karateka.combo >= 2) txt = `コンビネーション ${karateka.combo} 発目` + (karateka.combo >= BOXER.comboMax ? '(最大)' : '');
  if (karateka?.kick.now) txt = karateka.kick.now.spec.label;
  if (bModeEl.textContent !== txt) bModeEl.textContent = txt;
}

// ============================================================
//  バッグ設定のパネル
// ============================================================
const setBtn = $('setBtn'), sheet = $('sheet'), sliders = ['mass', 'len', 'dia'], UNIT = { mass: 'kg', len: 'cm', dia: 'cm' };
function openSheet(on) { if (on) hideTip(); sheet.hidden = !on; setBtn.classList.toggle('on', on); setBtn.setAttribute('aria-expanded', on); }
function showSetting() {
  for (const b of $('chips').children) b.setAttribute('aria-pressed', b.dataset.m === setting.material);
  for (const k of sliders) { $(k).value = setting[k]; $(k + 'V').textContent = setting[k] + UNIT[k]; }
}
let dirty = false; // 次のフレームで作り直す(つまみを動かしている間も、1フレームに1回だけ)
function change(next) {
  if (Object.keys(next).every((k) => setting[k] === next[k])) return;
  Object.assign(setting, next); dirty = true; showSetting();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(setting)); } catch { /* 保存できない設定のブラウザ */ }
}
for (const m in MATERIALS) {
  const b = document.createElement('button'); b.textContent = MATERIALS[m].label; b.dataset.m = m;
  b.addEventListener('click', () => change({ material: m })); $('chips').append(b);
}
for (const k of sliders) $(k).addEventListener('input', () => change({ [k]: Number($(k).value) }));
setBtn.addEventListener('click', () => openSheet(sheet.hidden));
$('closeBtn').addEventListener('click', () => openSheet(false));
$('resetBtn').addEventListener('click', () => change({ ...DEFAULT }));
showSetting();

// ============================================================
//  ポインタ操作: タップ=打撃 / ドラッグ=視点回転 / ピンチ・ホイール=ズーム
// ============================================================
const pointers = new Map();
let gesture = null;
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) {
    gesture = { type: 'maybeTap', x0: e.clientX, y0: e.clientY, t0: performance.now(), lx: e.clientX, ly: e.clientY };
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    gesture = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), dist0: orbit.dist };
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (!gesture) return;
  if (gesture.type === 'pinch' && pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    orbit.dist = THREE.MathUtils.clamp(gesture.dist0 * gesture.d0 / Math.max(d, 1), 1.4, MAX_DIST);
    return;
  }
  if (gesture.type === 'maybeTap' && Math.hypot(e.clientX - gesture.x0, e.clientY - gesture.y0) > 8) {
    gesture.type = 'orbit';
  }
  if (gesture.type === 'orbit') {
    lastUserOrbit = performance.now();
    orbit.yaw -= (e.clientX - gesture.lx) * 0.008;
    orbit.pitch = THREE.MathUtils.clamp(orbit.pitch + (e.clientY - gesture.ly) * 0.006, -0.5, 1.2);
  }
  gesture.lx = e.clientX; gesture.ly = e.clientY;
});
const endPointer = (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (gesture && gesture.type === 'maybeTap' && e.type === 'pointerup' && performance.now() - gesture.t0 < 600) {
    tapAt(e.clientX, e.clientY);
  }
  if (pointers.size === 0) gesture = null;
  else if (gesture && gesture.type === 'pinch') gesture = { type: 'orbit-wait' };
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  orbit.dist = THREE.MathUtils.clamp(orbit.dist * Math.exp(e.deltaY * 0.001), 1.4, MAX_DIST);
}, { passive: false });

// ============================================================
//  固定時間刻みの物理ループ + 描画補間
// ============================================================
function readState() {
  const s = {};
  for (const [name, b] of [['bag', sim.bag], ['chain', sim.chain]]) {
    const t = b.translation(), r = b.rotation();
    s[name] = { p: new THREE.Vector3(t.x, t.y, t.z), q: new THREE.Quaternion(r.x, r.y, r.z, r.w) };
  }
  return s;
}
let prevState = readState();
let currState = readState();
let accumulator = 0;
let lastTime = performance.now();
const MAX_STEPS_PER_FRAME = 16; // タブ復帰時などの「死のスパイラル」防止

const stats = { maxErr: 0, hits: 0 };

function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min((now - lastTime) / 1000, 0.1);
  lastTime = now;
  if (dirty) { dirty = false; rebuildBag(); }
  const stop = Math.min(hitStop, real), moving = real - stop; hitStop -= stop; // 止まっている間は、バッグの時間を進めない
  accumulator += moving;
  if (karateka) sim.setBoxerPos(karateka.pos.x, karateka.pos.y); // 体(キネマティック)を今の位置へ
  let steps = 0;
  while (accumulator >= cfg.dt && steps < MAX_STEPS_PER_FRAME) {
    prevState = currState;
    sim.step();
    currState = readState();
    accumulator -= cfg.dt;
    steps++;
  }
  if (steps === MAX_STEPS_PER_FRAME) accumulator = 0;
  stats.maxErr = Math.max(stats.maxErr, ...sim.jointErrors());
  const alpha = accumulator / cfg.dt;
  // 物理結果(前ステップと現ステップの間を補間)をそのまま描画へ反映
  view.bag.position.lerpVectors(prevState.bag.p, currState.bag.p, alpha);
  view.bag.quaternion.slerpQuaternions(prevState.bag.q, currState.bag.q, alpha);
  view.chain.position.lerpVectors(prevState.chain.p, currState.chain.p, alpha);
  view.chain.quaternion.slerpQuaternions(prevState.chain.q, currState.chain.q, alpha);

  if (karateka) {
    const p = karateka.pos, k = Math.min(1, real * 3);
    if (now - lastUserOrbit > FOLLOW_PAUSE_MS) {
      // 自機の右斜め後ろから、自機とバッグの中間を見る。距離は2人の間隔と画面の幅から決める
      const behind = Math.atan2(p.x, p.y), rx = -Math.cos(karateka.yaw), rz = Math.sin(karateka.yaw);
      const a1 = behind + CAM_SIDE_ANGLE, a2 = behind - CAM_SIDE_ANGLE;
      const want = Math.sin(a1) * rx + Math.cos(a1) * rz >= Math.sin(a2) * rx + Math.cos(a2) * rz ? a1 : a2;
      const vHalf = THREE.MathUtils.degToRad(camera.fov / 2), hHalf = Math.atan(Math.tan(vHalf) * camera.aspect);
      const lateral = p.length() * Math.sin(CAM_SIDE_ANGLE) / 2 + CAM_MARGIN;
      const dist = Math.min(MAX_DIST, Math.max(CAM_MIN_DIST, lateral / Math.tan(hHalf), CAM_HEIGHT_HALF / Math.tan(vHalf)));
      let d = want - orbit.yaw;
      d = ((d + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      orbit.yaw += d * k; orbit.pitch += (CAM_PITCH - orbit.pitch) * k; orbit.dist += (dist - orbit.dist) * k;
    }
    target.x += (p.x / 2 - target.x) * Math.min(1, real * 4);
    target.z += (p.y / 2 - target.z) * Math.min(1, real * 4);
  }
  applyCamera();
  updateFx(real);
  view.update(moving);

  if (karateka) {
    const ctl = boxerControl(real);
    const dw = ctl.dodgeDir ? dodgeWeights(ctl.dodgeDir, ctl.depth) : null;
    karateka.setDodge(dw);
    showStickMode(dw);
    const dodging = stickState.mode === 'dodge' && ctl.depth > 0;
    if (dodging && prevStickMode !== 'dodgeOn') { sfx.dodge(); prevStickMode = 'dodgeOn'; } else if (!dodging) prevStickMode = stickState.mode;
    karateka.aimY = aimY() / karateka.scale;
    karateka.surface = { p: view.bag.position, q: view.bag.quaternion, R: cfg.bagRadius, H: cfg.bagHeight, sink: view.sink, peak: (...a) => view.peak(...a) };
    karateka.update(real, now / 1000, ctl.move, view.bag.position);
    // パンチの当たり判定: 拳がバッグに触れたら、接触点に拳の向きの撃力
    const hit = karateka.checkHit(real, view.bag.position, view.bag.quaternion, cfg.bagRadius, cfg.bagHeight);
    if (hit) hitBag(hit.point, hit.dir, hit.impulse, hit.normal, hit.kind !== 'jab', hit.kind, hit.slope, hit.leg);
  }
  renderer.render(scene, camera);
}

karateka = await Karateka.load(scene);
karateka.onEvent = (type, data) => { if (type === 'swing') { if (data === 'kick') sfx.kickSwing(); else sfx.swing(data); } else if (type === 'push' || type === 'land') sfx.step(type); };
setupBody();
$('loading').remove();
requestAnimationFrame((t) => { lastTime = t; frame(t); });

// 検証用(コンソールから確認できるように)
window.__ksb = { get sim() { return sim; }, stats, camera, orbit, view, scene, setting, change, renderer, holdView: () => { lastUserOrbit = Infinity; }, get karateka() { return karateka; } };
