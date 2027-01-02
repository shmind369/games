// 骨を回す・2関節の IK(手足の先を、決めた位置へ届かせる)
import * as THREE from 'three';

const _ik = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), t: new THREE.Vector3(), u: new THREE.Vector3(), v: new THREE.Vector3(), n: new THREE.Vector3(), q: new THREE.Quaternion(), pq: new THREE.Quaternion() };
export function rotateBoneWorld(bone, R) {
  bone.parent.getWorldQuaternion(_ik.pq);
  const pinv = _ik.pq.clone().invert();
  bone.quaternion.premultiply(pinv.multiply(R).multiply(_ik.pq));
  bone.updateMatrixWorld(true);
}
/** 2関節 IK: 太もも(ul)・すね(ll)を回して、足首(ft)を target へ。膝の曲がる面は今の膝の向きを保つ */
export function solveLegIK(ul, ll, ft, target) {
  ul.getWorldPosition(_ik.a); ll.getWorldPosition(_ik.b); ft.getWorldPosition(_ik.c);
  const la = _ik.a.distanceTo(_ik.b), lb = _ik.b.distanceTo(_ik.c);
  const d = Math.max(Math.abs(la - lb) + 1e-3, Math.min(la + lb - 1e-3, _ik.a.distanceTo(target)));
  // 膝の角度を合わせる
  _ik.u.subVectors(_ik.a, _ik.b).normalize(); _ik.v.subVectors(_ik.c, _ik.b).normalize();
  const cur = Math.acos(Math.max(-1, Math.min(1, _ik.u.dot(_ik.v))));
  const want = Math.acos(Math.max(-1, Math.min(1, (la * la + lb * lb - d * d) / (2 * la * lb))));
  _ik.n.crossVectors(_ik.u, _ik.v);
  if (_ik.n.lengthSq() > 1e-10 && Math.abs(want - cur) > 1e-5) {
    _ik.n.normalize();
    rotateBoneWorld(ll, _ik.q.setFromAxisAngle(_ik.n, want - cur));
  }
  // 脚全体を target の方向へ向ける
  ft.getWorldPosition(_ik.c);
  _ik.u.subVectors(_ik.c, _ik.a).normalize(); _ik.v.subVectors(target, _ik.a).normalize();
  rotateBoneWorld(ul, _ik.q.setFromUnitVectors(_ik.u, _ik.v));
}
