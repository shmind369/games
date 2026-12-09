// ZOMBIE HIT - tap the zombie; each body part reacts differently.
//   head -> big backward recoil / shoulder & arm -> half-turn recoil / chest & belly -> flinches but keeps coming / below the knee -> kneels
import * as THREE from 'three';
import { GLTFLoader } from '../car-dent/vendor/loaders/GLTFLoader.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b1c20);
scene.fog = new THREE.Fog(0x1b1c20, 5, 11);
const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 40);
camera.position.set(0, 1.45, 2.4);
scene.add(new THREE.HemisphereLight(0xbfc8e0, 0x2a2622, 1.3));
const key = new THREE.DirectionalLight(0xfff1dc, 2.0); key.position.set(1.5, 4, 3); key.castShadow = true;
key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -6, far: 15 }); key.shadow.camera.updateProjectionMatrix();
scene.add(key);
const rim = new THREE.DirectionalLight(0x8090ff, 0.8); rim.position.set(-2, 2, -3); scene.add(rim);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: 0x34322f, roughness: 1 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

const START_Z = -4.5, STOP_Z = 0.15, SPEED = 0.32;
const label = document.getElementById('label');
let zombie, mesh, mixer, act = {}, bones = {}, rest = {};
const state = { z: START_Z, push: 0, reacts: [], mode: 'walk', reached: false };

