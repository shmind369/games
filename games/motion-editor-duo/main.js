import * as THREE from "three";
import { OrbitControls } from "./vendor/controls/OrbitControls.js";
import { GLTFExporter } from "./vendor/exporters/GLTFExporter.js";
import { GLTFLoader } from "./vendor/loaders/GLTFLoader.js";

// ---------- モバイルでのテキスト選択/コンテキストメニュー抑制 ----------
// スマートフォンのSafari/Chromeでタイムラインや3Dビューをドラッグしている
// 最中に、ブラウザ標準のテキスト選択(「コピー」「Googleで検索」等の
// メニュー)や長押し・右クリックのコンテキストメニューが表示されてしまう
// 問題を防ぐ。CSS側のuser-select:noneだけでは、ブラウザによっては
// 長押しのコールアウトやcontextmenuイベントが別途発火することがあるため、
// JS側でも明示的に抑制している。input/textarea(実際に文字入力する要素。
// 今回はアニメーション名の#animNameInputのみ)は対象から除外し、通常の
// テキスト選択・コピー・右クリックは維持する
function isTextEntryElement(el) {
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
}
document.addEventListener("selectstart", (evt) => {
  if (!isTextEntryElement(evt.target)) evt.preventDefault();
});
document.addEventListener("contextmenu", (evt) => {
  if (!isTextEntryElement(evt.target)) evt.preventDefault();
});
document.addEventListener("dragstart", (evt) => {
  if (!isTextEntryElement(evt.target)) evt.preventDefault();
});

// ---------- Renderer / scene / camera ----------
const canvas = document.getElementById("game");
const viewportArea = document.getElementById("viewportArea"); // 3Dビュー専用領域(タイムラインとは完全に分離されたDOM領域)
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x090e1a);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 1.3, 3.2);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.0, 0);
controls.enableDamping = true;
const FREE_MIN_DISTANCE = 0.25; // 手先や顔まで寄れる距離
controls.minDistance = FREE_MIN_DISTANCE;
controls.maxDistance = 6;
controls.update();

// ---------- 4分割ビュー(TOP/FRONT/LEFT/FREE CAMERA) ----------
// 画面を2x2に分割し、同じシーンを4台のカメラで同時に描画する。
// FREE CAMERAは既存のPerspectiveCamera+OrbitControlsをそのまま使い、
// 挙動を変更していない。TOP/FRONT/LEFTは正投影カメラ(ピンチ・2本指スワイプ
// での拡大縮小・移動は後述「2本指ジェスチャ」を参照)
// GLBインポートで読み込んだモデルの大きさに合わせて後から再計算する
// (applyViewFraming参照)ため、const ではなく let にしている。初期値は
// ボクサーモデル用に手調整した元の値のまま
const viewCenter = new THREE.Vector3(0, 1.0, 0); // 4つのビューが中心に映す点(2人の真ん中)
let viewHalf = { x: 1.2, y: 1.15, z: 0.9 }; // その点から、見せたい範囲(ワールドX/Y/Zの片側の長さ)

function makeOrthoCamera() {
  return new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
}

const topCamera = makeOrthoCamera();
topCamera.up.set(0, 0, -1);

const frontCamera = makeOrthoCamera();
frontCamera.up.set(0, 1, 0);

const leftCamera = makeOrthoCamera();
leftCamera.up.set(0, 1, 0);

const camerasByKey = { top: topCamera, front: frontCamera, left: leftCamera, free: camera };

// 各ビューのカメラが、どのギズモ軸レイヤーを描画するかを設定する。
// TOP/FRONT/LEFTはそれぞれ正面から見やすい1軸のみ、FREE CAMERAは3軸とも有効にする
// (レイヤー定数(LAYER_RING_X等)はこの後のギズモ設定箇所で定義されるが、
// 数値自体は1/2/3で固定なのでここで先に有効化しておいて問題ない)
topCamera.layers.enable(2); // LAYER_RING_Y
frontCamera.layers.enable(3); // LAYER_RING_Z
leftCamera.layers.enable(1); // LAYER_RING_X
camera.layers.enable(1);
camera.layers.enable(2);
camera.layers.enable(3);

const viewCellEls = {};
for (const el of document.querySelectorAll(".viewCell")) viewCellEls[el.dataset.view] = el;

// ---------- 表示レイアウト: 4画面(TOP/FRONT/LEFT/FREE) または 1画面(FREE CAMERAのみ) ----------
// 選択は端末に保存し、次回起動時も引き継ぐ。1画面のときはFREE CAMERAを全面に描画し、
// 他の3ビューは描画しない。操作の判定(viewAt)も常にFREEになるので、ボーン選択・
// ギズモ操作・オービットは4画面のFREEセルと同じ仕組みでそのまま動く
const LAYOUT_STORE_KEY = "motion-editor-duo.layout";
let singleView = false;
try { singleView = localStorage.getItem(LAYOUT_STORE_KEY) === "single"; } catch (e) { /* 保存できない環境では4画面のまま */ }

// 各ビューのCSSピクセル矩形(canvas基準、左上原点)。resize時に再計算する
const viewLayout = {};
function layoutViews() {
  const w = canvas.clientWidth || window.innerWidth;
  const h = canvas.clientHeight || window.innerHeight;
  const halfW = w / 2, halfH = h / 2;
  viewLayout.top = { x: 0, y: 0, w: halfW, h: halfH };
  viewLayout.front = { x: halfW, y: 0, w: w - halfW, h: halfH };
  viewLayout.left = { x: 0, y: halfH, w: halfW, h: h - halfH };
  viewLayout.free = singleView ? { x: 0, y: 0, w, h } : { x: halfW, y: halfH, w: w - halfW, h: h - halfH };

  // 縦長のセル(スマホ縦持ち)でも、並んだ2人が横に切れないよう、縦と横の足りないほうに合わせる
  const aTop = viewLayout.top.w / viewLayout.top.h, aFront = viewLayout.front.w / viewLayout.front.h, aLeft = viewLayout.left.w / viewLayout.left.h;
  updateOrthoFrustum(topCamera, Math.max(viewHalf.z, viewHalf.x / aTop), aTop);
  updateOrthoFrustum(frontCamera, Math.max(viewHalf.y, viewHalf.x / aFront), aFront);
  updateOrthoFrustum(leftCamera, Math.max(viewHalf.y, viewHalf.z / aLeft), aLeft);

  camera.aspect = viewLayout.free.w / viewLayout.free.h;
  camera.updateProjectionMatrix();
}
function updateOrthoFrustum(cam, halfHeight, aspect) {
  const halfWidth = halfHeight * aspect;
  cam.left = -halfWidth;
  cam.right = halfWidth;
  cam.top = halfHeight;
  cam.bottom = -halfHeight;
  cam.updateProjectionMatrix();
}

const ORTHO_HOME_OFFSET = { top: [0, 3, 0], front: [0, 0, 3], left: [-3, 0, 0] };
let orthoDistance = 3;
let cutFitted = false; // 「カット」の枠に合わせて視点を決めたか(全体表示をやり直すとfalse)
// 画面にいる全員(1人だけでもよい)が4つのビューすべてに収まるように、カメラを置き直す
function fitViewToActors() {
  const box = new THREE.Box3();
  forEachActor(() => {
    if (allMeshes.length === 0) return;
    modelTransform.updateMatrixWorld(true);
    for (const m of allMeshes) { if (m.isSkinnedMesh) m.boundingBox = null; box.expandByObject(m, false); } // 今のポーズで測り直す
  });
  if (box.isEmpty()) box.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1));
  cutFitted = false;
  const size = box.getSize(new THREE.Vector3());
  box.getCenter(viewCenter);
  const half = (v) => v / 2 * 1.14 + 0.06;
  viewHalf = { x: half(size.x), y: half(size.y), z: half(size.z) };
  orthoDistance = Math.max(3, size.length() * 1.2);
  for (const key of ["top", "front", "left"]) {
    const c = camerasByKey[key], o = ORTHO_HOME_OFFSET[key];
    c.near = 0.01; c.far = Math.max(100, orthoDistance * 10);
    c.zoom = 1; // 拡大縮小・移動はリセットして、全身が収まる表示に戻す
    c.position.set(...o).multiplyScalar(orthoDistance / 3).add(viewCenter);
    c.lookAt(viewCenter);
  }
  layoutViews();
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const dist = Math.max(viewHalf.y, viewHalf.x / camera.aspect) / t + size.z / 2;
  controls.target.copy(viewCenter);
  controls.minDistance = FREE_MIN_DISTANCE;
  controls.maxDistance = Math.max(14, dist * 3);
  camera.far = Math.max(100, dist * 10);
  camera.position.set(viewCenter.x, viewCenter.y + viewHalf.y * 0.15, viewCenter.z + dist);
  camera.updateProjectionMatrix();
  controls.update();
}

// クライアント座標(clientX/clientY)から、どのビュー(象限)かを判定する
function viewAt(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const x = clientX - rect.left, y = clientY - rect.top;
  if (singleView) return "free";
  const halfW = rect.width / 2, halfH = rect.height / 2;
  if (y < halfH) return x < halfW ? "top" : "front";
  return x < halfW ? "left" : "free";
}

let activeView = null;
function setActiveView(key) {
  if (activeView === key) return;
  activeView = key;
  for (const k in viewCellEls) viewCellEls[k].classList.toggle("active", k === key);
}
setActiveView("free");

scene.add(new THREE.AmbientLight(0xffffff, 0.7));
const keyLight = new THREE.DirectionalLight(0xffffff, 0.9);
keyLight.position.set(2, 4, 3);
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0x88aaff, 0.3);
rimLight.position.set(-3, 2, -2);
scene.add(rimLight);

const grid = new THREE.GridHelper(10, 20, 0x3a5388, 0x1c2a48);
scene.add(grid);

// ---------- 2人分の状態(1人目 / 2人目) ----------
// 元の1人用エディタは「今のモデル」を root・allBones・poseKeyframes などの変数で直接扱う。
// 2人用では、その変数一式を人ごとに持ち、扱う人の分へ入れ替えてから、同じ処理を呼ぶ。
// ・activeActor: 画面で編集している人(ボタン・スライダー・タイムラインの対象)
// ・curActor: 今、変数に入っている人。withActor の間だけ activeActor と違うことがある
const ACTOR_COUNT = 2;
const ACTOR_LABELS = ["1人目", "2人目"];
const ACTOR_COLORS = ["#4fc3ff", "#ff9f5a"];
const actors = []; // 変数に入っていない人の分の控え
let activeActor = 0, curActor = 0;
let actorRest = null; // 読み込んだ直後の骨の位置と向き(別のモデルの動きを合わせるときに使う)
let poseDirty = false; // まだキーフレームに残していない編集があるか
function captureActor() {
  return {
    root, modelTransform, groundAdjust, allBones, skeleton, boneNameToBone, allMeshes, groundBottomRel, groundSig,
    selectedBone, SIDE_AXIS_WORLD, HINGE_BONES, hingeAxisByBoneName, elbowPairByName, elbowRestByName,
    boneHitProxies, boneHandleOffsets, boneDisplayGroup, boneMarkers, boneLines, boneLinePairs,
    ikState, ikHandGeom, ikSelected, fingerRig, morphNames, handSingle, poseKeyframes, selectedKeyframeTime, poseDirty, actorRest,
  };
}
function restoreActor(a) {
  ({
    root, modelTransform, groundAdjust, allBones, skeleton, boneNameToBone, allMeshes, groundBottomRel, groundSig,
    selectedBone, SIDE_AXIS_WORLD, HINGE_BONES, hingeAxisByBoneName, elbowPairByName, elbowRestByName,
    boneHitProxies, boneHandleOffsets, boneDisplayGroup, boneMarkers, boneLines, boneLinePairs,
    ikState, ikHandGeom, ikSelected, fingerRig, morphNames, handSingle, poseKeyframes, selectedKeyframeTime, poseDirty, actorRest,
  } = a);
}
function swapActorVars(i) {
  if (i === curActor) return;
  actors[curActor] = captureActor();
  restoreActor(actors[i]);
  curActor = i;
}
// i番の人の状態で fn を実行し、終わったら元の人へ戻す
function withActor(i, fn) {
  const prev = curActor;
  swapActorVars(i);
  try { return fn(i); } finally { swapActorVars(prev); }
}
function forEachActor(fn) { for (let i = 0; i < ACTOR_COUNT; i++) withActor(i, fn); }
const keyframesOf = (i) => (i === curActor ? poseKeyframes : actors[i] ? actors[i].poseKeyframes : []);
// 状態の入れ物を1人分作る(最初の1人は、下の各変数の初期値がそのまま使われる)
function createActorGroups() {
  const t = new THREE.Group(), g = new THREE.Group(), r = new THREE.Group();
  t.name = "ModelTransform"; g.name = "GroundAdjust"; r.name = "Humanoid";
  t.add(g); g.add(r); scene.add(t);
  return { modelTransform: t, groundAdjust: g, root: r };
}

// ---------- モデル全体のトランスフォーム(Root) ----------
// modelTransform(位置と向き) → groundAdjust(地面の補正) → root(ボーン・メッシュ。GLB書き出しの対象)
// 位置・向きは modelTransform だけを変え、ボーンの回転(ポーズ)とは混ぜない。
// groundAdjust は「地面より下に潜った分」だけ持ち上げる表示用の補正で、編集中の位置やキーフレームには触れない
let { modelTransform, groundAdjust, root } = createActorGroups();

// GLBインポート機能の追加により、root配下のボーン・メッシュは
// ボクサーモデル固定ではなく「現在読み込んでいるモデル」によって入れ替わる
// ため、const ではなく let にしている(それぞれ rebuildSkeletonAndUI /
// loadModelFromGLTFScene が更新する)
let allBones = [];
let skeleton = null;
let boneNameToBone = {};
let allMeshes = []; // タップ選択のレイキャスト対象(ポーズエディタ用。現状は後方互換のため保持)

// ---------- Ground Constraint(地面制約) ----------
// モデルの最下部(ワールド座標)が地面(groundSettings.height、既定 Y=0)より下に
// 入らないよう、描画直前にgroundAdjust.position.yで持ち上げる。
// ・元データ(キーフレームのpose/modelPosition、編集中のmodelTransform.position、
//   ボーンの回転)は書き換えない。補正は表示用のgroundAdjustだけが持つ
// ・最下部は、ポーズ後(スキニング後)・シェイプキー適用後の実際の頂点位置から求める
//   (three.jsのスキニングと同じ式 world = W·B⁻¹·Σ wᵢ·(boneᵢ.matrixWorld·boneInverseᵢ)·B·p を
//   Y成分だけCPUで計算する)。補正量は「補正なしの最下部」だけから決まるので、
//   前のフレームの補正が次のフレームに影響せず、接地中にガタガタ振動しない
// ・OFFのときは補正量0(groundAdjustは単位変換)で、従来とまったく同じ表示になる
const GROUND_STORE_KEY = "motion-editor-duo.ground";
const groundSettings = { enabled: true, height: 0, visible: true };
try {
  const saved = JSON.parse(localStorage.getItem(GROUND_STORE_KEY) || "null");
  if (saved) {
    if (typeof saved.enabled === "boolean") groundSettings.enabled = saved.enabled;
    if (Number.isFinite(saved.height)) groundSettings.height = saved.height;
    if (typeof saved.visible === "boolean") groundSettings.visible = saved.visible;
  }
} catch (e) { /* 保存できない環境では既定値のまま */ }
function saveGroundSettings() {
  try { localStorage.setItem(GROUND_STORE_KEY, JSON.stringify(groundSettings)); } catch (e) { /* 動作には影響しない */ }
}

// 地面の表示: 半透明の面(下からも見える)。既存のグリッドも地面の高さへ一緒に動かす
const groundPlane = new THREE.Mesh(
  new THREE.PlaneGeometry(10, 10),
  new THREE.MeshBasicMaterial({ color: 0x2f7fa8, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide })
);
groundPlane.rotation.x = -Math.PI / 2;
groundPlane.renderOrder = -1;
groundPlane.name = "GroundPlane";
scene.add(groundPlane);
function updateGroundVisual() {
  groundPlane.position.y = groundSettings.height - 0.001; // グリッド線と重なってちらつかないよう、わずかに下げる
  grid.position.y = groundSettings.height;
  groundPlane.visible = groundSettings.visible;
}
updateGroundVisual();

let groundSig = null; // 前回、地面の補正を計算したときの姿勢(同じなら計算を省く)
let groundBottomRel = null; // 「補正なしの最下部Y − modelTransform.position.y」(ドラッグ移動の制限に使う)
const _gm = new THREE.Matrix4(), _gBind = new THREE.Matrix4();
// スキンの影響度は、容量を減らすために0〜255(または0〜65535)の整数で入っているGLBもある(glTFのnormalized)。
// その生の配列をそのまま使うと最下部が255倍ずれ、補正が毎フレーム行き来してモデルが点滅するため、
// 0〜1の値に直した配列を使う(変換はジオメトリごとに1回だけ)
const plainSkinCache = new WeakMap();
function plainSkinArray(attr) {
  if (!attr.normalized && !attr.isInterleavedBufferAttribute) return attr.array;
  let out = plainSkinCache.get(attr);
  if (!out) {
    out = new Float32Array(attr.count * 4);
    for (let i = 0; i < attr.count; i++) for (let k = 0; k < 4; k++) out[i * 4 + k] = attr.getComponent(i, k);
    plainSkinCache.set(attr, out);
  }
  return out;
}
// 補正なし(groundAdjust無し)の状態での、モデル全体の最下部のワールドY。メッシュが無ければnull
function computeModelBottomY() {
  modelTransform.updateMatrixWorld(true);
  const adj = groundAdjust.position.y;
  let minY = Infinity;
  for (const mesh of allMeshes) {
    if (!mesh.visible || !mesh.geometry) continue;
    const g = mesh.geometry;
    const pos = g.attributes.position;
    if (!pos) continue;
    const n = pos.count;
    const P = pos.array, stride = pos.isInterleavedBufferAttribute ? pos.data.stride : 3, off = pos.isInterleavedBufferAttribute ? pos.offset : 0;
    // シェイプキー(相対モーフ)の寄与
    const infl = mesh.morphTargetInfluences, morphPos = g.morphAttributes && g.morphAttributes.position;
    const morphs = [];
    if (infl && morphPos) {
      for (let k = 0; k < morphPos.length; k++) if (infl[k] !== 0) morphs.push([morphPos[k].array, infl[k], g.morphTargetsRelative]);
    }
    const px = (i) => P[i * stride + off], py = (i) => P[i * stride + off + 1], pz = (i) => P[i * stride + off + 2];
    if (mesh.isSkinnedMesh && mesh.skeleton) {
      const sk = mesh.skeleton;
      // 各ボーンについて A = W·B⁻¹·bone.matrixWorld·boneInverse·B の2行目(Y)だけを用意する
      const rows = new Float32Array(sk.bones.length * 4);
      _gBind.copy(mesh.bindMatrix);
      for (let b = 0; b < sk.bones.length; b++) {
        const bone = sk.bones[b];
        _gm.multiplyMatrices(bone ? bone.matrixWorld : _gm.identity(), sk.boneInverses[b]);
        _gm.premultiply(mesh.bindMatrixInverse).premultiply(mesh.matrixWorld).multiply(_gBind);
        const e = _gm.elements;
        rows[b * 4] = e[1]; rows[b * 4 + 1] = e[5]; rows[b * 4 + 2] = e[9]; rows[b * 4 + 3] = e[13];
      }
      const si = plainSkinArray(g.attributes.skinIndex), sw = plainSkinArray(g.attributes.skinWeight);
      for (let i = 0; i < n; i++) {
        let x = px(i), y = py(i), z = pz(i);
        for (const [mp, w, rel] of morphs) {
          if (rel) { x += mp[i * 3] * w; y += mp[i * 3 + 1] * w; z += mp[i * 3 + 2] * w; }
          else { x += (mp[i * 3] - px(i)) * w; y += (mp[i * 3 + 1] - py(i)) * w; z += (mp[i * 3 + 2] - pz(i)) * w; }
        }
        let wy = 0;
        for (let k = 0; k < 4; k++) {
          const w = sw[i * 4 + k];
          if (w === 0) continue;
          const r = si[i * 4 + k] * 4;
          wy += w * (rows[r] * x + rows[r + 1] * y + rows[r + 2] * z + rows[r + 3]);
        }
        if (wy < minY) minY = wy;
      }
    } else {
      const e = mesh.matrixWorld.elements;
      for (let i = 0; i < n; i++) {
        const wy = e[1] * px(i) + e[5] * py(i) + e[9] * pz(i) + e[13];
        if (wy < minY) minY = wy;
      }
    }
  }
  return Number.isFinite(minY) ? minY - adj : null;
}

// 描画直前・ドラッグ中に呼ぶ。補正量だけを計算してgroundAdjustへ入れる
// 姿勢・位置・設定が前回と同じ人は計算を省く(2人分の全頂点を毎フレーム調べると、スマホでは重いため)
function groundSignature() {
  const out = [groundSettings.enabled ? groundSettings.height : NaN, allMeshes.length, ...modelTransform.position.toArray(), modelTransform.rotation.y];
  for (const b of allBones) { const q = b.quaternion; out.push(q.x, q.y, q.z, q.w); }
  for (const m of allMeshes) if (m.morphTargetInfluences) out.push(...m.morphTargetInfluences);
  return out;
}
function applyGroundConstraint() {
  const sig = groundSignature();
  if (groundSig && groundSig.length === sig.length && sig.every((v, i) => Object.is(v, groundSig[i]))) return;
  groundSig = sig;
  let lift = 0;
  groundBottomRel = null;
  if (groundSettings.enabled) {
    const bottom = computeModelBottomY();
    if (bottom !== null) {
      groundBottomRel = bottom - modelTransform.position.y;
      if (bottom < groundSettings.height) lift = groundSettings.height - bottom;
    }
  }
  if (groundAdjust.position.y !== lift) {
    groundAdjust.position.y = lift;
    groundAdjust.updateMatrixWorld(true);
  }
}

function defaultStatusText() {
  if (cutMode) return "ドラッグで視点を決めて、金色の枠の中を保存します";
  if (placeMode) return "キャラクターをドラッグして動かします";
  if (allMeshes.length === 0) return `${ACTOR_LABELS[activeActor]}のモデルがありません(右上のメニューから読み込めます)`;
  if (allBones.length === 0) return "ボーンなしのモデル: 「配置」で位置と向きを動かせます";
  return `${ACTOR_LABELS[activeActor]}を編集中: タップでボーン選択・ドラッグで回転`;
}
let statusTimer = 0;
function say(text, ms = 2500) {
  statusEl.textContent = text;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { statusEl.textContent = defaultStatusText(); }, ms);
}

// ---------- 現在のモデルの破棄 ----------
// 新しいモデルをrootへ追加する前に、表示中のモデル(ボーン・メッシュ・当たり判定)を取り除く
function clearCurrentModel() {
  for (const proxy of boneHitProxies) {
    if (proxy.parent) proxy.parent.remove(proxy);
    proxy.geometry.dispose();
  }
  boneHitProxies = [];
  while (root.children.length > 0) {
    const child = root.children[0];
    root.remove(child);
    child.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.isMesh && o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        for (const v of Object.values(m)) if (v && v.isTexture) v.dispose();
        m.dispose();
      }
      if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose();
    });
  }
  allMeshes = [];
  root.position.set(0, 0, 0); // ボーンなしモデルでは足元・中心を原点に合わせるため動かしている
  groundSig = null;
  rebuildSkeletonAndUI([]);
}

// ---------- GLBインポート(任意のボーン構成のモデルに差し替え) ----------
// 「別のアプリ(mesh-modeling-studio)で作った、ボーンとスキンがペアリング
// された状態のGLBをこのアプリで読み込んで、ポーズ編集・アニメーション
// 作成に使いたい」という依頼を受けて追加した。ボクサーの19本の固定ボーン
// 構成に依存せず、読み込んだGLBが実際に持っているボーン(本数・名前・
// 階層とも任意)をそのまま使ってポーズエディタ・ギズモ・キーフレーム・
// glTF書き出しを動かす(詳細は後述「GLBインポート」を参照)
function extractSkinnedContent(gltfScene) {
  const bonesSet = new Set();
  const meshes = [];
  gltfScene.traverse((obj) => {
    if (obj.isSkinnedMesh) {
      meshes.push(obj);
      for (const b of obj.skeleton.bones) bonesSet.add(b);
    } else if (obj.isMesh) {
      meshes.push(obj);
    }
  });
  const bones = Array.from(bonesSet);
  const boneSet = new Set(bones);
  const rootBones = bones.filter((b) => !b.parent || !boneSet.has(b.parent));
  return { bones, meshes, rootBones };
}

// オブジェクトを新しい親の子にしつつ、見た目のワールド変形(位置・回転・
// 拡大率)が変わらないよう、ローカルTransformを再計算する。読み込んだGLBの
// 中間ノード(Armature等)が単位行列でない変形を持っていた場合でも、
// モデルの見た目がズレないようにするための処理
function reparentPreservingWorldTransform(obj, newParent) {
  const worldMatrix = obj.matrixWorld.clone();
  newParent.add(obj);
  newParent.updateMatrixWorld(true);
  const parentWorldInverse = new THREE.Matrix4().copy(newParent.matrixWorld).invert();
  const localMatrix = new THREE.Matrix4().multiplyMatrices(parentWorldInverse, worldMatrix);
  localMatrix.decompose(obj.position, obj.quaternion, obj.scale);
}

// ボーンなしモデルを観賞モードで表示する。メッシュはワールド変形を保ったままrootの直下に
// 付け替え、足元(最下部)と水平方向の中心を原点に合わせて、グリッドの上に立たせる
function loadStaticModelForViewing(meshes) {
  clearCurrentModel();
  for (const m of meshes) {
    reparentPreservingWorldTransform(m, root);
    allMeshes.push(m);
  }
  root.position.set(0, 0, 0);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (!box.isEmpty()) {
    const c = box.getCenter(new THREE.Vector3());
    root.position.set(-c.x, -box.min.y, -c.z);
    root.updateMatrixWorld(true);
  }
}

function loadModelFromGLTFScene(gltfScene) {
  gltfScene.updateMatrixWorld(true);
  const { bones, meshes, rootBones } = extractSkinnedContent(gltfScene);
  if (meshes.length === 0) throw new Error("メッシュが見つかりませんでした");
  // ボーン(スケルトン)を持たない静的メッシュのGLBは、ポーズを付ける対象がないため、
  // 位置と向きだけを動かせる「置き物」として開く(舞台や小道具に使える)
  if (bones.length === 0) {
    loadStaticModelForViewing(meshes);
    return;
  }

  clearCurrentModel();

  for (const rb of rootBones) reparentPreservingWorldTransform(rb, root);
  for (const m of meshes) {
    reparentPreservingWorldTransform(m, root);
    allMeshes.push(m);
  }
  root.updateMatrixWorld(true);

  rebuildSkeletonAndUI(bones);
  ensureHandMorphs(); // 手のシェイプキーを持たない人型には、手の形を自動で作る
  refreshMorphUI();
}

// ---------- ポーズエディタ(FKによるボーン選択・回転・キーフレーム記録) ----------
// boneNameToBoneはモデル読み込み時にrebuildSkeletonAndUIが更新する
// (このファイルの先頭付近、root/allBones宣言のそばで let 宣言済み)

let selectedBone = null;

// ---------- 操作の仕分け(POSE/MOVEの切替は無い) ----------
// ・ギズモのリングをドラッグ: 選択した関節を回転(POSE)
// ・Hips(ルートのボーン)を選択中に、リング以外の場所をドラッグ: モデル全体(modelTransform)
//   の位置を移動(MOVE)。各ボーンの回転・キーフレームのポーズには一切触れない
// ・ボーン未選択のFREE CAMERA: ドラッグで視点回転
// pose(ボーンの回転)とtransform(モデル全体の位置)は完全に別のデータで、混ぜない
function isRootBone(b) {
  return !!b && !allBones.includes(b.parent);
}

// ---------- 肘・膝の回転軸(ヒンジ軸)をボーンのローカル座標系から判定する ----------
// 「肘・膝は1軸のみ回転可能」とするため、どのローカル軸がその1軸に
// 当たるかを求める。固定で「X軸」と決め打ちするのではなく、実際の
// ボーン構造(左右の肩・腿の位置関係)から身体の左右(内外側)軸を求め、
// それを各関節ボーン自身のローカル座標系に変換して最も近い主軸に
// スナップする。肘・膝のような単純なヒンジ関節は、解剖学的に
// 身体の左右軸まわりにしか曲がらないため、この「身体の左右軸」が
// そのままヒンジ軸になる。
// (レストポーズの時点で1度だけ計算する。ポーズを変えた後も同じ軸を使う)
//
// GLBインポートで任意のボーン構成を受け入れられるよう、以前の
// leftShoulder/rightShoulder等への直接参照ではなく、ボーン名に
// "left"/"right"を含むペアを探して左右軸を推定する汎用版にしている
// (mesh-modeling-studio等このリポジトリの他プロジェクトと同じ、
// Left/Right命名規則を前提とする)。対になる名前が1つも見つからない
// 場合はワールドX軸をフォールバックとして使う
function computeSideAxisWorldGeneric(bonesList) {
  const byLowerName = new Map(bonesList.map((b) => [b.name.toLowerCase(), b]));
  const sum = new THREE.Vector3();
  let found = 0;
  for (const b of bonesList) {
    const lname = b.name.toLowerCase();
    if (!lname.includes("left")) continue;
    const rb = byLowerName.get(lname.replace("left", "right"));
    if (!rb) continue;
    const lp = new THREE.Vector3(), rp = new THREE.Vector3();
    b.getWorldPosition(lp);
    rb.getWorldPosition(rp);
    sum.add(lp.sub(rp));
    found++;
  }
  if (found === 0) return new THREE.Vector3(1, 0, 0);
  return sum.normalize();
}

function snapToNearestAxis(v) {
  const abs = [Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)];
  const maxIdx = abs.indexOf(Math.max(...abs));
  const out = new THREE.Vector3();
  const sign = Math.sign(v.getComponent(maxIdx)) || 1;
  out.setComponent(maxIdx, sign);
  const key = maxIdx === 0 ? "x" : maxIdx === 1 ? "y" : "z";
  return { axis: out, key };
}

function computeHingeAxisLocal(jointBone) {
  const worldQuatInverse = jointBone.getWorldQuaternion(new THREE.Quaternion()).invert();
  const localSide = SIDE_AXIS_WORLD.clone().applyQuaternion(worldQuatInverse).normalize();
  return snapToNearestAxis(localSide);
}

// 肘(前腕)・膝(すね)に相当するボーンだけを1軸(ヒンジ)関節として扱う。
// ボクサーの固定ボーン名(leftForearm等)への直接参照ではなく、ボーン名に
// よくある単語(forearm/lowerLeg/shin/calf/elbow/knee)が含まれるかで
// 判定する汎用版にしている(大文字小文字は区別しない)。該当するボーンが
// 1つもない構成(例: 腕しかないロボット)でも、単にヒンジ関節が0個になる
// だけでエラーにはならない
const HINGE_NAME_PATTERNS = ["forearm", "lowerleg", "lower_leg", "shin", "calf", "elbow", "knee"];
function detectHingeBones(bonesList) {
  return bonesList.filter((b) => HINGE_NAME_PATTERNS.some((p) => b.name.toLowerCase().includes(p)));
}

