// 物理の検証:  node games/karate-sandbag-3d/verify.mjs
// 重さ・大きさの両端で、つなぎ目がずれないこと・床に付かないこと・跳ね上がりすぎないこと・やがて止まることを確かめる
import RAPIER from '../hanging-sandbag-3d/vendor/rapier3d-compat.es.js';
import { bagConfig, createSim } from './physics.js';
await RAPIER.init();
let ok = true; const swing = {};
for (const mass of [10, 30, 100]) for (const [length, diameter] of [[0.6, 0.24], [1, 0.36], [1.8, 0.5]]) {
  const s = createSim(RAPIER, bagConfig({ mass, length, diameter })), c = s.cfg, steps = (t, f) => { for (let i = 0; i < t / c.dt; i++) { s.step(); f?.(); } };
  let err = 0, top = 0, low = 9, first = 0;
  const watch = () => { err = Math.max(err, ...s.jointErrors()); const p = s.localToWorld(s.bag, { x: 0, y: -length / 2, z: 0 }); low = Math.min(low, p.y - c.bagRadius); const a = Math.atan2(Math.hypot(p.x, p.z), c.ceilingY - p.y) * 180 / Math.PI; top = Math.max(top, a); };
  const punch = (j) => { const t = s.bag.translation(); s.hit({ x: t.x, y: 1.35, z: t.z + c.bagRadius }, { x: 0, y: 0, z: -j }); };
  punch(30); steps(1, watch); first = top; steps(4, watch);
  for (let i = 0; i < 20; i++) { punch(i % 2 ? 30 : 22); steps(0.25, watch); }        // 5秒間、息を継がずに打ち続ける
  const e0 = s.energy(); steps(60); const e1 = s.energy();
  const good = err < 0.003 && low > 0 && top < 89 && Number.isFinite(e1) && e1 < Math.max(0.6, e0 * 0.05);
  ok &&= good; swing[mass] = (swing[mass] || 0) + first;
  console.log(`${good ? 'PASS' : 'FAIL'}  ${mass}kg 長さ${length * 100}cm 直径${diameter * 100}cm  ストレート1発の振れ ${first.toFixed(1)}° / 連打の最大 ${top.toFixed(0)}° / つなぎ目のずれ ${(err * 1000).toFixed(2)}mm / 床まで ${(low * 100).toFixed(0)}cm / 60秒後 ${e1.toFixed(2)}J`);
}
const order = swing[10] > swing[30] && swing[30] > swing[100]; ok &&= order;
console.log(`${order ? 'PASS' : 'FAIL'}  軽いほど大きく揺れる`);
process.exit(ok ? 0 : 1);
