// ZOMBIE HIT - tap the zombie; each body part reacts differently, and it attacks once it reaches you.
//   head -> big backward recoil / shoulder & arm -> half-turn recoil / chest & belly -> flinches but keeps coming / below the knee -> kneels
// Every motion is a keyframed clip inside assets/zombie.glb (5-8 keys each, see tools/motions.js).
// Walk / Idle are the base layer; hit reactions and the attack are played additively on top.
import * as THREE from 'three';
import { GLTFLoader } from '../car-dent/vendor/loaders/GLTFLoader.js';
import { ATTACK_HIT_TIME } from './tools/motions.js';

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

const START_Z = -4.5, STOP_Z = 0.15, SPEED = 0.32, ATTACK_EVERY = 2.4;
const label = document.getElementById('label'), hurt = document.getElementById('hurt');
let zombie, mesh, mixer, act = {}, bones = {};
const state = { z: START_Z, push: 0, reached: false, attackCool: 0.5, attacking: false, bitten: false, shake: 0 };

// how each reaction moves the zombie: which clip, how long it stops walking, knock-back, label
const REACT = {
  head: { clip: () => 'HitHead', stop: 0.9, knock: 0.35, label: () => '頭!', interrupt: true },
  arm: { clip: s => (s > 0 ? 'HitArmL' : 'HitArmR'), stop: 0.6, knock: 0.15, label: s => (s > 0 ? '左肩・腕!' : '右肩・腕!'), interrupt: true },
  body: { clip: () => 'HitBody', stop: 0, knock: 0.06, label: () => '胴!', interrupt: false },
  knee: { clip: s => (s > 0 ? 'KneelL' : 'KneelR'), stop: 2.3, knock: 0, label: () => '膝下!', interrupt: true },
};
const LAYERED = ['HitHead', 'HitArmL', 'HitArmR', 'HitBody', 'KneelL', 'KneelR', 'Attack'];