// SIDE_AXIS_WORLD/HINGE_BONES/hingeAxisByBoneNameは、モデルを読み込む
// (rebuildSkeletonAndUIを呼ぶ)たびに作り直されるため let にしている
let SIDE_AXIS_WORLD = new THREE.Vector3(1, 0, 0);
let HINGE_BONES = [];
let hingeAxisByBoneName = {};
// Rig v2: GLTFLoader strips punctuation (Forearm.R -> ForearmR).
// Use actual bone objects; do not assume display names or overwrite the bind quaternion.
let elbowPairByName = {};
let elbowRestByName = {};
function elbowPair(b) { return b ? elbowPairByName[b.name] || null : null; }
function elbowAngle(bone, axis, rest) {
  const q = rest.clone().invert().multiply(bone.quaternion).normalize();
  const a = 2 * Math.atan2(new THREE.Vector3(q.x,q.y,q.z).dot(axis), q.w);
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function recomputeHingeAndSideAxis(bonesList) {
  SIDE_AXIS_WORLD = computeSideAxisWorldGeneric(bonesList);
  HINGE_BONES = detectHingeBones(bonesList);
  hingeAxisByBoneName = {};
  for (const b of HINGE_BONES) hingeAxisByBoneName[b.name] = computeHingeAxisLocal(b);
  elbowPairByName = {};
  elbowRestByName = {};
  const byCanonical = new Map(bonesList.map(b => [b.name.replace(/[._ -]/g, "").toLowerCase(), b]));
  for (const side of ["L", "R"]) {
    const bend = byCanonical.get("forearm" + side.toLowerCase());
    const twist = byCanonical.get("forearmtwist" + side.toLowerCase());
    if (!bend || !twist || twist.parent !== bend) continue;
    const pair = { bend, twist, side, sign: side === "L" ? -1 : 1 };
    elbowPairByName[bend.name] = elbowPairByName[twist.name] = pair;
    elbowRestByName[bend.name] = bend.quaternion.clone();
    elbowRestByName[twist.name] = twist.quaternion.clone();
    hingeAxisByBoneName[bend.name] = { key: "z", axis: new THREE.Vector3(0, 0, 1) };
    hingeAxisByBoneName[twist.name] = { key: "y", axis: new THREE.Vector3(0, 1, 0) };
  }
  for (const b of bonesList) addSingleBoneElbow(b);
}

// ひねり用の補助ボーンが無い、ふつうの前腕ボーン(LeftForearm等)にも、
// 「曲げる」(アームカール)と「ひねる」の2つの回転軸を用意する。
// ・ひねる軸: 前腕の骨の向き(肘→手)。ボーンの現在の向きに付いて回る
// ・曲げる軸: 前腕が体の前へ曲がる向きの軸(骨の向き×正面)。レスト姿勢を基準に固定し、
//   ひねった後でも曲がる向きが変わらないようにする
// 腕を下ろした姿勢のモデルでもTポーズのモデルでも、同じ求め方で正しい軸になる
// (体の左右軸をそのまま使うと、Tポーズでは左右軸=腕の向きなので、ひねる軸になってしまう)
function addSingleBoneElbow(b) {
  if (elbowPairByName[b.name] || !/forearm|elbow/i.test(b.name) || /twist/i.test(b.name)) return;
  const kids = b.children.filter((c) => c.isBone);
  const end = kids.find((c) => /hand|wrist/i.test(c.name)) || kids[0];
  if (!end) return;
  const dir = end.getWorldPosition(new THREE.Vector3()).sub(b.getWorldPosition(new THREE.Vector3()));
  if (dir.lengthSq() < 1e-10) return;
  dir.normalize();
  const forward = SIDE_AXIS_WORLD.clone().cross(new THREE.Vector3(0, 1, 0));
  const bendWorld = dir.clone().cross(forward);
  if (bendWorld.lengthSq() < 0.05) return; // 前腕が正面を向いている姿勢では決められない(従来の1軸のまま)
  const inv = b.getWorldQuaternion(new THREE.Quaternion()).invert();
  const twistAxis = dir.applyQuaternion(inv).normalize();
  const bendAxis = bendWorld.normalize().applyQuaternion(inv).normalize();
  const twistKey = snapToNearestAxis(twistAxis).key;
  const rest = bendAxis.clone();
  rest[twistKey] = 0; // リングの色(軸の名前)が、ひねる軸と重ならないようにする
  const bendKey = snapToNearestAxis(rest).key;
  elbowPairByName[b.name] = { bend: b, twist: b, single: true, bendAxis, twistAxis, bendKey, twistKey };
  elbowRestByName[b.name] = b.quaternion.clone();
}
// 曲げる軸の、親ボーンから見た向き(レスト姿勢を基準に固定)
function elbowBendAxisInParent(pair) {
  return pair.bendAxis.clone().applyQuaternion(elbowRestByName[pair.bend.name]);
}

// ---------- 選択中のボーンを操作する3軸回転ギズモ(スマートフォン向け) ----------
// 球体をドラッグして自由回転させる方式は廃止し、X/Y/Z軸ごとのリングを
// 個別にドラッグして、その軸だけを回転させる方式にした。リングは
// root(=GLTF書き出し対象)には含めず、scene直下に置くことで書き出し
// 結果に含まれないようにしている
//
// スマートフォンでの操作性のため、以下の工夫をしている:
// - 見た目のリングとは別に、はるかに太い非表示の当たり判定用トーラスを
//   同じ位置に重ねて用意し、指が細い線から多少ズレてもつかめるようにする
// - TOP/FRONT/LEFTの固定視点では、その視点から見て正面(操作しやすい)な
//   1軸だけを表示・操作可能にし、見えにくい(真横から見える線状の)軸は
//   そのビューでは表示しない。FREE CAMERAでは従来通り3軸とも有効
const RING_RADIUS = 0.17; // 以前(0.13)より大きくして視認性を上げた
const RING_TUBE = 0.016; // 見た目のリングの太さ(以前の0.011より太くした)
const HIT_TUBE = 0.075; // 当たり判定用(非表示)トーラスの太さ。見た目よりかなり太くして、指のズレを許容する

// Three.jsのレイヤー機能で「どのカメラにどのリングを見せるか」を切り替える。
// レイヤー0は全カメラが常に見ているデフォルト(ヒンジ関節の唯一の軸や
// ギズモの中心点など、常にどのビューでも見せたいものに使う)
const LAYER_RING_X = 1;
const LAYER_RING_Y = 2;
const LAYER_RING_Z = 3;
const LAYER_BY_AXIS_KEY = { x: LAYER_RING_X, y: LAYER_RING_Y, z: LAYER_RING_Z };

function makeRingPair(color) {
  const visual = new THREE.Mesh(
    new THREE.TorusGeometry(RING_RADIUS, RING_TUBE, 10, 56),
    new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95 })
  );
  const hitProxy = new THREE.Mesh(
    new THREE.TorusGeometry(RING_RADIUS, HIT_TUBE, 8, 32),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.visible = false; // 非表示だが、Three.jsのレイキャストは非表示オブジェクトにも反応するため当たり判定には使える
  const group = new THREE.Group();
  group.add(visual, hitProxy);
  return { group, visual, hitProxy };
}
const RING_COLOR = { x: 0xff5050, y: 0x55e06a, z: 0x4d9bff };
const ringX = makeRingPair(RING_COLOR.x);
const ringY = makeRingPair(RING_COLOR.y);
const ringZ = makeRingPair(RING_COLOR.z);
ringX.group.rotation.y = Math.PI / 2; // デフォルト(法線=ローカルZ)のトーラスを、法線がローカルXになるよう向ける
ringY.group.rotation.x = Math.PI / 2; // 法線がローカルYになるよう向ける
// ringZ はデフォルトのまま(法線=ローカルZ)
const RING_BASE_QUAT = { x: ringX.group.quaternion.clone(), y: ringY.group.quaternion.clone(), z: ringZ.group.quaternion.clone() };
const gizmoDot = new THREE.Mesh(
  new THREE.SphereGeometry(0.022, 10, 8),
  new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false })
);

const selectionGizmo = new THREE.Group();
selectionGizmo.add(ringX.group, ringY.group, ringZ.group, gizmoDot);
selectionGizmo.visible = false;
selectionGizmo.renderOrder = 999;
scene.add(selectionGizmo);

// ---------- 3Dカーソル(基準点)の表示 ----------
// 「3D空間上の基準点・目安」として視覚的に表示するだけのマーカー。
// 現時点では回転中心・移動基準・スナップ先などの機能は一切持たせず、
// ドラッグ移動・クリック移動・回転にも対応しない(見た目のみ)。
// ポーズ(ボーンの回転)やモデル全体のトランスフォーム(modelTransform)
// とは完全に独立した、ワールド座標系の値(cursorPosition)として管理する
const CURSOR_AXIS_LENGTH = 0.12; // ボーンの3軸ギズモ(半径0.17)より一回り控えめにし、目立ちすぎないようにしている
const CURSOR_AXIS_COLOR = { x: 0xff5050, y: 0x55e06a, z: 0x4d9bff }; // 既存の3軸ギズモ(X=赤,Y=緑,Z=青)と同じ配色にして、見た目の意味を揃えている

function makeCursorAxisMesh(color, axisVec) {
  // デフォルトでローカルY軸方向に伸びる細い円柱を作り、原点から
  // axisVec方向へ伸びる「軸」になるよう土台を原点に揃えてから向きを合わせる
  const geometry = new THREE.CylinderGeometry(0.004, 0.004, CURSOR_AXIS_LENGTH, 6);
  geometry.translate(0, CURSOR_AXIS_LENGTH / 2, 0);
  const material = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axisVec.clone().normalize());
  return mesh;
}

const cursorMarker = new THREE.Group();
cursorMarker.add(
  makeCursorAxisMesh(CURSOR_AXIS_COLOR.x, new THREE.Vector3(1, 0, 0)),
  makeCursorAxisMesh(CURSOR_AXIS_COLOR.y, new THREE.Vector3(0, 1, 0)),
  makeCursorAxisMesh(CURSOR_AXIS_COLOR.z, new THREE.Vector3(0, 0, 1))
);
const cursorDot = new THREE.Mesh(
  new THREE.SphereGeometry(0.012, 8, 6),
  new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.9 })
);
cursorMarker.add(cursorDot);
cursorMarker.renderOrder = 998; // ギズモ(999)よりわずかに手前にならないようにしつつ、通常のメッシュよりは手前に描く
scene.add(cursorMarker);

// 将来的な拡張(回転中心・移動基準点・スナップ先・ポーズ編集の基準点など)に
// 備えて、cursorPositionはモデルのRoot位置やボーン位置とは別の、独立した
// 単純な3D座標オブジェクトとして管理する。初期位置はワールド原点
let cursorPosition = { x: 0, y: 0, z: 0 };
function setCursorPosition(x, y, z) {
  cursorPosition = { x, y, z };
  cursorMarker.position.set(x, y, z);
}

const ringByAxisKey = { x: ringX, y: ringY, z: ringZ };
function ringLocalAxis(key) {
  return key === "x" ? new THREE.Vector3(1, 0, 0) : key === "y" ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
}

// 固定ビュー(TOP/FRONT/LEFT)それぞれで、正面から見えて操作しやすい軸
function easyAxisForView(viewKey) {
  if (viewKey === "top") return "y";
  if (viewKey === "front") return "z";
  if (viewKey === "left") return "x";
  return null; // free: 制限なし(3軸とも有効)
}

// 近寄ったときに回転リング・ボーンの印・IKのハンドルが画面をふさがないよう、ビューごとに小さくする。
// 距離1.2mより離れているとき、正投影ビューの拡大が3倍までのときは、大きさを変えない
const HANDLE_FULL_DISTANCE = 1.2, HANDLE_FULL_ZOOM = 3;
const _fitV = new THREE.Vector3(), _fitDir = new THREE.Vector3();
function handleFit(viewKey, worldPos) {
  const cam = camerasByKey[viewKey];
  if (cam.isOrthographicCamera) return Math.min(1, HANDLE_FULL_ZOOM / cam.zoom);
  const depth = _fitV.copy(worldPos).sub(cam.position).dot(cam.getWorldDirection(_fitDir));
  return THREE.MathUtils.clamp(depth / HANDLE_FULL_DISTANCE, 0.02, 1);
}
function fitHandlesToView(viewKey) { // 描画と当たり判定の直前に呼ぶ
  const fit = (o) => { o.scale.setScalar((o.userData.baseScale || 1) * handleFit(viewKey, o.position)); o.updateMatrixWorld(true); };
  if (selectionGizmo.visible) fit(selectionGizmo);
  if (boneDisplayGroup.visible) boneMarkers.forEach(fit);
  for (const n of IK_NAMES) if (isIK(n)) { const h = ikHandles[n]; [h.target, h.pole, h.hitT, h.hitP].forEach(fit); }
}

function updateGizmoTransform() {
  if (!selectedBone) {
    selectionGizmo.visible = false;
    return;
  }
  selectionGizmo.visible = true;
  selectedBone.getWorldPosition(selectionGizmo.position);
  selectedBone.getWorldQuaternion(selectionGizmo.quaternion);
  const pair = elbowPair(selectedBone);
  if (pair && pair.single) {
    // リングの面を、実際に回る軸に垂直に合わせる(曲げるリングは、ひねりの影響を受けない)
    const zAxis = new THREE.Vector3(0, 0, 1);
    const bendNow = elbowBendAxisInParent(pair).applyQuaternion(selectedBone.quaternion.clone().invert());
    ringByAxisKey[pair.bendKey].group.quaternion.setFromUnitVectors(zAxis, bendNow.normalize());
    ringByAxisKey[pair.twistKey].group.quaternion.setFromUnitVectors(zAxis, pair.twistAxis);
  }
}

// 選択したボーンが肘・膝(ヒンジ関節)かどうかで、表示する軸の本数を切り替える。
// 基本関節(3軸)の場合は、各軸リングを専用レイヤーに割り当てて、
// カメラ側のレイヤー設定でビューごとの表示を切り替えられるようにする。
// ヒンジ関節の場合は、唯一有効な軸をレイヤー0(全カメラ共通)に戻し、
// どのビューからでも常に操作できるようにする
function updateGizmoAxesForSelection() {
  const pair = elbowPair(selectedBone);
  const hinge = selectedBone ? hingeAxisByBoneName[selectedBone.name] : null;
  const twistKey = pair && pair.single ? pair.twistKey : "y";
  const bendKey = pair && pair.single ? pair.bendKey : "z";
  for (const key of ["x", "y", "z"]) {
    const ring = ringByAxisKey[key];
    ring.group.quaternion.copy(RING_BASE_QUAT[key]);
    const isHingeAxis = hinge && hinge.key === key;
    const layer = pair || hinge ? 0 : LAYER_BY_AXIS_KEY[key];
    ring.group.visible = pair ? key === bendKey || key === twistKey : hinge ? isHingeAxis : !!selectedBone;
    // Different radii keep the two orthogonal rings easy to select on a phone.
    ring.group.scale.setScalar(pair ? (key === twistKey ? 0.78 : 1.12) : 1);
    // レイヤーは各メッシュ自身に設定する必要がある(Three.jsでは親Groupの
    // layersは子に自動で伝播しないため、グループにセットするだけでは
    // カメラ側のレイヤー制限が効かない)
    ring.visual.layers.set(layer);
    ring.hitProxy.layers.set(layer);
    ring.visual.material.opacity = 0.95;
    ring.visual.scale.setScalar(1);
  }
}

// 現在のボーン・ビューで実際に操作可能なリングの一覧(ヒットテスト対象)。
// 基本関節(3軸)はビューごとに「正面から見える1軸」だけに絞り込み、
// ヒンジ関節はどのビューでも唯一の軸のみを返す
function activeGizmoRings(viewKey) {
  if (!selectedBone) return [];
  const pair = elbowPair(selectedBone);
  if (pair && pair.single) {
    const parentQ = pair.bend.parent.getWorldQuaternion(new THREE.Quaternion());
    return [
      { key: pair.bendKey, ring: ringByAxisKey[pair.bendKey], axisLocal: pair.bendAxis, axisWorld: elbowBendAxisInParent(pair).applyQuaternion(parentQ).normalize(), targetBone: pair.bend, pair, kind: "bend" },
      { key: pair.twistKey, ring: ringByAxisKey[pair.twistKey], axisLocal: pair.twistAxis, targetBone: pair.twist, pair, kind: "twist" },
    ];
  }
  if (pair) return [
    { key: "z", ring: ringZ, axisLocal: ringLocalAxis("z"), targetBone: pair.bend, pair, kind: "bend" },
    { key: "y", ring: ringY, axisLocal: ringLocalAxis("y"), targetBone: pair.twist, pair, kind: "twist" },
  ];
  const hinge = hingeAxisByBoneName[selectedBone.name];
  if (hinge) {
    return [{ key: hinge.key, ring: ringByAxisKey[hinge.key], axisLocal: ringLocalAxis(hinge.key) }];
  }
  const keys = viewKey === "free" || !viewKey ? ["x", "y", "z"] : [easyAxisForView(viewKey)].filter(Boolean);
  return keys.map((key) => ({ key, ring: ringByAxisKey[key], axisLocal: ringLocalAxis(key) }));
}

// ドラッグ中の軸を明確にハイライトし、同時に他の軸を薄く表示して
// 「ドラッグ中は他の軸を一時的に無効化している」ことを視覚的に示す
function setRingHighlight(activeKey, on) {
  for (const key of ["x", "y", "z"]) {
    const ring = ringByAxisKey[key];
    if (key === activeKey) {
      ring.visual.material.opacity = on ? 1 : 0.95;
      ring.visual.scale.setScalar(on ? 1.25 : 1);
    } else if (on) {
      ring.visual.material.opacity = 0.18;
    } else {
      ring.visual.material.opacity = 0.95;
    }
  }
}

const boneSelectEl = document.getElementById("boneSelect");
const selectedBoneLabelEl = document.getElementById("selectedBoneLabel");

function setSelectedBone(b) {
  // Selecting the twist helper also selects the anatomical elbow; both controls stay visible.
  const pair = elbowPair(b);
  if (pair) b = pair.bend;
  // IK MODEの手足の上腕・前腕(太もも・すね)はリングで直接回さず、IKターゲットを選ぶ
  const ikLimb = b ? ikLimbOfBone(b) : null;
  if (ikLimb && isIK(ikLimb)) {
    ikSelected = { limb: ikLimb, kind: "target" };
    statusEl.textContent = `${IK_LIMBS[ikLimb].label}はIK MODEです。オレンジのターゲットをドラッグしてください`;
    b = null;
  } else if (b) ikSelected = null;
  selectedBone = b;
  boneSelectEl.value = b ? b.name : "";
  selectedBoneLabelEl.textContent = b ? b.name : "なし";
  // ボーン選択中は、ギズモのリングをドラッグする操作を優先するため、
  // カメラのオービット(OrbitControls)は無効化しておく
  controls.enabled = !selectedBone;
  updateGizmoAxesForSelection();
  updateGizmoTransform(); // 次の描画フレームを待たず、選択直後にギズモの表示状態を反映する
}

boneSelectEl.addEventListener("change", () => {
  setSelectedBone(boneNameToBone[boneSelectEl.value] || null);
});

// ---------- [POSE]/[MOVE]モード切替(廃止: 上の「操作の仕分け」を参照) ----------


// ---------- タップでボーン選択・ドラッグでボーンを回転(FK) ----------
// 注意: Three.jsのSkinnedMeshの標準レイキャストは、ポーズ変更後の変形済み
// 形状ではなく「レストポーズ時点のジオメトリ」に対して判定されてしまうため、
// ポーズを変えた後にタップ判定がずれてしまう。これを避けるため、各ボーンの
// 子として追従する非表示の当たり判定用プロキシ球を用意し、そちらを
// レイキャスト対象にする(ボーンの現在のワールド変形に正しく追従する)
const PROXY_RADIUS = 0.075;
let boneHitProxies = [];

// ---------- モデル読み込み後のUI再構築(ドロップダウン・当たり判定・
// ヒンジ軸) ----------
// GLBインポート/ボクサーへの差し替えのたびに、現在のボーン一覧
// (allBones)に合わせてボーン選択ドロップダウン・タップ選択用の当たり
// 判定プロキシ・ヒンジ軸を作り直す。以前はこれらをモジュール最上位で
// 1回だけ実行していたが、モデルを差し替え可能にしたことで関数化した
// ---------- ボーン常時表示モード ----------
// ボーンを掴みやすく(タップしやすく)するためのモード。ONにすると、全ボーンの位置に
// 丸い印(選択中は金色で大きく)と、親子をつなぐ線を、モデルの内側でも見えるように
// 常に表示し、タップの当たり判定(目に見えない球)も少し広げる。
// 印と線はモデル(root)ではなくscene直下の専用グループに置き、毎フレームボーンの
// ワールド位置に追従させる。そのためGLBの書き出しデータには一切含まれない。
// ポーズ・キーフレーム・ボーン操作のロジックには影響しない
const BONE_DISPLAY_KEY = "motion-editor-duo.boneDisplay";
let boneDisplayOn = false;
try { boneDisplayOn = localStorage.getItem(BONE_DISPLAY_KEY) === "on"; } catch (e) { /* 保存できない環境ではOFFのまま */ }
// 印の大きさ(%)。設定メニューのスライダーで変え、端末に保存する。100が標準
const BONE_DOT_SIZE_KEY = "motion-editor-duo.boneDotSize";
const BONE_DOT_SIZE_MIN = 25, BONE_DOT_SIZE_MAX = 300, BONE_DOT_SIZE_DEFAULT = 100;
const cleanBoneDotSize = (v) => (Number.isFinite(v) && v > 0 ? THREE.MathUtils.clamp(v, BONE_DOT_SIZE_MIN, BONE_DOT_SIZE_MAX) : BONE_DOT_SIZE_DEFAULT);
let boneDotSize = BONE_DOT_SIZE_DEFAULT;
try { boneDotSize = cleanBoneDotSize(parseFloat(localStorage.getItem(BONE_DOT_SIZE_KEY))); } catch (e) { /* 標準のまま */ }
const BONE_HIT_SCALE_ON = 1.35; // ON中は当たり判定の球をこの倍率に広げる
// 近くにあるボーン同士の印が重なってタップしにくくならないよう、ON中だけ一部のボーンの
// 「印と当たり判定」の位置を、レスト姿勢でのワールド座標の方向にずらす(ボーン名で指定)。
//   Head: 真上(+Y)へ
//   Hips: 体の後方(-Z)へ(体の外に出てよい)。正面から見ると奥へ下げた分だけ画面上ではSpineに近づいて
//         しまうため、少しだけ下(-Y)にもずらして、どの向きからでもSpineと離れて見えるようにしている
// ボーン本来の位置(回転の中心)は変えないので、ポーズ・キーフレーム・既存モーション・
// GLBの書き出しには影響しない。ずらし量はボーンのローカル座標に直して持つため、
// ボーンが回転すると印も一緒について動く
const BONE_HANDLE_OFFSETS_WORLD = {
  Head: [0, 0.12, 0],
  Hips: [0, -0.07, -0.22],
};
let boneHandleOffsets = new Map(); // bone -> THREE.Vector3(ボーンのローカル座標)
const boneMarkerGeo = new THREE.SphereGeometry(1, 14, 10);
const boneMarkerMat = new THREE.MeshBasicMaterial({ color: 0x56c8ff, transparent: true, opacity: 0.88, depthTest: false, depthWrite: false });
const boneMarkerSelMat = new THREE.MeshBasicMaterial({ color: 0xffd24c, transparent: true, opacity: 1, depthTest: false, depthWrite: false });
const boneLineMat = new THREE.LineBasicMaterial({ color: 0x8fb8ff, transparent: true, opacity: 0.75, depthTest: false, depthWrite: false });
function createBoneDisplayGroup() {
  const g = new THREE.Group();
  g.name = "BoneDisplay";
  g.visible = false;
  scene.add(g);
  return g;
}
let boneDisplayGroup = createBoneDisplayGroup();
let boneMarkers = [];
let boneLines = null;
let boneLinePairs = [];
const boneTmpPos = new THREE.Vector3();
function rebuildBoneDisplay() {
  for (const m of boneMarkers) boneDisplayGroup.remove(m);
  boneMarkers = [];
  if (boneLines) { boneDisplayGroup.remove(boneLines); boneLines.geometry.dispose(); boneLines = null; }
  boneLinePairs = [];
  boneHandleOffsets = new Map();
  for (const b of allBones) {
    const w = BONE_HANDLE_OFFSETS_WORLD[b.name];
    if (!w) continue;
    b.updateWorldMatrix(true, false);
    const q = b.getWorldQuaternion(new THREE.Quaternion()).invert();
    boneHandleOffsets.set(b, new THREE.Vector3(w[0], w[1], w[2]).applyQuaternion(q));
  }
  for (const b of allBones) {
    const m = new THREE.Mesh(boneMarkerGeo, boneMarkerMat);
    m.renderOrder = 40;
    m.frustumCulled = false;
    m.userData.bone = b;
    boneDisplayGroup.add(m);
    boneMarkers.push(m);
    if (b.parent && b.parent.isBone) boneLinePairs.push([b.parent, b]);
  }
  if (boneLinePairs.length > 0) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(boneLinePairs.length * 6), 3));
    boneLines = new THREE.LineSegments(geo, boneLineMat);
    boneLines.renderOrder = 39;
    boneLines.frustumCulled = false;
    boneDisplayGroup.add(boneLines);
  }
  applyBoneHitScale();
}
function applyBoneHitScale() {
  for (const proxy of boneHitProxies) {
    proxy.scale.setScalar(boneDisplayOn ? BONE_HIT_SCALE_ON : 1);
    const off = boneHandleOffsets.get(proxy.userData.bone);
    if (off && boneDisplayOn) proxy.position.copy(off); else proxy.position.set(0, 0, 0);
  }
}
// ボーンの「印の位置」(ON中はずらし量を加えたワールド座標)。OFFのときはボーン本来の位置
function boneHandleWorldPosition(bone, out) {
  const off = boneHandleOffsets.get(bone);
  bone.updateWorldMatrix(true, false);
  if (off && boneDisplayOn) return out.copy(off).applyMatrix4(bone.matrixWorld);
  return out.setFromMatrixPosition(bone.matrixWorld);
}
// 描画のたびに、印と線をボーンの現在位置へ合わせ、選択中のボーンを強調する
function updateBoneDisplay() {
  boneDisplayGroup.visible = boneDisplayOn && boneMarkers.length > 0;
  if (!boneDisplayGroup.visible) return;
  for (const m of boneMarkers) {
    const b = m.userData.bone;
    boneHandleWorldPosition(b, boneTmpPos);
    m.position.copy(boneTmpPos);
    const selected = b === selectedBone;
    m.userData.baseScale = PROXY_RADIUS * (selected ? 0.31 : 0.2) * (boneDotSize / 100); // 大きさはfitHandlesToViewで決める
    m.material = selected ? boneMarkerSelMat : boneMarkerMat;
  }
  if (boneLines) {
    const arr = boneLines.geometry.attributes.position.array;
    let i = 0;
    for (const [p, c] of boneLinePairs) {
      boneHandleWorldPosition(p, boneTmpPos); arr[i++] = boneTmpPos.x; arr[i++] = boneTmpPos.y; arr[i++] = boneTmpPos.z;
      boneHandleWorldPosition(c, boneTmpPos); arr[i++] = boneTmpPos.x; arr[i++] = boneTmpPos.y; arr[i++] = boneTmpPos.z;
    }
    boneLines.geometry.attributes.position.needsUpdate = true;
  }
}
const boneModeBtn = document.getElementById("boneModeBtn");
function setBoneDisplay(on) {
  boneDisplayOn = !!on;
  try { localStorage.setItem(BONE_DISPLAY_KEY, boneDisplayOn ? "on" : "off"); } catch (e) { /* 保存できなくても動作には影響しない */ }
  boneModeBtn.setAttribute("aria-pressed", String(boneDisplayOn));
  forEachActor(applyBoneHitScale);
  updateBoneDisplay();
}
boneModeBtn.setAttribute("aria-pressed", String(boneDisplayOn));
boneModeBtn.addEventListener("click", () => setBoneDisplay(!boneDisplayOn));

function rebuildBoneSelect() {
  boneSelectEl.innerHTML = "";
  const emptyOpt = document.createElement("option");
  emptyOpt.value = "";
  emptyOpt.textContent = "(ボーン未選択)";
  boneSelectEl.appendChild(emptyOpt);
  for (const b of allBones) {
    const opt = document.createElement("option");
    opt.value = b.name;
    opt.textContent = b.name;
    boneSelectEl.appendChild(opt);
  }
}
function rebuildSkeletonAndUI(bonesList) {
  allBones = bonesList;
  skeleton = allBones.length > 0 ? new THREE.Skeleton(allBones) : null;
  boneNameToBone = Object.fromEntries(allBones.map((b) => [b.name, b]));

  rebuildBoneSelect();

  for (const proxy of boneHitProxies) {
    if (proxy.parent) proxy.parent.remove(proxy);
    proxy.geometry.dispose();
  }
  boneHitProxies = [];
  for (const b of allBones) {
    const proxy = new THREE.Mesh(new THREE.SphereGeometry(PROXY_RADIUS, 8, 6));
    proxy.visible = false;
    proxy.userData.bone = b;
    b.add(proxy);
    boneHitProxies.push(proxy);
  }

  recomputeHingeAndSideAxis(allBones);
  rebuildBoneDisplay();
  setSelectedBone(null);
  refreshMorphUI();
  if (typeof ikOnModelChanged === "function") ikOnModelChanged();
}

// ---------- IK / FK 切り替え(腕・脚の2ボーンIK) ----------
// 既存のボーン階層・回転方式(各ボーンのローカルquaternion)はそのまま使い、IKは
// 「ターゲット位置から2本のボーンの回転を計算して、ボーンのquaternionへ書き込む」処理として
// FKの直接操作(ギズモのリング)とは別に実装する。
// ・ターゲット・ポール(肘/膝の向き)・手首/足首の向きは、root(モデル)のローカル座標で持つ
//   (モデル全体の移動やGround Constraintの補正に一緒について動く。Hipsなどの回転には動かない)
// ・FK→IK: 今のポーズから手首/足首の位置・向きと肘/膝の曲がる向きを読み取ってターゲットを置く(ポーズは変えない)
// ・IK→FK: IKの計算結果は常にボーンのquaternionへ書き込まれているので、そのままFKの値になる
// ・キーフレームには従来のpose(全ボーンの回転)に加えて、IKの手足のターゲット(ik)も保存する
const IK_LIMBS = {
  LeftArm: { label: "左腕", sub: "肩→肘→手首", bones: ["LeftUpperArm", "LeftForearm", "LeftHand"], pole0: [0, 0, -1], flex: -1 },
  RightArm: { label: "右腕", sub: "肩→肘→手首", bones: ["RightUpperArm", "RightForearm", "RightHand"], pole0: [0, 0, -1], flex: -1 },
  LeftLeg: { label: "左脚", sub: "股関節→膝→足首", bones: ["LeftUpperLeg", "LeftLowerLeg", "LeftFoot"], pole0: [0, 0, 1], flex: 1 },
  RightLeg: { label: "右脚", sub: "股関節→膝→足首", bones: ["RightUpperLeg", "RightLowerLeg", "RightFoot"], pole0: [0, 0, 1], flex: 1 },
};
// flex: 肘・膝が自然に曲がる向き(ヒンジ軸まわりの回転の符号)。このアプリでは前腕は-X、すねは+Xに回すと自然に曲がる
const IK_NAMES = Object.keys(IK_LIMBS);
// ヒンジ(肘・膝)の今の曲げ角(ヒンジ軸まわり、ラジアン)
function ikHingeAngle(B, axisLocal) {
  const q = B.quaternion;
  return 2 * Math.atan2(q.x * axisLocal.x + q.y * axisLocal.y + q.z * axisLocal.z, q.w);
}
let ikState; // limb -> { mode:"FK"|"IK", target:Vector3, rot:Quaternion, pole:Vector3 }
// 位置(target・pole)と回転(rot・wrist)は別々に持つ。
// rot: 手首/足首のボーンのワールド向き(root基準)。wrist: 手のボーンのローカル回転(=前腕に対する手首の角度)
function createIkState() {
  return Object.fromEntries(IK_NAMES.map((n) => [n, { mode: "FK", target: new THREE.Vector3(), rot: new THREE.Quaternion(), wrist: new THREE.Quaternion(), pole: new THREE.Vector3(...IK_LIMBS[n].pole0) }]));
}
ikState = createIkState();
// 手首の回転の決め方。腕は既定で「前腕に追従」: 手首の角度(wrist)を保つので、ターゲットを上げると手先も一緒に持ち上がる。
// OFFにすると従来どおり手のワールドの向き(rot)を固定する。脚は常に足首のワールドの向きを固定(足裏を保つ)
const IK_WRIST_STORE_KEY = "motion-editor-duo.ikWristFollow";
let ikWristFollow = true;
try { const v = localStorage.getItem(IK_WRIST_STORE_KEY); if (v !== null) ikWristFollow = v === "1"; } catch (e) {}
function ikFollowsWrist(limb) { return ikWristFollow && limb.endsWith("Arm"); }
let ikSelected = null; // { limb, kind:"target"|"pole" }
let ikDrag = null;

// 腕のボーン名が違うモデル(Mixamo・Unreal風の命名など)でも腕のIKを使えるよう、名前の候補から探す。
// このアプリの名前(LeftUpperArm等)があればそれを優先するので、既存のモデルの動作は変わらない。脚は従来どおり
const IK_ARM_NAME_CANDIDATES = {
  UpperArm: [/^(mixamorig[:_]?)?{S}(upper)?arm$/i, /^upperarm[_.]?{s}$/i, /^{s}[_.]?upperarm$/i, /^upper_arm[_.]{s}$/i],
  Forearm: [/^(mixamorig[:_]?)?{S}fore_?arm$/i, /^(lower|fore)_?arm[_.]?{s}$/i, /^{s}[_.]?(lower|fore)_?arm$/i, /^{S}lowerarm$/i],
  Hand: [/^(mixamorig[:_]?)?{S}hand$/i, /^hand[_.]?{s}$/i, /^{s}[_.]?hand$/i],
};
function ikResolveBone(name) {
  if (boneNameToBone[name]) return boneNameToBone[name];
  const m = /^(Left|Right)(UpperArm|Forearm|Hand)$/.exec(name);
  if (!m) return null;
  const S = m[1], sh = S[0].toLowerCase();
  for (const re of IK_ARM_NAME_CANDIDATES[m[2]]) {
    const r = new RegExp(re.source.replaceAll("{S}", S).replaceAll("{s}", `(${sh}|${S.toLowerCase()})`), "i");
    const b = allBones.find((x) => r.test(x.name));
    if (b) return b;
  }
  return null;
}
function ikChain(limb) {
  const bs = IK_LIMBS[limb].bones.map((n) => ikResolveBone(n));
  if (bs.some((b) => !b) || bs[1].parent !== bs[0] || bs[2].parent !== bs[1]) return null;
  return bs;
}
function ikAvailable(limb) { return !!ikChain(limb); }
function isIK(limb) { return ikState[limb].mode === "IK" && ikAvailable(limb); }
function ikLimbOfBone(b) { // 上腕・前腕(太もも・すね)なら、その手足の名前
  if (!b) return null;
  for (const n of IK_NAMES) { const ch = ikChain(n); if (ch && (ch[0] === b || ch[1] === b)) return n; }
  return null;
}
function ikLimbOfEndBone(b) {
  if (!b) return null;
  for (const n of IK_NAMES) { const ch = ikChain(n); if (ch && ch[2] === b) return n; }
  return null;
}
const _ikQ = new THREE.Quaternion(), _ikQ2 = new THREE.Quaternion();
function rootWorldQuat(out) { return root.getWorldQuaternion(out); }

// 今のポーズからターゲット・向き・ポールを読み取る(FK→IK、およびポーズを外から変えたとき)
function ikSyncFromPose(limb) {
  const ch = ikChain(limb);
  if (!ch) return;
  modelTransform.updateMatrixWorld(true);
  const [A, B, C] = ch, st = ikState[limb];
  const pa = A.getWorldPosition(new THREE.Vector3()), pb = B.getWorldPosition(new THREE.Vector3()), pc = C.getWorldPosition(new THREE.Vector3());
  st.target.copy(root.worldToLocal(pc.clone()));
  const rq = rootWorldQuat(new THREE.Quaternion());
  st.rot.copy(rq.clone().invert().multiply(C.getWorldQuaternion(new THREE.Quaternion())));
  st.wrist.copy(C.quaternion);
  // ポール: 肘/膝が、肩→手首(股関節→足首)の線からどちらへ出ているか。ほぼまっすぐなら既定の向き(肘は後ろ・膝は前)
  const d = pc.clone().sub(pa).normalize();
  const u = pb.clone().sub(pa);
  u.addScaledVector(d, -u.dot(d));
  // (約10°以上曲がっているときだけ今の曲がる向きを使う。ほぼまっすぐなときは、わずかな逆向きの曲がりで
  //  肘・膝が反対へ折れないよう、既定の向きを使う)
  const hinge = hingeAxisByBoneName[B.name];
  const flexed = !hinge || ikHingeAngle(B, hinge.axis) * IK_LIMBS[limb].flex > THREE.MathUtils.degToRad(10);
  if (flexed && u.length() > 0.17 * pb.distanceTo(pa)) st.pole.copy(u.normalize().applyQuaternion(rq.clone().invert()));
  else st.pole.set(...IK_LIMBS[limb].pole0);
}
function ikSyncAllFromPose() { for (const n of IK_NAMES) if (isIK(n)) ikSyncFromPose(n); }

