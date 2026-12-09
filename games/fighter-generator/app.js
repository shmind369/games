/* FIGHTER GENERATOR - Prototype v0.1
 * Built on the NPC GENERATOR assembly engine: every part (GLB) is a SkinnedMesh on the common rig.
 * Adds fighting styles: a part may list "styles" it belongs to, and random generation first picks a style
 * (karate / boxing / kung fu) and then only parts and colour palettes that fit it. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const ASSET_BASE = 'assets/';
  const STORE_KEY = 'fightergen.saved.v1';

  /* ================= Viewer ================= */
  const view = $('view');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  view.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 50);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa88a, 0.62));
  const key = new THREE.DirectionalLight(0xfff4e6, 0.62); key.position.set(1.2, 2.4, 2.0); scene.add(key);
  const rim = new THREE.DirectionalLight(0xdcecff, 0.3); rim.position.set(-1.5, 1.6, -2.0); scene.add(rim);

  // grassy disc + soft contact shadow
  (function ground() {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.9, 64), new THREE.MeshLambertMaterial({ color: 0xc9a777 }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = -0.004; scene.add(disc);
    const edge = new THREE.Mesh(new THREE.RingGeometry(0.9, 0.96, 64), new THREE.MeshLambertMaterial({ color: 0x8a2f24 }));
    edge.rotation.x = -Math.PI / 2; edge.position.y = -0.005; scene.add(edge);
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    gr.addColorStop(0, 'rgba(50,30,15,0.45)'); gr.addColorStop(1, 'rgba(50,30,15,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.55), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.001; scene.add(sh);
  })();

  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enablePan = false; controls.enableDamping = true; controls.dampingFactor = 0.12;
  controls.minPolarAngle = 0.35; controls.maxPolarAngle = 1.75;
  const TARGET = new THREE.Vector3(0, 0.76, 0);
  function fitDistance() {
    // keep the whole 1.55 m figure in frame whatever the aspect ratio
    const h = 1.75, vf = camera.fov * Math.PI / 180;
    const byH = (h / 2) / Math.tan(vf / 2);
    const hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
    const byW = (0.9 / 2) / Math.tan(hf / 2);
    return Math.max(byH, byW) + 0.12;
  }
  function resetView() {
    const d = fitDistance();
    controls.target.copy(TARGET);
    camera.position.set(d * 0.28, TARGET.y + 0.12, d * 0.96);
    controls.minDistance = 0.55; controls.maxDistance = d * 1.8;
    controls.update();
  }
  function resize() {
    const w = view.clientWidth, h = view.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    controls.maxDistance = fitDistance() * 1.8;
  }
  new ResizeObserver(resize).observe(view);
  $('resetView').onclick = resetView;

  /* toon gradient for the soft, painted look */
  const gradientMap = (function () {
    const d = new Uint8Array([150, 200, 240, 255]);
    const t = new THREE.DataTexture(d, 4, 1, THREE.LuminanceFormat);
    t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
    return t;
  })();

  /* ================= Rig ================= */
  let M = null;                      // manifest
  let skeleton = null, npcRoot = null;
  function buildRig(rig) {
    npcRoot = new THREE.Group(); npcRoot.name = 'NPC_Root';
    const map = {}, bones = [];
    for (const b of rig.bones) {
      const bone = new THREE.Bone(); bone.name = b.name;
      const p = new THREE.Vector3().fromArray(b.position);
      if (b.parent) { const pp = rig.bones.find(x => x.name === b.parent).position; bone.position.copy(p.sub(new THREE.Vector3().fromArray(pp))); map[b.parent].add(bone); }
      else { bone.position.copy(p); npcRoot.add(bone); }
      map[b.name] = bone; bones.push(bone);
    }
    npcRoot.updateMatrixWorld(true);
    skeleton = new THREE.Skeleton(bones);
    scene.add(npcRoot);
  }
  const boneIndex = name => skeleton.bones.findIndex(b => b.name === name);

  /* ================= Asset library (cached, never mutated) ================= */
  const loader = new THREE.GLTFLoader();
  const cache = new Map();
  function loadPart(part) {
    if (!part.file) return Promise.resolve({ pieces: [] });
    if (cache.has(part.file)) return cache.get(part.file);
    const pr = loader.loadAsync(ASSET_BASE + part.file).then(gltf => {
      const pieces = [];
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse(o => {
        if (!o.isMesh) return;
        const geo = o.geometry.clone();
        const n = geo.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
        if (o.isSkinnedMesh) {
          // remap skin indices from the file's bone order to the master rig by bone name
          const remap = o.skeleton.bones.map(b => { const i = boneIndex(b.name); if (i < 0) console.warn('unknown bone', b.name); return Math.max(0, i); });
          const a = geo.attributes.skinIndex, w = geo.attributes.skinWeight;
          const G = ['getX', 'getY', 'getZ', 'getW'], wScale = w.normalized ? 1 / (w.array instanceof Uint8Array ? 255 : 65535) : 1;
          for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { si[i * 4 + k] = remap[a[G[k]](i)]; sw[i * 4 + k] = w[G[k]](i) * wScale; }
        } else {
          // static mesh: bake its placement and follow one bone (manifest "bone", default Head)
          geo.applyMatrix4(o.matrixWorld);
          const bi = Math.max(0, boneIndex(part.bone || 'Head'));
          for (let i = 0; i < n; i++) { si[i * 4] = bi; sw[i * 4] = 1; }
        }
        geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
        geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
        geo.computeBoundingSphere();
        const names = o.morphTargetDictionary ? Object.keys(o.morphTargetDictionary).sort((x, y) => o.morphTargetDictionary[x] - o.morphTargetDictionary[y]) : [];
        const morphs = (geo.morphAttributes.position || []).map((_, i) => names[i] || (part.morphs && part.morphs[i]) || ('morph' + i));
        pieces.push({ geo, materials: Array.isArray(o.material) ? o.material : [o.material], morphs, name: o.name });
      });
      return { pieces };
    });
    cache.set(part.file, pr);
    pr.catch(() => cache.delete(part.file));
    return pr;
  }

  /* ================= NPC assembly ================= */
  const live = {};   // category -> {id, group}
  function displayMaterial(src, morph) {
    const m = new THREE.MeshToonMaterial({ color: src.color.clone(), gradientMap, skinning: true, morphTargets: morph,
      transparent: src.transparent, opacity: src.opacity, side: src.side, depthWrite: !src.transparent });
    if (src.emissive) m.emissive.copy(src.emissive);
    if (src.map) { // 絵の目(テクスチャ付き): 色変換なしで表示し、陰影で暗くならないよう少し自己発光させる
      src.map.encoding = THREE.LinearEncoding; src.map.needsUpdate = true;
      m.map = src.map; m.emissive.set(0x707070); m.emissiveMap = src.map; m.alphaTest = 0.02;
    }
    m.name = src.name; m.userData.src = src;
    return m;
  }
  function disposeGroup(g) {
    g.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose()); });
    g.parent && g.parent.remove(g);
  }
  async function setPart(cat, part) {
    const cur = live[cat.id];
    if (cur && cur.id === part.id) return;
    const data = await loadPart(part);
    const group = new THREE.Group(); group.name = cat.mesh;
    data.pieces.forEach((pc, i) => {
      const morph = pc.morphs.length > 0;
      const mats = pc.materials.map(m => displayMaterial(m, morph));
      const mesh = new THREE.SkinnedMesh(pc.geo, mats.length === 1 ? mats[0] : mats);
      mesh.name = data.pieces.length > 1 ? cat.mesh + '_' + (i + 1) : cat.mesh;
      mesh.frustumCulled = false;
      if (morph) { mesh.morphTargetDictionary = {}; pc.morphs.forEach((n, k) => mesh.morphTargetDictionary[n] = k); mesh.morphTargetInfluences = pc.morphs.map(() => 0); }
      group.add(mesh);
      mesh.bind(skeleton, new THREE.Matrix4());
    });
    if (cur) disposeGroup(cur.group);      // discard the replaced meshes
    npcRoot.add(group);
    live[cat.id] = { id: part.id, group };
  }
  function applyFitAndColors(cfg) {
    const fit = {};
    M.categories.forEach(c => { const p = findPart(c.id, cfg[c.id]); if (p && p.fit) Object.assign(fit, p.fit); });
    const slotsByMat = {};
    Object.entries(M.colors).forEach(([k, s]) => s.materials.forEach(mn => slotsByMat[mn] = k));
    npcRoot.traverse(o => {
      if (!o.isMesh) return;
      if (o.morphTargetDictionary) for (const n in o.morphTargetDictionary) o.morphTargetInfluences[o.morphTargetDictionary[n]] = fit[n] || 0;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
        const slot = slotsByMat[m.name];
        if (slot && cfg[slot]) m.color.set(cfg[slot]); else m.color.copy(m.userData.src.color);
      });
    });
  }
  let queue = Promise.resolve(), pending = 0;
  function applyConfig(cfg) {
    pending++; $('loading').hidden = false;
    queue = queue.then(async () => {
      for (const c of M.categories) await setPart(c, findPart(c.id, cfg[c.id]) || M.parts[c.id][0]);
      applyFitAndColors(cfg);
    }).catch(e => { console.error(e); toast('パーツの読み込みに失敗しました'); })
      .finally(() => { if (--pending === 0) $('loading').hidden = true; });
    return queue;
  }

  /* ================= Config, rules, random ================= */
  let state = null;              // current NPC config
  let npcNo = 0, edited = false;
  const findPart = (cat, id) => (M.parts[cat] || []).find(p => p.id === id);
  const styleOk = (part, cfg) => !part.styles || !cfg.style || part.styles.includes(cfg.style);
  const styleLabel = id => (M.styles.find(s => s.id === id) || {}).label || '';
  function conflicts(cat, part, cfg) {
    // returns the list of categories that clash with choosing `part` for `cat` ("style" when the part belongs to another style)
    const out = [];
    if (!styleOk(part, cfg)) out.push('style');
    for (const c of M.categories) {
      if (c.id === cat) continue;
      const other = findPart(c.id, cfg[c.id]); if (!other) continue;
      const a = part.excludes && part.excludes[c.id], b = other.excludes && other.excludes[cat];
      if ((a && a.includes(other.id)) || (b && b.includes(part.id))) out.push(c.id);
    }
    return out;
  }
  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function pickWeighted(list, rnd) {
    const total = list.reduce((s, p) => s + (p.weight == null ? 1 : p.weight), 0);
    let r = rnd() * total;
    for (const p of list) { r -= (p.weight == null ? 1 : p.weight); if (r <= 0) return p; }
    return list[0];
  }
  const palette = (s, style) => (s.styleOptions && s.styleOptions[style]) || s.options;
  // seed -> fighter. The style comes from the seed unless `style` is given (then the seed still decides everything else)
  function generate(seed, style) {
    const rnd = mulberry32(seed), cfg = {};
    const st = M.styles[Math.floor(rnd() * M.styles.length)].id;
    cfg.style = style || st;
    for (const c of M.categories) {
      const ok = M.parts[c.id].filter(p => conflicts(c.id, p, cfg).length === 0);
      const total = ok.reduce((s, p) => s + (p.weight == null ? 1 : p.weight), 0);
      let r = rnd() * total, pick = ok[0];
      for (const p of ok) { r -= (p.weight == null ? 1 : p.weight); if (r <= 0) { pick = p; break; } }
      cfg[c.id] = pick.id;
    }
    for (const [k, s] of Object.entries(M.colors)) { const o = palette(s, cfg.style); cfg[k] = o[Math.floor(rnd() * o.length)]; }
    return cfg;
  }
  function normalize(input) {
    // accept a saved config; fall back per field when an id is unknown
    const cfg = {}, missing = [];
    cfg.style = M.styles.some(s => s.id === input.style) ? input.style : M.styles[0].id;
    for (const c of M.categories) {
      const p = findPart(c.id, input[c.id]);
      if (p && styleOk(p, cfg)) cfg[c.id] = input[c.id];
      else { cfg[c.id] = M.parts[c.id].find(q => styleOk(q, cfg)).id; if (input[c.id] != null) missing.push(input[c.id]); }
    }
    for (const [k, s] of Object.entries(M.colors)) cfg[k] = /^#[0-9a-f]{6}$/i.test(input[k] || '') ? input[k].toUpperCase() : s.options[0];
    return { cfg, missing };
  }
  function exportConfig() {
    const out = { id: 'FTR-' + pad(npcNo) + (edited ? 'e' : ''), seed: npcNo, style: state.style };
    M.categories.forEach(c => out[c.id] = state[c.id]);
    Object.keys(M.colors).forEach(k => out[k] = state[k]);
    return out;
  }
  const pad = n => String(n).padStart(5, '0');

  /* ================= UI ================= */
  let tab = 'STYLE';
  let styleLock = null;          // random generation: null = any style
  function renderTabs() {
    $('tabs').innerHTML = M.tabs.map(t => `<button role="tab" data-t="${t}" aria-selected="${t === tab}">${t}</button>`).join('');
  }
  $('tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; tab = b.dataset.t; renderTabs(); renderPanel(); $('panel').scrollTop = 0; });
  // colour slots only for materials the current fighter actually wears (no glove colour on a karateka)
  function usedMaterials() {
    const set = new Set();
    npcRoot.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => set.add(m.name)); });
    return set;
  }
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  function renderPanel() {
    let html = '';
    if (tab === 'STYLE') {
      html += `<div class="sec"><h2>流派</h2><div class="opts">` + M.styles.map(s =>
        `<button class="chip big" data-style="${s.id}" aria-pressed="${state.style === s.id}">${esc(s.label)}</button>`).join('') + '</div></div>';
      html += `<div class="sec"><h2>ランダム生成で出す流派</h2><div class="opts">` +
        [{ id: '', label: 'すべて' }].concat(M.styles).map(s => `<button class="chip" data-lock="${s.id}" aria-pressed="${(styleLock || '') === s.id}">${esc(s.id ? s.label + 'だけ' : 'すべての流派')}</button>`).join('') + '</div></div>';
    }
    M.categories.filter(c => c.tab === tab).forEach(c => {
      html += `<div class="sec"><h2>${esc(c.label)}<span class="n"> ${M.parts[c.id].filter(p => styleOk(p, state)).length}種</span></h2><div class="opts">` +
        M.parts[c.id].map((p, i) => {
          if (!styleOk(p, state)) return '';      // other styles' gear is hidden, not just dimmed
          const ng = conflicts(c.id, p, state).length > 0;
          return `<button class="chip${ng ? ' ng' : ''}" data-cat="${c.id}" data-id="${esc(p.id)}" aria-pressed="${state[c.id] === p.id}">` +
            `${esc(p.name)}<span class="n">${p.file ? pad(i + (c.optional ? 0 : 1)).slice(-2) : ''}</span></button>`;
        }).join('') + '</div></div>';
    });
    if (tab === 'COLOR') {
      const used = usedMaterials();
      for (const [k, s0] of Object.entries(M.colors)) {
        if (!s0.materials.some(m => used.has(m))) continue;
        const s = { label: s0.label, options: palette(s0, state.style) };
        const custom = !s.options.map(x => x.toUpperCase()).includes(state[k]);
        html += `<div class="sec"><h2>${esc(s.label)}</h2><div class="opts">` +
          s.options.map(col => `<button class="sw" data-color="${k}" data-v="${col}" style="background:${col}" aria-label="${col}" aria-pressed="${state[k] === col.toUpperCase()}"></button>`).join('') +
          `<label class="pick${custom ? ' on' : ''}" title="自由に選ぶ"><input type="color" data-color="${k}" value="${state[k]}"></label>` +
          `<span class="hex">${state[k]}</span></div></div>`;
      }
    }
    $('panel').innerHTML = html;
  }
  $('panel').addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (chip && chip.dataset.style) return chooseStyle(chip.dataset.style);
    if (chip && chip.dataset.lock != null) { styleLock = chip.dataset.lock || null; renderPanel(); return; }
    if (chip) return choosePart(chip.dataset.cat, chip.dataset.id);
    const sw = e.target.closest('.sw');
    if (sw) setColor(sw.dataset.color, sw.dataset.v);
  });
  $('panel').addEventListener('input', e => { if (e.target.type === 'color') setColor(e.target.dataset.color, e.target.value, true); });
  $('panel').addEventListener('change', e => { if (e.target.type === 'color') renderPanel(); });

  function markEdited() { edited = true; renderNo(); }
  function renderNo() { $('npcNo').innerHTML = `${esc(styleLabel(state.style))} <b>#${pad(npcNo)}</b>${edited ? ' 編集中' : ''}`; }
  // switching style keeps face and body; gear (and anything else that belongs to another style) is re-rolled to fit
  function chooseStyle(st) {
    if (state.style === st) return;
    const rnd = mulberry32(npcNo * 7 + st.length), next = Object.assign({}, state, { style: st });
    for (const c of M.categories) {
      const cur = findPart(c.id, next[c.id]);
      if (c.id === 'clothes' || !cur || conflicts(c.id, cur, next).length) {
        const ok = M.parts[c.id].filter(p => conflicts(c.id, p, next).length === 0);
        if (ok.length) next[c.id] = pickWeighted(ok, rnd).id;
      }
    }
    for (const [k, s] of Object.entries(M.colors)) if (s.styleOptions && s.styleOptions[st]) { const o = s.styleOptions[st]; next[k] = o[Math.floor(rnd() * o.length)]; }
    state = next; markEdited(); renderPanel(); applyConfig(state).then(() => { if (tab === 'COLOR') renderPanel(); });
  }
  function choosePart(cat, id) {
    const part = findPart(cat, id); if (!part || state[cat] === id) return;
    const next = Object.assign({}, state, { [cat]: id });
    // a part from another style switches the style first
    if (!styleOk(part, next)) next.style = part.styles[0];
    // combination rules: replace any clashing part with the first compatible one
    const fixed = [];
    for (const c of M.categories) if (c.id !== cat) { const p = findPart(c.id, next[c.id]); if (p && !styleOk(p, next)) { const alt = M.parts[c.id].find(q => conflicts(c.id, q, next).length === 0); if (alt) next[c.id] = alt.id; } }
    for (const other of conflicts(cat, part, next).filter(x => x !== 'style')) {
      const alt = M.parts[other].find(p => conflicts(other, p, next).length === 0);
      if (alt) { fixed.push(`${labelOf(other)}を「${alt.name}」に変更`); next[other] = alt.id; }
    }
    if (fixed.length) toast(`「${part.name}」と合わない組み合わせのため、${fixed.join('、')}しました`);
    state = next; markEdited(); renderPanel(); applyConfig(state);
  }
  const labelOf = cat => M.categories.find(c => c.id === cat).label;
  function setColor(k, val, live) {
    state = Object.assign({}, state, { [k]: val.toUpperCase() });
    markEdited();
    applyFitAndColors(state);
    if (!live) renderPanel(); else { const h = $('panel').querySelector(`input[data-color="${k}"]`); if (h) h.closest('.opts').querySelector('.hex').textContent = state[k]; }
  }
  let toastT = 0;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2800); }

  function randomize() {
    npcNo = 1 + Math.floor(Math.random() * 99999);
    state = generate(npcNo, styleLock); edited = false;
    renderNo(); renderPanel(); applyConfig(state).then(() => { if (tab === 'COLOR') renderPanel(); });
  }
  function loadConfig(obj, quiet) {
    const { cfg, missing } = normalize(obj || {});
    state = cfg;
    npcNo = Number.isFinite(+obj.seed) && +obj.seed > 0 ? +obj.seed : npcNo;
    edited = JSON.stringify(generate(npcNo)) !== JSON.stringify(cfg) && JSON.stringify(generate(npcNo, cfg.style)) !== JSON.stringify(cfg);
    renderNo(); renderPanel(); applyConfig(state);
    if (!quiet) toast(missing.length ? `見つからないパーツ(${missing.join(', ')})は初期パーツに置き換えました` : '格闘家を再現しました');
  }

  /* ================= Save / load ================= */
  const readSaved = () => { try { return JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); } catch (e) { return []; } };
  const writeSaved = list => { try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); return true; } catch (e) { return false; } };
  $('btnSave').onclick = () => {
    const cfg = exportConfig();
    const list = readSaved().filter(x => x.config.id !== cfg.id || JSON.stringify(x.config) !== JSON.stringify(cfg));
    list.unshift({ config: cfg, at: Date.now() });
    const ok = writeSaved(list.slice(0, 50));
    $('dlgSave').querySelector('p').textContent = ok
      ? 'この端末のブラウザに保存しました。「読込」からいつでも再現できます。下のJSONやURLを控えておけば別の端末でも同じ格闘家を作れます。'
      : 'ブラウザへの保存ができない環境です。下のJSONやURLを控えておけば同じ格闘家を再現できます。';
    $('jsonOut').value = JSON.stringify(cfg, null, 2);
    $('urlOut').value = shareUrl(cfg);
    $('dlgSave').showModal();
  };
  $('btnCloseSave').onclick = () => $('dlgSave').close();
  $('btnCopyJson').onclick = async () => {
    try { await navigator.clipboard.writeText($('jsonOut').value); toast('コピーしました'); }
    catch (e) { $('jsonOut').select(); toast('選択しました。長押しでコピーしてください'); }
  };
  // URL: ?style=boxing (random boxer), ?seed=123 (that fighter), #{...json} (exact fighter incl. edits)
  function shareUrl(cfg) {
    const base = location.href.split('#')[0].split('?')[0];
    return base + '#' + encodeURIComponent(JSON.stringify(cfg));
  }
  $('btnCopyUrl').onclick = async () => {
    try { await navigator.clipboard.writeText($('urlOut').value); toast('URLをコピーしました'); }
    catch (e) { $('urlOut').select(); toast('選択しました。長押しでコピーしてください'); }
  };
  $('btnDlJson').onclick = () => { const c = exportConfig(); saveFile(c.id + '.json', JSON.stringify(c, null, 2), 'application/json'); };

  function renderSaved() {
    const list = readSaved();
    $('savedList').innerHTML = list.length ? list.map((x, i) => {
      const c = x.config, d = new Date(x.at);
      const desc = [styleLabel(c.style)].concat(M.categories.filter(k => ['body', 'clothes'].includes(k.id)).map(k => (findPart(k.id, c[k.id]) || {}).name)).filter(Boolean).join(' / ');
      return `<div class="row"><button data-i="${i}">${esc(c.id)}<small>${esc(desc)} ・ ${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}</small></button>` +
        `<button data-del="${i}" aria-label="削除">削除</button></div>`;
    }).join('') : '<p class="empty">保存した格闘家はまだありません。</p>';
  }
  $('btnLoad').onclick = () => { renderSaved(); $('jsonIn').value = ''; $('dlgLoad').showModal(); };
  $('btnCloseLoad').onclick = () => $('dlgLoad').close();
  $('savedList').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const list = readSaved();
    if (b.dataset.del != null) { list.splice(+b.dataset.del, 1); writeSaved(list); renderSaved(); return; }
    const item = list[+b.dataset.i]; if (!item) return;
    $('dlgLoad').close(); loadConfig(item.config);
  });
  function parseAndLoad(text) {
    let obj; try { obj = JSON.parse(text); } catch (e) { toast('JSONの形式が正しくありません'); return false; }
    if (!obj || typeof obj !== 'object') { toast('JSONの形式が正しくありません'); return false; }
    $('dlgLoad').close(); loadConfig(obj); return true;
  }
  $('btnApplyJson').onclick = () => parseAndLoad($('jsonIn').value);
  $('fileIn').onchange = async e => { const f = e.target.files[0]; if (f) parseAndLoad(await f.text()); e.target.value = ''; };

  /* ================= File output (plain download, or the artifact downloads capability) ================= */
  let dl = null;
  if (window.claude && typeof window.claude.use === 'function') window.claude.use('downloads').then(x => dl = x).catch(() => {});
  async function saveFile(name, data, mime) {
    if (dl) {
      let fname = name, payload = data;
      if (/\.glb$/i.test(name)) { fname = name.replace(/\.glb$/i, '.zip'); payload = zipStore(name, new Uint8Array(data)); }
      try { await dl.save({ filename: fname, data: payload instanceof Uint8Array ? payload : (typeof payload === 'string' ? payload : new Uint8Array(payload)) }); toast(fname !== name ? `${fname} を保存しました(中に${name})` : `${fname} を保存しました`); }
      catch (e) { toast(e && e.code === 'declined' ? '保存をキャンセルしました' : '保存できませんでした'); }
      return;
    }
    const blob = new Blob([data], { type: mime });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast(name + ' を出力しました');
  }
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function zipStore(name, bytes) {
    let crc = 0xFFFFFFFF; for (let i = 0; i < bytes.length; i++) crc = CRC[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8); crc = (crc ^ 0xFFFFFFFF) >>> 0;
    const nm = new TextEncoder().encode(name), out = new Uint8Array(30 + nm.length + bytes.length + 46 + nm.length + 22), dv = new DataView(out.buffer);
    let o = 0;
    const hdr = (sig, central) => {
      dv.setUint32(o, sig, true); o += 4;
      if (central) { dv.setUint16(o, 20, true); o += 2; }
      dv.setUint16(o, 20, true); dv.setUint16(o + 2, 0x0800, true); dv.setUint16(o + 4, 0, true); dv.setUint32(o + 6, 0x00210000, true);
      dv.setUint32(o + 10, crc, true); dv.setUint32(o + 14, bytes.length, true); dv.setUint32(o + 18, bytes.length, true);
      dv.setUint16(o + 22, nm.length, true); dv.setUint16(o + 24, 0, true); o += 26;
    };
    hdr(0x04034b50, false); out.set(nm, o); o += nm.length; out.set(bytes, o); o += bytes.length;
    const cdStart = o;
    hdr(0x02014b50, true); dv.setUint16(o, 0, true); dv.setUint16(o + 2, 0, true); dv.setUint16(o + 4, 0, true); dv.setUint32(o + 6, 0, true); dv.setUint32(o + 10, 0, true); o += 14;
    out.set(nm, o); o += nm.length;
    const cdSize = o - cdStart;
    dv.setUint32(o, 0x06054b50, true); dv.setUint16(o + 8, 1, true); dv.setUint16(o + 10, 1, true); dv.setUint32(o + 12, cdSize, true); dv.setUint32(o + 16, cdStart, true);
    return out;
  }

  /* ================= GLB export ================= */
  function toStandard(m) {
    const s = m.userData.src;
    const out = new THREE.MeshStandardMaterial({ name: m.name, color: m.color.clone(), roughness: 0.85, metalness: 0,
      transparent: m.transparent, opacity: m.opacity, side: m.side, skinning: true, morphTargets: m.morphTargets });
    if (s && s.emissive) out.emissive.copy(s.emissive);
    if (s && s.map) out.map = s.map;
    return out;
  }
  function exportGLB() {
    return queue.then(() => new Promise((resolve, reject) => {
      const swapped = [];
      npcRoot.traverse(o => { if (o.isMesh) { swapped.push([o, o.material]); o.material = Array.isArray(o.material) ? o.material.map(toStandard) : toStandard(o.material); } });
      npcRoot.userData.npcConfig = exportConfig();
      const restore = () => swapped.forEach(([o, m]) => { (Array.isArray(o.material) ? o.material : [o.material]).forEach(x => x.dispose()); o.material = m; });
      try {
        new THREE.GLTFExporter().parse(npcRoot, res => { restore(); resolve(res); }, { binary: true });
      } catch (e) { restore(); reject(e); }
    }));
  }
  $('btnGlb').onclick = async () => {
    try { const buf = await exportGLB(); const c = exportConfig(); saveFile(c.id + '.glb', buf, 'model/gltf-binary'); }
    catch (e) { console.error(e); toast('GLBの出力に失敗しました'); }
  };
  $('btnRandom').onclick = randomize;

  /* ================= Boot ================= */
  function loop() {
    // zooming in drifts the focus up to the face so close-ups stay framed
    const dist = camera.position.distanceTo(controls.target), far = fitDistance();
    const t = Math.min(1, Math.max(0, (dist - controls.minDistance) / (far - controls.minDistance)));
    const ty = 1.3 + (TARGET.y - 1.3) * t, dy = ty - controls.target.y;
    controls.target.y += dy; camera.position.y += dy;
    controls.update(); renderer.render(scene, camera); requestAnimationFrame(loop);
  }
  (async function boot() {
    try {
      M = await (await fetch(ASSET_BASE + 'manifest.json')).json();
      const rig = await (await fetch(ASSET_BASE + M.rig)).json();
      buildRig(rig);
    } catch (e) { $('loading').textContent = '素材リストを読み込めませんでした'; console.error(e); return; }
    resize(); resetView(); renderTabs(); loop();
    let start = null;
    try { const h = decodeURIComponent(location.hash.slice(1)); if (h.startsWith('{')) start = JSON.parse(h); } catch (e) {}
    const q = new URLSearchParams(location.search), qs = q.get('style'), qseed = +q.get('seed');
    if (qs && M.styles.some(s => s.id === qs)) styleLock = qs;
    if (start) loadConfig(start, true);
    else if (qseed > 0) { npcNo = Math.floor(qseed); state = generate(npcNo, styleLock); edited = false; renderNo(); renderPanel(); applyConfig(state); }
    else randomize();
    // warm the cache so swaps are instant
    setTimeout(() => M.categories.forEach(c => M.parts[c.id].forEach(p => loadPart(p).catch(() => {}))), 600);
    window.FighterGen = { chooseStyle, get styleLock() { return styleLock; }, get state() { return state; }, exportConfig, exportGLB, loadConfig, choosePart, randomize, generate, applyConfig: () => queue, npcRoot: () => npcRoot };
  })();
})();
