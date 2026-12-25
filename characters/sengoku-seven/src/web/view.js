import * as THREE from 'three'; import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const g=await new GLTFLoader().loadAsync('/model.glb'); const root=g.scene; window.g=g;
const R=new THREE.WebGLRenderer({canvas:document.getElementById('c'),antialias:true,preserveDrawingBuffer:true}); R.setClearColor(0xf6f6f6);
const sc=new THREE.Scene(); sc.add(root); sc.add(new THREE.AmbientLight(0xffffff,1.9)); const dl=new THREE.DirectionalLight(0xffffff,1.5); sc.add(dl); sc.add(dl.target);
const gd=new Uint8Array([112,138,164,190,212,230,244,255].flatMap(q=>[q,q,q,255])); const grad=new THREE.DataTexture(gd,8,1); grad.minFilter=grad.magFilter=THREE.LinearFilter; grad.needsUpdate=true;
const plain=location.search.includes('pbr');
window.meshes={}; root.traverse(o=>{ if(o.isMesh){ o.frustumCulled=false; meshes[o.name]=o; if(!plain&&!/Outline/.test(o.name)&&!/Outline/.test(o.material.name)){ const m=o.material; o.material=new THREE.MeshToonMaterial({map:m.map,color:m.color,vertexColors:!!o.geometry.attributes.color,gradientMap:grad,alphaTest:m.alphaTest,transparent:m.transparent,depthWrite:!m.transparent,side:m.side,flatShading:!m.transparent}); if(m.map) m.map.anisotropy=8; } else if(!plain){ o.material=new THREE.MeshBasicMaterial({color:o.material.color,side:THREE.FrontSide,vertexColors:!!o.geometry.attributes.color}); } } });
window.bone=n=>root.getObjectByName(n);
window.expr=e=>{ root.traverse(o=>{ if(o.morphTargetDictionary){ o.morphTargetInfluences.fill(0); if(e&&e in o.morphTargetDictionary) o.morphTargetInfluences[o.morphTargetDictionary[e]]=1; } }); };
window.shot=(w,h,cx,cy,half,az,el=0,persp=0)=>{ R.setSize(w,h); const a=az*Math.PI/180,e=el*Math.PI/180; const dir=new THREE.Vector3(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e));
 const right=new THREE.Vector3(Math.cos(a),0,-Math.sin(a)); const t=right.clone().multiplyScalar(cx); t.y=cy; let cam;
 if(persp){ cam=new THREE.PerspectiveCamera(persp,w/h,.05,50); const d=half/Math.tan(persp*Math.PI/360); cam.position.copy(t).addScaledVector(dir,d);} else { cam=new THREE.OrthographicCamera(-half*w/h,half*w/h,half,-half,.01,20); cam.position.copy(t).addScaledVector(dir,5);} cam.lookAt(t);
 dl.position.copy(t).addScaledVector(dir,3).addScaledVector(right,-1.2).add(new THREE.Vector3(0,2.6,0)); dl.target.position.copy(t); dl.target.updateMatrixWorld(); root.updateMatrixWorld(true);
 R.render(sc,cam); return R.domElement.toDataURL('image/png'); };
window.ready=true;

window.pose=P=>{ const T=window.THREE_||THREE; for(const [n,x,y,z] of P){ const b=root.getObjectByName(n); root.updateMatrixWorld(true); const q=new T.Quaternion().setFromEuler(new T.Euler(x,y,z)); const pw=new T.Quaternion(); b.parent.getWorldQuaternion(pw); const w=new T.Quaternion(); b.getWorldQuaternion(w); b.quaternion.copy(pw.invert().multiply(q).multiply(w)); } root.updateMatrixWorld(true); };