new GLTFLoader().load('assets/zombie.glb', g => {
  zombie = g.scene; scene.add(zombie);
  zombie.traverse(o => { if (o.isSkinnedMesh) { mesh = o; o.castShadow = true; o.frustumCulled = false; } if (o.isBone) { bones[o.name] = o; } });
  rest.hips = bones.Hips.position.clone();
  mesh.material.emissive = new THREE.Color(0x000000);
  mixer = new THREE.AnimationMixer(zombie);
  for (const c of g.animations) act[c.name] = mixer.clipAction(c);
  act.Walk.play(); act.Idle.play(); act.Idle.setEffectiveWeight(0);
  reset();
  window.zombieHit = { hit, setTime, state, bones, act, screenOf: n => { const v = bones[n].getWorldPosition(new THREE.Vector3()).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, last: () => state.reacts.map(r => r.kind + ':' + r.side).join(',') };
});

/* ---------- reactions: offsets (euler, radians) layered on top of the Walk / Idle animation ---------- */
// each pose: bone -> [x, y, z]; 'hips' -> [dx, dy, dz] (metres); side: +1 = zombie's left, -1 = its right
const POSES = {
  head: () => ({ Spine: [-0.32, 0, 0], Chest: [-0.4, 0, 0], Neck: [-0.35, 0, 0], Head: [-0.7, 0, 0.15],
    LeftArm: [0.35, 0, 0.3], RightArm: [0.35, 0, -0.3], LeftForeArm: [-0.25, 0, 0], RightForeArm: [-0.25, 0, 0],
    LeftUpLeg: [0.15, 0, 0], RightUpLeg: [0.15, 0, 0], hips: [0, -0.02, -0.05] }),
  arm: s => ({ Hips: [0, -s * 0.25, 0], Spine: [-0.08, -s * 0.38, s * 0.07], Chest: [-0.1, -s * 0.45, s * 0.12], Neck: [0, s * 0.2, -s * 0.05], Head: [-0.05, s * 0.25, -s * 0.12],
    [(s > 0 ? 'Left' : 'Right') + 'Shoulder']: [0.25, 0, s * 0.2], [(s > 0 ? 'Left' : 'Right') + 'Arm']: [0.75, 0, s * 0.25], [(s > 0 ? 'Left' : 'Right') + 'ForeArm']: [-0.35, 0, 0],
    [(s > 0 ? 'Right' : 'Left') + 'Arm']: [-0.3, 0, s * 0.12], hips: [0, -0.01, -0.03] }),
  body: () => ({ Spine: [-0.18, 0, 0], Chest: [-0.24, 0, 0], Neck: [0.12, 0, 0], Head: [0.15, 0, 0], LeftArm: [0.25, 0, 0.15], RightArm: [0.25, 0, -0.15] }),
  knee: s => {
    const H = s > 0 ? 'Left' : 'Right', O = s > 0 ? 'Right' : 'Left';
    return { [H + 'UpLeg']: [0.25, 0, 0], [H + 'Leg']: [1.25, 0, 0], [H + 'Foot']: [0.5, 0, 0],
      [O + 'UpLeg']: [-0.95, 0, 0], [O + 'Leg']: [0.75, 0, 0], [O + 'Foot']: [0.25, 0, 0],
      Spine: [0.12, 0, 0], Chest: [0.1, 0, 0], Neck: [-0.15, 0, 0], Head: [-0.2, 0, s * 0.1],
      LeftArm: [-0.25, 0, 0.1], RightArm: [-0.25, 0, -0.1], hips: [0, -0.33, 0.04] };
  },
};
// envelope: rise (attack) -> hold -> fall (seconds), plus how the zombie moves
const TIMING = {
  head: { a: 0.12, h: 0.45, f: 0.8, stop: true, knock: 0.35, label: '頭!' },
  arm: { a: 0.1, h: 0.3, f: 0.6, stop: true, knock: 0.15, label: '' },
  body: { a: 0.07, h: 0.08, f: 0.35, stop: false, knock: 0.06, label: '胴!' },
  knee: { a: 0.28, h: 1.4, f: 0.7, stop: true, knock: 0.0, label: '膝下!' },
};
const ease = t => t * t * (3 - 2 * t);
function envelope(r, t) {
  const T = TIMING[r.kind];
  if (t < T.a) { const u = t / T.a; return r.kind === 'knee' ? ease(u) : 1 - (1 - u) ** 3; }
  if (t < T.a + T.h) return 1;
  if (t < T.a + T.h + T.f) return 1 - ease((t - T.a - T.h) / T.f);
  return 0;
}

const REGION = { Head: 'head', Neck: 'head', Chest: 'body', Spine: 'body', Hips: 'body', LeftUpLeg: 'body', RightUpLeg: 'body',
  LeftShoulder: 'arm', LeftArm: 'arm', LeftForeArm: 'arm', LeftHand: 'arm', RightShoulder: 'arm', RightArm: 'arm', RightForeArm: 'arm', RightHand: 'arm',
  LeftLeg: 'knee', LeftFoot: 'knee', RightLeg: 'knee', RightFoot: 'knee' };

function hit(kind, side, point) {
  // a new hit of the same kind restarts it; kneeling is not interrupted by other hits except head
  state.reacts = state.reacts.filter(r => r.kind !== kind);
  state.reacts.push({ kind, side, t: 0 });
  state.push += TIMING[kind].knock;
  const arm = kind === 'arm' ? (side > 0 ? '左肩・腕!' : '右肩・腕!') : TIMING[kind].label;
  showLabel(arm);
  flash = 0.18;
  if (point) burst(point);
}

let labelTimer = 0;
function showLabel(s) { label.textContent = s; label.style.opacity = 1; clearTimeout(labelTimer); labelTimer = setTimeout(() => label.style.opacity = 0, 600); }

/* ---------- hit particles ---------- */
const parts = [];
const pGeo = new THREE.SphereGeometry(0.012, 6, 4), pMat = new THREE.MeshBasicMaterial({ color: 0x5a1410 });
function burst(p) {
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(pGeo, pMat); m.position.copy(p);
    const v = new THREE.Vector3((Math.random() - 0.5) * 1.6, Math.random() * 1.4 + 0.2, (Math.random() - 0.3) * 1.2);
    scene.add(m); parts.push({ m, v, life: 0.7 });
  }
}
let flash = 0;

/* ---------- tap ---------- */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
renderer.domElement.addEventListener('pointerdown', e => {
  if (!mesh) return;
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  mesh.computeBoundingSphere(); mesh.computeBoundingBox();
  const hitInfo = ray.intersectObject(mesh, false)[0];
  if (!hitInfo) return;
  // the bone with the most weight on the tapped triangle decides the body part
  const SI = mesh.geometry.attributes.skinIndex, SW = mesh.geometry.attributes.skinWeight, sum = {};
  for (const vi of [hitInfo.face.a, hitInfo.face.b, hitInfo.face.c]) for (let k = 0; k < 4; k++) {
    const b = SI.getComponent(vi, k), w = SW.getComponent(vi, k); sum[b] = (sum[b] || 0) + w;
  }
  const bi = +Object.keys(sum).sort((a, b) => sum[b] - sum[a])[0], name = mesh.skeleton.bones[bi].name;
  let kind = REGION[name] || 'body';
  // thigh hits at (or below) the knee joint count as "below the knee"
  if (/UpLeg$/.test(name)) { const knee = bones[name.replace('UpLeg', 'Leg')].getWorldPosition(new THREE.Vector3()); if (hitInfo.point.y < knee.y + 0.05) kind = 'knee'; }
  const side = name.startsWith('Left') ? 1 : name.startsWith('Right') ? -1 : 0;
  hit(kind, side || 1, hitInfo.point);
});