// 2ボーンIK: 1本目(上腕/太もも)を回して肘/膝を目標の位置へ、2本目(前腕/すね)はヒンジ軸まわりだけに回す。
// 手首・足首のボーンが曲げる平面から少しずれているモデルでも誤差が残らないよう、数回くり返して収束させる
// eff(省略可): { off: 手のボーンのローカル座標の点, target: ワールド座標 } を渡すと、手首ではなく
// その点(手の少し先=表示用の■)を target へ合わせる(手首の角度を保つ腕で、■をドラッグするとき)
function ikSolve(limb, forceWorldRot, eff) {
  const follow = ikFollowsWrist(limb) && !forceWorldRot;
  for (let it = 0; it < 30; it++) if (ikSolveOnce(limb, follow, follow ? eff : null) < 1e-5) break;
  const ch = ikChain(limb), st = ikState[limb];
  if (!ch) return;
  // 回転の結果をもう一方の表現にも反映(手首の角度 ⇔ 手のワールドの向き)
  if (follow) st.rot.copy(rootWorldQuat(new THREE.Quaternion()).invert().multiply(ch[2].getWorldQuaternion(new THREE.Quaternion())));
  else st.wrist.copy(ch[2].quaternion);
}
function ikSolveOnce(limb, follow, eff) {
  const ch = ikChain(limb);
  if (!ch) return 0;
  const [A, B, C] = ch, st = ikState[limb];
  if (follow) C.quaternion.copy(st.wrist); // 手首の角度を先に決める(手は前腕に対して固定)
  A.parent.updateWorldMatrix(true, false);
  A.updateWorldMatrix(false, true);
  // 合わせる点(エンドエフェクター): 通常は手首/足首、effがあれば手の少し先の点
  const endW = () => (eff ? C.localToWorld(eff.off.clone()) : C.getWorldPosition(new THREE.Vector3()));
  const pa = A.getWorldPosition(new THREE.Vector3()), pb = B.getWorldPosition(new THREE.Vector3()), pc = endW();
  const l1 = pb.distanceTo(pa), l2 = pc.distanceTo(pb);
  if (l1 < 1e-6 || l2 < 1e-6) return 0;
  const rq = rootWorldQuat(new THREE.Quaternion());
  const T = eff ? eff.target.clone() : root.localToWorld(st.target.clone());
  const toT = T.clone().sub(pa);
  let dist = toT.length();
  const dir = dist > 1e-8 ? toT.divideScalar(dist) : pc.clone().sub(pa).normalize();
  // 届かない位置は、届く範囲のいちばん近い位置へ制限する
  dist = THREE.MathUtils.clamp(dist, Math.abs(l1 - l2) * 1.001 + 1e-6, (l1 + l2) * 0.9999);
  const Tc = pa.clone().addScaledVector(dir, dist);
  const poleW = st.pole.clone().applyQuaternion(rq);
  const u = poleW.addScaledVector(dir, -poleW.dot(dir));
  if (u.lengthSq() < 1e-10) { u.copy(pb).sub(pa).addScaledVector(dir, -pb.clone().sub(pa).dot(dir)); }
  if (u.lengthSq() < 1e-10) u.set(0, 0, 1).addScaledVector(dir, -dir.z);
  u.normalize();
  const cosA = THREE.MathUtils.clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  const mid = pa.clone().addScaledVector(dir, l1 * cosA).addScaledVector(u, l1 * Math.sqrt(1 - cosA * cosA));

  // 1本目: 骨の向きを肘/膝の目標へ、肘/膝のヒンジ軸を曲げる平面の法線へそろえる回転
  const hinge = hingeAxisByBoneName[B.name];
  const v1 = pb.clone().sub(pa).normalize(), v1n = mid.clone().sub(pa).normalize();
  let n2 = v1n.clone().cross(Tc.clone().sub(mid));
  if (n2.lengthSq() < 1e-12) n2 = v1n.clone().cross(u);
  n2.normalize();
  let R;
  const h = hinge ? hinge.axis.clone().applyQuaternion(B.getWorldQuaternion(new THREE.Quaternion())) : null;
  const hp = h ? h.addScaledVector(v1, -h.dot(v1)) : null;
  if (hp && hp.lengthSq() > 1e-8) {
    hp.normalize();
    if (hp.dot(n2) < 0) n2.negate(); // ねじれが最小になる向き(反転を防ぐ)
    const F0 = new THREE.Matrix4().makeBasis(v1, hp, v1.clone().cross(hp));
    const F1 = new THREE.Matrix4().makeBasis(v1n, n2, v1n.clone().cross(n2));
    R = new THREE.Quaternion().setFromRotationMatrix(F1).multiply(new THREE.Quaternion().setFromRotationMatrix(F0).invert());
  } else {
    R = new THREE.Quaternion().setFromUnitVectors(v1, v1n);
  }
  const parentA = A.parent.getWorldQuaternion(new THREE.Quaternion());
  const aWorld = R.multiply(A.getWorldQuaternion(new THREE.Quaternion()));
  A.quaternion.copy(parentA.clone().invert().multiply(aWorld));
  A.updateWorldMatrix(false, true);

  // 2本目: ヒンジ軸まわりだけに回して手首/足首を目標へ
  const pb2 = B.getWorldPosition(new THREE.Vector3()), pc2 = endW();
  const bq = B.getWorldQuaternion(new THREE.Quaternion());
  const axisLocal = hinge ? hinge.axis.clone() : n2.clone().applyQuaternion(bq.clone().invert()).normalize();
  const axisW = axisLocal.clone().applyQuaternion(bq).normalize();
  const c = pc2.clone().sub(pb2), e = Tc.clone().sub(pb2);
  c.addScaledVector(axisW, -c.dot(axisW)); e.addScaledVector(axisW, -e.dot(axisW));
  if (c.lengthSq() > 1e-12 && e.lengthSq() > 1e-12) {
    let ang = Math.atan2(c.clone().cross(e).dot(axisW), c.dot(e));
    // 肩(股関節)から手首(足首)までの距離がちょうど目標までの距離になるヒンジ角を解析的に求め、
    // 上の角度に近いほうの解を使う(手首・足首が曲げる平面から少しずれていても距離が合う)
    const w = pb2.clone().sub(pa), c0 = pc2.clone().sub(pb2);
    const cPar = axisW.clone().multiplyScalar(c0.dot(axisW)), cPerp = c0.clone().sub(cPar);
    const ka = 2 * w.dot(cPerp), kb = 2 * w.dot(axisW.clone().cross(cPerp));
    const kr = dist * dist - w.lengthSq() - c0.lengthSq() - 2 * w.dot(cPar);
    const amp = Math.hypot(ka, kb);
    if (amp > 1e-12) {
      const base = Math.atan2(kb, ka), dl = Math.acos(THREE.MathUtils.clamp(kr / amp, -1, 1));
      const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));
      const c1 = wrap(base + dl), c2 = wrap(base - dl);
      // 肘・膝が逆向き(反対側)に折れる解は選ばない。どちらも自然な向きなら近いほう
      const cur = hinge ? ikHingeAngle(B, axisLocal) : 0, fx = IK_LIMBS[limb].flex;
      const natural = (x) => !hinge || (cur + x) * fx >= -1e-3;
      const n1 = natural(c1), n2b = natural(c2);
      if (n1 !== n2b) ang = n1 ? c1 : c2;
      else ang = Math.abs(wrap(c1 - ang)) <= Math.abs(wrap(c2 - ang)) ? c1 : c2;
    }
    B.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(axisLocal, ang));
    B.updateWorldMatrix(false, true);
  }
  // 手首/足首: ターゲットの向き(root基準)を保つ
  // 仕上げ: 1本目を最小の回転で回して、手首/足首を目標の方向へ合わせる
  const pc3 = endW();
  const va = pc3.clone().sub(pa), vt = Tc.clone().sub(pa);
  if (va.lengthSq() > 1e-12 && vt.lengthSq() > 1e-12) {
    const Rf = new THREE.Quaternion().setFromUnitVectors(va.normalize(), vt.normalize());
    const aW = Rf.multiply(A.getWorldQuaternion(new THREE.Quaternion()));
    A.quaternion.copy(A.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(aW));
    A.updateWorldMatrix(false, true);
  }
  if (follow) C.quaternion.copy(st.wrist); // 手首の角度を保つ(前腕と一緒に手先も動く)
  else C.quaternion.copy(B.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(rq.clone().multiply(st.rot)));
  C.updateWorldMatrix(false, true);
  return endW().distanceTo(Tc);
}

// 毎フレーム: IKの手足を解く(ずれていなければ何もしない。Hipsや胸を回しても手足の先が止まる)
function ikUpdate() {
  let any = false;
  for (const n of IK_NAMES) {
    if (!isIK(n)) continue;
    any = true;
    const [, , C] = ikChain(n);
    // IK中に手首/足首をリングで回しているときは、その向きをターゲットの向きとして取り込む
    if (curActor === activeActor && activeRingDrag && selectedBone === C) {
      modelTransform.updateMatrixWorld(true);
      ikState[n].rot.copy(rootWorldQuat(_ikQ).invert().multiply(C.getWorldQuaternion(_ikQ2)));
      ikState[n].wrist.copy(C.quaternion);
      continue;
    }
    modelTransform.updateMatrixWorld(true);
    const pc = C.getWorldPosition(new THREE.Vector3());
    const T = root.localToWorld(ikState[n].target.clone());
    const rotOff = ikFollowsWrist(n)
      ? 1 - Math.abs(C.quaternion.dot(ikState[n].wrist))
      : 1 - Math.abs(C.getWorldQuaternion(_ikQ2).dot(rootWorldQuat(_ikQ).multiply(ikState[n].rot)));
    if (pc.distanceTo(T) > 1e-5 || rotOff > 1e-7) ikSolve(n);
  }
  return any;
}

// ---------- IKターゲット・ポールの表示とドラッグ ----------
const ikHandleGroup = new THREE.Group();
ikHandleGroup.renderOrder = 998;
scene.add(ikHandleGroup);
const IK_TARGET_COLOR = 0xff9a2e, IK_POLE_COLOR = 0xc77dff, IK_SEL_COLOR = 0xffe14d;
const ikHandles = {}; // limb -> { target, pole, line, hitT, hitP }
function ikMakeMat(color) { return new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false }); }
for (const n of IK_NAMES) {
  const target = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), ikMakeMat(IK_TARGET_COLOR));
  const tEdges = new THREE.LineSegments(new THREE.EdgesGeometry(target.geometry), new THREE.LineBasicMaterial({ color: 0x3a1c00, depthTest: false }));
  target.add(tEdges);
  const pole = new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 10), ikMakeMat(IK_POLE_COLOR));
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineDashedMaterial({ color: IK_POLE_COLOR, dashSize: 0.02, gapSize: 0.015, depthTest: false, transparent: true, opacity: 0.8 }));
  const hitT = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6)); hitT.visible = false;
  const hitP = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6)); hitP.visible = false;
  hitT.userData.ik = { limb: n, kind: "target" }; hitP.userData.ik = { limb: n, kind: "pole" };
  for (const o of [target, tEdges, pole, line]) o.renderOrder = 998;
  ikHandleGroup.add(target, pole, line, hitT, hitP);
  ikHandles[n] = { target, pole, line, hitT, hitP };
}
function ikPolePosition(limb, out) {
  const [A, B, C] = ikChain(limb);
  const pa = A.getWorldPosition(new THREE.Vector3()), pb = B.getWorldPosition(new THREE.Vector3()), pc = C.getWorldPosition(new THREE.Vector3());
  const len = pa.distanceTo(pb) + pb.distanceTo(pc);
  return out.copy(pb).addScaledVector(ikState[limb].pole.clone().applyQuaternion(rootWorldQuat(_ikQ)).normalize(), len * 0.45);
}
// ---------- 腕のIKターゲットの表示位置(手の少し先) ----------
// IKの計算に使うターゲット(ikState.target)は手首(手のボーンの位置)のまま。画面に出す操作用の■だけを、
// 手のボーンの向きに合わせて「手首→指先」の方向へずらして表示する(脚は従来どおり足首に表示)。
// ずらす向きと長さは、モデルごとに手のメッシュ(手のボーンに付いた頂点)から自動で求める
const IK_HAND_STORE_KEY = "motion-editor-duo.ikHand";
const IK_HAND_DEFAULTS = { auto: true, ratio: 1.15, meters: 0.1 };
const ikHandSettings = { ...IK_HAND_DEFAULTS };
try { Object.assign(ikHandSettings, JSON.parse(localStorage.getItem(IK_HAND_STORE_KEY) || "{}")); } catch (e) {}
function saveIkHandSettings() { try { localStorage.setItem(IK_HAND_STORE_KEY, JSON.stringify(ikHandSettings)); } catch (e) {} }
let ikHandGeom = {}; // limb -> { dirLocal: Vector3(手のボーンのローカル座標・単位), lenLocal: 手首→指先の長さ(ローカル単位), chainDirLocal, auto: メッシュから求めたか }
// 手のボーン(とその子)に付いた頂点を、バインド時の手のボーンのローカル座標で集める
function ikHandVerticesLocal(C) {
  const out = [];
  const set = new Set();
  C.traverse((o) => { if (o.isBone) set.add(o); });
  for (const mesh of allMeshes) {
    if (!mesh.isSkinnedMesh || !mesh.skeleton) continue;
    const g = mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, pos = g.attributes.position;
    if (!si || !sw || !pos) continue;
    const ci = mesh.skeleton.bones.indexOf(C);
    if (ci < 0) continue;
    const idx = new Set(mesh.skeleton.bones.map((b, i) => (set.has(b) ? i : -1)).filter((i) => i >= 0));
    const inv = mesh.skeleton.boneInverses[ci];
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      let w = 0;
      for (let k = 0; k < 4; k++) if (idx.has(si.getComponent(i, k))) w += sw.getComponent(i, k);
      if (w <= 0.5) continue;
      out.push(v.fromBufferAttribute(pos, i).applyMatrix4(mesh.bindMatrix).applyMatrix4(inv).clone());
    }
  }
  return out;
}
function ikComputeHandGeom(limb) {
  const ch = ikChain(limb);
  if (!ch) return null;
  const [, B, C] = ch;
  // 前腕の向き(手のボーンのローカル座標): 肘→手首の方向。メッシュから求められないときに使う
  const chainDirLocal = C.position.lengthSq() > 1e-12 ? C.position.clone().applyQuaternion(C.quaternion.clone().invert()) : new THREE.Vector3(0, -1, 0);
  // ↑C.positionは前腕のローカル座標。手のボーンの回転を打ち消して手のローカル座標の向きにする(レストポーズの向き)
  chainDirLocal.normalize();
  const verts = ikHandVerticesLocal(C);
  let dirLocal = chainDirLocal.clone(), lenLocal = C.position.length() * 0.35, auto = false;
  if (verts.length >= 8) {
    // 手首から遠い15%の頂点の重心の方向 = 手の向き。その方向にいちばん遠い頂点までの距離 = 手首→指先
    const d = verts.map((v) => v.length());
    const order = d.map((_, i) => i).sort((a, b) => d[b] - d[a]);
    const nFar = Math.max(3, Math.floor(verts.length * 0.15));
    const far = new THREE.Vector3();
    for (let i = 0; i < nFar; i++) far.add(verts[order[i]]);
    far.multiplyScalar(1 / nFar);
    if (far.lengthSq() > 1e-12) {
      dirLocal = far.normalize();
      lenLocal = Math.max(...verts.map((v) => v.dot(dirLocal)));
      auto = lenLocal > 1e-6;
      if (!auto) { dirLocal = chainDirLocal.clone(); lenLocal = C.position.length() * 0.35; }
    }
  }
  return { dirLocal, lenLocal, chainDirLocal, auto };
}
// 表示用の■の、手首(IK計算用ターゲット)からのずれ(手のボーンのローカル座標)
function ikHandDisplayOffsetLocal(limb, out) {
  out.set(0, 0, 0);
  if (!limb.endsWith("Arm")) return out;
  if (!ikHandGeom[limb]) ikHandGeom[limb] = ikComputeHandGeom(limb);
  const g = ikHandGeom[limb];
  if (!g) return out;
  if (ikHandSettings.auto) return out.copy(g.dirLocal).multiplyScalar(g.lenLocal * ikHandSettings.ratio);
  // 自動調整OFF: 前腕の延長方向へ、指定した長さ(m、ワールド)だけずらす
  const C = ikChain(limb)[2];
  const sc = C.getWorldScale(new THREE.Vector3());
  return out.copy(g.chainDirLocal).multiplyScalar(ikHandSettings.meters / Math.max(1e-6, (sc.x + sc.y + sc.z) / 3));
}
// 表示用の■のワールド位置: IK計算用ターゲット(手首)の位置・向きに、ずれを足す
function ikDisplayTargetWorld(limb, out) {
  const st = ikState[limb];
  const T = root.localToWorld(st.target.clone());
  const off = ikHandDisplayOffsetLocal(limb, new THREE.Vector3());
  if (off.lengthSq() === 0) return out.copy(T);
  const C = ikChain(limb)[2];
  off.multiply(C.getWorldScale(new THREE.Vector3())).applyQuaternion(rootWorldQuat(_ikQ).multiply(st.rot));
  return out.copy(T).add(off);
}

function ikUpdateHandles() {
  for (const n of IK_NAMES) {
    const h = ikHandles[n], on = isIK(n);
    for (const o of [h.target, h.pole, h.line, h.hitT, h.hitP]) o.visible = false;
    if (!on) continue;
    h.target.visible = h.pole.visible = h.line.visible = true;
    const T = ikDisplayTargetWorld(n, new THREE.Vector3()); // 腕は手の少し先、脚は足首
    h.target.position.copy(T); h.hitT.position.copy(T);
    h.target.quaternion.copy(rootWorldQuat(_ikQ).multiply(ikState[n].rot));
    const P = ikPolePosition(n, new THREE.Vector3());
    h.pole.position.copy(P); h.hitP.position.copy(P);
    const mid = ikChain(n)[1].getWorldPosition(new THREE.Vector3());
    h.line.geometry.setFromPoints([mid, P]); h.line.computeLineDistances();
    const selT = ikSelected && ikSelected.limb === n && ikSelected.kind === "target";
    const selP = ikSelected && ikSelected.limb === n && ikSelected.kind === "pole";
    h.target.material.color.setHex(selT ? IK_SEL_COLOR : IK_TARGET_COLOR); h.target.userData.baseScale = selT ? 1.25 : 1; // 大きさはfitHandlesToViewで決める
    h.pole.material.color.setHex(selP ? IK_SEL_COLOR : IK_POLE_COLOR); h.pole.userData.baseScale = selP ? 1.3 : 1;
  }
}
function ikPickHandle(clientX, clientY) {
  const hits = IK_NAMES.filter(isIK).flatMap((n) => [ikHandles[n].hitT, ikHandles[n].hitP]);
  if (hits.length === 0) return null;
  setRaycasterFromClient(clientX, clientY, viewAt(clientX, clientY));
  fitHandlesToView(viewAt(clientX, clientY));
  const res = raycaster.intersectObjects(hits, false);
  if (res.length === 0) return null;
  // レイにいちばん近いハンドル(重なっているとき、見えている中心を狙ったほうを選ぶ)
  let best = null, bestD = Infinity;
  for (const r of res) { const d = raycaster.ray.distanceToPoint(r.object.position); if (d < bestD) { bestD = d; best = r.object.userData.ik; } }
  return best;
}
function ikChainPose(limb) { return ikChain(limb).map((b) => b.quaternion.toArray()); }
function ikPointerDown(evt) {
  const hit = ikPickHandle(evt.clientX, evt.clientY);
  if (!hit) return false;
  modelTransform.updateMatrixWorld(true);
  const h = ikHandles[hit.limb];
  const startWorld = (hit.kind === "target" ? h.target : h.pole).position.clone();
  const st = ikState[hit.limb];
  // 表示用の■と、IK計算用ターゲット(手首)とのずれ。ドラッグ中はこのずれを保ったまま手首のターゲットを動かす
  const displayOffset = hit.kind === "target" ? startWorld.clone().sub(root.localToWorld(st.target.clone())) : new THREE.Vector3();
  ikDrag = {
    ...hit, key: viewAt(evt.clientX, evt.clientY), startX: evt.clientX, startY: evt.clientY, startWorld, displayOffset, moved: false,
    before: { target: st.target.toArray(), rot: st.rot.toArray(), wrist: st.wrist.toArray(), pole: st.pole.toArray(), chain: ikChainPose(hit.limb) },
  };
  ikSelected = { limb: hit.limb, kind: hit.kind };
  if (selectedBone) setSelectedBone(null);
  controls.enabled = false;
  statusEl.textContent = `${IK_LIMBS[hit.limb].label}の${hit.kind === "target" ? "IKターゲット" : "ポール(肘・膝の向き)"}をドラッグで移動`;
  return true;
}
function ikPointerMove(evt) {
  if (!ikDrag) return;
  if (!ikDrag.moved && Math.hypot(evt.clientX - ikDrag.startX, evt.clientY - ikDrag.startY) < DRAG_THRESHOLD_PX) return;
  ikDrag.moved = true;
  const p = ikDrag.startWorld.clone().add(screenDeltaToWorld(ikDrag.key, evt.clientX - ikDrag.startX, evt.clientY - ikDrag.startY, ikDrag.startWorld));
  const st = ikState[ikDrag.limb];
  modelTransform.updateMatrixWorld(true);
  const [A, B, C] = ikChain(ikDrag.limb);
  const pa = A.getWorldPosition(new THREE.Vector3());
  if (ikDrag.kind === "target") {
    if (ikFollowsWrist(ikDrag.limb)) {
      // 手首の角度を保つ腕: 手の少し先の点(表示用の■)そのものを指の位置へ合わせるIKを解き、
      // その結果の手首の位置をIK計算用ターゲットとして保存する(届かないときは届く範囲で■に近い位置)
      ikSolve(ikDrag.limb, false, { off: ikHandDisplayOffsetLocal(ikDrag.limb, new THREE.Vector3()), target: p });
      C.updateWorldMatrix(true, false);
      st.target.copy(root.worldToLocal(C.getWorldPosition(new THREE.Vector3())));
      return;
    }
    p.sub(ikDrag.displayOffset); // 表示用の■の位置 → IK計算用ターゲット(手首)の位置
    // 届かない位置へは動かさない(届く範囲のいちばん近い位置に制限)
    const l = pa.distanceTo(B.getWorldPosition(new THREE.Vector3())) + B.getWorldPosition(new THREE.Vector3()).distanceTo(C.getWorldPosition(new THREE.Vector3()));
    const v = p.clone().sub(pa);
    if (v.length() > l * 0.9999) p.copy(pa).addScaledVector(v.normalize(), l * 0.9999);
    st.target.copy(root.worldToLocal(p));
  } else {
    const T = root.localToWorld(st.target.clone());
    const d = T.sub(pa).normalize();
    const u = p.sub(pa);
    u.addScaledVector(d, -u.dot(d));
    if (u.lengthSq() > 1e-10) st.pole.copy(u.normalize().applyQuaternion(rootWorldQuat(_ikQ).invert()));
  }
  ikSolve(ikDrag.limb);
}
function ikPointerUp() {
  if (!ikDrag) return;
  if (ikDrag.moved) pushUndo({ type: "ikDrag", limb: ikDrag.limb, before: ikDrag.before });
  ikDrag = null;
  controls.enabled = !selectedBone;
}
function ikSnapshot() {
  const out = {};
  for (const n of IK_NAMES) if (isIK(n)) out[n] = { target: ikState[n].target.toArray(), rot: ikState[n].rot.toArray(), wrist: ikState[n].wrist.toArray(), pole: ikState[n].pole.toArray() };
  return Object.keys(out).length ? out : null;
}
// タイムラインの時刻を適用した後: IKの手足は、IKターゲットのキーフレームがあればそれを補間、無ければ今のポーズに合わせる
function ikApplyAtTime(time) {
  for (const n of IK_NAMES) {
    if (!isIK(n)) continue;
    const track = poseKeyframes.filter((k) => k.ik && k.ik[n]);
    const b = findBoundingKeyframes(track, time);
    if (!b) { ikSyncFromPose(n); continue; }
    const k0 = b.k0.ik[n], k1 = b.k1.ik[n], st = ikState[n];
    st.target.fromArray(k0.target).lerp(new THREE.Vector3().fromArray(k1.target), b.alpha);
    st.rot.fromArray(k0.rot).slerp(new THREE.Quaternion().fromArray(k1.rot), b.alpha);
    st.pole.fromArray(k0.pole).lerp(new THREE.Vector3().fromArray(k1.pole), b.alpha);
    if (st.pole.lengthSq() < 1e-10) st.pole.fromArray(k1.pole);
    st.pole.normalize();
    if (k0.wrist && k1.wrist) {
      st.wrist.fromArray(k0.wrist).slerp(new THREE.Quaternion().fromArray(k1.wrist), b.alpha);
      ikSolve(n);
    } else ikSolve(n, true); // 手首の角度を持たない古いキーフレームは、手のワールドの向き(rot)で解く
  }
}
function setIkMode(limb, mode) {
  const st = ikState[limb];
  if (st.mode === mode || !ikAvailable(limb)) return;
  if (mode === "IK") ikSyncFromPose(limb); // FK→IK: 今の手首/足首の位置にターゲットを置くだけ(ポーズは変えない)
  // IK→FK: ボーンの回転はIKの結果のまま。以後はリングで各関節を直接回す
  st.mode = mode;
  if (mode === "FK" && ikSelected && ikSelected.limb === limb) ikSelected = null;
  if (mode === "IK" && selectedBone && ikLimbOfBone(selectedBone) === limb) setSelectedBone(null);
  refreshIkUI();
}
function ikOnModelChanged() {
  for (const n of IK_NAMES) { ikState[n].mode = "FK"; delete ikHandGeom[n]; }
  ikSelected = null; ikDrag = null;
  refreshIkUI();
}
const ikBtn = document.getElementById("ikBtn");
const ikMenuEl = document.getElementById("ikMenu");
const ikRowsEl = document.getElementById("ikRows");
function refreshIkUI() {
  if (!ikRowsEl || curActor !== activeActor) return;
  const anyIK = IK_NAMES.some(isIK);
  ikBtn.setAttribute("aria-pressed", anyIK ? "true" : "false");
  ikBtn.querySelector("span").textContent = anyIK ? "IK" : "FK";
  ikRowsEl.innerHTML = "";
  for (const n of IK_NAMES) {
    const row = document.createElement("div");
    row.className = "setRow";
    const avail = ikAvailable(n);
    row.innerHTML = `<span>${IK_LIMBS[n].label}<small>${avail ? IK_LIMBS[n].sub : "このモデルには対応するボーンがありません"}</small></span>`;
    const seg = document.createElement("div");
    seg.className = "ikSeg";
    for (const m of ["FK", "IK"]) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = `${m} MODE`;
      b.disabled = !avail;
      b.classList.toggle("on", ikState[n].mode === m);
      b.addEventListener("click", () => setIkMode(n, m));
      seg.appendChild(b);
    }
    row.appendChild(seg);
    ikRowsEl.appendChild(row);
  }
  syncIkHandUI();
}
const ikHandAutoEl = document.getElementById("ikHandAuto");
const ikHandOffsetEl = document.getElementById("ikHandOffset");
const ikHandUnitEl = document.getElementById("ikHandUnit");
const ikWristFollowEl = document.getElementById("ikWristFollow");
if (ikWristFollowEl) ikWristFollowEl.addEventListener("change", () => {
  ikWristFollow = ikWristFollowEl.checked;
  try { localStorage.setItem(IK_WRIST_STORE_KEY, ikWristFollow ? "1" : "0"); } catch (e) {}
  forEachActor(ikSyncAllFromPose); // 切り替えでポーズは変えない
});
function syncIkHandUI() {
  if (ikWristFollowEl) ikWristFollowEl.checked = ikWristFollow;
  if (!ikHandAutoEl) return;
  ikHandAutoEl.checked = ikHandSettings.auto;
  ikHandOffsetEl.value = String(ikHandSettings.auto ? ikHandSettings.ratio : ikHandSettings.meters);
  ikHandOffsetEl.step = ikHandSettings.auto ? "0.05" : "0.01";
  ikHandUnitEl.textContent = ikHandSettings.auto ? "手首→指先の長さの倍率(1で指先)" : "前腕の延長方向へのずれ(m)";
}
if (ikHandAutoEl) {
  ikHandAutoEl.addEventListener("change", () => { ikHandSettings.auto = ikHandAutoEl.checked; saveIkHandSettings(); syncIkHandUI(); });
  ikHandOffsetEl.addEventListener("change", () => {
    const v = parseFloat(ikHandOffsetEl.value);
    if (Number.isFinite(v)) {
      if (ikHandSettings.auto) ikHandSettings.ratio = THREE.MathUtils.clamp(v, 0, 3);
      else ikHandSettings.meters = THREE.MathUtils.clamp(v, 0, 0.5);
      saveIkHandSettings();
    }
    syncIkHandUI();
  });
  document.getElementById("ikHandReset").addEventListener("click", () => {
    Object.assign(ikHandSettings, IK_HAND_DEFAULTS);
    saveIkHandSettings();
    syncIkHandUI();
  });
}
if (ikBtn) {
  ikBtn.addEventListener("click", () => {
    ikMenuEl.classList.toggle("open");
    if (ikMenuEl.classList.contains("open")) refreshIkUI();
  });
  document.addEventListener("pointerdown", (evt) => {
    if (!ikMenuEl.classList.contains("open")) return;
    if (ikMenuEl.contains(evt.target) || ikBtn.contains(evt.target)) return;
    ikMenuEl.classList.remove("open");
  }, true);
}

// ---------- 手の形(シェイプキー / モーフターゲット) ----------
// モデルのメッシュが持つシェイプキー(GLBのmesh.extras.targetNames)を
// スライダーで0〜1に混ぜる。指のボーンは使わず、あらかじめ作った
// 「握った手」「リラックスした手」の形へ頂点を変形するだけなので、
// ボーン構成やポーズ(各ボーンの回転)には一切影響しない。
// 値はキーフレームのmorphフィールド({[シェイプ名]: 0〜1})に記録し、
// 再生時はキーフレーム間を線形補間する
// ---------- 手の形のシェイプキーを自動で作る(人型なら何でも) ----------
// モデルが手のシェイプキー(HandGrip・HandRelax)を持っていないときに、読み込んだ直後に
// 手のボーン(名前に"hand"を含むもの。指のボーンがあればその子孫も含む)へ付いている頂点から、
// 手の向きと指の付け根を推定してシェイプキーを作る。tools/tpose_rig.pyが事前に作る方式と同じ
// 「指の付け根より先を、手のひら側へ円弧に沿って巻き込む」ベンド変形を、ブラウザ内で行う。
// ・手の向き a: 手首(手のボーン)から、遠い側の頂点の重心へ向かう方向。腕を下ろした姿勢でも
//   Tポーズでも同じように求まる
// ・手のひらの法線 n: 手の厚み方向(断面の主成分分析で一番細い軸)。向きは「体の中心側・下」を
//   向く側を手のひらとする(腕を下ろしていれば内側、Tポーズなら下)
// ・指の付け根: 手首から指先までの長さの45%。指は1つの塊として曲がる(指ごとの動きは無い)
// ・親指は別扱いせず、他の指と同じ曲げに含める(ミトン型の手でも破綻しにくいが、握りこぶしの
//   親指は不自然になることがある)
// スキンメッシュの位置はbindMatrixでスケルトン空間へ移して計算し、差分をジオメトリ空間へ戻す
// (相対モーフ: 位置と法線の差分。ボーンの現在のポーズには影響されない)
// 指の3関節(付け根・第2・第1)の曲げ角度(度)。指の長さを0.45:0.32:0.23の3節に分けて順に曲げる
const HAND_AUTO_SHAPES = { HandRelax: [25, 30, 15], HandGrip: [90, 105, 70] };
const HAND_PHALANX = [0.45, 0.32, 0.23];
// 親指(別パーツの場合)のMP関節・IP関節の曲げ角度(度)
// 値は「親指の先を握った指の前(中節あたり)へ向けるのに必要な角度」に対する割合[MP関節, IP関節]
const HAND_THUMB_SHAPES = { HandRelax: [0.2, 0.2], HandGrip: [0.65, 0.7] };
// 指が独立したパーツ(つながっていない島)として作られている手では、その島ごとに根元をMP関節として曲げる。
// 戻り値: items と同じ並びの [s0, 長さ, 島番号] 配列(指でない頂点はnull)。指の島が3つ未満ならnull
function findFingerIslands(items, H, a, L) {
  const n = items.length, parent = items.map((_, i) => i);
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const unite = (x, y) => { x = find(x); y = find(y); if (x !== y) parent[x] = y; };
  // 同じ位置の頂点(法線やUVの境目で分かれたもの)をつなぐ
  const key = new Map(), tol = L * 1e-3;
  items.forEach((it, i) => {
    const k = `${Math.round(it.q.x / tol)},${Math.round(it.q.y / tol)},${Math.round(it.q.z / tol)}`;
    if (key.has(k)) unite(i, key.get(k)); else key.set(k, i);
  });
  // 三角形でつなぐ
  const lookup = new Map();
  items.forEach((it, i) => { let m = lookup.get(it.mesh); if (!m) { m = new Map(); lookup.set(it.mesh, m); } m.set(it.i, i); });
  for (const [mesh, m] of lookup) {
    const ix = mesh.geometry.index ? mesh.geometry.index.array : null;
    const cnt = ix ? ix.length : mesh.geometry.attributes.position.count;
    for (let t = 0; t + 2 < cnt; t += 3) {
      const v = [0, 1, 2].map((e) => m.get(ix ? ix[t + e] : t + e));
      if (v[0] !== undefined && v[1] !== undefined) unite(v[0], v[1]);
      if (v[1] !== undefined && v[2] !== undefined) unite(v[1], v[2]);
    }
  }
  const isl = new Map();
  items.forEach((it, i) => {
    const r = find(i), sv = it.q.clone().sub(H).dot(a);
    let e = isl.get(r);
    if (!e) { e = { lo: Infinity, hi: -Infinity, id: isl.size, members: [] }; isl.set(r, e); }
    e.lo = Math.min(e.lo, sv); e.hi = Math.max(e.hi, sv); e.members.push(i);
  });
  // 指らしい島: 手首から離れて始まり、手の長さの25%以上あり、指先側まで届くもの
  const all = [...isl.values()];
  const fingers = all.filter((e) => e.lo > 0.08 * L && e.hi - e.lo > 0.25 * L && e.hi > 0.7 * L);
  const fset = new Set(fingers);
  // 親指らしい島: 指でも一番大きな島(手の甲)でもない、ある程度の大きさの島
  const main = all.reduce((x, y) => (y.members.length > x.members.length ? y : x), all[0]);
  const thumbs = all.filter((e) => e !== main && !fset.has(e) && e.members.length >= 8).map((e) => e.members)
    .filter((m) => { let mx = 0; for (const i of m) for (const j of m) mx = Math.max(mx, items[i].q.distanceTo(items[j].q)); return mx > 0.12 * L; });
  const fingerInfo = fingers.length >= 3 ? items.map((it, i) => { const e = isl.get(find(i)); return fset.has(e) ? [e.lo, e.hi - e.lo, e.id] : null; }) : null;
  return { fingerInfo, thumbs: fingerInfo ? thumbs.slice(0, 1) : thumbs.slice(0, 1) };
}