new GLTFLoader().load('assets/zombie.glb', g => {
  zombie = g.scene; scene.add(zombie);
  zombie.traverse(o => { if (o.isSkinnedMesh) { mesh = o; o.castShadow = true; o.frustumCulled = false; } if (o.isBone) { bones[o.name] = o; } });
  mesh.material.emissive = new THREE.Color(0x000000);
  mixer = new THREE.AnimationMixer(zombie);
  for (const c of g.animations) {
    if (LAYERED.includes(c.name)) {
      // the first key of these clips is the rest pose, so making them additive turns every key into an offset
      const a = mixer.clipAction(THREE.AnimationUtils.makeClipAdditive(c.clone()));
      a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = false; act[c.name] = a;
    } else act[c.name] = mixer.clipAction(c);
  }
  act.Walk.play(); act.Idle.play(); act.Idle.setEffectiveWeight(0);
  mixer.addEventListener('finished', e => { if (e.action === act.Attack) state.attacking = false; });
  reset();
  window.zombieHit = { hit, setTime, state, bones, act, screenOf: n => { const v = bones[n].getWorldPosition(new THREE.Vector3()).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
    last: () => LAYERED.filter(n => act[n].isRunning()).join(',') };
});

let stopTimer = 0;
function hit(kind, side, point) {
  const R = REACT[kind], name = R.clip(side), a = act[name];
  if (R.interrupt) {
    for (const n of LAYERED) if (n !== name && n !== 'HitBody' && act[n].isRunning()) act[n].fadeOut(0.12);
    if (state.attacking) { state.attacking = false; state.attackCool = ATTACK_EVERY; }
  }
  a.stop(); a.reset(); a.setEffectiveWeight(1); a.play();
  stopTimer = Math.max(stopTimer, R.stop);
  state.push += R.knock;
  showLabel(R.label(side));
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
const REGION = { Head: 'head', Neck: 'head', Chest: 'body', Spine: 'body', Hips: 'body', LeftUpLeg: 'body', RightUpLeg: 'body',
  LeftShoulder: 'arm', LeftArm: 'arm', LeftForeArm: 'arm', LeftHand: 'arm', RightShoulder: 'arm', RightArm: 'arm', RightForeArm: 'arm', RightHand: 'arm',
  LeftLeg: 'knee', LeftFoot: 'knee', RightLeg: 'knee', RightFoot: 'knee' };

/* ---------- the zombie's attack ---------- */
function startAttack() {
  state.attacking = true; state.bitten = false;
  const a = act.Attack; a.stop(); a.reset(); a.setEffectiveWeight(1); a.play();
}
function bite() {
  state.bitten = true; state.shake = 0.35;
  hurt.style.transition = 'none'; hurt.style.opacity = 1;
  requestAnimationFrame(() => { hurt.style.transition = 'opacity .7s'; hurt.style.opacity = 0; });
  showLabel('ガブッ!');
}

/* ---------- loop ---------- */
function setWalkWeight(w) { act.Walk.setEffectiveWeight(w); act.Idle.setEffectiveWeight(1 - w); }
let walkW = 1;
function update(dt) {
  stopTimer = Math.max(0, stopTimer - dt);
  const target = state.reached || stopTimer > 0 || state.attacking ? 0 : 1;
  walkW += (target - walkW) * Math.min(1, dt * 6);
  setWalkWeight(walkW);
  // attack when close
  if (state.reached && !state.attacking && stopTimer === 0) {
    state.attackCool -= dt;
    if (state.attackCool <= 0) { state.attackCool = ATTACK_EVERY; startAttack(); }
  }
  mixer.update(dt);
  if (state.attacking && !state.bitten && act.Attack.time >= ATTACK_HIT_TIME) bite();
  // forward motion, knock-back
  const pushV = state.push * Math.min(1, dt * 8); state.push -= pushV;
  state.z += SPEED * walkW * dt - pushV;
  state.z = Math.max(START_Z - 0.5, state.z);
  if (state.z >= STOP_Z) { if (!state.reached) state.attackCool = 0.5; state.z = STOP_Z; state.reached = true; }
  else if (state.z < STOP_Z - 0.08) state.reached = false;
  zombie.position.z = state.z;
  // hit flash, camera shake, particles
  flash = Math.max(0, flash - dt);
  mesh.material.emissive.setRGB(flash * 3, flash * 0.4, flash * 0.3);
  state.shake = Math.max(0, state.shake - dt);
  const k = state.shake * 0.12;
  camera.position.set(CAM.x + (Math.random() - 0.5) * k, CAM.y + (Math.random() - 0.5) * k, CAM.z);
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life -= dt; p.v.y -= 4.5 * dt; p.m.position.addScaledVector(p.v, dt);
    if (p.m.position.y < 0.005) { p.m.position.y = 0.005; p.v.set(0, 0, 0); }
    if (p.life <= 0) { scene.remove(p.m); parts.splice(i, 1); }
  }
}
const CAM = camera.position.clone();
function reset() {
  state.z = START_Z; state.push = 0; state.reached = false; state.attacking = false; state.attackCool = 0.5; stopTimer = 0; walkW = 1;
  for (const n of LAYERED) act[n].stop();
}
document.getElementById('reset').onclick = reset;

// debug / screenshots: freeze one clip at time t ('attack' plays Attack over Idle)
function setTime(kind, side, t, z) {
  for (const n of LAYERED) act[n].stop();
  state.z = z == null ? 0 : z; state.push = 0;
  const name = kind === 'attack' ? 'Attack' : kind ? REACT[kind].clip(side) : null;
  setWalkWeight(kind && (kind === 'attack' || REACT[kind].stop) ? 0 : 1);
  act.Walk.time = 0; act.Idle.time = 0;
  if (name) { const a = act[name]; a.reset(); a.setEffectiveWeight(1); a.play(); a.time = t; }
  mixer.update(0);
  zombie.position.z = state.z; paused = true; renderer.render(scene, camera);
}
let paused = false;

function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.fov = w < h ? 55 : 42; camera.updateProjectionMatrix(); camera.position.copy(CAM); camera.lookAt(0, 0.95, -0.6); }
addEventListener('resize', resize); resize();
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => { const dt = Math.min(0.05, clock.getDelta()); if (zombie && !paused) update(dt); renderer.render(scene, camera); });
