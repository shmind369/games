// 大きさと構図を確かめるための、止まった人物(舞台セットには含まれない)
import { USHI, BENKEI } from './poses.js';
export async function loadActors({ THREE, GLTFLoader, stage, base = './' }) {
  const get = async f => { const r = await fetch(base + f); if (!r.ok) throw Error(f + ' ' + r.status); return (await new GLTFLoader().parseAsync(await r.arrayBuffer(), '')).scene; };
  const [u, b, n] = await Promise.all(['ushiwakamaru.glb', 'benkei.glb', 'naginata.glb'].map(get)), group = new THREE.Group(); group.name = 'Actors'; group.add(u, b, n);
  for (const o of [u, b, n]) { stage.toon(o, true, false); o.traverse(m => { if (m.isMesh) { m.frustumCulled = false; if (/Face/.test(m.name)) m.castShadow = false; } }); }
  // T字姿勢の右手を原点に持つ薙刀を、欄干に立てかける
  const make = (root, poses) => {
    const bones = {}, rest = {}, rw = {}; root.traverse(o => { if (o.isBone) { bones[o.name] = o; rest[o.name] = [o.quaternion.clone(), o.position.clone()]; } }); root.updateMatrixWorld(true); for (const k in bones) rw[k] = bones[k].getWorldQuaternion(new THREE.Quaternion());
    const v = new THREE.Vector3();
    return (a, floor) => {
      root.visible = !!a; if (!a) return; const p = poses[a.pose]; for (const k in bones) { bones[k].quaternion.copy(rest[k][0]); bones[k].position.copy(rest[k][1]); }
      const loc = p.rel ? p.local || {} : p; for (const k in loc) if (bones[k]) bones[k].quaternion.fromArray(loc[k]); if (loc._weapon) bones.Weapon.position.fromArray(loc._weapon);
      for (const k in p.rel || {}) { const pw = rw[bones[k].parent.name] || new THREE.Quaternion(); bones[k].quaternion.copy(pw.clone().invert().multiply(new THREE.Quaternion(...p.rel[k])).multiply(pw).multiply(rest[k][0])); }
      root.position.set(0, 0, 0); root.rotation.set(0, a.rot * Math.PI / 180, 0); root.updateMatrixWorld(true);
      let y = 9; if (p.drop) y = p.drop; else for (const [k, h] of [['LeftFoot', .1], ['RightFoot', .1], ['LeftToe', .035], ['RightToe', .035]]) y = Math.min(y, bones[k].getWorldPosition(v).y - h);
      root.position.set(a.pos[0], floor(a.pos[2]) - y + (a.pos[1] || 0), a.pos[2]);
      root.traverse(m => { if (m.morphTargetDictionary) for (const k in m.morphTargetDictionary) m.morphTargetInfluences[m.morphTargetDictionary[k]] = k === a.expr ? 1 : 0; if (m.isMesh && /Naginata/.test(m.name)) m.visible = a.pose !== '座り'; });
    };
  };
  const U = make(u, USHI), B = make(b, BENKEI); const butt = new THREE.Vector3(3.02, .03, 2.32), dir = new THREE.Vector3(.90, 1.10, .30).normalize(); n.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir); n.position.copy(butt).addScaledVector(dir, .86);
  const show = c => { U(c?.ushi, stage.deckY); B(c?.ben, stage.deckY); n.visible = c?.ben?.pose === '座り'; }; show(null); return { group, show };
}