// 指が手の甲とつながって作られている場合: 手首から指先へ断面をスライスし、断面が指の本数(3つ以上)に分かれ始める位置をMP関節とする。
// 見つからなければnull
function findKnuckleBySlices(items, H, a, wAxis, L) {
  const lookup = new Map();
  items.forEach((it) => { let m = lookup.get(it.mesh); if (!m) { m = new Map(); lookup.set(it.mesh, m); } m.set(it.i, it.q); });
  const tris = [];
  for (const [mesh, m] of lookup) {
    const ix = mesh.geometry.index ? mesh.geometry.index.array : null;
    const cnt = ix ? ix.length : mesh.geometry.attributes.position.count;
    for (let t = 0; t + 2 < cnt; t += 3) {
      const p = [0, 1, 2].map((e) => m.get(ix ? ix[t + e] : t + e));
      if (!p[0] || !p[1] || !p[2]) continue;
      tris.push(p.map((v) => { const r = v.clone().sub(H); return [r.dot(a), r.dot(wAxis)]; }));
    }
  }
  if (tris.length < 20) return null;
  let wSpan = 0;
  for (const t of tris) for (const v of t) wSpan = Math.max(wSpan, Math.abs(v[1]));
  const eps = wSpan * 0.02, N = 80, counts = [];
  for (let k = 0; k <= N; k++) {
    const sp = (k / N) * L, iv = [];
    for (const t of tris) {
      const ws = [];
      for (let e = 0; e < 3; e++) {
        const A = t[e], B = t[(e + 1) % 3];
        if ((A[0] - sp) * (B[0] - sp) <= 0 && A[0] !== B[0]) ws.push(A[1] + ((sp - A[0]) / (B[0] - A[0])) * (B[1] - A[1]));
      }
      if (ws.length >= 2) iv.push([Math.min(...ws), Math.max(...ws)]);
    }
    iv.sort((x, y) => x[0] - y[0]);
    let c = 0, end = -Infinity;
    for (const [lo, hi] of iv) { if (lo > end + eps) c++; end = Math.max(end, hi); }
    counts.push(c);
  }
  // 3つ以上に分かれた断面の中で一番多い本数(=指の本数)になった最初の位置。その先も大半で分かれていること
  const freq = new Map();
  for (const c of counts) if (c >= 3) freq.set(c, (freq.get(c) || 0) + 1);
  if (freq.size === 0) return null;
  const plateau = [...freq.entries()].sort((x, y) => y[1] - x[1])[0][0];
  for (let k = 1; k < N * 0.8; k++) {
    if (counts[k] < plateau) continue;
    let ok = 0, tot = 0;
    for (let j = k; j <= Math.min(N, k + Math.floor(N * 0.3)); j++) { tot++; if (counts[j] >= 3) ok++; }
    if (ok >= tot * 0.8) return (k / N) * L;
  }
  return null;
}

const HAND_FINGER_WORDS = /finger|thumb|index|middle|ring|pinky|little|\d$/i;
function ensureHandMorphs() {
  const meshes = allMeshes.filter((m) => m.isSkinnedMesh && m.skeleton && m.geometry && m.geometry.attributes.skinIndex && m.geometry.attributes.skinWeight);
  if (meshes.length === 0 || allBones.length === 0) return 0;
  if (meshes.some((m) => m.morphTargetDictionary && "HandGrip" in m.morphTargetDictionary)) return 0;
  if (meshes.some((m) => m.geometry.morphAttributes && m.geometry.morphAttributes.position && m.geometry.morphAttributes.position.length > 0)) return 0; // 別のシェイプキーがあるモデルは触らない
  const handBones = allBones.filter((b) => /hand/i.test(b.name) && !HAND_FINGER_WORDS.test(b.name) && !(b.parent && allBones.includes(b.parent) && /hand/i.test(b.parent.name)));
  if (handBones.length === 0) return 0;
  // 両手とも指のボーンを持つモデルは、指のボーンで1本ずつ曲げる(buildFingerRig)ほうが正確なので、シェイプキーは作らない
  if (handBones.every((hb) => { let c = 0; hb.traverse((o) => { if (o.isBone && o !== hb && FINGER_NAME.test(o.name)) c++; }); return c >= 4; })) return 0;

  const sk = meshes[0].skeleton;
  const bindPos = (bone) => {
    const i = sk.bones.indexOf(bone);
    if (i < 0) return null;
    const e = new THREE.Matrix4().copy(sk.boneInverses[i]).invert().elements;
    return new THREE.Vector3(e[12], e[13], e[14]); // スケルトン空間でのバインド位置
  };
  const positions = allBones.map(bindPos).filter(Boolean);
  const cx = positions.reduce((a, v) => a + v.x, 0) / Math.max(1, positions.length);

  // 手ごとの頂点集合(メッシュ・頂点番号・スケルトン空間の位置)
  const hands = handBones.map((hb) => {
    const set = new Set();
    hb.traverse((o) => { if (o.isBone && allBones.includes(o)) set.add(o); });
    return { bone: hb, set, items: [] };
  });
  const q = new THREE.Vector3();
  for (const mesh of meshes) {
    const g = mesh.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const meshBoneSet = hands.map((h) => new Set(mesh.skeleton.bones.map((b, i) => (h.set.has(b) ? i : -1)).filter((i) => i >= 0)));
    for (let i = 0; i < pos.count; i++) {
      for (let h = 0; h < hands.length; h++) {
        let w = 0;
        for (let k = 0; k < 4; k++) if (meshBoneSet[h].has(si.getComponent(i, k))) w += sw.getComponent(i, k);
        if (w > 0.5) {
          q.fromBufferAttribute(pos, i).applyMatrix4(mesh.bindMatrix);
          hands[h].items.push({ mesh, i, q: q.clone() });
          break;
        }
      }
    }
  }

  const perMesh = new Map(); // mesh -> { relax:{pos,nrm}, grip:{pos,nrm} }
  let made = 0;
  for (const hand of hands) {
    const items = hand.items;
    if (items.length < 20) continue;
    const H = bindPos(hand.bone);
    if (!H) continue;
    // 手の向きa: 手首から遠い15%の頂点の重心の向き
    const d = items.map((it) => it.q.distanceTo(H));
    const order = d.map((v, i) => i).sort((x, y) => d[y] - d[x]);
    const far = new THREE.Vector3();
    const nFar = Math.max(3, Math.floor(items.length * 0.15));
    for (let i = 0; i < nFar; i++) far.add(items[order[i]].q);
    far.multiplyScalar(1 / nFar);
    const a = far.sub(H).normalize();
    // 手首からの距離sと、長さL
    const sOf = (v) => v.clone().sub(H).dot(a);
    const L = Math.max(...items.map((it) => sOf(it.q)));
    if (!(L > 1e-4)) continue;
    // 手の厚み方向n: 手首の輪(s<0.3L)を除いた頂点の、aに垂直な断面の主成分分析
    const e1 = Math.abs(a.y) < 0.9 ? new THREE.Vector3(0, 1, 0).cross(a).normalize() : new THREE.Vector3(1, 0, 0).cross(a).normalize();
    const e2 = a.clone().cross(e1);
    let cxx = 0, cyy = 0, cxy = 0, mx = 0, my = 0, cnt = 0;
    const sel = items.filter((it) => sOf(it.q) > 0.3 * L);
    for (const it of sel) { const r = it.q.clone().sub(H); mx += r.dot(e1); my += r.dot(e2); cnt++; }
    if (cnt < 10) continue;
    mx /= cnt; my /= cnt;
    for (const it of sel) { const r = it.q.clone().sub(H); const u = r.dot(e1) - mx, v = r.dot(e2) - my; cxx += u * u; cyy += v * v; cxy += u * v; }
    const ang = 0.5 * Math.atan2(2 * cxy, cxx - cyy); // 主軸(幅)の角度。それに垂直な方向が厚み
    const nAng = ang + Math.PI / 2;
    const nAxis = e1.clone().multiplyScalar(Math.cos(nAng)).addScaledVector(e2, Math.sin(nAng)).normalize();
    const sx = Math.sign(H.x - cx) || 1;
    if (nAxis.dot(new THREE.Vector3(-sx, -1, 0)) < 0) nAxis.negate(); // 体の中心側・下を向く側が手のひら
    const nrm = nAxis.clone().addScaledVector(a, -nAxis.dot(a)).normalize();
    const wAxis = a.clone().cross(nrm).normalize();
    // 指の根元(MP関節)と長さ: 指が別パーツなら島ごと、ひとかたまりの手(ミトン状)なら手の長さの45%から先
    const islandInfo = findFingerIslands(items, H, a, L), islands = islandInfo.fingerInfo;
    const gS0 = (islands ? null : findKnuckleBySlices(items, H, a, wAxis, L)) ?? 0.45 * L;
    const medianH = (list) => { const hs = list.map((it) => it.q.clone().sub(H).dot(nrm)).sort((x, y) => x - y); return hs.length ? hs[Math.floor(hs.length / 2)] : 0; };
    const islandH0 = new Map();
    if (islands) {
      const groups = new Map();
      items.forEach((it, i) => { const f = islands[i]; if (f) { if (!groups.has(f[2])) groups.set(f[2], []); groups.get(f[2]).push(it); } });
      for (const [id, list] of groups) islandH0.set(id, medianH(list));
    }
    const gH0 = medianH(items.filter((it) => sOf(it.q) >= gS0)); // 指の中心線の高さ
    const fingerOf = (i) => {
      if (islands) { const f = islands[i]; return f ? { s0: f[0], len: f[1], h0: islandH0.get(f[2]) } : null; }
      return { s0: gS0, len: L - gS0, h0: gH0 };
    };

    const tmp = new THREE.Vector3(), pNew = new THREE.Vector3(), nOld = new THREE.Vector3(), nNew = new THREE.Vector3();
    for (const [name, degs] of Object.entries(HAND_AUTO_SHAPES)) {
      // 指の中心線を関節ごとに曲げる(長さ1で計算して指ごとに拡大)。角度は関節の前後でなめらかに増やし、中心線を数値積分して位置を求める
      const joints = [];
      let acc = 0;
      for (let k = 0; k < 3; k++) { joints.push(acc); acc += HAND_PHALANX[k]; }
      const blend = 0.07;
      const thetaAt = (u) => {
        let t = 0;
        for (let k = 0; k < 3; k++) t += THREE.MathUtils.degToRad(degs[k]) * THREE.MathUtils.clamp((u - joints[k] + blend) / (2 * blend), 0, 1);
        return t;
      };
      const STEPS = 200, du = 1.05 / STEPS;
      const cu = [0], cv = [0], ct = [thetaAt(0)];
      for (let k = 1; k <= STEPS; k++) {
        const tm = thetaAt((k - 0.5) * du);
        cu.push(cu[k - 1] + Math.cos(tm) * du); cv.push(cv[k - 1] + Math.sin(tm) * du); ct.push(thetaAt(k * du));
      }
      for (let ii = 0; ii < items.length; ii++) {
        const it = items[ii], fg = fingerOf(ii);
        if (!fg || !(fg.len > 1e-6)) continue;
        const s0 = fg.s0, fingerLen = fg.len, h0 = fg.h0;
        const r = it.q.clone().sub(H);
        const s = r.dot(a);
        if (s <= s0) continue;
        const h = r.dot(nrm) - h0, wv = r.dot(wAxis);
        const un = (s - s0) / fingerLen, u = Math.min(un, 1.05), fk = u / du, k0 = Math.min(STEPS - 1, Math.floor(fk)), f = fk - k0;
        const Cu = (cu[k0] + (cu[k0 + 1] - cu[k0]) * f) * fingerLen, Cv = (cv[k0] + (cv[k0 + 1] - cv[k0]) * f) * fingerLen;
        const th = ct[k0] + (ct[k0 + 1] - ct[k0]) * f;
        const extra = (un - u) * fingerLen; // 想定より先にある頂点はそのまま延長
        const ca = Math.cos(th), sa = Math.sin(th);
        const pu = Cu + extra * ca - h * sa, pv = Cv + extra * sa + h * ca;
        pNew.copy(H).addScaledVector(a, s0 + pu).addScaledVector(nrm, h0 + pv).addScaledVector(wAxis, wv);
        const mesh = it.mesh, g = mesh.geometry, n = g.attributes.position.count;
        let rec = perMesh.get(mesh);
        if (!rec) { rec = {}; perMesh.set(mesh, rec); }
        if (!rec[name]) rec[name] = { pos: new Float32Array(n * 3), nrm: new Float32Array(n * 3) };
        tmp.copy(pNew).applyMatrix4(mesh.bindMatrixInverse).sub(new THREE.Vector3().fromBufferAttribute(g.attributes.position, it.i));
        rec[name].pos[it.i * 3] = tmp.x; rec[name].pos[it.i * 3 + 1] = tmp.y; rec[name].pos[it.i * 3 + 2] = tmp.z;
        // 法線: 円弧の接線方向の回転(a→n)に合わせて回す
        if (g.attributes.normal) {
          nOld.fromBufferAttribute(g.attributes.normal, it.i);
          const ns = nOld.clone().transformDirection(mesh.bindMatrix);
          const na = ns.dot(a), nn = ns.dot(nrm), nw = ns.dot(wAxis);
          const c = Math.cos(th), sn = Math.sin(th);
          nNew.set(0, 0, 0).addScaledVector(a, na * c - nn * sn).addScaledVector(nrm, na * sn + nn * c).addScaledVector(wAxis, nw);
          nNew.transformDirection(mesh.bindMatrixInverse);
          rec[name].nrm[it.i * 3] = nNew.x - nOld.x; rec[name].nrm[it.i * 3 + 1] = nNew.y - nOld.y; rec[name].nrm[it.i * 3 + 2] = nNew.z - nOld.z;
        }
      }
      // 親指(別パーツの場合): 根元(MP)と中ほど(IP)で、握った指の前へ巻き込むように曲げる
      for (const thumb of islandInfo.thumbs) {
        const tK = HAND_THUMB_SHAPES[name];
        // 根元: 腕側(手の向きaで一番手前)の頂点の重心。先端: 根元から一番遠い頂点
        const byNear = thumb.slice().sort((x, y) => sOf(items[x].q) - sOf(items[y].q));
        const B = new THREE.Vector3();
        const nb = Math.max(1, Math.floor(byNear.length * 0.15));
        for (let k = 0; k < nb; k++) B.add(items[byNear[k]].q);
        B.multiplyScalar(1 / nb);
        let tip = items[thumb[0]].q, tl = 0;
        for (const i of thumb) { const dd = items[i].q.distanceTo(B); if (dd > tl) { tl = dd; tip = items[i].q; } }
        if (!(tl > 1e-6)) continue;
        const t = tip.clone().sub(B).normalize();
        // 曲げる向き: 握った指の中節あたり(手のひら側の前方)へ
        const gS = islands ? 0.3 * L : gS0, gF = islands ? 0.7 * L : L - gS0;
        const target = H.clone().addScaledVector(a, gS + 0.15 * gF).addScaledVector(nrm, (islands ? 0 : gH0) + 0.45 * gF);
        const toT = target.clone().sub(B).normalize();
        const phi = Math.acos(THREE.MathUtils.clamp(toT.dot(t), -1, 1)); // 親指の先を目標へ向けるのに必要な角度
        const tDeg = [THREE.MathUtils.radToDeg(phi) * tK[0], THREE.MathUtils.radToDeg(phi) * tK[1]];
        const dir = target.sub(B); dir.addScaledVector(t, -dir.dot(t));
        if (dir.lengthSq() < 1e-12) continue;
        dir.normalize();
        const axis = t.clone().cross(dir).normalize();
        const J2 = B.clone().addScaledVector(t, 0.5 * tl);
        const q1 = new THREE.Quaternion().setFromAxisAngle(axis, THREE.MathUtils.degToRad(tDeg[0]));
        for (const i of thumb) {
          const it = items[i];
          const u = it.q.clone().sub(B).dot(t) / tl;
          const f2 = THREE.MathUtils.clamp((u - 0.5 + 0.07) / 0.14, 0, 1);
          const q2 = new THREE.Quaternion().setFromAxisAngle(axis, THREE.MathUtils.degToRad(tDeg[1] * f2));
          pNew.copy(it.q).sub(J2).applyQuaternion(q2).add(J2).sub(B).applyQuaternion(q1).add(B);
          const qAll = q1.clone().multiply(q2);
          const mesh = it.mesh, g = mesh.geometry, n = g.attributes.position.count;
          let rec = perMesh.get(mesh);
          if (!rec) { rec = {}; perMesh.set(mesh, rec); }
          if (!rec[name]) rec[name] = { pos: new Float32Array(n * 3), nrm: new Float32Array(n * 3) };
          tmp.copy(pNew).applyMatrix4(mesh.bindMatrixInverse).sub(new THREE.Vector3().fromBufferAttribute(g.attributes.position, it.i));
          rec[name].pos[it.i * 3] = tmp.x; rec[name].pos[it.i * 3 + 1] = tmp.y; rec[name].pos[it.i * 3 + 2] = tmp.z;
          if (g.attributes.normal) {
            nOld.fromBufferAttribute(g.attributes.normal, it.i);
            nNew.copy(nOld).transformDirection(mesh.bindMatrix).applyQuaternion(qAll).transformDirection(mesh.bindMatrixInverse);
            rec[name].nrm[it.i * 3] = nNew.x - nOld.x; rec[name].nrm[it.i * 3 + 1] = nNew.y - nOld.y; rec[name].nrm[it.i * 3 + 2] = nNew.z - nOld.z;
          }
        }
      }
    }
    made++;
  }
  // メッシュへシェイプキーを取り付ける(HandRelax・HandGripの2つ。片方の手にしか頂点が無いメッシュも同じ数にそろえる)
  for (const [mesh, rec] of perMesh) {
    const g = mesh.geometry, n = g.attributes.position.count;
    g.morphAttributes.position = []; g.morphAttributes.normal = [];
    for (const name of Object.keys(HAND_AUTO_SHAPES)) {
      const r = rec[name] || { pos: new Float32Array(n * 3), nrm: new Float32Array(n * 3) };
      const pa = new THREE.BufferAttribute(r.pos, 3); pa.name = name;
      const na = new THREE.BufferAttribute(r.nrm, 3); na.name = name;
      g.morphAttributes.position.push(pa); g.morphAttributes.normal.push(na);
    }
    g.morphTargetsRelative = true;
    mesh.updateMorphTargets();
    if (mesh.material) mesh.material.needsUpdate = true;
  }
  return made;
}

// ---------- 指のボーンで握る・開く ----------
// 手のシェイプキーが無く、指のボーンを持つモデルでは、1本のスライダー(0%=開く / 100%=握る)で
// 両手の指のボーンをまとめて曲げる。値はボーンの回転そのものなので、「+◆」のポーズ記録・再生・
// Undo・書き出しは、ほかのボーンと同じ仕組みでそのまま動く。
// 曲げる軸は、読み込んだ直後のレスト姿勢で、指の向きと手のひらの向きから求める
const FINGER_NAME = /index|middle|ring|pinky|little|finger/i;
const FINGER_CURL_DEG = { 1: [100], 2: [84, 128], 3: [80, 100, 62] }; // 指のボーンの本数ごとの、100%のときの曲げ角度
const FINGER_CURL_FIST = [99, 112, 58]; // 親指にも3本のボーンがある手(指の骨がすべてそろった手)は、こぶしまで深く畳む
let fingerRig = []; // [{ bone, rest, axis(ボーンのローカル座標), max(ラジアン), thumb, side("L"/"R"), ease(1=スライダーに比例。大きいほど後から曲がる) }]
function buildFingerRig() {
  fingerRig = [];
  root.updateMatrixWorld(true);
  const P = (b) => b.getWorldPosition(new THREE.Vector3());
  let side = "L";
  const add = (bone, axisWorld, deg, thumb, ease = 1) => {
    const axis = axisWorld.clone().applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
    fingerRig.push({ bone, rest: bone.quaternion.clone(), axis, max: THREE.MathUtils.degToRad(deg), thumb, side, ease });
  };
  // 中手骨から3本のボーンがある親指: 握った人差し指と中指の中節の前へかぶさるように、3関節の角度を求める
  const addLongThumb = (chain, fingerChains, curl, n) => {
    const spots = [];
    for (const ch of fingerChains) {
      if (ch.length < 3) continue;
      const p = ch.map(P), rot = (deg) => new THREE.Quaternion().setFromAxisAngle(curl, THREE.MathUtils.degToRad(deg)), [d1, d2] = FINGER_CURL_FIST;
      const p2 = p[1].clone().sub(p[0]).applyQuaternion(rot(d1)).add(p[0]);
      const p3 = p[2].clone().sub(p[1]).applyQuaternion(rot(d1 + d2)).add(p2);
      spots.push({ d: p[0].distanceTo(P(chain[1])), at: p2.lerp(p3, 0.7) });
    }
    const q = chain.map(P), last = q[2].clone().sub(q[1]);
    q.push(q[2].clone().addScaledVector(last, 0.75)); // 指先(ボーンの先端はGLBに残らないので、前の節の長さから見積もる)
    if (spots.length < 2) return;
    spots.sort((x, y) => x.d - y.d);
    // 第1関節を人差し指の前に、指先を中指の前に置く。付け根側の2節は、外側(人差し指と反対側)へひじのように曲げて届かせる
    const front = last.length() * 0.55;
    const ip = spots[0].at.clone().addScaledVector(n, front), tip = spots[1].at.clone().addScaledVector(n, front * 0.85);
    const len = [q[0].distanceTo(q[1]), q[1].distanceTo(q[2])], to = ip.clone().sub(q[0]);
    const D = THREE.MathUtils.clamp(to.length(), Math.abs(len[0] - len[1]) + 1e-5, (len[0] + len[1]) * 0.999); to.normalize();
    const out = spots[0].at.clone().sub(spots[1].at); out.addScaledVector(to, -out.dot(to)).normalize();
    const along = (len[0] ** 2 + D ** 2 - len[1] ** 2) / (2 * D);
    const mp = q[0].clone().addScaledVector(to, along).addScaledVector(out, Math.sqrt(Math.max(0, len[0] ** 2 - along ** 2)));
    const ipAt = q[0].clone().addScaledVector(to, D), want = [mp.clone().sub(q[0]), ipAt.clone().sub(mp), tip.sub(ipAt)];
    const total = new THREE.Quaternion(), turn = want.map((w, k) => { // 世界座標の向きを、親の関節が曲がった後の回転に直す
      const now = q[k + 1].clone().sub(q[k]).applyQuaternion(total).normalize();
      const next = new THREE.Quaternion().setFromUnitVectors(now, w.normalize()).multiply(total), t = total.clone().invert().multiply(next);
      total.copy(next); return t;
    });
    turn.forEach((t, i) => { if (t.w < 0) t.set(-t.x, -t.y, -t.z, -t.w); const ax = new THREE.Vector3(t.x, t.y, t.z); if (ax.lengthSq() > 1e-10) add(chain[i], ax.normalize(), THREE.MathUtils.radToDeg(2 * Math.acos(Math.min(1, t.w))), true, [0.6, 0.6, 4][i]); }); // 先の関節は、ほかの指が閉じた後に曲げる(途中で人差し指をすり抜けない)
  };
  const center = allBones.reduce((v, b) => v.add(P(b)), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, allBones.length));
  for (const hand of allBones) {
    if (!/hand|wrist/i.test(hand.name) || HAND_FINGER_WORDS.test(hand.name)) continue;
    const chains = [];
    hand.traverse((o) => {
      if (!o.isBone || o === hand) return;
      const thumb = /thumb/i.test(o.name);
      if (!thumb && !FINGER_NAME.test(o.name)) return;
      const same = (n) => n && n.isBone && n !== hand && /thumb/i.test(n.name) === thumb && (thumb || FINGER_NAME.test(n.name)) && !/metacarpal/i.test(n.name);
      if (/metacarpal/i.test(o.name) || same(o.parent)) return; // 指の付け根のボーンだけを起点にする
      const chain = [o];
      for (let n = o.children.find(same); n; n = n.children.find(same)) chain.push(n);
      if (chain.length > 3) chain.length = 3; // 先端の目印だけのボーンは曲げない
      chains.push({ thumb, chain });
    });
    const fingers = chains.filter((c) => !c.thumb);
    if (fingers.length < 2) continue;
    const H = P(hand), bases = fingers.map((c) => P(c.chain[0]));
    const mid = bases.reduce((v, p) => v.add(p), new THREE.Vector3()).multiplyScalar(1 / bases.length);
    const a = mid.clone().sub(H).normalize(); // 手首→指の付け根
    let wide = new THREE.Vector3();
    for (const p of bases) for (const q of bases) { const d = p.clone().sub(q); if (d.lengthSq() > wide.lengthSq()) wide = d; }
    const n = a.clone().cross(wide).normalize(); // 手のひらの法線
    if (n.lengthSq() < 0.5) continue;
    side = H.clone().sub(center).dot(SIDE_AXIS_WORLD) >= 0 ? "L" : "R"; // キャラクターから見た左右
    const sx = Math.sign(H.x - center.x) || 1;
    const thumbs = chains.filter((t) => t.thumb);
    if (thumbs.length) {
      // 手のひらの向きは、指の向きと親指のある側から決まる(左手は a×親指側、右手はその逆)。手をどちらへ向けた姿勢でも正しい
      const w = P(thumbs[0].chain[0]).sub(mid); w.addScaledVector(a, -w.dot(a));
      const palmSide = a.clone().cross(w).multiplyScalar(side === "L" ? 1 : -1);
      if (n.dot(palmSide) < 0) n.negate();
    } else if (n.dot(new THREE.Vector3(-sx, -1, 0)) < 0) n.negate(); // 親指が無ければ、体の中心側・下を向く側を手のひらとする
    const curl = a.clone().cross(n).normalize(); // +回転で、指が手のひら側へ曲がる
    const fist = thumbs.some((t) => t.chain.length === 3);
    for (const c of fingers) c.chain.forEach((b, i) => add(b, curl, (fist && c.chain.length === 3 ? FINGER_CURL_FIST : FINGER_CURL_DEG[c.chain.length])[i], false));
    for (const c of thumbs) {
      if (c.chain.length === 3) { addLongThumb(c.chain, fingers.map((x) => x.chain), curl, n); continue; }
      // 親指: 握った指の前へかぶせる
      const T = P(c.chain[0]), tipDir = c.chain[1] ? P(c.chain[1]).sub(T).normalize() : a.clone();
      const near = bases.reduce((m, p) => (p.distanceTo(T) < m.distanceTo(T) ? p : m), bases[0]);
      const palm = near.distanceTo(H);
      const across = mid.clone().sub(near).addScaledVector(a, -mid.clone().sub(near).dot(a)).normalize();
      const aim1 = near.clone().addScaledVector(n, palm * 0.62).addScaledVector(a, -palm * 0.05).sub(T).normalize();
      add(c.chain[0], tipDir.clone().cross(aim1), THREE.MathUtils.radToDeg(tipDir.angleTo(aim1)), true);
      // 先の関節は、指を横切る向き(小指側)へ曲げる
      const rest2 = tipDir.clone(), aim2 = across.clone().addScaledVector(a, 0.15).normalize();
      const undo = new THREE.Quaternion().setFromUnitVectors(tipDir, aim1).invert();
      const aim2Local = aim2.applyQuaternion(undo); // 付け根が曲がった後の向きを、レスト姿勢での向きに直す
      const deg2 = Math.min(75, THREE.MathUtils.radToDeg(rest2.angleTo(aim2Local)));
      c.chain.slice(1).forEach((b, i, l) => add(b, rest2.clone().cross(aim2Local), deg2 / l.length, true));
    }
  }
}
// side: "L"=左手だけ / "R"=右手だけ / 省略=両手
function setFingerCurl(v, side) {
  for (const f of fingerRig) if (!side || f.side === side) f.bone.quaternion.setFromAxisAngle(f.axis, f.max * v ** f.ease).premultiply(f.rest);
}
// 現在のポーズから、スライダーの値(0〜1)を逆算する(両手のときは左右の平均)
function getFingerCurl(side) {
  const list = fingerRig.filter((f) => !f.thumb && (!side || f.side === side));
  if (list.length === 0) return 0;
  let sum = 0;
  for (const f of list) {
    const q = f.rest.clone().invert().multiply(f.bone.quaternion);
    const a = 2 * Math.atan2(f.axis.x * q.x + f.axis.y * q.y + f.axis.z * q.z, q.w);
    sum += Math.atan2(Math.sin(a), Math.cos(a)) / f.max;
  }
  return THREE.MathUtils.clamp(sum / list.length, 0, 1);
}
let fingerDragBefore = null; // スライダーを動かし始める前のポーズ(Undo用)
let fingerDragRange = null; // いま動かしているスライダー(値を上書きしない)
let fingerInputs = []; // [{ side, range, out }]
function syncFingerSlider() {
  for (const inp of fingerInputs) {
    if (inp.range === fingerDragRange) continue;
    const v = String(Math.round(getFingerCurl(inp.side) * 100));
    if (inp.range.value !== v) inp.range.value = v;
    if (inp.out.textContent !== `${v}%`) inp.out.textContent = `${v}%`;
  }
}
function addFingerSliders() {
  const box = document.createElement("div");
  box.className = "mpFingers";
  box.innerHTML = `<div class="mpFingersHead"><span>指を握る</span><span>0% 開く 〜 100% 握る</span></div>`;
  const sides = ["R", "L"].filter((sd) => fingerRig.some((f) => f.side === sd));
  const rows = sides.length === 2 ? [["", "両手"], ["R", "右手"], ["L", "左手"]] : [["", "手"]];
  for (const [side, label] of rows) {
    const id = `finger_curl${side ? `_${side}` : ""}`;
    const row = document.createElement("div");
    row.className = "mpRow";
    row.innerHTML = `<label for="${id}">${label}</label><input type="range" id="${id}" min="0" max="100" step="1" value="0"><output></output>`;
    const range = row.querySelector("input"), out = row.querySelector("output");
    range.addEventListener("input", () => {
      if (!fingerDragBefore) fingerDragBefore = snapshotPose();
      fingerDragRange = range;
      setFingerCurl(Number(range.value) / 100, side);
      out.textContent = `${range.value}%`;
      syncFingerSlider(); // 両手⇔片手のスライダーを互いに合わせる
    });
    range.addEventListener("change", () => {
      if (fingerDragBefore) pushUndo({ type: "pastePose", beforePose: fingerDragBefore });
      fingerDragBefore = fingerDragRange = null;
    });
    fingerInputs.push({ side, range, out });
    box.appendChild(row);
  }
  morphSlidersEl.appendChild(box);
  syncFingerSlider();
}

const MORPH_LABELS = { HandGrip: "握る", HandRelax: "リラックス" };
let morphNames = [];
const morphBtn = document.getElementById("morphBtn");
const morphWrap = document.getElementById("morphWrap");
const morphPanel = document.getElementById("morphPanel");
const morphSlidersEl = document.getElementById("morphSliders");
const morphInputs = {};

function morphMeshes() {
  return allMeshes.filter((m) => m.morphTargetDictionary && m.morphTargetInfluences);
}
function getMorphWeights() {
  const w = {};
  for (const name of morphNames) {
    const m = morphMeshes().find((mm) => name in mm.morphTargetDictionary);
    w[name] = m ? m.morphTargetInfluences[m.morphTargetDictionary[name]] : 0;
  }
  return w;
}
function setMorphWeights(w) {
  for (const m of morphMeshes()) {
    for (const [name, v] of Object.entries(w)) {
      const i = m.morphTargetDictionary[name];
      if (i !== undefined) m.morphTargetInfluences[i] = v;
    }
  }
  syncMorphSliders();
}
// 手の形は1本のスライダー(0=開いた手 / 50=リラックス / 100=握る)で操作する。
// シェイプキーは加算で効くので、リラックス(R)と握る(G)の間は
//   h<=0.5: R = h/0.5, G = 0          (開く→リラックス)
//   h> 0.5: R = 1-t,   G = t (t=(h-0.5)/0.5)   (リラックス→握る。R/Gの重み付き平均の形)
// の重みに換算する。逆に、キーフレーム補間などで決まった重み(R,G)からスライダー値を
// 求める式は h = 0.5*R + G(上の2つの範囲では元のhに戻る)
const HAND_KEYS = ["HandRelax", "HandGrip"];
let handSingle = false; // HandRelax・HandGripの両方があるときは1本のスライダーにまとめる
function handSliderToWeights(h) {
  if (h <= 0.5) return { HandRelax: h / 0.5, HandGrip: 0 };
  const t = (h - 0.5) / 0.5;
  return { HandRelax: 1 - t, HandGrip: t };
}
function handWeightsToSlider(w) {
  return Math.max(0, Math.min(1, 0.5 * (w.HandRelax || 0) + (w.HandGrip || 0)));
}
function syncMorphSliders() {
  if (curActor !== activeActor) return; // スライダーは編集中の人の分だけ
  const w = getMorphWeights();
  if (handSingle) {
    const inp = morphInputs.hand;
    if (inp) {
      const v = Math.round(handWeightsToSlider(w) * 100);
      inp.range.value = String(v);
      inp.out.textContent = String(v);
    }
    return;
  }
  for (const name of morphNames) {
    const inp = morphInputs[name];
    if (!inp) continue;
    inp.range.value = String(Math.round(w[name] * 100));
    inp.out.textContent = `${Math.round(w[name] * 100)}%`;
  }
}
function setMorphPanelOpen(open) {
  morphPanel.hidden = !open;
  morphBtn.setAttribute("aria-pressed", String(open));
}
// モデルを読み込んだとき(レスト姿勢のとき)に1回だけ呼ぶ。指の曲げ軸はレスト姿勢から求めるため
function refreshMorphUI() {
  const names = new Set();
  for (const m of morphMeshes()) for (const n of Object.keys(m.morphTargetDictionary)) names.add(n);
  morphNames = Array.from(names);
  fingerRig = [];
  if (!morphNames.includes("HandGrip")) buildFingerRig(); // 手のシェイプキーがあるモデルは、シェイプキーで握る
  handSingle = HAND_KEYS.every((k) => morphNames.includes(k));
  buildMorphUI();
}
// スライダーを今の人の分に作り直す(人を切り替えたときも呼ぶ)
function buildMorphUI() {
  fingerDragBefore = fingerDragRange = null;
  fingerInputs = [];
  morphWrap.hidden = morphNames.length === 0 && fingerRig.length === 0;
  if (morphWrap.hidden) setMorphPanelOpen(false);
  morphSlidersEl.innerHTML = "";
  for (const k of Object.keys(morphInputs)) delete morphInputs[k];
  if (handSingle) {
    // 開く0 / リラックス50 / 握る100 の1本スライダー(目盛りの位置にラベルを置く)
    const row = document.createElement("div");
    row.className = "mpHand";
    row.innerHTML = `<div class="mpHandTop"><label for="morph_hand">スライダー</label><output></output></div>
      <input type="range" id="morph_hand" min="0" max="100" step="1" value="0" list="morphHandTicks">
      <datalist id="morphHandTicks"><option value="0"></option><option value="50"></option><option value="100"></option></datalist>
      <div class="mpTicks"><span>開く 0</span><span>リラックス 50</span><span>握る 100</span></div>`;
    const range = row.querySelector("input"), out = row.querySelector("output");
    range.addEventListener("input", () => { poseDirty = true; setMorphWeights(handSliderToWeights(Number(range.value) / 100)); });
    morphInputs.hand = { range, out };
    morphSlidersEl.appendChild(row);
    syncMorphSliders();
    return;
  }
  let listEl = morphSlidersEl;
  if (fingerRig.length > 0) {
    addFingerSliders();
    if (morphNames.length > 0) { // 表情などは折りたたんでおき、手元を見ながら指を動かせるようにする
      listEl = document.createElement("details");
      listEl.className = "mpMore";
      listEl.innerHTML = "<summary>表情など</summary>";
      morphSlidersEl.appendChild(listEl);
    }
  }
  for (const name of morphNames) {
    const row = document.createElement("div");
    row.className = "mpRow";
    const id = `morph_${name}`;
    row.innerHTML = `<label for="${id}"></label><input type="range" id="${id}" min="0" max="100" step="1" value="0"><output></output>`;
    row.querySelector("label").textContent = MORPH_LABELS[name] || name;
    const range = row.querySelector("input"), out = row.querySelector("output");
    range.addEventListener("input", () => { poseDirty = true; setMorphWeights({ [name]: Number(range.value) / 100 }); });
    morphInputs[name] = { range, out };
    listEl.appendChild(row);
  }
  syncMorphSliders();
}
morphBtn.addEventListener("click", () => setMorphPanelOpen(morphPanel.hidden));
// パネルの外をタップしたら閉じる(「手」ボタン・パネル内の操作は除く)。
// 3Dビューのドラッグ(視点回転・ボーン回転)の開始では閉じないよう、ほとんど動かずに
// 指を離した「タップ」だけを対象にする。タップ自体は、その下のビュー・ボタンにも
// そのまま届く(ボーン選択などの操作は妨げない)
let outsideTapStart = null;
document.addEventListener("pointerdown", (e) => {
  outsideTapStart = !morphPanel.hidden && !morphPanel.contains(e.target) && !morphWrap.contains(e.target)
    ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
}, true);
document.addEventListener("pointerup", (e) => {
  const st = outsideTapStart;
  outsideTapStart = null;
  if (!st || st.id !== e.pointerId || morphPanel.hidden) return;
  if (Math.hypot(e.clientX - st.x, e.clientY - st.y) < 10) setMorphPanelOpen(false);
}, true);
document.addEventListener("pointercancel", () => { outsideTapStart = null; }, true);
document.getElementById("morphResetBtn").addEventListener("click", () => {
  if (fingerRig.length > 0) { // 指のボーンで握るモデルでは、指だけを開く(表情などのシェイプキーは変えない)
    pushUndo({ type: "pastePose", beforePose: snapshotPose() });
    setFingerCurl(0);
    syncFingerSlider();
    return;
  }
  poseDirty = true;
  setMorphWeights(Object.fromEntries(morphNames.map((n) => [n, 0])));
});

