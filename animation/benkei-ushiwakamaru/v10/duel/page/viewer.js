import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { createStage } from './stage.js';
import { loadMovie } from './movie.js';
import { createFx } from './fx.js';
import { createProps } from './props.js';
const $ = id => document.getElementById(id), small = matchMedia('(max-width:900px)').matches, msg = t => $('msg').textContent = t, press = (b, v) => b.setAttribute('aria-pressed', v);
const R = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, stencil: true }); R.setPixelRatio(Math.min(devicePixelRatio, small ? 1.75 : 2)); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 16 / 9, .05, 900), orb = new OrbitControls(cam, $('c')); orb.enabled = false; orb.maxDistance = 40;

const G = [
  ['月', 'moon', [['az', '方角', -60, 60, 1], ['el', '高さ', 3, 40, .5], ['size', '大きさ', 1, 12, .1], ['bright', '明るさ', .2, 1.2, .02], ['halo', 'にじみ', 0, 1.6, .02]]],
  ['雲', 'clouds', [['amount', '濃さ', 0, 1, .02], ['speed', '流れる速さ', 0, 12, .1], ['bright', '明るさ', .2, 1.4, .02], ['height', '高さ', -8, 14, .5]]],
  ['水面', 'water', [['level', '水位(m)', -5.8, -2.5, .1], ['wave', '波', 0, 3, .05], ['flow', '流れ', 0, 4, .1], ['reflect', '映り込み', 0, 1.6, .02], ['bright', '明るさ', .2, 1.8, .02], ['color', '水の色']]],
  ['照明', 'light', [['az', '月光の方角', -180, 230, 1], ['el', '月光の高さ', 10, 85, 1], ['key', '月光の強さ', 0, 5, .05], ['fill', '全体の明るさ', 0, 4, .05], ['rim', '輪郭の光', 0, 4, .05], ['warm', '灯りの色', 0, 3, .05], ['town', '町の灯り', 0, 2, .02], ['keyColor', '月光の色'], ['fillColor', '影の色']]],
  ['霧', 'mist', [['amount', '濃さ', 0, 2, .02], ['color', '霧の色']]],
];
try {
  const total = 48.8e6, stage = await createStage({ THREE, GLTFLoader, Reflector, reflectSize: small ? 512 : 1024, onProgress: n => msg(`読み込んでいます ${Math.min(99, Math.round(n / total * 100))}%`) });
  scene.add(stage.group); scene.fog = stage.fog;   const mv = await loadMovie({ THREE, GLTFLoader, stage, onProgress: n => msg(`読み込んでいます ${Math.min(99, Math.round((20.8e6 + n) / total * 100))}%`) }); scene.add(mv.group); stage.noReflect.push(mv.group); const fx = createFx({ THREE, stage, cam: mv.cam, actors: mv.actors }); scene.add(fx.group); const props = createProps({ THREE }); scene.add(props.group); stage.noReflect.push(props.group); msg('');
  const dmg = { u: [], b: [] }; stage.cuts.forEach(c => (mv.cam.cuts[c.id]?.fx?.dmg || []).forEach(([t, w, k]) => dmg[w].push([c.t[0] + t, k]))); const life = (w, T) => Math.max(0, dmg[w].reduce((a, [t, k]) => a - k * Math.min(1, Math.max(0, (T - t) / .12)), 1)); $('hp').onclick = () => { $('hud').hidden = !$('hud').hidden; press($('hp'), !$('hud').hidden); };
  const init = structuredClone(stage.base); let cur = stage.cuts[0], lt = 0, mode = 'still', last = 0, rate = 1, frees = false; const len = c => c.t[1] - c.t[0], hp = new THREE.Vector3(), hips = mv.actors.slice(0, 2).map(a => a.o.getObjectByName('Hips'));
  const focus = () => { let x = 0, z = 0, n = 0; mv.actors.slice(0, 2).forEach((a, i) => { if (a.on) { hips[i].getWorldPosition(hp); x += hp.x; z += hp.z; n++; } }); stage.focus(n ? x / n * .5 : 0, n ? z / n : 0); };
  const caption = () => { $('cap').textContent = `${cur.id} ${cur.name}(${cur.t[0]}〜${cur.t[1]}秒) カメラ: ${cur.move}`; };
  const pick = (c, dress = true) => { cur = c; lt = 0; if (dress) stage.dress(c); mv.pose(c.id, 0); focus(); [...$('cuts').children].forEach((b, i) => press(b, stage.cuts[i] === c)); $('sb').src = `sb${c.id}.jpg`; caption(); };
  const setFree = v => { frees = v; press($('free'), v); orb.enabled = v; $('c').style.touchAction = v ? 'none' : 'auto'; if (v) { const q = mv.cam.cuts[cur.id]?.f[Math.min(Math.floor(lt * mv.cam.fps), mv.cam.cuts[cur.id].f.length - 1)]; if (q) orb.target.set(q[3], q[4], q[5]); else orb.target.set(0, 1.2, 0); orb.update(); } };
  const stop = () => { mode = 'still'; $('play').textContent = 'このカットを再生'; $('all').textContent = '通し再生'; };
  $('cuts').innerHTML = stage.cuts.map(c => `<button aria-label="カット${c.id} ${c.name}">${c.id}</button>`).join('');
  [...$('cuts').children].forEach((b, i) => b.onclick = () => { stop(); setFree(false); pick(stage.cuts[i]); });
  $('play').onclick = () => { const on = mode === 'one'; stop(); if (!on) { if (lt >= len(cur) - .05) lt = 0; mode = 'one'; $('play').textContent = '止める'; } };
  $('all').onclick = () => { const on = mode === 'all'; stop(); if (!on) { setFree(false); if (cur === stage.cuts.at(-1) && lt >= len(cur) - .05) go(stage.cuts[0]); mode = 'all'; $('all').textContent = '止める'; } };
  $('slow').onclick = () => { rate = rate === 1 ? .3 : 1; press($('slow'), rate < 1); };
  const seek = s => { stop(); s = Math.min(stage.cuts.at(-1).t[1] - .01, Math.max(0, s)); const c = stage.cuts.find(c => s < c.t[1]); if (c !== cur) { setFree(false); go(c); } lt = s - c.t[0]; };
  $('bk').onclick = () => seek(cur.t[0] + lt - 1 / 30); $('fw').onclick = () => seek(cur.t[0] + lt + 1 / 30); $('seek').oninput = e => seek(+e.target.value);
  $('free').onclick = () => { stop(); setFree(!frees); };
  $('cmp').onclick = () => { const v = $('sb').hidden = !$('sb').hidden; $('sb').style.display = v ? 'none' : ''; press($('cmp'), !v); };
  // 調整つまみ
  $('ctl').innerHTML = G.map(([n, g, L], i) => `<details ${i < 1 || !small ? 'open' : ''}><summary>${n}</summary>${L.map(([p, l, a, b, s]) => `<label>${l}<input id="${g}-${p}" ${a === undefined ? 'type="color"' : `type="range" min="${a}" max="${b}" step="${s}"`}><output for="${g}-${p}"></output></label>`).join('')}</details>`).join('');
  const sync = () => { for (const [, g, L] of G) for (const [p, , a] of L) { const e = $(`${g}-${p}`), v = stage.params[g][p]; e.value = v; e.nextElementSibling.value = a === undefined ? '' : +(+v).toFixed(2); } };
  for (const [, g, L] of G) for (const [p, , a] of L) $(`${g}-${p}`).oninput = e => {
    const v = a === undefined ? e.target.value : +e.target.value; e.target.nextElementSibling.value = a === undefined ? '' : v;
    if (cur.set?.[g] && p in cur.set[g]) cur.set[g][p] = v; // カット専用の値はそのカットだけを変える
    else stage.set({ [g]: { [p]: v } }); stage.dress(cur); focus();
  };
  const sets = structuredClone(stage.cuts.map(c => c.set ?? null));
  $('reset').onclick = () => { stage.cuts.forEach((c, i) => { if (sets[i]) c.set = structuredClone(sets[i]); }); stage.set(init); stage.dress(cur); focus(); sync(); };
  $('copy').onclick = async () => { const s = JSON.stringify({ defaults: stage.base, cutOverrides: Object.fromEntries(stage.cuts.filter(c => c.set).map(c => [c.id, c.set])) }, null, 1); try { await navigator.clipboard.writeText(s); $('copy').textContent = 'コピーしました'; } catch { $('copy').textContent = 'コピーできません'; } setTimeout(() => $('copy').textContent = '設定をコピー', 1800); };
  const size = () => { const r = $('view').getBoundingClientRect(); R.setSize(r.width, r.height, false); cam.aspect = r.width / r.height; cam.updateProjectionMatrix(); }; new ResizeObserver(size).observe($('view')); size();
  const p0 = pick; const go = (c, d) => { p0(c, d); sync(); }; [...$('cuts').children].forEach((b, i) => b.addEventListener('click', sync)); go(cur);
  const hide = () => document.hidden;
  R.setAnimationLoop(now => {
    if (hide()) return;
    const dt = Math.min(.1, (now - last) / 1000) * rate; last = now; if (mode !== 'still') { lt += dt; if (lt >= len(cur)) { const n = stage.cuts[stage.cuts.indexOf(cur) + 1]; if (mode === 'all' && n) { const o = lt - len(cur); go(n); lt = o; } else { lt = len(cur); stop(); } } }
    const T = cur.t[0] + lt; if (document.activeElement !== $('seek') || mode !== 'still') $('seek').value = T; for (const w of ['u', 'b']) $('h' + w).firstChild.style.width = life(w, T) * 100 + '%';
    mv.pose(cur.id, lt); mv.group.updateMatrixWorld(true); focus(); fx.update(cur.id, lt);
    if (frees) { orb.update(); cam.position.y = Math.max(-4.6, cam.position.y); } else if (!mv.camera(cur.id, lt, cam)) stage.cut(cur.id, cam, lt / len(cur));
    stage.update(T); props.update(cur, T); R.render(scene, cam);
  });
  window.__ready = true;
} catch (e) { console.error(e); msg('読み込めませんでした。ページを開き直してください'); }
