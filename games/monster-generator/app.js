/* MONSTER GENERATOR - Prototype v0.1
 * Shape first, story later. A monster = rig template + one part per category + colours + seed.
 * Rig templates (assets/rigs/*.json) own their bones, slots and motions; parts (GLB) are a shared library.
 * Everything is driven by assets/manifest.json, so adding a part or a rig needs no code change. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const ASSET = 'assets/', STORE = 'monstergen.codex.v1';
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(t => document.addEventListener(t, e => e.preventDefault(), { passive: false }));
  // The page itself never zooms: touch-action (CSS) allows only panning outside the field, and a two-finger touch outside the field is cancelled here
  // as well (iOS Safari ignores user-scalable=no). Inside the 3D field (#view) pinch still zooms the camera.
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 && !(e.target.closest && e.target.closest('#view'))) e.preventDefault(); }, { passive: false });
  document.addEventListener('dblclick', e => { if (!/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) e.preventDefault(); }, { passive: false });
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pad = n => String(n).padStart(5, '0');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ================= Viewer ================= */
  const view = $('view');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  view.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 80);
  const hemi = new THREE.HemisphereLight(0xe9e4ff, 0x4a3f7a, 0.8); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff0e0, 0.85); key.position.set(2, 4, 3); scene.add(key);
  const rim = new THREE.DirectionalLight(0x8f9cff, 0.55); rim.position.set(-3, 2.5, -3); scene.add(rim);

  const stage = new THREE.Group(); scene.add(stage);
  let stageDisc = null, stageRing = null;
  (function buildStage() {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 72), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = -0.004; stage.add(disc); stageDisc = disc;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.93, 1.03, 72), new THREE.MeshBasicMaterial({ color: 0xb6f25c }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = -0.002; stage.add(ring); stageRing = ring;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    gr.addColorStop(0, 'rgba(5,3,25,.55)'); gr.addColorStop(1, 'rgba(5,3,25,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.001; stage.add(sh);
  })();

  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enablePan = false; controls.enableDamping = true; controls.dampingFactor = 0.12;
  controls.minPolarAngle = 0.25; controls.maxPolarAngle = 1.75;
  let fitInfo = { center: new THREE.Vector3(0, 1, 0), radius: 1.5 };
  function fitDistance() {
    const vf = camera.fov * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
    return fitInfo.radius * 1.2 / Math.sin(Math.min(vf, hf) / 2);
  }
  function resetView() {
    const d = fitDistance(), c = fitInfo.center;
    controls.target.copy(c);
    camera.position.copy(c).add(new THREE.Vector3(0.55, 0.3, 1).normalize().multiplyScalar(d));
    controls.minDistance = fitInfo.radius * 0.5; controls.maxDistance = d * 2;
    controls.update();
  }
  function resize() {
    const w = view.clientWidth, h = view.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    controls.maxDistance = fitDistance() * 2;
  }
  new ResizeObserver(resize).observe(view);
  $('resetView').onclick = resetView;

  /* ================= Background (pixel-art scene + a matching stage) ================= */
  const BGKEY = 'monstergen.bg', bgThumbs = {};
  let bgId = 'field';
  try { const v = localStorage.getItem(BGKEY); if (v && MonsterBG.list.some(b => b.id === v)) bgId = v; } catch (e) {}
  function setBg(id, quiet) {
    const info = MonsterBG.list.find(b => b.id === id); if (!info) return;
    bgId = id; MonsterBG.draw(id, $('bg'));
    if (stageDisc.material.map) stageDisc.material.map.dispose();
    stageDisc.material.map = MonsterBG.floorTexture(id); stageDisc.material.needsUpdate = true;
    stageRing.material.color.set(info.ring);
    hemi.color.set(info.light[0]); hemi.groundColor.set(info.light[1]); hemi.intensity = info.light[2];
    if (!quiet) try { localStorage.setItem(BGKEY, id); } catch (e) {}
  }
  function bgThumb(id) {      // small preview of a scene for the picker
    if (!bgThumbs[id]) { const c = document.createElement('canvas'); MonsterBG.draw(id, c); const t = document.createElement('canvas'); t.width = 64; t.height = 48; t.getContext('2d').drawImage(c, 0, 0, 64, 48); bgThumbs[id] = t.toDataURL('image/png'); }
    return bgThumbs[id];
  }

  /* ================= Library (manifest, rigs, cached parts) ================= */
  let M = null; const RIGS = {};
  const loader = new THREE.GLTFLoader(), cache = new Map(), ready = new Map(), flipped = new WeakMap();
  const findPart = (cat, id) => (M.parts[cat] || []).find(p => p.id === id);
  function loadPart(part) {
    if (!part || !part.file) return Promise.resolve(null);
    if (cache.has(part.file)) return cache.get(part.file);
    const pr = loader.loadAsync(ASSET + part.file).then(gltf => {
      const meshes = []; gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse(o => { if (o.isMesh) { const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); meshes.push({ geo: g, mat: o.material, name: o.name || 'Mesh' }); } });
      const pd = { meshes, meta: part }; ready.set(part.file, pd); return pd;
    });
    cache.set(part.file, pr); pr.catch(() => cache.delete(part.file)); return pr;
  }
  function mirrored(geo) {           // mirror in X and restore the triangle winding
    if (flipped.has(geo)) return flipped.get(geo);
    const g = geo.clone(); g.scale(-1, 1, 1);
    if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 2]; a[i + 2] = t; } }
    else { const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i += 3) for (const at of [p, n]) for (let k = 0; k < 3; k++) { const t = at.getComponent(i, k); at.setComponent(i, k, at.getComponent(i + 2, k)); at.setComponent(i + 2, k, t); } }
    flipped.set(geo, g); return g;
  }

  /* ================= Monster assembly ================= */
  let mon = null;                    // {root, bones, mats, mixer, actions, clips, rig}
  const r3 = x => +(+x).toFixed(3);
  function applyXform(obj, pos, rot, scale, jitter) {
    if (pos) obj.position.set(pos[0], pos[1], pos[2]);
    if (rot) obj.rotation.set(rot[0], rot[1], rot[2]);
    const s = scale == null ? [1, 1, 1] : Array.isArray(scale) ? scale : [scale, scale, scale];
    obj.scale.set(s[0] * jitter, s[1] * jitter, s[2] * jitter);
  }
  function disposeMonster() {
    if (!mon) return;
    mon.mixer.stopAllAction(); scene.remove(mon.root);
    mon.mats.forEach(m => m.dispose()); mon = null;
  }
  function buildMonster(cfg) {
    const rig = RIGS[cfg.rig], prev = mon && mon.base;
    disposeMonster();
    const root = new THREE.Group(); root.name = 'Monster_Root';
    const bones = {}, world = {}, mats = [], groups = {}, used = {};
    for (const b of rig.bones) {
      const bone = new THREE.Bone(); bone.name = b.name; world[b.name] = b.position;
      const pw = b.parent ? world[b.parent] : [0, 0, 0];
      bone.position.set(b.position[0] - pw[0], b.position[1] - pw[1], b.position[2] - pw[2]);
      (b.parent ? bones[b.parent] : root).add(bone); bones[b.name] = bone;
    }
    // torso bulk: a giant / slender / jittered torso pushes limbs, head and tail out to its surface
    const tSlot = rig.slots.find(x => x.id === 'torso'), tPart = findPart('torso', cfg.parts.torso), layout = [];
    const bw = [1, 1, 1];
    if (tSlot && tPart) {
      const b = tPart.bulk || [1, 1, 1], ts = (cfg.xform.torso || {}).s || 1, e = new THREE.Euler(...(tSlot.rot || [0, 0, 0]));
      [0, 1, 2].forEach(i => { const v = new THREE.Vector3(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0).applyEuler(e); const k = [Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)].indexOf(Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z))); bw[k] = b[i] * ts; });
    }
    const PUSH = { arm: 1, leg: 1, wing: 1, tail: 1, head: 1, neck: 1, deco: 1 };
    const addMeshes = (g, pd, slot, flip) => {
      for (const m of pd.meshes) {
        const mat = new THREE.MeshStandardMaterial({ name: m.mat.name, color: m.mat.color.clone(), side: m.mat.side, transparent: m.mat.transparent, opacity: m.mat.opacity, roughness: 0.8, metalness: 0 });
        if (m.mat.emissive && m.mat.emissive.getHex()) mat.emissive.copy(m.mat.emissive);   // eye whites, catch-lights
        mats.push(mat);
        const mesh = new THREE.Mesh(flip || slot.flip ? mirrored(m.geo) : m.geo, mat); mesh.name = slot.id + '_' + m.name; g.add(mesh);
      }
    };
    for (const slot of rig.slots) {
      const part = findPart(slot.cat, cfg.parts[slot.cat]), pd = part && part.file ? ready.get(part.file) : null;
      if (!pd) continue;
      const xf = cfg.xform[slot.cat] || {}, jit = xf.s || 1, side = slot.flip || (slot.pos && slot.pos[0] < -1e-6) ? -1 : 1;
      const jr = xf.r || [0, 0, 0], extraRot = [jr[0], jr[1] * side, jr[2] * side];   // mirrored for the right-hand side
      const made = [];
      if (slot.on) {
        const parents = groups[slot.on]; if (!parents) continue;
        let anchors = parents[0].pd.meta.anchors && parents[0].pd.meta.anchors[slot.anchor]; if (!anchors) continue;
        anchors = Array.isArray(anchors) ? anchors : [anchors];
        for (const par of parents) anchors.forEach((a, k) => {
          const g = new THREE.Group(); g.name = slot.id + (anchors.length > 1 ? '_' + (k + 1) : '') + '_Group';
          const base = a.r || [0, 0, 0];
          applyXform(g, a.p, [base[0] + extraRot[0], base[1] + extraRot[1], base[2] + extraRot[2]], a.s, jit); par.g.add(g); addMeshes(g, pd, slot, !!a.flip); made.push({ g, pd });
          layout.push({ slot: g.name.replace(/_Group$/, ''), cat: slot.cat, part: part.id, on: slot.on, pos: a.p, rot: [g.rotation.x, g.rotation.y, g.rotation.z].map(r3), scale: g.scale.toArray().map(r3) });
        });
      } else {
        let pos = slot.pos.slice();
        if (tSlot && PUSH[slot.cat]) {
          const c = tSlot.pos; pos = [c[0] + (pos[0] - c[0]) * bw[0], slot.cat === 'leg' ? pos[1] : c[1] + (pos[1] - c[1]) * bw[1], c[2] + (pos[2] - c[2]) * bw[2]];
        }
        const bwp = world[slot.bone], g = new THREE.Group(); g.name = slot.id + '_Group';
        const rot = slot.rot || [0, 0, 0];
        applyXform(g, [pos[0] - bwp[0], pos[1] - bwp[1], pos[2] - bwp[2]], [rot[0] + extraRot[0], rot[1] + extraRot[1], rot[2] + extraRot[2]], slot.scale, jit);
        bones[slot.bone].add(g); addMeshes(g, pd, slot); made.push({ g, pd });
        layout.push({ slot: slot.id, cat: slot.cat, part: part.id, bone: slot.bone, pos: pos.map(r3), rot: [g.rotation.x, g.rotation.y, g.rotation.z].map(r3), scale: g.scale.toArray().map(r3), mirrored: !!slot.flip });
      }
      groups[slot.id] = made; used[slot.cat] = true;
    }
    scene.add(root);
    // motions: sampled into clips so they also travel inside the exported GLB
    const clips = {}, rest = {};
    for (const b of rig.bones) rest[b.name] = bones[b.name].position.clone();
    for (const name of Object.keys(rig.anim)) clips[name] = makeClip(rig, name, rest);
    const mixer = new THREE.AnimationMixer(root), actions = {};
    for (const n in clips) actions[n] = mixer.clipAction(clips[n]);
    actions.attack.setLoop(THREE.LoopOnce, 1); actions.attack.clampWhenFinished = true;
    mon = { root, bones, mats, mixer, actions, clips, rig, base: prev || 'idle', cur: null, rest, layout };
    mixer.addEventListener('finished', () => playMode(mon.base, 0.15));
    recolor();
    playMode(mon.base, 0);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root), sz = box.getSize(new THREE.Vector3()), sph = box.getBoundingSphere(new THREE.Sphere());
    // frame by height and by horizontal spread (seen from a 3/4 view), not by the loose bounding sphere
    fitInfo = { center: box.getCenter(new THREE.Vector3()).add(new THREE.Vector3(0, sz.y * 0.04, 0)), radius: Math.max(0.8, sz.y / 2, Math.hypot(sz.x, sz.z) * 0.4) };
    stage.scale.setScalar(Math.max(1.1, sph.radius * 0.8)); stage.position.set(sph.center.x * 0.2, 0, sph.center.z * 0.5);
    $('rigTag').textContent = `ほねぐみ：${rig.sub}（${rig.name}）`;
  }
  function makeClip(rig, name, rest) {
    const A = rig.anim[name], N = Math.max(12, Math.round(A.duration * 20)), per = {};
    A.motions.forEach(m => (per[m.b] = per[m.b] || []).push(m));
    const tracks = [], times = [...Array(N + 1).keys()].map(i => i / N * A.duration);
    for (const b in per) {
      const q = [], p = [];
      for (let i = 0; i <= N; i++) {
        const u = i / N, r = [0, 0, 0], d = [0, 0, 0];
        for (const m of per[b]) {
          const v = (m.off || 0) + m.amp * (m.w === 'p' ? Math.sin(Math.PI * u) : Math.sin(2 * Math.PI * ((m.cyc || 1) * u + (m.ph || 0))));
          (m.k === 'r' ? r : d)['xyz'.indexOf(m.a)] += v;
        }
        q.push(...new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], 'YXZ')).toArray());
        p.push(rest[b].x + d[0], rest[b].y + d[1], rest[b].z + d[2]);
      }
      if (per[b].some(m => m.k === 'r')) tracks.push(new THREE.QuaternionKeyframeTrack(b + '.quaternion', times, q));
      if (per[b].some(m => m.k === 'p')) tracks.push(new THREE.VectorKeyframeTrack(b + '.position', times, p));
    }
    return new THREE.AnimationClip(name, A.duration, tracks);
  }
  function playMode(name, fade) {
    if (!mon) return;
    const next = mon.actions[name], prev = mon.cur;
    if (name !== 'attack') mon.base = name;
    next.reset().play(); if (prev && prev !== next) next.crossFadeFrom(prev, fade == null ? 0.2 : fade, false);
    mon.cur = next;
    document.querySelectorAll('#modes button[data-m]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === mon.base && b.dataset.m !== 'attack')));
  }
  $('modes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) playMode(b.dataset.m, 0.15); });

  /* ================= Colours / skin finish ================= */
  function recolor() {
    if (!mon) return;
    const bySlot = {}, fin = M.skins.find(s => s.id === state.skin) || M.skins[0];
    Object.entries(M.colors).forEach(([k, s]) => s.materials.forEach(mn => bySlot[mn] = k));
    for (const m of mon.mats) {
      const k = bySlot[m.name]; if (k && state.colors[k]) m.color.set(state.colors[k]);
      if (['Skin', 'Belly', 'Deco'].includes(m.name)) {
        m.roughness = fin.roughness; m.metalness = fin.metalness;
        m.emissive.copy(m.color).multiplyScalar(fin.emissive);
      }
    }
  }

  /* ================= State, generation, rules ================= */
  let state = null, edited = false;
  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const hsl = (h, s, l) => '#' + new THREE.Color().setHSL(((h % 360) + 360) % 360 / 360, clamp(s, 0, 1), clamp(l, 0, 1)).getHexString().toUpperCase();
  function palette(rnd) {
    const h = rnd() * 360, s = 0.45 + rnd() * 0.4, l = 0.36 + rnd() * 0.2, far = rnd() < 0.5;
    return {
      skinColor: hsl(h, s, l), bellyColor: hsl(h + rnd() * 40 - 20, s * 0.55, Math.min(0.86, l + 0.3)),
      hornColor: rnd() < 0.5 ? hsl(h + 30, 0.25, 0.85) : hsl(h + 200, 0.15, 0.17), eyeColor: hsl(rnd() * 360, 0.9, 0.55),
      wingColor: hsl(h + (far ? 180 + rnd() * 40 : 30 + rnd() * 40), 0.5 + rnd() * 0.3, 0.45 + rnd() * 0.15), decoColor: hsl(h + 150 + rnd() * 60, 0.7, 0.55),
    };
  }
  function pickPart(cat, rigId, rnd) {
    const list = M.parts[cat.id].filter(p => p.id !== 'none');
    if (cat.none && rnd() < cat.none) return 'none';
    // parts made for this rig are favoured, but anything may turn up: odd combinations are welcome
    const bias = M.preferBias == null ? 1.5 : M.preferBias;   // mild: any part may land on any rig
    const w = list.map(p => (p.weight == null ? 1 : p.weight) * (p.prefer && p.prefer.includes(rigId) ? bias : 1));
    let r = rnd() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < list.length; i++) { r -= w[i]; if (r <= 0) return list[i].id; }
    return list[0].id;
  }
  const jitter = (cat, rnd) => { const [a, b] = cat.jitter || [0.85, 1.25]; return +(a + rnd() * (b - a)).toFixed(3); };
  const xformOf = (cat, rnd) => { const s = jitter(cat, rnd), m = cat.rot || [0, 0, 0]; return { s, r: m.map(x => +((rnd() * 2 - 1) * x).toFixed(3)) }; };
  const newName = () => ({ mode: 'auto', seed: 1 + Math.floor(Math.random() * 2147483646) });
  function generate(seed) {
    const rnd = mulberry32(seed), rig = M.rigs[Math.floor(rnd() * M.rigs.length)].id;
    const cfg = { seed, rig, parts: {}, xform: {}, skin: M.skins[Math.floor(rnd() * M.skins.length)].id, colors: palette(rnd), dex: {}, name: { mode: 'auto', seed: (seed * 2654435761) % 2147483647 || 1 } };
    M.categories.forEach(c => { cfg.parts[c.id] = pickPart(c, rig, rnd); cfg.xform[c.id] = xformOf(c, rnd); });
    // eye types bring their signature colour most of the time (red rage, golden menace...), not always
    const ey = findPart('eye', cfg.parts.eye); if (ey && ey.eyeColor && rnd() < 0.7) cfg.colors.eyeColor = ey.eyeColor.toUpperCase();
    return cfg;
  }
  function normalize(inp) {
    const cfg = { seed: Number.isFinite(+inp.seed) && +inp.seed > 0 ? Math.floor(+inp.seed) : 1, parts: {}, xform: {}, colors: {}, dex: {} }, missing = [];
    cfg.rig = RIGS[inp.rig] ? inp.rig : M.rigs[0].id; if (inp.rig && !RIGS[inp.rig]) missing.push(inp.rig);
    const ip = inp.parts || {};
    M.categories.forEach(c => {
      if (findPart(c.id, ip[c.id])) cfg.parts[c.id] = ip[c.id];
      else { cfg.parts[c.id] = M.parts[c.id][0].id; if (ip[c.id]) missing.push(ip[c.id]); }
      // v0.1 saved only "scales"; v1.0 keeps scale + rotation per category in "xform"
      const xf = (inp.xform || {})[c.id] || {}, s = +(xf.s != null ? xf.s : (inp.scales || {})[c.id]);
      const r = Array.isArray(xf.r) ? xf.r.slice(0, 3).map(x => clamp(+x || 0, -1.5, 1.5)) : [0, 0, 0];
      cfg.xform[c.id] = { s: Number.isFinite(s) && s > 0 ? clamp(s, 0.4, 2.2) : 1, r };
    });
    cfg.skin = M.skins.some(s => s.id === inp.skin) ? inp.skin : M.skins[0].id;
    if (MonsterBG.list.some(b => b.id === inp.bg)) cfg.bg = inp.bg;   // the scene behind the monster (optional; older saves have none)
    Object.entries(M.colors).forEach(([k, s]) => cfg.colors[k] = /^#[0-9a-f]{6}$/i.test((inp.colors || {})[k] || '') ? inp.colors[k].toUpperCase() : s.options[0]);
    ['habitat', 'diet', 'temper', 'ability', 'notes'].forEach(k => { const v = (inp.dex || {})[k]; if (typeof v === 'string' && v.trim()) cfg.dex[k] = v.slice(0, 400); });
    // name is kept apart from the appearance: {mode: auto|manual, seed, text}
    const n = inp.name, oldName = (inp.dex || {}).name;
    if (n && typeof n === 'object' && n.mode === 'manual' && typeof n.text === 'string' && n.text.trim()) cfg.name = { mode: 'manual', text: n.text.slice(0, 40), seed: +n.seed || 1 };
    else if (typeof n === 'string' && n.trim()) cfg.name = { mode: 'manual', text: n.slice(0, 40), seed: 1 };
    else if (typeof oldName === 'string' && oldName.trim()) cfg.name = { mode: 'manual', text: oldName.slice(0, 40), seed: 1 };
    else cfg.name = { mode: 'auto', seed: n && +n.seed > 0 ? Math.floor(+n.seed) : (cfg.seed * 2654435761) % 2147483647 || 1 };
    return { cfg, missing };
  }
  function nameText(cfg) { return cfg.name.mode === 'manual' ? cfg.name.text : MonsterNames.generate(cfg.name.seed); }
  function exportConfig() {
    const c = JSON.parse(JSON.stringify(state));
    c.id = 'MON-' + pad(state.seed) + (edited ? 'e' : '');
    c.bg = bgId;
    c.name = { text: nameText(state), mode: state.name.mode, seed: state.name.seed };
    c.layout = mon ? mon.layout : [];     // resolved placement / rotation / scale of every part (for reference)
    return c;
  }
  const regenSame = cfg => JSON.stringify([cfg.rig, cfg.parts, cfg.xform, cfg.skin, cfg.colors]) === JSON.stringify((g => [g.rig, g.parts, g.xform, g.skin, g.colors])(generate(cfg.seed)));

  /* ----- apply state to the 3D view ----- */
  let busy = 0;
  async function ensureParts(cfg) {
    for (const c of M.categories) {
      const p = findPart(c.id, cfg.parts[c.id]); if (!p || !p.file) continue;
      await loadPart(p);
    }
  }
  let applying = Promise.resolve();
  function show(opts = {}) {
    busy++; $('loading').hidden = false;
    applying = applying.then(async () => {
      await ensureParts(state); buildMonster(state);
      if (opts.fit) resetView();
    }).catch(e => { console.error(e); toast('読み込みに失敗しました'); }).finally(() => { if (--busy === 0) $('loading').hidden = true; });
    return applying;
  }

  /* ================= UI ================= */
  let tab = 'PARTS';
  const catsOfRig = () => { const s = new Set(RIGS[state.rig].slots.map(x => x.cat)); return M.categories.filter(c => s.has(c.id)); };
  const RIG_JA = { humanoid: 'ヒューマノイド', quadruped: 'クアドラペッド', insect: 'インセクト', serpentine: 'サーペンタイン' };
  const TAB_LABEL = { RIG: 'ほねぐみ', PARTS: 'パーツ', COLOR: 'いろ', BG: 'はいけい', NOTES: 'メモ' };
  function renderTabs() { $('tabs').innerHTML = M.tabs.map(t => `<button role="tab" data-t="${t}" aria-selected="${t === tab}">${TAB_LABEL[t] || t}</button>`).join(''); }
  $('tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; tab = b.dataset.t; renderTabs(); renderPanel(); $('panel').scrollTop = 0; });
  function renderId() {
    $('monId').innerHTML = `MON <b>#${pad(state.seed)}</b>${edited ? ' 編集中' : ''}`;
    renderName();
  }
  function renderPanel() {
    let h = '';
    if (tab === 'RIG') {
      h += `<div class="sec"><h2>ほねぐみテンプレート</h2><div class="opts">` + M.rigs.map(r => `<button class="chip rigcard" data-rig="${r.id}" aria-pressed="${state.rig === r.id}">${esc(RIG_JA[r.id] || r.name)}<small>(${esc(r.sub)})</small></button>`).join('') +
        `</div><p class="note">骨格ごとにボーンと動きが別々に用意されています。パーツは共通のライブラリから、骨格に合わせて自動配置されます。</p></div>`;
    } else if (tab === 'PARTS') {
      catsOfRig().forEach(c => {
        h += `<div class="sec"><h2>${esc(c.label)}<span class="n">${M.parts[c.id].filter(p => p.id !== 'none').length}種</span><button class="mini" data-roll="${c.id}" aria-label="${esc(c.label)}をランダムに">ランダム</button></h2><div class="opts">` +
          M.parts[c.id].map(p => `<button class="chip" data-cat="${c.id}" data-id="${esc(p.id)}" aria-pressed="${state.parts[c.id] === p.id}">${esc(p.name)}</button>`).join('') + '</div></div>';
      });
      h += `<div class="sec"><h2>表皮</h2><div class="opts">` + M.skins.map(s => `<button class="chip" data-skin="${s.id}" aria-pressed="${state.skin === s.id}">${esc(s.name)}</button>`).join('') + '</div></div>';
    } else if (tab === 'BG') {
      h += `<div class="sec"><h2>はいけい</h2><div class="opts">` + MonsterBG.list.map(b => `<button class="chip bgc" data-bg="${b.id}" aria-pressed="${bgId === b.id}"><img src="${bgThumb(b.id)}" alt=""><span>${esc(b.name)}</span></button>`).join('') +
        `</div><p class="note">モンスターの後ろの景色と、足もとの台座の見た目が変わります。選んだ背景はこの端末に覚えておき、図鑑登録にもいっしょに保存されます。</p></div>`;
    } else if (tab === 'COLOR') {
      for (const [k, s] of Object.entries(M.colors)) {
        const custom = !s.options.map(x => x.toUpperCase()).includes(state.colors[k]);
        h += `<div class="sec"><h2>${esc(s.label)}</h2><div class="opts">` +
          s.options.map(c => `<button class="sw" data-color="${k}" data-v="${c}" style="background:${c}" aria-label="${c}" aria-pressed="${state.colors[k] === c.toUpperCase()}"></button>`).join('') +
          `<label class="pick${custom ? ' on' : ''}" title="自由に選ぶ"><input type="color" data-color="${k}" value="${state.colors[k]}"></label><span class="hex">${state.colors[k]}</span></div></div>`;
      }
      h += `<div class="sec"><button class="chip" id="rerollColors">配色をランダムに</button></div>`;
    } else {
      const d = state.dex || {}, dl = (k, a) => `<datalist id="dl_${k}">${a.map(x => `<option value="${esc(x)}">`).join('')}</datalist>`;
      h += `<p class="note">生成直後はすべて未設定です。外見を眺めて、あなたが決めてください。</p>
        <div class="field"><label for="f_habitat">生息地</label><input id="f_habitat" data-dex="habitat" list="dl_habitat" maxlength="40" placeholder="未設定" value="${esc(d.habitat)}">${dl('habitat', M.dex.habitat)}</div>
        <div class="field"><label for="f_diet">食性</label><input id="f_diet" data-dex="diet" list="dl_diet" maxlength="40" placeholder="未設定" value="${esc(d.diet)}">${dl('diet', M.dex.diet)}</div>
        <div class="field"><label for="f_temper">性格</label><input id="f_temper" data-dex="temper" list="dl_temper" maxlength="40" placeholder="未設定" value="${esc(d.temper)}">${dl('temper', M.dex.temper)}</div>
        <div class="field"><label for="f_ability">特殊能力</label><input id="f_ability" data-dex="ability" maxlength="80" placeholder="未設定" value="${esc(d.ability)}"></div>
        <div class="field"><label for="f_notes">自由記述</label><textarea id="f_notes" data-dex="notes" maxlength="400" placeholder="未設定">${esc(d.notes)}</textarea></div>
        <p class="note">「図鑑登録」を押すと、この内容といっしょに保存されます。</p>`;
    }
    $('panel').innerHTML = h;
  }
  $('panel').addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.bg) { setBg(t.dataset.bg); return renderPanel(); }
    if (t.dataset.rig) return setRig(t.dataset.rig);
    if (t.dataset.cat) return choose(t.dataset.cat, t.dataset.id);
    if (t.dataset.roll) return rollCategory(t.dataset.roll);
    if (t.dataset.skin) { state = Object.assign({}, state, { skin: t.dataset.skin }); touch(); recolor(); return renderPanel(); }
    if (t.dataset.color) return setColor(t.dataset.color, t.dataset.v);
    if (t.id === 'rerollColors') { state = Object.assign({}, state, { colors: palette(mulberry32(Math.floor(Math.random() * 1e9))) }); touch(); recolor(); renderPanel(); }
  });
  $('panel').addEventListener('input', e => {
    const t = e.target;
    if (t.type === 'color') return setColor(t.dataset.color, t.value, true);
    if (t.dataset.dex) { const dex = Object.assign({}, state.dex); const v = t.value.trim(); if (v) dex[t.dataset.dex] = v; else delete dex[t.dataset.dex]; state = Object.assign({}, state, { dex }); }
  });
  $('panel').addEventListener('change', e => { if (e.target.type === 'color') renderPanel(); });
  function touch() { edited = true; renderId(); }
  function setRig(id) { if (state.rig === id) return; state = Object.assign({}, state, { rig: id }); touch(); renderPanel(); show({ fit: true }); }
  function choose(cat, id) {
    if (state.parts[cat] === id) return;
    state = Object.assign({}, state, { parts: Object.assign({}, state.parts, { [cat]: id }) });
    const p = findPart(cat, id); if (cat === 'eye' && p && p.eyeColor) state.colors = Object.assign({}, state.colors, { eyeColor: p.eyeColor.toUpperCase() });
    touch(); renderPanel(); show();
  }
  function rollCategory(cat) {
    const c = M.categories.find(x => x.id === cat), rnd = mulberry32(Math.floor(Math.random() * 1e9));
    state = Object.assign({}, state, { parts: Object.assign({}, state.parts, { [cat]: pickPart(c, state.rig, rnd) }), xform: Object.assign({}, state.xform, { [cat]: xformOf(c, rnd) }) });
    touch(); renderPanel(); show();
  }
  function setColor(k, v, live) {
    state = Object.assign({}, state, { colors: Object.assign({}, state.colors, { [k]: v.toUpperCase() }) }); touch(); recolor();
    if (live) { const h = $('panel').querySelector(`input[data-color="${k}"]`); if (h) h.closest('.opts').querySelector('.hex').textContent = state.colors[k]; } else renderPanel();
  }
  let toastT = 0;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2800); }

  function randomize() {
    const keep = state && state.name.mode === 'manual' ? state.name : null;
    state = generate(1 + Math.floor(Math.random() * 99999)); edited = false;
    if (keep) { state.name = keep; toast('手動でつけた名前はそのままです(「ネームシャッフル」で自動の名前に戻せます)'); }
    renderId(); renderPanel(); show({ fit: true });
  }
  /* ----- name: auto / shuffle / manual, independent of the appearance ----- */
  function renderName() {
    const inp = $('nameIn'); if (document.activeElement !== inp) inp.value = nameText(state);
  }
  $('btnShuffle').onclick = () => { state = Object.assign({}, state, { name: newName() }); renderName(); };
  $('nameIn').addEventListener('input', e => {
    const v = e.target.value.trim();
    state = Object.assign({}, state, { name: v ? { mode: 'manual', text: e.target.value.slice(0, 40), seed: state.name.seed } : { mode: 'auto', seed: state.name.seed } });
  });
  $('nameIn').addEventListener('blur', renderName);
  function loadConfig(obj, quiet) {
    const { cfg, missing } = normalize(obj || {});
    state = cfg; edited = !regenSame(cfg);
    if (cfg.bg) { setBg(cfg.bg); delete state.bg; }
    renderId(); renderPanel(); show({ fit: true });
    if (!quiet) toast(missing.length ? `見つからない項目(${missing.join(', ')})は初期値に置き換えました` : 'モンスターを再現しました');
  }
  const nat = k => { try { window.NativeApp && NativeApp.onAction(k); } catch (e) {} };   // lets the iOS app count big actions (full-screen ads are paced by it)
  $('btnRandom').onclick = () => { randomize(); nat('random'); };

  /* ================= Codex (saved monsters) ================= */
  const readCodex = () => { try { return JSON.parse(localStorage.getItem(STORE) || '[]'); } catch (e) { return []; } };
  const writeCodex = l => { try { localStorage.setItem(STORE, JSON.stringify(l)); return true; } catch (e) { return false; } };
  function thumb() {
    try {
      renderer.render(scene, camera);
      const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), src = renderer.domElement, s = Math.min(src.width, src.height);
      g.fillStyle = '#2b2562'; g.fillRect(0, 0, 128, 128);
      const bgc = $('bg'), bs = Math.min(bgc.width, bgc.height); g.drawImage(bgc, (bgc.width - bs) / 2, (bgc.height - bs) / 2, bs, bs, 0, 0, 128, 128);
      g.drawImage(src, (src.width - s) / 2, (src.height - s) / 2, s, s, 0, 0, 128, 128);
      return c.toDataURL('image/jpeg', 0.8);
    } catch (e) { return ''; }
  }
  $('btnSave').onclick = () => {
    const cfg = exportConfig(), list = readCodex().filter(x => x.config.id !== cfg.id);
    list.unshift({ config: cfg, at: Date.now(), thumb: thumb() });
    const ok = writeCodex(list.slice(0, 40));
    $('saveNote').textContent = ok ? 'この端末のブラウザに保存しました。ヘッダーの「図鑑」からいつでも再現できます。下のJSONを控えておけば、別の端末でも同じ個体を作れます。'
      : 'ブラウザへの保存ができない環境です。下のJSONを控えておけば、「図鑑」から同じ個体を再現できます。';
    $('jsonOut').value = JSON.stringify(cfg, null, 2); $('dlgSave').showModal(); nat('save');
  };
  $('btnCloseSave').onclick = () => $('dlgSave').close();
  $('btnCopyJson').onclick = async () => { try { await navigator.clipboard.writeText($('jsonOut').value); toast('コピーしました'); } catch (e) { $('jsonOut').select(); toast('選択しました。長押しでコピーしてください'); } };
  $('btnDlJson').onclick = () => { const c = exportConfig(); saveFile(c.id + '.json', JSON.stringify(c, null, 2), 'application/json'); };
  function renderCodex() {
    const l = readCodex();
    $('dexList').innerHTML = l.length ? l.map((x, i) => {
      const c = x.config, d = c.dex || {}, rig = (M.rigs.find(r => r.id === c.rig) || {}).name || c.rig, nm = (c.name && c.name.text) || d.name;
      const sub = [rig, d.habitat, d.diet, d.temper].filter(Boolean).join(' ・ ');
      return `<div class="card"><img alt="" src="${esc(x.thumb || '')}"><button class="t" data-i="${i}"><b>${esc(nm || '名前未設定')}</b><small>${esc(c.id)}</small><small>${esc(sub)}</small></button><button class="del" data-del="${i}" aria-label="削除">削除</button></div>`;
    }).join('') : '<p class="empty">まだ登録がありません。気に入った個体を「図鑑登録」しましょう。</p>';
  }
  $('btnCodex').onclick = () => { renderCodex(); $('jsonIn').value = ''; $('dlgCodex').showModal(); };
  $('btnCloseCodex').onclick = () => $('dlgCodex').close();
  $('dexList').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const l = readCodex();
    if (b.dataset.del != null) { l.splice(+b.dataset.del, 1); writeCodex(l); return renderCodex(); }
    const it = l[+b.dataset.i]; if (it) { $('dlgCodex').close(); loadConfig(it.config); }
  });
  function parseAndLoad(text) {
    let o; try { o = JSON.parse(text); } catch (e) { toast('JSONの形式が正しくありません'); return; }
    if (!o || typeof o !== 'object') { toast('JSONの形式が正しくありません'); return; }
    $('dlgCodex').close(); loadConfig(o);
  }
  $('btnApplyJson').onclick = () => parseAndLoad($('jsonIn').value);
  $('fileIn').onchange = async e => { const f = e.target.files[0]; if (f) parseAndLoad(await f.text()); e.target.value = ''; };

  /* ================= File output (plain download, or the artifact downloads capability) ================= */
  let dl = null;
  if (window.claude && typeof window.claude.use === 'function') window.claude.use('downloads').then(x => dl = x).catch(() => {});
  async function saveFile(name, data, mime) {
    if (window.NativeApp && NativeApp.isNative) {       // iOS app: share sheet (Save to Files, AirDrop...)
      const r = await NativeApp.saveFile(name, data, mime);
      toast(r === true ? `${name} を出力しました` : r === null ? '保存をキャンセルしました' : '保存できませんでした'); return;
    }
    if (dl) {
      let fname = name, payload = data;
      if (/\.glb$/i.test(name)) { fname = name.replace(/\.glb$/i, '.zip'); payload = zipStore(name, new Uint8Array(data)); }
      try { await dl.save({ filename: fname, data: payload }); toast(fname !== name ? `${fname} を保存しました(中に${name})` : `${fname} を保存しました`); }
      catch (e) { toast(e && e.code === 'declined' ? '保存をキャンセルしました' : '保存できませんでした'); }
      return;
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: mime })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast(name + ' を出力しました');
  }
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function zipStore(name, bytes) {
    let crc = 0xFFFFFFFF; for (let i = 0; i < bytes.length; i++) crc = CRC[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8); crc = (crc ^ 0xFFFFFFFF) >>> 0;
    const nm = new TextEncoder().encode(name), out = new Uint8Array(30 + nm.length + bytes.length + 46 + nm.length + 22), dv = new DataView(out.buffer); let o = 0;
    const hdr = (sig, central) => {
      dv.setUint32(o, sig, true); o += 4; if (central) { dv.setUint16(o, 20, true); o += 2; }
      dv.setUint16(o, 20, true); dv.setUint16(o + 2, 0x0800, true); dv.setUint16(o + 4, 0, true); dv.setUint32(o + 6, 0x00210000, true);
      dv.setUint32(o + 10, crc, true); dv.setUint32(o + 14, bytes.length, true); dv.setUint32(o + 18, bytes.length, true); dv.setUint16(o + 22, nm.length, true); dv.setUint16(o + 24, 0, true); o += 26;
    };
    hdr(0x04034b50, false); out.set(nm, o); o += nm.length; out.set(bytes, o); o += bytes.length;
    const cd = o; hdr(0x02014b50, true); dv.setUint16(o, 0, true); dv.setUint16(o + 2, 0, true); dv.setUint16(o + 4, 0, true); dv.setUint32(o + 6, 0, true); dv.setUint32(o + 10, 0, true); o += 14;
    out.set(nm, o); o += nm.length;
    dv.setUint32(o, 0x06054b50, true); dv.setUint16(o + 8, 1, true); dv.setUint16(o + 10, 1, true); dv.setUint32(o + 12, o - cd, true); dv.setUint32(o + 16, cd, true);
    return out;
  }

  /* ================= GLB export (rest pose + the rig's three motions) ================= */
  function exportGLB() {
    return applying.then(() => new Promise((resolve, reject) => {
      const m = mon, prevTime = m.cur && m.cur.time;
      m.mixer.stopAllAction();
      for (const n in m.bones) { m.bones[n].position.copy(m.rest[n]); m.bones[n].quaternion.identity(); }
      m.root.userData.monsterConfig = exportConfig();
      const restore = () => { playMode(m.base, 0); if (prevTime) m.cur.time = prevTime; };
      try { new THREE.GLTFExporter().parse(m.root, r => { restore(); resolve(r); }, { binary: true, animations: Object.values(m.clips) }); }
      catch (e) { restore(); reject(e); }
    }));
  }
  $('btnGlb').onclick = async () => {
    try { const buf = await exportGLB(); await saveFile(exportConfig().id + '.glb', buf, 'model/gltf-binary'); nat('glb'); }
    catch (e) { console.error(e); toast('GLBの出力に失敗しました'); }
  };

  /* ================= Boot ================= */
  let last = performance.now();
  function loop(now) {
    const dt = clamp((now - last) / 1000, 0, 0.05); last = now;
    if (mon) mon.mixer.update(dt);
    controls.update(); renderer.render(scene, camera); requestAnimationFrame(loop);
  }
  (async function boot() {
    try {
      M = await (await fetch(ASSET + 'manifest.json')).json();
      for (const r of M.rigs) RIGS[r.id] = await (await fetch(ASSET + r.file)).json();
      await MonsterNames.load(ASSET + (M.names || 'names.json'));
    } catch (e) { $('loading').textContent = '素材リストを読み込めませんでした'; console.error(e); return; }
    if (!M.tabs.includes('BG')) M.tabs.splice(Math.max(0, M.tabs.indexOf('NOTES')), 0, 'BG');
    setBg(bgId, true); resize(); renderTabs(); requestAnimationFrame(loop);
    let start = null; try { const h = decodeURIComponent(location.hash.slice(1)); if (h.startsWith('{')) start = JSON.parse(h); } catch (e) {}
    if (start) loadConfig(start, true); else randomize();
    setTimeout(() => M.categories.forEach(c => M.parts[c.id].forEach(p => loadPart(p).catch(() => {}))), 700);
    window.MonsterGen = { get state() { return state; }, camera, controls, exportConfig, exportGLB, loadConfig, generate, setBg, get bg() { return bgId; }, show: () => applying, setRig, choose, playMode, mon: () => mon, M: () => M };
  })();
})();