const raycaster = new THREE.Raycaster();
// レイキャスト対象の絞り込みは、常にactiveGizmoRings(viewKey)で明示的な
// 候補リストとして行っているため、Raycaster自身のレイヤーフィルタ
// (デフォルトはレイヤー0のみ)はここでは使わず、全レイヤーを見るようにする。
// そうしないと、カメラの描画用レイヤー設定(ビューごとの軸の絞り込み)の
// 影響で、ギズモ用リング(レイヤー0以外に割り当てたもの)がヒットしなくなる
raycaster.layers.enableAll();
const pointerNDC = new THREE.Vector2();

// クライアント座標から、その象限のカメラを使ったNDC座標でraycasterをセットする
function setRaycasterFromClient(clientX, clientY, key) {
  const rect = canvas.getBoundingClientRect();
  const vp = viewLayout[key];
  const localX = (clientX - rect.left) - vp.x;
  const localY = (clientY - rect.top) - vp.y;
  pointerNDC.x = (localX / vp.w) * 2 - 1;
  pointerNDC.y = -(localY / vp.h) * 2 + 1;
  raycaster.setFromCamera(pointerNDC, camerasByKey[key]);
}

// タップされた位置がどのビュー(象限)かを判定し、そのビューのカメラで
// レイキャストする(4分割後は、どの象限をタップしたかによって使うべき
// カメラが異なるため)
function pickBoneAt(clientX, clientY) {
  setRaycasterFromClient(clientX, clientY, viewAt(clientX, clientY));
  const hits = raycaster.intersectObjects(boneHitProxies, false);
  if (hits.length === 0) return null;
  if (!boneDisplayOn) return hits[0].object.userData.bone;
  // ボーン常時表示がONのときは、見えている丸い印を狙ってタップするため、レイ(タップ位置)に
  // いちばん近い印のボーンを選ぶ(カメラに近い球が優先されて、別のボーンになるのを防ぐ)
  let best = null, bestDist = Infinity;
  for (const h of hits) {
    const bone = h.object.userData.bone;
    boneHandleWorldPosition(bone, boneTmpPos);
    const d = raycaster.ray.distanceToPoint(boneTmpPos);
    if (d < bestDist) { bestDist = d; best = bone; }
  }
  return best;
}

// 3Dカーソルの配置先となる平面の法線(=そのビューにとっての奥行き軸)。
// TOPはY=0、FRONTはZ=0、LEFTはX=0の平面上に配置する(FREE CAMERAは
// 今回未対応のため含めていない)
const CURSOR_PLANE_NORMAL_BY_VIEW = {
  top: new THREE.Vector3(0, 1, 0),
  front: new THREE.Vector3(0, 0, 1),
  left: new THREE.Vector3(1, 0, 0),
};

// 指定したビュー(正投影のTOP/FRONT/LEFTのみ)でのタップ位置を、そのビューの
// 奥行き軸を0に固定した3D座標へ変換し、3Dカーソルをそこへ移動する。
// 正投影カメラのレイは互いに平行で、かつカメラの向き自体がそのビューの
// 奥行き軸と一致しているため、対応する平面(原点を通る)との交点は
// 必ず一意に求まる
function placeCursorAt(clientX, clientY, viewKey) {
  const planeNormal = CURSOR_PLANE_NORMAL_BY_VIEW[viewKey];
  if (!planeNormal) return; // FREE CAMERAは今回未対応
  setRaycasterFromClient(clientX, clientY, viewKey);
  const plane = new THREE.Plane(planeNormal, 0);
  const hit = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(plane, hit)) return;
  // 浮動小数点の誤差を避け、奥行き軸を厳密に0へ固定する
  if (viewKey === "top") hit.y = 0;
  else if (viewKey === "front") hit.z = 0;
  else if (viewKey === "left") hit.x = 0;
  setCursorPosition(hit.x, hit.y, hit.z);
}

// ギズモのリング(選択中ボーンがある場合のみ)に対するヒットテスト。
// 見た目の細いリングではなく、太い非表示の当たり判定用トーラス(hitProxy)に
// 対して判定することで、指が多少ズレても同じ軸をつかめるようにしている。
// どの軸が候補になるかはビュー(象限)ごとに絞り込まれる(activeGizmoRings参照)
function pickGizmoRingAt(clientX, clientY) {
  if (!selectedBone) return null;
  const viewKey = viewAt(clientX, clientY);
  setRaycasterFromClient(clientX, clientY, viewKey);
  fitHandlesToView(viewKey);
  const rings = activeGizmoRings(viewKey);
  if (elbowPair(selectedBone)) {
    // Compare projected centerlines rather than overlapping thick hit-proxies.
    selectionGizmo.updateMatrixWorld(true);
    let best = null, bestDist = 24;
    for (const r of rings) {
      let prev = null;
      for (let i = 0; i <= 64; i++) {
        const a = Math.PI * 2 * i / 64;
        const world = r.ring.group.localToWorld(new THREE.Vector3(RING_RADIUS*Math.cos(a),RING_RADIUS*Math.sin(a),0));
        const p = worldToClient(world, viewKey);
        if (prev) {
          const dx=p.x-prev.x,dy=p.y-prev.y,len=dx*dx+dy*dy;
          const t=len?THREE.MathUtils.clamp(((clientX-prev.x)*dx+(clientY-prev.y)*dy)/len,0,1):0;
          const d=Math.hypot(clientX-prev.x-t*dx,clientY-prev.y-t*dy);
          if (d<bestDist) {bestDist=d;best=r;}
        }
        prev=p;
      }
    }
    return best;
  }
  const hits = raycaster.intersectObjects(rings.map((r) => r.ring.hitProxy), false);
  if (hits.length === 0) return null;
  return rings.find((r) => r.ring.hitProxy === hits[0].object) || null;
}

// ワールド座標を、指定したビュー(カメラ)でのクライアント座標に変換する
function worldToClient(worldPos, key) {
  const cam = camerasByKey[key];
  const vp = viewLayout[key];
  const rect = canvas.getBoundingClientRect();
  const v = worldPos.clone().project(cam);
  return {
    x: rect.left + vp.x + (v.x * 0.5 + 0.5) * vp.w,
    y: rect.top + vp.y + (-v.y * 0.5 + 0.5) * vp.h,
  };
}

// center(ワールド座標)を画面に投影した点を中心とした、ポインタの角度(ラジアン)を求める。
// レイと回転平面との交差を使う方式だと、回転平面をちょうど真横から見ている
// カメラ(例: X軸ヒンジをTOP/FRONTビューから見た場合)でレイと平面が平行になり
// 交点が求まらない(リングが画面上で線状にしか見えない)問題があったため、
// どのカメラ角度でも必ず機能する「画面上の中心点まわりの角度」で測る方式にした
function screenAngleAround(center, clientX, clientY, key) {
  const c = worldToClient(center, key);
  return Math.atan2(clientY - c.y, clientX - c.x);
}

// ---------- 2本指ジェスチャ(ピンチで拡大縮小・2本指スワイプで画面移動) ----------
// TOP/FRONT/LEFT(正投影)は、以前は固定の画面だった。FREE CAMERAのOrbitControls
// (ピンチ=拡大縮小、2本指スワイプ=移動)と同じ操作ができるよう、同じビューの
// 中に2本の指が置かれたら、その2本の動きからズーム(OrthographicCameraのzoom)と
// 平行移動(カメラ位置)を求めて、そのビューのカメラだけを動かす。
// ・指の中点の下にある世界の点が動かないようにズームする(指を置いた場所が拡大の中心)
// ・2本目の指が置かれた時点で、1本目の指で始まっていた操作(ギズモのリング回転・
//   MOVEのドラッグ・タップ選択)は中止し、離したときもタップとして扱わない
// ・FREE CAMERAも同じ。視点の中心は2人のあいだにあり、OrbitControlsのピンチでは
//   誰もいない場所へ寄ってしまうため、2本指の操作は下のコードで行う(1本指の回転はOrbitControls)
// ・パソコンでは、TOP/FRONT/LEFTでマウスホイールによるズームもできる(FREE CAMERAも同じ)
const activePointers = new Map(); // pointerId -> { x, y, view }
const orbitPointers = new Set(); // OrbitControlsが受け取ったままの指。離したことをOrbitControlsにも伝える
let pinch = null; // { ids:[a, b], view, prevDist, prevMidX, prevMidY }
const ORTHO_ZOOM_MIN = 0.4, ORTHO_ZOOM_MAX = 20;
const NO_REFERENCE = new THREE.Vector3();

function pinchEligible(view) {
  if (view !== "free") return true;
  return !!selectedBone || controls.enabled;
}

// 指(マウス)の近くの関節と同じ奥行きへ、注視点を視線に沿って動かす。見た目は変わらず、
// 続けて寄ったときに、その関節が指の下からずれない。近くに関節がなければ何もしない
function anchorFreeZoom(clientX, clientY) {
  setRaycasterFromClient(clientX, clientY, "free");
  const ray = raycaster.ray, dir = camera.getWorldDirection(new THREE.Vector3()), v = new THREE.Vector3();
  let best = 0.2, depth = 0;
  forEachActor(() => {
    for (const b of allBones) {
      const d = ray.distanceToPoint(b.getWorldPosition(v)), z = v.sub(camera.position).dot(dir);
      if (d < best && z > controls.minDistance) { best = d; depth = z; }
    }
  });
  if (depth) controls.target.copy(camera.position).addScaledVector(dir, depth);
}

// 1本目の指で始まっていた操作を中止する(ギズモのリングを回していた場合は、
// そこまでの回転をUndo履歴に残して確定する)
function abortSingleTouchActions() {
  if (activeRingDrag) {
    setRingHighlight(activeRingDrag.key, false);
    if (!activeRingDrag.startQuat.equals(selectedBone.quaternion)) {
      pushUndo({ type: "rotateBone", boneName: selectedBone.name, beforeQuat: activeRingDrag.startQuat.toArray() });
    }
    activeRingDrag = null;
  }
  pointerDownInfo = null;
  modelDrag = null;
  controls.enabled = false;
}

function clampOrthoPan(key) {
  const cam = camerasByKey[key];
  const o = ORTHO_HOME_OFFSET[key];
  const home = new THREE.Vector3(...o).multiplyScalar(orthoDistance / 3).add(viewCenter);
  const off = cam.position.clone().sub(home);
  const limit = Math.max(viewHalf.x, viewHalf.y, viewHalf.z) * 2; // モデルを見失わない範囲に制限する
  if (off.length() > limit) cam.position.copy(home).add(off.setLength(limit));
}

// ratio: 今回の指の間隔 / 前回の指の間隔。(mx,my): 指の中点。(dmx,dmy): 中点の移動量(px)
function applyPinchGesture(view, ratio, mx, my, dmx, dmy) {
  const cam = camerasByKey[view];
  const vp = viewLayout[view];
  if (cam.isOrthographicCamera) {
    cam.position.sub(screenDeltaToWorld(view, dmx, dmy, NO_REFERENCE)); // 内容が指についてくる向きへ動かす
    const newZoom = THREE.MathUtils.clamp(cam.zoom * ratio, ORTHO_ZOOM_MIN, ORTHO_ZOOM_MAX);
    const r = newZoom / cam.zoom;
    if (r !== 1) {
      const rect = canvas.getBoundingClientRect();
      const ndcX = ((mx - rect.left - vp.x) / vp.w) * 2 - 1;
      const ndcY = -(((my - rect.top - vp.y) / vp.h) * 2 - 1);
      const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).normalize();
      const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1).normalize();
      const offX = ndcX * (cam.right - cam.left) / 2 / cam.zoom;
      const offY = ndcY * (cam.top - cam.bottom) / 2 / cam.zoom;
      const k = 1 - 1 / r;
      cam.position.add(right.multiplyScalar(offX * k)).add(up.multiplyScalar(offY * k));
      cam.zoom = newZoom;
      cam.updateProjectionMatrix();
    }
    clampOrthoPan(view);
  } else {
    // FREE CAMERA(透視投影): ピンチ=指の中点へ寄る(離れる)、2本指スワイプ=注視点ごと平行移動
    const delta = screenDeltaToWorld(view, dmx, dmy, controls.target);
    camera.position.sub(delta);
    controls.target.sub(delta);
    const offset = camera.position.clone().sub(controls.target);
    const dist = THREE.MathUtils.clamp(offset.length() / ratio, controls.minDistance, controls.maxDistance);
    // 指の中点の下にある点(注視点と同じ奥行き)が動かないよう、注視点もその点へ近づける
    const rect = canvas.getBoundingClientRect();
    const halfH = offset.length() * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * (1 - dist / offset.length());
    const ndcX = ((mx - rect.left - vp.x) / vp.w) * 2 - 1, ndcY = -(((my - rect.top - vp.y) / vp.h) * 2 - 1);
    controls.target.add(new THREE.Vector3(ndcX * halfH * camera.aspect, ndcY * halfH, 0).applyQuaternion(camera.quaternion));
    camera.position.copy(controls.target).add(offset.setLength(dist));
    controls.update();
  }
}

canvas.addEventListener("pointerdown", (evt) => {
  if (evt.pointerType === "mouse") return;
  const view = viewAt(evt.clientX, evt.clientY);
  activePointers.set(evt.pointerId, { x: evt.clientX, y: evt.clientY, view });
  if (pinch) { evt.stopImmediatePropagation(); return; } // 3本目以降は無視する
  if (!pinchEligible(view)) return;
  const same = [...activePointers.entries()].filter(([, p]) => p.view === view);
  if (same.length !== 2) return;
  const [[idA, a], [idB, b]] = same;
  const orbitId = view === "free" && controls.enabled ? idA : null; // 1本目の指でOrbitControlsが回転を始めている
  abortSingleTouchActions();
  setActiveView(view);
  if (view === "free") anchorFreeZoom((a.x + b.x) / 2, (a.y + b.y) / 2);
  if (orbitId !== null) orbitPointers.add(orbitId);
  pinch = { ids: [idA, idB], view, prevDist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), prevMidX: (a.x + b.x) / 2, prevMidY: (a.y + b.y) / 2 };
  evt.stopImmediatePropagation(); // 2本目の指のpointerdownを、タップ選択・リング判定へ渡さない
}, { capture: true });

canvas.addEventListener("pointermove", (evt) => {
  const p = activePointers.get(evt.pointerId);
  if (!p) return;
  p.x = evt.clientX; p.y = evt.clientY;
  if (!pinch) return;
  evt.stopImmediatePropagation();
  if (!pinch.ids.includes(evt.pointerId)) return;
  const a = activePointers.get(pinch.ids[0]), b = activePointers.get(pinch.ids[1]);
  if (!a || !b) return;
  const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  applyPinchGesture(pinch.view, dist / pinch.prevDist, mx, my, mx - pinch.prevMidX, my - pinch.prevMidY);
  pinch.prevDist = dist; pinch.prevMidX = mx; pinch.prevMidY = my;
}, { capture: true });

function onPinchPointerEnd(evt) {
  const toOrbit = orbitPointers.delete(evt.pointerId);
  if (!activePointers.delete(evt.pointerId)) return;
  if (pinch && pinch.ids.includes(evt.pointerId)) {
    pinch = null;
    if (!toOrbit) evt.stopImmediatePropagation(); // 指を離したときも、タップとして扱わない
  }
}
canvas.addEventListener("pointerup", onPinchPointerEnd, { capture: true });
canvas.addEventListener("pointercancel", onPinchPointerEnd, { capture: true });

let lastWheelTime = -Infinity;
canvas.addEventListener("wheel", (evt) => {
  const view = viewAt(evt.clientX, evt.clientY);
  evt.preventDefault();
  evt.stopImmediatePropagation(); // OrbitControlsにもFREE CAMERAを拡大させない
  const ratio = Math.exp(-evt.deltaY * 0.0015);
  if (ratio === 1) return;
  if (view === "free" && evt.timeStamp - lastWheelTime > 300) anchorFreeZoom(evt.clientX, evt.clientY); // 回し始めだけ
  lastWheelTime = evt.timeStamp;
  applyPinchGesture(view, ratio, evt.clientX, evt.clientY, 0, 0);
}, { passive: false, capture: true });

// キャプチャフェーズで先に実行し、(1)タップされたビューをアクティブビューにする、
// (2)FREE CAMERA以外の象限でのドラッグがOrbitControlsを動かさないようにする。
// OrbitControls自身のpointerdownハンドラより必ず先に実行されるよう、
// キャプチャフェーズ(true)で登録している
let gatePlaceHit = null; // 「配置」中に、指を置いた場所にいた人(いなければnull)
function onPointerDownGate(evt) {
  const key = viewAt(evt.clientX, evt.clientY);
  setActiveView(key);
  gatePlaceHit = placeMode && !cutMode ? pickActorAt(evt.clientX, evt.clientY) : null;
  controls.enabled = key === "free" && !selectedBone && gatePlaceHit === null;
}
canvas.addEventListener("pointerdown", onPointerDownGate, { capture: true });

// ---------- MOVEモード: 現在のポーズを維持したままモデル全体を移動する ----------
// 各ボーンのrotationには一切触れず、modelTransform(root一式を束ねる
// 空のグループ)のpositionだけをドラッグで変更する。TOP/FRONT/LEFTの
// 正投影ビューでは、そのビューのカメラの右方向・上方向ベクトルを使って
// スクリーン座標の移動量をワールド座標の移動量に変換することで、
// 各カメラの向き(TOP/FRONT/LEFTで異なる)に応じて自動的にそのビューの
// 平面方向への移動になる(カメラの奥行き方向の成分は含まれないため、
// そのビューにとっての奥行き軸は変化しない)。FREE CAMERA(透視投影)でも
// 同じ考え方で、カメラから基準点までの距離をもとにスクリーン1pxあたりの
// ワールド距離を近似して同様に変換する
function screenDeltaToWorld(key, dxPx, dyPx, referencePoint) {
  const cam = camerasByKey[key];
  const vp = viewLayout[key];
  const camRight = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).normalize();
  const camUp = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1).normalize();
  let worldPerPxX, worldPerPxY;
  if (cam.isOrthographicCamera) {
    worldPerPxX = (cam.right - cam.left) / (cam.zoom * vp.w);
    worldPerPxY = (cam.top - cam.bottom) / (cam.zoom * vp.h);
  } else {
    const dist = Math.max(0.01, cam.position.distanceTo(referencePoint));
    const worldHeightAtDist = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * dist;
    worldPerPxY = worldHeightAtDist / vp.h;
    worldPerPxX = worldPerPxY * cam.aspect;
  }
  return camRight.multiplyScalar(dxPx * worldPerPxX).add(camUp.multiplyScalar(-dyPx * worldPerPxY));
}

let modelDrag = null; // { key, startClientX, startClientY, startPosition }

function onPointerDownModel(evt) {
  modelDrag = {
    key: viewAt(evt.clientX, evt.clientY),
    startClientX: evt.clientX,
    startClientY: evt.clientY,
    startPosition: modelTransform.position.clone(),
    before: placementSnapshot(),
  };
  controls.enabled = false;
}

function onPointerMoveModel(evt) {
  if (!modelDrag) return;
  const dx = evt.clientX - modelDrag.startClientX;
  const dy = evt.clientY - modelDrag.startClientY;
  // 「配置」中のFREE CAMERAでは、床の上をすべらせる(奥行きのある画面で上下に浮かないように)
  const worldDelta = placeMode && modelDrag.key === "free"
    ? floorDelta(modelDrag, evt.clientX, evt.clientY)
    : screenDeltaToWorld(modelDrag.key, dx, dy, modelDrag.startPosition);
  modelTransform.position.copy(modelDrag.startPosition).add(worldDelta);
  // Ground Constraint: 手で下へ動かしたときは地面で止める(地面より下へ動かした分を
  // 表示だけで持ち上げると、上へ戻すときに「沈めた分」動かしても反応しない区間が
  // できるため、編集中の位置そのものを地面の高さで止める。キーフレームには触れない)
  if (groundSettings.enabled && groundBottomRel !== null) {
    const minY = groundSettings.height - groundBottomRel;
    if (modelTransform.position.y < minY) modelTransform.position.y = minY;
  }
}

function onPointerUpModel() {
  if (modelDrag && !modelTransform.position.equals(modelDrag.startPosition)) pushUndo({ type: "placement", before: modelDrag.before });
  modelDrag = null;
  controls.enabled = !selectedBone;
}

const DRAG_THRESHOLD_PX = 6; // この移動量未満なら「タップ」、以上なら「ドラッグ」とみなす

let pointerDownInfo = null; // { x, y, hitBone } (タップ判定用)
let activeRingDrag = null; // { key, axisLocal, center, sign, startAngle, startQuat }

function beginRingDrag(evt, ringHit, key) {
  const center = new THREE.Vector3();
  selectedBone.getWorldPosition(center);
  const target = ringHit.targetBone || selectedBone;
  const axisWorld = ringHit.axisWorld || ringHit.axisLocal.clone().applyQuaternion(target.getWorldQuaternion(new THREE.Quaternion())).normalize();
  // 軸がカメラの手前側(視点側)を向いている場合、画面上で見える回転方向が
  // 逆になるため、角度の符号を反転してドラッグ方向と回転方向の体感を揃える
  const camForward = new THREE.Vector3();
  camerasByKey[key].getWorldDirection(camForward);
  const sign = axisWorld.dot(camForward) < 0 ? -1 : 1;
  const startAngle = screenAngleAround(center, evt.clientX, evt.clientY, key);
  return {
    key: ringHit.key,
    axisLocal: ringHit.axisLocal.clone(),
    center, sign, startAngle,
    startQuat: target.quaternion.clone(),
    targetBone: target,
    pair: ringHit.pair || null,
    kind: ringHit.kind,
    rest: ringHit.pair ? elbowRestByName[target.name].clone() : null,
    startLocal: ringHit.pair ? elbowAngle(target, ringHit.axisLocal, elbowRestByName[target.name]) : 0,
    prevAngle: startAngle, accumulated: 0, prevX: evt.clientX, prevY: evt.clientY,
    viewKey: key, edgeOn: Math.abs(axisWorld.dot(camForward)) < 0.20,
    axisWorld,
  };
}

function onPointerDownPose(evt) {
  activeRingDrag = null;
  modelDrag = null;
  ikDrag = null;
  pointerDownInfo = null;
  if (cutMode) return; // カットの枠を決めている間は、視点だけを動かす
  if (placeMode) {
    if (gatePlaceHit === null) return;
    if (gatePlaceHit !== activeActor) setActiveActor(gatePlaceHit);
    onPointerDownModel(evt);
    modelDrag.armed = true;
    return;
  }
  if (ikPointerDown(evt)) { pointerDownInfo = null; return; } // IKターゲット・ポールを掴んだ
  pointerDownInfo = { x: evt.clientX, y: evt.clientY, hitBone: null };

  if (selectedBone) {
    const ringHit = pickGizmoRingAt(evt.clientX, evt.clientY);
    if (ringHit) {
      const drag = beginRingDrag(evt, ringHit, viewAt(evt.clientX, evt.clientY));
      activeRingDrag = drag;
      setRingHighlight(drag.key, true); // 掴んだ軸をハイライトし、他の軸は一時的に薄くして操作不可を示す
      controls.enabled = false;
      return; // ギズモを掴んだ場合はタップ判定(ボーンの選択切替)は行わない
    }
    // Hips選択中にリング以外をスライドしたらモデルを移動する(ここでは準備だけ。
    // 動かさずに離した「タップ」は従来どおりボーンの選択・解除として扱うため、
    // 実際の移動はDRAG_THRESHOLD_PXを超えてから始める)
    if (isRootBone(selectedBone)) {
      onPointerDownModel(evt);
      modelDrag.armed = true; // まだ移動を始めていない
    }
  }
  pointerDownInfo.hitActor = activeActor;
  pointerDownInfo.hitBone = pickBoneAt(evt.clientX, evt.clientY);
  if (!pointerDownInfo.hitBone) { // 編集していないほうの人をタップしたら、その人に切り替える
    for (let i = 0; i < ACTOR_COUNT; i++) {
      if (i === activeActor) continue;
      const hit = withActor(i, () => pickBoneAt(evt.clientX, evt.clientY));
      if (hit) { pointerDownInfo.hitActor = i; pointerDownInfo.hitBone = hit; break; }
    }
  }
}

function onPointerMovePose(evt) {
  if (ikDrag) { ikPointerMove(evt); return; }
  if (modelDrag) {
    if (modelDrag.armed) {
      if (Math.hypot(evt.clientX - modelDrag.startClientX, evt.clientY - modelDrag.startClientY) < DRAG_THRESHOLD_PX) return;
      modelDrag.armed = false;
      modelDrag.moved = true;
    }
    onPointerMoveModel(evt);
    return;
  }
  if (activeRingDrag) {
    const key = viewAt(evt.clientX, evt.clientY); // ドラッグ中に象限をまたいでも、その時点のビューで再投影する
    const currentAngle = screenAngleAround(activeRingDrag.center, evt.clientX, evt.clientY, key);
    const d = activeRingDrag;
    if (d.pair) {
      // Free/orthographic views: unwrap incremental angle; use linear drag when edge-on.
      let step = Math.atan2(Math.sin(currentAngle-d.prevAngle), Math.cos(currentAngle-d.prevAngle))*d.sign;
      if (d.edgeOn) {
        const c = worldToClient(d.center,key);
        const a = worldToClient(d.center.clone().add(d.axisWorld.clone().multiplyScalar(0.2)),key);
        const tx=-(a.y-c.y),ty=a.x-c.x,l=Math.hypot(tx,ty)||1;
        step=((evt.clientX-d.prevX)*tx+(evt.clientY-d.prevY)*ty)/l*0.012*d.sign;
      }
      if (key !== d.viewKey) step=0;
      d.accumulated += step; d.prevAngle=currentAngle; d.prevX=evt.clientX;d.prevY=evt.clientY;d.viewKey=key;
      if (d.pair.single) {
        // 掴んだ時点の姿勢に対して、曲げる/ひねる分だけを足す(もう一方の回転はそのまま残る)
        if (d.kind === "bend") d.targetBone.quaternion.setFromAxisAngle(elbowBendAxisInParent(d.pair), d.accumulated).multiply(d.startQuat);
        else d.targetBone.quaternion.copy(d.startQuat).multiply(new THREE.Quaternion().setFromAxisAngle(d.axisLocal, d.accumulated));
        return;
      }
      const sign=d.kind==="bend"?d.pair.sign:1;
      const lo=THREE.MathUtils.degToRad(d.kind==="bend"?-5:-90),hi=THREE.MathUtils.degToRad(d.kind==="bend"?145:90);
      const local=THREE.MathUtils.clamp((d.startLocal+d.accumulated)*sign,lo,hi)*sign;
      d.targetBone.quaternion.copy(d.rest).multiply(new THREE.Quaternion().setFromAxisAngle(d.axisLocal,local));
    } else {
      const deltaAngle = (currentAngle - d.startAngle) * d.sign;
      const dq = new THREE.Quaternion().setFromAxisAngle(d.axisLocal, deltaAngle);
      d.targetBone.quaternion.copy(d.startQuat).multiply(dq);
    }
    return;
  }
  // (ギズモのリングを掴んでいない場合、ドラッグでのボーン回転は行わない。
  // 球体による自由回転操作は廃止したため、ここでは何もしない)
}

function onPointerUpPose(evt) {
  if (ikDrag) { ikPointerUp(); return; }
  if (modelDrag) {
    const moved = !!modelDrag.moved;
    onPointerUpModel();
    if (moved) { pointerDownInfo = null; return; } // モデルを動かした操作は、ボーンの選択切替(タップ)にしない
  }
  if (activeRingDrag) {
    setRingHighlight(activeRingDrag.key, false);
    // ドラッグによって実際に回転が変化した場合のみUndo履歴に積む
    // (リングを掴んだだけで動かさなかった場合に無意味な履歴を残さないため)
    const target = activeRingDrag.targetBone;
    if (!activeRingDrag.startQuat.equals(target.quaternion)) {
      pushUndo({
        type: "rotateBone",
        boneName: target.name,
        beforeQuat: activeRingDrag.startQuat.toArray(),
      });
    }
    activeRingDrag = null;
    pointerDownInfo = null;
    controls.enabled = !selectedBone;
    return;
  }
  if (!pointerDownInfo) return;
  const dx = evt.clientX - pointerDownInfo.x;
  const dy = evt.clientY - pointerDownInfo.y;
  if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) {
    // タップ: ヒットしたボーンを選択(ヒットしなければ選択解除)
    const { hitActor, hitBone } = pointerDownInfo; // 人の切り替えで pointerDownInfo は消えるので、先に控える
    if (hitActor !== activeActor) setActiveActor(hitActor);
    setSelectedBone(hitBone);
    if (!hitBone) {
      ikSelected = null;
      // 空白部分のタップ: 3Dカーソルをそのビューの平面上に配置する
      placeCursorAt(evt.clientX, evt.clientY, viewAt(evt.clientX, evt.clientY));
    }
  }
  pointerDownInfo = null;
  controls.enabled = !selectedBone;
}

canvas.addEventListener("pointerdown", onPointerDownPose);
canvas.addEventListener("pointermove", onPointerMovePose);
canvas.addEventListener("pointerup", onPointerUpPose);
canvas.addEventListener("pointercancel", () => {
  if (ikDrag) ikPointerUp();
  if (activeRingDrag) setRingHighlight(activeRingDrag.key, false);
  activeRingDrag = null;
  pointerDownInfo = null;
  modelDrag = null;
  controls.enabled = !selectedBone;
});

// ---------- タイムライン・キーフレーム ----------
// キーフレームは「その時刻でのPOSE(全ボーンの回転)」と「その時刻でのMOVE
// (モデル全体のmodelTransform.position、絶対座標)」を、同じ1つのフレーム
// エントリの中に別々のフィールドとして持つ(どちらか一方だけが設定されている
// ことも、両方設定されていることもある)。POSEは2つのキーフレーム間を
// 球面線形補間(slerp)、MOVEは線形補間(lerp)でつなぎ、それぞれ独立に
// なめらかに再現する
let currentTime = 0;
let poseKeyframes = []; // [{ time, pose: {[boneName]:[x,y,z,w]}|null, modelPosition: [x,y,z]|null }] (time昇順)
let posePlaying = false;

function snapshotPose() {
  const pose = {};
  for (const b of allBones) pose[b.name] = b.quaternion.toArray();
  return pose;
}

function applyPoseObject(pose) {
  for (const b of allBones) {
    const q = pose[b.name];
    if (q) b.quaternion.set(q[0], q[1], q[2], q[3]);
  }
}

// ユーザーがPOSE/MOVEのどちらを編集していたかに関わらず、「+◆」を1回
// 押すだけで「このフレームのキャラクターの姿勢」と「このフレームの
// キャラクターの位置」を同時に保存する(ユーザーの編集操作を一体化する
// ための統合ポイント)。内部データとしては、引き続きpose(全ボーンの
// 姿勢)とmodelPosition(ModelRootの絶対座標)を別々のフィールドとして
// 保持しており、技術的に1つのデータへ統合しているわけではない。再生時の
// 補間もそれぞれ独立したトラックとして行う(applyBonePoseAtTime/
// applyModelTransformAtTimeを参照)。これにより、POSEのみ・MOVEのみ・
// 両方、という3パターンのキーフレーム(JSONインポート等で作られた
// ものも含む)を引き続き正しく扱える
// キーフレームの、姿勢・位置以外の項目(向き・手の形や表情・IKターゲット)
function keyExtra(k) {
  const out = {};
  for (const f of ["modelYaw", "morph", "ik"]) if (k[f] !== undefined && k[f] !== null) out[f] = k[f];
  return out;
}
function addKeyframeAt(time) {
  poseDirty = false;
  const entry = { time, pose: snapshotPose(), modelPosition: modelTransform.position.toArray(), modelYaw: modelTransform.rotation.y };
  if (morphNames.length > 0) entry.morph = getMorphWeights(); // 手の形(シェイプキー)も一緒に記録
  const ik = ikSnapshot(); // IK MODEの手足は、IKターゲット(位置・向き・ポール)も一緒に記録(poseも従来どおり保存)
  if (ik) entry.ik = ik;
  const existingIdx = poseKeyframes.findIndex((k) => Math.abs(k.time - time) < 1e-6);
  if (existingIdx >= 0) poseKeyframes[existingIdx] = entry;
  else {
    poseKeyframes.push(entry);
    poseKeyframes.sort((a, b) => a.time - b.time);
  }
}

// 指定した時刻を挟む2つのキーフレーム(と補間係数alpha)を求める汎用ヘルパー。
// POSEトラック(pose!=nullのエントリだけ)とMOVEトラック(modelPosition!=null
// のエントリだけ)は、それぞれ別の「フィルタ済みリスト」として渡すことで、
// 互いに完全に独立して補間できるようにしている
function findBoundingKeyframes(list, time) {
  if (list.length === 0) return null;
  const first = list[0];
  const last = list[list.length - 1];
  if (time <= first.time) return { k0: first, k1: first, alpha: 0 };
  if (time >= last.time) return { k0: last, k1: last, alpha: 0 };
  for (let i = 0; i < list.length - 1; i++) {
    if (list[i].time <= time && time <= list[i + 1].time) {
      const span = list[i + 1].time - list[i].time;
      return { k0: list[i], k1: list[i + 1], alpha: span > 1e-9 ? (time - list[i].time) / span : 0 };
    }
  }
  return { k0: first, k1: first, alpha: 0 };
}

