// 空手道場(見た目だけ)。板張りの床・漆喰の壁・障子・神棚・掛け軸・名札掛け・太鼓。バッグは中央の太い梁から吊る
import * as THREE from 'three';

export const ROOM = { half: 5.4, height: 3.5 }; // 部屋の広さの半分・天井の高さ [m]
const MINCHO = '"Hiragino Mincho ProN","Yu Mincho","Noto Serif CJK JP","Noto Serif JP",serif';
const rand = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

function tex(w, h, draw, repeat, color = true) {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
/** 木目(縦方向に流れる) */
function grain(g, x, y, w, h, base, r, n = 26) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = base; g.fillRect(x, y, w, h);
  for (let i = 0; i < n; i++) {
    g.strokeStyle = `rgba(${r() < 0.65 ? '60,30,10' : '255,225,170'},${0.05 + r() * 0.13})`; g.lineWidth = 0.6 + r() * 2.2;
    const x0 = x + r() * w, a = (r() - 0.5) * w * 0.2; g.beginPath(); g.moveTo(x0, y);
    for (let k = 1; k <= 8; k++) g.lineTo(x0 + Math.sin(k * 0.9 + i) * a * 0.5, y + h * k / 8); g.stroke();
  }
  g.restore();
}

export function buildDojo(scene, beamY) {
  const { half, height } = ROOM, r = rand(20240), root = new THREE.Group(); scene.add(root);
  const mat = (o) => new THREE.MeshStandardMaterial({ roughness: 0.8, ...o });
  // ---- 床: 長い板。磨かれて少し光る ----
  const planks = (g, w, h, tone) => { const n = 8, pw = w / n; for (let i = 0; i < n; i++) { const cut = h * (0.2 + r() * 0.6); for (const [y, l] of [[0, cut], [cut, h - cut]]) { tone(g, i * pw, y, pw, l); } } };
  const floorMap = tex(1024, 1024, (g, w, h) => planks(g, w, h, (g, x, y, pw, l) => { const v = r() * 22 - 11; grain(g, x, y, pw, l, `rgb(${178 + v},${122 + v * 0.8},${70 + v * 0.6})`, r); g.fillStyle = 'rgba(40,20,8,0.6)'; g.fillRect(x, y, 1.6, l); g.fillRect(x, y, pw, 1.6); }), [5, 5]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2), mat({ map: floorMap, roughness: 0.42 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; root.add(floor);

  // ---- 共通の材料 ----
  const woodMap = tex(256, 1024, (g, w, h) => grain(g, 0, 0, w, h, '#5b3a22', r, 60));
  const dark = mat({ map: woodMap, roughness: 0.6 }), pale = mat({ color: 0xc99a63, roughness: 0.65 }), black = mat({ color: 0x18140f, roughness: 0.45 }), gold = mat({ color: 0xc89a3c, metalness: 0.7, roughness: 0.35 });
  const box = (parent, m, sx, sy, sz, x, y, z, shadow = false) => { const o = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = true; parent.add(o); return o; };
  const plaster = mat({ map: tex(512, 512, (g, w, h) => { g.fillStyle = '#e9e0cd'; g.fillRect(0, 0, w, h); for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '120,100,70' : '255,255,250'},${r() * 0.06})`; g.fillRect(r() * w, r() * h, 1 + r() * 5, 1 + r() * 5); } }, [3, 1]), roughness: 0.95 });
  const wainscot = mat({ map: tex(1024, 256, (g, w, h) => { for (let i = 0; i < 12; i++) { grain(g, i * w / 12, 0, w / 12, h, `rgb(${112 + r() * 14},${72 + r() * 10},42)`, r, 14); g.fillStyle = 'rgba(20,10,4,0.7)'; g.fillRect(i * w / 12, 0, 2, h); } }, [3, 1]), roughness: 0.62 });
  const shoji = new THREE.MeshBasicMaterial({ map: tex(512, 512, (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#fff6df'); q.addColorStop(1, '#f1deb8'); g.fillStyle = q; g.fillRect(0, 0, w, h); g.fillStyle = '#6a4527'; for (let i = 0; i <= 4; i++) g.fillRect(Math.min(w - 8, i * w / 4 - (i ? 4 : 0)), 0, 8, h); for (let i = 0; i <= 6; i++) g.fillRect(0, Math.min(h - 8, i * h / 6 - (i ? 4 : 0)), w, 8); }) });

  // ---- 四方の壁(内側だけ描く)。壁の外から見るときは、その壁ごと隠す ----
  const walls = [];
  const wall = (yaw) => {
    const g = new THREE.Group(); g.rotation.y = yaw; g.position.set(-Math.sin(yaw) * half, 0, -Math.cos(yaw) * half); root.add(g);
    walls.push({ g, n: new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)) });
    const plane = (m, w, h, x, y, z = 0) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); o.receiveShadow = !m.isMeshBasicMaterial; g.add(o); return o; };
    plane(plaster, half * 2, height, 0, height / 2);
    plane(wainscot, half * 2, 1.0, 0, 0.5, 0.02);
    box(g, dark, half * 2, 0.09, 0.07, 0, 1.03, 0.035); box(g, dark, half * 2, 0.14, 0.05, 0, 0.07, 0.03); box(g, dark, half * 2, 0.16, 0.12, 0, height - 0.45, 0.06);
    for (const x of [-half + 0.09, -half / 2, 0, half / 2, half - 0.09]) box(g, dark, 0.18, height, 0.16, x, height / 2, 0.06);
    return { g, plane };
  };
  const front = wall(0), back = wall(Math.PI), left = wall(Math.PI / 2), right = wall(-Math.PI / 2);
  // 障子(左右の壁)
  for (const w of [left, right]) for (const x of [-half * 0.75, -half * 0.25, half * 0.25, half * 0.75]) {
    w.plane(shoji, half / 2 - 0.3, 1.62, x, 1.94, 0.03); box(w.g, dark, half / 2 - 0.16, 0.07, 0.06, x, 2.78, 0.05);
  }
  // 正面: 掛け軸・神棚・扁額
  const ink = (text, w, h, size, vertical, paper = '#f6efdd', color = '#17130f') => tex(w, h, (g) => {
    g.fillStyle = paper; g.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(130,100,50,${r() * 0.06})`; g.fillRect(r() * w, r() * h, 6 * r(), 2); }
    g.fillStyle = color; g.font = `900 ${size}px ${MINCHO}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    [...text].forEach((c, i, a) => vertical ? g.fillText(c, w / 2, h * (i + 0.5) / a.length * 0.9 + h * 0.05) : g.fillText(c, w * (i + 0.5) / a.length, h * 0.52));
  });
  const scroll = (w, text, x) => { w.plane(mat({ color: 0x5d6b4a, roughness: 0.9 }), 0.62, 1.75, x, 2.02, 0.05); w.plane(mat({ map: ink(text, 256, 768, 190, true), roughness: 0.95 }), 0.48, 1.42, x, 2.02, 0.06); for (const y of [2.9, 1.14]) { const o = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.74, 10), black); o.rotation.z = Math.PI / 2; o.position.set(x, y, 0.07); w.g.add(o); } };
  scroll(front, '心技体', -half * 0.25); scroll(front, '不動心', half * 0.75);
  box(front.g, pale, 1.5, 0.05, 0.42, half * 0.25, 2.28, 0.24, true); // 神棚
  box(front.g, pale, 0.62, 0.34, 0.24, half * 0.25, 2.47, 0.2); { const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.001, 0.46, 0.2, 4, 1), dark); roof.rotation.y = Math.PI / 4; roof.scale.set(1.15, 1, 0.55); roof.position.set(half * 0.25, 2.73, 0.2); front.g.add(roof); }
  box(front.g, dark, 0.2, 0.24, 0.02, half * 0.25, 2.45, 0.33);
  for (const s of [-1, 1]) { box(front.g, mat({ color: 0xf4f1e8 }), 0.05, 0.12, 0.05, half * 0.25 + s * 0.5, 2.365, 0.3); const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), mat({ color: 0x2f5a30, roughness: 0.7 })); leaf.scale.set(0.8, 1.4, 0.8); leaf.position.set(half * 0.25 + s * 0.5, 2.51, 0.3); front.g.add(leaf); }
  front.plane(mat({ map: ink('鍛錬', 512, 200, 150, false, '#2b1c10', '#e2bd6b'), roughness: 0.6 }), 1.15, 0.45, -half * 0.75, 2.35, 0.09); box(front.g, black, 1.27, 0.57, 0.04, -half * 0.75, 2.35, 0.05);
  // 後ろ: 名札掛け・太鼓・掛け軸
  scroll(back, '押忍', half * 0.75);
  back.plane(mat({ map: tex(1024, 512, (g, w, h) => { grain(g, 0, 0, w, h, '#7a5230', r, 60); const rows = ['五段', '四段', '参段', '弐段', '初段', '一級', '二級', '三級']; for (let j = 0; j < 2; j++) for (let i = 0; i < 16; i++) { const x = 24 + i * 62, y = 34 + j * 236; g.fillStyle = 'rgba(20,10,0,0.45)'; g.fillRect(x + 4, y + 5, 46, 200); g.fillStyle = i % 4 === 0 ? '#8d2a1c' : '#ecd9ae'; g.fillRect(x, y, 46, 200); if (i % 4 === 0) { g.fillStyle = '#fff3da'; g.font = `800 34px ${MINCHO}`; g.textAlign = 'center'; [...rows[j * 4 + i / 4]].forEach((c, k) => g.fillText(c, x + 23, y + 80 + k * 54)); } else { g.fillStyle = 'rgba(30,20,10,0.85)'; g.font = `700 32px ${MINCHO}`; g.textAlign = 'center'; const words = '勇気忍耐礼節努力誠実不屈克己精進質実剛健'; for (let k = 0; k < 2; k++) { const at = Math.floor(r() * 10) * 2; g.fillText(words[at], x + 23, y + 54 + k * 88); g.fillText(words[at + 1], x + 23, y + 90 + k * 88); } } } }), roughness: 0.7 }), 2.3, 1.15, -half * 0.25, 1.95, 0.05);
  { const drum = new THREE.Group(); const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.75, 32), mat({ color: 0x7a2718, roughness: 0.4 })), skin = mat({ color: 0xe8d6b0, roughness: 0.7 }); body.castShadow = true; drum.add(body);
    for (const s of [-1, 1]) { const o = new THREE.Mesh(new THREE.CylinderGeometry(0.405, 0.405, 0.02, 32), skin); o.position.y = s * 0.38; drum.add(o); const e = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.018, 8, 40), black); e.rotation.x = Math.PI / 2; e.position.y = s * 0.36; drum.add(e); }
    drum.rotation.x = Math.PI / 2; drum.position.set(-half * 0.76, 1.02, 0.75); back.g.add(drum); for (const x of [-0.34, 0.34]) box(back.g, dark, 0.08, 0.95, 0.6, -half * 0.76 + x, 0.475, 0.75, true); box(back.g, dark, 0.7, 0.08, 0.1, -half * 0.76, 0.2, 0.75); }
  // 巻藁(左右の壁ぎわ)と、積んだミット
  for (const x of [-1.6, 1.6]) { box(left.g, pale, 0.12, 1.35, 0.05, x, 0.675, 0.75, true); const pad = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.3, 0.07), mat({ color: 0xc7a765, roughness: 1 })); pad.position.set(x, 1.2, 0.8); pad.castShadow = true; left.g.add(pad); }
  box(right.g, pale, 1.9, 0.06, 0.45, 0, 0.45, 0.45, true); for (const x of [-0.8, 0.8]) box(right.g, dark, 0.08, 0.42, 0.4, x, 0.21, 0.45, true);
  for (let i = 0; i < 4; i++) box(right.g, mat({ color: [0x22262e, 0x8f2320, 0x22262e, 0x24406e][i], roughness: 0.55 }), 0.4, 0.13, 0.32, -0.6 + (i % 2) * 0.5, 0.55 + Math.floor(i / 2) * 0.135, 0.45, true);

  // ---- 天井と梁 ----
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2), mat({ map: tex(512, 512, (g, w, h) => { for (let i = 0; i < 6; i++) { grain(g, i * w / 6, 0, w / 6, h, '#8a6239', r, 20); g.fillStyle = 'rgba(25,12,4,0.7)'; g.fillRect(i * w / 6, 0, 3, h); } }, [4, 4]), roughness: 0.85 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = height; root.add(ceil);
  for (const z of [-3.6, -1.8, 1.8, 3.6]) box(root, dark, half * 2, 0.2, 0.16, 0, height - 0.1, z);
  const beam = box(root, dark, half * 2, 0.26, 0.24, 0, beamY + 0.19, 0, true);
  for (const x of [-half + 0.15, half - 0.15]) box(root, dark, 0.24, height, 0.26, x, height / 2, 0);
  for (const x of [-2.6, 2.6]) box(root, dark, 0.14, height - beamY - 0.3, 0.14, x, (height + beamY + 0.3) / 2, 0);
  const iron = mat({ color: 0x34373b, metalness: 0.8, roughness: 0.4 });
  box(root, iron, 0.16, 0.3, 0.27, 0, beamY + 0.19, 0); box(root, iron, 0.1, 0.02, 0.1, 0, beamY + 0.045, 0);
  { const eye = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.007, 8, 20), iron); eye.position.y = beamY + 0.012; root.add(eye); }

  // ---- 明かり: 障子からのやわらかい光と、天井の照明 ----
  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x6b4a2c, 1.25));
  const key = new THREE.DirectionalLight(0xffedcf, 1.9); key.position.set(-3.2, 6, 3.4); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 14 }); scene.add(key);
  ceil.castShadow = false; beam.castShadow = true;
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.45); fill.position.set(4, 2.5, -2); scene.add(fill);

  return {
    /** カメラより手前(部屋の外側)になった壁を隠す */
    update(camera) { for (const w of walls) w.g.visible = w.n.dot(camera.position) > -half + 0.25; ceil.visible = camera.position.y < height - 0.05; },
  };
}
