import json,struct,sys,numpy as np
from concurrent.futures import ProcessPoolExecutor
def load(n):
    d=open(n+'_Motion.glb','rb').read();l=struct.unpack('<I',d[12:16])[0];j=json.loads(d[20:20+l]);b=d[28+l:]
    def ac(i):
        a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];t={5126:'f4',5123:'u2',5121:'u1',5125:'u4'}[a['componentType']];k={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']];o=v.get('byteOffset',0)+a.get('byteOffset',0);return np.frombuffer(b,t,a['count']*k,o).reshape(-1,k)
    return j,ac
def M(q,t):
    x,y,z,w=q;m=np.eye(4);m[:3,:3]=[[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]];m[:3,3]=t;return m
def run(n):
    j,ac=load(n);N=j['nodes'];par={c:i for i,o in enumerate(N) for c in o.get('children',[])};sk=j['skins'][0]['joints'];ib=ac(j['skins'][0]['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1);out=[]
    G={}
    for i,o in enumerate(N):
        if 'mesh' in o and not o['name'].startswith('Outline') and o['name']!='Face':
            p=[x['attributes'] for x in j['meshes'][o['mesh']]['primitives']][0];G[o['name']]=(ac(p['POSITION']),ac(p['JOINTS_0']),ac(p['WEIGHTS_0']))
    for A in j['animations']:
        ch={}
        for c in A['channels']: ch[(c['target']['node'],c['target']['path'])]=ac(A['samplers'][c['sampler']]['output'])
        nf=len(ch[(sk[0],'rotation')]);low=9;bl=9;slip=0;pv=None;T=len(ac(A['samplers'][0]['input']));dt=ac(A['samplers'][0]['input'])[1,0]
        for f in range(nf):
            W={}
            def wm(i):
                if i not in W:
                    o=N[i];q=ch[(i,'rotation')][f] if (i,'rotation') in ch else o.get('rotation',[0,0,0,1]);t=ch[(i,'translation')][f] if (i,'translation') in ch else o.get('translation',[0,0,0]);m=M(q,t);W[i]=wm(par[i])@m if i in par else m
                return W[i]
            S=np.array([wm(s)@ib[k] for k,s in enumerate(sk)]);nm=[N[s]['name'] for s in sk]
            def sv(g): p,J,w=G[g];P=np.c_[p,np.ones(len(p))];return np.einsum('ij,ijkl,il->ik',w,S[J],P)[:,:3]
            low=min(low,sv('Body')[:,1].min());bl=min(bl,sv('Sword')[:,1].min())
            ft={s:W[sk[nm.index(s+'Toe')]][:3,3] for s in('Left','Right')}
            if pv is not None:
                for s in ft:
                    if ft[s][1]<.034 and pv[s][1]<.034 and A['name']!='Walk': slip=max(slip,np.hypot(*(ft[s]-pv[s])[[0,2]]))
            pv=ft
        out.append(f"{n} {A['name']} {nf}コマ 床の下 {min(low,0)*100:.1f}cm 刀の最低 {bl*100:.0f}cm 滑り/コマ {slip*100:.1f}cm")
    return '\n'.join(out)
with ProcessPoolExecutor(4) as e: print('\n'.join(e.map(run,sys.argv[1:])))