function applyBonePoseAtTime(time) {
  const track = poseKeyframes.filter((k) => k.pose);
  const b = findBoundingKeyframes(track, time);
  if (!b) return;
  if (b.k0 === b.k1) { applyPoseObject(b.k0.pose); return; }
  for (const bone of allBones) {
    const q0 = b.k0.pose[bone.name], q1 = b.k1.pose[bone.name];
    if (!q0 || !q1) continue;
    const a = new THREE.Quaternion(q0[0], q0[1], q0[2], q0[3]);
    const c = new THREE.Quaternion(q1[0], q1[1], q1[2], q1[3]);
    a.slerp(c, b.alpha);
    bone.quaternion.copy(a);
  }
}

// MOVEキーフレームが1つも無い場合は、modelTransform.positionには一切
// 触れない(編集中にドラッグで動かした位置や、既定の原点をそのまま保つ。
// これによりMOVEキーフレームを使わない既存のPOSEアニメーションの挙動は
// 完全に元のまま変化しない)
function applyModelTransformAtTime(time) {
  const track = poseKeyframes.filter((k) => k.modelPosition);
  const b = findBoundingKeyframes(track, time);
  if (!b) return;
  const p0 = b.k0.modelPosition, p1 = b.k1.modelPosition;
  modelTransform.position.set(
    p0[0] + (p1[0] - p0[0]) * b.alpha,
    p0[1] + (p1[1] - p0[1]) * b.alpha,
    p0[2] + (p1[2] - p0[2]) * b.alpha
  );
  const y = findBoundingKeyframes(track.filter((k) => Number.isFinite(k.modelYaw)), time);
  if (y) modelTransform.rotation.y = y.k0.modelYaw + wrapAngle(y.k1.modelYaw - y.k0.modelYaw) * y.alpha; // 近いほうの回り方でつなぐ
}
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// 1. ModelRoot(modelTransform)のTransformを適用 → 2. 各ボーンのPOSEを適用
// → 3. レンダリング、という順序を踏襲する(呼び出し元のrender()が3を行う)
// 手の形(シェイプキー)。morphを持つキーフレームが無ければ、スライダーの値のまま触らない
function applyMorphAtTime(time) {
  if (morphNames.length === 0) return;
  const track = poseKeyframes.filter((k) => k.morph);
  const b = findBoundingKeyframes(track, time);
  if (!b) return;
  const w = {};
  for (const name of morphNames) {
    const v0 = b.k0.morph[name] ?? 0, v1 = b.k1.morph[name] ?? 0;
    w[name] = v0 + (v1 - v0) * b.alpha;
  }
  setMorphWeights(w);
}

// 2人とも同じ時刻の姿勢にする。onlyCurrent のときは今の人だけ(もう1人の、保存前の編集を消さないため)
function applyPoseAtTime(time, onlyCurrent = false) {
  if (onlyCurrent) applyActorPoseAtTime(time);
  else forEachActor(() => applyActorPoseAtTime(time));
}
function applyActorPoseAtTime(time) {
  if (poseKeyframes.length === 0) return;
  poseDirty = false;
  applyModelTransformAtTime(time);
  applyBonePoseAtTime(time);
  applyMorphAtTime(time);
  ikApplyAtTime(time);
}

// ---------- タイムラインUI(30FPS基準のフレーム表示・目盛) ----------
// 内部的な時刻管理(currentTime, applyPoseAtTime, addKeyframeAt等)は秒単位の
// ままで変更していない。ここではUI表示・入力のみをフレーム単位に変換している
const FPS = 30;
let TOTAL_FRAMES = 150; // タイムラインの長さ(初期値は5秒)。設定メニューで1〜60秒に変えられる
const MAX_SECONDS = 60;
const frameOf = (timeSeconds) => Math.round(timeSeconds * FPS);
const timeOfFrame = (frame) => frame / FPS;

const frameReadoutEl = document.getElementById("frameReadout");
const timeReadoutEl = document.getElementById("timeReadout");
const lenBtn = document.getElementById("lenBtn");
const timelineCanvas = document.getElementById("timelineCanvas");
const timelineCtx = timelineCanvas.getContext("2d");
const TIMELINE_MARGIN_X = 20; // 左端に「1」「2」の行の名前が入る

// ---------- タイムラインの拡大縮小(ピンチ) ----------
// 1フレーム単位でキーフレームを打つときに作業しやすいよう、タイムラインの表示範囲を
// 拡大できる。tlZoomは倍率(1=全体表示)、tlOffsetは表示範囲の左端のフレーム番号。
// 表示されるフレーム数(span)は TOTAL_FRAMES / tlZoom。最大でも約6フレーム分まで拡大できる。
// データ(キーフレームの時刻・フレーム番号の計算)はいっさい変えず、表示と
// タッチ位置→フレームの換算だけが、この表示範囲に従う
const tlMaxZoom = () => Math.max(10, TOTAL_FRAMES / 6);
let tlZoom = 1;
let tlOffset = 0;
let tlTouching = false; // 指でタイムラインを触っている間は、再生位置への自動追従をしない
const tlSpan = () => TOTAL_FRAMES / tlZoom;
function clampTimelineView() {
  tlZoom = Math.max(1, Math.min(tlMaxZoom(), tlZoom));
  tlOffset = Math.max(0, Math.min(TOTAL_FRAMES - tlSpan(), tlOffset));
}
// anchorFrameが、タイムライン上の横位置の割合anchorRatio(0〜1)に来るように倍率を変える
function setTimelineZoom(zoom, anchorFrame, anchorRatio) {
  tlZoom = zoom;
  tlOffset = anchorFrame - anchorRatio * tlSpan();
  clampTimelineView();
  drawTimelineRuler();
}
function resetTimelineZoom() {
  tlZoom = 1; tlOffset = 0;
  drawTimelineRuler();
}
// 再生・フレーム移動で現在位置が表示範囲の外に出たら、表示範囲を追従させる
function followPlayhead() {
  if (tlZoom <= 1.001 || tlTouching) return;
  const f = frameOf(currentTime), span = tlSpan();
  if (f < tlOffset || f > tlOffset + span) {
    tlOffset = f - span * 0.5;
    clampTimelineView();
  }
}

function timelineFrameToX(frame, cssW) {
  const usableW = cssW - TIMELINE_MARGIN_X * 2;
  return TIMELINE_MARGIN_X + ((frame - tlOffset) / tlSpan()) * usableW;
}

const timelineZoomBadge = document.getElementById("timelineZoomBadge");
function updateZoomBadge() {
  const zoomed = tlZoom > 1.001;
  timelineZoomBadge.hidden = !zoomed;
  if (zoomed) timelineZoomBadge.textContent = `×${tlZoom.toFixed(1)}  全体`;
}
timelineZoomBadge.addEventListener("click", resetTimelineZoom);

// キーフレームの行(2人分)の位置。タイムラインの高さを縮めても、2行とも必ず見える
function timelineLanes(cssH) {
  const h = Math.max(7, Math.min(22, cssH * 0.27));
  return { h, top: cssH - h * ACTOR_COUNT };
}
function drawTimelineRuler() {
  const cssW = timelineCanvas.clientWidth;
  const cssH = timelineCanvas.clientHeight;
  if (cssW === 0 || cssH === 0) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  timelineCanvas.width = Math.round(cssW * dpr);
  timelineCanvas.height = Math.round(cssH * dpr);
  timelineCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  timelineCtx.clearRect(0, 0, cssW, cssH);

  // 上: 目盛とフレーム番号 / 下: 1人目・2人目のキーフレームの行
  const lanes = timelineLanes(cssH);
  const baseY = lanes.top - 3;
  timelineCtx.font = "600 11px -apple-system, 'SF Pro Text', system-ui, sans-serif";
  timelineCtx.textAlign = "center";
  timelineCtx.textBaseline = "alphabetic";
  timelineCtx.fillStyle = "rgba(130,165,255,0.3)";
  timelineCtx.fillRect(TIMELINE_MARGIN_X, baseY, cssW - TIMELINE_MARGIN_X * 2, 1);
  // 番号どうしが30px以上離れる最小の間隔で番号を付ける。小目盛は、混み合わない間隔まで間引く
  const pxPerFrame = (cssW - TIMELINE_MARGIN_X * 2) / tlSpan();
  const steps = [1, 2, 5, 10, 15, 30, 60, 150, 300, 600];
  const labelStep = steps.find((st) => st * pxPerFrame >= 30) || 600;
  const minorStep = steps.find((st) => st * pxPerFrame >= 4 && labelStep % st === 0) || labelStep;
  const f0 = Math.max(0, Math.floor(tlOffset) - 1), f1 = Math.min(TOTAL_FRAMES, Math.ceil(tlOffset + tlSpan()) + 1);
  for (let f = Math.ceil(f0 / minorStep) * minorStep; f <= f1; f += minorStep) {
    const x = Math.round(timelineFrameToX(f, cssW)) + 0.5;
    if (x < TIMELINE_MARGIN_X - 2 || x > cssW + 2) continue;
    const isMajor = f % labelStep === 0;
    timelineCtx.lineWidth = isMajor ? 1.6 : 1;
    timelineCtx.strokeStyle = isMajor ? "rgba(236,242,255,0.92)" : "rgba(160,180,225,0.34)";
    timelineCtx.beginPath();
    timelineCtx.moveTo(x, isMajor ? Math.min(14, baseY - 4) : baseY - (baseY - 14) * 0.5);
    timelineCtx.lineTo(x, baseY);
    timelineCtx.stroke();
    if (isMajor) {
      timelineCtx.fillStyle = "rgba(214,224,246,0.9)";
      timelineCtx.fillText(String(f), x, 11);
    }
  }

  // キーフレーム♦(1人1行)。編集中の人の行は明るく、選択中のキーフレームは白い縁で大きく描く。
  // ドラッグ中のキーフレームは、元の位置ではなく指の位置に白で描く
  const diamond = (x, y, r) => {
    timelineCtx.beginPath();
    timelineCtx.moveTo(x, y - r); timelineCtx.lineTo(x + r, y); timelineCtx.lineTo(x, y + r); timelineCtx.lineTo(x - r, y);
    timelineCtx.closePath();
  };
  for (let i = 0; i < ACTOR_COUNT; i++) {
    const on = i === activeActor, y = lanes.top + lanes.h * (i + 0.5), r = Math.min(6, lanes.h * 0.36);
    timelineCtx.globalAlpha = on ? 1 : 0.5;
    timelineCtx.fillStyle = on ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.05)";
    timelineCtx.fillRect(TIMELINE_MARGIN_X, lanes.top + lanes.h * i + 1, cssW - TIMELINE_MARGIN_X * 2, lanes.h - 2);
    timelineCtx.fillStyle = ACTOR_COLORS[i];
    timelineCtx.font = "800 11px -apple-system, 'SF Pro Text', system-ui, sans-serif";
    timelineCtx.fillText(String(i + 1), 8, y + 4);
    const drag = on ? keyframeDragState : null, sel = on ? selectedKeyframeTime : null;
    for (const kf of keyframesOf(i)) {
      if (drag && Math.abs(kf.time - drag.originalTime) < 1e-6) continue;
      const x = timelineFrameToX(frameOf(kf.time), cssW);
      if (x < TIMELINE_MARGIN_X - 4 || x > cssW + 4) continue;
      const isSelected = sel !== null && Math.abs(kf.time - sel) < 1e-6;
      timelineCtx.fillStyle = ACTOR_COLORS[i];
      diamond(x, y, isSelected ? r + 2 : r);
      timelineCtx.fill();
      if (isSelected) { timelineCtx.strokeStyle = "#ffffff"; timelineCtx.lineWidth = 2; timelineCtx.stroke(); }
    }
    if (drag) {
      timelineCtx.fillStyle = "#ffffff";
      diamond(timelineFrameToX(frameOf(drag.liveTime), cssW), y, r + 2);
      timelineCtx.fill();
    }
  }
  timelineCtx.globalAlpha = 1;

  // 現在フレームを示す縦線
  const curX = timelineFrameToX(frameOf(currentTime), cssW);
  timelineCtx.save();
  timelineCtx.shadowColor = "rgba(255,70,70,0.85)";
  timelineCtx.shadowBlur = 10;
  timelineCtx.strokeStyle = "#ff4d5a";
  timelineCtx.lineWidth = 2.5;
  timelineCtx.beginPath();
  timelineCtx.moveTo(curX, 1);
  timelineCtx.lineTo(curX, cssH - 1);
  timelineCtx.stroke();
  timelineCtx.restore();
  updateZoomBadge();
}

// ---------- タイムラインの高さをドラッグで伸縮 ----------
// 4分割ビューとタイムラインの境界(#timelineResizeHandle)をドラッグすると、
// タイムライン全体の高さを変更できる。タイムライン内のFrame/Time表示・
// ボタン群の高さ(「chrome」部分)は変化させず、キャンバス部分の高さだけを
// 伸縮することで、既存のUI要素(ボタン等)のレイアウトは常に維持される
const appRootEl = document.getElementById("appRoot");
const timelineDock = document.getElementById("timelineDock");
const timelineResizeHandle = document.getElementById("timelineResizeHandle");
const TIMELINE_MIN_CANVAS_PX = 20; // どれだけ縮めても、タイムライン操作領域はこの高さを下回らない
const TIMELINE_MIN_VIEWPORT_PX = 160; // 4分割ビュー側に必ず残す最小高さ

// タイムラインキャンバス以外(Frame/Time表示・ボタン群・上下パディング)の
// 高さは、ページ読み込み時の自然なレイアウト(この時点ではまだ伸縮操作が
// 行われていない既定のCSSレイアウト)から一度だけ測っておく。この部分の
// 内容自体は高さ変更の影響を受けないため、以後は定数として扱って良い
const timelineChromePx = timelineDock.getBoundingClientRect().height - timelineCanvas.getBoundingClientRect().height;
let timelineHeight = timelineDock.getBoundingClientRect().height; // 初期値=現状の自然な高さ(見た目を変えない)

function clampTimelineHeight(h) {
  const min = timelineChromePx + TIMELINE_MIN_CANVAS_PX;
  const max = Math.max(min, Math.min(appRootEl.clientHeight - TIMELINE_MIN_VIEWPORT_PX, appRootEl.clientHeight * 0.6));
  return Math.max(min, Math.min(max, h));
}

function applyTimelineHeight(h) {
  timelineHeight = clampTimelineHeight(h);
  timelineDock.style.height = `${timelineHeight}px`;
  timelineCanvas.style.height = `${timelineHeight - timelineChromePx}px`;
  // タイムラインの高さが変わると#viewportArea(4分割ビュー)の実サイズも
  // flexboxによって変化するため、レンダラー・各カメラ・4分割レイアウトも
  // 同期して更新する(resizeはこのファイルの末尾で定義されているが、
  // 関数宣言はホイストされるためここから呼び出せる)
  resize();
  drawTimelineRuler();
}

let timelineResizeDrag = null; // { startClientY, startHeight }
function onTimelineResizePointerDown(evt) {
  timelineResizeHandle.setPointerCapture(evt.pointerId);
  timelineResizeDrag = { startClientY: evt.clientY, startHeight: timelineHeight };
}
function onTimelineResizePointerMove(evt) {
  if (!timelineResizeDrag) return;
  // 境界を上方向(clientYが減る方向)へドラッグするとタイムラインを拡大、
  // 下方向(clientYが増える方向)へドラッグすると縮小する
  const dy = evt.clientY - timelineResizeDrag.startClientY;
  applyTimelineHeight(timelineResizeDrag.startHeight - dy);
}
function onTimelineResizePointerUp() {
  timelineResizeDrag = null;
}
timelineResizeHandle.addEventListener("pointerdown", onTimelineResizePointerDown);
timelineResizeHandle.addEventListener("pointermove", onTimelineResizePointerMove);
timelineResizeHandle.addEventListener("pointerup", onTimelineResizePointerUp);
timelineResizeHandle.addEventListener("pointercancel", () => { timelineResizeDrag = null; });

// 画面回転・ウィンドウサイズ変更時も、新しい画面サイズに応じて高さの
// 上限/下限を再計算し、現在の高さをクランプし直す
window.addEventListener("resize", () => applyTimelineHeight(timelineHeight));

function setCurrentTime(t) {
  currentTime = Math.max(0, Math.min(TOTAL_FRAMES / FPS, t));
  const frame = frameOf(currentTime);
  frameReadoutEl.textContent = `Frame: ${frame} / ${TOTAL_FRAMES}`;
  lenBtn.textContent = `長さ ${+(TOTAL_FRAMES / FPS).toFixed(2)}秒`;
  timeReadoutEl.textContent = `Time: ${currentTime.toFixed(3)}s`;
  followPlayhead();
  drawTimelineRuler();
}

function frameFromClientX(clientX) {
  const rect = timelineCanvas.getBoundingClientRect();
  const usableW = rect.width - TIMELINE_MARGIN_X * 2;
  const x = clientX - rect.left - TIMELINE_MARGIN_X;
  const ratio = usableW > 0 ? x / usableW : 0;
  return Math.max(0, Math.min(TOTAL_FRAMES, Math.round(tlOffset + ratio * tlSpan())));
}

// ---------- キーフレーム♦のドラッグ移動 ----------
// 「キーフレームの確認・選択・ドラッグ移動を最優先の操作とする」という
// 要件のため、タイムライン上でのpointerdownは、まず既存キーフレームの
// 近く(見た目のマーカーそのものより十分広い当たり判定)かどうかを
// 判定し、該当すればスクラブ(現在位置の移動)ではなくキーフレームの
// ドラッグ移動として扱う
const KEYFRAME_HIT_PX = 14; // 見た目のマーカー(幅8px程度)よりかなり広いタップ許容範囲

// 指の近くのキーフレームを探す。行の上なら、その行の人を優先する。目盛の上なら、編集中の人だけを見る
function findKeyframeNear(clientX, clientY) {
  const cssW = timelineCanvas.clientWidth, cssH = timelineCanvas.clientHeight;
  const rect = timelineCanvas.getBoundingClientRect();
  const x = clientX - rect.left, y = clientY === undefined ? 0 : clientY - rect.top;
  const lanes = timelineLanes(cssH);
  const lane = y < lanes.top ? -1 : Math.min(ACTOR_COUNT - 1, Math.floor((y - lanes.top) / lanes.h));
  const order = lane < 0 ? [activeActor] : [lane, ...Array.from({ length: ACTOR_COUNT }, (_, i) => i).filter((i) => i !== lane)];
  for (const i of order) {
    let nearest = null, nearestDist = Infinity;
    for (const kf of keyframesOf(i)) {
      const dist = Math.abs(timelineFrameToX(frameOf(kf.time), cssW) - x);
      if (dist <= KEYFRAME_HIT_PX && dist < nearestDist) { nearest = kf; nearestDist = dist; }
    }
    if (nearest) return { actor: i, kf: nearest };
  }
  return null;
}

// ドラッグ先の時刻を、タイムラインの範囲内にクランプした上でフレーム単位に
// スナップする(moveKeyframeと、そのUndo用情報を集める側の両方から使う
// ため、計算式を1箇所にまとめている)
function clampSnapTime(targetTime) {
  const maxTime = TOTAL_FRAMES / FPS;
  return timeOfFrame(frameOf(Math.max(0, Math.min(maxTime, targetTime))));
}

// ドラッグ先の時刻にスナップし、既存キーフレームと重複する場合は
// (手動でのキーフレーム上書き保存と同じルールで)そちらを置き換える形で
// 移動を確定する。pose・modelPositionの両方をまとめて運ぶことで、
// POSE/MOVEどちらか一方だけのキーフレームも、両方持つキーフレームも
// 内容を失わずに移動できる
function moveKeyframe(originalTime, targetTime, pose, modelPosition, extra) {
  const snappedTime = clampSnapTime(targetTime);
  poseKeyframes = poseKeyframes.filter((k) => Math.abs(k.time - originalTime) > 1e-6);
  const entry = { time: snappedTime, pose, modelPosition, ...(extra || {}) }; // extra: 手の形(morph)・IKターゲット(ik)
  const existingIdx = poseKeyframes.findIndex((k) => Math.abs(k.time - snappedTime) < 1e-6);
  if (existingIdx >= 0) poseKeyframes[existingIdx] = entry;
  else {
    poseKeyframes.push(entry);
    poseKeyframes.sort((a, b) => a.time - b.time);
  }
  return snappedTime;
}

// ---------- Undo(元に戻す) ----------
// 直前の編集操作を1つ元に戻せるようにする。履歴は「操作ごとに、元に戻すのに
// 必要な最小限の情報だけ」を積む軽量な方式にしている(3Dモデル全体や
// メッシュを複製するような重い処理は行わない。保存する値はボーンの
// クォータニオン配列や、既存のpose/キーフレームオブジェクトへの参照のみで、
// いずれも数値の小さな配列程度のサイズしかない)。
// 対象は「実際に存在する編集操作」のみ(ボーンの回転・キーフレームの
// 追加・キーフレームの移動・キーフレームの削除・ポーズの貼り付け)。
// このアプリには現状ボーンの位置(Position)を編集する機能が無いため、
// その操作のUndoは実装していない(今回の依頼はUndo機能の追加のみで、
// 新しい編集機能は追加しないため)。
const UNDO_LIMIT = 50;
let undoStack = [];

const POSE_EDIT_TYPES = new Set(["rotateBone", "pastePose", "ikDrag", "placement"]);
function pushUndo(entry) {
  if (entry.actor === undefined) entry.actor = curActor;
  if (POSE_EDIT_TYPES.has(entry.type)) poseDirty = true;
  undoStack.push(entry);
  if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  updateUndoBtnState();
}

function performUndo() {
  if (undoStack.length === 0) return false;
  undoOne(undoStack.pop());
  drawTimelineRuler();
  updateUndoBtnState();
  updateDeleteKeyframeBtnState();
  return true;
}
function undoOne(entry) {
  if (entry.type === "group") { for (const e of [...entry.entries].reverse()) undoOne(e); return; }
  if (entry.actor !== activeActor) setActiveActor(entry.actor); // 操作した人に切り替えてから戻す
  const goTo = (time) => { // 時刻が変わるときは2人とも、同じ時刻なら戻した人だけを、その時刻の姿勢にする
    const moved = Math.abs(currentTime - time) > 1e-6;
    setCurrentTime(time);
    if (!posePlaying) applyPoseAtTime(time, !moved);
  };
  switch (entry.type) {
    case "placement": {
      applyPlacement(entry.before);
      break;
    }
    case "motion": { // モーションの読み込み・全消去
      poseKeyframes = entry.before;
      selectedKeyframeTime = null;
      applyPlacement(entry.placement);
      applyPoseObject(entry.pose);
      ikSyncAllFromPose();
      if (entry.totalFrames !== TOTAL_FRAMES) setTotalFrames(entry.totalFrames);
      applyPoseAtTime(currentTime, true);
      break;
    }
    case "rotateBone": {
      const bone = boneNameToBone[entry.boneName];
      if (bone) bone.quaternion.fromArray(entry.beforeQuat);
      ikSyncAllFromPose();
      break;
    }
    case "pastePose": {
      applyPoseObject(entry.beforePose);
      ikSyncAllFromPose();
      break;
    }
    case "ikDrag": {
      const st = ikState[entry.limb], ch = ikChain(entry.limb);
      st.target.fromArray(entry.before.target); st.rot.fromArray(entry.before.rot); st.pole.fromArray(entry.before.pole);
      if (entry.before.wrist) st.wrist.fromArray(entry.before.wrist);
      if (ch) ch.forEach((b, i) => b.quaternion.fromArray(entry.before.chain[i]));
      break;
    }
    case "keyframeAdd": {
      poseKeyframes = poseKeyframes.filter((k) => Math.abs(k.time - entry.time) > 1e-6);
      if (entry.previous) {
        poseKeyframes.push(entry.previous);
        poseKeyframes.sort((a, b) => a.time - b.time);
      }
      selectedKeyframeTime = entry.previous ? entry.time : null;
      goTo(entry.time);
      break;
    }
    case "keyframeMove": {
      poseKeyframes = poseKeyframes.filter((k) => Math.abs(k.time - entry.targetTime) > 1e-6);
      if (entry.replaced) poseKeyframes.push(entry.replaced);
      poseKeyframes.push({ time: entry.originalTime, pose: entry.originalPose, modelPosition: entry.originalModelPosition, ...(entry.originalExtra || {}) });
      poseKeyframes.sort((a, b) => a.time - b.time);
      selectedKeyframeTime = entry.originalTime;
      goTo(entry.originalTime);
      break;
    }
    case "keyframeDelete": {
      poseKeyframes.push(entry.removed);
      poseKeyframes.sort((a, b) => a.time - b.time);
      selectedKeyframeTime = entry.removed.time;
      goTo(entry.removed.time);
      break;
    }
  }
}

let timelineDragging = false;
let keyframeDragState = null; // { originalTime, pose, modelPosition, liveTime }
let selectedKeyframeTime = null; // タップ/ドラッグで選択中のキーフレームの時刻(削除対象)

function onTimelinePointerDown(evt) {
  timelineCanvas.setPointerCapture(evt.pointerId);
  const hit = findKeyframeNear(evt.clientX, evt.clientY);
  if (hit) {
    if (hit.actor !== activeActor) setActiveActor(hit.actor);
    const hitKf = hit.kf;
    keyframeDragState = { originalTime: hitKf.time, pose: hitKf.pose, modelPosition: hitKf.modelPosition, extra: keyExtra(hitKf), liveTime: hitKf.time };
    // 掴んだ時点でそのキーフレームを選択状態にする(タップのみでドラッグ
    // しなかった場合も、そのまま「選択してこのキーフレームを確認・削除
    // できる」状態になる)
    selectedKeyframeTime = hit.kf.time;
    updateDeleteKeyframeBtnState();
    setCurrentTime(hit.kf.time);
    return; // キーフレームを掴んだ場合はスクラブ(現在位置の移動)は行わない
  }
  // キーフレーム以外の場所をタップ/ドラッグした場合は選択を解除する
  selectedKeyframeTime = null;
  updateDeleteKeyframeBtnState();
  timelineDragging = true;
  setCurrentTime(timeOfFrame(frameFromClientX(evt.clientX)));
  if (!posePlaying) applyPoseAtTime(currentTime);
}
function onTimelinePointerMove(evt) {
  if (keyframeDragState) {
    // ドラッグ中は現在のフレーム位置をリアルタイムに更新する(タイムラインの
    // 赤い現在位置線・ドラッグ中マーカーの両方が指に追従する)
    keyframeDragState.liveTime = timeOfFrame(frameFromClientX(evt.clientX));
    setCurrentTime(keyframeDragState.liveTime);
    return;
  }
  if (!timelineDragging) return;
  setCurrentTime(timeOfFrame(frameFromClientX(evt.clientX)));
  if (!posePlaying) applyPoseAtTime(currentTime);
}
function onTimelinePointerUp() {
  if (keyframeDragState) {
    const { originalTime, pose, modelPosition, extra } = keyframeDragState;
    const snappedTime = clampSnapTime(keyframeDragState.liveTime);
    // 移動先に別のキーフレームが既にある場合、そのキーフレームはmoveKeyframeに
    // よって置き換えられてしまうため、Undoで復元できるよう移動前に内容を控えておく
    const replaced = Math.abs(snappedTime - originalTime) > 1e-9
      ? poseKeyframes.find((k) => Math.abs(k.time - snappedTime) < 1e-6) || null
      : null;
    const actuallyMoved = Math.abs(snappedTime - originalTime) > 1e-9 || !!replaced;
    moveKeyframe(originalTime, keyframeDragState.liveTime, pose, modelPosition, extra);
    if (actuallyMoved) {
      pushUndo({ type: "keyframeMove", originalTime, originalPose: pose, originalModelPosition: modelPosition, originalExtra: extra, targetTime: snappedTime, replaced });
    }
    keyframeDragState = null;
    // 選択状態は、移動後のキーフレームの新しい位置に追従させる
    selectedKeyframeTime = snappedTime;
    updateDeleteKeyframeBtnState();
    setCurrentTime(snappedTime);
    if (!posePlaying) applyPoseAtTime(snappedTime);
    return;
  }
  timelineDragging = false;
}
timelineCanvas.addEventListener("pointerdown", onTimelinePointerDown);
timelineCanvas.addEventListener("pointermove", onTimelinePointerMove);
timelineCanvas.addEventListener("pointerup", onTimelinePointerUp);
timelineCanvas.addEventListener("pointercancel", () => {
  timelineDragging = false;
  keyframeDragState = null;
  drawTimelineRuler();
});
window.addEventListener("resize", drawTimelineRuler);

// ---------- ピンチ(2本指)でタイムラインを拡大縮小・横移動 ----------
// 2本指で触ると、1本目の指で始まっていたスクラブ・キーフレームのドラッグは取り消し
// (現在位置・選択状態は触る前に戻す)、以後は2本指の間隔=拡大率、2本指の中心の
// 移動=横スクロールとして扱う。2本の指を離したあとも、残った指が全部離れるまでは
// スクラブを再開しない(拡大後にうっかり現在位置が動かないようにするため)。
// 通常のスクラブ・キーフレーム操作より先に実行されるよう、キャプチャフェーズで登録する
const tlPointers = new Map();
let tlPinch = null;
let tlPinchResidual = false;
let tlPre = null; // 1本目の指が触れる直前の現在位置と選択状態
function tlRatioAtClientX(clientX) {
  const rect = timelineCanvas.getBoundingClientRect();
  const usableW = rect.width - TIMELINE_MARGIN_X * 2;
  return usableW > 0 ? (clientX - rect.left - TIMELINE_MARGIN_X) / usableW : 0;
}
function tlPointerDistMid() {
  const [a, b] = [...tlPointers.values()];
  return { dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), midX: (a.x + b.x) / 2 };
}
timelineCanvas.addEventListener("pointerdown", (evt) => {
  tlTouching = true;
  tlPointers.set(evt.pointerId, { x: evt.clientX, y: evt.clientY });
  if (tlPointers.size === 1) {
    tlPre = { time: currentTime, selected: selectedKeyframeTime };
    return;
  }
  evt.stopImmediatePropagation();
  if (tlPointers.size === 2 && !tlPinch) {
    // 1本目の指で始まっていた操作を取り消し、触る前の状態に戻す
    timelineDragging = false;
    keyframeDragState = null;
    if (tlPre) {
      selectedKeyframeTime = tlPre.selected;
      updateDeleteKeyframeBtnState();
      setCurrentTime(tlPre.time);
      if (!posePlaying) applyPoseAtTime(currentTime);
    }
    const { dist, midX } = tlPointerDistMid();
    const ratio = tlRatioAtClientX(midX);
    tlPinch = { startDist: dist, startZoom: tlZoom, anchorFrame: tlOffset + ratio * tlSpan() };
    tlPinchResidual = true;
  }
}, { capture: true });
timelineCanvas.addEventListener("pointermove", (evt) => {
  if (tlPointers.has(evt.pointerId)) tlPointers.set(evt.pointerId, { x: evt.clientX, y: evt.clientY });
  if (tlPinch && tlPointers.size >= 2) {
    const { dist, midX } = tlPointerDistMid();
    tlZoom = Math.max(1, Math.min(tlMaxZoom(), tlPinch.startZoom * (dist / tlPinch.startDist)));
    tlOffset = tlPinch.anchorFrame - tlRatioAtClientX(midX) * tlSpan(); // 中心の移動で横スクロールもできる
    clampTimelineView();
    drawTimelineRuler();
    evt.stopImmediatePropagation();
  } else if (tlPinchResidual) {
    evt.stopImmediatePropagation();
  }
}, { capture: true });
function tlPointerEnd(evt) {
  tlPointers.delete(evt.pointerId);
  const residual = tlPinchResidual;
  if (tlPointers.size < 2) tlPinch = null;
  if (tlPointers.size === 0) { tlPinchResidual = false; tlTouching = false; tlPre = null; }
  if (residual) evt.stopImmediatePropagation();
}
timelineCanvas.addEventListener("pointerup", tlPointerEnd, { capture: true });
timelineCanvas.addEventListener("pointercancel", tlPointerEnd, { capture: true });
// パソコン: Ctrl+ホイール(トラックパッドのピンチ含む)で拡大縮小、Shift+ホイール/横スクロールで横移動
timelineCanvas.addEventListener("wheel", (evt) => {
  evt.preventDefault();
  if (evt.ctrlKey || evt.metaKey) {
    const ratio = tlRatioAtClientX(evt.clientX), anchor = tlOffset + ratio * tlSpan();
    setTimelineZoom(tlZoom * Math.exp(-evt.deltaY * 0.01), anchor, ratio);
  } else if (tlZoom > 1.001) {
    const usableW = timelineCanvas.clientWidth - TIMELINE_MARGIN_X * 2;
    tlOffset += ((evt.deltaX || evt.deltaY) / usableW) * tlSpan();
    clampTimelineView();
    drawTimelineRuler();
  }
}, { passive: false });

const keyframeBtn = document.getElementById("keyframeBtn");
const posePlayBtn = document.getElementById("posePlayBtn");
const posePauseBtn = document.getElementById("posePauseBtn");
const statusEl = document.getElementById("status");

// ---------- UI ----------
// 「お辞儀アニメーション再生」ボタンは廃止した(ポーズエディタと同じボーンを
// 奪い合うため)。書き出し用のclip/mixer/actionオブジェクト自体は
// GLB書き出しに必要なため残しているが、プレビュー再生するUIはない

keyframeBtn.addEventListener("click", () => {
  // Undoで復元できるよう、上書き保存される場合に備えてその時刻の既存
  // キーフレームを事前に控えておく(新規追加の場合はnullのまま)
  // もう1人にも保存前の編集が残っているときは、画面に見えているとおりに2人とも保存する
  const targets = [];
  forEachActor((i) => { if (i === activeActor || (poseDirty && allMeshes.length > 0)) targets.push(i); });
  const entries = targets.map((i) => withActor(i, () => {
    const previous = poseKeyframes.find((k) => Math.abs(k.time - currentTime) < 1e-6) || null;
    addKeyframeAt(currentTime);
    return { type: "keyframeAdd", time: currentTime, previous, actor: i };
  }));
  entries.sort((a, b) => (a.actor === activeActor) - (b.actor === activeActor));
  pushUndo(entries.length === 1 ? entries[0] : { type: "group", entries, actor: activeActor });
  drawTimelineRuler();
  say(`${targets.map((i) => ACTOR_LABELS[i]).join("と")}のキーフレームを ${frameOf(currentTime)} フレームに保存しました`, 2000);
});

posePlayBtn.addEventListener("click", () => {
  if (!posePlaying && currentTime >= playRange().last - 1e-6) setCurrentTime(playRange().first);
  posePlaying = true;
});
posePauseBtn.addEventListener("click", () => { posePlaying = false; });

