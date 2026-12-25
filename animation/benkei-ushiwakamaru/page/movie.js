// 動き入りの人物と、毎フレームのカメラ
export async function loadMovie({ THREE, GLTFLoader, stage, base = './', onProgress = () => {} }) {
  let done = 0; const get = async f => { const r = await fetch(base + f); if (!r.ok) throw Error(f + ' ' + r.status); const rd = r.body.getReader(), parts = []; for (;;) { const { done: d, value } = await rd.read(); if (d) break; parts.push(value); onProgress(done += value.length); } return new GLTFLoader().parseAsync(await new Blob(parts).arrayBuffer(), ''); };
  const cam = await (await fetch(base + 'camera.json')).json(), G = await Promise.all(['ushi_anim.glb', 'benkei_anim.glb', 'flute_anim.glb'].map(get)), group = new THREE.Group(); group.name = 'Actors';
  const A = G.map(g => { const o = g.scene; stage.toon(o, true, false); o.traverse(m => { if (m.isMesh) { m.frustumCulled = false; if (/Face/.test(m.name)) m.castShadow = false; } }); group.add(o); const mx = new THREE.AnimationMixer(o), acts = {}; for (const c of g.animations) acts[c.name.slice(3)] = mx.clipAction(c); return { o, mx, acts, on: null }; });
  let cur = null;
  return { group, cam, actors: A,
    // カット id の t 秒目の姿勢にする
    pose(id, t) { const T = cam.cuts[id]?.T ?? 0; t = Math.min(Math.max(0, t), T); if (cur !== id) { cur = id; for (const a of A) { a.on?.stop(); a.on = a.acts[id] || null; a.o.visible = !!a.on; if (a.on) { a.on.reset().play(); a.on.setLoop(THREE.LoopOnce); a.on.clampWhenFinished = true; } } } for (const a of A) if (a.on) { a.on.paused = false; a.on.enabled = true; a.mx.setTime(Math.min(t, T - 1e-4)); } },
    camera(id, t, camera, aspect169 = true) { const c = cam.cuts[id]; if (!c) return null; const x = Math.min(Math.max(0, t * cam.fps), c.f.length - 1), i = Math.floor(x), a = c.f[i], b = c.f[Math.min(i + 1, c.f.length - 1)].map((q, k, B) => Math.hypot(B[0] - a[0], B[1] - a[1], B[2] - a[2]) > .7 ? a[k] : q), v = a.map((q, k) => q + (b[k] - q) * (x - i)); camera.position.set(v[0], v[1], v[2]); const h = Math.tan(v[6] * Math.PI / 360); camera.fov = 360 / Math.PI * Math.atan(Math.max(h, h * 16 / 9 / camera.aspect)); camera.updateProjectionMatrix(); camera.lookAt(v[3], v[4], v[5]); return v; } };
}
