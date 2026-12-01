/* FIGHTER GENERATOR - Prototype v0.1
 * One common humanoid rig (assets/rig.json, A-pose rest). Every part is a GLB skinned to it.
 * Body build = bone rest offsets (rig.json "deltas", linear per parameter) + same-named morph targets on the parts,
 * so the skeleton and the shared motions stay valid for every body. All lists come from assets/manifest.json. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const ASSET = 'assets/', STORE = 'fightergen.roster.v1';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pad = n => String(n).padStart(5, '0');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ================= Viewer ================= */
  const view = $('view');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  view.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 60);
  scene.add(new THREE.HemisphereLight(0xf4f1ff, 0x3a3030, 0.7));
  const key = new THREE.DirectionalLight(0xfff2e2, 0.95); key.position.set(1.5, 3, 2.5); scene.add(key);
  const rim = new THREE.DirectionalLight(0xff8a70, 0.55); rim.position.set(-2.5, 2, -2.5); scene.add(rim);
  (function stage() {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.15, 72), new THREE.MeshLambertMaterial({ color: 0x24262d })); disc.rotation.x = -Math.PI / 2; disc.position.y = -0.004; scene.add(disc);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.15, 72), new THREE.MeshBasicMaterial({ color: 0xe8402f })); ring.rotation.x = -Math.PI / 2; ring.position.y = -0.002; scene.add(ring);
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.9), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.001; scene.add(sh);
  })();
  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enablePan = false; controls.enableDamping = true; controls.dampingFactor = 0.12; controls.minPolarAngle = 0.2; controls.maxPolarAngle = 1.75;
  let figH = 1.8;
  function fitDistance() {
    const vf = camera.fov * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
    return Math.max((figH * 0.64) / Math.tan(vf / 2), 0.8 / Math.tan(hf / 2)) + 0.3;
  }
  function setView(deg) {
    const d = fitDistance(), a = deg * Math.PI / 180, t = new THREE.Vector3(0, figH * 0.53, 0);
    controls.target.copy(t); camera.position.set(t.x + Math.sin(a) * d, t.y + d * 0.12, t.z + Math.cos(a) * d);
    controls.minDistance = 0.45; controls.maxDistance = d * 2; controls.update();
  }
  function resize() { const w = view.clientWidth, h = view.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  new ResizeObserver(resize).observe(view);
  $('views').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setView(+b.dataset.v); });

  /* ================= Rig ================= */
  let M = null, RIG = null, skeleton = null, root = null;
  const bones = {}, canon = {}, parentOf = {};
  function buildRig() {
    root = new THREE.Group(); root.name = 'Fighter_Root';
    for (const b of RIG.bones) {
      const bone = new THREE.Bone(); bone.name = b.name; canon[b.name] = new THREE.Vector3().fromArray(b.position); parentOf[b.name] = b.parent;
      bone.position.copy(canon[b.name]).sub(b.parent ? canon[b.parent] : new THREE.Vector3());
      (b.parent ? bones[b.parent] : root).add(bone); bones[b.name] = bone;
    }
    root.updateMatrixWorld(true);
    skeleton = new THREE.Skeleton(RIG.bones.map(b => bones[b.name]));   // bind = canonical A-pose, never recomputed
    scene.add(root);
  }
  const restWorld = {};
  function applyBody() {   // move bone rest positions by the body parameters (linear deltas from rig.json)
    for (const b of RIG.bones) {
      const p = canon[b.name].clone(), d = RIG.deltas[b.name] || {};
      for (const k in d) p.x += d[k][0] * state.body[k], p.y += d[k][1] * state.body[k], p.z += d[k][2] * state.body[k];
      restWorld[b.name] = p;
    }
    for (const b of RIG.bones) bones[b.name].position.copy(restWorld[b.name]).sub(b.parent ? restWorld[b.parent] : new THREE.Vector3());
    const fit = {}; M.categories.forEach(c => { const p = findPart(c.id, state.parts[c.id]); if (p && p.fit) Object.assign(fit, p.fit); });
    root.traverse(o => {
      if (!o.isMesh || !o.morphTargetDictionary) return;
      for (const n in o.morphTargetDictionary) o.morphTargetInfluences[o.morphTargetDictionary[n]] = n in state.body ? state.body[n] : (fit[n] || 0);
    });
    figH = restWorld.Head.y + 0.25;
    if (skelHelper) skelHelper.visible = skelOn;
  }

  /* ================= Parts (cached GLBs, never mutated) ================= */
  const loader = new THREE.GLTFLoader(), cache = new Map();
  const findPart = (cat, id) => (M.parts[cat] || []).find(p => p.id === id);
  const boneIdx = n => skeleton.bones.findIndex(b => b.name === n);
  function loadPart(part) {
    if (!part || !part.file) return Promise.resolve({ pieces: [] });
    if (cache.has(part.file)) return cache.get(part.file);
    const pr = loader.loadAsync(ASSET + part.file).then(gltf => {
      const pieces = []; gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse(o => {
        if (!o.isMesh) return;
        const geo = o.geometry.clone(), n = geo.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), G = ['getX', 'getY', 'getZ', 'getW'];
        if (o.isSkinnedMesh) {
          const remap = o.skeleton.bones.map(b => Math.max(0, boneIdx(b.name))), a = geo.attributes.skinIndex, w = geo.attributes.skinWeight;
          const ws = w.normalized ? 1 / (w.array instanceof Uint8Array ? 255 : 65535) : 1;
          for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { si[i * 4 + k] = remap[a[G[k]](i)]; sw[i * 4 + k] = w[G[k]](i) * ws; }
        } else { geo.applyMatrix4(o.matrixWorld); const bi = Math.max(0, boneIdx(part.bone || 'Head')); for (let i = 0; i < n; i++) { si[i * 4] = bi; sw[i * 4] = 1; } }
        geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
        const dict = o.morphTargetDictionary || {}, names = Object.keys(dict).sort((x, y) => dict[x] - dict[y]);
        const morphs = (geo.morphAttributes.position || []).map((_, i) => names[i] || (part.morphs && part.morphs[i]) || 'm' + i);
        pieces.push({ geo, materials: Array.isArray(o.material) ? o.material : [o.material], morphs });
      });
      return { pieces };
    });
    cache.set(part.file, pr); pr.catch(() => cache.delete(part.file)); return pr;
  }
  const live = {}; let allMats = [];
  function dispMat(src, morph) {
    const m = new THREE.MeshStandardMaterial({ name: src.name, color: src.color.clone(), roughness: 0.62, metalness: 0, side: src.side, skinning: true, morphTargets: morph, transparent: false });
    if (src.emissive) m.emissive.copy(src.emissive);
    m.userData.src = src; return m;
  }
  async function setPart(cat, part) {
    const cur = live[cat.id]; if (cur && cur.id === part.id) return;
    const data = await loadPart(part), group = new THREE.Group(); group.name = cat.label ? cat.id + '_Group' : cat.id;
    data.pieces.forEach((pc, i) => {
      const mats = pc.materials.map(m => dispMat(m, pc.morphs.length > 0));
      const mesh = new THREE.SkinnedMesh(pc.geo, mats.length === 1 ? mats[0] : mats);
      mesh.name = (pc.materials.length ? '' : '') + cat.id + '_Mesh' + (data.pieces.length > 1 ? '_' + (i + 1) : ''); mesh.frustumCulled = false;
      if (pc.morphs.length) { mesh.morphTargetDictionary = {}; pc.morphs.forEach((n, k) => mesh.morphTargetDictionary[n] = k); mesh.morphTargetInfluences = pc.morphs.map(() => 0); }
      group.add(mesh); mesh.bind(skeleton, new THREE.Matrix4());
    });
    if (cur) { cur.group.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose()); }); root.remove(cur.group); }
    root.add(group); live[cat.id] = { id: part.id, group };
  }
  function recolor() {
    const bySlot = {}; Object.entries(M.colors).forEach(([k, s]) => s.materials.forEach(n => bySlot[n] = k));
    allMats = [];
    root.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { allMats.push(m); const k = bySlot[m.name]; m.color.set(k && state.colors[k] ? state.colors[k] : '#' + m.userData.src.color.getHexString()); }); });
    applyXray();
  }
  let queue = Promise.resolve(), pending = 0;
  function apply() {
    pending++; $('loading').hidden = false;
    queue = queue.then(async () => {
      for (const c of M.categories) await setPart(c, findPart(c.id, state.parts[c.id]) || M.parts[c.id][0]);
      applyBody(); recolor();
    }).catch(e => { console.error(e); toast('パーツの読み込みに失敗しました'); }).finally(() => { if (--pending === 0) $('loading').hidden = true; });
    return queue;
  }

  /* ================= Poses: A (rest) / T / fighting stance (one shared motion for every body) ================= */
  const pose = { mode: 'stance', t: 0 };
  const AIM = { LeftUpperArm: 'LeftLowerArm', LeftLowerArm: 'LeftHand', RightUpperArm: 'RightLowerArm', RightLowerArm: 'RightHand', LeftUpperLeg: 'LeftLowerLeg', LeftLowerLeg: 'LeftFoot', RightUpperLeg: 'RightLowerLeg', RightLowerLeg: 'RightFoot' };
  function stanceSpec(t) {
    const b = Math.sin(t * Math.PI * 2 * 1.6), b2 = Math.sin(t * Math.PI * 2 * 1.6 + 0.6);
    return {
      euler: { Hips: [0, -0.42, 0], Spine: [0.06, 0.14, 0], Chest: [0.05 + 0.01 * b, 0.12, 0], Neck: [0, 0.06, 0], Head: [-0.08, 0.13, 0] },
      aim: {
        LeftUpperArm: ['Chest', [0.3, -0.6 + 0.03 * b2, 0.74]], LeftLowerArm: ['Chest', [-0.2, 0.62, 0.76]],
        RightUpperArm: ['Chest', [-0.34, -0.78, 0.48]], RightLowerArm: ['Chest', [0.3, 0.76 + 0.03 * b2, 0.56]],
        LeftUpperLeg: [null, [0.13, -0.92 - 0.02 * b, 0.36]], LeftLowerLeg: [null, [0.05, -0.97, -0.1]],
        RightUpperLeg: [null, [-0.15, -0.95 - 0.02 * b, -0.27]], RightLowerLeg: [null, [-0.08, -0.92, -0.38]],
      },
      hips: [0, -0.075 + 0.014 * b, 0],
    };
  }
  const T_SPEC = { euler: {}, aim: { LeftUpperArm: ['Chest', [1, 0, 0]], LeftLowerArm: ['Chest', [1, 0, 0]], RightUpperArm: ['Chest', [-1, 0, 0]], RightLowerArm: ['Chest', [-1, 0, 0]] }, hips: [0, 0, 0] };
  const A_SPEC = { euler: {}, aim: {}, hips: [0, 0, 0] };
  function solve(spec) {     // -> local quaternions per bone (rest is identity everywhere)
    const qW = {}, out = {};
    for (const b of RIG.bones) {
      const pq = b.parent ? qW[b.parent] : new THREE.Quaternion();
      let ql = new THREE.Quaternion();
      if (spec.euler[b.name]) { const e = spec.euler[b.name]; ql.setFromEuler(new THREE.Euler(e[0], e[1], e[2], 'YXZ')); }
      else if (spec.aim[b.name]) {
        const [frame, dir] = spec.aim[b.name], fq = frame ? qW[frame] : new THREE.Quaternion();
        const rest = restWorld[AIM[b.name]].clone().sub(restWorld[b.name]).normalize();
        const qw = fq.clone().multiply(new THREE.Quaternion().setFromUnitVectors(rest, new THREE.Vector3().fromArray(dir).normalize()));
        ql = pq.clone().invert().multiply(qw);
      }
      qW[b.name] = pq.clone().multiply(ql); out[b.name] = ql;
    }
    return out;
  }
  const specFor = (mode, t) => mode === 'T' ? T_SPEC : mode === 'A' ? A_SPEC : stanceSpec(t);
  function updatePose(dt) {
    pose.t += dt;
    const spec = specFor(pose.mode, pose.t), q = solve(spec), k = 1 - Math.exp(-14 * dt);
    for (const n in q) bones[n].quaternion.slerp(q[n], k);
    const hp = restWorld.Hips.clone().add(new THREE.Vector3().fromArray(spec.hips));
    bones.Hips.position.lerp(hp, k);
  }
  $('poses').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; pose.mode = b.dataset.p; [...$('poses').children].forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
  function clips() {    // the same motions, sampled for export
    const mk = (name, dur, frames, specAt) => {
      const times = [], tr = {}, hp = [];
      for (let i = 0; i <= frames; i++) {
        const t = i / frames * dur, s = specAt(t), q = solve(s); times.push(t);
        for (const n in q) (tr[n] = tr[n] || []).push(...q[n].toArray());
        hp.push(...restWorld.Hips.clone().add(new THREE.Vector3().fromArray(s.hips)).toArray());
      }
      const tracks = Object.keys(tr).filter(n => tr[n].some((x, i) => Math.abs(x - (i % 4 === 3 ? 1 : 0)) > 1e-5)).map(n => new THREE.QuaternionKeyframeTrack(n + '.quaternion', times, tr[n]));
      tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, hp));
      return new THREE.AnimationClip(name, dur, tracks);
    };
    return [mk('Stance', 1 / 1.6, 24, stanceSpec), mk('TPose', 1, 1, () => T_SPEC)];
  }

  /* ================= Skeleton / x-ray view ================= */
  let skelHelper = null, skelOn = false;
  function applyXray() { for (const m of allMats) { m.transparent = skelOn; m.opacity = skelOn ? 0.35 : 1; m.depthWrite = !skelOn; m.needsUpdate = true; } }
  $('skel').onclick = () => {
    skelOn = !skelOn; $('skel').setAttribute('aria-pressed', String(skelOn));
    if (!skelHelper) { skelHelper = new THREE.SkeletonHelper(root); skelHelper.material.depthTest = false; skelHelper.material.linewidth = 2; skelHelper.renderOrder = 10; scene.add(skelHelper); }
    skelHelper.visible = skelOn; applyXray();
  };

  /* ================= State / random ================= */
  let state = null, edited = false;
  const P0 = () => { const b = {}; M.params.forEach(p => b[p.id] = 0); return b; };
  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const pick = (arr, r) => arr[Math.floor(r() * arr.length)];
  function generate(seed) {
    const r = mulberry32(seed), cfg = { seed, parts: {}, body: P0(), colors: {}, name: '', school: '' };
    M.categories.forEach(c => cfg.parts[c.id] = pick(M.parts[c.id], r).id);
    const type = pick(M.bodyTypes, r); cfg.bodyType = type.id;
    M.params.forEach(p => cfg.body[p.id] = +clamp((type.values[p.id] || 0) + (r() - 0.5) * 0.5, -1, 1).toFixed(2));
    Object.entries(M.colors).forEach(([k, s]) => cfg.colors[k] = pick(s.options, r).toUpperCase());
    const out = findPart('outfit', cfg.parts.outfit), pref = (out && out.styles) || [];
    cfg.style = pref.length && r() < 0.6 ? pick(pref, r) : pick(M.styles, r).id;   // usually fits the outfit, sometimes a surprise
    return cfg;
  }
  function normalize(inp) {
    const cfg = { seed: Number.isFinite(+inp.seed) && +inp.seed > 0 ? Math.floor(+inp.seed) : 1, parts: {}, body: P0(), colors: {} }, missing = [];
    M.categories.forEach(c => { const id = (inp.parts || {})[c.id]; if (findPart(c.id, id)) cfg.parts[c.id] = id; else { cfg.parts[c.id] = M.parts[c.id][0].id; if (id) missing.push(id); } });
    M.params.forEach(p => { const x = +(inp.body || {})[p.id]; cfg.body[p.id] = Number.isFinite(x) ? clamp(x, -1, 1) : 0; });
    cfg.bodyType = M.bodyTypes.some(b => b.id === inp.bodyType) ? inp.bodyType : 'custom';
    Object.entries(M.colors).forEach(([k, s]) => cfg.colors[k] = /^#[0-9a-f]{6}$/i.test((inp.colors || {})[k] || '') ? inp.colors[k].toUpperCase() : s.options[0]);
    cfg.style = M.styles.some(s => s.id === inp.style) ? inp.style : M.styles[0].id;
    cfg.name = typeof inp.name === 'string' ? inp.name.slice(0, 30) : ''; cfg.school = typeof inp.school === 'string' ? inp.school.slice(0, 30) : '';
    return { cfg, missing };
  }
  const core = c => JSON.stringify([c.parts, c.body, c.colors, c.style, c.bodyType]);
  function exportConfig() { const c = JSON.parse(JSON.stringify(state)); c.id = 'FTR-' + pad(state.seed) + (edited ? 'e' : ''); c.rig = 'humanoid-v1'; return c; }

  /* ================= UI ================= */
  let tab = 'PARTS';
  function renderTabs() { $('tabs').innerHTML = M.tabs.map(t => `<button role="tab" data-t="${t}" aria-selected="${t === tab}">${t}</button>`).join(''); }
  $('tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; tab = b.dataset.t; renderTabs(); renderPanel(); $('panel').scrollTop = 0; });
  const styleName = () => { const s = M.styles.find(x => x.id === state.style); return state.style === 'original' && state.school ? state.school : s ? s.name : ''; };
  function renderHead() {
    $('fid').innerHTML = `<b>FTR-${pad(state.seed)}</b>${edited ? ' 編集中' : ''}`;
    $('tagStyle').textContent = styleName();
    const bt = M.bodyTypes.find(b => b.id === state.bodyType);
    $('tagName').textContent = [state.name, bt ? bt.name : 'カスタム体格'].filter(Boolean).join(' ・ ');
  }
  function renderPanel() {
    let h = '';
    if (tab === 'PARTS') {
      M.categories.forEach(c => {
        h += `<div class="sec"><h2>${esc(c.label)}<span class="n">${M.parts[c.id].length}種</span></h2><div class="opts">` +
          M.parts[c.id].map(p => `<button class="chip" data-cat="${c.id}" data-id="${esc(p.id)}" aria-pressed="${state.parts[c.id] === p.id}">${esc(p.name)}</button>`).join('') + '</div></div>';
      });
    } else if (tab === 'BODY') {
      h += `<div class="sec"><h2>体格タイプ</h2><div class="opts">` + M.bodyTypes.map(b => `<button class="chip" data-type="${b.id}" aria-pressed="${state.bodyType === b.id}">${esc(b.name)}</button>`).join('') + '</div></div><div class="sec"><h2>体格調整</h2>';
      M.params.forEach(p => { const v = state.body[p.id]; h += `<div class="sl"><label for="b_${p.id}">${esc(p.label)}</label><input type="range" id="b_${p.id}" data-param="${p.id}" min="-1" max="1" step="0.05" value="${v}"><output id="o_${p.id}">${fmt(v)}</output></div>`; });
      h += `<p class="note">体格を変えると関節の位置も一緒に動くので、構えなどの共通モーションはどの体格にもそのまま使えます。</p></div>`;
    } else if (tab === 'COLOR') {
      for (const [k, s] of Object.entries(M.colors)) {
        const custom = !s.options.map(x => x.toUpperCase()).includes(state.colors[k]);
        h += `<div class="sec"><h2>${esc(s.label)}</h2><div class="opts">` + s.options.map(c => `<button class="sw" data-color="${k}" data-v="${c}" style="background:${c}" aria-label="${c}" aria-pressed="${state.colors[k] === c.toUpperCase()}"></button>`).join('') +
          `<label class="pick${custom ? ' on' : ''}" title="自由に選ぶ"><input type="color" data-color="${k}" value="${state.colors[k]}"></label><span class="hex">${state.colors[k]}</span></div></div>`;
      }
    } else {
      h += `<div class="sec"><h2>格闘スタイル</h2><div class="opts">` + M.styles.map(s => `<button class="chip" data-style="${s.id}" aria-pressed="${state.style === s.id}">${esc(s.name)}</button>`).join('') + '</div></div>' +
        `<div class="field"><label for="f_name">ファイター名</label><input id="f_name" data-field="name" maxlength="30" placeholder="未設定" value="${esc(state.name)}"></div>` +
        `<div class="field"><label for="f_school">流派名(独自流派のとき表示)</label><input id="f_school" data-field="school" maxlength="30" placeholder="未設定" value="${esc(state.school)}"></div>` +
        `<p class="note">v0.1ではスタイルの登録と表示のみです。技や戦闘の設定は今後のバージョンで追加できるよう、データに保存しています。</p>`;
    }
    $('panel').innerHTML = h;
  }
  const fmt = v => (v > 0 ? '+' : '') + (+v).toFixed(2);
  $('panel').addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.cat) { if (state.parts[t.dataset.cat] === t.dataset.id) return; state = Object.assign({}, state, { parts: Object.assign({}, state.parts, { [t.dataset.cat]: t.dataset.id }) }); touch(); renderPanel(); apply(); }
    else if (t.dataset.type) { const bt = M.bodyTypes.find(b => b.id === t.dataset.type), body = P0(); Object.assign(body, bt.values); state = Object.assign({}, state, { body, bodyType: bt.id }); touch(); renderPanel(); applyBody(); setView(0); }
    else if (t.dataset.color) setColor(t.dataset.color, t.dataset.v);
    else if (t.dataset.style) { state = Object.assign({}, state, { style: t.dataset.style }); touch(); renderPanel(); }
  });
  $('panel').addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.param) { state.body = Object.assign({}, state.body, { [t.dataset.param]: +t.value }); state.bodyType = 'custom'; $('o_' + t.dataset.param).textContent = fmt(+t.value); touch(); applyBody(); document.querySelectorAll('[data-type]').forEach(b => b.setAttribute('aria-pressed', 'false')); }
    else if (t.type === 'color') setColor(t.dataset.color, t.value, true);
    else if (t.dataset.field) { state[t.dataset.field] = t.value; touch(); }
  });
  $('panel').addEventListener('change', e => { if (e.target.type === 'color') renderPanel(); });
  function setColor(k, v, liveInput) {
    state = Object.assign({}, state, { colors: Object.assign({}, state.colors, { [k]: v.toUpperCase() }) }); touch(); recolor();
    if (liveInput) { const h = $('panel').querySelector(`input[data-color="${k}"]`); if (h) h.closest('.opts').querySelector('.hex').textContent = state.colors[k]; } else renderPanel();
  }
  function touch() { edited = core(state) !== core(generate(state.seed)); renderHead(); }
  let toastT = 0;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2800); }
  function randomize() { state = generate(1 + Math.floor(Math.random() * 99999)); edited = false; renderHead(); renderPanel(); apply().then(() => setView(0)); }
  function loadConfig(obj, quiet) {
    const { cfg, missing } = normalize(obj || {}); state = cfg; edited = core(cfg) !== core(generate(cfg.seed));
    renderHead(); renderPanel(); apply().then(() => setView(0));
    if (!quiet) toast(missing.length ? `見つからないパーツ(${missing.join(', ')})は初期パーツに置き換えました` : 'ファイターを再現しました');
  }
  $('btnRandom').onclick = randomize;

  /* ================= Save / load ================= */
  const readRoster = () => { try { return JSON.parse(localStorage.getItem(STORE) || '[]'); } catch (e) { return []; } };
  const writeRoster = l => { try { localStorage.setItem(STORE, JSON.stringify(l)); return true; } catch (e) { return false; } };
  function thumb() {
    try {
      renderer.render(scene, camera);
      const c = document.createElement('canvas'); c.width = c.height = 112; const g = c.getContext('2d'), s = renderer.domElement, m = Math.min(s.width, s.height);
      g.fillStyle = '#1c1d23'; g.fillRect(0, 0, 112, 112); g.drawImage(s, (s.width - m) / 2, (s.height - m) / 2, m, m, 0, 0, 112, 112); return c.toDataURL('image/jpeg', 0.8);
    } catch (e) { return ''; }
  }
  $('btnSave').onclick = () => {
    const cfg = exportConfig(), l = readRoster().filter(x => x.config.id !== cfg.id);
    l.unshift({ config: cfg, at: Date.now(), thumb: thumb() }); const ok = writeRoster(l.slice(0, 40));
    $('saveNote').textContent = ok ? 'この端末のブラウザに保存しました。ヘッダーの「読込」からいつでも再現できます。下のJSONを控えておけば、別の端末でも同じファイターを作れます。'
      : 'ブラウザへの保存ができない環境です。下のJSONを控えておけば「読込」から同じファイターを再現できます。';
    $('jsonOut').value = JSON.stringify(cfg, null, 2); $('dlgSave').showModal();
  };
  $('btnCloseSave').onclick = () => $('dlgSave').close();
  $('btnCopyJson').onclick = async () => { try { await navigator.clipboard.writeText($('jsonOut').value); toast('コピーしました'); } catch (e) { $('jsonOut').select(); toast('選択しました。長押しでコピーしてください'); } };
  $('btnDlJson').onclick = () => { const c = exportConfig(); saveFile(c.id + '.json', JSON.stringify(c, null, 2), 'application/json'); };
  function renderRoster() {
    const l = readRoster();
    $('roster').innerHTML = l.length ? l.map((x, i) => {
      const c = x.config, st = (M.styles.find(s => s.id === c.style) || {}).name || '', bt = (M.bodyTypes.find(b => b.id === c.bodyType) || {}).name || 'カスタム体格';
      return `<div class="card"><img alt="" src="${esc(x.thumb || '')}"><button class="t" data-i="${i}"><b>${esc(c.name || c.id)}</b><small>${esc(c.id)}</small><small>${esc([c.style === 'original' && c.school ? c.school : st, bt].join(' ・ '))}</small></button><button class="del" data-del="${i}">削除</button></div>`;
    }).join('') : '<p class="empty">保存したファイターはまだいません。</p>';
  }
  $('btnLoad').onclick = () => { renderRoster(); $('jsonIn').value = ''; $('dlgLoad').showModal(); };
  $('btnCloseLoad').onclick = () => $('dlgLoad').close();
  $('roster').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const l = readRoster();
    if (b.dataset.del != null) { l.splice(+b.dataset.del, 1); writeRoster(l); return renderRoster(); }
    const it = l[+b.dataset.i]; if (it) { $('dlgLoad').close(); loadConfig(it.config); }
  });
  function parseAndLoad(text) { let o; try { o = JSON.parse(text); } catch (e) { return toast('JSONの形式が正しくありません'); } if (!o || typeof o !== 'object') return toast('JSONの形式が正しくありません'); $('dlgLoad').close(); loadConfig(o); }
  $('btnApplyJson').onclick = () => parseAndLoad($('jsonIn').value);
  $('fileIn').onchange = async e => { const f = e.target.files[0]; if (f) parseAndLoad(await f.text()); e.target.value = ''; };

  /* ================= File output (plain download, or the artifact downloads capability) ================= */
  let dl = null;
  if (window.claude && typeof window.claude.use === 'function') window.claude.use('downloads').then(x => dl = x).catch(() => {});
  async function saveFile(name, data, mime) {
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

  /* ================= GLB export: rig at rest (A-pose) with this body, morph weights, Stance + TPose clips ================= */
  function exportGLB() {
    return queue.then(() => new Promise((resolve, reject) => {
      const keep = RIG.bones.map(b => [bones[b.name].quaternion.clone(), bones[b.name].position.clone()]);
      RIG.bones.forEach(b => { bones[b.name].quaternion.identity(); bones[b.name].position.copy(restWorld[b.name]).sub(b.parent ? restWorld[b.parent] : new THREE.Vector3()); });
      const xr = skelOn; if (xr) { skelOn = false; applyXray(); }
      const helperVis = skelHelper && skelHelper.visible; if (skelHelper) skelHelper.visible = false;
      root.userData.fighterConfig = exportConfig();
      const restore = () => { RIG.bones.forEach((b, i) => { bones[b.name].quaternion.copy(keep[i][0]); bones[b.name].position.copy(keep[i][1]); }); if (xr) { skelOn = true; applyXray(); } if (skelHelper) skelHelper.visible = helperVis; };
      try { new THREE.GLTFExporter().parse(root, r => { restore(); resolve(r); }, { binary: true, animations: clips() }); } catch (e) { restore(); reject(e); }
    }));
  }
  $('btnGlb').onclick = async () => { try { const buf = await exportGLB(); saveFile(exportConfig().id + '.glb', buf, 'model/gltf-binary'); } catch (e) { console.error(e); toast('GLBの出力に失敗しました'); } };

  /* ================= Boot ================= */
  let last = performance.now();
  function loop(now) {
    const dt = clamp((now - last) / 1000, 0, 0.05); last = now;
    if (state && restWorld.Hips) updatePose(dt);
    controls.update(); renderer.render(scene, camera); requestAnimationFrame(loop);
  }
  (async function boot() {
    try { M = await (await fetch(ASSET + 'manifest.json')).json(); RIG = await (await fetch(ASSET + M.rig)).json(); buildRig(); }
    catch (e) { $('loading').textContent = '素材リストを読み込めませんでした'; console.error(e); return; }
    resize(); renderTabs(); requestAnimationFrame(loop);
    let start = null; try { const h = decodeURIComponent(location.hash.slice(1)); if (h.startsWith('{')) start = JSON.parse(h); } catch (e) {}
    if (start) loadConfig(start, true); else randomize();
    setTimeout(() => M.categories.forEach(c => M.parts[c.id].forEach(p => loadPart(p).catch(() => {}))), 700);
    window.FighterGen = { get state() { return state; }, exportConfig, exportGLB, loadConfig, generate, ready: () => queue, setPose: m => { pose.mode = m; }, bones, root: () => root, setView };
  })();
})();
