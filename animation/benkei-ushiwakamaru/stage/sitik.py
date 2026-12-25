import numpy as np,json
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation as R
S=np.array([.250,1.548,-.030]);E=np.array([.550,1.516,-.036]);W=np.array([.772,1.496,-.028]);G=np.array([.871,1.440,-.028])
def fk(q,s):
    m=np.array([s,1,1]);a=R.from_rotvec(q[:3]);b=a*R.from_euler('yx',[q[3],q[4]]);c=b*R.from_rotvec(q[5:8]);e=S*m+a.apply((E-S)*m);w=e+b.apply((W-E)*m);return e,w,w+c.apply((G-W)*m),c.apply([0,0,1.]),(a,R.from_euler('yx',[q[3],q[4]]),R.from_rotvec(q[5:8]))
def ik(s,t,d,el):
    t=np.array(t,float);d=np.array(d,float);d/=np.linalg.norm(d);best=None;rng=np.random.default_rng(1)
    def f(q):
        e,w,g,z,_=fk(q,s);fl=-s*q[3]
        return np.r_[(g-t)*60,(z-d)*6,q[5:8]*.9,np.maximum(np.abs(q[5:8])-.55,0)*8,np.minimum(fl,0)*10,max(fl-2.4,0)*10,max(abs(q[4])-1.3,0)*5,q[4]*.2,q[:3]*.12,(e-np.array(el))*9]
    for k in range(40):
        r=least_squares(f,np.r_[rng.normal(0,1,3),-s*rng.uniform(.2,1.8),rng.normal(0,.5),np.zeros(3)],max_nfev=80)
        if best is None or r.cost<best.cost: best=r
    e,w,g,z,Q=fk(best.x,s);print(s,'err mm',np.linalg.norm(g-t)*1000,'axis',float(z@d),'flex',-s*best.x[3],'twist',best.x[4],'wrist',np.linalg.norm(best.x[5:]),'elbow',e.round(2));n='Left' if s>0 else 'Right'
    return {n+k:q.as_quat().tolist() for k,q in zip(('UpperArm','Forearm','Hand'),Q)}
A=lambda *v:np.array(v,float)
out={}
out={**ik(-1,A(-.03,1.27,.36),(0,1,.1),(-.37,1.25,.20)),**ik(1,A(.03,1.21,.40),(0,1,.1),(.37,1.22,.22))};json.dump(out,open('sit.json','w'))