// ---------- ポーズのコピー&ペースト ----------
// コピー対象は現在フレームの全ボーンのポーズ(回転)。本アプリのFKポーズ編集は
// 回転のみを扱うため、snapshotPose/applyPoseObjectをそのまま再利用する
// (将来position/scaleを編集できるようになった場合は、ここにも含める)。
// ペーストはキーフレーム追加とは別操作であり、ペースト後に+◆を押さない限り
// タイムライン上には保存されない(他フレームへ移動すると失われる)
const copyPoseBtn = document.getElementById("copyPoseBtn");
const pastePoseBtn = document.getElementById("pastePoseBtn");
let copiedPose = null;

copyPoseBtn.addEventListener("click", () => {
  copiedPose = { pose: snapshotPose(), rest: actorRest };
  pastePoseBtn.disabled = false;
  statusEl.textContent = "現在のポーズをコピーしました";
  setTimeout(() => { statusEl.textContent = defaultStatusText(); }, 2000);
});

pastePoseBtn.addEventListener("click", () => {
  if (!copiedPose) return;
  const beforePose = snapshotPose();
  const fit = makeRetarget(copiedPose.rest);
  applyPoseObject(fit ? fit(copiedPose.pose) : copiedPose.pose);
  ikSyncAllFromPose(); // IK MODEの手足は、貼り付けたポーズの位置へターゲットを合わせる
  pushUndo({ type: "pastePose", beforePose });
  statusEl.textContent = "ポーズを貼り付けました(+◆で保存しないと移動時に失われます)";
  setTimeout(() => { statusEl.textContent = defaultStatusText(); }, 2500);
});

const undoBtn = document.getElementById("undoBtn");
function updateUndoBtnState() {
  undoBtn.disabled = undoStack.length === 0;
}
undoBtn.addEventListener("click", () => {
  const didUndo = performUndo();
  if (didUndo) {
    statusEl.textContent = "元に戻しました";
    setTimeout(() => { statusEl.textContent = defaultStatusText(); }, 1500);
  }
});

// ---------- キーフレームの削除 ----------
// タイムライン上でキーフレーム♦をタップ/ドラッグで掴むと選択状態になる
// (selectedKeyframeTime、pickGizmoRingAt等とは無関係の別概念)。選択中は
// 🗑ボタンが有効になり、押すとそのキーフレーム1つだけを削除する。削除は
// Undo対象としており、誤って削除してしまっても元に戻せる
const deleteKeyframeBtn = document.getElementById("deleteKeyframeBtn");
function updateDeleteKeyframeBtnState() {
  deleteKeyframeBtn.disabled = selectedKeyframeTime === null;
}
deleteKeyframeBtn.addEventListener("click", () => {
  if (selectedKeyframeTime === null) return;
  const idx = poseKeyframes.findIndex((k) => Math.abs(k.time - selectedKeyframeTime) < 1e-6);
  if (idx < 0) return;
  const removed = poseKeyframes[idx];
  // 削除対象のキーフレームだけを取り除く。配列の他の要素(=他の
  // キーフレーム)の内容には一切触れないため、他のキーフレームへの
  // 影響は無い
  poseKeyframes = poseKeyframes.filter((_, i) => i !== idx);
  pushUndo({ type: "keyframeDelete", removed });
  selectedKeyframeTime = null;
  updateDeleteKeyframeBtnState();
  drawTimelineRuler();
  if (!posePlaying) applyPoseAtTime(currentTime, true);
  statusEl.textContent = "選択したキーフレームを削除しました";
  setTimeout(() => { statusEl.textContent = defaultStatusText(); }, 1500);
});

// 3Dモデルの書き出し(.glb)は、メッシュ・マテリアル・ボーン構造のみを
// 対象とする。アニメーション(ポーズのキーフレーム)はモデルとは別データ
// として扱うため、ここではGLTFExporterにanimationsを一切渡さない
// (= 書き出されるGLBには常にアニメーションが含まれない)
const modelExportBtn = document.getElementById("modelExportBtn");
modelExportBtn.addEventListener("click", () => {
  closeFileMenu();
  const exporter = new GLTFExporter();
  exporter.parse(
    root,
    (result) => {
      const blob = new Blob([result], { type: "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${personInfo[activeActor].name || "humanoid"}.glb`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      statusEl.textContent = `${ACTOR_LABELS[activeActor]}のモデルを書き出しました`;
      setTimeout(() => { statusEl.textContent = defaultStatusText(); }, 3000);
    },
    (err) => {
      console.error(err);
      statusEl.textContent = "書き出しに失敗しました";
    },
    { binary: true }
  );
});

// ---------- アニメーションライブラリ(3Dモデルとは別データとして保存・書き出し) ----------
// 3Dモデル(メッシュ・マテリアル・ボーン構造。root/GLB書き出し対象)と
// アニメーション(ボーン名・キーフレーム・各フレームのTransform・FPS・長さ)を
// 同一データとして扱わず、完全に別の構造として保持する。
// アニメーション側のデータはボーン名だけをキーにしており、メッシュ等
// モデル固有の情報を一切含まないため、同じボーン構成(同じボーン名)を
// 持つ別モデルにもそのまま適用できる(applyPoseObjectは、渡されたポーズに
// 存在する/モデル側に存在するボーン名同士だけを照合して適用するため、
// ボーン構成が完全一致していなくても、共通するボーンだけに安全に適用される)。
//
// このアプリの既存タイムラインUIは30FPS・60フレーム固定のまま変更していない
// (「既存のUIは変更しない」という要件のため)。保存・書き出されるアニメーション
// データ自体にはfps/totalFramesを記録しておき、将来的に可変長のタイムラインへ
// 拡張できるようにしてある。インポート時に60フレームを超えるキーフレームは
// 末尾でクランプする
let animations = []; // [{ name, fps, totalFrames, keyframes: [{ time, pose }] }]

// 1人分のモーションは「立ち位置と向き」を含めずに書き出す(最初のキーフレームの位置・向きを原点にする)。
// 1人用のエディタでも、2人用のもう1人にも、そのまま使えるようにするため
function currentAnimationData(name) {
  const first = poseKeyframes.find((k) => k.modelPosition);
  const base = first ? { x: first.modelPosition[0], z: first.modelPosition[2], yaw: first.modelYaw || 0 } : { x: 0, z: 0, yaw: 0 };
  return {
    name,
    fps: FPS,
    totalFrames: TOTAL_FRAMES,
    rest: actorRest,
    keyframes: poseKeyframes.map((k) => ({
      time: k.time, pose: k.pose, ...keyExtra(k),
      modelPosition: k.modelPosition ? rotateXZ([k.modelPosition[0] - base.x, k.modelPosition[1], k.modelPosition[2] - base.z], -base.yaw) : null,
      ...(Number.isFinite(k.modelYaw) ? { modelYaw: wrapAngle(k.modelYaw - base.yaw) } : {}),
    })),
  };
}
function rotateXZ([x, y, z], yaw) {
  const c = Math.cos(yaw), n = Math.sin(yaw);
  return [x * c + z * n, y, -x * n + z * c];
}
// ---------- 骨の向きが違うモデルへの、姿勢の合わせ直し ----------
// 姿勢は「各ボーンの回転」なので、レスト姿勢の骨の向きが違うモデルにそのまま付けると体がねじれる。
// 元のモデルのレスト(rest)が分かるときは「レストから、どちらへどれだけ回したか」に直して付ける。
// 腕を下ろした姿勢とTポーズのように、腕・脚の向きが違うときは、その差も足す
function captureRest() {
  modelTransform.updateMatrixWorld(true);
  const inv = root.getWorldQuaternion(new THREE.Quaternion()).invert(), out = {};
  const round = (v) => Math.round(v * 1e5) / 1e5;
  for (const b of allBones) out[b.name] = {
    p: root.worldToLocal(b.getWorldPosition(new THREE.Vector3())).toArray().map(round),
    q: inv.clone().multiply(b.getWorldQuaternion(new THREE.Quaternion())).toArray().map(round),
    parent: b.parent && b.parent.isBone ? b.parent.name : null,
  };
  return out;
}
const RETARGET_LIMBS = { UpperArm: "Forearm", Forearm: "Hand", UpperLeg: "LowerLeg", LowerLeg: "Foot" };
function restOrder(rest) { // 親が先に来る順番
  const out = [], seen = new Set();
  const visit = (n) => { if (!n || seen.has(n) || !rest[n]) return; visit(rest[n].parent); seen.add(n); out.push(n); };
  Object.keys(rest).forEach(visit);
  return out;
}
const restQuat = (rest, n) => new THREE.Quaternion().fromArray(rest[n].q).normalize();
function restLocal(rest, n) {
  const q = restQuat(rest, n), p = rest[n].parent;
  return p && rest[p] ? restQuat(rest, p).invert().multiply(q) : q;
}
// 元のモデル(src)の姿勢を、今の人の骨に合わせて直す関数を返す。直す必要が無ければnull
function makeRetarget(src) {
  const dst = actorRest;
  if (!src || !dst) return null;
  const shared = Object.keys(dst).filter((n) => src[n]);
  if (shared.length === 0 || shared.every((n) => restLocal(src, n).angleTo(restLocal(dst, n)) < 0.05)) return null;
  const align = {};
  for (const side of ["Left", "Right"]) {
    for (const [part, next] of Object.entries(RETARGET_LIMBS)) {
      const a = side + part, b = side + next;
      if (![src, dst].every((r) => r[a] && r[b])) continue;
      const dir = (r) => new THREE.Vector3().fromArray(r[b].p).sub(new THREE.Vector3().fromArray(r[a].p)).normalize();
      align[a] = new THREE.Quaternion().setFromUnitVectors(dir(dst), dir(src));
    }
    if (align[`${side}Forearm`]) align[`${side}Hand`] = align[`${side}Forearm`];
  }
  const srcOrder = restOrder(src), dstOrder = restOrder(dst);
  const hips = (r) => (r.Hips ? r.Hips.p[1] : 1);
  const fn = (pose) => {
    const sw = {}, dw = {}, out = {};
    for (const n of srcOrder) {
      const local = pose[n] ? new THREE.Quaternion().fromArray(pose[n]) : restLocal(src, n);
      sw[n] = sw[src[n].parent] ? sw[src[n].parent].clone().multiply(local) : local;
    }
    for (const n of dstOrder) {
      const parent = dw[dst[n].parent];
      if (src[n]) {
        dw[n] = sw[n].clone().multiply(restQuat(src, n).invert());
        if (align[n]) dw[n].multiply(align[n]);
        dw[n].multiply(restQuat(dst, n));
      } else dw[n] = parent ? parent.clone().multiply(restLocal(dst, n)) : restLocal(dst, n);
      out[n] = (parent ? parent.clone().invert().multiply(dw[n]) : dw[n].clone()).normalize().toArray();
    }
    return out;
  };
  fn.scale = hips(dst) / Math.max(1e-3, hips(src)); // 移動の量は、腰の高さの比で合わせる
  return fn;
}

function motionUndoEntry() {
  return { type: "motion", before: poseKeyframes, placement: placementSnapshot(), pose: snapshotPose(), totalFrames: TOTAL_FRAMES };
}
function copyKeyframe(k) {
  return { time: k.time, pose: k.pose || null, modelPosition: k.modelPosition || null, ...keyExtra(k) };
}

// 1人分のモーションを、編集中の人に付ける。今の立ち位置から、今の向きで動く
function loadAnimationData(anim) {
  const undo = motionUndoEntry();
  setCurrentTime(0);
  applyPoseAtTime(0);
  const base = placementSnapshot();
  const keys = (anim.keyframes || []).map(copyKeyframe).filter((k) => k.time <= MAX_SECONDS + 1e-6).sort((a, b) => a.time - b.time);
  const fit = makeRetarget(anim.rest);
  for (const k of keys) {
    if (fit) {
      if (k.pose) k.pose = fit(k.pose);
      if (k.modelPosition) k.modelPosition = k.modelPosition.map((v) => v * fit.scale);
      delete k.ik; // IKターゲットは元のモデルの寸法なので、姿勢のほうを使う
    }
    if (k.modelPosition) {
      const p = rotateXZ(k.modelPosition, base.yaw);
      k.modelPosition = [p[0] + base.position[0], p[1], p[2] + base.position[2]];
      k.modelYaw = base.yaw + (k.modelYaw || 0);
    }
  }
  poseKeyframes = keys;
  selectedKeyframeTime = null;
  extendToKeyframes();
  modelTransform.position.y = 0;
  pushUndo({ ...undo, actor: curActor });
  applyPoseAtTime(0);
  updateDeleteKeyframeBtnState();
  drawTimelineRuler();
}

function refreshAnimSelect() {
  animSelectEl.innerHTML = "";
  if (animations.length === 0) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "(モーションなし)";
    animSelectEl.appendChild(opt);
    return;
  }
  for (const anim of animations) {
    const opt = document.createElement("option");
    opt.value = anim.name;
    opt.textContent = anim.name;
    animSelectEl.appendChild(opt);
  }
}

function saveCurrentAsAnimation(name) {
  const data = currentAnimationData(name);
  const existingIdx = animations.findIndex((a) => a.name === name);
  if (existingIdx >= 0) animations[existingIdx] = data;
  else animations.push(data);
  refreshAnimSelect();
  animSelectEl.value = name;
}

function animationToExportJSON(anim) {
  return {
    formatVersion: 1,
    type: "humanoid-pose-animation",
    name: anim.name,
    fps: anim.fps,
    totalFrames: anim.totalFrames,
    durationSeconds: anim.totalFrames / anim.fps,
    boneNames: allBones.map((b) => b.name),
    ...(anim.rest ? { rest: anim.rest } : {}), // 骨の向きが違うモデルへ付けるときに使う
    keyframes: anim.keyframes.map((k) => ({ frame: Math.round(k.time * anim.fps), time: k.time, pose: k.pose, modelPosition: k.modelPosition || null, ...keyExtra(k) })),
  };
}

function downloadJSON(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function importAnimationJSON(json) {
  loadAnimationData({ rest: json.rest || null, keyframes: (json.keyframes || []).map((k) => ({ time: k.time ?? k.frame / (json.fps || FPS), pose: k.pose || null, modelPosition: k.modelPosition || null, ...keyExtra(k) })) });
  if (json.name) {
    saveCurrentAsAnimation(json.name);
    animNameInputEl.value = json.name;
  }
}

// ---------- GLBのアニメーション(glTF animations)をモーションとして読み込む ----------
// GLB/glTFに含まれるアニメーションクリップを、このアプリのモーション形式
// ({ time, pose: {[ボーン名]:[x,y,z,w]}, modelPosition })へ変換する。
// 補間方式(LINEAR/STEP/CUBICSPLINE)に依存しないよう、AnimationMixerで
// 実際に再生して30fpsの各フレームで全ボーンの回転を読み取り、毎フレームを
// キーフレームにする。
// - 対象ノード: GLBのボーン(skinのjoint)と、現在のモデルと同名のノード
// - ルートのボーン(親がボーンでないもの)は、モデル読み込み時と同じく
//   アーマチュア等の親の変換を含めたワールド回転に直す
//   (loadModelFromGLTFSceneがルートボーンをワールド変換を保ったまま付け替えるため)
// - ルートのボーンの移動(Hipsのtranslationなど)は、レスト位置からの差分を
//   modelPosition(MOVE)として取り込む。移動しないクリップではMOVEは付けない
// - タイムラインより長いクリップは、タイムラインのほうを延ばして取り込む(最長60秒)
function animationsFromGLTF(gltf, fallbackName) {
  const clips = gltf.animations || [];
  const sceneRoot = gltf.scene;
  sceneRoot.updateMatrixWorld(true);
  const nodes = [];
  sceneRoot.traverse((o) => {
    if (o === sceneRoot || !o.name) return;
    if (o.isBone || boneNameToBone[o.name]) nodes.push(o);
  });
  const nodeSet = new Set(nodes);
  const isRootNode = (o) => !(o.parent && nodeSet.has(o.parent));
  const rootNodes = nodes.filter(isRootNode);
  const restWorldPos = new Map(rootNodes.map((o) => [o, o.getWorldPosition(new THREE.Vector3())]));
  const maxTime = MAX_SECONDS;
  const result = [];
  const usedNames = new Set();
  const tmpQ = new THREE.Quaternion();
  const tmpV = new THREE.Vector3();

  clips.forEach((clip, clipIdx) => {
    const mixer = new THREE.AnimationMixer(sceneRoot);
    const action = mixer.clipAction(clip);
    action.play();
    const duration = Math.min(clip.duration, maxTime);
    const lastFrame = Math.max(0, Math.round(duration * FPS));
    // ルートボーンにposition(translation)トラックがある場合だけMOVEを作る
    const movingRoots = rootNodes.filter((o) =>
      clip.tracks.some((t) => t.name === `${o.name}.position` || t.name.endsWith(`[${o.name}].position`)));
    const moveRoot = movingRoots[0] || null;
    const keyframes = [];
    for (let f = 0; f <= lastFrame; f++) {
      const time = f / FPS;
      mixer.setTime(time);
      sceneRoot.updateMatrixWorld(true);
      const pose = {};
      for (const o of nodes) {
        const q = isRootNode(o) ? o.getWorldQuaternion(tmpQ) : o.quaternion;
        pose[o.name] = [q.x, q.y, q.z, q.w];
      }
      let modelPosition = null;
      if (moveRoot) {
        moveRoot.getWorldPosition(tmpV).sub(restWorldPos.get(moveRoot));
        modelPosition = tmpV.toArray();
      }
      keyframes.push({ time, pose, modelPosition });
    }
    action.stop();
    mixer.uncacheRoot(sceneRoot);

    let name = clip.name || (clips.length > 1 ? `${fallbackName}_${clipIdx + 1}` : fallbackName);
    while (usedNames.has(name)) name += "_";
    usedNames.add(name);
    result.push({
      name,
      fps: FPS,
      totalFrames: lastFrame,
      keyframes,
      truncated: clip.duration > maxTime + 1e-6,
      matchedBones: Object.keys(keyframes[0] ? keyframes[0].pose : {}).filter((n) => boneNameToBone[n]).length,
    });
  });
  return result;
}

// GLBから取り出したモーションを一覧(animations)へ追加し、最初の1つを
// タイムラインへ読み込む。同名のモーションは置き換える
function importAnimationsFromGLTF(gltf, fallbackName) {
  const anims = animationsFromGLTF(gltf, fallbackName);
  if (anims.length === 0) throw new Error("アニメーションが含まれていません");
  for (const a of anims) {
    const data = { name: a.name, fps: a.fps, totalFrames: a.totalFrames, keyframes: a.keyframes };
    const idx = animations.findIndex((x) => x.name === a.name);
    if (idx >= 0) animations[idx] = data;
    else animations.push(data);
  }
  refreshAnimSelect();
  const first = anims[0];
  loadAnimationData(first);
  animSelectEl.value = first.name;
  animNameInputEl.value = first.name;
  return anims;
}

const fileMenuBtn = document.getElementById("fileMenuBtn");
const fileMenuEl = document.getElementById("fileMenu");
const animNameInputEl = document.getElementById("animNameInput");
const animSelectEl = document.getElementById("animSelect");
const animLoadBtn = document.getElementById("animLoadBtn");
const animExportBtn = document.getElementById("animExportBtn");
const animImportBtn = document.getElementById("animImportBtn");
const animImportFileEl = document.getElementById("animImportFile");

// 右上の⇩ボタンでメニューを開閉する。メニューの外(3Dビュー・タイムライン)を
// タップしたときも閉じる(その操作自体は通常どおり3Dビュー等へ伝わる)。
// closeFileMenu は関数宣言なので、先に定義されているモデル書き出しの
// ハンドラからも呼べる
function closeFileMenu() {
  fileMenuEl.classList.remove("open");
  fileMenuBtn.classList.remove("active");
}
fileMenuBtn.addEventListener("click", () => {
  fileMenuEl.classList.toggle("open");
  fileMenuBtn.classList.toggle("active", fileMenuEl.classList.contains("open"));
});
document.addEventListener("pointerdown", (evt) => {
  if (!fileMenuEl.classList.contains("open")) return;
  if (fileMenuEl.contains(evt.target) || fileMenuBtn.contains(evt.target)) return;
  closeFileMenu();
}, true);

// ---------- 設定メニュー(右上の⚙ボタン): Ground Constraint ----------
const settingsBtn = document.getElementById("settingsBtn");
const settingsMenuEl = document.getElementById("settingsMenu");
const groundEnabledEl = document.getElementById("groundEnabled");
const groundHeightEl = document.getElementById("groundHeight");
const groundVisibleEl = document.getElementById("groundVisible");
function closeSettingsMenu() {
  settingsMenuEl.classList.remove("open");
  settingsBtn.classList.remove("active");
}
settingsBtn.addEventListener("click", () => {
  settingsMenuEl.classList.toggle("open");
  settingsBtn.classList.toggle("active", settingsMenuEl.classList.contains("open"));
  if (settingsMenuEl.classList.contains("open")) closeFileMenu();
});
fileMenuBtn.addEventListener("click", () => { if (fileMenuEl.classList.contains("open")) closeSettingsMenu(); });
document.addEventListener("pointerdown", (evt) => {
  if (!settingsMenuEl.classList.contains("open")) return;
  if (settingsMenuEl.contains(evt.target) || settingsBtn.contains(evt.target)) return;
  closeSettingsMenu();
}, true);
function syncGroundUI() {
  groundEnabledEl.checked = groundSettings.enabled;
  groundHeightEl.value = String(groundSettings.height);
  groundVisibleEl.checked = groundSettings.visible;
}
function setGroundSettings(patch) {
  Object.assign(groundSettings, patch);
  saveGroundSettings();
  updateGroundVisual();
  forEachActor(applyGroundConstraint);
  syncGroundUI();
}
groundEnabledEl.addEventListener("change", () => setGroundSettings({ enabled: groundEnabledEl.checked }));
groundVisibleEl.addEventListener("change", () => setGroundSettings({ visible: groundVisibleEl.checked }));
groundHeightEl.addEventListener("change", () => {
  const v = parseFloat(groundHeightEl.value);
  setGroundSettings({ height: Number.isFinite(v) ? Math.max(-5, Math.min(5, v)) : 0 });
});
syncGroundUI();

// ボーンの印(水色ボール)の大きさ
const boneDotSizeEl = document.getElementById("boneDotSize");
const boneDotSizeOutEl = document.getElementById("boneDotSizeOut");
function setBoneDotSize(v) {
  boneDotSize = cleanBoneDotSize(v);
  try { localStorage.setItem(BONE_DOT_SIZE_KEY, String(boneDotSize)); } catch (e) { /* 動作には影響しない */ }
  syncBoneDotSizeUI();
}
function syncBoneDotSizeUI() {
  boneDotSizeEl.value = String(boneDotSize);
  boneDotSizeOutEl.textContent = `${boneDotSize}%`;
}
boneDotSizeEl.addEventListener("pointerdown", () => settingsMenuEl.classList.add("peek"));
for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, () => settingsMenuEl.classList.remove("peek"));
boneDotSizeEl.addEventListener("input", () => setBoneDotSize(parseFloat(boneDotSizeEl.value)));
document.getElementById("boneDotSizeReset").addEventListener("click", () => setBoneDotSize(BONE_DOT_SIZE_DEFAULT));
syncBoneDotSizeUI();

animLoadBtn.addEventListener("click", () => {
  closeFileMenu();
  const anim = animations.find((a) => a.name === animSelectEl.value);
  if (!anim) return;
  loadAnimationData(anim);
  animNameInputEl.value = anim.name;
  statusEl.textContent = `アニメーション「${anim.name}」をタイムラインへ読み込みました`;
  setTimeout(() => { statusEl.textContent = defaultStatusText(); }, 2500);
});

animExportBtn.addEventListener("click", () => {
  closeFileMenu();
  const name = animNameInputEl.value.trim() || "animation";
  const json = animationToExportJSON(currentAnimationData(name));
  downloadJSON(json, `${name}.json`);
  statusEl.textContent = `${ACTOR_LABELS[activeActor]}のモーション ${name}.json を書き出しました`;
  setTimeout(() => { statusEl.textContent = defaultStatusText(); }, 2500);
});

animImportBtn.addEventListener("click", () => { closeFileMenu(); animImportFileEl.click(); });
animImportFileEl.addEventListener("change", async () => {
  const file = animImportFileEl.files && animImportFileEl.files[0];
  animImportFileEl.value = "";
  if (!file) return;
  // JSON(このアプリの形式)か、GLB/glTF(含まれるアニメーション)かを
  // 拡張子と先頭4バイト("glTF")で判別する
  const buffer = await file.arrayBuffer();
  const head = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
  const isGLB = String.fromCharCode(...head) === "glTF";
  const lowerName = file.name.toLowerCase();
  const isGLTF = isGLB || lowerName.endsWith(".glb") || lowerName.endsWith(".gltf");
  let delay = 2500;
  try {
    if (isGLTF) {
      const gltf = await new Promise((resolve, reject) => gltfLoader.parse(buffer, "", resolve, reject));
      const baseName = file.name.replace(/\.(glb|gltf)$/i, "") || "animation";
      const anims = importAnimationsFromGLTF(gltf, baseName);
      const first = anims[0];
      let msg = anims.length > 1
        ? `「${file.name}」から${anims.length}個のモーションを読み込みました(「${first.name}」を表示中)`
        : `「${file.name}」のモーション「${first.name}」を読み込みました`;
      if (first.matchedBones < allBones.length) msg += `(一致したボーン${first.matchedBones}/${allBones.length}本)`;
      if (anims.some((a) => a.truncated)) msg += `。${MAX_SECONDS}秒を超える部分は取り込んでいません`;
      statusEl.textContent = msg;
      delay = 5000;
    } else {
      const json = JSON.parse(new TextDecoder().decode(buffer));
      if (json.type === PROJECT_TYPE) {
        statusEl.textContent = await loadProject(json);
        delay = 6000;
      } else {
        if (!Array.isArray(json.keyframes)) throw new Error("モーションのファイルではありません");
        importAnimationJSON(json);
        statusEl.textContent = `「${json.name || file.name}」を${ACTOR_LABELS[activeActor]}に読み込みました`;
      }
    }
  } catch (err) {
    console.error(err);
    statusEl.textContent = isGLTF
      ? `GLBのモーションを読み込めませんでした${err && err.message ? `: ${err.message}` : ""}`
      : `読み込めませんでした${err && err.message ? `: ${err.message}` : ""}`;
    delay = 6000;
  }
  setTimeout(() => { statusEl.textContent = defaultStatusText(); }, delay);
});

refreshAnimSelect();

// ---------- 同梱アニメーション(assets/animations/<名前>.json) ----------
// 書き出しと同じ形式のJSONをアプリに同梱しておき、起動時にアニメーション
// 管理パネルの一覧へ追加する(📂でタイムラインへ読込→▶で再生→📤で書き出し)。
// index.html?anim=<名前> を開いた場合は、そのアニメーションを最初から
// タイムラインへ読み込み、アニメーション名欄にも名前を入れておく
// (そのまま📤を押すと <名前>.json として書き出せる)
const BUILTIN_ANIMATIONS = ["leftPunch", "leftPunch1", "rightLowKick", "rightHighKick", "jump", "leftJab", "fightStance"];
// 初期モデルの読み込み(?model=指定時は非同期)が終わる前にアニメーションを
// タイムラインへ読み込むと、モデル差し替え時のclearCurrentModelでキーフレームが
// 消えてしまうため、?anim=の読み込みはモデルの準備完了を待ってから行う
let resolveInitialModelReady;
const initialModelReady = new Promise((resolve) => { resolveInitialModelReady = resolve; });
const initialAnimName = new URLSearchParams(location.search).get("anim");
const libraryRest = fetch("./assets/animations/_rest.json").then((r) => (r.ok ? r.json() : null)).catch(() => null); // 付属モーションを作った人形の、レスト姿勢
for (const animName of BUILTIN_ANIMATIONS) {
  fetch(`./assets/animations/${animName}.json`)
    .then((res) => {
      if (!res.ok) throw new Error(`${animName}.json: ${res.status}`);
      return res.json();
    })
    .then(async (json) => {
      const fps = json.fps || FPS;
      const anim = {
        name: json.name || animName,
        rest: await libraryRest,
        fps,
        totalFrames: json.totalFrames || TOTAL_FRAMES,
        keyframes: (json.keyframes || []).map((k) => ({ time: k.time ?? k.frame / fps, pose: k.pose || null, modelPosition: k.modelPosition || null, ...keyExtra(k) })),
      };
      if (!animations.some((a) => a.name === anim.name)) animations.push(anim);
      // 読み込みの完了順に関わらず、一覧は BUILTIN_ANIMATIONS の順に並べる
      // (同梱以外のアニメーションは後ろに、保存した順のまま残る)
      const order = (a) => { const i = BUILTIN_ANIMATIONS.indexOf(a.name); return i < 0 ? Infinity : i; };
      animations.sort((a, b) => order(a) - order(b));
      refreshAnimSelect();
      if (initialAnimName === anim.name) return initialModelReady.then(() => {
        loadAnimationData(anim);
        animSelectEl.value = anim.name;
        animNameInputEl.value = anim.name;
        statusEl.textContent = `アニメーション「${anim.name}」を読み込みました(▶で再生)`;
        setTimeout(() => { statusEl.textContent = defaultStatusText(); }, 3000);
      });
    })
    .catch((err) => console.error("同梱アニメーションの読み込みに失敗しました", err));
}

// ---------- GLBインポート(モデルの差し替え) ----------
// 読み込んだGLBのボーン名・本数が今のモデルと一致していなくても、
// applyPoseObject等が存在するボーン名だけを安全に適用する既存の仕組み
// (「別モデルへの再利用を見据えた設計」を参照)があるため、ここでは
// 特にボーン構成の互換性チェックは行わない。読み込みに成功したら
// 現在のモデル(ボクサー、または以前に読み込んだ別のモデル)を完全に
// 差し替える
const modelImportBtn = document.getElementById("modelImportBtn");
const importModelFileEl = document.getElementById("importModelFile");
const gltfLoader = new GLTFLoader();

// ---------- 2人編集: 人の切り替え ----------
const personInfo = Array.from({ length: ACTOR_COUNT }, () => ({ name: "", key: null })); // key: 内蔵モデルの名前(ファイルから読み込んだときはnull)
const personBtns = [document.getElementById("person1Btn"), document.getElementById("person2Btn")];

// 編集する人を切り替える。もう1人の姿勢・位置・キーフレームには触れない
function setActiveActor(i) {
  if (i === activeActor && i === curActor) return;
  if (activeRingDrag) setRingHighlight(activeRingDrag.key, false);
  activeRingDrag = null; modelDrag = null; pointerDownInfo = null; ikDrag = null; keyframeDragState = null;
  setSelectedBone(null);
  ikSelected = null;
  boneDisplayGroup.visible = false;
  activeActor = i;
  swapActorVars(i);
  rebuildBoneSelect();
  setSelectedBone(null);
  buildMorphUI();
  refreshIkUI();
  updateDeleteKeyframeBtnState();
  syncPersonUI();
  drawTimelineRuler();
  statusEl.textContent = defaultStatusText();
}
function syncPersonUI() {
  personBtns.forEach((b, i) => {
    b.classList.toggle("on", i === activeActor);
    b.setAttribute("aria-pressed", String(i === activeActor));
    b.querySelector("small").textContent = personInfo[i].name || "モデルなし";
  });
  for (const el of document.querySelectorAll(".personName")) el.textContent = ACTOR_LABELS[activeActor];
  syncPlaceUI();
}
personBtns.forEach((b, i) => b.addEventListener("click", () => setActiveActor(i)));

// ---------- 2人編集: 立ち位置と向き(「配置」パネル) ----------
let placeMode = false;
const placeBtn = document.getElementById("placeBtn");
const placePanel = document.getElementById("placePanel");
const yawRange = document.getElementById("yawRange");
const yawOut = document.getElementById("yawOut");
function placementSnapshot() {
  return { position: modelTransform.position.toArray(), yaw: modelTransform.rotation.y };
}
function applyPlacement(p) {
  modelTransform.position.fromArray(p.position);
  modelTransform.rotation.y = p.yaw;
  syncPlaceUI();
}
function syncPlaceUI() {
  if (curActor !== activeActor || document.activeElement === yawRange && yawBefore) return;
  const deg = Math.round(THREE.MathUtils.radToDeg(wrapAngle(modelTransform.rotation.y)));
  yawRange.value = String(deg);
  yawOut.textContent = `${deg}°`;
}
let yawBefore = null;
yawRange.addEventListener("input", () => {
  if (!yawBefore) yawBefore = placementSnapshot();
  modelTransform.rotation.y = THREE.MathUtils.degToRad(Number(yawRange.value));
  yawOut.textContent = `${yawRange.value}°`;
});
yawRange.addEventListener("change", () => {
  if (yawBefore) pushUndo({ type: "placement", before: yawBefore });
  yawBefore = null;
});
function turnTo(yaw) {
  const before = placementSnapshot();
  modelTransform.rotation.y = wrapAngle(yaw);
  pushUndo({ type: "placement", before });
  syncPlaceUI();
}
document.getElementById("faceBtn").addEventListener("click", () => {
  const other = withActor(1 - activeActor, () => modelTransform.position.clone());
  const d = other.sub(modelTransform.position);
  if (Math.hypot(d.x, d.z) > 1e-4) turnTo(Math.atan2(d.x, d.z));
});
document.getElementById("turnBtn").addEventListener("click", () => turnTo(modelTransform.rotation.y + Math.PI));
document.getElementById("fitBtn").addEventListener("click", () => fitViewToActors());
function setPlaceMode(on) {
  placeMode = on;
  placePanel.hidden = !on;
  placeBtn.setAttribute("aria-pressed", String(on));
  if (on) { setMorphPanelOpen(false); setSelectedBone(null); }
  controls.enabled = !selectedBone;
  statusEl.textContent = defaultStatusText();
}
placeBtn.addEventListener("click", () => setPlaceMode(!placeMode));
morphBtn.addEventListener("click", () => { if (!morphPanel.hidden && placeMode) setPlaceMode(false); }); // 同じ場所に出るパネルなので、片方だけ開く

// 指の場所にいる人(関節の近く。ボーンなしモデルは外形の箱)。重なっているときは、指にいちばん近い人
function pickActorAt(clientX, clientY) {
  setRaycasterFromClient(clientX, clientY, viewAt(clientX, clientY));
  const ray = raycaster.ray;
  let best = null, bestDist = 0.2;
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  forEachActor((i) => {
    if (allMeshes.length === 0) return;
    let d = Infinity;
    if (allBones.length === 0) {
      if (ray.intersectBox(new THREE.Box3().setFromObject(root), v)) d = 0.19;
    } else for (const b of allBones) {
      b.getWorldPosition(v);
      d = Math.min(d, ray.distanceToPoint(v));
      if (b.parent && b.parent.isBone) d = Math.min(d, Math.sqrt(ray.distanceSqToSegment(b.parent.getWorldPosition(w), v)));
    }
    if (d < bestDist) { best = i; bestDist = d; }
  });
  return best;
}
// FREE CAMERAで、床に平行な面の上を指がどれだけ動いたか
function floorDelta(drag, clientX, clientY) {
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -Math.max(drag.startPosition.y, 0) - 0.9);
  const hit = (x, y) => { setRaycasterFromClient(x, y, "free"); return raycaster.ray.intersectPlane(plane, new THREE.Vector3()); };
  const a = hit(drag.startClientX, drag.startClientY), b = hit(clientX, clientY);
  const flat = screenDeltaToWorld("free", clientX - drag.startClientX, 0, drag.startPosition); // 床が見えない角度では、左右だけ動かす
  flat.y = 0;
  if (Math.abs(raycaster.ray.direction.y) < 0.15 || !a || !b) return flat;
  return b.sub(a).clampLength(0, 20);
}