/* ---------- loop ---------- */
const q = new THREE.Quaternion(), e3 = new THREE.Euler();
function applyReactions() {
  const off = {}, hips = [0, 0, 0];
  let stop = 0;
  for (const r of state.reacts) {
    const w = envelope(r, r.t), pose = POSES[r.kind](r.side);
    if (TIMING[r.kind].stop) stop = Math.max(stop, Math.min(1, w * 1.5));
    for (const b in pose) {
      if (b === 'hips') { for (let k = 0; k < 3; k++) hips[k] += pose[b][k] * w; continue; }
      const o = off[b] || (off[b] = [0, 0, 0]); for (let k = 0; k < 3; k++) o[k] += pose[b][k] * w;
    }
  }
  for (const b in off) { e3.set(off[b][0], off[b][1], off[b][2], 'XYZ'); bones[b].quaternion.multiply(q.setFromEuler(e3)); }
  bones.Hips.position.x += hips[0]; bones.Hips.position.y += hips[1]; bones.Hips.position.z += hips[2];
  return stop;
}
// bones the clips do not drive (shoulders) must start from the bind pose every frame, or the offsets would pile up
function resetPose() { for (const b in bones) bones[b].quaternion.identity(); bones.Hips.position.copy(rest.hips); }
function setWalkWeight(w) { act.Walk.setEffectiveWeight(w); act.Idle.setEffectiveWeight(1 - w); }

let walkW = 1;
function update(dt) {
  for (const r of state.reacts) r.t += dt;
  state.reacts = state.reacts.filter(r => r.t < TIMING[r.kind].a + TIMING[r.kind].h + TIMING[r.kind].f);
  const stopNow = state.reacts.some(r => TIMING[r.kind].stop && r.t < TIMING[r.kind].a + TIMING[r.kind].h + TIMING[r.kind].f * 0.5);
  const target = state.reached || stopNow ? 0 : 1;
  walkW += (target - walkW) * Math.min(1, dt * 6);
  setWalkWeight(walkW);
  resetPose();
  mixer.update(dt);
  applyReactions();
  // forward motion, knock-back
  const pushV = state.push * Math.min(1, dt * 8); state.push -= pushV;
  state.z += SPEED * walkW * dt - pushV;
  state.z = Math.max(START_Z - 0.5, state.z);
  if (state.z >= STOP_Z) { state.z = STOP_Z; state.reached = true; }
  zombie.position.z = state.z;
  // hit flash
  flash = Math.max(0, flash - dt);
  mesh.material.emissive.setRGB(flash * 3, flash * 0.4, flash * 0.3);
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life -= dt; p.v.y -= 4.5 * dt; p.m.position.addScaledVector(p.v, dt);
    if (p.m.position.y < 0.005) { p.m.position.y = 0.005; p.v.set(0, 0, 0); }
    if (p.life <= 0) { scene.remove(p.m); parts.splice(i, 1); }
  }
}
function reset() { state.z = START_Z; state.push = 0; state.reacts = []; state.reached = false; walkW = 1; }
document.getElementById('reset').onclick = reset;

// debug / screenshots: freeze at a given reaction time
function setTime(kind, side, t, z) {
  state.reacts = kind ? [{ kind, side, t }] : []; state.z = z == null ? 0 : z; state.push = 0;
  resetPose(); mixer.setTime(0); setWalkWeight(kind && TIMING[kind].stop ? 0 : 1); mixer.update(0);
  applyReactions(); zombie.position.z = state.z; paused = true; renderer.render(scene, camera);
}
let paused = false;

function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.fov = w < h ? 55 : 42; camera.updateProjectionMatrix(); camera.lookAt(0, 0.95, -0.6); }
addEventListener('resize', resize); resize();
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => { const dt = Math.min(0.05, clock.getDelta()); if (zombie && !paused) update(dt); renderer.render(scene, camera); });
