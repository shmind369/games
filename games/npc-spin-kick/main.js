// NPC SPIN KICK - the uploaded NPC (NPC GENERATOR rig) with a fighting stance and a spinning kick made from
// hand-set keyframes (motions.js, 7 keys for the kick). The timeline shows the keys; GLB保存 exports the model with both clips.
import * as THREE from 'three';
import { OrbitControls } from '../car-dent/vendor/controls/OrbitControls.js';
import { GLTFLoader } from '../car-dent/vendor/loaders/GLTFLoader.js';
import { GLTFExporter } from '../mesh-modeling-studio/vendor/exporters/GLTFExporter.js';
import { makeClips } from './motions.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1b1d24); scene.fog = new THREE.Fog(0x1b1d24, 6, 14);
const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 50); camera.position.set(1.6, 1.1, 2.6);
const controls = new OrbitControls(camera, renderer.domElement); controls.target.set(0, 0.6, 0); controls.enableDamping = true;
controls.minDistance = 1.2; controls.maxDistance = 7; controls.maxPolarAngle = Math.PI * 0.52;
scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3328, 1.3));
const key = new THREE.DirectionalLight(0xfff0dc, 2.2); key.position.set(2, 4, 3); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 }); scene.add(key);
const rim = new THREE.DirectionalLight(0x9fc0ff, 1.0); rim.position.set(-3, 2, -3); scene.add(rim);
const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 48), new THREE.MeshStandardMaterial({ color: 0x30343e, roughness: 0.9 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const grid = new THREE.GridHelper(8, 16, 0x555b68, 0x3b404b); grid.position.y = 0.002; scene.add(grid);

let model, mixer, act = {}, clips;
const ui = { speed: 1, loop: false };
new GLTFLoader().load('assets/npc.glb', g => {
  model = g.scene; scene.add(model);
  model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
  const hips = model.getObjectByName('Hips');
  clips = makeClips(THREE, hips.position.toArray());
  mixer = new THREE.AnimationMixer(model);
  act.stance = mixer.clipAction(clips.stance).play();
  act.spin = mixer.clipAction(clips.spin); act.spin.setLoop(THREE.LoopOnce, 1); act.spin.clampWhenFinished = true;
  mixer.addEventListener('finished', e => { if (e.action === act.spin) { if (ui.loop) setTimeout(kick, 350 / ui.speed); else { act.stance.reset().play(); act.spin.crossFadeTo(act.stance, 0.15, false); } } });
  buildTimeline();
  window.npc = { model, mixer, act, clips, kick, camera, controls };
});
function kick() {
  if (!mixer) return;
  act.stance.stop(); act.spin.reset().setEffectiveWeight(1).play();
}
// timeline with the kick's keyframes
const tl = document.getElementById('tl'), keyEls = [], head = document.createElement('div'); head.className = 'head';
const NAMES = ['構え', '溜め', '抱え込み', '蹴り', '振り抜き', '着地', '構え'];
function buildTimeline() {
  const T = clips.spin.duration, times = clips.spin.tracks[0].times;
  times.forEach((t, i) => {
    const k = document.createElement('div'); k.className = 'key'; k.style.left = (t / T * 100) + '%'; tl.appendChild(k); keyEls.push([t, k]);
    const l = document.createElement('div'); l.className = 'lbl'; l.textContent = NAMES[i] || ''; l.style.left = (t / T * 100) + '%';
    if (i === 0) l.style.transform = 'none'; if (i === times.length - 1) { l.style.transform = 'translateX(-100%)'; }
    tl.appendChild(l);
  });
  tl.appendChild(head);
}
document.getElementById('go').addEventListener('click', kick);
document.querySelectorAll('[data-s]').forEach(b => b.addEventListener('click', () => {
  ui.speed = +b.dataset.s; document.querySelectorAll('[data-s]').forEach(x => x.classList.toggle('on', x === b));
}));
document.getElementById('loop').addEventListener('click', e => { ui.loop = !ui.loop; e.currentTarget.classList.toggle('on', ui.loop); if (ui.loop && !act.spin.isRunning()) kick(); });
addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); kick(); } });
document.getElementById('dl').addEventListener('click', () => {
  if (!model) return;
  const prev = model.visible; mixer.stopAllAction(); mixer.update(0);
  new GLTFExporter().parse(model, buf => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'model/gltf-binary' })); a.download = 'npc_spin_kick.glb'; a.click();
    act.stance.reset().play(); model.visible = prev;
  }, err => console.error(err), { binary: true, animations: [clips.stance, clips.spin] });
});

function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.05, clock.getDelta());
  if (mixer) {
    mixer.update(dt * ui.speed);
    const on = act.spin.isRunning() || (act.spin.enabled && act.spin.time > 0 && act.spin.getEffectiveWeight() > 0 && !act.stance.isRunning());
    const t = act.spin.time, T = clips.spin.duration;
    head.style.display = act.spin.isRunning() ? '' : 'none'; head.style.left = (t / T * 100) + '%';
    for (const [kt, el] of keyEls) el.classList.toggle('hit', act.spin.isRunning() && Math.abs(kt - t) < 0.04);
  }
  controls.update(); renderer.render(scene, camera);
});
