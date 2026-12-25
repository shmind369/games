// 五条大橋の舞台セット(three.js r160)。月・雲・水面・照明・霧・カメラを別々に動かせる。
//   const stage = await createStage({ THREE, GLTFLoader, Reflector, base: './' });
//   scene.add(stage.group);            // 橋、空、月、雲、水面、照明がすべて入っている
//   stage.set({ moon: { el: 20 } });   // 変えたい項目だけ渡す
//   stage.cut('09', camera, 0);        // 絵コンテのカット。第3引数 0〜1 でカメラの動きの途中
//   stage.update(秒);                  // 毎フレーム(雲の流れと水面)
const RAD = Math.PI / 180;
export const deckY = z => -2.6 * Math.max(0, (Math.abs(z) - 8) / 40) ** 1.3; // 橋の床の高さ。中央16mは水平で 0

export async function createStage({ THREE, GLTFLoader, Reflector, base = './', glb = 'GojoBridge_Set.glb', reflectSize = 1024, onProgress }) {
  const conf = await (await fetch(base + 'stage.json')).json();
  const res = await fetch(base + glb); if (!res.ok) throw Error(glb + ' ' + res.status);
  let buf; if (onProgress && res.body) { const rd = res.body.getReader(), parts = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onProgress(n); } buf = await new Blob(parts).arrayBuffer(); } else buf = await res.arrayBuffer();
  const group = (await new GLTFLoader().parseAsync(buf, '')).scene, N = {}; group.traverse(o => N[o.name] = o);
  const base_ = structuredClone(conf.defaults), P = structuredClone(base_), col = c => new THREE.Color(c);
  const sph = (az, el, r) => new THREE.Vector3(Math.cos(el * RAD) * Math.cos(az * RAD), Math.sin(el * RAD), Math.cos(el * RAD) * Math.sin(az * RAD)).multiplyScalar(r);

  // ---- 塗り: 3段の陰影。人物にも toon() を使うと同じ照明でそろう
  const grad = new THREE.DataTexture(new Uint8Array([118, 190, 255].flatMap(v => [v, v, v, 255])), 3, 1); grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
  const toon = (root, shadow = true, receive = true) => root.traverse(o => {
    if (!o.isMesh || o.userData.toon) return; o.userData.toon = true; const m = o.material, vc = !!o.geometry.attributes.color;
    if (/Outline/.test(m.name)) { o.material = new THREE.MeshBasicMaterial({ name: m.name, color: m.color, vertexColors: vc }); return; }
    o.material = new THREE.MeshToonMaterial({ name: m.name, map: m.map, color: m.color, vertexColors: vc, gradientMap: grad, alphaTest: m.alphaTest, transparent: m.transparent, depthWrite: !m.transparent, side: m.side, shadowSide: THREE.FrontSide });
    if (m.map) m.map.anisotropy = 16; o.castShadow = shadow && !m.transparent; o.receiveShadow = receive;
  });
  toon(N.Bridge); N.Bridge_Nails.castShadow = N.Bridge_Under.castShadow = N.Bridge_Floor.castShadow = false;

  // ---- 空・遠景・雲・月(光の影響を受けない絵)
  const sky = [], uTown = { value: 1 };
  for (const n of ['Sky', 'Backdrop', 'Moon', 'Clouds', 'Mist']) N[n].traverse(o => { if (!o.isMesh) return; const m = o.material = o.material.clone(); m.fog = false; m.depthWrite = false; m.toneMapped = false; o.frustumCulled = false; sky.push(o); });
  N.Sky.renderOrder = -20; N.Moon_Halo.renderOrder = -18; N.Moon_Disc.renderOrder = -17; N.Backdrop_Hills.renderOrder = -14; N.Backdrop_Town.renderOrder = -13;
  for (const o of [N.Moon_Halo]) o.material.blending = THREE.AdditiveBlending;
  for (const n of ['Backdrop_Town', 'Backdrop_Hills']) N[n].material.onBeforeCompile = s => { s.uniforms.uTown = uTown; s.fragmentShader = 'uniform float uTown;\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n float warm=smoothstep(.02,.16,diffuseColor.r-diffuseColor.b); diffuseColor.rgb*=mix(1.,uTown,warm);'); };
  const clouds = N.Clouds.children.map((o, i) => { const [, az, el, w, fx] = conf.clouds[i]; o.renderOrder = -16; return { o, az, el, w, fx, v: .10 + .05 * ((i * 7) % 5) }; });
  const mist = N.Mist.children; mist.forEach(o => { o.renderOrder = 5; o.userData.a = [.45, .80, 1][+o.name.slice(-1)]; });

  // ---- 照明
  const key = new THREE.DirectionalLight(), rim = new THREE.DirectionalLight(), warm = new THREE.DirectionalLight(0xffb060), fill = new THREE.HemisphereLight();
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 70 }); key.shadow.bias = -.0006; key.shadow.normalBias = .02; key.shadow.radius = 2;
  const lights = new THREE.Group(); lights.name = 'Stage_Lights'; lights.add(key, key.target, rim, rim.target, warm, warm.target, fill); group.add(lights); if (N.Lights) N.Lights.visible = false; N.Lights.traverse(o => { if (o.isLight) o.intensity = 0; });
  const fog = new THREE.Fog(0x4d6ba8, 16, 62);

  // ---- 水面: 鏡像をさざ波でゆがめ、段のある塗りにする
  N.Water.visible = false;
  const water = new Reflector(new THREE.PlaneGeometry(620, 620), { textureWidth: reflectSize, textureHeight: reflectSize, clipBias: .003, multisample: 0, shader: {
    name: 'GojoWater', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uT: { value: 0 }, uWave: { value: 1 }, uRef: { value: .8 }, uBri: { value: 1 }, uCol: { value: col('#1d3364') }, uMoon: { value: new THREE.Vector3(1, .3, 0) }, uGl: { value: 1 } },
    vertexShader: 'uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW; void main(){ vUv=textureMatrix*vec4(position,1.); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uT,uWave,uRef,uBri,uGl; uniform vec3 uCol,uMoon; varying vec4 vUv; varying vec3 vW;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      float w(vec2 p,float t){ return n(p*vec2(.42,.17)+vec2(t*.22,t*.05))*.5+n(p*vec2(1.25,.48)+vec2(t*.40,-t*.09))*.32+n(p*vec2(3.3,1.2)+vec2(t*.7,t*.2))*.18; }
      void main(){ vec3 V=vW-cameraPosition; float d=length(V); vec2 p=vW.xz; float a=w(p,uT)-.5,b=w(p.yx*vec2(.8,1.3)+31.,uT*.8)-.5,k=uWave*clamp(14./d,.12,1.);
        vec2 uv=vUv.xy/vUv.w; vec3 c=vec3(0.); for(int i=0;i<5;i++){ float s=float(i)-2.; c+=texture2D(tDiffuse,clamp(uv+vec2(b*.05,a*.30+s*.012*(.4+abs(a)*3.))*k,.001,.999)).rgb; } c/=5.;
        float fr=.45+.55*pow(1.-clamp(-V.y/d,0.,1.),2.);
        vec3 o=mix(uCol,c*vec3(.86,.94,1.05),clamp(uRef*fr,0.,1.));
        // 波頭の線と、月の道のきらめき
        float ln=smoothstep(.055,.03,abs(a-.05))*smoothstep(.45,.62,n(p*vec2(.30,.13)+7.)); o+=vec3(.10,.16,.30)*ln*clamp(26./d,.0,1.)*.55;
        vec2 m=normalize(uMoon.xz),q=normalize(V.xz); float off=dot(q,vec2(-m.y,m.x)),fw=step(0.,dot(m,q)); float path=fw*exp(-pow(off/(.030+.5/d),2.)); float sp=smoothstep(.10,.16,a*1.15+path*.16-.03);
        o=mix(o,vec3(.60,.72,.94),path*sp*uGl*.85); o+=vec3(.10,.15,.26)*path*uGl*.45;
        gl_FragColor=vec4(o*uBri,1.);
        #include <colorspace_fragment>
      }` } });
  water.rotation.x = -Math.PI / 2; water.name = 'Water_Surface'; water.renderOrder = -10; group.add(water);
  // 水面の鏡像には、釘や人物など小さなものを描かない(軽くするため)。noReflect に足せる
  const noReflect = [N.Bridge_Nails, N.Mist], mirror = water.onBeforeRender; water.onBeforeRender = (...a) => { const v = noReflect.map(o => o.visible); noReflect.forEach(o => o.visible = false); mirror.apply(water, a); noReflect.forEach((o, i) => o.visible = v[i]); };
  const W = water.material.uniforms;

  let time = 0, over = {}, moonDir = new THREE.Vector3();
  const layClouds = () => { for (const c of clouds) { const az = ((c.az + time * c.v * P.clouds.speed + 540) % 360) - 180, p = sph(az, c.el + P.clouds.height, 320); c.o.position.copy(p); c.o.lookAt(0, 0, 0); c.o.scale.set(c.w * c.fx, c.w, 1); } };
  const apply = () => {
    const { moon, light, mist: ms, water: wt, clouds: cl } = P, p = sph(moon.az, moon.el, 360), s = 720 * Math.tan(moon.size / 2 * RAD);
    N.Moon.position.copy(p); N.Moon.lookAt(0, 0, 0); moonDir.copy(p).normalize(); N.Moon_Disc.scale.set(s, s, 1); N.Moon_Halo.scale.set(s * 4, s * 4, 1); N.Moon_Halo.position.z = -1; N.Moon_Disc.material.color.setScalar(moon.bright); N.Moon_Halo.material.opacity = moon.halo * .62;
    clouds.forEach(c => { c.o.material.opacity = Math.min(1, cl.amount); c.o.visible = cl.amount > .001; c.o.material.color.setScalar(cl.bright); }); layClouds();
    key.color.set(light.keyColor); key.intensity = light.key; key.position.copy(sph(light.az, light.el, 34)); rim.color.set(light.rimColor); rim.intensity = light.rim; rim.position.copy(sph(light.az + light.rimAz, 24, 30)); warm.intensity = light.warm; warm.position.copy(sph(200, 30, 30)); fill.color.set(light.fillColor); fill.groundColor.set(light.fillColor).multiplyScalar(.55); fill.intensity = light.fill; uTown.value = light.town;
    fog.color.set(ms.color); fog.near = 16 / Math.max(.05, ms.amount); fog.far = 62 / Math.max(.05, ms.amount); mist.forEach(o => { o.material.opacity = Math.min(1, o.userData.a * ms.amount); });
    water.position.y = wt.level; W.uWave.value = wt.wave; W.uRef.value = wt.reflect; W.uBri.value = wt.bright; W.uCol.value.set(wt.color); W.uMoon.value.copy(moonDir); W.uGl.value = moon.bright;
  };
  const merge = (a, b) => { for (const k in b) if (b[k] && typeof b[k] === 'object') merge(a[k] ??= {}, b[k]); else a[k] = b[k]; };
  const stage = {
    group, nodes: N, conf, params: P, cuts: conf.cuts, marks: conf.marks, lights: { key, rim, warm, fill }, water, fog, toon, deckY, noReflect,
    // 基本の設定を変える。params は「基本+いまのカットの上書き」
    set(o) { merge(base_, o); merge(P, structuredClone(base_)); merge(P, structuredClone(over)); apply(); }, get base() { return base_; },
    // 影の範囲(18m四方)を見せたい場所へ寄せる
    focus(x, z) { key.target.position.set(x, 0, z); key.position.copy(sph(P.light.az, P.light.el, 34)).add(key.target.position); },
    // カットのカメラを camera に写す。k=0 が始まり、1 が終わり。aspect が16:9より縦長でも左右の画角を保つ
    cut(id, camera, k = 0) { const c = conf.cuts.find(c => c.id === id), A = c.A, B = c.B || A, e = k * k * (3 - 2 * k), L = (a, b) => a.map((v, i) => v + (b[i] - v) * e); camera.position.fromArray(L(A.pos, B.pos)); const v = A.fov + (B.fov - A.fov) * e, w = Math.tan(v / 2 * RAD) * 16 / 9; camera.fov = 2 * Math.atan(Math.max(Math.tan(v / 2 * RAD), w / camera.aspect)) / RAD; camera.updateProjectionMatrix(); camera.lookAt(...L(A.at, B.at)); return c; },
    // カットごとの上書き(照明など)と、手前の欄干を外す指定
    dress(c) { over = c?.set || {}; merge(P, structuredClone(base_)); merge(P, structuredClone(over)); for (const n of ['Railing_Nearside', 'Railing_Moonside', 'Backdrop', 'Moon']) N[n].visible = !c?.hide?.includes(n); apply(); },
    update(t) { time = t; W.uT.value = t * P.water.flow; layClouds(); },
  };
  apply(); return stage;
}