// ---------- タイムラインの長さ ----------
const lengthInput = document.getElementById("lengthInput");
function setTotalFrames(n) {
  TOTAL_FRAMES = Math.max(FPS, Math.min(MAX_SECONDS * FPS, Math.round(n)));
  clampTimelineView();
  lengthInput.value = String(+(TOTAL_FRAMES / FPS).toFixed(2));
  setCurrentTime(currentTime);
}
function lastKeyTime() {
  let last = 0;
  for (let i = 0; i < ACTOR_COUNT; i++) for (const k of keyframesOf(i)) last = Math.max(last, k.time);
  return last;
}
function extendToKeyframes() {
  const need = frameOf(lastKeyTime());
  if (need > TOTAL_FRAMES) setTotalFrames(Math.ceil(need / FPS) * FPS);
}
lengthInput.addEventListener("change", () => {
  const v = parseFloat(lengthInput.value), need = frameOf(lastKeyTime());
  let n = Number.isFinite(v) ? Math.round(v * FPS) : TOTAL_FRAMES;
  if (n < need) { n = need; say(`${need} フレームにキーフレームがあるので、それより短くはできません`, 4000); }
  setTotalFrames(n);
  if (!posePlaying) applyPoseAtTime(currentTime);
});
lenBtn.addEventListener("click", () => {
  settingsMenuEl.classList.add("open");
  settingsBtn.classList.add("active");
  lengthInput.focus();
  lengthInput.select();
});
// 再生する範囲: 2人のキーフレーム全体(いちばん早いもの〜いちばん遅いもの)
function playRange() {
  let first = Infinity, last = -Infinity;
  for (let i = 0; i < ACTOR_COUNT; i++) for (const k of keyframesOf(i)) { first = Math.min(first, k.time); last = Math.max(last, k.time); }
  return Number.isFinite(first) ? { any: true, first, last } : { any: false, first: 0, last: TOTAL_FRAMES / FPS };
}

// ---------- 2人編集: モデルの読み込み(人ごと) ----------
const BUILTIN_MODELS = [
  ["ushiwakamaru", "牛若丸"], ["benkei", "弁慶"], ["anime_boy", "アニメ少年"], ["anime_girl", "アニメ少女"],
  ["boxer", "ボクサー"], ["box_usa", "ボクサーUSA"], ["china", "チャイナ"], ["doll", "人形"],
];
const builtinLabel = (key) => (BUILTIN_MODELS.find((m) => m[0] === key) || [key, key])[1];
const loadToken = Array(ACTOR_COUNT).fill(0); // 続けて選び直したとき、後から選んだほうだけを残す
const parseGLB = (buffer) => new Promise((resolve, reject) => gltfLoader.parse(buffer, "", resolve, reject));

function installModel(i, gltfScene, info) {
  const shown = activeActor;
  setActiveActor(i);
  try {
    // 関節の軸などはレスト姿勢のワールド座標から求めるので、位置と向きを原点に戻した状態で組み込む
    const place = placementSnapshot();
    modelTransform.position.set(0, 0, 0);
    modelTransform.rotation.y = 0;
    groundAdjust.position.y = 0;
    modelTransform.updateMatrixWorld(true);
    try { loadModelFromGLTFScene(gltfScene); actorRest = captureRest(); } finally { applyPlacement(place); }
    undoStack = undoStack.filter((e) => e.actor !== i || !["rotateBone", "pastePose", "ikDrag"].includes(e.type)); // 前のモデルの姿勢には戻せない
    personInfo[i] = info;
    // 付いているモーションは、ボーンの名前が合うモデルなら残す
    const posed = poseKeyframes.find((k) => k.pose && Object.keys(k.pose).length > 0);
    if (posed && allBones.length > 0) {
      const names = Object.keys(posed.pose);
      if (names.filter((n) => boneNameToBone[n]).length < names.length * 0.4) {
        pushUndo(motionUndoEntry());
        poseKeyframes = [];
        selectedKeyframeTime = null;
      }
    }
    poseDirty = false;
    applyPoseAtTime(currentTime, true);
    updateUndoBtnState();
  } finally {
    setActiveActor(shown);
    syncPersonUI();
    drawTimelineRuler();
  }
}
async function loadBuiltinModel(i, key) {
  const token = ++loadToken[i];
  statusEl.textContent = `${ACTOR_LABELS[i]}に「${builtinLabel(key)}」を読み込み中...`;
  const url = `./assets/${key}_rigged.glb`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const gltf = await parseGLB(await res.arrayBuffer());
  if (token !== loadToken[i]) return false;
  installModel(i, gltf.scene, { name: builtinLabel(key), key });
  return true;
}
const modelLoadedText = (i) => withActor(i, () => `${ACTOR_LABELS[i]}に「${personInfo[i].name}」を読み込みました(${allBones.length ? `ボーン${allBones.length}本` : "ボーンなし・位置と向きだけ動かせます"})`);
const PERSON_STORE_KEY = "motion-editor-duo.persons";
function rememberPersons() { // 次に開いたときも同じ組み合わせで始める(内蔵モデルだけ)
  try { localStorage.setItem(PERSON_STORE_KEY, JSON.stringify(personInfo.map((p) => p.key))); } catch (e) { /* 動作には影響しない */ }
}

const builtinSelect = document.getElementById("builtinSelect");
for (const [key, label] of BUILTIN_MODELS) builtinSelect.add(new Option(label, key));
document.getElementById("builtinLoadBtn").addEventListener("click", async () => {
  closeFileMenu();
  const i = activeActor;
  try {
    if (!(await loadBuiltinModel(i, builtinSelect.value))) return;
    rememberPersons();
    fitViewToActors();
    say(modelLoadedText(i), 3000);
  } catch (err) {
    console.error(err);
    say("モデルを読み込めませんでした。通信の状態を確かめて、もう一度お試しください", 6000);
  }
});
modelImportBtn.addEventListener("click", () => { closeFileMenu(); importModelFileEl.click(); });
importModelFileEl.addEventListener("change", async () => {
  const file = importModelFileEl.files && importModelFileEl.files[0];
  importModelFileEl.value = "";
  if (!file) return;
  const i = activeActor, token = ++loadToken[i];
  statusEl.textContent = `「${file.name}」を読み込み中...`;
  try {
    const gltf = await parseGLB(await file.arrayBuffer());
    if (token !== loadToken[i]) return;
    installModel(i, gltf.scene, { name: file.name.replace(/\.(glb|gltf)$/i, ""), key: null });
    rememberPersons();
    fitViewToActors();
    say(modelLoadedText(i), 3000);
  } catch (err) {
    console.error("GLBモデルの読み込みに失敗しました", err);
    say(err && err.message ? `読み込めませんでした: ${err.message}` : "GLBモデルの読み込みに失敗しました", 6000);
  }
});
// 1人だけで使うとき: 編集中の人のモデルとモーションを消す
document.getElementById("personClearBtn").addEventListener("click", () => {
  closeFileMenu();
  if (poseKeyframes.length > 0 && !confirm(`${ACTOR_LABELS[activeActor]}のモデルとキーフレーム${poseKeyframes.length}個を消します。元に戻せません。よろしいですか?`)) return;
  loadToken[activeActor]++;
  clearCurrentModel();
  poseKeyframes = [];
  selectedKeyframeTime = null;
  poseDirty = false;
  undoStack = undoStack.filter((e) => e.actor !== activeActor && e.type !== "group");
  personInfo[activeActor] = { name: "", key: null };
  updateUndoBtnState();
  updateDeleteKeyframeBtnState();
  rememberPersons();
  syncPersonUI();
  fitViewToActors();
  drawTimelineRuler();
  say(`${ACTOR_LABELS[activeActor]}を外しました`);
});
document.getElementById("motionClearBtn").addEventListener("click", () => {
  closeFileMenu();
  if (poseKeyframes.length === 0) { say(`${ACTOR_LABELS[activeActor]}のキーフレームはありません`); return; }
  pushUndo(motionUndoEntry());
  poseKeyframes = [];
  selectedKeyframeTime = null;
  updateDeleteKeyframeBtnState();
  drawTimelineRuler();
  say(`${ACTOR_LABELS[activeActor]}のキーフレームを全部消しました(元に戻すボタンで戻せます)`, 3500);
});

// ---------- 2人分をまとめて保存・読み込み ----------
// 2人のモーション・位置・向き・使ったモデルの名前・視点を1つのJSONに入れる(モデル本体は入らない)
const PROJECT_TYPE = "humanoid-duo-project";
function projectToJSON(name) {
  const persons = [];
  forEachActor((i) => persons.push({
    label: ACTOR_LABELS[i],
    model: { ...personInfo[i] },
    boneNames: allBones.map((b) => b.name),
    placement: placementSnapshot(),
    pose: snapshotPose(), // キーフレームがまだ無い人の、今の姿勢
    morph: getMorphWeights(),
    keyframes: poseKeyframes.map((k) => ({ frame: frameOf(k.time), ...copyKeyframe(k) })),
  }));
  return {
    formatVersion: 1, type: PROJECT_TYPE, name, fps: FPS, totalFrames: TOTAL_FRAMES, durationSeconds: TOTAL_FRAMES / FPS,
    currentFrame: frameOf(currentTime),
    camera: { position: camera.position.toArray(), target: controls.target.toArray(), fov: camera.fov },
    persons,
  };
}
async function loadProject(json) {
  if (!Array.isArray(json.persons)) throw new Error("2人分のデータが入っていません");
  posePlaying = false;
  const missing = [];
  const n = Math.min(ACTOR_COUNT, json.persons.length);
  // 内蔵モデルは自動で読み込む。ファイルから読み込んだモデルは入っていないので、今のモデルのまま動きを付ける
  await Promise.all(json.persons.slice(0, n).map(async (p, i) => {
    const m = p.model || {};
    if (m.key && BUILTIN_MODELS.some((b) => b[0] === m.key)) {
      if (personInfo[i].key !== m.key) await loadBuiltinModel(i, m.key);
    } else if (m.name && m.name !== personInfo[i].name) missing.push(`${ACTOR_LABELS[i]}は「${m.name}」`);
  }));
  setSelectedBone(null);
  const lastFrame = Math.max(0, ...json.persons.slice(0, n).flatMap((p) => (p.keyframes || []).map((k) => frameOf(k.time))));
  setTotalFrames(Math.max(json.totalFrames || 0, lastFrame, FPS));
  for (let i = 0; i < n; i++) withActor(i, () => {
    const p = json.persons[i];
    poseKeyframes = (p.keyframes || []).map(copyKeyframe).sort((a, b) => a.time - b.time);
    selectedKeyframeTime = null;
    poseDirty = false;
    if (p.placement) applyPlacement(p.placement);
    if (p.pose) applyPoseObject(p.pose);
    if (p.morph) setMorphWeights(p.morph);
    // IKで作ったキーフレームがある手足は、IK MODEで開く
    for (const l of IK_NAMES) ikState[l].mode = ikAvailable(l) && poseKeyframes.some((k) => k.ik && k.ik[l]) ? "IK" : "FK";
    ikSyncAllFromPose();
  });
  undoStack = [];
  setCurrentTime(timeOfFrame(json.currentFrame || 0));
  applyPoseAtTime(currentTime);
  fitViewToActors();
  if (json.camera) {
    controls.target.fromArray(json.camera.target);
    camera.position.fromArray(json.camera.position);
    cutFitted = true; // 保存したときの視点をそのまま使う
    controls.update();
  }
  buildMorphUI(); refreshIkUI(); syncPersonUI(); updateUndoBtnState(); updateDeleteKeyframeBtnState(); drawTimelineRuler();
  if (json.name) projectNameEl.value = json.name;
  return missing.length
    ? `動きを読み込みました。${missing.join("、")}で作られています。右上のメニューからそのモデルを読み込んでください`
    : `「${json.name || "2人分"}」を読み込みました`;
}
const projectNameEl = document.getElementById("projectNameInput");
const projectName = () => projectNameEl.value.trim().replace(/[\\/:*?"<>|]/g, "_") || "cut";
document.getElementById("projectSaveBtn").addEventListener("click", () => {
  closeFileMenu();
  const name = projectName();
  downloadJSON(projectToJSON(name), `${name}.json`);
  say(`2人分を ${name}.json に保存しました`, 3000);
});
document.getElementById("projectOpenBtn").addEventListener("click", () => { closeFileMenu(); animImportFileEl.click(); });

// ---------- カットの画像保存(16:9) ----------
// 金色の枠の中を、文字・リング・ボーンの印なしのPNG(1920×1080)で保存する
let cutMode = false, cutReturnSingle = false;
const CUT_W = 1920, CUT_H = 1080;
const cutBtn = document.getElementById("cutBtn"), cutFrame = document.getElementById("cutFrame"), cutBar = document.getElementById("cutBar");
const cutBgBtn = document.getElementById("cutBgBtn"), cutFloorBtn = document.getElementById("cutFloorBtn");
const cutStyle = { white: true, floor: true };
const EDITOR_BG = scene.background, CUT_BG = new THREE.Color(0xffffff);
const cutGrid = new THREE.GridHelper(10, 20, 0xb4bcc8, 0xd9dee6);
cutGrid.visible = false;
scene.add(cutGrid);
// FREE CAMERAの画面の中で、保存される範囲
function cutRect() {
  const v = viewLayout.free, w = Math.min(v.w, v.h * CUT_W / CUT_H), h = w * CUT_H / CUT_W;
  return { x: v.x + (v.w - w) / 2, y: v.y + (v.h - h) / 2, w, h };
}
function updateEditorVisibility() {
  const edit = !cutMode, white = cutMode && cutStyle.white;
  scene.background = white ? CUT_BG : EDITOR_BG;
  cursorMarker.visible = edit;
  ikHandleGroup.visible = edit;
  if (!edit) { selectionGizmo.visible = false; boneDisplayGroup.visible = false; }
  grid.visible = edit || (!white && cutStyle.floor);
  cutGrid.visible = white && cutStyle.floor;
  cutGrid.position.y = groundSettings.height;
  groundPlane.visible = edit && groundSettings.visible;
  if (cutMode) {
    const r = cutRect();
    Object.assign(cutFrame.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  }
}
function syncCutUI() {
  cutBgBtn.textContent = cutStyle.white ? "背景: 白" : "背景: 暗い";
  cutFloorBtn.textContent = cutStyle.floor ? "床の線: あり" : "床の線: なし";
}
function setCutMode(on) {
  if (cutMode === on) return;
  if (on) {
    setPlaceMode(false);
    setMorphPanelOpen(false);
    setSelectedBone(null);
    cutReturnSingle = singleView;
    singleView = true; // 枠を大きく見せるため1画面にする(保存してある表示の設定は変えない)
  } else singleView = cutReturnSingle;
  cutMode = on;
  document.body.classList.toggle("cut-mode", on);
  cutFrame.hidden = cutBar.hidden = !on;
  cutBtn.setAttribute("aria-pressed", String(on));
  syncCutUI();
  applyLayoutMode();
  if (on && !cutFitted) { // 縦画面では枠が細くなるので、最初だけ、2人の全身が枠に入る距離まで下がる
    cutFitted = true;
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * cutRect().h / viewLayout.free.h;
    const need = Math.max(viewHalf.y, viewHalf.x * CUT_H / CUT_W) / t + viewHalf.z;
    const off = camera.position.clone().sub(controls.target);
    if (off.length() < need) camera.position.copy(controls.target).add(off.setLength(need));
    controls.maxDistance = Math.max(controls.maxDistance, need * 2);
    controls.update();
  }
  statusEl.textContent = defaultStatusText();
}
cutBtn.addEventListener("click", () => setCutMode(!cutMode));
document.getElementById("cutCloseBtn").addEventListener("click", () => setCutMode(false));
cutBgBtn.addEventListener("click", () => { cutStyle.white = !cutStyle.white; syncCutUI(); });
cutFloorBtn.addEventListener("click", () => { cutStyle.floor = !cutStyle.floor; syncCutUI(); });
function renderCutCanvas() {
  const r = cutRect(), cam = camera.clone();
  cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * r.h / viewLayout.free.h));
  cam.aspect = CUT_W / CUT_H;
  cam.updateProjectionMatrix();
  updateEditorVisibility();
  const ratio = renderer.getPixelRatio();
  const out = document.createElement("canvas");
  out.width = CUT_W; out.height = CUT_H;
  renderer.setScissorTest(false);
  renderer.setPixelRatio(1);
  renderer.setSize(CUT_W, CUT_H, false);
  renderer.setViewport(0, 0, CUT_W, CUT_H);
  renderer.render(scene, cam);
  out.getContext("2d").drawImage(renderer.domElement, 0, 0); // 描画した直後に写し取る
  renderer.setPixelRatio(ratio);
  resize();
  return out;
}
document.getElementById("cutSaveBtn").addEventListener("click", async () => {
  const blob = await new Promise((resolve) => renderCutCanvas().toBlob(resolve, "image/png"));
  if (!blob) { say("画像を作れませんでした", 4000); return; }
  const filename = `${projectName()}_f${String(frameOf(currentTime)).padStart(4, "0")}.png`;
  // スマホでは共有画面から「画像を保存」で写真に入れられる。使えない環境ではファイルとして保存する
  const file = new File([blob], filename, { type: "image/png" });
  if (window.matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); say(`${filename} を渡しました`); return; }
    catch (err) { if (err && err.name === "AbortError") return; }
  }
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  say(`${filename} を保存しました`);
});

window.__duo = {
  get active() { return activeActor; }, setActive: setActiveActor, withActor, keyframesOf, personInfo,
  loadBuiltinModel, installModel, parseGLB, projectToJSON, loadProject, setTotalFrames, renderCutCanvas, cutRect, fitViewToActors,
  placement: (i) => withActor(i, placementSnapshot), setPlacement: (i, p) => withActor(i, () => applyPlacement(p)),
  pose: (i) => withActor(i, snapshotPose), pickActorAt, setCutMode, setPlaceMode,
};

// ---------- リサイズ ----------
// レンダラーのサイズは、ウィンドウ全体ではなく#viewportArea(3Dビュー専用領域、
// タイムラインドックを除いた残り全体)の実サイズに合わせる。これにより
// タイムラインと3Dビューは常に重ならない
function resize() {
  const w = viewportArea.clientWidth, h = viewportArea.clientHeight;
  renderer.setSize(w, h);
  layoutViews();
}
window.addEventListener("resize", resize);
if (window.visualViewport) window.visualViewport.addEventListener("resize", resize);
resize();
setCurrentTime(0); // 初期状態のフレーム表示・目盛を描画しておく
updateUndoBtnState(); // 初期状態ではUndo履歴が空のためボタンを無効化しておく
updateDeleteKeyframeBtnState(); // 初期状態ではキーフレーム未選択のためボタンを無効化しておく
// ---------- 2人目の用意と、最初のモデルの読み込み ----------
// URLで指定できる: index.html?p1=ushiwakamaru&p2=benkei (指定が無ければ、前回選んだ内蔵モデル)
actors[1] = {
  ...captureActor(), ...createActorGroups(), boneDisplayGroup: createBoneDisplayGroup(),
  boneHandleOffsets: new Map(), ikState: createIkState(), ikHandGeom: {}, actorRest: null,
  poseKeyframes: [], allBones: [], allMeshes: [], boneHitProxies: [], boneMarkers: [], boneLinePairs: [], fingerRig: [], morphNames: [], // 配列は1人目と共有しない
};
withActor(0, () => applyPlacement({ position: [-0.7, 0, 0], yaw: Math.PI / 2 }));
withActor(1, () => applyPlacement({ position: [0.7, 0, 0], yaw: -Math.PI / 2 })); // 向かい合わせに立たせる
setTotalFrames(TOTAL_FRAMES);
syncPersonUI();
updateGizmoAxesForSelection();
{
  const params = new URLSearchParams(location.search), known = (k) => BUILTIN_MODELS.some((m) => m[0] === k);
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(PERSON_STORE_KEY) || "[]") || []; } catch (e) { /* 初期値のまま */ }
  const keys = ["anime_boy", "boxer"].map((d, i) => [params.get(`p${i + 1}`), saved[i], d].find(known));
  fitViewToActors();
  Promise.allSettled(keys.map((k, i) => loadBuiltinModel(i, k))).then((results) => {
    const failed = results.map((r, i) => (r.status === "rejected" ? ACTOR_LABELS[i] : null)).filter(Boolean);
    for (const r of results) if (r.status === "rejected") console.error(r.reason);
    fitViewToActors();
    if (failed.length) say(`${failed.join("と")}のモデルを読み込めませんでした。右上のメニューから選び直せます`, 8000);
    else statusEl.textContent = defaultStatusText();
    resolveInitialModelReady();
  });
}

// ---------- レンダーループ(4分割ビューを同じシーンに対して順に描画) ----------
const VIEW_ORDER = ["top", "front", "left", "free"];
const viewGridEl = document.getElementById("viewGrid");
const layoutBtn = document.getElementById("layoutBtn");
const layoutIconUse = layoutBtn.querySelector("use");
function applyLayoutMode() {
  viewGridEl.classList.toggle("single", singleView);
  layoutBtn.classList.toggle("active", singleView);
  // ボタンには「押すと切り替わる先」のアイコンを出す(1画面中は4画面アイコン、4画面中は1画面アイコン)
  layoutIconUse.setAttribute("href", singleView ? "#i-quad" : "#i-single");
  layoutBtn.title = singleView ? "4画面表示に戻す" : "1画面表示(FREE CAMERA)";
  layoutBtn.setAttribute("aria-label", layoutBtn.title);
  if (singleView) setActiveView("free");
  resize(); // FREEのサイズ(アスペクト比)が変わるため、レンダラー・カメラを更新する
}
function setLayoutMode(single) {
  singleView = !!single;
  try { localStorage.setItem(LAYOUT_STORE_KEY, singleView ? "single" : "quad"); } catch (e) { /* 保存できなくても動作には影響しない */ }
  applyLayoutMode();
}
layoutBtn.addEventListener("click", () => setLayoutMode(!singleView));
if (singleView) applyLayoutMode();
const clock = new THREE.Clock();
function render() {
  const dt = clock.getDelta();

  const range = playRange();
  if (posePlaying && range.any) {
    let t = currentTime + dt;
    if (t > range.last) t = range.first; // 2人のうち最後のキーフレームまで来たら、最初へループ
    setCurrentTime(t);
    applyPoseAtTime(currentTime);
  }

  forEachActor(() => {
    ikUpdate(); // IK MODEの手足を解く(地面の補正はIKの結果を含めたポーズで計算する)
    applyGroundConstraint();
  });
  scene.updateMatrixWorld(true);
  ikUpdateHandles();
  updateGizmoTransform();
  updateBoneDisplay();
  updateEditorVisibility();
  if (!morphPanel.hidden) syncFingerSlider(); // 再生・コマ送り・Undoで変わった指の値をスライダーに映す
  controls.update();
  // 近寄ったときは、手前のモデルが切り取られないようクリップ面も近づける(離れているときは0.1)
  const near = THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) * 0.05, 0.01, 0.1);
  if (near !== camera.near) { camera.near = near; camera.updateProjectionMatrix(); }

  const canvasH = canvas.clientHeight || window.innerHeight;
  renderer.setScissorTest(true);
  for (const key of (singleView ? ["free"] : VIEW_ORDER)) {
    const rect = viewLayout[key];
    const glY = canvasH - (rect.y + rect.h); // Three.jsのビューポートは左下原点のため、Y座標を反転する
    renderer.setViewport(rect.x, glY, rect.w, rect.h);
    renderer.setScissor(rect.x, glY, rect.w, rect.h);
    fitHandlesToView(key);
    renderer.render(scene, camerasByKey[key]);
  }
  renderer.setScissorTest(false);

  requestAnimationFrame(render);
}
requestAnimationFrame(render);

// テスト/デバッグ用に主要オブジェクトを公開
// skeleton/allBonesはGLBインポート/ボクサーへの差し替えのたびに作り
// 直される(let)ため、スナップショットではなくgetterで常に最新の値を返す
window.__ik = {
  get wristFollow() { return ikWristFollow; },
  handSettings: ikHandSettings, get handGeom() { return ikHandGeom; }, displayTarget: (l) => ikDisplayTargetWorld(l, new THREE.Vector3()), resolve: ikResolveBone,
  get state() { return ikState; }, setMode: setIkMode, solve: ikSolve, sync: ikSyncFromPose, chain: ikChain, handles: ikHandles,
  get selected() { return ikSelected; },
};
window.__scene = {
  scene, camera, controls, cursorMarker,
  get root() { return root; }, get modelTransform() { return modelTransform; },
  get skeleton() { return skeleton; },
  get allBones() { return allBones; },
};
// モデル書き出し(メッシュ・マテリアル・ボーン構造のみ。アニメーションは含まない)
window.__exportGLTF = () => new Promise((resolve, reject) => {
  const exporter = new GLTFExporter();
  exporter.parse(root, resolve, reject, { binary: true });
});

// ---------- GLBインポート/モデル差し替えのテスト/デバッグ用フック ----------
// Ground Constraintのテスト/デバッグ用フック
window.__ground = {
  get settings() { return { ...groundSettings }; },
  set: (patch) => setGroundSettings(patch),
  getLift: () => groundAdjust.position.y,
  getRawBottom: () => computeModelBottomY(),
  // 補正後(表示)の最下部のワールドY
  getDisplayedBottom: () => { const b = computeModelBottomY(); return b === null ? null : b + groundAdjust.position.y; },
  apply: () => applyGroundConstraint(),
};
window.__model = {
  ensureHandMorphs,
  getBoneNames: () => allBones.map((b) => b.name),
  getBoneCount: () => allBones.length,
  isHingeBoneName: (name) => !!hingeAxisByBoneName[name],
  getSideAxisWorld: () => SIDE_AXIS_WORLD.toArray(),
  
  isImportBtnPresent: () => !!modelImportBtn,
  isResetBtnPresent: () => !!document.getElementById("resetModelBtn"),
};

// ---------- ポーズエディタのテスト/デバッグ用フック ----------
window.__fk = {
  // boneNameToBoneはモデル読み込みのたびに作り直される(let)ため、
  // スナップショットではなくgetterで常に最新の値を返す
  get boneNameToBone() { return boneNameToBone; },
  pickBoneAt,
  selectBoneByName: (name) => setSelectedBone(name ? boneNameToBone[name] || null : null),
  getSelectedBoneName: () => (selectedBone ? selectedBone.name : null),
  // ポインタ操作を介さずボーンを直接回転させる(決定論的なテスト用)
  rotateSelectedBoneBy: (axis, radians) => {
    if (!selectedBone) return;
    const ax = axis === "x" ? new THREE.Vector3(1, 0, 0) : axis === "y" ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
    selectedBone.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(ax, radians));
  },
  getBoneQuaternion: (name) => (boneNameToBone[name] ? boneNameToBone[name].quaternion.toArray() : null),
  getBoneWorldPosition: (name) => {
    const b = boneNameToBone[name];
    if (!b) return null;
    const v = new THREE.Vector3();
    b.getWorldPosition(v);
    return v.toArray();
  },
  setCurrentTime: (t) => { setCurrentTime(t); if (!posePlaying) applyPoseAtTime(t); },
  getCurrentTime: () => currentTime,
  addKeyframeAt,
  getKeyframes: () => poseKeyframes.map((k) => ({ time: k.time, pose: k.pose, modelPosition: k.modelPosition })),
  clearKeyframes: () => { poseKeyframes = []; },
  setPosePlaying: (v) => { posePlaying = v; },
  isPosePlaying: () => posePlaying,
  applyPoseAtTime,
  isGizmoVisible: () => selectionGizmo.visible,
  // 4分割ビュー・フレームタイムラインのテスト/デバッグ用
  FPS,
  get TOTAL_FRAMES() { return TOTAL_FRAMES; },
  frameOf,
  timeOfFrame,
  getActiveView: () => activeView,
  getViewportRect: (key) => ({ ...viewLayout[key] }),
  isSingleView: () => singleView,
  setSingleView: (on) => setLayoutMode(on),
  getCamera: (key) => camerasByKey[key],
  simulateTapAt: (clientX, clientY) => {
    setActiveView(viewAt(clientX, clientY));
    setSelectedBone(pickBoneAt(clientX, clientY));
  },
  // 3軸回転ギズモ・ヒンジ軸のテスト/デバッグ用
  getHingeAxis: (name) => (hingeAxisByBoneName[name] ? { key: hingeAxisByBoneName[name].key, axis: hingeAxisByBoneName[name].axis.toArray() } : null),
  isHingeBone: (name) => !!hingeAxisByBoneName[name],
  // viewKeyを省略した場合は'free'(3軸とも有効)として扱う
  getActiveRingKeys: (viewKey) => activeGizmoRings(viewKey || "free").map((r) => r.key),
  easyAxisForView,
  getSideAxisWorld: () => SIDE_AXIS_WORLD.toArray(),
  pickGizmoRingAt,
  setFingerCurl, getFingerCurl,
  getFingerRigSize: () => fingerRig.length,
  getElbowRingTargets: () => activeGizmoRings("free").filter(r=>r.pair).map(r=>({axis:r.key,bone:r.targetBone.name,kind:r.kind})),
  isRingHitProxyVisible: (axisKey) => ringByAxisKey[axisKey].group.visible,
  getRingWorldPosition: (axisKey) => {
    if (!ringByAxisKey[axisKey] || !ringByAxisKey[axisKey].group.visible) return null;
    const center = new THREE.Vector3();
    selectedBone.getWorldPosition(center);
    const axisWorld = ringLocalAxis(axisKey).applyQuaternion(selectedBone.getWorldQuaternion(new THREE.Quaternion())).normalize();
    const arbitrary = Math.abs(axisWorld.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const refA = new THREE.Vector3().crossVectors(arbitrary, axisWorld).normalize();
    return center.clone().addScaledVector(refA, RING_RADIUS).toArray();
  },
  isRingDragActive: () => !!activeRingDrag,
  // レイアウト分離(3Dビュー/タイムライン)のテスト/デバッグ用
  getViewportAreaRect: () => viewportArea.getBoundingClientRect().toJSON(),
  getTimelineDockRect: () => document.getElementById("timelineDock").getBoundingClientRect().toJSON(),
  // ポーズのコピー&ペーストのテスト/デバッグ用
  copyPose: () => copyPoseBtn.click(),
  pastePose: () => pastePoseBtn.click(),
  hasCopiedPose: () => !!copiedPose,
  getCopiedPose: () => copiedPose && copiedPose.pose,
  isPasteBtnDisabled: () => pastePoseBtn.disabled,
  // アニメーションライブラリ(3Dモデルとは別データ)のテスト/デバッグ用
  saveCurrentAsAnimation,
  loadAnimationByName: (name) => {
    const anim = animations.find((a) => a.name === name);
    if (anim) loadAnimationData(anim);
    return !!anim;
  },
  listAnimationNames: () => animations.map((a) => a.name),
  exportAnimationJSON: (name) => {
    const anim = animations.find((a) => a.name === name) || currentAnimationData(name || "animation");
    return animationToExportJSON(anim);
  },
  importAnimationJSON,
  isAnimPanelOpen: () => fileMenuEl.classList.contains("open"),
  toggleAnimPanel: () => fileMenuBtn.click(),
  // タイムラインのレイアウト・キーフレームドラッグのテスト/デバッグ用
  getTimelineButtonsRect: () => document.getElementById("timelineButtons").getBoundingClientRect().toJSON(),
  getTimelineCanvasRect: () => timelineCanvas.getBoundingClientRect().toJSON(),
  isBoneDisplayOn: () => boneDisplayOn,
  // ボーン常時表示ON中の「印の位置」(ずらし量込み)。ボーン本来の位置はgetBoneWorldPositionで取れる
  getBoneHandleWorldPosition: (name) => { const b = boneNameToBone[name]; return b ? boneHandleWorldPosition(b, new THREE.Vector3()).toArray() : null; },
  setBoneDisplay,
  getBoneMarkerCount: () => boneMarkers.length,
  isBoneDisplayVisible: () => boneDisplayGroup.visible,
  getTimelineZoom: () => ({ zoom: tlZoom, offset: tlOffset, span: tlSpan() }),
  setTimelineZoom: (zoom, anchorFrame, anchorRatio) => setTimelineZoom(zoom, anchorFrame, anchorRatio == null ? 0.5 : anchorRatio),
  resetTimelineZoom,
  frameToClientX: (frame) => {
    const rect = timelineCanvas.getBoundingClientRect();
    return rect.left + timelineFrameToX(frame, timelineCanvas.clientWidth);
  },
  findKeyframeNear,
  isKeyframeDragActive: () => !!keyframeDragState,
  getKeyframeDragLiveFrame: () => (keyframeDragState ? frameOf(keyframeDragState.liveTime) : null),
  // Undo(元に戻す)のテスト/デバッグ用
  undo: () => undoBtn.click(),
  canUndo: () => !undoBtn.disabled,
  getUndoStackSize: () => undoStack.length,
  peekUndoType: () => (undoStack.length > 0 ? undoStack[undoStack.length - 1].type : null),
  // キーフレームの選択・削除のテスト/デバッグ用
  getSelectedKeyframeFrame: () => (selectedKeyframeTime === null ? null : frameOf(selectedKeyframeTime)),
  deleteSelectedKeyframe: () => deleteKeyframeBtn.click(),
  isDeleteKeyframeBtnDisabled: () => deleteKeyframeBtn.disabled,
  // POSE/MOVEモードのテスト/デバッグ用
  getModelTransformPosition: () => modelTransform.position.toArray(),
  isOrbitControlsEnabled: () => controls.enabled,
  // 3Dカーソル(基準点)のテスト/デバッグ用
  getCursorPosition: () => ({ ...cursorPosition }),
  setCursorPosition,
  placeCursorAt,
  isCursorMarkerVisible: () => cursorMarker.visible,
  // タイムラインの高さ伸縮のテスト/デバッグ用
  getTimelineHeight: () => timelineHeight,
  getTimelineChromePx: () => timelineChromePx,
  getTimelineMinMaxHeight: () => ({
    min: timelineChromePx + TIMELINE_MIN_CANVAS_PX,
    max: Math.max(
      timelineChromePx + TIMELINE_MIN_CANVAS_PX,
      Math.min(appRootEl.clientHeight - TIMELINE_MIN_VIEWPORT_PX, appRootEl.clientHeight * 0.6)
    ),
  }),
  setTimelineHeight: applyTimelineHeight,
  getTimelineResizeHandleRect: () => timelineResizeHandle.getBoundingClientRect().toJSON(),
  getViewportAreaClientHeight: () => viewportArea.clientHeight,
};
